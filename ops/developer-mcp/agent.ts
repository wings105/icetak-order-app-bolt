// Optional client for a cooperating Work/Codex/Claude runner. The model or host
// supplies a reviewed brief and work callback. No polling of other accounts.
type Fields = Record<string, unknown>;
type Result = Record<string, any>;
export type Call = (tool: string, args: Fields) => Promise<Result>;
type Summary = { summary: string; next_action: string };
type WorkResult = Summary & {
  review_pr?: number;
  commit_sha: string;
  files: string[];
  rollback: string;
  evidence: string[];
  checks: { name: string; passed: boolean; evidence: string }[];
};
type Preflight = (context: Result) => Promise<{
  sop_version: string;
  module_version: string;
  sop_checked_at: string;
  rule_ids: string[];
  next_action: string;
}>;
type NewTask = { title: string; objective: string; module: string; branch: string; resources: string[] };
type Resume = { task_id: string; version: number };
export type Work = (job: {
  taskId: string;
  signal: AbortSignal;
  checkpoint: (note: Summary) => Promise<void>;
  record: (
    action: "dev_prepare_change" | "dev_roadmap_note" | "dev_record_lesson",
    args: Fields,
  ) => Promise<Result>;
}) => Promise<WorkResult>;

// Bind once to the installed private client credential. Never put it in the brief.
export function engineeringClient(token: string): Call {
  if (!/^eng_[a-f0-9]{64}$/.test(token)) throw Error("Engineering credential required");
  return async (name, args) => {
    const id = crypto.randomUUID();
    const r = await fetch("https://icetak-mcp.msg-ebye.workers.dev/developer/mcp", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: "Bearer " + token,
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }),
    });
    if (!r.ok) throw Error("MCP transport unavailable. Reconcile the session before retrying.");
    const reply = await r.json();
    if (reply.id !== id || reply.jsonrpc !== "2.0" || reply.error || reply.result?.isError) {
      throw Error("MCP refused " + name);
    }
    const value = JSON.parse(reply.result.content[0].text);
    if (value.replayed || value.ok === false) throw Error("Read current task state before continuing.");
    return value;
  };
}

export async function withDeveloperTask(
  call: Call,
  brief: NewTask | Resume,
  readAndConfirm: Preflight,
  work: Work,
) {
  const boot = await call("dev_bootstrap", {});
  if (!boot.production || !boot.guide?.text) throw Error("Current source and AGENTS.md required");
  const resuming = "task_id" in brief;
  if (resuming) boot.previous = await call("engineering_context", { task_id: brief.task_id });
  const receipt = await readAndConfirm(boot);
  const task_id = resuming ? brief.task_id : crypto.randomUUID();
  const session_id = crypto.randomUUID();
  const checked = await call("dev_checkin", {
    task_id,
    session_id,
    request_id: crypto.randomUUID(),
    version: resuming ? brief.version : 0,
    ttl: 300,
    payload: resuming ? { ...receipt, current_base_sha: boot.production } : {
      ...brief,
      ...receipt,
      branch: brief.branch === "auto" ? "dev/" + task_id : brief.branch,
      base_sha: boot.production,
    },
  });
  if (!checked.ok || checked.replayed || !checked.tokens || checked.task?.id !== task_id) {
    throw Error("Claim not confirmed");
  }
  let version = checked.task.version, tokens = checked.tokens;
  const ctrl = new AbortController();
  let queue = Promise.resolve(), closed = false;
  function send(action: string, fields: Fields = {}): Promise<Result> {
    if (closed || ctrl.signal.aborted) return Promise.reject(Error("Task is stopped"));
    const pending = queue.then(async () => {
      ctrl.signal.throwIfAborted();
      const r = await call(action, {
        ...fields,
        task_id,
        session_id,
        request_id: crypto.randomUUID(),
        version,
        tokens,
      });
      if (r.ok === false || r.replayed) throw Error("Lease or request needs reconciliation");
      if (r.task) version = r.task.version;
      if (r.tokens) tokens = r.tokens;
      return r;
    });
    queue = pending.then(() => {}, () => {
      ctrl.abort();
    });
    return pending;
  }
  // Serialize heartbeats with checkpoint/verification writes so versions never race.
  const timer = setInterval(() => {
    if (!closed && !ctrl.signal.aborted) void send("dev_heartbeat", { ttl: 300 }).catch(() => ctrl.abort());
  }, 120000);
  try {
    const output = await work({
      taskId: task_id,
      signal: ctrl.signal,
      checkpoint: async (payload) => {
        await send("dev_checkpoint", { payload });
      },
      record: (action, args) => send(action, args),
    });
    clearInterval(timer);
    await queue;
    ctrl.signal.throwIfAborted();
    if (!output.checks.length || output.checks.some((c) => c.passed !== true)) {
      throw Error("Tests incomplete");
    }
    const { checks, review_pr, ...payload } = output;
    const verification = await send("dev_verify", { payload, checks });
    if (verification.task?.status !== "testing") throw Error("Verification record missing");
    if (review_pr !== undefined) {
      const review = await send("dev_release", { pr: review_pr });
      if (review.state !== "owner_review_required" || review.deployed !== false) {
        throw Error("Release review unconfirmed");
      }
    }
    const end = await send("dev_checkout", {
      outcome: "finished",
      payload: { summary: output.summary, next_action: output.next_action },
    });
    if (end.task?.status !== "finished") throw Error("Checkout not confirmed");
    return end.task;
  } catch (error) {
    clearInterval(timer);
    await queue;
    ctrl.abort();
    // No raw exception text, credentials or provider payloads in shared history.
    // Version/session checks prevent a lost response from closing someone else's work.
    try {
      const stop = await call("dev_checkout", {
        task_id,
        session_id,
        request_id: crypto.randomUUID(),
        version,
        tokens: {},
        outcome: "blocked",
        payload: {
          summary: "Runner stopped before verified completion.",
          blocker: "Work, lease or verification incomplete.",
          next_action: "Read latest checkpoint and provider state. Resume only after fresh preflight.",
        },
      });
      if (stop.task?.status !== "blocked") throw Error("Block not confirmed");
    } catch {
      throw Error("Reconcile task " + task_id + " from engineering_context. Final state unknown.");
    }
    throw error;
  } finally {
    closed = true;
    clearInterval(timer);
  }
}
