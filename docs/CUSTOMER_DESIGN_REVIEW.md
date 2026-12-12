# Customer Design Review pilot

AutoBrief sets one existing review label in ClickUp Notice. A mapped Shopee order without a valid phone number uses `REVIEW ke shopeechat` even when the chat source is unavailable. When a phone is available, exact customer detail or an explicit review-channel request drives the selection. The worker requires both the saved AutoBrief route and the corresponding live label. AutoBrief preserves other Notice labels and records conflicts with staff choices for review.

## Deployment boundaries

- Order System owns the review queue, ClickUp state changes, order and artwork checks, and short-lived media links. Unified Inbox owns conversation matching, provider sends and inbound receipts.
- Use the existing authenticated ClickUp ingress, private Order-to-Inbox bridge and official senders. Verify the native webhook and history item ID. Keep the actor for audit.
- The worker is inactive until the private pilot setting is enabled with an activation time, authorised webhook IDs and scoped eligibility. The scheduler checks this setting. Do not backfill status events.
- The initial dispatch requires one identified artwork for the task, with a unique final `PRINT-<order>-<task>-1` JPG or PNG attachment and a design-ready Production Stage. Unverified attachments or ambiguous artwork enter the exception queue. AutoBrief route selection also runs for acrylic and glossy.
- Deploy `customer-design-review` to Order System and `customer-review-inbox` to Unified Inbox. Both use their in-code private authentication. Reconcile newer deployed sources before deployment.
- In-window WhatsApp uses the existing external sender with identity and window preflight. Outside the window the Inbox setting must identify an active approved Malay utility template with one order-reference variable, an image header and the two quick replies. The canonical order must explicitly permit WhatsApp. A missing or incompatible template leaves the review in the exception queue.

## Dispatch and recovery

1. A verified move to Review queues an eligible task. The webhook event and task/attachment claim are independently deduplicated. ShopeeChat sends the image and the review message separately. An uncertain or incomplete send stays in the queue for operator reconciliation.
2. When both Shopee sends are confirmed, or WhatsApp delivery is confirmed, set Production Stage to Review by customer and record the original attachment. Retry ClickUp readback or comment sync independently from sending. Provider rejection or delivery failure must not advance the stage.
3. Collect customer replies for the active preview. Apply Approved or Request Editing by dropdown option ID and add a comment with the matched customer wording and any verified references. Production dispatch remains governed by the applicable category SOP.
4. If an operator needs to pause the pilot, disable its private setting. Keep the existing messages and queue receipts for reconciliation. Bulk resend and automatic recovery of an uncertain dispatch require separate operator review.

## Resend after an edit

- Upload the edited JPG or PNG to the same task as `PRINT-<order>-<task>-1` or `PRINT-<order>-<task>-1-v2` for an explicitly labelled revision. Then move the task back to Review. The worker requires a unique latest ClickUp upload added after the preceding dispatch and retains that dispatch's channel and conversation.
- Each dispatch has its own attachment ID and provider message IDs. A revised preview requires a quote of its new message or its own WhatsApp approval button. An unlinked approval stays pending for a reply to the new preview.

## Pilot acceptance

Run `node --test scripts/check-customer-design-review.mjs` and the Edible/Wafer AutoBrief fixture in `supabase/functions/clickup-order-brief/print-brief.test.ts`. Then verify event ingestion, exact route selection, provider receipts, reply context and ClickUp readback against one authorised test order per channel. Check both an open WhatsApp window and an eligible approved template outside the window before expanding its rollout.
