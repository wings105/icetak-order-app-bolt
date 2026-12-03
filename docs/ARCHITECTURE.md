# iCetak Architecture

Last reviewed against production: 2026-08-29 MYT.

This document describes system ownership and data flow. For exact live versions/counts, verify `docs/PRODUCTION_STATE.md` and the live services.

## Ecosystem map

```text
Customers / Staff
      |
      +--> Customer Web / Order Portal -------------------+
      |                                                   |
      +--> Admin V2 --------------------------------------+----> iCetak Order System Supabase
      |                                                   |       buivecgahhmrhlmfujgt
      +--> WhatsApp / Shopee Chat --> Unified Inbox ------+           |
                                      uujcqcsfghqkukaydruc            +--> Orders / Payments
                                               |                      +--> Drafts / Order Sessions
                                               +--> extraction ------>+--> Production Components
                                               +--> triggers -------->+--> ClickUp Outbox
                                                                      +--> Shipping / Tracking
                                                                      +--> Finance / QRPay
                                                                      +--> Customer Master / CRM
                                                                                |
                                                                                +--> Activepieces / ClickUp
                                                                                +--> ParcelDaily / couriers
                                                                                +--> WasapFlow notifications
```

## 1. Customer application

Primary code lives under root `src/` and `public/`.

Responsibilities include customer browsing/order entry, order history, customer order detail, review/payment pages and tracking presentation. Customer code must not become a second admin application.

Customer-facing writes should flow through existing RPC/Edge Function contracts so server-side validation, payment rules and audit behavior are preserved.

## 2. Admin V2

Primary code: `icetak-admin/`.

Admin V2 owns operational UI for orders, draft review, payments, finance, QRPay, shipping, WhatsApp controls, pickup counter, AI learning, customers and staff/permissions.

Detailed boundary: `docs/ADMIN_V2_SOURCE_OF_TRUTH.md`.

Rule: when changing admin behavior, start in `icetak-admin/`. Root customer code is not the place for admin business logic.

## 3. Order System Supabase

Project: `icetak-order-system` / `buivecgahhmrhlmfujgt`.

This is the canonical transactional backend. Major domains include:

- customers and customer master/identifiers
- orders and order items
- payment sessions, transactions, unmatched transactions and voids
- QRPay draft store, corrections and learning rules
- order sessions and fulfillment grouping
- production components and ClickUp sync/outbox state
- shipments, tracking events and notification state
- pickup checkouts/bundles/handovers
- finance and operational alerts
- marketplace/Shopee normalized records
- admin users, permissions and audit data
- runtime/integration settings

Repository source for this backend is primarily under `supabase/`.

## 4. Unified Inbox Supabase

Project: `icetak-unified-inbox` / `uujcqcsfghqkukaydruc`.

The frontend lives in `apps/inbox/` and is served at `https://shop.decocake.my/inbox/` by the existing Cloudflare production Worker. It has its own React/Vite dependencies, assets, scoped service worker and cache. Hosting shares the storefront origin; Supabase ownership and existing backend bridges remain separate. See `UNIFIED_INBOX_HOSTING.md`.

This project is conversation-centric. It owns:

- customers/identities as known by inbox channels
- conversations and messages
- WasapFlow raw webhook capture
- message media and media cache work
- tags and quick snippets
- Google contacts cache
- external order summaries linked from Order System
- conversation AI jobs/analyses and semantic triage
- Shopee chat ingest receipts/events
- message references and order links
- chat-trigger endpoints that collect current-session evidence for order drafting

It does not replace the Order System as the canonical order/payment database.

## 5. Draft-first order creation

Current principle for AI/chat/payment-assisted flows:

```text
signal
  -> resolve customer/conversation
  -> active Order Session
  -> gather evidence only inside current session boundary
  -> draft
  -> admin/customer confirmation according to source
  -> real canonical order
  -> production approved/queued
  -> ClickUp and fulfillment
```

Important consequences:

- A closed/converted order session is a hard history boundary.
- Seller generic snippets/catalog/courier menus must not become customer order evidence.
- QRPay payment does not justify arbitrary draft matching; uncertain matching fails closed.
- Pickup/cash orders remain real orders with explicit payment/lifecycle state, not informal side records.

Detailed contract: `docs/UNIFIED_ORDER_DRAFT_ENGINE_V1.md`.

## 6. ClickUp / production workflow

Supabase owns the order and component record. ClickUp represents production work/tasks.

The integration is designed around stable component/order IDs and idempotent outbox/callback behavior. A component should map to one ClickUp task; duplicate reconciliation must occur before creating another task.

Activepieces acts as an integration runner where configured; it is not the canonical order database.

See `docs/ACTIVEPIECES_WHATSAPP_ORDER_AND_SHIPPING_SETUP.md`.

## 7. WhatsApp / WasapFlow

WhatsApp appears in both projects:

- Unified Inbox: inbound conversation capture, media, send helpers, session/window context and trigger extraction.
- Order System: transactional notification queues, admin controls, order-specific opt-out, payment/production/shipping notifications and safety guards.

Do not bypass notification queues/guards with a new direct send path unless the design explicitly requires it. Automatic sends must respect master controls and per-order/session rules.

## 8. Payments / QRPay

Canonical payment state belongs to Order System.

The payment architecture uses explicit payment sessions/transactions and separate unmatched/attention paths. Matching logic should be conservative and idempotent. Manual recovery should create an auditable link/override rather than silently rewriting history.

## 9. Shipping / tracking

Canonical shipment records and tracking state live in Order System. ParcelDaily/courier integrations update shipment/tracking state and customer/admin surfaces consume that state.

Shipping readiness and production readiness are separate concepts. Avoid inferring one solely from the other.

## 10. Marketplace / Shopee

Raw marketplace webhook history and normalized marketplace entities live in Order System. Shopee chat ingestion also feeds Unified Inbox so conversational context can be linked without moving the order ledger out of Order System.

## 11. Documentation hierarchy

Use this hierarchy when facts conflict:

1. Live production service/database state
2. Current `production` branch source
3. Newest relevant migrations/tests
4. `docs/PRODUCTION_STATE.md`
5. Subsystem source-of-truth document
6. Older historical docs/chat context

When a lower layer is stale, update the documentation after confirming the newer state.



### AI Action Dashboard (2026-09-19)

Admin v2 calls Order `admin-ai-dashboard`, which validates staff permissions and combines canonical CRM/orders/session with bounded Inbox `ai-dashboard-bridge` reads. Review state/audit live in Order System; provider send claims live in Inbox. The bridge reuses the existing private server token. See `AI_ACTION_DASHBOARD.md` for deployment targets, limits and verification status.


## 2026-09-30 — Business Command Center

- Backend VERIFIED; frontend implementation ATTEMPTED. Five views: Overview, Sales & Chat, Orders & Production, Shipping, Finance & Health; date/source filters and optional 60-second refresh.
- Order System owns operational and audited sales data. Unified Inbox owns chat aggregates. Service-only snapshot RPCs are joined by authenticated admin-command-center (v3) and private token-authenticated command-center-bridge (v1). No browser service/bridge credentials.
- Sales events are idempotent, version checked and audited. Won requires a real noncancelled order plus admin confirmation; quotation requires confirmed dispatch. No messages or order/payment mutations are added.
- Ledger uses existing finance_admin_report posted entries across all finance sources. GMV, cash receipts and Shopee settlement remain separate. Missing settlement is not zero; Shopee COMPLETED is not delivery proof; 1970 ship-by dates are flagged.
- Verified live SQL snapshots, service-only grants, sales lifecycle/retry/version checks in a rolled-back transaction, gateway owner/staff redaction and no-auth rejection, TypeScript and production build/source ownership guard.
- Not verified: desktop/mobile rendered interactions and authenticated hosted frontend. Browser download failed; public site reaches Admin Login. A GitHub commit does not prove frontend hosting publication.
- Existing production webhooks, automations, messaging and customer app preserved; no historical backfill.



## 2026-10-01 — Derived order work read model

Order System owns private ai_clickup_work_snapshots, ai_order_work_source and service-only icetak_ai_order_work_queue. Existing ClickUp ingestion additionally projects full task snapshots, including marketplace tasks without Webapp IDs. No new canonical mutation/public endpoint. Timestamp monotonicity and exact unique references protect mapping; conflicts remain unknown. Authenticated admin-ai-dashboard joins scoped operational context for chat and separately returns global order work. Chat review/subject confirmation remains independent. Stored replay and separately scheduled connector-based provider pull are distinct recovery layers; see AI_ACTION_DASHBOARD.md.


## 2026-10-01 — SKU renderer native PNG automation

The existing Cloudflare asset Worker owns `/render-test/output.png` and `/render-test/automation`, using managed Browser Run to execute the same Canvas renderer. Other customer/admin routes remain static assets. Order System render-template owns template snapshots, owner-authorized API-key management, service-only key hashes/rate counters and 30-minute signed output grants. AP may download and upload the PNG to an explicit ClickUp task; the renderer itself does not send comments/messages or mutate orders. See RENDER_AUTOMATION_AP.md for verified output and integration limitations.


## 2026-10-03 — Order contribution is a private managerial read model

Order System owns versioned raw-material defaults and per-marketplace-order cost snapshots in private finance tables. Existing finance-admin owner auth mediates read/write RPCs; browser clients cannot query those tables/functions directly. Nett continues to come from canonical marketplace_order_financials. Order contribution does not create ledger/journal entries or replace business P&L. Snapshot/version/audit behavior and Admin V2 surfaces: ORDER_PROFIT.md.

## 2026-10-04 — Contribution targets

Admin V2 now has a VERIFIED contribution-target read model and direct-order cost review. The Order System privately owns goal/workday settings and direct cost overrides; existing Shopee nett/cost and sales-channel identity/date rules remain authoritative. Dashboard and Finance distinguish known actual/estimated totals, missing orders and overhead goals. finance-admin v32 deployed with unchanged owner/JWT gates; no accounting journal, payment/provider or historical cost backfill. Hosted owner UI interaction remains pending. See [CONTRIBUTION_TARGETS.md](CONTRIBUTION_TARGETS.md) for formulas, cohort limits and evidence.

## AWB reference task actions

The standalone exact-order AWB preview reads Order System's private ClickUp projection. Owner-approved buttons POST scoped task actions to `awb-preview`; that function validates a signed page grant and current membership/configuration, claims a private delivery receipt and forwards one task to an admin-configured HTTPS webhook. Admin V2 Settings owns the private destination through authenticated `webhook-forward-settings` kind `awb_preview`. External automation owns resulting task updates. No direct order/payment/WhatsApp mutations or Unified Inbox changes. See `AWB_PREVIEW.md`.
# Inline Inbox reply context (2026-10-10)

The active Inbox staff session calls JWT/member-checked `inbox-reply-suggest` in Inbox. That gateway loads actual chat evidence and calls private `inbox-reply-context` in Order System with the existing bridge key. Canonical CRM/session/order/work reads and the shared AI Dashboard SOP analyzer return a short draft DTO. Inbox rechecks chat revision before returning it; the composer discards expired/outdated results. This is a read-only draft calculation, with existing send paths preserved. See INBOX_REPLY_SUGGESTIONS.md.

## 2026-11-02 — AutoBrief transactional follow-up

Order AutoBrief owns exact task/wording/CF evaluation and its leased worker. A
service-only priority dispatcher reuses that worker for missing-detail and due
tasks. Private Inbox `autobrief-followup` verifies the provider order and exact
shop/buyer conversation using the existing credential/signing transport, then
owns one durable delivery receipt per order/phase. Fresh revisions and both
project controls guard its two fixed transactional texts. Existing local session
evidence remains authoritative for linked WhatsApp/pre-order context; fallback
provider reads never precede placement. There is no new public sender, credential
producer, owner UI or payment/shipping ownership change. See AUTOBRIEF_FOLLOWUP.md.

## 2026-10-12 — Shopee operations and direct finance

Private marketplace_ops in Order System owns durable raw-event recovery, audit attempts, auxiliary shop alerts and release cursors. Admin V2 Shopee Monitor accesses a JWT/active-admin gateway with order-management and finance permission checks. Inbox owns per-shop credentials and fixed signed read-only financial APIs; Order normalizes evidence into the existing finance pipeline and separate currency wallets. Historical chat preserves session and current identity boundaries. The old AP finance dispatch is disabled; existing external token refresh remains the only producer. SG credential import is still blocked, and financial history proceeds asynchronously. See SHOPEE_WEBHOOK_OPERATIONS.md.

## Material stock (14 October 2026)

Order System owns the private stock schema and canonical-event work queue. Admin V2 Stok uses JWT stock-admin to call service-only invoker stock RPCs; browser roles cannot query the private tables. Actual order/item changes and sent pickup-ready receipts feed a bounded 20-order every-minute worker. To Ship reserves; shipping evidence or a current sent pickup-ready notice consumes once. ClickUp is outside this inventory event path. Materials, per-size/shape/exact-item usage, allocations, immutable ledger, admin request receipts and review/audit remain separate from Finance. Opening counts and purchases are manual; unknown units/mappings/counts block physical use. See STOCK_MANAGEMENT.md for rates, cutover and ownership transfer.

## Acrylic & Artpaper production (16 October 2026)

Admin V2 reads existing ClickUp work, latest complete task snapshots and image projections through JWT active-admin `acrylic-production` and service-only invoker `icetak_acrylic_production_snapshot`. CF job gates material eligibility; ClickUp status controls stage, and task/item evidence supplies colour/size/quantity. The public standalone cutting display remains read-only. The authenticated Admin queue also reuses existing JWT `task-clickup` for explicit Review Customer production shortcuts and task Complete, including provider readback and source projection; stock consumption remains independent. See `ACRYLIC_PRODUCTION.md`.

## 2026-10-20 — Background task detail observations

Order/task triggers plus an every-minute private worker persist per-task readiness, automatic remarks and audit in Order System. Inbox's read-only private context supplies exact session/phone-bound evidence. Admin V2 exposes separate customer-question attention and sticky later-detail review. Existing current-source brief confirmation acknowledges review. No provider messages, source task updates or canonical order/payment changes occur. See ORDER_DETAIL_AUTOMATION.md.

## 2026-10-21 — Task design materials

Order task-workspace exposes a detail-only sanitized source dossier and task-asset-ID binary reads after existing staff auth. Inbox retains original messages/media ownership; its private task-brief-media bridge may prepare four uncached originals through the existing wasapflow-media downloader and then sign the cache. No browser bridge/provider credential or new chat-send path is introduced. Native handoff reuses existing work/brief audit contracts; external ClickUp publication remains separate. See TASK_DESIGN_DESK.md.

### AI task designer workspace (2026-10-21)

AI Dashboard defaults to a filtered task list, exact scoped original chat and designer brief/output panel. It reuses task-workspace read/asset/private upload contracts. Order `task-clickup` owns explicit owner-configured provider status/attachment/comment actions and readback, with service-only `task_clickup_actions` receipts and claim RPC. Inbox source ownership and native final/QC remain unchanged. See AI_ACTION_DASHBOARD.md.

## 2026-10-25 — Roadmap review audit

Order System owns `icetak_roadmap_ai_runs` and append-only `icetak_roadmap_ai_events`. Owner-authenticated SECURITY INVOKER RPCs start/checkpoint/finish one feature at a time, serialize active claims and atomically save evidence, private progress notes and optimistic metadata updates. The roadmap frontend exposes a private AI Checker tab, latest coverage per feature and paged review history; public release JSON remains independent. This is an invocation protocol, not an AI worker/scheduler or a provider automation. See `roadmap/AI_CHECKER_README.md`.

## Native WhatsApp keyword automation (30 October 2026)

Unified Inbox owns the private wa_automation rules/run/event ledger and message-driven leased work. Order System owns staff authorization, canonical draft replay and order notification policy. Existing draft extraction and external sender guards are reused. The three native rules are active after corresponding external actions were skipped/published and hosted Admin verification passed. Every native transition establishes a fresh message-time boundary; settings edits preserve it. See `WHATSAPP_KEYWORD_AUTOMATION.md`.

## AutoBrief operational logs — 2 November 2026

Admin V2's existing Automation page reads Order-owned job snapshots and private
follow-up transition history through the active-admin JWT gateway. The invoker
log RPC is service-only; no browser grants or customer send controls are added.
Inbox remains authoritative for per-order/phase delivery receipts and exposes
attempt metadata through its existing private inspect bridge. Routine poll
clocks do not create transitions or change the stable ClickUp brief remark.
See [AutoBrief contract](AUTOBRIEF_FOLLOWUP.md).

## 2026-11-06 — AutoBrief native render ownership

Order System's private `render_auto` queue owns five-minute delayed work after a new
AutoBrief confirmation. The separate authenticated `autobrief-render` worker uses
existing integration credentials, deterministic wording-preserving field mapping and
the shared Cloudflare Canvas renderer. Template readiness/mapping is Admin-managed;
unknown input stays review. Fresh canonical/task/version checks precede upload;
leased deterministic filenames and uncertain-result reconciliation prevent blind
resends. Existing confirmed tasks are not backfilled; no customer sends/status edits.
See [native render contract](AUTOBRIEF_RENDER_AUTOMATION.md).

### Render Studio

Order System owns private draft/font/vision-job/event records. Authenticated
Render Templates edits a draft; explicit confirmation publishes through the
existing audited template save RPC. Only confirmed records feed public PNG
rendering and the native five-minute AutoBrief worker. See [contract](RENDER_STUDIO.md).

## Owner MCP event bridge — 6 November 2026

A credential-free `icetak-mcp.msg-ebye.workers.dev` gateway forwards MCP/OAuth to the
Order System Edge Function. Exact-order AutoBrief confirmations enter a separate private
outbox. ChatGPT can read current briefs and post scoped ClickUp review comments after
subscription. Existing native automation remains independent. See [MCP contract](ICETAK_MCP.md).

## OpenAI management portal (3 December 2026)

Order System owns private OpenAI credit observations, module/model and prompt inventory, API telemetry, rate snapshots and management notes. Admin V2's authenticated role-checked RPC mediates access. Existing Order/Inbox workers observe provider requests without changing their decisions or retries; Inbox reuses its existing Order bridge for telemetry. Existing acrylic cost/checkpoint records remain separately identified. See `OPENAI_CONTROL.md`.
