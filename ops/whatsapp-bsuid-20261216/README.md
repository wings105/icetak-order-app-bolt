# Exact WhatsApp identity for Shopee orders

**Status: prepared for review, not deployed.** Scope: future active orders; no historical backfill, no checkout/phone writes, no extra scheduling, and no test messages to customers.

SOP reviewed 16 December 2026, 08:10–08:14 MYT: Master v1.24 / Pesanan v1.29 / Sistem v1.37. KB-GOV-001, KB-AB-001 and KB-CU-001. Follow the current [index](https://docs.google.com/document/d/1PJ0Djqq95AIIIYLKjXOyVSLYCqtZP6aC7cMazMn84vg/edit) before rollout.

## Review compatibility
- Baseline: deployed customer-design-review v16, entrypoint SHA-256 `5274cb55e769cdedbd854bac4384787ef75dd0b3803895d4c76860514bfdaf03`. This deployed function is not present at this path on repository main; do not deploy repository main as the source.
- Apply `review/review-exact-bsuid-v16.patch` to the matching deployed bundle copy only. Patched entrypoint SHA-256 `cbcff1da8000c951cd9daf247f8295effcff7e5721d27db5ab2c6f064359259c`. Keep original JWT/auth settings and all original relative dependencies.
- Run `node review/fixture-test.cjs <patched-entrypoint>` using Node 24. Ten assertions cover existing phone and Shopee behavior, exact-address resolution for no task contact, rejection of non-BSUID values, disabled WhatsApp, unresolved identity and a changed conversation.
- For one real order, the production Inbox's read-only resolve action returned one exact WhatsApp conversation and a verified BSUID without a phone. No message was sent. The patch runs only inside the pre-existing Review dispatch path: a staff username cannot authorize sending, and the existing review status, independent bridge verification, configured WhatsApp enablement, provider/timing and attachment checks remain in force.
- The ClickUp field named `whatsapp@username` is historically also parsed as a raw WhatsApp BSUID by review. A visible @handle in an older task is a display hint, not a send key. Do not migrate existing data silently. Staff display can use a verified username in a deduplicated task note; neither value is a phone or a Shopee User ID.

## Rollout gate
Compare every current live source version/hash before patching; abort on drift. Before enabling automatic writes, use fixtures and a read-only real exact-order proof. Confirm separate old cancelled sibling vs another active sibling and no cross-order approval carry-over. If rollout is authorized, preserve existing cron, channels, old tasks, and permissions; verify idempotency, exact ClickUp field/note receipt and next AutoBrief record without test messages. Retain the previous deployed bundles for rollback; do not roll back unrelated live changes.
