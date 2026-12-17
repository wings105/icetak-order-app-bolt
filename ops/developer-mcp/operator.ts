// Import only in a trusted operator host with separately authorized connectors.
// No provider credentials, callbacks, code or arbitrary URLs cross the MCP channel.
// A claim is single-use. Any transport uncertainty requires provider readback.
import { sha } from "../../supabase/functions/icetak-mcp/protocol.ts";
const repo = "wings105/icetak-order-app-bolt", project = "buivecgahhmrhlmfujgt";
type Fields = Record<string, unknown>;
type Intent = { agent: string; request: string; task: string };
type Receipt = {
  claimed: boolean;
  digest: string;
  resource: string;
  operation: string;
  task_id: string;
  branch: string;
  base_sha: string;
  target_sha: string | null;
  release_id: string | null;
  step_id: string | null;
};
export type Claim = (
  args: {
    p_agent: string;
    p_request: string;
    p_digest: string;
    p_release: string | null;
    p_step: string | null;
  },
) => Promise<Receipt>;
type Source = { operation: "branch"; base: string } | {
  operation: "commit";
  parent: string;
  path: string;
  content: string;
  message: string;
} | { operation: "pull_request"; head: string; title: string; body: string };
type Release = { operation: "migration"; version: string; sql: string } | {
  operation: "edge_deploy";
  name: string;
  files: { name: string; content: string }[];
  verify_jwt: boolean;
} | { operation: "worker_deploy"; name: string; bundle: string };
type Command = Source | Release;
const valid = (yes: unknown) => {
  if (!yes) throw Error("Provider precondition failed. Reconcile request and provider state.");
};
const sha1 = (s: string) => /^[a-f0-9]{40}$/.test(s);
export async function describe(task: string, change: Command) {
  const branch = "dev/" + task;
  const op = change.operation;
  let resource: string, values: unknown[];
  switch (change.operation) {
    case "branch":
      resource = "api:github";
      values = [repo, branch, change.base];
      break;
    case "commit":
      valid(
        /^[a-zA-Z0-9][a-zA-Z0-9_./-]*$/.test(change.path) &&
          !change.path.split("/").some((s) => !s || s === "." || s === ".." || s.startsWith(".env")),
      );
      resource = "file:" + change.path.toLowerCase();
      values = [repo, branch, change.parent, change.path, change.message, change.content];
      break;
    case "pull_request":
      resource = "api:github";
      values = [repo, branch, "production", change.head, change.title, change.body];
      break;
    case "migration":
      valid(/^[0-9]{14}$/.test(change.version));
      resource = "db:migration:" + change.version;
      values = [project, change.version, change.sql];
      break;
    case "edge_deploy":
      valid(
        change.files.length > 0 && change.files.some((f) => f.name === "index.ts") &&
          new Set(change.files.map((f) => f.name)).size === change.files.length,
      );
      valid(
        change.files.every((f) =>
          /^[a-zA-Z0-9_./-]+$/.test(f.name) && !f.name.startsWith("/") && !f.name.split("/").includes("..")
        ),
      );
      resource = "edge:" + change.name;
      values = [
        project,
        change.name,
        change.verify_jwt,
        change.files.map((f) => [f.name, f.content]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
      ];
      break;
    case "worker_deploy":
      resource = "worker:" + change.name;
      values = [change.name, change.bundle];
      break;
    default:
      throw Error("Unsupported operation");
  }
  return { operation: op, resource, digest: await sha(JSON.stringify([task, op, ...values])) };
}
async function consume(
  claim: Claim,
  intent: Intent,
  command: Command,
  release: string | null = null,
  step: string | null = null,
) {
  const d = await describe(intent.task, command);
  const receipt = await claim({
    p_agent: intent.agent,
    p_request: intent.request,
    p_digest: d.digest,
    p_release: release,
    p_step: step,
  });
  valid(
    receipt.claimed && receipt.task_id === intent.task && receipt.digest === d.digest &&
      receipt.operation === d.operation &&
      receipt.resource === d.resource && receipt.release_id === release && receipt.step_id === step,
  );
  return receipt;
}
export type GitHub = {
  head: (ref: string) => Promise<{ sha: string; tree: string }>;
  github_create_branch: (args: Fields) => Promise<{ branch: string }>;
  github_create_tree: (args: Fields) => Promise<{ sha: string }>;
  github_create_commit: (args: Fields) => Promise<{ sha: string }>;
  github_update_ref: (args: Fields) => Promise<{ success: boolean }>;
  github_create_pull_request: (args: Fields) => Promise<{ number: number; draft: boolean; head_sha: string }>;
};
export async function applyReviewedSource(host: GitHub, claim: Claim, intent: Intent, input: Source) {
  const change = structuredClone(input), task = structuredClone(intent);
  const ticket = await consume(claim, task, change);
  const branch = "dev/" + task.task;
  valid(
    ticket.branch === branch && sha1(ticket.base_sha) &&
      (await host.head("production")).sha === ticket.base_sha,
  );
  const data = { repository_full_name: repo };
  if (change.operation === "branch") {
    valid(change.base === ticket.base_sha);
    valid(
      (await host.github_create_branch({ ...data, branch_name: branch, sha: ticket.base_sha })).branch ===
        branch,
    );
    valid((await host.head(branch)).sha === change.base);
    return { branch, sha: change.base };
  }
  const from = await host.head(branch);
  valid(sha1(from.sha) && sha1(from.tree));
  if (change.operation === "commit") {
    valid(from.sha === change.parent);
    const tree = await host.github_create_tree({
      ...data,
      base_tree_sha: from.tree,
      tree_elements: [{ path: change.path, type: "blob", mode: "100644", content: change.content }],
    });
    valid(sha1(tree.sha));
    const commit = await host.github_create_commit({
      ...data,
      tree_sha: tree.sha,
      parent_sha: from.sha,
      message: change.message,
    });
    valid(sha1(commit.sha));
    valid(
      (await host.github_update_ref({
        ...data,
        branch_name: branch,
        expected_sha: from.sha,
        sha: commit.sha,
        force: false,
      })).success,
    );
    valid((await host.head(branch)).sha === commit.sha);
    return { branch, sha: commit.sha };
  }
  valid(from.sha === change.head);
  const pr = await host.github_create_pull_request({
    ...data,
    title: change.title,
    body: change.body,
    head: branch,
    base: "production",
    draft: true,
  });
  valid(pr.draft === true && pr.head_sha === from.sha && Number.isSafeInteger(pr.number));
  return { pr: pr.number, sha: from.sha };
}
export type Providers = {
  // The host must observe the exact reviewed production tree and live target
  // just before action. It also owns the Phase 4 step/readback/recovery journal.
  baseline: (
    target: string,
    releaseId: string,
    stepId: string,
  ) => Promise<{ production: string; matchesPlan: boolean; migrationAbsent?: boolean }>;
  supabase_apply_migration: (a: { project_id: string; name: string; query: string }) => Promise<unknown>;
  supabase_deploy_edge_function: (
    a: {
      project_id: string;
      name: string;
      entrypoint_path: string;
      verify_jwt: boolean;
      files: { name: string; content: string }[];
    },
  ) => Promise<unknown>;
  deployReviewedWorker: (name: string, bundle: string) => Promise<unknown>;
  reconcile: (r: Receipt, event: "step" | "uncertain") => Promise<void>;
};
export async function applyAuthorizedStep(
  host: Providers,
  claim: Claim,
  intent: Intent,
  release: string,
  step: string,
  input: Release,
) {
  const change = structuredClone(input);
  const receipt = await consume(claim, structuredClone(intent), change, release, step);
  try {
    const live = await host.baseline(receipt.resource, release, step);
    valid(
      receipt.target_sha && sha1(receipt.target_sha) && receipt.target_sha === live.production &&
        live.matchesPlan,
    );
    switch (change.operation) {
      case "migration":
        valid(live.migrationAbsent === true);
        await host.supabase_apply_migration({
          project_id: project,
          name: "reviewed_" + change.version,
          query: change.sql,
        });
        break;
      case "edge_deploy":
        await host.supabase_deploy_edge_function({
          project_id: project,
          name: change.name,
          entrypoint_path: "index.ts",
          verify_jwt: change.verify_jwt,
          files: change.files,
        });
        break;
      case "worker_deploy":
        await host.deployReviewedWorker(change.name, change.bundle);
        break;
      default:
        throw Error("Unsupported release operation");
    }
    await host.reconcile(receipt, "step");
  } catch {
    await host.reconcile(receipt, "uncertain");
    throw Error("Release requires provider readback. Do not replay.");
  }
}
