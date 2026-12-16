# WhatsApp exact-order staff link (staged artifact)

SOP review 2026-12-16 08:11 MYT: Master v1.24, Pesanan v1.29, Sistem v1.37. KB-GOV-001 and KB-CU-001. Not a routing-policy change.

This adds one no-phone lane to the existing 2-minute phone sync, using exact Shopee order-links already received by Unified Inbox. It has no new schedule; it does not contact customers, start AutoBrief, switch review routes, derive a phone from shipping, or inspect unrelated chat. Runtime baselines copied from live (the original function bodies are not in repo main):

- Order `shopee-phone-clickup-sync` v2, bundle 9fd43c3c02a09a0ec4520195935c564095484198140e45d4ef48dac6cf13cbcb.
- Inbox `shopee-phone-capture-lookup` v1, bundle a63e81c9497531f68908d4e2a3fa756f498262f7f9419e498b27ca22a4b3b30f.
- Receiver contract audited against live `customer-design-review` v16. Existing ClickUp field named `whatsapp@username` actually requires a raw verified BSUID; staff-facing @handle goes in #NOTA. A matching legacy @handle or any existing field content is never overwritten automatically. Staff can search the exact order in Unified Inbox. No unverified link format is guessed.

## Verify and roll out

1. Run `node ops/whatsapp-bsuid-20261216/staff-sync/tests/wa-order-staff-sync.mjs` with Node 24. Fixtures execute both actual worker entrypoints through mocked Deno serve + fetch. No production records or requests are involved.
2. Compare live Edge bundle hashes again. If changed, carry the new lane into fresh live source rather than replacing unrelated changes. Stage the two functions from this artifact's nested `supabase/functions` paths, including the shared helper, to their correct separate projects. Preserve their existing authentication settings and bridge token. Apply `order-project.sql` **only** to the Order project. Back out by removing the cutoff setting; retain claims for audit. Do not set past cutoff or run bulk backfill.
3. Validate in staging with synthetic fixture tasks: no phone, exact order ref, verified sender BSUID + handle, arrive before/after ClickUp; multiple tasks/buyers/conflict; existing staff note; duplicate tick; uncertain note submission. Expected order: Inbox bridge deployment first, then worker with cutoff unset, then enable at the approved present UTC timestamp via Order private runtime key `shopee_whatsapp_staff_sync_after` (ISO 8601), only after tests and monitoring approval. No cutoff or invalid cutoff leaves existing behavior unchanged. Keep the existing cron and legacy phone toggle.
4. Monitor counts `wa_matches/wa_fields/wa_notes/wa_conflicts/wa_errors/wa_uncertain` in the existing run log. A note claim with uncertain outcome is never sent again automatically; reconcile the live task and fix manually if needed. No personally identifying values are stored in run counts or note-claim table.

This lane suppresses neither outgoing review nor follow-up on its own; those are separate components and only exact, current evidence should influence them. A chat link does not approve design, and copying older artwork approval is out of scope.
