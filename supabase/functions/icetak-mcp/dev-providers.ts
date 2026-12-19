// Server-owned destinations. Never proxy an arbitrary path, SQL statement or provider response.
import { sha } from "./protocol.ts";
export type Dict = Record<string, any>;
export type Reader = (url: string, init: RequestInit) => Promise<Response>;
const repo = "wings105/icetak-order-app-bolt";
const root = "https://api.github.com/repos/" + repo;
const hex = /^[0-9a-f]{40}$/;
export class SourceError extends Error {}
const fail = (what: string): never => {
  throw new SourceError(what);
};
const required = (value: string, code: string) => value || fail(code);
const redact = (s: string) =>
  s.replace(
    /(?:https?:\/\/\S+|eng_[a-f0-9]{64}|gh[pousr]_\S+|Bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.[\w-]+)/gi,
    "[redacted]",
  );
export const sources = (fetcher: Reader = fetch, env = (key: string) => Deno.env.get("DEV_" + key) || "") => {
  async function read(url: string, init: RequestInit = {}, limit = 1500000) {
    const response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(6500) });
    if (!response.ok || !response.body) fail("SOURCE_UNAVAILABLE");
    const stream = response.body!.getReader(), decoder = new TextDecoder();
    let count = 0, text = "";
    for (;;) {
      const part = await stream.read();
      if (part.done) return text + decoder.decode();
      if ((count += part.value.length) > limit) {
        await stream.cancel();
        fail("SOURCE_TOO_LARGE");
      }
      text += decoder.decode(part.value, { stream: true });
    }
  }
  async function gh(path: string) {
    const key = env("GITHUB_READ_TOKEN");
    return JSON.parse(
      await read(root + path, {
        headers: {
          "user-agent": "icetak-developer-mcp",
          accept: "application/vnd.github+json",
          ...(key ? { authorization: "Bearer " + key } : {}),
        },
      }),
    );
  }
  async function head() {
    const commit = (await gh("/git/ref/heads/production")).object?.sha;
    if (!hex.test(commit)) fail("BASELINE_UNAVAILABLE");
    return commit as string;
  }
  async function document(path: "AGENTS.md" | "docs/ARCHITECTURE.md" | "CHANGELOG.md", ref: string) {
    if (!hex.test(ref)) fail("INVALID_COMMIT");
    const file = await gh("/contents/" + path + "?ref=" + ref);
    if (file.encoding !== "base64" || !hex.test(file.sha) || !file.content) fail("DOCUMENT_UNAVAILABLE");
    const content = new TextDecoder().decode(Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0)));
    const max = path === "CHANGELOG.md" ? 10000 : 32000;
    return {
      path,
      ref,
      blob: file.sha,
      text: redact(content.slice(0, max)),
      truncated: content.length > max,
    };
  }
  // Deliberately scoped to governance sections in the two canonical Drive files.
  // No IDs, refresh credentials, operational details or document links in public source.
  async function sop() {
    const id = env("DRIVE_CLIENT_ID"),
      secret = env("DRIVE_CLIENT_SECRET"),
      refresh = env("DRIVE_REFRESH_TOKEN");
    const files = [env("MASTER_DOC_ID"), env("SYSTEM_DOC_ID")];
    if (!id || !secret || !refresh || files.some((x) => !/^[-_a-zA-Z0-9]{20,100}$/.test(x))) {
      fail("DRIVE_NOT_CONFIGURED");
    }
    const token = JSON.parse(
      await read("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({
          client_id: id,
          client_secret: secret,
          refresh_token: refresh,
          grant_type: "refresh_token",
        }),
      }, 16384),
    ).access_token;
    if (!token) fail("DRIVE_UNAVAILABLE");
    const docs = await Promise.all(files.map(async (file, i) => {
      const content = await read(
        "https://www.googleapis.com/drive/v3/files/" + file + "/export?mimeType=text%2Fplain",
        { headers: { authorization: "Bearer " + token } },
        500000,
      );
      const version = content.slice(0, 400).match(/\bv\d+\.\d+(?:\.\d+)?\b/)?.[0];
      const lines = content.split(/\r?\n/);
      const start = lines.findIndex((l) => l.includes("SOP FIRST POLICY") && l.includes("KB-GOV-001"));
      const rules = lines.filter((l) => /^KB-ENG-001\b/.test(l.trim()));
      if (
        !version || !rules.length || (!i && start < 0) ||
        !content.slice(0, 180).includes(i ? "Sistem, Scheduler" : "iCetak Master SOP")
      ) fail("SOP_FORMAT_CHANGED");
      if (!i) rules.unshift(...lines.slice(start, start + 4));
      if (rules.join("\n").length > 18000) fail("SOP_FORMAT_CHANGED");
      return { version: version!, sha256: await sha(content), rules: redact(rules.join("\n")) };
    }));
    return {
      sop: "drive",
      master: docs[0].version,
      system: docs[1].version,
      docs,
      checked_at: new Date().toISOString(),
      scope: "KB-GOV-001 and KB-ENG-001 only. Read applicable operational modules in Drive separately.",
    };
  }
  async function preflight(grants: string[], attest: boolean) {
    const base_sha = await head();
    if (!grants.includes("module:sop")) {
      if (attest && grants.includes("module:sop-attest")) return { base_sha, sop: "client_attestation" };
      fail("SOP_GRANT_REQUIRED");
    }
    try {
      const { sop: source, master, system, docs } = await sop();
      return { base_sha, sop: source, master, system, revisions: docs.map((d) => d.sha256) };
    } catch (e) {
      if (
        attest && grants.includes("module:sop-attest") && e instanceof SourceError &&
        e.message === "DRIVE_NOT_CONFIGURED"
      ) {
        return { base_sha, sop: "client_attestation" };
      }
      throw e;
    }
  }
  async function pull(pr: number) {
    if (!Number.isSafeInteger(pr) || pr < 1) fail("INVALID_PR");
    const p = await gh("/pulls/" + pr);
    if (
      p.base?.repo?.full_name !== repo || p.head?.repo?.full_name !== repo || p.base.ref !== "production" ||
      !hex.test(p.head.sha) || !hex.test(p.base.sha)
    ) fail("UNTRUSTED_PR");
    // Only GitHub's identity and request metadata can establish this route.
    // A caller, title, branch name or client assertion cannot opt into it.
    const owner = p.base.repo.owner;
    const ownerPrNoRequests = owner?.type === "User" && owner.login === repo.split("/")[0] &&
      Number.isSafeInteger(owner.id) && owner.id > 0 &&
      p.user?.type === "User" && p.user.id === owner.id && p.user.login === owner.login &&
      Number.isSafeInteger(p.base.repo.id) && p.base.repo.id > 0 && p.base.repo.id === p.head.repo.id &&
      (p.requested_reviewers === undefined ||
        (Array.isArray(p.requested_reviewers) && p.requested_reviewers.length === 0)) &&
      (p.requested_teams === undefined || (Array.isArray(p.requested_teams) && p.requested_teams.length === 0));
    return {
      pr,
      head: p.head.sha,
      branch: p.head.ref,
      author: p.user?.id,
      owner_pr_no_requests: ownerPrNoRequests,
      base_sha: p.base.sha,
      open: p.state === "open",
      draft: p.draft,
      mergeable: p.mergeable === true,
      changed_files: p.changed_files,
    };
  }
  async function gate(pr: number, grants: string[]) {
    const baseline = await preflight(grants, false);
    const p = await pull(pr);
    if (
      !p.open || p.draft !== false || !p.mergeable || p.base_sha !== baseline.base_sha ||
      p.head === baseline.base_sha ||
      !Number.isInteger(p.changed_files) || p.changed_files < 1 || p.changed_files > 50
    ) fail("PR_NOT_READY");
    const [diff, checks, cmp, status, reviews] = await Promise.all([
      gh("/pulls/" + pr + "/files?per_page=100"),
      gh("/commits/" + p.head + "/check-runs?per_page=100"),
      gh("/compare/" + baseline.base_sha + "..." + p.head + "?per_page=1"),
      gh("/commits/" + p.head + "/status?per_page=100"),
      gh("/pulls/" + pr + "/reviews?per_page=100"),
    ]);
    if (
      cmp.merge_base_commit?.sha !== baseline.base_sha || cmp.status !== "ahead" ||
      diff.length !== p.changed_files
    ) fail("BASE_OR_DIFF_DRIFT");
    const files = [
      ...new Set<string>(
        diff.flatMap((f: Dict) => [f.filename, ...(f.previous_filename ? [f.previous_filename] : [])]),
      ),
    ].sort();
    const runs = checks.check_runs;
    const passed = (r: Dict) =>
      r.status === "completed" && r.conclusion === "success" && r.head_sha === p.head;
    const technical = new Set([
      "agent-sql",
      "mcp-transport",
      "release-regression",
      "concurrent-postgres",
      "isolated-postgres",
      "monitor-browser",
      "monitor-sql",
      "deno-check",
      "sql-hardening-test",
    ]);
    const trusted = (r: Dict) => r.app?.slug === "github-actions" && passed(r);
    if (!Array.isArray(reviews)) fail("CI_OR_REVIEW_REQUIRED");
    const independent = reviews.some((r: Dict) =>
      r.state === "APPROVED" && Number.isSafeInteger(p.author) && Number.isSafeInteger(r.user?.id) &&
      r.user.id !== p.author && r.commit_id === p.head &&
      ["MEMBER", "OWNER", "COLLABORATOR"].includes(r.author_association)
    );
    // A clean owner PR may go to the existing owner decision. Never create
    // an approval or override an existing review, including a dismissed one.
    const ownerPr = p.owner_pr_no_requests && reviews.length === 0;
    if (
      !runs.length || runs.length !== checks.total_count || runs.length >= 100 ||
      runs.some((r: Dict) => !passed(r)) ||
      !runs.some((r: Dict) => trusted(r) && r.name === "preflight") ||
      !runs.some((r: Dict) => trusted(r) && technical.has(r.name)) ||
      status.total_count !== status.statuses?.length || (status.total_count && status.state !== "success") ||
      reviews.length >= 100 || reviews.some((r: Dict) => r.state === "CHANGES_REQUESTED") ||
      !(independent || ownerPr)
    ) {
      fail("CI_OR_REVIEW_REQUIRED");
    }
    if ((await head()) !== baseline.base_sha || JSON.stringify(await pull(pr)) !== JSON.stringify(p)) {
      fail("PR_DRIFT");
    }
    if (ownerPr) {
      // Verify outstanding requests separately, even when the PR payload
      // omits those fields. A submitted request moves into the reviews list.
      const requests = await gh("/pulls/" + pr + "/requested_reviewers");
      if (
        !Array.isArray(requests?.users) || requests.users.length !== 0 ||
        !Array.isArray(requests?.teams) || requests.teams.length !== 0
      ) fail("CI_OR_REVIEW_REQUIRED");
      const latest = await gh("/pulls/" + pr + "/reviews?per_page=100");
      if (!Array.isArray(latest) || latest.length !== 0) fail("PR_DRIFT");
    }
    return {
      ...baseline,
      pr,
      branch: p.branch,
      head: p.head,
      files,
      review_mode: ownerPr ? "owner_pr_ci" : "independent",
      passed: true,
      check_ids: runs.map((r: Dict) => r.id),
      checked_at: new Date().toISOString(),
    };
  }
  async function provider(resource: string) {
    const [kind, name, ...rest] = resource.split(":");
    if (rest.length || !/^[a-z0-9][a-z0-9_-]{0,90}$/.test(name)) fail("INVALID_RESOURCE");
    if (kind === "edge") {
      const key = required(env("SUPABASE_READ_TOKEN"), "EDGE_NOT_CONFIGURED");
      const f = JSON.parse(
        await read("https://api.supabase.com/v1/projects/buivecgahhmrhlmfujgt/functions/" + name, {
          headers: { authorization: "Bearer " + key },
        }),
      );
      if (f.slug !== name || !Number.isInteger(f.version)) fail("EDGE_UNAVAILABLE");
      return {
        resource,
        status: f.status,
        version: f.version,
        updated_at: f.updated_at,
        verify_jwt: f.verify_jwt,
      };
    }
    if (kind === "worker") {
      const account = env("CLOUDFLARE_ACCOUNT"), key = env("CLOUDFLARE_READ_TOKEN");
      if (!/^[a-f0-9]{32}$/.test(account) || !key) fail("WORKER_NOT_CONFIGURED");
      const d = JSON.parse(
        await read(
          "https://api.cloudflare.com/client/v4/accounts/" + account + "/workers/scripts/" + name +
            "/deployments",
          { headers: { authorization: "Bearer " + key } },
        ),
      );
      if (!d.success || !Array.isArray(d.result?.deployments)) fail("WORKER_UNAVAILABLE");
      return {
        resource,
        deployments: d.result.deployments.slice(0, 4).map((x: Dict) => ({
          id: x.id,
          created_on: x.created_on,
          versions: x.versions?.map((v: Dict) => ({ version: v.version_id, percentage: v.percentage })),
        })),
      };
    }
    return fail("INVALID_RESOURCE");
  }
  return { head, document, sop, preflight, pull, gate, provider };
};
