# Phase 6 — scoped Engineering MCP candidate

This branch is not a live MCP release. Phase 5 monitor migration 20261216141824 was already applied; the exact source is tracked in this branch and must not be reapplied.

## Existing MCP and drift
The existing stable iCetak MCP Cloudflare gateway forwards to Order System icetak-mcp. The live Supabase Edge Function v16 reports protocol version 1.2.4; production repository source was 1.1.0. Live index.ts and protocol.ts were reconciled byte-for-byte in dedicated commits before adding engineering.ts and the minimal credential routing in index.ts. Preserve Mention Roi/event consent, subscriptions, order image and comment behavior. PRs #193 and #264 were audited: #193 image/consent/config exactly live and older index/protocol superseded; #264 native source exactly live, its migration byte-identical to applied 20261209154238, tracked here without replay. Original branches retained; unique prototype files preserved in draft #304. Capture remains disabled. Both stale overlapping drafts closed as superseded. No changes to the Cloudflare gateway or existing operational OAuth credentials.

## Identity and authorization
Pilot uses one separate cryptographically random bearer per agent (eng_ followed by 64 lowercase hexadecimal characters, generated from 32 random bytes). The owner enrolls the SHA-256 hash of the complete bearer with a named UUID, exact allowed resource keys and expiry (maximum 30 days) through authenticated icetak_engineering_agent_admin. Transfer the raw bearer through a secure client secret configuration, never in a chat, repository, logs, URL or task brief. No live credentials or principals are provisioned by this PR. Existing OAuth scope and tool list are unchanged; engineering bearer is never accepted for operational tools/events. OAuth-only ChatGPT plugin and Roi connection compatibility is not established. Multiple tabs using the same credential are not different authenticated agents; use independently provisioned identities.

Owner-only create/rotate/revoke/assign; assignment is limited to an owned stopped task with scope covered by the receiving identity. Revocation blocks subsequent calls; an existing in-flight transaction may finish and held leases expire unless the owner explicitly stops the task. Rotate invalidates previous hash. Scope is exact resource keys (no wildcard and no release:* grant). The owner can still coordinate through existing owner RPCs. Agent cannot choose a different label, mark production evidence, call provider release, or directly read another task. The service-role-only broker revalidates the token and owner ACL each transaction, uses a narrowly bounded bridge to the existing owner-oriented lifecycle functions, restores the temporary owner claim, and records the true agent UUID in a separate immutable receipt. Underlying older task events still identify the owner, not a separate auth user. No credential hashes in receipts. Database administrator access is outside this boundary.

## Tool contract
engineering_context: own assigned tasks (max 40) or exact task with first 50 events.
engineering_start: new task/session/request UUIDs, version 0, actual SOP/base/scope receipt.
engineering_claim: all-or-none exact declared keys mapped to null; version unchanged.
engineering_heartbeat: current version, optional lease tokens for renewal; task version returned.
engineering_checkpoint: summary/next action; changed files and evidence; resource changes invalidate prior claims.
engineering_blocked: blocker/summary/next action; releases claims.
engineering_resume: owner assignment if another agent, fresh preflight, new session, stopped task.
engineering_testing, engineering_ready_for_review: lifecycle stages.
engineering_finish: verified test evidence only, not production attestation.
engineering_release_claim: release held keys with exact fencing tokens.
engineering_deploy_check: advisory lock coverage and sticky release status; authorized is always false. No actual merge/deploy or migration permission.

Use a unique request UUID per logical mutation. Exact retries return historical result; reread context before acting on a replay. Use latest task version. Do not edit while scope is unclaimed; if overlap, stop affected work and coordinate. Logs are sanitized engineering metadata only. Do not put customer data, tokens or private SOP details in the registry.

## Verification and release
Tests use isolated PostgreSQL 17 with two synthetic agent identities, simultaneous separate connections and actual advisory-lock contention. MCP transport is tested using injected fixture DB, not real AI model sessions or a hosted OAuth client. No production credentials in CI. Read exact CI results, compare all open overlapping PRs and current live function files again, inspect ACL/advisors and stage additive migration before enabling endpoint. Do not overwrite a newer live MCP function. Verify original operational tool list, Mention Roi compatibility, negative engineering token ACL, pilot with two owner-provisioned credentials and visible task history. No customer action for smoke tests. Rollback: revoke agent grants / disable new broker execution; restore exact prior Edge Function bundle if needed without deleting audit history. Never reapply migration 20261216141824.

Mandatory provider enforcement remains incomplete: production branch unprotected, default main, ruleset list empty at previous audit; connector lacks admin write capability. Cloudflare Workers and both Supabase projects have independent direct deploy paths. Resource lease and advisory deploy_check cannot prevent writes through external credentials. Do not disable existing operations to claim enforcement.

Live bundle preservation test: candidate index minus the two engineering-routing lines equals deployed v16 index; protocol, consent, order-image and deno config are byte-identical. No operational activation or consent changes.
