# Customer Design Review

AutoBrief sets one review label in ClickUp Notice. A mapped Shopee order without a valid phone number uses `REVIEW ke shopeechat`. When a phone is available, matched customer details or an explicit review-channel request drive the selection. Staff can set the same labels on the task. When a task moves to Review, the worker reads the current Notice: `REVIEW-WA` routes to WhatsApp and `REVIEW ke shopeechat` routes to ShopeeChat. It accepts any actor. The checkbox is informational and a saved AutoBrief or particular Production Stage is optional. A missing or ambiguous route goes to the exception queue.

## Deployment boundaries

- Order System owns the review queue, ClickUp state changes, order and artwork checks, and short-lived media links. Unified Inbox owns conversation matching, provider sends and inbound receipts.
- Use the existing authenticated ClickUp ingress, private Order-to-Inbox bridge and official senders. Verify the native webhook and history item ID. Keep the actor for audit.
- The private runtime switch retains the activation time and authorised webhook IDs. Capture applies to new Review transitions on the production list. The scheduler uses the same runtime switch.
- The initial dispatch verifies the order, recipient and one final preview for the task. Use a verified JPG or PNG task attachment. For Acrylic, Auto Review uses the selected artwork from the production preview when available. Images recorded as `REVIEW-REF-*` are customer references. Unverified attachments or ambiguous artwork enter the exception queue.
- Deploy `customer-design-review` to Order System and `customer-review-inbox` to Unified Inbox. Both use their in-code private authentication. Reconcile newer deployed sources before deployment.
- In-window WhatsApp uses the existing external sender with identity and window preflight. Outside the window the Inbox setting must identify an active approved Malay utility template with one order-reference variable, an image header and the two quick replies. The canonical order must explicitly permit WhatsApp. A missing or incompatible template leaves the review in the exception queue.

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

Run `node --test scripts/check-customer-design-review.mjs` and the Edible/Wafer AutoBrief fixture in `supabase/functions/clickup-order-brief/print-brief.test.ts`. Verify event ingestion, exact route selection, provider receipts, reply context and ClickUp readback. For WhatsApp, cover both an open window and an eligible approved template outside the window.

## Reusable CRM permission for design review

For the current order, [checkout notification permission](DIRECT_CHECKOUT_WHATSAPP.md) already covers design review. Use the verified order choice without a new message, form or per-task confirmation. Outside the open conversation window an approved review template is still required. A valid reusable CRM grant is another source of permission where applicable. A recorded withdrawal takes precedence. Keep the selected review channel and never replay previous jobs.

This change is scoped to review messages. It does not change Review-WA routing, reopen existing review jobs, or add any bulk send. A single explicit permission covering future design reviews may be recorded against the verified WhatsApp identity in Unified Inbox. Do not migrate per-order approvals, existing contacts, or routine chat history as consent. Record and preserve the actual inbound evidence, and explicitly record withdrawals. A withdrawal blocks that identity even if there is an older order-specific approval. A later grant must be newer, separately evidenced, and manually verified.

The trusted CRM admin path can call the service-role-only `icetak_set_crm_design_review_consent` with the verified identity and exact inbound evidence ID; the function is not a consent classifier. Table access is denied to public clients. Normal active conversation rules, provider template validation and delivery dedup remain in place. A later order must independently match the CRM recipient through an exact WhatsApp binding or a canonical Shopee thread belonging to that same customer. A ClickUp phone field cannot independently qualify.

Rollout: apply the CRM migration first (no grants are created), deploy the reconciled Inbox function preserving the live bundle, and verify the mock/no-send cases. Rollback: restore the previous Inbox bundle; retain CRM records for audit. Order System does not need redeployment for this change; automated transfer of a sent review to another channel remains out of scope.
