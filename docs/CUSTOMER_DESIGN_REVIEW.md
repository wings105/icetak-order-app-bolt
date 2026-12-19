# Customer Design Review

AutoBrief sets a review route in ClickUp Notice. The actual Review status transition queues the preview. The Review Required checkbox and a route label alone cannot trigger a send. A missing or conflicting route goes to the exception queue.

## Shopee order reviews · 19 December 2026

- Default to `REVIEW ke shopeechat` for a buyer note, Shopee-only details, missing details or unverified WhatsApp evidence. Verified customer WhatsApp design details for this purchase can select `Review-WA` before or after checkout. Ignore a greeting, payment receipt, shipping query, seller echo, history import or order number alone. Keep staff holds, SG exclusions and the existing product and order boundaries.
- When an exact order reader starts at the order ID, Inbox may recover a detail ID from the existing bounded Shopee context for the same conversation, buyer and single eligible order that day. Keep only the ID and purchase timestamp on the anchor. Never import the earlier message into the artwork selection. Existing item-scoped evidence still takes precedence.
- Use the last customer WhatsApp message to measure the 24-hour window. An order does not open or renew it. A verified chat can support a reply about this order without a new form. Closed windows need an existing applicable order or verified CRM permission and a compatible approved Malay utility template. Honor WhatsApp withdrawal. This route never creates a new CRM grant.
- For a first Shopee review only, run the authenticated read-only eligibility check before WhatsApp upload or dispatch. An unavailable WhatsApp contact, WhatsApp opt-out, missing permission or unavailable template may switch to Shopee Chat. Use the same job, claim the same artwork, preserve unrelated Notice labels, read the change back and re-check the order, shop, buyer, conversation and task before sending. The existing order-card flow can open an eligible chat. The resulting channel stays attached to revisions.
- Hold identity or task conflicts and uncertain results for staff. Never switch channels after a send attempt, partial acceptance or timeout. Never reroute a retry, revision or direct iCetak review. No historical replay.

## Deployment boundaries

- Order System owns the review queue, ClickUp state changes, order and artwork checks, and short-lived media links. Unified Inbox owns conversation matching, provider sends and inbound receipts.
- Use the existing authenticated ClickUp ingress, private Order-to-Inbox bridge and official senders. Verify the native webhook and history item ID. Keep the actor for audit.
- The private runtime switch retains the activation time and authorised webhook IDs. Capture applies to new Review transitions on the production list. The scheduler uses the same runtime switch.
- The initial dispatch verifies the order, recipient and one final preview for the task. Use a verified JPG or PNG task attachment. For Acrylic, Auto Review uses the selected artwork from the production preview when available. Images recorded as `REVIEW-REF-*` are customer references. Unverified attachments or ambiguous artwork enter the exception queue.
- Deploy `customer-design-review` to Order System and `customer-review-inbox` to Unified Inbox. Both use their in-code private authentication. Reconcile newer deployed sources before deployment.
- In-window WhatsApp uses the existing external sender with identity and window preflight. Outside the window the Inbox setting must identify an active approved Malay utility template with one order-reference variable, an image header and the two quick replies. Use applicable order or verified CRM permission. Direct orders and revisions retain the exception queue when an approved template is unavailable.

## Acrylic handoff

**Masukkan ke Review** validates the current task and attachment and changes only the ClickUp status. The native status webhook queues Auto Review. The worker reads Notice to choose the channel and sets **Review by customer** after delivery confirmation. An Acrylic AI edit must be saved as a task attachment before entering Review. Previously sent legacy artwork is held to prevent a duplicate send.

## Dispatch and recovery

1. A verified move to Review queues the task. The worker checks its current status and route before sending. The webhook event and task/attachment claim are independently deduplicated. ShopeeChat sends the image and the review message separately. An uncertain or incomplete send stays in the queue for operator reconciliation.
2. When both Shopee sends are confirmed, or WhatsApp delivery is confirmed, set Production Stage to Review by customer and record the original attachment. Retry ClickUp readback or comment sync independently from sending. Provider rejection or delivery failure must not advance the stage.
3. Collect customer replies for the active preview. Apply Approved or Request Editing by dropdown option ID and add a comment with the matched customer wording and any verified references. Production dispatch remains governed by the applicable category SOP.
4. Disable the private runtime switch to pause the workflow. Keep the existing messages and queue receipts for reconciliation. Bulk resend and automatic recovery of an uncertain dispatch require separate operator review.

## Resend after an edit

- Upload the edited JPG or PNG to the same task, then move the task back to Review from its current design status. The worker requires a unique latest ClickUp upload added after the preceding dispatch and retains that dispatch's channel and conversation.
- Each dispatch has its own attachment ID and provider message IDs. A revised preview requires a quote of its new message or its own WhatsApp approval button. An unlinked approval stays pending for a reply to the new preview.

## Customer order portal

The customer order portal records Approve and Request Edit for the selected production component. The review decision and ClickUp queue entry are committed together. A private worker checks the current component mapping and ClickUp attachment, sets Production Stage to Approved or Request Editing, and adds one comment with the source, preview and customer wording. Retries use the same decision receipt. When the current artwork differs, the earlier decision is held for staff review. ClickUp status projection supplies the customer-facing progress after writeback.

## Verification

Run `node --test scripts/check-shopee-review-routing.mjs scripts/check-customer-design-review.mjs scripts/check-crm-whatsapp-review-consent.mjs` and the Edible/Wafer AutoBrief fixture in `supabase/functions/clickup-order-brief/print-brief.test.ts`. Verify event ingestion, exact route selection, provider receipts, reply context and ClickUp readback. For WhatsApp, cover both an open window and an eligible approved template outside the window.

## Reusable CRM permission for design review

For the current order, [checkout notification permission](DIRECT_CHECKOUT_WHATSAPP.md) already covers design review. Use the verified order choice without a new message, form or per-task confirmation. Outside the open conversation window an approved review template is still required. A valid reusable CRM grant is another source of permission where applicable. A recorded withdrawal takes precedence. Keep the selected review channel and never replay previous jobs.

This change is scoped to review messages. It does not change Review-WA routing, reopen existing review jobs, or add any bulk send. A single explicit permission covering future design reviews may be recorded against the verified WhatsApp identity in Unified Inbox. Do not migrate per-order approvals, existing contacts, or routine chat history as consent. Record and preserve the actual inbound evidence, and explicitly record withdrawals. A withdrawal blocks that identity even if there is an older order-specific approval. A later grant must be newer, separately evidenced, and manually verified.

The trusted CRM admin path can call the service-role-only `icetak_set_crm_design_review_consent` with the verified identity and exact inbound evidence ID; the function is not a consent classifier. Table access is denied to public clients. Normal active conversation rules, provider template validation and delivery dedup remain in place. A later order must independently match the CRM recipient through an exact WhatsApp binding or a canonical Shopee thread belonging to that same customer. A ClickUp phone field cannot independently qualify.

Rollout: apply the CRM migration first (no grants are created), deploy the reconciled Inbox function preserving the live bundle, and verify the mock/no-send cases. Rollback: restore the previous Inbox bundle; retain CRM records for audit. Order System does not need redeployment for this change; automated transfer of a sent review to another channel remains out of scope.

## Release notes for Shopee review routing

Deploy the private Inbox bridge on its v14 baseline before the Order review worker on v23. Use the reconciled task-brief-media v18 bundle and the shared route in clickup-order-brief on its verified v144 baseline. Keep the newer deployed AutoBrief callers that supply placedAt for Acrylic, Edible, Wafer, Glossy and confirmed-order updates. Older repository callers without a timestamp retain legacy behavior. Avoid replacing the complete live AutoBrief bundle with those older callers. No schema or permission changes.

Rollback by restoring the preceding AutoBrief and review worker bundles, then their Inbox counterparts. Keep all task, queue and provider receipts. Reconcile any item already sent through its recorded channel.
