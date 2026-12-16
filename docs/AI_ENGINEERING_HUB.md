# iCetak AI Engineering Hub

Status: Phases 1–7 implemented; PR #305 Manager merged and deployed, scoped MCP backend live. Client enrollment, independently authenticated hosted agent acceptance and mandatory provider enforcement remain incomplete. For current agent lifecycle see [Shared engineering memory](engineering/SHARED_MEMORY_PROTOCOL.md). The phase table below is the original acceptance plan, not a claim that all acceptance criteria are met.

## Source and boundaries

- Canonical source: production. Default GitHub branch remains main at the audit; branches diverge. Do not synchronize by a blind merge or delete old branches.
- Existing Cloudflare Workers Builds production trigger for the order app includes production and runs npm run build then npx wrangler deploy. The non-production trigger excludes production and uploads versions instead. Preview resources may still bind live services; do not use them for mutation tests without isolation.
- Direct Supabase migrations/Edge Function deploys and other Worker releases are separate release surfaces; a frontend PR or GitHub check does not fence them.
- Existing Roadmap AI Checker tables and append-only RPC log are for feature assessments, not a general-purpose engineering lease. Preserve their current contracts. Use the same owner-only Roadmap navigation for a separate engineering view.
- SOP Gate audit is an operational acknowledgement monitor, not a coding admission or release gate. Preserve its current operational behavior.
- Google Drive remains the authoritative operating SOP. AGENTS.md is the repository engineering entry point. Never expose private details in the public repository.

## Interim protocol (before Hub enforcement)

1. Read AGENTS.md, required docs and current SOP. Record actual revision/time, latest production SHA and relevant runtime versions.
2. Log a sanitized task claim and declared resource set (paths, API contracts, database objects, functions, jobs, deploy targets) in an existing owner-visible handoff/draft PR before edits. Inspect current relevant PRs and commits; unregistered activity remains possible.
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
| 7 | Roi Manager | Direct and delegated assignments use same registry; dependency ordering, scoped dispatch and recovery; demonstrate actual parallel session capability before claiming it works |

## Design decisions to validate in Phase 2

Separate work state from evidence level. A blocked task keeps the last durable checkpoint; an expired lease is not proof of completion. Prefer explicit event history over overwriting a shared Markdown log. Use resource-specific locks rather than a global coding lock; serialize production release separately. Re-check resource scope when diff changes. Do not automatically merge overlapping behavior merely because GitHub reports mergeable. Design rollback around the exact previous runtime and intervening changes, not a blind restore.

Test cases include two independent tasks, two simultaneous claims on the same resource, expired owner attempting a write, lost checkpoint response and retry, unauthorized access, shared dependency with non-overlapping files, production advancing before merge, partial release and replay, and resumed agent inspecting the real checkpoint.

## Current limits / continuation

Registry, resource leases, advisory release ledger, Engineering Monitor, scoped MCP and owner Manager are deployed (PRs #298–#305). PR #305 production commit 7d2377d and applied migration 20261216154512 were confirmed. Owner dashboard was observed in the hosted UI; engineering credential/client acceptance and independent AI dispatch are not yet proven. No mandatory provider gate is established. GitHub branch protection/default branch and direct deployment credential controls remain separate release-enforcement work. Use the shared-memory lifecycle; report blocked access honestly, and do not replay applied migrations.
