# iCetak Developer MCP · phases 8–13

The deployed developer endpoint extends the existing Engineering Hub. Its production baseline is PR #305, the Order System migrations through phase 7, the existing v17 Edge bundle and the November gateway. The release record is in [the verification notes](VERIFICATION.md). Use the production branch for all source checks.

## Owner permissions in PR #311

This section describes the candidate after the reviewed migration, Manager and Edge bundle have all shipped. Until then the legacy Manager remains authoritative. Existing credentials default to Custom. No identity, expiry, credential hash or OAuth grant is changed by installation.

Use **Edit Permission** on an active, idle developer in a complete owner roster. **Read Only** keeps basic Roadmap, Developer MCP and the chosen SOP source. It blocks engineering writes except proposing access. **Custom** binds work to the listed keys. **Full Developer** permits exact project work keys across modules. The agent supplies the actual files, modules and affected DB or runtime targets at check-in. The database atomically acquires their leases and rejects collisions. It does not give the agent an owner login, operational tools, production lease or approval rights. To remove broad access, select Custom or Read Only. Exact optional grants never substitute for turning off Full Developer.

A connected developer can call `dev_request_scope` with a new request UUID, reason and 1 to 30 exact work keys. No raw token, customer detail or arbitrary destination belongs there. A proposal gives no authority. Review **Menunggu Tindakan Owner** after refreshing the Manager. Approval applies the immutable additions to the reviewed revision. A Read Only approval moves that identity to Custom. Reject leaves grants unchanged. Any newer permission revision invalidates older proposals and outstanding provider tickets. A busy agent must first stop safely. Revocation remains available independently. Recheck `dev_bootstrap` on the same connection and use a fresh task for additional paths. Resuming never changes an old task's scope.

## Connecting an agent

1. In the private Roadmap Engineering Monitor, open Roi Engineering Manager. Enroll a unique credential for each distinct agent and workspace. Select Developer MCP, the appropriate SOP source and only the exact resources needed. Do not share a token between identities. Expiry and revocation from the existing Manager still apply.
2. Use the [developer endpoint](https://icetak-mcp.msg-ebye.workers.dev/developer/mcp) with a Streamable HTTP MCP client. Store the one-time engineering credential in the client secret store. The alternative OAuth connection uses resource discovery, a separate issuer, dynamic registration, PKCE S256, a signed consent cookie and rotating tokens. On the genuine iCetak consent page enter the separately enrolled engineering credential. Never paste it into chat, a task, a URL, source, CI or an automation prompt. Only approved ChatGPT and Claude callback patterns are accepted. A matching callback in an isolated test does not prove a particular subscription supports adding a connector.
3. Verify the agent ID and grants returned by `dev_bootstrap`. Read current AGENTS.md and required private SOP modules. Compare production, open PRs, runtime, assigned work and prior evidence. If a required source fails, report the exact blocker. An empty roster has no agent identity or claim. Never self-enroll.
4. A developer identity sees 21 developer tools after #311 (20 on the previous release) and the existing read-only `engineering_context` and `engineering_deploy_check`. Legacy engineering credentials retain their original twelve tools. Operational OAuth retains its separate scopes. An engineering identity has no customer, payment, send or direct deployment tools.

### Start with a limited connection

In the owner Manager, select Roi Plus, Dots Business, Claude, Codex or ChatGPT Work under **Sambung satu agent**. The button prepares a one-day developer profile with public Roadmap scope and client-side SOP reading. It never registers a credential by itself. The owner can change the name, duration and exact resources before confirming. A client without access to the original Drive documents must stop before starting work. This profile cannot submit server-verified releases. Use the exact approved resources during enrollment or select an owner-approved profile afterwards.

Check the ID shown at enrollment against `dev_bootstrap.identity.id`. Use `dev_health_check` and `dev_get_pending_tasks` as the first reads. Register independent connections individually. Each client must support its chosen transport and authentication. A listed preset proves neither account availability nor an active session.

## Working session

| Need | Tool and behavior |
| --- | --- |
| Orientation | `dev_bootstrap` returns identity, bounded work, locks, current source guide, governance, lessons, health and proposed new IDs. Generated IDs have no authority. |
| Source | `dev_get_sop` reads the current engineering sections and fingerprints of both private Drive documents. `dev_get_architecture` pins AGENTS.md and docs/ARCHITECTURE.md to the same SHA. |
| Coordination | `dev_get_pending_tasks` combines own open work and entitled roadmap items. `dev_get_changes` returns overlapping metadata and scoped locks. Other agents' payloads and sessions stay private. |
| Admission | `dev_checkin` starts or resumes and claims every resource in one transaction. A conflict rolls back the whole start or resume. |
| During work | `dev_heartbeat` renews all fences together. `dev_checkpoint` stores progress and next action. A newer checkpoint invalidates the previous verification. |
| Health | `dev_health_check` reads local DB health, production SHA, sticky release flag, granted scheduler results and optional ClickUp sync counts. `dev_inspect` reads exact catalog, migration, queue, Edge or Worker metadata. |
| Source management | `dev_github` reads production or a same-repository PR. `dev_prepare_change` records one scoped request bound to a digest. See operator flow below. |
| Roadmap and history | `dev_roadmap_note` adds a private note on one claimed item. `dev_changelog` reads the canonical release file. Use the existing Checker for status and percentages. Publish verified release bullets through a reviewed PR. |
| Quality | `dev_verify` requires passing named checks with observations, evidence, exact claimed file paths, commit, summary, rollback and next action. Optional paired measured_ms and budget_ms reject overruns. The test source is an agent report. |
| Review | `dev_release` checks current Drive hashes, source, exact file set, lease, independent review and live CI. Success records a request for the owner. It cannot merge, approve or deploy. |
| Stop | `dev_checkout` finishes a verified session or stops it as blocked. `dev_handoff` stops work and proposes an eligible agent. The owner must assign a stopped task. Cross-agent resume gets a new session and new fences. |
| Learning | `dev_record_lesson` appends a problem, cause, prevention and supporting evidence. `dev_get_lessons` returns only the same owner's permitted resources. Treat notes as observations. Policy remains in Drive. |

### Exact scope

The enrollment control adds `module:developer-mcp` and the selected SOP grant. Keep these capability keys out of work claims. New tasks use version 0 and fresh task, session and request UUIDs. The start payload contains title, objective, module, branch, lowercase base_sha, resources, sop_version, module_version, sop_checked_at, rule_ids and next_action. Record KB-GOV-001 and KB-ENG-001 and an actual ISO read time within the last 30 minutes. Resume uses the existing version, a fresh session, current_base_sha, SOP fields and next_action. Preserve the original scope. Use a new request UUID per mutation and reuse it only for exact retries. Replayed receipts have no fresh fences.

Claim up to 50 canonical lowercase keys. A code change needs one `file:` grant for each changed path, including old paths on rename. Supply the original case-sensitive paths sorted in the verification file list. The phase 3 key grammar cannot express every filename, including top-level dot paths. Such diffs require the existing owner review route. Never substitute a broader key.

| Grant example | Meaning |
| --- | --- |
| `file:src/example.ts` | Single source file |
| `api:github` | Branch or draft pull request intent |
| `module:roadmap` | Bounded public planning list |
| `module:roadmap/<item-uuid>` | Exact roadmap item and private note when claimed |
| `job:<job-name>` | Exact Order System cron result and failure count in the last day |
| `api:clickup-sync` | Queue counts only, via the Order backend |
| `db:table:<name>`, `db:rpc:<name>`, `db:migration:<14 digits>` | Public column metadata, RPC signatures and grants, migration presence |
| `edge:<slug>`, `worker:<name>` | Read exact runtime metadata or request a reviewed change |

Use the returned version, session and complete token map on each protected write. The default lease is five minutes. Stop on expiry or uncertainty. A blocked checkout may use empty tokens. Do not retry external effects from an ambiguous response.

### Automatic lifecycle

A trusted runner imports [agent.ts](agent.ts) and wraps its work in `withDeveloperTask(call, brief, readAndConfirm, work)`. The host supplies a typed MCP client or `engineeringClient` and the mandatory review callback. A fresh brief with branch `auto` creates a task-specific branch name. The work callback receives an abort signal, task ID, checkpoint and restricted record functions. Honor the abort signal immediately. The wrapper serializes checkpoints and renewals, verifies returned test evidence, optionally submits review_pr and checks out. A failure attempts a blocked checkout without logging exception details. A hard process kill can leave an incomplete session. Revalidate the last checkpoint and lease before recovery. No scheduler or unconnected account is intercepted.

### Operator and release controls

[operator.ts](operator.ts) runs in a separate trusted host. Its typed host functions bind the original authorized connectors. Only a trusted operator can bind them. The MCP transport never receives provider write credentials, file contents for deployment, SQL, shell commands or callback destinations.

1. Use `describe(taskId, change)` to bind a reviewed artifact to its operation, exact resource and SHA-256. Send only that description in `dev_prepare_change`. The owner reviews the artifact and digest independently. Activity readback shows the agent, request, digest and operator claim time. A claim time is not evidence of execution.
2. For source operations the owner invokes `applyReviewedSource` with a live owner-authenticated `icetak_engineering_claim_provider` binding. The helper checks production, creates only `dev/<task UUID>`, commits only the named file using a non-forced expected parent update, or opens a draft against production. Source tickets require a current task version and unexpired fences. No merge operation is exposed.
3. Prepare runtime requests before release review. The server checks an open non-draft same-repository PR, current ancestry, all changed paths, successful preflight and technical jobs, no failed or incomplete checks and a separate eligible reviewer on the exact head. Incomplete pagination, stale data and unavailable providers stop review. An outstanding change request blocks this conservative path. A successful request grants no production permissions.
4. Follow the [phase 4 owner ledger](../engineering-hub-phase4/README.md) using a separate owner task with a production lease. Pin the reviewed PR head in `reviewed_head`, the intended production SHA and baseline in the release plan. The release step target is the exact resource key and its digest matches the prepared request. Complete the reviewed merge first. After an authorized `authorize_step`, `applyAuthorizedStep` consumes that intent once within 30 minutes of the review. A changed digest, agent, revoked grant, missing release lease, unmatched pending step or second consumption fails. The host must check exact deployed source, target identity, unchanged baseline and migration absence. The Supabase deployment binding targets only the Order System. Keep the Worker connector bound to the approved account.
5. The host's reconcile function must read back the actual provider outcome before it records a step or smoke evidence. On ambiguous outcomes stop, retain the sticky release slot and use recovery with provider readback. Rollback proposals go to the owner recovery path. No automatic destructive reversal. The database cannot fence writes through unrelated provider credentials.

## Configuration and verification

Private server settings are described by name only. Configure them in the authorized deployment service. Keep the Drive identity limited to the engineering documents. Use read-only provider tokens.

| Settings | Use |
| --- | --- |
| DEV_MASTER_DOC_ID, DEV_SYSTEM_DOC_ID, DEV_DRIVE_CLIENT_ID, DEV_DRIVE_CLIENT_SECRET, DEV_DRIVE_REFRESH_TOKEN | Required for the `module:sop` reader and release review. A separately selected `module:sop-attest` identity must read the originals in its own authorized client and record actual versions. It cannot submit a server-verified release. |
| DEV_GITHUB_READ_TOKEN | Optional for public reads. Provider throttling fails closed. |
| DEV_SUPABASE_READ_TOKEN | Scoped Edge metadata reader |
| DEV_CLOUDFLARE_ACCOUNT, DEV_CLOUDFLARE_READ_TOKEN | Scoped Worker deployment reader |

Run the isolated tests using [.github/workflows/engineering-mcp-tests.yml](../../.github/workflows/engineering-mcp-tests.yml) and [manager browser fixtures](../engineering-hub-phase7/test_browser.py). For future rollouts check the actual Edge and Worker versions, owner authorization and current production source before releasing. Verify an existing operational credential through a read-only call and two separately enrolled agents before making this route mandatory. Do not send real orders, payments or messages as tests.
