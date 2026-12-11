# Customer Design Review pilot

AutoBrief sets one existing review label in ClickUp Notice. A mapped Shopee order without a valid phone number uses `REVIEW ke shopeechat` even when the chat source is unavailable. When a phone is available, exact customer detail or an explicit review-channel request drives the selection. The worker requires both the saved AutoBrief route and the corresponding live label. AutoBrief preserves other Notice labels and records conflicts with staff choices for review.

## Deployment boundaries

- Order System owns the review queue, ClickUp state changes, order and artwork checks, and short-lived media links. Unified Inbox owns conversation matching, provider sends and inbound receipts.
- Use the existing authenticated ClickUp ingress, private Order-to-Inbox bridge and official senders. Confirm the native webhook, history item ID and actor mapping in an authorised pilot before activation.
- The worker is inactive until the private pilot setting is enabled with an activation time, authorised webhook IDs, staff IDs and exact task IDs. Migration creates the private queue and a scheduler that checks this setting. Do not backfill status events.
- The initial dispatch scope is a single exact order item of one unit and a unique final `PRINT-<order>-<task>-1` JPG or PNG attachment with a design-ready Production Stage. Other artwork naming, multi-item previews and unverified attachments enter the exception queue. AutoBrief route selection also runs for acrylic and glossy.
- Deploy `customer-design-review` to Order System and `customer-review-inbox` to Unified Inbox. Both use their in-code private authentication. Reconcile newer deployed AutoBrief sources before deployment. This branch includes the reviewed v139 baseline.
- In-window WhatsApp uses the existing external sender with identity and window preflight. Outside the window the Inbox setting must identify an active approved Malay utility template with one order-reference variable, an image header and the two quick replies. The canonical order must explicitly permit WhatsApp. A missing or incompatible template leaves the review in the exception queue.

## Dispatch and recovery

1. Staff move an eligible task to Review. The webhook event and task/attachment claim are independently deduplicated. ShopeeChat sends the image and then the coded instruction as separate messages. An uncertain or incomplete send stays in the queue for operator reconciliation.
2. When both Shopee sends are confirmed, or WhatsApp delivery is confirmed, set Production Stage to Review by customer and record the original attachment. Retry ClickUp readback or comment sync independently from sending. Provider rejection or delivery failure must not advance the stage.
3. A matching WhatsApp button and reply context, or explicit Shopee approval tied to the current message or code, can approve the version. Record the provider reply ID in the queue. Apply the Approved dropdown option by ID and add one evidence comment. A revision goes to the revision queue with its Inbox reference. Production dispatch remains governed by the applicable category SOP.
4. If an operator needs to pause the pilot, disable its private setting. Keep the existing messages and queue receipts for reconciliation. Bulk resend and automatic recovery of an uncertain dispatch require separate operator review.

## Pilot acceptance

Run `node --test scripts/check-customer-design-review.mjs` and the Edible/Wafer AutoBrief fixture in `supabase/functions/clickup-order-brief/print-brief.test.ts`. Then verify event ingestion, exact route selection, provider receipts, reply context and ClickUp readback against one authorised test order per channel. Check both an open WhatsApp window and an eligible approved template outside the window before expanding its rollout.
