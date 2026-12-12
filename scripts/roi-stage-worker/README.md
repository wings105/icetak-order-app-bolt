# Event-driven Roi guard prototype

**Not deployed. Keep `roi_mentions.stage_config.enabled=false` until the private runtime and authenticated SOP reads are verified.** The existing ClickUp monitor remains the sole live behavior. No scheduling or webhook subscription change is included. No integration credentials, customer records, or real ClickUp task IDs are included.

This module handles the trusted handoff from an already verified native ORDER webhook. Wake from a committed Production Stage change to Mention Roi, or an arriving comment matched to a still-pending fresh stage request; a comment alone never wakes an action. Hold if the stage request has gone stale, been superseded, has no unique new comment, or was previously claimed. The shared service account may invoke the bounded test/status actions, exactly like other ORDER commenters; the canonical server-retrieved actor and content must still match. Ineligible free-form requests receive one generic internal acknowledgment only, with no Roi Check. Nothing invokes a model, runs free-form instructions, prints, ships, messages a customer, or crosses tasks.

Before supplying the runtime adapters:
1. Use narrowly scoped authenticated Drive read access for the three private SOP Docs. Export each current doc at execution time; never substitute an unauthenticated page or cached copy, reuse a prior review time, publish the SOP, or place a token in source.
2. Adapt the existing verified `public.clickup_webhook_events` and private `roi_mentions` tables after commit. Accept only a trusted internal event ID. Load a complete bounded history under the route's exact task/list and verify freshness; do not accept event bodies from request JSON.
3. Add durable claims deduplicating the event and canonical comment. Use a server-generated, stable, non-secret unique reply marker with canonical author/readback checks. Never blindly retry a possible ClickUp write. Keep replies internal and quiet.
4. Finish with live stage readback and a guarded fresh check. If the current stage cannot be verified without overwriting a newer staff decision, hold rather than claiming Roi Check.
5. Do not extend the command set without separate validation of each task action and applicable current SOP.

Observed on 9 Dec 2026: Supabase unauthenticated reads for all three Docs returned 401; the configured Dot connectors expose no ClickUp trigger, and the iCetak connector only emits one order-scoped AutoBrief event. The next release step is a private Google identity with read access to just these SOP documents and a trusted service transport, or a proper iCetak connector event routed to Dot with its existing Google connection. Do not send order payloads through another channel as a workaround.

Run `node scripts/roi-stage-worker/worker.test.mjs` to test matching and orchestration with synthetic adapters. Nothing in this draft installs a trigger, posts a ClickUp comment, or changes any production state.


## Native connector release (preferred; still not deployed)

This draft also stages `icetak-mcp` v1.2 and an additive migration. It extends the existing owner OAuth and signed callback transport rather than relaying data through another app. The event `roi.mention_requested` accepts only list 18375902. It is separately consented with `roi:subscribe`, not granted to existing credentials or implicit requests; legacy AutoBrief still uses an exact order reference. The event data contains only the verified ClickUp task ID and the normal transport envelope contains its event ID. The phase does not post a comment, alter Production Stage, or send customer data to the callback.

1. Review and test on isolated PostgreSQL, then deploy the migration and edge. The capture flag defaults to off. Verify edge `events/list` under the old token shows only AutoBrief.
2. Reconnect the private iCetak Admin app to its existing iCetak owner account with OAuth requesting `events:subscribe roi:subscribe`, using the official app connection screen. This is the only owner action; don't accept a copied access token or password. If the client cannot request the new scope or refresh discovered events, stop. Verify the fixed-list event in that owner's actual Dot event picker and create the private subscription with its supported tool. The provider must successfully complete the existing signed verification challenge. Never register an invented callback.
3. Configure the private Dot run with current SOP reads and bounded scope; re-fetch the exact event and canonical same-task comment, verify write/readback and current stage. Confirm the callback through a new harmless test only. Activate after that review by setting a fresh activation timestamp, never backfill past messages, and keep the previous standalone scheduler separate. Existing dispatcher retries are transport recovery only; the first enqueue is driven immediately by the committed ClickUp webhook.
4. Rollback: set the capture flag off. Queued ROI callbacks are dropped by the edge when disabled or stale. Return to the prior edge only after confirming no queued ROI deliveries; the old edge did not know the new payload boundary.

The existing iCetak connector package is App-backed and contains app identity/manifest only. Updating its archive does not change the advertised server event. Live host discoverability, signed challenge and automatic execution remain unverified until rollout. Current backend SOP auth stayed private and unchanged.
