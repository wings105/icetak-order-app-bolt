// Disposable PostgreSQL only. Each RPC goes over a fresh real database connection.
// No remote network permissions, credentials or production records.
import { handleEngineering } from "../../supabase/functions/icetak-mcp/engineering.ts";
import { development } from "../../supabase/functions/icetak-mcp/dev-oauth.ts";
import { ORIGIN, random, sha } from "../../supabase/functions/icetak-mcp/protocol.ts";
import { type Dict, sources } from "../../supabase/functions/icetak-mcp/dev-providers.ts";

if (Deno.env.get("PGHOST") !== "127.0.0.1" || Deno.env.get("PGDATABASE") !== "engineering_test") {
  throw Error("disposable fixture only");
}
const id = () => crypto.randomUUID(), quote = (v: unknown) => "'" + String(v).replaceAll("'", "''") + "'";
const obj = (x: unknown) => quote(JSON.stringify(x)) + "::jsonb";
const owner = "11111111-1111-4111-8111-111111111111";
const item = "12345678-bbbb-4222-a222-123456789abc";
const base = "a".repeat(40),
  head = "b".repeat(40),
  branch = "feat/developer",
  file = "src/example.ts",
  key = "file:" + file;
const grants = [
  "module:developer-mcp",
  "module:sop",
  key,
  "module:roadmap/" + item,
  "job:sync",
  "api:clickup-sync",
  "api:github",
  "db:table:admin_users",
  "db:rpc:icetak_engineering_dev",
  "db:migration:20261217131119",
  "edge:icetak-mcp",
  "worker:icetak-mcp",
];
function assert(ok: unknown, why: string) {
  if (!ok) throw Error(why);
}
async function sql(q: string) {
  const p = await new Deno.Command("psql", {
    args: ["-X", "-Atq", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-c", q],
    stdout: "piped",
    stderr: "piped",
  }).output();
  const msg = new TextDecoder().decode(p.stderr);
  if (p.code) {
    throw Object.assign(new Error(msg.split("\n")[0]), {
      provider_code: msg.match(/ERROR:\s+([A-Z0-9]{5})/)?.[1],
    });
  }
  return new TextDecoder().decode(p.stdout).trim();
}
async function rejected(p: Promise<unknown>, code?: string) {
  try {
    await p;
  } catch (e) {
    if (code && !String(e).includes(code)) throw e;
    return;
  }
  throw Error("Expected denial " + (code || ""));
}
const db = async (path: string, raw?: unknown) => {
  const b = raw as Dict;
  const query = path === "rpc/icetak_engineering_agent_call"
    ? "icetak_engineering_agent_call(" + [quote(b.p_hash), quote(b.p_action), obj(b.p_args)] + ")"
    : path === "rpc/icetak_engineering_dev"
    ? "icetak_engineering_dev(" + [quote(b.p_hash), quote(b.p_action), obj(b.p_args), obj(b.p_observed)] + ")"
    : path === "rpc/icetak_engineering_session"
    ? "icetak_engineering_session(" + [quote(b.p_action), obj(b.p_data)] + ")"
    : "";
  if (!query) throw Error("unexpected route");
  return JSON.parse(await sql("begin;set local role service_role;select public." + query + ";commit;"));
};
const admin = (q: string) =>
  sql(
    "begin;set local role authenticated;set local request.jwt.claim.sub=" + quote(owner) +
      ";select public.icetak_engineering_agent_admin(" + q + ");commit;",
  );
async function enroll(scope = grants) {
  const token = "eng_" + random(), hash = await sha(token), agent = id();
  await admin(
    "'create'," + quote(agent) + ",'Fixture'," + quote(hash) + ",ARRAY[" + scope.map(quote) +
      "],now()+interval '1 day'",
  );
  return { token, agent, hash };
}
function provider(options: Dict = {}) {
  return async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const u = new URL(String(input)), p = u.pathname;
    assert(init.redirect === "error", "redirect protection");
    if (u.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "fixture" });
    if (u.hostname === "www.googleapis.com") {
      const master = p.includes("master");
      return new Response(
        (master
          ? "iCetak Master SOP\nv1.1\nSOP FIRST POLICY KB-GOV-001\nReview before acting\nNo keys\nRecord time\n"
          : "Sistem, Scheduler & Audit Automasi\nv1.2\n") +
          "KB-ENG-001 | policy\nprivate customer line" + (options.revision ?? ""),
      );
    }
    if (u.hostname === "api.supabase.com") {
      return Response.json({ slug: "icetak-mcp", version: 17, status: "ACTIVE", hidden: "sensitive" });
    }
    if (u.hostname === "api.cloudflare.com") {
      return Response.json({
        success: true,
        result: {
          deployments: [{
            id: "fixture",
            versions: [{ version_id: "v1", percentage: 100 }],
            author: "sensitive",
          }],
        },
      });
    }
    assert(
      u.hostname === "api.github.com" && p.startsWith("/repos/wings105/icetak-order-app-bolt/"),
      "unexpected origin",
    );
    if (p.endsWith("/git/ref/heads/production")) {
      return Response.json({ object: { sha: options.base ?? base } });
    }
    if (p.includes("/contents/")) {
      return Response.json({ sha: head, content: btoa("production guide"), encoding: "base64" });
    }
    if (p.endsWith("/files")) return Response.json([{ filename: options.file ?? file }]);
    if (p.endsWith("/reviews")) {
      return Response.json(
        options.noReview ? [] : [{
          state: "APPROVED",
          user: { id: options.selfReview ? 5 : 6 },
          author_association: "OWNER",
          commit_id: head,
        }],
      );
    }
    if (p.endsWith("/status")) return Response.json({ total_count: 0, statuses: [] });
    if (p.includes("/compare/")) return Response.json({ merge_base_commit: { sha: base }, status: "ahead" });
    if (p.endsWith("/check-runs")) {
      return Response.json({
        total_count: 2,
        check_runs: ["preflight", options.docsOnly ? "documentation-reminder" : "agent-sql"].map((
          name,
          i,
        ) => ({
          id: i,
          name,
          status: "completed",
          conclusion: options.ci || "success",
          head_sha: head,
          app: { slug: "github-actions" },
        })),
      });
    }
    if (p.endsWith("/pulls/77")) {
      const repo = { full_name: "wings105/icetak-order-app-bolt" };
      return Response.json({
        head: { sha: head, ref: branch, repo },
        user: { id: 5 },
        base: { sha: base, ref: "production", repo },
        state: "open",
        draft: false,
        mergeable: true,
        changed_files: 1,
      });
    }
    throw Error("unexpected provider path");
  };
}
async function controlled(f: () => Promise<void>) {
  const orig = globalThis.fetch;
  const env: Dict = {
    MASTER_DOC_ID: "master" + "1".repeat(30),
    SYSTEM_DOC_ID: "system" + "1".repeat(30),
    DRIVE_CLIENT_ID: "fixture",
    DRIVE_CLIENT_SECRET: "fixture",
    DRIVE_REFRESH_TOKEN: "fixture",
    CLOUDFLARE_ACCOUNT: "a".repeat(32),
    CLOUDFLARE_READ_TOKEN: "fixture",
    SUPABASE_READ_TOKEN: "fixture",
  };
  for (const [k, v] of Object.entries(env)) Deno.env.set("DEV_" + k, v);
  globalThis.fetch = provider();
  try {
    await f();
  } finally {
    globalThis.fetch = orig;
    for (const k of Object.keys(env)) Deno.env.delete("DEV_" + k);
  }
}
const request = (token: string, method: string, params: unknown) =>
  new Request(ORIGIN + "/developer/mcp", {
    method: "POST",
    headers: { authorization: "Bearer " + token },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
async function rpc(token: string, n: string, args: Dict = {}, error = false) {
  let detail = "";
  const traced = async (p: string, b?: unknown) => {
    try {
      return await db(p, b);
    } catch (e) {
      detail = String(e);
      throw e;
    }
  };
  const response = await handleEngineering(
    request(token, "tools/call", { name: n, arguments: args }),
    traced,
  );
  const v = await response.json(), content = v.result?.content?.[0]?.text;
  assert(
    response.status === 200 && !!v.result?.isError === error,
    n + " unexpected outcome: " + (error ? "expected refusal" : content) + " " + detail,
  );
  assert(!JSON.stringify(v).includes(token), "token leaked");
  return error ? content : JSON.parse(content);
}
const receipt = () => ({
  sop_version: "v1.1",
  module_version: "v1.2",
  rule_ids: ["KB-GOV-001", "KB-ENG-001"],
  sop_checked_at: new Date().toISOString(),
  next_action: "Test",
});
const start = (resources = [key]) => ({
  task_id: id(),
  session_id: id(),
  request_id: id(),
  version: 0,
  payload: {
    ...receipt(),
    title: "Synthetic",
    module: "Engineering",
    objective: "Verify workflow",
    branch,
    base_sha: base,
    resources,
  },
});
const current = (r: Dict, fields: Dict = {}) => ({
  task_id: r.task.id,
  session_id: r.task.session_id,
  request_id: id(),
  version: r.task.version,
  tokens: r.tokens,
  ...fields,
});
const summary = { summary: "Synthetic verification", next_action: "Owner review" };
const tests = {
  checks: [{ name: "regression", passed: true, evidence: "Observed persisted state" }],
  payload: {
    ...summary,
    files: [file],
    evidence: ["Fixture readback"],
    commit_sha: head,
    rollback: "Restore previous bundle",
  },
};

Deno.test("discovery, exact grants, provider data minimization and scoped catalogs", () =>
  controlled(async () => {
    const { token } = await enroll(), old = await enroll(["module:legacy"]);
    const list = (await (await handleEngineering(request(token, "tools/list", {}), db)).json()).result.tools
      .map((t: Dict) => t.name);
    assert(
      list.length === 23 && list.includes("dev_request_scope") && list.includes("dev_bootstrap") &&
        !list.includes("engineering_finish") &&
        !list.includes("get_order_brief"),
      "developer tool list",
    );
    await rpc(old.token, "dev_bootstrap", {}, true);
    await rpc(token, "engineering_start", start(), true);
    const boot = await rpc(token, "dev_bootstrap");
    assert(
      boot.production === base && boot.guide.text === "production guide" && boot.policy.master === "v1.1" &&
        boot.roadmap.length === 1,
      "wrong bootstrap",
    );
    assert(
      !JSON.stringify(boot).includes("private customer") && !JSON.stringify(boot).includes("private task"),
      "unscoped data",
    );
    const health = await rpc(token, "dev_health_check");
    assert(
      health.scheduler.length === 1 && health.scheduler[0].failures_24h === 1 &&
        health.clickup.result[0].total === 1 && !JSON.stringify(health).includes("sensitive"),
      "health",
    );
    for (const resource of grants.filter((k) => /^(db|edge|worker):/.test(k))) {
      const out = await rpc(token, "dev_inspect", { resource });
      assert(
        out.resource === resource && !JSON.stringify(out).includes("sensitive"),
        "inspection " + resource,
      );
    }
    for (
      const name of [
        "dev_get_sop",
        "dev_get_pending_tasks",
        "dev_get_changes",
        "dev_github",
        "dev_get_architecture",
        "dev_changelog",
      ]
    ) await rpc(token, name);
    await rpc(token, "dev_inspect", { resource: "db:table:secret" }, true);
    await rpc(token, "dev_inspect", { resource: "db:table:admin_users", sql: "forbidden" }, true);
    await rpc(token, "dev_checkin", { ...start(), agent_id: id() }, true);
    const bad = start();
    bad.payload.sop_version = "v0.1";
    await rpc(token, "dev_checkin", bad, true);
    assert(
      (await sources(provider(), () => "").preflight(["module:sop-attest"], true)).sop ===
        "client_attestation",
      "explicit fallback",
    );
    await rejected(sources(provider(), () => "").preflight(["module:sop"], true), "DRIVE_NOT_CONFIGURED");
  }));
Deno.test("atomic concurrent check-in, replay, heartbeat, stale fencing, owner handoff, resume and expiry", () =>
  controlled(async () => {
    const who = [await enroll(), await enroll()];
    const jobs = [start(), start([key, "api:github"])];
    const responses = await Promise.all(
      who.map((w, i) =>
        handleEngineering(request(w.token, "tools/call", { name: "dev_checkin", arguments: jobs[i] }), db)
      ),
    );
    const answers = await Promise.all(responses.map((r) => r.json()));
    const i = answers.findIndex((r) => !r.result?.isError), j = 1 - i;
    assert(i >= 0 && answers[j].result.isError, "one winner");
    const a = who[i], b = who[j], s = jobs[i], r = JSON.parse(answers[i].result.content[0].text);
    assert(
      r.tokens[key] && answers[j].result.content[0].text.includes("active_other_lease"),
      "conflict not reported",
    );
    assert(
      await sql("select count(*) from icetak_engineering.tasks where id=" + quote(jobs[j].task_id)) === "0",
      "partial task on conflict",
    );
    const again = await rpc(a.token, "dev_checkin", s);
    assert(again.replayed && !again.tokens && !again.leases, "stale authority on replay");
    await rpc(a.token, "dev_checkin", { ...s, ttl: 80 }, true);
    await rpc(b.token, "dev_checkpoint", current(r, { payload: summary }), true);
    const hb = await rpc(a.token, "dev_heartbeat", current(r));
    assert(hb.task.version === 2 && hb.tokens[key] === r.tokens[key], "renewal changed fence");
    await rpc(a.token, "dev_checkpoint", current(r, { payload: summary }), true);
    const cp = await rpc(a.token, "dev_checkpoint", current(hb, { payload: summary }));
    const hand = await rpc(
      a.token,
      "dev_handoff",
      current({ ...cp, tokens: hb.tokens }, { target_agent_id: b.agent, payload: summary }),
    );
    assert(hand.task.status === "blocked" && !hand.assigned, "handoff");
    const resume = {
      task_id: r.task.id,
      request_id: id(),
      session_id: id(),
      version: hand.task.version,
      payload: { ...receipt(), current_base_sha: base },
    };
    await rpc(b.token, "dev_checkin", resume, true);
    await admin("'assign'," + quote(b.agent) + ",null,null,null,null," + quote(r.task.id));
    const resumed = await rpc(b.token, "dev_checkin", resume);
    assert(resumed.tokens[key] !== r.tokens[key], "old fence reused");
    await rpc(a.token, "dev_checkin", s, true);
    await sql(
      "update icetak_engineering.resource_leases set expires_at=now()-interval '1 minute' where task_id=" +
        quote(resumed.task.id),
    );
    await rpc(b.token, "dev_heartbeat", current(resumed), true);
    await rpc(b.token, "dev_verify", current(resumed, tests), true);
    const end = await rpc(
      b.token,
      "dev_checkout",
      current(resumed, { tokens: {}, outcome: "blocked", payload: { ...summary, blocker: "expired" } }),
    );
    assert(end.task.status === "blocked", "expired task cannot stop");
  }));
Deno.test("lessons, private roadmap notes, provider requests, regression gate, independent review and verified checkout", () =>
  controlled(async () => {
    const { token } = await enroll(),
      peer = await enroll(),
      outsider = await enroll(["module:developer-mcp", "file:unrelated"]);
    const r = await rpc(token, "dev_checkin", start([key, "module:roadmap/" + item]));
    const note = current(r, { item_id: item, note: "Synthetic note" });
    await rpc(token, "dev_roadmap_note", note);
    await rpc(token, "dev_roadmap_note", note);
    assert(
      await sql("select count(*) from public.icetak_roadmap_updates where not is_public") === "1",
      "duplicate private note",
    );
    const lesson = current(r, {
      resource: key,
      problem: "Stale file",
      cause: "Head advanced",
      prevention: "Recheck head",
      evidence: "Synthetic",
    });
    await rpc(token, "dev_record_lesson", lesson);
    await rpc(token, "dev_record_lesson", lesson);
    assert(
      (await rpc(peer.token, "dev_get_lessons", { resource: key })).lessons.length === 1,
      "shared lessons",
    );
    assert((await rpc(outsider.token, "dev_get_lessons")).lessons.length === 0, "leaked lesson");
    await rejected(sql("delete from icetak_engineering.lessons"), "append-only");
    await rejected(sql("set role anon;select * from icetak_engineering.lessons"), "permission denied");
    await rejected(
      sql("set role authenticated;select public.icetak_engineering_dev('x','context','{}')"),
      "permission denied",
    );
    const plan = await rpc(
      token,
      "dev_prepare_change",
      current(r, { operation: "rollback", resource: key, digest: "f".repeat(64) }),
    );
    assert(!plan.executed && !plan.authorized, "provider privilege");
    await rpc(
      token,
      "dev_prepare_change",
      current(r, { operation: "worker_deploy", resource: key, digest: "f".repeat(64) }),
      true,
    );
    await rpc(token, "dev_checkout", current(r, { outcome: "finished", payload: summary }), true);
    await rpc(
      token,
      "dev_verify",
      current(r, { ...tests, checks: [{ ...tests.checks[0], passed: false }] }),
      true,
    );
    await rpc(token, "dev_release", current(r, { pr: 77 }), true);
    await rpc(
      token,
      "dev_verify",
      current(r, { ...tests, checks: [{ ...tests.checks[0], measured_ms: 205, budget_ms: 200 }] }),
      true,
    );
    await rpc(
      token,
      "dev_verify",
      current(r, { ...tests, payload: { ...tests.payload, files: ["not-claimed"] } }),
      true,
    );
    const v = await rpc(
      token,
      "dev_verify",
      current(r, { ...tests, checks: [{ ...tests.checks[0], measured_ms: 150, budget_ms: 200 }] }),
    );
    const ready = { ...v, tokens: r.tokens };
    for (
      const bad of [
        { revision: "edited without version bump" },
        { docsOnly: true },
        { selfReview: true },
        { ci: "failure" },
        { noReview: true },
        { file: "unclaimed" },
        { base: "c".repeat(40) },
      ]
    ) {
      globalThis.fetch = provider(bad);
      await rpc(token, "dev_release", current(ready, { pr: 77 }), true);
    }
    globalThis.fetch = provider();
    const release = await rpc(token, "dev_release", current(ready, { pr: 77 }));
    assert(
      release.state === "owner_review_required" && !release.authorized && !release.deployed,
      "approval bypass",
    );
    const end = await rpc(
      token,
      "dev_checkout",
      current({ ...release, tokens: r.tokens }, { outcome: "finished", payload: summary }),
    );
    assert(
      end.task.status === "finished" && end.task.evidence_level === "verified" && !end.deployment_claimed,
      "finish",
    );
    assert(
      await sql(
        "select count(*) from icetak_engineering.resource_leases where task_id=" + quote(r.task.id),
      ) === "0",
      "leaked lease",
    );
    assert(await sql("select count(*) from icetak_engineering.releases") === "0", "unapproved release");
  }));

Deno.test("Owner activity excludes credentials, tokens, task session and raw requests", async () => {
  const result = JSON.parse(
    await sql(
      "begin;set local role authenticated;set local request.jwt.claim.sub=" + quote(owner) +
        ";select public.icetak_engineering_dev_activity();commit;",
    ),
  );
  assert(
    result.activity.length > 0 &&
      !/session_id|token_hash|grant_hash|fence|refresh_token|access_hash/.test(JSON.stringify(result)),
    "unsafe owner activity",
  );
  await rejected(
    sql(
      "set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select public.icetak_engineering_dev_activity()",
    ),
    "owner access required",
  );
});
Deno.test("OAuth discovery, consent, PKCE, single-use codes, bound refresh, revocation and operational isolation", async () => {
  const actor = await enroll(), secret = random();
  const path = "/developer/mcp", issuer = ORIGIN + "/developer", resource = issuer + "/mcp";
  const send = (url: string, init: RequestInit = {}) => {
    const u = new URL(url, ORIGIN);
    return development(new Request(u, init), u.pathname, db, secret);
  };
  const form = (url: string, data: Dict, cookie = "") =>
    send(url, { method: "POST", body: new URLSearchParams(data), headers: { cookie } });
  const discovery = await send(path);
  assert(
    discovery.status === 401 &&
      discovery.headers.get("www-authenticate")?.includes("oauth-protected-resource/developer/mcp"),
    "resource metadata",
  );
  const meta = await (await send("/.well-known/oauth-authorization-server/developer")).json();
  assert(meta.issuer === issuer && meta.scopes_supported.join() === "engineering:work", "issuer scope");
  const register = (uri: string) =>
    send(meta.registration_endpoint, { method: "POST", body: JSON.stringify({ redirect_uris: [uri] }) });
  assert((await register("https://example.invalid/redirect")).status === 400, "untrusted callback accepted");
  for (
    const redirect_uri of [
      "https://claude.ai/api/mcp/auth_callback",
      "https://chatgpt.com/connector_platform_oauth_redirect",
    ]
  ) {
    const client_id = (await (await register(redirect_uri)).json()).client_id;
    const verifier = random(),
      challenge = btoa(
        String.fromCharCode(
          ...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
        ),
      ).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const q = {
      client_id,
      redirect_uri,
      scope: "engineering:work",
      resource,
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: challenge,
      state: random(),
    };
    const consent = await send(meta.authorization_endpoint + "&" + new URLSearchParams(q));
    const html = await consent.text(),
      cookie = consent.headers.get("set-cookie")!.split(";")[0],
      csrf = html.match(/name="_csrf" value="([^"]+)"/)![1];
    assert(
      !html.includes(actor.token) && !html.includes(actor.hash) && !html.includes('name="email"'),
      "unsafe consent",
    );
    const post = { ...q, _csrf: csrf, credential: actor.token };
    assert((await form(meta.authorization_endpoint, post)).status === 403, "missing cookie accepted");
    assert(
      (await form(meta.authorization_endpoint, { ...post, state: random() }, cookie)).status === 403,
      "modified state accepted",
    );
    assert(
      (await form(meta.authorization_endpoint, { ...post, credential: "ordinary" }, cookie)).status === 403,
      "legacy privilege escalation",
    );
    const redirect = await form(meta.authorization_endpoint, post, cookie);
    assert(redirect.status === 302, "consent rejected");
    const loc = new URL(redirect.headers.get("location")!);
    assert(
      loc.searchParams.get("iss") === issuer && loc.searchParams.get("state") === q.state,
      "issuer binding",
    );
    const data = {
      client_id,
      grant_type: "authorization_code",
      code: loc.searchParams.get("code"),
      redirect_uri,
      code_verifier: verifier,
      resource,
    };
    const token = (p: Dict) => form(meta.token_endpoint, p);
    assert((await token({ ...data, resource: ORIGIN + "/mcp" })).status === 400, "wrong audience");
    assert((await token({ ...data, code_verifier: random() })).status === 400, "invalid PKCE");
    const pair = await (await token(data)).json();
    assert(
      pair.access_token?.startsWith("devat_") && pair.refresh_token?.startsWith("devrt_") &&
        !JSON.stringify(pair).includes(actor.hash),
      "pair",
    );
    assert((await token(data)).status === 400, "authorization code reused");
    const tools = (access: string) => development(request(access, "tools/list", {}), path, db, secret);
    const listed = await (await tools(pair.access_token)).json();
    assert(
      listed.result.tools.some((x: Dict) => x.name === "dev_checkin") &&
        !JSON.stringify(listed).includes("get_order_brief"),
      "wrong audience list",
    );
    const before = await asOwner("icetak_engineering_manager_context()");
    const rev = before.agents.find((agent: Dict) => agent.id === actor.agent).permission_revision;
    await edit(actor.agent, rev, "read_only");
    assert((await tools(pair.access_token)).status === 200, "profile update invalidated active OAuth");
    await edit(actor.agent, rev + 1, "custom", grants);
    const refresh = { client_id, grant_type: "refresh_token", refresh_token: pair.refresh_token, resource };
    const next = await (await token(refresh)).json();
    assert(
      next.access_token !== pair.access_token && (await tools(pair.access_token)).status === 401,
      "access token not rotated",
    );
    assert((await token(refresh)).status === 400, "refresh replay");
    assert((await tools(next.access_token)).status === 200, "new access");
    await form(meta.revocation_endpoint, { client_id, token: next.refresh_token });
    assert((await tools(next.access_token)).status === 401, "revoked token accepted");
  }
});
Deno.test("Revoking an agent disables discovery, sessions and in-flight retry authority", async () => {
  const a = await enroll(), access = random();
  const session = (action: string, data: Dict) =>
    db("rpc/icetak_engineering_session", { p_action: action, p_data: data });
  const code_hash = await sha(random()),
    client = "synthetic",
    redirect = "https://claude.ai/api/mcp/auth_callback",
    challenge = "a".repeat(43);
  await session("issue", { hash: a.hash, client, redirect, challenge, code_hash });
  const access_hash = await sha(access);
  await session("code", {
    hash: code_hash,
    client,
    redirect,
    challenge,
    access_hash,
    refresh_hash: await sha(random()),
  });
  await admin("'revoke'," + quote(a.agent));
  await rejected(session("resolve", { hash: access_hash }), "inactive grant");
  assert((await handleEngineering(request(a.token, "tools/list", {}), db)).status === 401, "revoked access");
});

import { withDeveloperTask } from "./agent.ts";
Deno.test("Cooperating client checks in, serializes checkpoints, verifies or blocks, and releases leases", () =>
  controlled(async () => {
    const a = await enroll();
    const call = (name: string, args: Dict) => rpc(a.token, name, args);
    const brief = { title: "Fixture", objective: "Prove closure", module: "UI", branch, resources: [key] };
    const confirm = async () => receipt();
    const finished = await withDeveloperTask(call, brief, confirm, async (job) => {
      await Promise.all([job.checkpoint(summary), job.checkpoint(summary)]);
      return { ...tests.payload, checks: tests.checks, review_pr: 77 };
    });
    assert(finished.status === "finished" && finished.version === 6, "lifecycle version");
    await rejected(
      withDeveloperTask(call, brief, confirm, async () => {
        throw Error("intentional failure");
      }),
      "intentional failure",
    );
    const pending = await call("dev_get_pending_tasks", {});
    assert(
      pending.tasks.length === 1 && pending.tasks[0].status === "blocked",
      "missing interrupted checkpoint",
    );
    assert(
      await sql(
        "select count(*) from icetak_engineering.resource_leases where resource_key=" + quote(key),
      ) === "0",
      "runner leaked lease",
    );
  }));

import {
  applyAuthorizedStep,
  applyReviewedSource,
  type Claim,
  describe,
  type GitHub,
  type Providers,
} from "./operator.ts";

async function asOwner(q: string) {
  return JSON.parse(
    await sql(
      "begin;set local role authenticated;set local request.jwt.claim.sub=" + quote(owner) +
        ";select public." + q + ";commit;",
    ),
  );
}
const claim: Claim = async (args) =>
  await asOwner(
    "icetak_engineering_claim_provider(" +
      [args.p_agent, args.p_request, args.p_digest, args.p_release, args.p_step].map((v) =>
        v === null ? "null" : quote(v)
      ) + ")",
  );

Deno.test("Owner source connector consumes each reviewed digest once on one isolated branch", () =>
  controlled(async () => {
    const a = await enroll(), s = start([key, "api:github"]);
    s.payload.branch = "dev/" + s.task_id;
    const r = await rpc(a.token, "dev_checkin", s);
    let shaNow = base;
    const calls: string[] = [];
    const host: GitHub = {
      head: async (ref) => ({ sha: ref === "production" ? base : shaNow, tree: "c".repeat(40) }),
      github_create_branch: async (args) => {
        calls.push("branch");
        return { branch: String(args.branch_name) };
      },
      github_create_tree: async (args) => {
        assert(Array.isArray(args.tree_elements) && args.tree_elements.length === 1, "unexpected files");
        return { sha: "d".repeat(40) };
      },
      github_create_commit: async (args) => {
        assert(args.parent_sha === base, "wrong parent");
        return { sha: head };
      },
      github_update_ref: async (args) => {
        assert(
          !args.force && args.expected_sha === base && args.branch_name === s.payload.branch,
          "unsafe ref",
        );
        calls.push("commit");
        shaNow = head;
        return { success: true };
      },
      github_create_pull_request: async (args) => {
        assert(args.base === "production" && args.draft === true, "unsafe PR");
        calls.push("pr");
        return { draft: true, head_sha: head, number: 77 };
      },
    };
    for (
      const change of [{ operation: "branch" as const, base }, {
        operation: "commit" as const,
        path: file,
        parent: base,
        content: "synthetic",
        message: "fixture",
      }, { operation: "pull_request" as const, title: "Fixture", body: "Synthetic test", head }]
    ) {
      const d = await describe(s.task_id, change), args = current(r, d);
      await rpc(a.token, "dev_prepare_change", args);
      const intent = { agent: a.agent, request: args.request_id, task: s.task_id };
      await rejected(
        claim({
          p_agent: a.agent,
          p_request: args.request_id,
          p_digest: "e".repeat(64),
          p_release: null,
          p_step: null,
        }),
        "invalid",
      );
      await applyReviewedSource(host, claim, intent, change);
      await rejected(applyReviewedSource(host, claim, intent, change), "duplicate");
    }
    assert(calls.join(",") === "branch,commit,pr", "unexpected provider replay");
    await rpc(
      a.token,
      "dev_checkout",
      current(r, { tokens: {}, outcome: "blocked", payload: { ...summary, blocker: "await tests" } }),
    );
  }));

Deno.test("Only the active Phase 4 owner step may consume an exact reviewed runtime change", () =>
  controlled(async () => {
    const a = await enroll(), s = start([key, "edge:icetak-mcp"]);
    const r = await rpc(a.token, "dev_checkin", s);
    const change = {
      operation: "edge_deploy" as const,
      name: "icetak-mcp",
      verify_jwt: true,
      files: [{ name: "index.ts", content: "synthetic" }],
    };
    const d = await describe(s.task_id, change), args = current(r, d);
    await rpc(a.token, "dev_prepare_change", args);
    const intent = { agent: a.agent, request: args.request_id, task: s.task_id }, release = id();
    const events: string[] = [];
    const host: Providers = {
      baseline: async () => ({ production: head, matchesPlan: true }),
      supabase_apply_migration: async () => {
        throw Error("unexpected migration");
      },
      supabase_deploy_edge_function: async (data) => {
        assert(data.verify_jwt && data.name === "icetak-mcp", "wrong bundle");
        events.push("edge");
      },
      deployReviewedWorker: async () => {
        throw Error("unexpected worker");
      },
      reconcile: async (_r, event) => {
        events.push(event);
      },
    };
    await rejected(applyAuthorizedStep(host, claim, intent, release, "edge", change), "owner release step");
    const v = await rpc(a.token, "dev_verify", current(r, tests));
    const reviewed = await rpc(a.token, "dev_release", current({ ...v, tokens: r.tokens }, { pr: 77 }));
    await rpc(
      a.token,
      "dev_checkout",
      current({ ...reviewed, tokens: r.tokens }, { outcome: "finished", payload: summary }),
    );
    const t = id(), session = id();
    const mutate = (action: string, version: number, payload: Dict) =>
      asOwner(
        "icetak_engineering_mutate(" +
          [quote(action), quote(t), quote(id()), quote(session), version, obj(payload)] + ")",
      );
    await mutate("start", 0, { ...start().payload, resources: ["release:production"], agent: "Owner QA" });
    await mutate("testing", 1, summary);
    await mutate("ready_for_review", 2, summary);
    await mutate("releasing", 3, summary);
    const lock = await asOwner(
      "icetak_engineering_lease('claim'," +
        [quote(t), quote(session), quote(id()), obj({ "release:production": null }), 300] + ")",
    );
    const fences = { "release:production": lock.leases["release:production"].fence };
    const ledger = (action: string, version: number, data: Dict) =>
      asOwner(
        "icetak_engineering_release(" +
          [
            quote(action),
            quote(release),
            quote(t),
            quote(session),
            quote(id()),
            version,
            obj(fences),
            obj(data),
          ] + ")",
      );
    const merge = { id: "merge", kind: "merge", target: "production", digest: "c".repeat(64) },
      edge = { id: "edge", kind: "edge", target: d.resource, digest: d.digest };
    const runtime = { fixture: 1 },
      before = { observed_production_sha: base, observed_runtime: runtime, evidence: "Fixture" },
      after = { ...before, observed_production_sha: head };
    await ledger("reserve", 0, {
      base_sha: base,
      target_sha: head,
      reviewed_head: head,
      observed_production_sha: base,
      pr: "77",
      checks: ["fixture"],
      steps: [merge, edge],
      previous_runtime: runtime,
      rollback_plan: "revert fixture",
      scope: [key],
    });
    await ledger("begin", 1, before);
    await ledger("authorize_step", 2, { ...merge, ...before });
    await ledger("step", 3, { ...merge, ...after });
    await rejected(applyAuthorizedStep(host, claim, intent, release, "edge", change), "owner release step");
    await ledger("authorize_step", 4, { ...edge, ...after });
    await rejected(
      applyAuthorizedStep(host, claim, intent, release, "edge", { ...change, verify_jwt: false }),
      "invalid",
    );
    await applyAuthorizedStep(host, claim, intent, release, "edge", change);
    await rejected(applyAuthorizedStep(host, claim, intent, release, "edge", change), "duplicate");
    assert(events.join(",") === "edge,step", "duplicate provider dispatch");
    await ledger("step", 5, { ...edge, ...after });
    const end = await ledger("verify", 6, { ...after, smoke_evidence: "fixture exact target" });
    assert(end.state === "verified", "fixture ledger");
  }));

Deno.test("Operator checks migration absence and quarantines uncertain Worker results", async () => {
  const intent = { agent: id(), request: id(), task: id() }, release = id();
  const events: string[] = [];
  let absent = false;
  const host: Providers = {
    baseline: async () => ({ production: head, matchesPlan: true, migrationAbsent: absent }),
    supabase_apply_migration: async (data) => {
      assert(data.name === "reviewed_20261217131119", "wrong migration");
      events.push("migration");
    },
    supabase_deploy_edge_function: async () => {
      throw Error("unexpected edge");
    },
    deployReviewedWorker: async (name) => {
      assert(name === "icetak-mcp", "wrong worker");
      events.push("worker");
      throw Error("ambiguous");
    },
    reconcile: async (_ticket, event) => {
      events.push(event);
    },
  };
  const migration = { operation: "migration" as const, version: "20261217131119", sql: "synthetic only" };
  const worker = { operation: "worker_deploy" as const, name: "icetak-mcp", bundle: "synthetic only" };
  const mock = async (change: typeof migration | typeof worker): Promise<Claim> => {
    const d = await describe(intent.task, change);
    return async (args) => ({
      ...d,
      task_id: intent.task,
      release_id: args.p_release,
      step_id: args.p_step,
      claimed: true,
      branch,
      base_sha: base,
      target_sha: head,
    });
  };
  await rejected(
    applyAuthorizedStep(host, await mock(migration), intent, release, "existing", migration),
    "readback",
  );
  absent = true;
  await applyAuthorizedStep(host, await mock(migration), intent, release, "fresh", migration);
  await rejected(
    applyAuthorizedStep(host, await mock(worker), intent, release, "worker", worker),
    "readback",
  );
  assert(
    events.join(",") === "uncertain,migration,step,worker,uncertain",
    "unsafe retry or duplicate migration",
  );
});

const acl = ["module:developer-mcp", "module:roadmap", "module:sop"];
const edit = (agent: string, rev: number, profile: string, keys = acl) =>
  asOwner(
    "icetak_engineering_update_agent_resources(" +
      [quote(agent), rev, "'edit'", quote(profile), "ARRAY[" + keys.map(quote) + "]"].join() + ")",
  );
const decide = (agent: string, rev: number, req: string, choice: string) =>
  asOwner(
    "icetak_engineering_update_agent_resources(" +
      [quote(agent), rev, quote(choice), "null", "null", quote(req)].join() + ")",
  );
Deno.test("Owner edits are atomic, scope requests never confer authority, same credential sees changes", () =>
  controlled(async () => {
    const a = await enroll(), b = await enroll();
    const read = await edit(a.agent, 0, "read_only");
    assert(read.permission_revision === 1, "missing revision");
    const ctx = await rpc(a.token, "dev_bootstrap");
    assert(ctx.identity.permission_profile === "read_only" && ctx.identity.id === a.agent, "read profile");
    await rpc(a.token, "dev_checkin", start(["module:roadmap"]), true);
    await rejected(
      db("rpc/icetak_engineering_dev", {
        p_hash: a.hash,
        p_action: "checkin",
        p_args: start(["module:roadmap"]),
        p_observed: {},
      }),
      "42501",
    );
    await rejected(
      db("rpc/icetak_engineering_agent_call", {
        p_hash: a.hash,
        p_action: "start",
        p_args: start(["module:roadmap"]),
      }),
      "42501",
    );
    const proposal = { request_id: id(), resources: [key], reason: "Review exact project file" };
    for (
      const k of [
        "release:production",
        "file:src/.env.local",
        "file:../oops",
        "file:*",
        "module:sop",
        "api:owner",
      ]
    ) {
      await rpc(a.token, "dev_request_scope", { ...proposal, resources: [k] }, true);
    }
    await rpc(a.token, "dev_request_scope", { ...proposal, agent_id: b.agent }, true);
    const pending = await rpc(a.token, "dev_request_scope", proposal);
    assert(pending.state === "pending" && !pending.authorized, "request caused grant");
    assert((await rpc(a.token, "dev_request_scope", proposal)).replayed, "request not idempotent");
    await rpc(a.token, "dev_request_scope", { ...proposal, reason: "changed" }, true);
    const list = await asOwner("icetak_engineering_manager_context()");
    assert(
      list.scope_requests.filter((r: Dict) => r.agent_id === a.agent).length === 1,
      "missing or duplicate",
    );
    await rejected(decide(b.agent, 0, proposal.request_id, "approve"));
    await decide(a.agent, 1, proposal.request_id, "reject");
    await rejected(decide(a.agent, 1, proposal.request_id, "approve"));
    await rpc(a.token, "dev_checkin", start(), true);
    const next = { ...proposal, request_id: id() };
    await rpc(a.token, "dev_request_scope", next);
    await decide(a.agent, 1, next.request_id, "approve");
    const permitted = await rpc(a.token, "dev_bootstrap");
    assert(
      permitted.identity.permission_profile === "custom" && permitted.identity.resources.includes(key),
      "scope not applied",
    );
    assert(permitted.identity.expires_at === ctx.identity.expires_at, "expiry changed");
    await rejected(edit(a.agent, 1, "full_developer"));
    await rejected(edit(a.agent, 2, "custom", [...acl, "release:production"]));
    await rejected(edit(a.agent, 2, "custom", [...acl, key, key]));
    await rejected(edit(a.agent, 2, "read_only", [...acl, key]));
    const job = await rpc(a.token, "dev_checkin", start());
    await rejected(edit(a.agent, 2, "read_only"), "55000");
    await rpc(
      a.token,
      "dev_checkout",
      current(job, { outcome: "blocked", payload: { ...summary, blocker: "End fixture" } }),
    );
    await edit(a.agent, 2, "read_only");
    await rpc(a.token, "dev_checkin", start(), true);
    assert(!(await rpc(a.token, "dev_bootstrap")).assigned.length, "removed scope still visible");
    assert(
      await sql("select count(*) from icetak_engineering.scope_events where agent_id=" + quote(a.agent)) ===
        "4",
      "audit count",
    );
    await rejected(sql("delete from icetak_engineering.scope_events where agent_id=" + quote(a.agent)));
    const expr = "select public.icetak_engineering_update_agent_resources(" + quote(a.agent) +
      ",3,'edit','full_developer',array[" + acl.map(quote) + "])";
    for (const role of ["anon", "service_role", "authenticated"]) {
      await rejected(
        sql(
          "begin;set local role " + role +
            ";set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';" + expr + ";commit;",
        ),
        "42501",
      );
    }
    await admin("'revoke'," + quote(a.agent));
    await rejected(edit(a.agent, 3, "full_developer"), "42501");
  }));
Deno.test("Full Developer locks distinct exact paths, enforces SOP and blocks stale work and scope tickets", () =>
  controlled(async () => {
    const a = await enroll(), b = await enroll();
    const requested = { request_id: id(), resources: ["file:docs/one.md"], reason: "Review docs" };
    await rpc(a.token, "dev_request_scope", requested);
    await edit(a.agent, 0, "full_developer");
    await rejected(decide(a.agent, 1, requested.request_id, "approve"));
    await edit(b.agent, 0, "full_developer");
    const work = [
      "file:src/unlisted.ts",
      "file:icetak-admin/src/pages/payment.tsx",
      "db:rpc:other",
      "edge:finance-admin",
      "module:other",
    ];
    for (
      const k of [
        "release:production",
        "file:src/../escape",
        "file:src/.env",
        "module:sop",
        "api:owner",
        "db:*",
      ]
    ) {
      await rpc(a.token, "dev_checkin", start([k]), true);
    }
    const stale = start(work);
    stale.payload.sop_checked_at = "2020-01-01T00:00:00Z";
    await rpc(a.token, "dev_checkin", stale, true);
    const held = await rpc(a.token, "dev_checkin", start(work));
    assert(Object.keys(held.tokens).length === work.length, "missing claim");
    await rpc(b.token, "dev_checkin", start([work[0]]), true);
    const renewed = await rpc(a.token, "dev_heartbeat", current(held));
    await rpc(a.token, "dev_verify", current(renewed, tests), true);
    await rpc(
      a.token,
      "dev_checkout",
      current(renewed, { outcome: "blocked", payload: { ...summary, blocker: "End fixture" } }),
    );
    const race = await Promise.allSettled([
      edit(b.agent, 1, "read_only"),
      rpc(b.token, "dev_checkin", start(work)),
    ]);
    assert(
      race.filter((r) => r.status === "fulfilled").length === 1,
      "grant and conflicting admission both won",
    );
    const winner = race[1];
    if (winner.status === "fulfilled") {
      await rpc(
        b.token,
        "dev_checkout",
        current(winner.value, { outcome: "blocked", payload: { ...summary, blocker: "End fixture" } }),
      );
    }
  }));

Deno.test("An old provider intent cannot return after downgrade and restore", () =>
  controlled(async () => {
    const a = await enroll(), s = start([key, "api:github"]);
    s.payload.branch = "dev/" + s.task_id;
    const held = await rpc(a.token, "dev_checkin", s);
    const d = await describe(s.task_id, { operation: "branch", base });
    const args = current(held, d);
    await rpc(a.token, "dev_prepare_change", args);
    await rpc(
      a.token,
      "dev_checkout",
      current(held, { outcome: "blocked", payload: { ...summary, blocker: "Stop for review" } }),
    );
    await edit(a.agent, 0, "read_only");
    await edit(a.agent, 1, "custom", grants);
    await rejected(
      claim({
        p_agent: a.agent,
        p_request: args.request_id,
        p_digest: d.digest,
        p_release: null,
        p_step: null,
      }),
      "provider request invalid",
    );
  }));
