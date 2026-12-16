# Engineering Hub Phase 2 — private registry candidate

Status: ATTEMPTED; no live database migration. Phase 1 governance PR #297 is merged into production. This package is deliberately under ops, not the auto-migration directory. It changes no existing application/operational schema.

## Authorization and scope
The initial RPC pilot is for a signed-in, active iCetak owner only, using the existing database-backed roadmap_owner ACL. The caller's actual auth.uid is recorded; agent and session identifiers are self-reported labels, not distinct authenticated agent identities. An ordinary staff/customer, inactive owner, anonymous user and service_role without an authenticated owner identity are not authorized. Separate agent credentials and scoped delegation belong in Phase 6; do not give agents a service-role key.

Private schema icetak_engineering: tasks + events, RLS enabled, no direct client table grants, explicit revocation of defaults, append-only event triggers. Public invoker RPC wrappers call narrowly scoped private helpers with pinned empty search_path and explicit owner check. The application cannot rewrite history; privileged database administrators can still change/drop database objects. No external calls, jobs, customer records or new user permissions.

## API contract
- icetak_engineering_mutate(action, task_id, request_id, session_id, expected_version, payload) returns the exact snapshot for a successful action. Every successful mutation atomically appends one event; per-task advisory lock serializes concurrent mutations. Exact retries return their original snapshot, reused request IDs with changed arguments fail. On a stale version, read current task/history instead of retrying blindly.
- start: new UUID task/request/session, expected_version=0. Require objective, title, agent, module, isolated branch, full production base SHA, resources, SOP/module versions, actual ISO timestamp, KB-GOV-001 and KB-ENG-001, next action.
- checkpoint: summary and next action; optional files/resources, commit/PR references, evidence and rollback. Metadata is latest reported values; previous snapshots are preserved.
- heartbeat: empty payload, current session/version. Records server time; stale activity is observable, not automatically terminated.
- block: summary, blocker and next action. interrupt: summary and next action. Resume requires stopped state, fresh preflight fields, new session, latest version; old session cannot mutate. Original task title/objective/base are immutable.
- testing -> ready_for_review -> releasing: explicit transitions. These report status only; they do not grant permission to merge/deploy. finish only from testing/review/releasing with explicit reported verification evidence; cannot update finished task.
- icetak_engineering_read(task_id=null,status=null,after_version=0,limit=50,offset=0): bounded list or exact task and cursor-paged events; max 100.
- Evidence level is agent-reported, not independently verified. Resource declarations are not cross-task locks; Phase 3 handles leases, fencing and overlap detection. No scheduler, dashboard or MCP exposed by this package.

## Safe testing and rollout
Use PostgreSQL 17 isolated container only: fixture.sql, registry.sql, test_registry.sql. Fixture recreates a minimal owner ACL and intentionally permissive default grants to test revocations. No production URL or credentials. Test status must come from CI output, not the existence of a test file. The fixture is not a substitute for signed-in Supabase/PostgREST acceptance or real concurrent-session tests.
Before live rollout: confirm CI, inspect exact current production and deployed SQL, verify schema not already used/exposed, review privileges and advisor baseline, promote reviewed SQL as a new migration using the project's normal migration procedure, apply only after release coordination, read back definitions/grants/RLS, run bounded owner-authenticated acceptance with synthetic task labels, and check advisors. Do not execute fixture.sql or test_registry.sql on live. Keep rollback non-destructive: revoke wrapper/helper execution to stop new work; retain task/event history. Do not drop tables containing real history.
