# Smart Order Scheduling & Delivery ETA — initial implementation
Status: ATTEMPTED, isolated calculation only. Not enabled in production.

- Base time: trusted server Malaysia time, actual paid timestamp for prepaid, confirmed timestamp for cash pickup. Noon and later moves to next shop workday. Friday and supplied holiday dates are closed.
- Normal Express target dispatch today/next workday if eligible, Standard +2/+3 shop workdays. Busy/Peak add one/two days. Review waiting extends upper bound; later approval recalculates schedule only (not settled price). Customer-facing dates are estimates, not guarantees.
- Courier transit defaults for west region: SPX and Ninja 1–3 days, J&T 1–2; east fallback 5–10 until sufficient data, unknown address blocks checkout. Transit is calendar days; pass known courier handover closure dates separately. Live empirical ETA segmentation, carrier pickup schedules and holiday settings remain to be connected.
- Inputs are trusted server-resolved integer-sen item prices, quantities and shipping fee. Only explicitly opted-in acrylic draft profiles may use auto scheduling. No mixed cart repricing or custom discount changes without full authoritative pricing validation.
- Compare both services; choose Standard if safe, else Express if potentially viable. Block late/closed/unknown, require explicit acknowledgement for risk. No deadline defaults to Standard. For shipping, ClickUp due date targets earliest dispatch at Malaysia noon; pickup safe scheduled date is the agreed date.
- The engine does not mutate state, make a reservation, or establish that production is available.

## Integration acceptance gates (not implemented)
1. Admin QuickOrder/QRPay approval: opt-in pricing profile, Fixed override, preserve original options; authoritative catalogue/profile prices and existing discounts/free shipping.
2. Public order-review.html: editable required date, no-date checkbox, horizontal schedule, address/courier quote, risk acknowledgement, versioned server quote. Never expose admin tokens. Existing cash order redirects immediately to order page; add a separate guarded customer scheduling interaction there without creating duplicate order/task.
3. Extend atomic icetak_customer_confirm_checkout with trusted quote validation under row lock, payment-session idempotency and version check. Never change confirmed or paid amounts. Recalculate schedule after actual payment/approval, not amount. Test crossing noon while payment is pending, retries, stale quote, free shipping and failed payments.
4. Store required date separately from production target; project correct target and range to ClickUp creation and idempotent update for existing cash task; preserve manually fixed tasks, urgent Notice mapping and review workflow.
5. Admin settings for normal/busy/peak and closure calendar. Later scheduled bounded distinct-task count (due today, overdue, urgent Notice, review readiness), cached load and manual override. Checkout must not scan ClickUp live.
6. Native SQL rollback, service-only authorization, regression suite, actual browser desktop/mobile, hosted canary, deployment readback. No historical backfill or customer messaging in testing.

Run node scripts/check-smart-order-scheduling.mjs for isolated calculator tests. No production feature is claimed by this branch.
