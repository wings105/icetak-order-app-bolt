# WhatsApp order drafts and seller quotations

Released 16 December 2026 MYT. This directory tracks the two production bundles separately because they run on different Supabase projects. The Inbox worker handles the WhatsApp draft trigger.

| Project | Change | Production version |
| --- | --- | --- |
| Order System | Validate server-side totals on creation and before approval | 20261216121744 |
| Unified Inbox | order-draft-trigger, prompt, learning rules and seller-quote.mjs | 18 |
| Order System | qrpay-draft-review, itemized prepaid WhatsApp summary | 35 |

## Operating procedure

Use the latest seller quotation in the matched conversation. Check product, finished size, shape, pieces, reference, wording, delivery, date and payment route. For sheet-based quotations, record layout sheets separately. Compare the product subtotal with Quick Order. Verify that any cutting fee is one order-level add-on. Require explicit seller evidence for free shipping. Never create a discount to force the total.

An example is 20 round 4-inch prints arranged on 5 sheets. At RM6 per print, the product subtotal is RM120. Five cutting charges at RM5 add RM25. With free postage the draft total is RM145. The actual quote and catalog determine these amounts for each order.

The extractor uses gpt-6.1-terra and can fall back to rules. It neither grants a discount nor decides approval. Chat and pickup extraction takes the latest segment after gaps over eight hours and within the latest 36 hours. The most recent 220 messages are fetched before filtering. Only use earlier orders for the existing verified continuation path. Text and captions are supported. Do not infer terms from unheard audio.

## Controls

* A finished-unit binding requires one edible item, explicit pieces, size, shape, sheet count and a valid sheet equation. The database reprices from the live catalog. The normalizer keeps original message evidence.
* The frozen seller_quote in draft evidence records the source message IDs, recognized amounts in sen, model conflicts and validation outcome. A total discrepancy, changed finished item, missing quoted cutting fee or lost free shipping rejects initial approval. Correct the draft. For a superseding seller quote, regenerate from the new conversation context.
* For unresolved parsing warnings, review and save before approval. A save cannot bypass a recognized amount mismatch. This check applies only to new tagged chat or pickup proposals leaving pending_admin. Existing drafts, manual orders, paid QR transaction matching and customer changes after approval are separate.
* Do not use a model response or admin note as proof of payment, delivery or approval.

## Deployment and verification

Run Node 24 from this directory with the following command.

~~~sh
node --test inbox/order-draft-trigger/seller-quote.test.mjs orders/qrpay-draft-review/review-charge.test.mjs
~~~

Apply order-system.sql followed by check.sql together in one transaction with the management migration API. The precondition verifies the prior wrapper and intentionally refuses a second application. The checks use a temporary table, test mismatched prices and verify that the legacy calculation is unchanged. Deploy each bundle with its own shared relative imports and existing authentication settings. Exclude test files. Confirm the published source matches these files. Re-run the fixture through the pricing RPCs without creating a customer order. No model or outbound send is needed to run tests.

For rollback, first verify there have been no intervening releases. Restore the previous Inbox v17 and Order System review v34 sources using the reverse diff in changes.diff and removing the new seller-quote.mjs module. Keep the database checks for tagged pending drafts until reviewed. If database rollback is necessary, review rollback.sql and apply in one transaction. Do not mutate customer history.
