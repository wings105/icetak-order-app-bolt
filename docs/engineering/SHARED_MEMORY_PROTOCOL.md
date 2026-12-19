# Shared engineering memory (KB-ENG-001)
Owner policy, 19 December 2026 MYT. Applies to all iCetak engineering agents. Follow [AGENTS.md](../../AGENTS.md).

## What is authoritative
| Record | Purpose | Not a substitute for |
| --- | --- | --- |
| Private Master SOP and module 04 | Current rules and owner decisions | Actual implementation |
| Engineering Registry / events | Work identity, scope, claims, checkpoint, blocker, next action | Provider execution evidence |
| GitHub production, PR and commits | Exact source changes and review history | Live runtime or data state |
| Supabase migration history / runtime, Cloudflare deployment history | Actual applied changes | Verified business behavior |
| Roadmap AI Checker | Feature assessment and progress history | Agent identity or resource lease |
| CHANGELOG.md | Verified meaningful change/release summary | Full task history |
| Engineering Monitor | Read view of registered work | All external AI sessions |

## Agent routine (owner need not manage forms)
1. Read current private SOP, canonical AGENTS.md, current production SHA and prior task/checkpoint/PR. Read actual provider state relevant to the objective. Record real versions/time, not a guessed receipt.
2. Default to direct GitHub, Supabase and Cloudflare tools. Record scope and conflicts in a sanitized PR or owner-visible handoff. Independent work can proceed in parallel. Respect active locks. Direct work does not need MCP bootstrap, enrollment, registry entries or claims.
3. Only use Developer MCP for an explicit request, a Hub-managed assignment or coordination that requires it. For such work verify identity, check in or resume the assigned task, claim the exact scope and maintain the lease. Never bypass provider permissions or claim another agent’s work.
4. Checkpoint at implementation/test/release/interruption boundaries. Capture scope, branch, commit/PR, changed files, project and actual migration version, deployed runtime, evidence, unresolved problems, rollback and next action. Preserve append-only history.
5. For managed work, check out before returning the result. For unfinished work preserve the last checkpoint, blocker and next action, not a false completed state. Release claims through the contract where applicable. A crash/timeout may leave a stale heartbeat; expiry is not proof of success. The next agent revalidates and resumes safely.
6. For Roadmap work, update the authorized existing private item and its history. Add a meaningful verified change to CHANGELOG.md with the appropriate verification label; never claim production based on a build alone. Reconcile exact applied migrations in the canonical repository without replay.

## Automation boundary
The registry and scoped MCP backend are deployed, and owner Manager provides enrollment, stopped-task assignment and advisory plans. Compatible clients still need authorized credentials. Opening an arbitrary AI tab is not observable from iCetak; no client interception or autonomous dispatch is established. Provider-side enforcement remains incomplete. A read-only watch can detect observed unregistered activity or stalled work, but must not impersonate, invent completion, renew another agent's lease, or automatically deploy. An unregistered direct PR is normal and alone warrants no alert. Use the established owner-approved release route and required approvals. The owner should only be interrupted for meaningful access, business or safety decisions, not routine technical work.

Do not store raw tokens, customer details, private SOP URLs or sensitive operational settings in this public repo. Keep actual evidence and sensitive context in authorized private systems.
