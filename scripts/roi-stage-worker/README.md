# Preserved event-driven Roi guard prototype

Preserved from PR #264 at 58af5e9. Not deployed; no activation or scheduling authorized. Private document IDs are replaced by aliases resolved by a trusted runtime adapter. The three SOP reads, bounded test/status commands, exact task/comment matching, claim and readback contract remain. The existing live native connector migration was applied as 20261209154238; never reapply it. Native connector source is reconciled in PR #302. This separate draft depends on that canonical migration for the isolated Postgres test. No live adapters or autonomous task dispatch are included.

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


