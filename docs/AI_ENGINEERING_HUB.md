# iCetak AI Engineering Hub

## Operating policy • KB-ENG-001 • 19 December 2026

Follow [AGENTS.md](../AGENTS.md) for the current release process and the [shared memory protocol](engineering/SHARED_MEMORY_PROTOCOL.md) for handoffs. Use authorized GitHub, Supabase and Cloudflare connections directly by default. Read the SOP from Drive. Routine work uses the branch, PR and owner-visible handoff as its audit trail. Missing MCP enrollment or an absent registry entry alone is not a blocker. Observe existing locks and stop conflicting writes.

Use iCetak Developer MCP when the owner requests it or a managed assignment or coordination operation needs it. Only these jobs require its lifecycle. Registry phases below describe the Hub design. They do not add a prerequisite to direct work.

## Source and boundaries

- Canonical source: production. Default GitHub branch remains main at the audit; branches diverge. Do not synchronize by a blind merge or delete old branches.
- Existing Cloudflare Workers Builds production trigger for the order app includes production and runs npm run build then npx wrangler deploy. The non-production trigger excludes production and uploads versions instead. Preview resources may still bind live services; do not use them for mutation tests without isolation.
- Direct Supabase migrations/Edge Function deploys and other Worker releases are separate release surfaces; a frontend PR or GitHub check does not fence them.
- Existing Roadmap AI Checker tables and append-only RPC log are for feature assessments, not a general-purpose engineering lease. Preserve their current contracts. Use the same owner-only Roadmap navigation for a separate engineering view.
- SOP Gate audit is an operational acknowledgement monitor, not a coding admission or release gate. Preserve its current operational behavior.
- Google Drive remains the authoritative operating SOP. AGENTS.md is the repository engineering entry point. Never expose private details in the public repository.

## Direct work and release evidence

1. Read AGENTS.md, required docs and current SOP. Record actual revision/time, latest production SHA and relevant runtime versions.
2. Record the sanitized task scope and resource set (paths, API contracts, database objects, functions, jobs, deploy targets) in an existing owner-visible handoff/draft PR before edits. Inspect current relevant PRs and commits; unregistered activity remains possible.
3. Work in an isolated branch/checkout. Maintain durable checkpoint and next action. Report blocks instead of guessing. Do not write to live resources for testing.
4. Update branch against current production and verify dependency/behavior compatibility before merge. One production release at a time, with explicit permitted release path, tests, live readback and rollback. Never treat an unmerged PR or successful upload as an authoritative deployed version.
5. Record release/verification evidence. Preserve incomplete work in PR/handoff rather than optimistic changelog.

Suggested handoff fields: task ID; agent and authorization scope; SOP version/rules and checked timestamp; objective and acceptance criteria; base SHA/branch/PR; resource claims; status and evidence level; files/DB/runtime changes; test results and untested paths; dependency and blocker; next action; release target/version and rollback; latest checkpoint timestamp.

## Implementation sequence and acceptance

| Phase | Scope | Acceptance |
| --- | --- | --- |
| 1 | Governance and baseline audit | AGENTS.md update and private SOP handoff; docs-only production-target PR and readback; default branch/protection and direct release gaps explicitly reported |
| 2 | Private engineering work registry | Owner-authorized identities, bounded read/write RPCs, task state and append-only events; retry/idempotency, auth/RLS, transitions, resume tests; no customer data |
| 3 | Coordination | Atomic claim/renew/release of canonical resources, lease expiry and monotonic fencing token; conflicting claims blocked, independent claims allowed, stale tokens rejected, interruption/resume tested |
| 4 | Release gates | Validate actual diff/resource scope, fresh base and tests; serialize merges and migrations/releases; verify correct project and source/live runtime; enforce via CI/restricted credentials, test drift, stale lease, failure and rollback paths; no bypass claim without evidence |
| 5 | Owner Engineering Monitor | Integrate in existing Roadmap, list active/blocked/stale/review/release/finished, history and PR references, filters, privacy/auth and hosted UI acceptance |
| 6 | MCP | Authenticated context, list/start/checkpoint/block/resume/finish/deploy-check endpoints wrapping same RPCs; explicit idempotency, least privilege and failure tests; no secret or arbitrary SQL endpoint |
| 7 | Roi Manager | Hub-managed assignments share the registry; dependency ordering, scoped dispatch and recovery; demonstrate actual parallel session capability before claiming it works |

## Design decisions to validate in Phase 2

Separate work state from evidence level. A blocked task keeps the last durable checkpoint; an expired lease is not proof of completion. Prefer explicit event history over overwriting a shared Markdown log. Use resource-specific locks rather than a global coding lock; serialize production release separately. Re-check resource scope when diff changes. Do not automatically merge overlapping behavior merely because GitHub reports mergeable. Design rollback around the exact previous runtime and intervening changes, not a blind restore.

Test cases include two independent tasks, two simultaneous claims on the same resource, expired owner attempting a write, lost checkpoint response and retry, unauthorized access, shared dependency with non-overlapping files, production advancing before merge, partial release and replay, and resumed agent inspecting the real checkpoint.

## Current limits / continuation

Phase 1 is documentation and read-only audit of existing release configuration. The existing default branch, branch protection, release credentials, all secondary Workers and direct backend deployment routes must be assessed before enforcement. No new tables, locks, CI gates, scheduler, MCP tools, hosted dashboard or autonomous delegation are enabled by this documentation. No production application release is required to review the proposed policy. Begin Phase 2 by checking current production, the Phase 1 PR and Roadmap work item; inspect existing owner ACL and use migrations with isolated regression tests before live rollout.
