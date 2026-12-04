# Smart Acrylic Prepaid Scheduling & Delivery ETA
Status: production database and Edge Functions deployed; frontend release and actual customer journey verification tracked separately.

Scope: new admin-opted-in, unpaid custom acrylic prepaid courier drafts only. Cash Counter, pickup, already-paid, mixed carts, custom seller deal prices, combined shipments and old fixed drafts retain current flow. User-facing labels: Proses Biasa (Pre-order) / Proses Segera (Urgent), referring solely to production, never courier speed. 

## Implementation on this branch
- Admin draft switch and customer horizontal ETA timeline, versioned server quote, actual backend price matrix, current discount/add-on/rounding/free-shipping calculations.
- Atomic service-only checkout RPC reuses existing payment reservation, row lock, exact draft version and retry behavior.
- MYT noon cutoff, Friday, existing print-desk holiday dates, review and production buffers. No guarantee of shipping or arrival.
- Cached workload every 15 minutes using existing task snapshots, distinct due/overdue/urgent union. Admin config auto/manual and adjustable capacity (initial assumption 30), stale/incomplete data uses Busy. Daily 90-day transit statistics, minimum 20 observations by state or region, fallback for sparse samples. No per-checkout ClickUp scan.
- New prepaid ClickUp task creation uses recalculation from recorded payment time, fixed purchased production tier, due date target and customer required date separately, Notice URGENT. Existing task and cash paths unchanged.
- Customer-facing quote text clarifies production priority and does not promise exact dispatch date.

## Evidence (controlled only)
- 22 isolated calculator cases passed in JS tool execution on initial commit.
- Native PostgreSQL rollback tests passed: price matrix, totals, ACL, fixed/pickup/seller-deal rejection; synthetic checkout stale version, RM19.50 payment base and repeat confirmation same payment reservation. No persisted test rows or schema from these tests.
- Native rollback on cached workload/transit: six unique due/overdue/urgent acrylic tasks on observed snapshot; incomplete source correctly returned Busy. SPX Kelantan 52 samples, 1–2 calendar days; J&T West 41 samples, 1–2 days. Ninja fallback. No cron jobs/config rows persisted from test.
- CI Public Domain Guard/build, Render Studio Checks, Documentation Handoff Reminder passed on 5b72faa2. Hosted browser interaction remains unverified.
- Native PostgreSQL rollback tests passed actual-payment/review retiming, noon cutoff, Friday/holiday, unchanged price.
- Production migration versions 20261204053101, 20261204053107, 20261204053909, 20261204054007 applied. Three relevant cron jobs active; deployed customer API v17, draft review v29, ClickUp outbox v52, portal API v24 and due-update worker v1. Invalid token requests to checkout and due worker returned 401.

## Remaining release gates
- Actual rendered checkout on mobile and desktop, authoritative quote consistency across state/address selection, live hosted safe canary and deployed Edge Function source verification.
- Paid item and approval triggers persist updated ETA; ClickUp due-update worker uses lease, exact existing due date and task guards. Actual paid customer and review-update journey has not been exercised on live orders.
- Verify frontend production deployment and no duplicate order/payment/task in a real controlled end-to-end journey; do not mark completed merely on branch commit or successful build.
- Courier handover-specific closure settings remain a fallback to shop operating calendar; actual future courier delivery remains an estimate.

No existing customer records should be backfilled for this feature.
