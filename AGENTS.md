# iCetak AI / Engineering Operating Guide

This file is the first document any coding agent must read before changing this repository.

## Production source of truth

- Repository: `wings105/icetak-order-app-bolt`
- Live code branch: `production`
- Do not assume `main` is current production. The branches have diverged.
- Before editing, inspect the latest `production` head and the files relevant to the requested subsystem.
- Supabase is authoritative for live backend state. Repository migrations and function source explain intended state, but live Supabase must be checked before risky backend work.

## Production Supabase projects

### Order System
- Project name: `icetak-order-system`
- Project ref: `buivecgahhmrhlmfujgt`
- Owns canonical orders, order items, payments, production components, ClickUp sync, shipping/tracking, admin backend, QRPay draft lifecycle, pickup checkout, customer master/CRM, marketplace data and operational settings.

### Unified Inbox
- Project name: `icetak-unified-inbox`
- Project ref: `uujcqcsfghqkukaydruc`
- Owns conversations/messages, WasapFlow inbox ingestion, message media, conversation AI/triage, quick snippets, Shopee chat ingestion, external order summaries and chat-driven order extraction triggers.

Do not move responsibility between these projects casually. Cross-project bridges are deliberate.

## Roadmap and changelog responsibilities

- Before checking or updating any roadmap feature, read [AI Checker rules](docs/roadmap/AI_CHECKER_README.md). Read its current run/history, persist a `start` log before implementation inspection, save checkpoints, and `finish` with evidence and next steps. Use the atomic `icetak_roadmap_ai_check` contract; never infer checked/completed from opening a card or an old changelog. The owner authorizes scoped progress/priority metadata updates when asking the checker to check an item; preserve unrelated work and do not re-request that authorization.
- Start with [docs/roadmap/README.md](docs/roadmap/README.md) when the task comes from an iCetak roadmap feature; use its Markdown contract and acceptance checklist.
- A new feature proposal belongs in Supabase Roadmap before claiming it is being developed. Planned, Building, Testing and Completed are owner-visible states, not substitutes for verification evidence.
- `CHANGELOG.md` is the chronological engineering release ledger; roadmap feature status is **not** automatically changed based on a changelog entry.
- The production build generates `/roadmap-changelog.json` from release-tagged bullets in `CHANGELOG.md`; never edit the generated JSON as the source of truth.
- When a feature is truly verified, record scope, test surface, release/deployment evidence, remaining unverified paths and relevant subsystem document before updating roadmap status.
- Public roadmap summaries and checked-in Markdown **must exclude customer records, credentials, sensitive amounts and private automation settings**.
- Keep feature-specific bullet highlights and acceptance criteria readable for the owner. Distinguish a verified backend, a tested browser component, and a signed-in hosted operational test.
- Read the current **production** branch as the active implementation; main can be behind or divergent.

## Owner rule: review roadmap after every feature upgrade

Owner instruction (25 October 2026): after upgrading any iCetak feature, check the matching live roadmap item and **suggest its latest progress percentage and status**.

- Read the current item in `public.icetak_roadmap_items` and its acceptance criteria; do not rely only on Markdown, changelog or chat memory.
- Compare the implemented scope and observable verification evidence with the remaining work. State the proposed progress % as an estimate, explain what is ready and what is still pending, and name the matching roadmap feature.
- Include this roadmap suggestion in the final handoff for every feature upgrade, even when the owner did not separately ask about roadmap.
- When the owner has authorized the roadmap update, update the existing item rather than creating a duplicate, correct stale summary/highlights, preserve visibility, and append a progress history entry. Verify the saved status and percentage.
- Otherwise suggest the change; do not silently mark a feature Completed. Do not re-request permission already granted in the session.
- A passing build, merged PR or deployed asset alone does not justify 100%. Separate controlled UI/backend verification, hosted owner QA, provider acceptance and actual delivery evidence.
- Keep customer data, private amounts and automation secrets out of public summaries and repository documentation.

## Required reading order

1. `AGENTS.md`
2. `docs/PRODUCTION_STATE.md`
3. `docs/ARCHITECTURE.md`
4. `docs/VERIFICATION_PROTOCOL.md`
5. The subsystem-specific document for the requested work
6. Relevant source files, latest migrations and live Supabase state
7. `docs/DECISIONS.md` before changing architecture
8. `docs/DEPLOYMENT_RUNBOOK.md` before deployment/backend changes

## Multi-agent engineering governance (KB-ENG-001)

Applies to every coding agent, whether assigned directly by the owner or through Roi. This policy is a required operating procedure, not a claim that automated enforcement already exists. See [Engineering Hub phase plan and interim handoff](docs/AI_ENGINEERING_HUB.md).

### Mandatory preflight — before changes
- Explicitly fetch and record the latest `production` commit SHA. GitHub's default branch may still be `main`; never use it as a fallback or target a new production PR to it.
- Read this guide, the required engineering documents above, and the current private Google Drive document titled **iCetak Master SOP** plus **04 • Sistem, Scheduler & Audit Automasi** and any affected operating modules, using the owner's existing access. Record the actual versions, rules and MYT read time; no fabricated receipts. If required SOP or source access is unavailable, log the blocker and do not make dependent mutations.
- Inspect current open/draft PRs, recent production commits, relevant live backend state (read-only), and the work registry when available. Identify overlapping files, modules, shared API/data contracts, Edge Functions, migrations, triggers and deployments. Git mergeability alone does not establish behavioral compatibility.
- Before edits, create a private engineering work record via the Hub when available. Until then use an owner-visible, appropriately sanitized draft PR/handoff (or owner-only roadmap note) as the work record; never repurpose operational audit rows. Record task ID, agent, owner objective, base SHA, planned resource scope, status, dependency/blocker and next action. Do not put customer data, credentials, private settings or private SOP links in this public repository.
- Create a unique task branch and separate worktree/checkout from the verified production SHA. Do not push directly to production/main, overwrite shared branches, force-push or modify unrelated work. Never resolve a conflict by blindly choosing ours/theirs.
- If overlapping or uncertain, coordinate with the other agent using the shared record and stop only the affected writes. Safe independent work can continue. The atomic claim service is deployed; manual scope declarations without a valid lease are advisory, not locks; absence of a PR is not proof that no agent is active.

### Engineering MCP protocol (backend deployed; client enrollment pending)
- When an owner-provisioned engineering-only MCP connection is verified available, call engineering_context before editing, then engineering_start (or authorized engineering_resume), engineering_claim for exact declared resources, engineering_heartbeat before lease expiry, and engineering_checkpoint at every durable boundary. On conflict/block use engineering_blocked; test with engineering_testing and record evidence with engineering_ready_for_review or engineering_finish. Use fresh task versions and idempotent request UUIDs. Never treat a replayed token or an expired lease as current authority.
- Separate authenticated identities require separately enrolled credentials; two tabs sharing a token are not distinct agent identities. No operational or provider credentials may be embedded in a brief, repo or log. An owner must explicitly assign a stopped task before a different agent resumes it. Do not self-enroll or impersonate another agent.
- engineering_deploy_check is advisory only and never authorizes merge/migration/deployment. Mandatory provider enforcement remains incomplete. Until hosted MCP pilot/credentials are confirmed, continue the existing owner-visible handoff protocol and report the access blocker; do not pretend a task is registered or locked.
- See [Phase 6 PR #302](https://github.com/wings105/icetak-order-app-bolt/pull/302). Existing order/WhatsApp/Mention Roi OAuth tools retain their existing permissions; never replace live MCP source from a stale repository baseline.

### Shared engineering memory and automatic lifecycle (owner standing instruction)
- On every iCetak engineering request in any AI client (Roi, direct ChatGPT, Work, Codex or other agent), the agent owns the routine check-in, coordination, documentation and check-out. The owner gives the objective; do not ask the owner to type resource keys, JSON, summaries or copy checkpoints between sessions.
- Before investigating or changing GitHub/Supabase, bootstrap with current private SOP, canonical AGENTS.md, latest production SHA, registry, relevant checkpoints and existing PRs. Only the read-only calls necessary to obtain this context may precede check-in. Log engineering investigations as well as implementation; routine customer/order operations follow their separate operational SOP. If mandatory context is unavailable, record a blocker and stop dependent writes.
- Use the authenticated engineering MCP lifecycle whenever available: context, start/resume, claim, heartbeat, checkpoint, testing, finish/blocked and release claims. The scoped identity, lease and evidence rules still apply. Never forge an agent identity or silently use owner credentials. When MCP is unavailable, use the existing authorized private Roadmap checker for the matching feature and a sanitized PR/handoff on an isolated branch; explicitly label unregistered/unlocked work. If coordination cannot establish a safe write scope, stop affected writes. A fallback log is not a lock.
- Before ending, save the actual changed files, DB migration version/project, Edge/Worker runtime target, PR and commit, tests, observed result, rollback, remaining work and next action. Link to original evidence; don't duplicate entire logs. Work that is incomplete stays blocked/interrupted/ready for review, never falsely finished. Update the matching Roadmap item with history when authorized. Changelog records only meaningful verified/released changes, not intentions. See [shared-memory protocol](docs/engineering/SHARED_MEMORY_PROTOCOL.md).
- A later AI reads the durable record, not the previous chat transcript, then rechecks actual provider state. Observed GitHub/Supabase activity is not proof that a particular AI checked in, holds a lock, completed work, or has permission. No auto-dispatch or universal provider enforcement is claimed.

### Work and handoff
- Keep changes within the claimed scope. Re-check and record any expanded scope before editing it. Save durable checkpoints after implementation, tests, blocking issues, before release, and before ending/interruption. Include changed files/resource names, commit/PR, test evidence and what was not tested, next action, and any actual live release/rollback state.
- Use workflow states queued, working, blocked, testing, ready_for_review, releasing, finished, interrupted. Keep them distinct from evidence states ATTEMPTED, VERIFIED and PRODUCTION. Progress is evidence-based, not a guessed completion claim.
- On resume, read the latest checkpoint and open PR, re-fetch production and live runtime versions, inspect other relevant work, and revalidate the resource scope. Do not restart from memory or silently take over another agent's work. The deployed lease service supports expiry, heartbeats and fencing; provider writes outside the Hub are not fenced.
- Roi may plan and coordinate multiple work items using the same records as directly assigned agents. Delegate only where the tool actually supports it; never claim independent agent sessions are running without evidence.

### Review, approval and release
- Continue authorized low-risk coding, local/isolated tests, documentation and PR preparation without asking the owner to approve routine technical steps again. Approval to code or a platform tool approval is not blanket authorization to change production.
- Open PRs against `production`, using the latest compatible baseline; report intended effects, risks, overlapping PRs/resources, changes, test evidence, rollback and deployment target. Recheck the current production head and deployed versions before merge; if the baseline changed, integrate carefully and rerun affected tests including cross-module workflows. Preserve all intervening changes.
- Perform work in parallel but serialize production releases. Until an enforced deployment gate is verified, coordinate one release at a time through the owner-approved release path. Do not deploy Supabase live or apply migrations from a stale or unmerged patch. For an explicitly authorized emergency exception, record exact live/source baselines, approved scope, checks, rollback and immediately reconcile the canonical source; do not reapply a migration already live.
- Never bypass existing authentication, provider safeguards or mandatory platform approvals. Use isolated/synthetic test data and mock outbound integrations. No real customer messages, orders, payment/shipping mutations or historical backfills from testing.
- Ask Zaim only for decisions requiring authorization or material business/risk judgment (pricing, payments, destructive/irreversible data changes, access/security, changes to live business rules, unresolved risky conflicts). Explain in Malay/plain language what will change, affected system/customer impact, options, recommendation, test evidence and rollback. Do not ask the owner to resolve technical merge conflicts that can safely be resolved within scope.
- Do not claim auto-merge, locks, required checks, default-branch changes or automatic delegation are enabled until readback and actual tests confirm them. In the interim, preserve existing release access controls and use documented approvals. After release, verify actual affected production behavior and record result; do not mark blocked or untested work as finished.

## High-level system boundaries

- Customer storefront/order portal: root `src/`, `public/`
- Unified Inbox frontend: `apps/inbox/`, served at `/inbox/` through the shop production build
- Admin V2: `icetak-admin/`
- Order System backend: `supabase/` plus backend integration code
- Production documentation: `docs/`
- Admin UI business logic belongs in `icetak-admin/`, not customer `src/main.ts`.
- Backend mutations should use the existing Supabase RPC/Edge Function contracts rather than bypassing them with direct client writes.

See `docs/ADMIN_V2_SOURCE_OF_TRUTH.md` for the admin boundary.

## Order lifecycle principle

The current architecture is draft-first for AI/chat/payment-assisted order creation:

`conversation/payment signal -> active order session -> draft -> review/confirmation -> real order -> production -> ClickUp -> fulfillment/shipping`

Never reuse historical chat details across a closed order-session boundary. Do not recreate legacy direct auto-order behavior unless explicitly requested and safety-reviewed.

See `docs/UNIFIED_ORDER_DRAFT_ENGINE_V1.md`.

## Safety rules for agents

- Never expose service-role keys, API tokens, webhook secrets or private runtime settings in commits, logs or documentation.
- Never disable RLS or authentication as a shortcut.
- Do not make broad schema rewrites when a targeted migration is sufficient.
- Do not delete or rewrite historical migrations.
- Preserve idempotency for payment, webhook, ClickUp and WhatsApp flows.
- Payment matching must fail closed when identity/amount evidence is ambiguous.
- WhatsApp automatic sends must respect master guards, per-order opt-out and session/window rules.
- Do not backfill historical production data unless the task explicitly requires it and impact is understood.
- Prefer reversible changes and explicit audit trails for admin/payment overrides.
- Do not create duplicate admin implementations in customer code.

## Work status: ATTEMPTED -> VERIFIED -> PRODUCTION

Every agent must use these meanings consistently.

### ATTEMPTED

Code/configuration was changed, but the requested behavior has not been proven on the affected surface.

- Do not say `done`, `fixed`, `working`, `live`, or equivalent.
- Build/lint/typecheck success does not promote a change to VERIFIED.
- A code diff that looks correct does not promote a change to VERIFIED.
- Do not add the change to `CHANGELOG.md` as completed.
- Report it as `implemented, not yet verified` or `attempted`.

### VERIFIED

The requested behavior was tested on the actual affected surface, or on the closest valid controlled environment, with observable evidence.

Examples:

- UI: the rendered page/component was opened and the requested visual/interaction change was observed.
- Backend/API: the relevant request was executed and the resulting response plus persisted/audit state were checked.
- Database: the intended schema/data effect was queried after the change.
- Edge Function: the deployed/target function version was checked and a safe smoke test validated the resulting state, not only HTTP 200.
- Automation/integration: a controlled event proved the expected downstream state without duplicate or unintended effects.

A VERIFIED item may be recorded in `CHANGELOG.md` with `[VERIFIED]` if it is a meaningful production-facing change awaiting final production confirmation.

### PRODUCTION

The intended change is merged/deployed to the production source/runtime and the affected production surface has been smoke-checked successfully.

A meaningful completed release should be recorded in `CHANGELOG.md` as `[PRODUCTION]`.

## Verification truth rules

- Never manufacture verification evidence from reasoning alone.
- Never treat a successful commit, merge, build, deployment command, HTTP 200, or migration execution as proof that the user's requested outcome works.
- Verification must test the outcome the user actually asked for.
- If tools/access do not allow actual verification, say so and keep the status ATTEMPTED.
- If the user reports that the change is not visible or does not work, that report overrides any earlier completion claim. Reclassify the work as ATTEMPTED/FAILED until it is re-investigated and re-verified.
- Do not repeatedly apply the same patch after a failed user check without first investigating source-of-truth, deployed commit/ref, build/deploy pipeline, routing, cache, feature flags, selectors, or other reasons the change is not reaching the real surface.

Detailed rules: `docs/VERIFICATION_PROTOCOL.md`.

## Working with another AI/tool

When taking over work created by another agent:

1. Pull/read latest `production` state.
2. Inspect recent commits touching the subsystem.
3. Read the relevant docs listed in `docs/PRODUCTION_STATE.md`.
4. Read `docs/VERIFICATION_PROTOCOL.md` and distinguish attempted work from verified/live work.
5. Verify live Supabase tables/functions if backend behavior matters.
6. Treat chat memory as optional context, never as source of truth.
7. Preserve prior architectural decisions unless there is evidence they are wrong.
8. Document important new architectural decisions in `docs/DECISIONS.md`.
9. Add an entry to `CHANGELOG.md` only for meaningful changes that reached VERIFIED or PRODUCTION status.
10. Do not inherit another agent's `done` claim without evidence; re-check the affected surface when correctness matters.

## Definition of done

A change is not done merely because code was written. Depending on scope, completion should include:

- correct branch/ref
- relevant tests/check scripts
- build/type/lint checks where available
- database migration validation where applicable
- Edge Function deployment verification where applicable
- smoke test of the affected user/admin flow
- no unintended duplicate notifications/orders/payments/tasks
- evidence that the actual requested outcome is present
- production confirmation when claiming the change is live
- documentation update when architecture or operating behavior changed

If outcome verification has not happened, the correct status is ATTEMPTED, not DONE.

## Changelog rules

`CHANGELOG.md` is shared memory for future agents, not a list of optimistic implementation claims.

- Do not record failed attempts or unverified code as completed changes.
- Use `[VERIFIED]` for meaningful behavior proven before final production confirmation.
- Use `[PRODUCTION]` for meaningful behavior confirmed on production.
- If a previously recorded change is later shown not to work, correct the changelog/status rather than leaving a false success record.
- Minor formatting, typo-only or internal refactor commits do not require a changelog entry unless they materially affect behavior or operations.

## Key subsystem documentation

- Verification protocol: `docs/VERIFICATION_PROTOCOL.md`
- Unified Inbox hosting: `docs/UNIFIED_INBOX_HOSTING.md`
- Admin V2: `docs/ADMIN_V2_SOURCE_OF_TRUTH.md`
- Unified draft engine: `docs/UNIFIED_ORDER_DRAFT_ENGINE_V1.md`
- AI feedback/learning: `docs/DRAFT_AI_FEEDBACK_V14.md`
- QRPay draft review: `docs/QRPay_AI_DRAFT_REVIEW_V1.md`
- Quick order contract: `docs/QUICK_ORDER_DRAFT_CONTRACT_V1.md`
- Product catalog: `docs/PRODUCT_CATALOG_SUPABASE.md`
- Finance webhook: `docs/FINANCE_WEBHOOK_SETUP.md`
- Shipping agent: `docs/SHIPPING_AGENT_GUIDE.md`
- ClickUp/Activepieces: `docs/ACTIVEPIECES_WHATSAPP_ORDER_AND_SHIPPING_SETUP.md`

If a document conflicts with live production code/database, verify the newer state and update the stale document rather than blindly following it.
