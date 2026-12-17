# Developer MCP verification and release handoff

## 18 December 2026 · release of PR #307

- [PRODUCTION] Production commit `13bd3e8a9a97d5cd29e0c02ab21a635781e47805` has the same tree as the reviewed PR head. All eight GitHub runs and the preview passed. The production application build `4d61ca05-25f9-4894-a3b7-bb3721220b9b` succeeded. The hosted owner opened the Manager, read the roster and Developer MCP activity, and checked the endpoint. No credentials were created.
- [PRODUCTION] The Order System recorded migration `20261217233115_icetak_engineering_developer_mcp.sql` exactly once. The stored SQL matches the reviewed file. The filename was reconciled from the proposed timestamp after deployment. Never replay the old filename or Phase 7. Three new private tables have RLS and no direct client grants. Anonymous, missing owner, unknown credential and invalid session checks all returned SQLSTATE 42501.
- [PRODUCTION] All nine deployed Edge source files matched v18. The gateway v4 deployment `afdca65d-44be-4821-baf5-9803d6067301` served 100% with the original settings. Operational OAuth status and health returned 1.2.4. Both developer discovery documents and consent pages returned 200. Stateless ChatGPT and Claude callback registration returned 201. Signed form cookies and the developer form policy were present. Four unauthorized requests returned 401.
- [VERIFIED] A follow-up tested owner setup presets for five client labels on the actual Manager component. Controlled tests cover a withheld confirmation, preserving a draft, the one-time display, matching enrollment ID, mobile layout and non-owner isolation. No client was connected by these tests.

Agent-specific authentication, independent clients, private Drive server reads, live provider access and provider-side enforcement remain separate acceptance steps. Restore the previously verified v17 files from `7d2377d` and gateway version `e5228de4-75dd-4d66-b069-d5a4694a356c` only after checking for intervening releases. Preserve the applied migration and audit records. Revert the UI by a reviewed production PR.

## 17 December 2026 · controlled verification

- [VERIFIED] A separately enrolled developer can inspect engineering context, acquire a task and its claims atomically, renew or stop, record tests and lessons, request release review and hand off through the owner. The private Manager shows limited evidence and proposed operations. The existing operational and legacy engineering tool surfaces remain separate.

| Surface | Observed outcome |
| --- | --- |
| PostgreSQL 17.10 | Applied the existing phase 2–7 fixture contracts and this branch's single new migration to a disposable database with no customer data. The 24 existing credential cases passed. Two connections claiming the same file produced one winner and no partial second task. |
| Developer integration | Ten Deno tests against the isolated database and controlled providers include scoped bootstrap, overlapping work, ownership, replay, operator access, SOP drift, false verification, file coverage, thresholds, self-review, documentation-only CI, revocation and handoff. The last test uses a mock operator claim to exercise migration presence and Worker uncertainty. |
| OAuth | Mock browser consent for the allowlisted ChatGPT and Claude callbacks, PKCE exchange, refresh rotation, exact resource check, revocation and legacy separation. No genuine remote account was connected. |
| Release | Authorized synthetic Edge request consumed once against the existing phase 4 ledger after a simulated merge. A different auth setting, missing step and duplicate claim were refused. Synthetic source creation, single-file commit and draft PR used a controlled connector. Owner release and provider credentials remain outside agent control. |
| Compatibility | Five existing Deno engineering transport tests and 20 operational Node tests passed. The old count-only expectation of three tools was corrected to check the exact four names for that OAuth fixture. |
| Manager | Desktop 1440 × 1000 and mobile 390 × 844 owner fixtures rendered the real route. Activity text was escaped. Legacy and developer enrollment sent only a hash. Non-owner navigation did not mount or fetch the monitor. |
| Packaging | Typecheck of the affected UI, Deno entry point, full application and Inbox build, and Wrangler dry run succeeded. Confirm final GitHub checks against the exact reviewed SHA. |

## Historical rollout checklist for PR #307

1. Read the current private SOP, production guide and latest checkpoints. Recheck intervening PRs. Base observed at 7d2377d. The six Edge source files matched Order System icetak-mcp v17 and the gateway matched the production source. Phase 7 migration 20261216154512 is already live. Never replay it.
2. With an authorized release window and current tests, merge to production and observe the normal application build. Check for the new migration by name and version before applying once. Use the reviewed file in supabase/migrations, never the disposable fixtures. Confirm ACL and schema readback. Preserve private tables, RLS and function grants.
3. Compare live bundles again. Preserve the existing operational authentication and runtime configuration. Deploy the reviewed Edge bundle with all relative imports and its deno.json, then the reviewed gateway. Re-read both. If the migration or runtime is unavailable, do not enroll developer identities.
4. Verify the ordinary MCP health, protected resource and authenticated operational read. Confirm the developer resource rejects anonymous clients, an enrolled developer sees the expected tools and a legacy engineering credential remains scoped. Check the actual signed-in owner route, remote OAuth clients, reads of the two private Drive revisions and connector health. Use an isolated pilot for writes and conflicts. Check actual provider restrictions separately.
5. A partial release or uncertain provider response requires recovery and readback before a retry. Restore the last verified gateway version and exact previous Edge bundle where safe. Disable new broker grants, revoke affected developer credentials, revert application changes by a production-targeted PR and preserve history. Revalidate intervening releases before restoring anything.

The root release ledger is shared with open PR #275. This scoped entry is the handoff for a coordinated root changelog update. PR #306 owns the existing governance document and phase 7 migration reconciliation. No automatic provider permissions, organization rulesets, account-wide scheduler changes or live customer actions are included.
