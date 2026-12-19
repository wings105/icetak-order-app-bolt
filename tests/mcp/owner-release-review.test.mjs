import test from "node:test";
import assert from "node:assert/strict";
import { sources } from "../../supabase/functions/icetak-mcp/dev-providers.ts";

const repo = "wings105/icetak-order-app-bolt";
const base = "a".repeat(40), head = "b".repeat(40);
const owner = { id: 21, login: "wings105", type: "User" };
const author = { id: 22, login: "contributor", type: "User" };
const approved = { state: "APPROVED", user: { id: 23 }, author_association: "COLLABORATOR", commit_id: head };

function fixture(options = {}) {
  const origin = { id: 101, full_name: repo, owner };
  const pull = {
    base: { sha: base, ref: "production", repo: origin },
    head: { sha: head, ref: "dev/test", repo: origin },
    user: owner, requested_reviewers: [], requested_teams: [],
    state: "open", draft: false, mergeable: true, changed_files: 1, ...options.pull,
  };
  const runs = (options.names ?? ["preflight", "mcp-transport", "agent-sql"]).map((name, i) => ({
    id: i + 1, name, head_sha: head, status: "completed", conclusion: "success",
    app: { slug: "github-actions" }, ...(i === 0 ? options.first : {}),
  }));
  let reads = 0, reviewReads = 0;
  // All requests, including Drive reads, terminate inside this fixture.
  const read = async (input, init) => {
    const u = new URL(input), path = u.pathname;
    assert.equal(init.redirect, "error");
    if (u.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "fixture" });
    if (u.hostname === "www.googleapis.com") {
      const title = path.includes("master")
        ? "iCetak Master SOP\nv1.1\nSOP FIRST POLICY KB-GOV-001\n"
        : "Sistem, Scheduler & Audit Automasi\nv1.1\n";
      return new Response(title + "KB-ENG-001 | test only");
    }
    assert.equal(u.hostname, "api.github.com");
    assert.ok(path.startsWith("/repos/" + repo + "/"));
    if (path.endsWith("/git/ref/heads/production")) return Response.json({ object: { sha: base } });
    if (path.endsWith("/pulls/77")) return Response.json(++reads === 1 ? pull : { ...pull, ...options.later });
    if (path.endsWith("/files")) return Response.json(options.files ?? [{ filename: "src/example.ts" }]);
    if (path.endsWith("/requested_reviewers")) return Response.json(options.requests ?? { users: [], teams: [] });
    if (path.endsWith("/reviews")) {
      if (++reviewReads > 1 && "laterReviews" in options) return Response.json(options.laterReviews);
      return Response.json("reviews" in options ? options.reviews : []);
    }
    if (path.endsWith("/check-runs")) return Response.json({ total_count: options.total ?? runs.length, check_runs: runs });
    if (path.endsWith("/status")) return Response.json(options.status ?? { total_count: 0, statuses: [] });
    if (path.includes("/compare/")) return Response.json({ merge_base_commit: { sha: options.ancestor ?? base }, status: "ahead" });
    assert.fail("Unexpected URL " + path);
  };
  const env = k => ({ MASTER_DOC_ID: "master".padEnd(30, "1"), SYSTEM_DOC_ID: "system".padEnd(30, "2") })[k] ?? "fixture";
  return sources(read, env).gate(77, options.grants ?? ["module:sop"]);
}

test("independent review from an eligible collaborator on current head still works", async () => {
  const evidence = await fixture({ pull: { user: author }, reviews: [approved] });
  assert.equal(evidence.head, head);
  assert.equal(evidence.review_mode, "independent");
  assert.equal(evidence.passed, true);
  assert.equal(evidence.authorized, undefined);
  assert.equal(evidence.deployed, undefined);
});

for (const [title, options, error] of [
  ["client SOP receipt", { grants: ["module:sop-attest"] }, "SOP_GRANT_REQUIRED"],
  ["non-owner without independent review", { pull: { user: author } }],
  ["missing identity", { pull: { user: {} } }],
  ["login without matching GitHub id", { pull: { user: { ...owner, id: 22 } } }],
  ["id without matching login", { pull: { user: { ...owner, login: "other" } } }],
  ["bot author", { pull: { user: { ...owner, type: "Bot" } } }],
  ["missing owner", { pull: { base: { ref: "production", sha: base, repo: { full_name: repo, id: 101 } } } }],
  ["pending reviewer", { pull: { requested_reviewers: [author] } }],
  ["pending team", { pull: { requested_teams: [{ id: 1 }] } }],
  ["incomplete reviewer metadata", { pull: { requested_reviewers: null } }],
  ["newly assigned reviewer", { requests: { users: [author], teams: [] } }],
  ["newly assigned team", { requests: { users: [], teams: [{ id: 7 }] } }],
  ["incomplete review requests", { requests: { users: [] } }],
  ["malformed review history", { reviews: {} }],
  ["dismissed approval", { reviews: [{ ...approved, state: "DISMISSED" }] }],
  ["new objection between reads", { laterReviews: [{ state: "CHANGES_REQUESTED" }] }, "PR_DRIFT"],
  ["new incomplete review history", { laterReviews: null }, "PR_DRIFT"],
  ["owner mismatch across repositories", { pull: { head: { sha: head, ref: "topic", repo: { id: 99, full_name: repo } } } }],
  ["self approval", { reviews: [{ ...approved, user: owner }] }],
  ["stale approval", { reviews: [{ ...approved, commit_id: base }] }],
  ["ineligible reviewer", { reviews: [{ ...approved, author_association: "NONE" }] }],
  ["outstanding objection", { reviews: [approved, { state: "CHANGES_REQUESTED" }] }],
  ["incomplete review pagination", { reviews: Array(100).fill(approved) }],
  ["draft", { pull: { draft: true } }, "PR_NOT_READY"],
  ["unmergeable", { pull: { mergeable: false } }, "PR_NOT_READY"],
  ["stale production", { ancestor: "c".repeat(40) }, "BASE_OR_DIFF_DRIFT"],
  ["changed file count mismatch", { files: [] }, "BASE_OR_DIFF_DRIFT"],
  ["absent preflight", { names: ["agent-sql"] }],
  ["untrusted preflight", { first: { app: { slug: "third-party" } } }],
  ["missing technical tests", { names: ["preflight", "guard"] }],
  ["failed CI", { first: { conclusion: "failure" } }],
  ["old commit", { first: { head_sha: base } }],
  ["pending check", { first: { status: "in_progress" } }],
  ["truncated checks", { total: 5 }],
  ["failed status", { status: { total_count: 1, statuses: [{}], state: "failure" } }],
  ["PR drift", { reviews: [approved], later: { draft: true } }, "PR_DRIFT"],
]) test("blocks " + title, async () => {
  await assert.rejects(fixture(options), new RegExp(error ?? "CI_OR_REVIEW_REQUIRED"));
});

for (const names of [
  ["preflight", "agent-sql", "mcp-transport", "release-regression", "monitor-sql", "monitor-browser"],
  ["preflight", "deno-check", "studio", "guard"],
]) test("sole repository owner can request an owner decision after " + names[1], async () => {
  const evidence = await fixture({ names });
  assert.equal(evidence.passed, true);
  assert.equal(evidence.review_mode, "owner_pr_ci");
  assert.equal(evidence.head, head);
  assert.equal(evidence.base_sha, base);
  assert.deepEqual(evidence.files, ["src/example.ts"]);
  assert.equal(evidence.authorized, undefined);
  assert.equal(evidence.deployed, undefined);
});

test("rejects a new pending reviewer after CI read", async () => {
  await assert.rejects(fixture({ later: { requested_reviewers: [author] } }), /PR_DRIFT/);
});

test("requires a clean server read even when inline requests are omitted", async () => {
  const pull = { requested_reviewers: undefined, requested_teams: undefined };
  assert.equal((await fixture({ pull })).review_mode, "owner_pr_ci");
  await assert.rejects(fixture({ pull, requests: { teams: [] } }), /CI_OR_REVIEW_REQUIRED/);
});
