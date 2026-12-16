# Production rollout — 16 December 2026 (MYT)
Approved by the owner for new orders only, without backfill. Cutoff 08:17:14 MYT / 2026-12-16T00:17:14Z, using canonical order placement rather than task creation.
- Inbox shopee-phone-capture-lookup v2, bundle 013b48d5bf2d1797c528d59943614937a80ff3263d21dbd78c2c2a55ff9a97b8.
- Order shopee-phone-clickup-sync v3, bundle e59c82f00b9bd58dd3c3511869d36c64e84127966d1d01db522749d6bf779db5. Existing schedule retained; staff lane enabled with cutoff.
- Inbox task-brief-media v18, bundle c5f90a8855ef56886b36775b5a13e7638e6ba70bb2828e5f6065874ccb1090a8. Compared to candidate index, both new helper call sites are gated by the cutoff before running; old proof stays unchanged.
- Order customer-design-review v17, bundle 6c106d157adfdd1a3c050d98bc68cfea50a63d1f7d3e46f3b99e5ac6dfd0e886. Compared to candidate patch, canonical marketplace placed_at is additionally loaded and the no-contact fallback only runs from the cutoff. Existing phone and BSUID behavior preserved.
- Staff note claims migration applied on Order only; anon/authenticated reads denied and RLS enabled. Auth settings preserved for all four existing functions. Exact real-order staff lookup and recipient resolution checked read-only; no messages sent and no historical writes.
- SOP Master v1.25, Pesanan v1.30, Sistem v1.38, Changelog v1.68, KB-WA-BSUID-001. The branch retains staged artifacts and this rollout delta; do not automatically redeploy old repository main.
