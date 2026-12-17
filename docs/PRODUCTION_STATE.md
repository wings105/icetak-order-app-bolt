# 2026-12-18 — Developer MCP

- [PRODUCTION] PR #307 at `13bd3e8` deployed the owner Manager update, the Order System engineering migration `20261217233115`, the `icetak-mcp` v18 Edge bundle and the v4 gateway. The signed-in owner read the roster and activity. The existing operational OAuth status succeeded. ChatGPT and Claude discovery and consent forms worked. Unauthenticated and unregistered clients were denied. The separate developer path is [documented here](../ops/developer-mcp/README.md).
- [VERIFIED] Scoped lifecycle, provider requests and release checks passed isolated tests. No agent enrollment, authenticated developer pilot, independent agent sessions, private Drive server access or provider enforcement was established by the deployment. See [release evidence](../ops/developer-mcp/VERIFICATION.md).

# 2026-12-12 — Ordinary spelling verification

AutoBrief worker v142 verifies previously unsupported ordinary-word spelling
corrections through OpenAI using the exact current source and proposed output.
Verified receipts are cached and retained in the private confirmation audit.
The reported case confirmed at 98% with corrected Customize Name; protected
identity and numeric fields retain their existing guards.
See [AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-12-07 — Customer wording corrections

AutoBrief worker v132 validates final OpenAI wording against complete selected
source spans instead of requiring concatenation of stale notes and corrected
chat. Exact-task production confirmation and comment/field readback passed.
See [AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-12-04 — OpenAI usage controls

The OpenAI portal adds a master switch and seven function switches with audited,
versioned writes. All seven guarded runtime packages are deployed and read back;
acrylic shares its existing Settings switch. Native transaction tests and controlled
desktop/mobile interactions pass. Hosted signed-in owner acceptance remains pending.
See [OpenAI Control](OPENAI_CONTROL.md).

# 2026-12-03 — AutoBrief chat channels

AutoBrief worker v126 and Inbox task-brief-media v16 add independent customer
WhatsApp/ShopeeChat indicators and verified WhatsApp phone links to all supported
brief profiles. Existing triggers, confirmation rules and message sends retain
their behavior. See [AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-23 — Shared target allocation handoff

AutoBrief v117 carries verified group-allocation evidence into the glossy
wording model and cache signature. Shared custom-name wording applies to
each custom-name topper in the same order unless buyer instructions differ.

# 2026-11-23 — Names follow purchased quantity

AutoBrief v116 instructs OpenAI to allocate multiple birthday names according
to purchased quantity and include a designer note. A single set can contain
both names and ages; two sets can use one matched name/age each.

# 2026-11-23 — Bare birthday age wording

AutoBrief v115 interprets a buyer-supplied name followed by a bare number
as birthday name and age. The model preserves the number without adding
Turn, years old or Tahun. Changed policy inputs refresh cached analysis.

# 2026-11-20 — Birthday age intent

AutoBrief v112 clarifies common birthday age phrases to OpenAI. Names with
Turn/Turns or age-unit phrases are explicit custom topper wording. Cached
analysis refreshes under the new policy while source verification remains.

# 2026-11-20 — Wording evidence labels

AutoBrief v111 validates exact customer evidence with optional field labels.
OpenAI wording can omit Nama/Name/Umur/Age labels while retaining the original
name and age. The cached current-input analysis can pass this verification.

# 2026-11-19 — OpenAI mixed order context

AutoBrief v110 and Inbox task-brief-media v12 are active. OpenAI selects
customer evidence for each task from the bounded active-order group.
Controlled checks cover shared messages, exact note quotes, artwork, cache
reuse, unavailable providers, and edible/acrylic category previews.

# 2026-11-19 — Multiple active orders

AutoBrief v106 isolates an exact-order Buyer Note for OpenAI when shared
chat is ambiguous and no order-bound messages are available. Chat ambiguity
remains recorded separately from the verified wording decision.

# 2026-11-18 — OpenAI decides glossy wording

AutoBrief v102 verifies OpenAI wording against quoted Buyer Note or order chat evidence. The glossy worker no longer uses the parser as a wording fallback.

# 2026-11-18 — OpenAI wording and delivery-only notes

AutoBrief v101 analyzes custom glossy topper wording before confirmation.
Render v7 allows confirmed wording with an independently identified
delivery-only Buyer Note. See [AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-17 — Unlabelled glossy topper wording

AutoBrief confirms complete unlabelled chat wording when current OpenAI analysis
scores at least 90% and cites matching customer text for one verified glossy
custom item. The worker saves the original text and line breaks in ClickUp.
See [AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-16 — OpenAI wording confirmation

Order AutoBrief v99 is live. Verified OpenAI evidence at 90% or higher can
resolve missing wording, name or design mode when the source supplies exact
wording for the matched SKU. Two exact-task runs and direct ClickUp readback
verified both items at 98%, with the original line breaks, Ai Check, Confirmed
and the proof comments. See [AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-15 — Edible/Wafer AutoBrief artwork and phone updates

Order AutoBrief v97 and its Order/Inbox migrations are live. An exact-task run
matched two uncaptioned images to two print units, updated the existing ClickUp
brief with both original attachments, and set Ai Check and Confirmed. A
read-only Inbox check verified phone-bound images, and a rolled-back test of
the deployed ClickUp trigger verified a valid phone change queues the exact
task. A naturally occurring phone edit through the full hosted path still
needs observation. See [AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-10 — OpenAI confirmation by product label

AutoBrief v91 confirms a SKU when the customer supplies a unique product
label, name and age in order chat and current OpenAI evidence agrees.
Live readback verified both items at 98% and 95%. See
[AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-09 — OpenAI confirmation from Buyer Note and chat

AutoBrief v88 can confirm a labelled Buyer Note name with an age supplied in
verified order chat when current OpenAI analysis scores at least 90% and cites
the source evidence. Live ClickUp readback verifies the selected task at 98%,
including the original age unit, Ai Check, Confirmed and proof comment.
See [AutoBrief product context](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-07 — Evidence-backed AI confirmation

Order worker v76 allows AI>=90 to confirm the latest exact customer wording for
one verified custom item, after current-signature, evidence-ID and conflict gates.
Real selected-task recovery and ClickUp readback verify94%, correct punctuation,
Ai Check, Confirmed and the original proof/summary comment with separate layout
and arrival-request instructions. Actual baseline/live guard/replay tests and
prior regressions pass. No sends; other runtime modules preserved. See
[contract](AUTOBRIEF_PRODUCT_CONTEXT.md#ai-confirmation-grounded-in-customer-evidence--7-november-2026).

# 2026-11-07 — MCP post-login database timeout

Production logs confirm owner login succeeded, then OAuth code persistence failed
with HTTP 500 / SQLSTATE57014 during a wider database timeout interval. MCP v9
adds a single idempotent retry of the same code hash, bounded authorization calls,
cleanup on failure and safe stage/request-ID diagnostics. Twenty actual-handler
regressions and live rollback idempotency/one-use/PKCE checks pass. Actual owner
ChatGPT linking remains pending; this does not claim the provider outage is repaired.
Consent/gateway CSP also allows only the two existing ChatGPT callback hosts;
controlled Chrome redirect testing proves self-only blocking and exact-host recovery.
See [contract](ICETAK_MCP.md#post-login-database-timeout-recovery--7-november).

# 2026-11-07 — Opaque-origin MCP consent popup

MCP v7 is active. Controlled connected-Chrome testing reproduces the reported
consent error in an opaque-origin popup; v6 diagnostics identify `cookie_missing`.
With short-lived Secure/HttpOnly/SameSite=None consent cookies, the same popup
and a normal tab reach expected invalid-credential rejection. Signed per-form
CSRF/request/expiry and foreign-Origin checks remain required. Fifteen regressions
pass. This is a controlled reproduction; real owner ChatGPT linking and downstream
ClickUp acceptance are still pending. See [contract](ICETAK_MCP.md#opaque-origin-popup-cookie-handling--7-november).

# 2026-11-07 — Independent MCP consent cookies

MCP v5 is active. Each signed form has an independent nonce-derived host cookie;
parallel Connect attempts no longer overwrite previous consent state. Connected
Chrome reproduced the pre-fix expiry and verifies both forms reach credential
validation after the fix using deliberately invalid QA credentials. Fourteen
handler/consent regressions pass. Owner OAuth linking remains pending.

# 2026-11-07 — MCP consent origin handling

MCP Edge Function v4 adds signed browser/request-bound consent tokens before password
authentication. Opaque/missing Origin no longer fails solely on that header; invalid
origin or CSRF evidence still blocks. Current actual-handler regressions pass. Owner
credential login and complete ChatGPT linking remain separate acceptance work. See
[contract](ICETAK_MCP.md#7-november--oauth-consent-form-origin-handling).

# 2026-11-07 — Default shared name for two custom sets

Order worker v75 applies one unambiguous note/chat name to both custom sets by
owner policy unless item-specific/conflicting instructions exist. Two-unit and
custom-task mapping guards remain; ready stock is excluded. Actual-worker tests
verify both custom task paths. Live mixed-order custom-task recovery verifies92%,
Ai Check, Confirmed and original scope/proof summary; no sends or ready-stock
change. Multiline proof is deduplicated by message ID. See
[contract](AUTOBRIEF_PRODUCT_CONTEXT.md#one-name-defaults-across-two-custom-sets--7-november-2026).

# 2026-11-06 — Unlabelled custom-name AutoBrief

Order worker v73 accepts a plain name with optional separate age for one verified
custom glossy topper; identical repetitions do not create conflicts. Scoped
negative/actual-worker/replay checks pass on baseline/live source. Real selected
task readback verifies clean wording90%, Ai Check, Confirmed and original proof
comment/summary. No sends; acrylic/lifecycle modules preserved. See
[contract](AUTOBRIEF_PRODUCT_CONTEXT.md#unlabelled-custom-name-chat--6-november-2026).

# 2026-11-06 — Owner MCP backend provisioned

`icetak-mcp` v3 and its credential-free Workers gateway are ACTIVE. OAuth discovery,
unauthorized rejection, controlled owner-grant exchange/current-brief read and hosted
consent HTML/CSP are verified. Handler/gateway and native rollback regressions prove
scoped tools, event capture/filter/retry, cursors, key rotation and comment dedupe.
No operational ChatGPT subscription or comment was created. Owner plugin linking,
real callbacks and closed-browser ChatGPT→ClickUp acceptance remain pending. See
[MCP contract](ICETAK_MCP.md).

# 2026-11-06 — AI QC Topper pilot

`ai-qc` v3 and `render-template` v14 are ACTIVE. Private QC queue, rules versions,
audit, native source/readiness checks and OpenAI vision are active for two pilot
templates. A real selected output passed rules v3. Earlier calibration defects
were safely held. Automatic printing release is disabled during pilot calibration.
Controlled actual-worker tests verify native file/brief/readiness handoff and
receipt reconciliation. Signed-in hosted owner log displays the latest PASS, summary and template version.
Native unauthorized calls return 401. SQL lease/ACL tests pass. See
[AI QC contract](AI_QC_TOPPER.md).

# 2026-11-06 — Conditional age layout (controlled verification)

Native renderer v4, gateway v13 and template vision v3 are ACTIVE. Sources
`age_number`, `age_prefix` and `age_suffix` preserve exact age spans. Actual-worker
controlled tests prove all three requested label layouts, task/source guards, one
upload and receipt readback. Existing AutoBrief confirmations/wording are not
modified. The current canonical AutoBrief worker is preserved (v72). New layout
drafts require operator visual review and confirmation. Signed-in production
editor tests and rendered preview verify all three conditional label inputs;
fresh future-order delivery remains a separate verification surface.

# 2026-11-06 — Render Studio draft workflow

`render-template` v12 and `render-template-ai` v2 are ACTIVE. Catalogue SKU selection,
paired-image paste/upload, reusable font names/aliases, queued vision setup and
explicit confirmed-version publication are implemented. Native rollback lifecycle,
actual-handler regressions, Admin TypeScript/source guard and full builds pass.
PRs #164/#165 frontend delivery passed Workers Builds and guard. Signed-in hosted
list/editor/catalogue selection, font-family adoption, full-resolution clipboard
paste and a real two-layer native vision draft are observed. Existing confirmed
versions remain unchanged until operator approval. See [contract](RENDER_STUDIO.md).

# 2026-11-06 — Native AutoBrief renderer

`autobrief-render` deployment v2 and `render-template` v8 are ACTIVE. Private queue, confirmation
+5-minute eligibility, exact wording mapping, source/paid/design guards and reconciled
ClickUp receipts pass controlled/live rollback tests and an operational native canary.
One-minute cron is enabled, forward-only rollout. PR #162 merged into `production`
at `534f517`; Workers Builds and guard passed. Admin field mappings and log source
build successfully. Hosted browser reaches the login gate, so signed-in mapping/log
interactions remain unverified. See
[AUTOBRIEF_RENDER_AUTOMATION.md](AUTOBRIEF_RENDER_AUTOMATION.md).

# 2026-11-05 — Detailed daily/MTD sales reports

Backend schema 3 and sender v6 are active with exact source/snapshot readback. Estimated provider cash-out contributes before release; matched-cost coverage, pending sales, signed shipping, material, packing and other extras share the paid-sale cohort. Calculation/ACL/month-boundary tests and formatter/CSV checks pass. Frontend source and builds are verified; signed-in hosted owner UI and future scheduled delivery remain separate. See [report contract](DAILY_BUSINESS_REPORT.md#daily-and-mtd-cost-bridges--5-november-2026).

# 2026-11-05 — Shared name/age AutoBrief and reading summary

Order worker v72 interprets explicit labelled name/age and all-topper scope as
clean wording plus a separate production instruction. Real two-task readback
verifies 95%, Ai Check, Confirmed and stable comments with source, understanding
and current-input AI summaries. Actual worker/replay/negative tests pass on
baseline and live lifecycle source; existing card/context/wording suites pass.
No sends; concurrent acrylic/lifecycle modules preserved. See
[contract](AUTOBRIEF_PRODUCT_CONTEXT.md#explicit-shared-name-and-age-notes--5-november-2026).

# 2026-11-05 — Catalogue-backed AutoBrief product cards

Order worker v71 resolves exact-session Shopee card IDs through the shared
shop/item listing and canonical product catalogue before associating wording.
Distinct glossy items require full guarded coverage. Live selected-order
readback verifies separate 95% wording, Ai Check, Confirmed and original comments
with card ID/title proof. No customer send. Concurrent live acrylic/lifecycle
modules were preserved. See [contract](AUTOBRIEF_PRODUCT_CONTEXT.md#catalogue-backed-product-card-chat--5-november-2026).

# 2026-11-04 — Explicit latest chat wording

AutoBrief recognizes Tulis, Latest Tulis, wording and Custom name labels with real or escaped newlines. An explicit latest correction supersedes older chat wording and ages; checkout/staff conflicts and incomplete, ambiguous or multi-item context still require review. AI remains advisory. Live worker v68 preserves the concurrent acrylic modules. Exact-task production readback verified the latest full wording, 90% confidence, Ai Check, confirmed and the existing comment identity. Controlled actual parser/decision tests passed; the durable Node regression script was added but could not be run locally because the executor was unavailable.

# 2026-11-03 — Recover original converted-draft AutoBrief

Order worker v54 preserves the original proven draft session before a later
independent order request. Matching draft/session IDs are mandatory; unknown or
mismatched scope remains review. Controlled actual-handler/replay checks and a
live exact pickup recovery verify correct 88% wording, Ai Check, existing
confirmation, one original reference attachment and stable comment identity.
No customer send or canonical payment/date/lifecycle change. See [contract](AUTOBRIEF_FOLLOWUP.md#preserve-original-converted-draft-evidence--3-november-2026).

# 2026-11-03 — Shopee historical-link AutoBrief recovery

Order worker v53 uses the existing authoritative current session reader when
historical order links cause a generic overlap response. Real ambiguity and
closed/history boundaries remain guarded. A live exact-order canary proves card
then detail text with one provider receipt/attempt each, follow up1 and a stable
brief comment; canonical active/cancelled statuses are unchanged. See [contract](AUTOBRIEF_FOLLOWUP.md#historical-shopee-links-versus-current-session--3-november-2026).

# 2026-11-03 — Website phone-session AutoBrief

The existing private direct-scope RPC now includes eligible pre-checkout WhatsApp
detail for website checkout phones using the draft lifecycle boundary, rather
than starting every website read at checkout. Inbox uniqueness, next-order and
15-minute worker gates are retained. Migration 20261103124646 is active; deployed
native rollback and actual worker boundary/CF tests pass. Fresh autonomous
website acceptance remains pending. See [contract](AUTOBRIEF_FOLLOWUP.md#website-checkout-phone-session--3-november-2026).

# 2026-11-03 — Direct cake topper WhatsApp AutoBrief

Order worker v52 and Inbox task-brief-media v8 are active. Two service-only
read contracts bind canonical printed component/item to the converted
pickup/prepaid draft session, or a unique website WhatsApp window after checkout.
Controlled actual-handler and native rollback suites prove CF/brief outcomes,
provenance, replay and identity/history/session safeguards. Live exact-order
reads/canary persist session provenance and hold a newer dated request without
field writes or sends. Fresh autonomous successful direct CF assignment remains
pending. See [contract](AUTOBRIEF_FOLLOWUP.md#decocake-pickup-website-and-converted-whatsapp-drafts--3-november-2026).

# 2026-11-03 — AutoBrief order card before detail request

Inbox `autobrief-followup` v8 and Order `clickup-order-brief` v50 are active.
Independent native order-card proof gates the first fixed detail text; uncertain
cards hold text, history reconciles without duplicates, and the stable brief/log
snapshot includes card status. Controlled actual-handler/native rollback checks
pass; deployed adoption preserves existing provider receipts with no new sends.
Fresh autonomous provider delivery remains pending. See [contract](AUTOBRIEF_FOLLOWUP.md#order-card-before-first-detail-request--3-november-2026).

# 2026-11-02 — AutoBrief logs and follow-up remarks

[PRODUCTION backend and frontend delivery; controlled UI VERIFIED] Private Order log events and a service-only paged RPC expose receipt snapshots and meaningful transitions through authenticated Admin V2 Automation → Log AutoBrief. Manual/API/unknown states, order/phase/status filters, receipt IDs/times/attempts, preserved failure snapshots and no-change dedupe are verified. Order worker v46 writes a stable MYT follow-up remark into the existing single AutoBrief; real ClickUp readback retains its comment ID and adopted first receipt has no new sends. Inbox bridge v7 and admin gateway v5 preserve authentication and send behavior. Native rollback and actual-handler regressions plus root/Inbox/Admin builds pass; rendered desktop/375px synthetic browser interactions pass. Release `60950cbd` passed Workers build `71d2e99b`; the hosted log route reaches its Admin V2 login gate. Hosted signed-in acceptance remains pending. See [contract](AUTOBRIEF_FOLLOWUP.md#admin-v2-logs-and-brief-remarks--2-november-2026).

# 2026-11-02 — AutoBrief missing-detail follow-up

[PRODUCTION backend; controlled workflow VERIFIED] Order `clickup-order-brief` v45 and Inbox `autobrief-followup` v6 implement the owner-approved glossy Shopee 15-minute request, reply/CF recheck and shipment-day 14:00 MYT hb policy, including standard SG display suffixes bound to canonical/provider product IDs. Private receipt/context/control tables, service-only claim/dispatch RPCs and minute plus 06:00 UTC daily dispatch are active. Existing real manual API delivery is adopted with zero new attempts, its live task retains follow up1, the same AutoBrief now includes Order ID, and minute cron smoke succeeds. Actual combined handler/provider clock/CF/replay/guard tests and native rollback/ACL checks pass. Future real deadline send and fresh autonomous reply receipt remain unobserved. See [contract](AUTOBRIEF_FOLLOWUP.md).

# 2026-11-02 — AutoBrief product references

[PRODUCTION backend] Order `clickup-order-brief` v42 includes current product title/SKU/product ID in its single comment, private brief and advisory AI context/cache. Unique one-to-one labelled Buyer Notes produce item-specific wording through deterministic matching with existing paid/time/status/staff/context guards; ambiguous labels remain review. Actual three-item ClickUp fields/comment references and persisted outcomes, live advisory title matching and controlled handler/replay/auth regressions verified. Product-card sequencing and broader media/post-confirmation acceptance remain separate. See [contract](AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-10-31 — Preserve Shopee fee detail at wallet release

[PRODUCTION backend] Release-only finance snapshots retain the immediately preceding complete webhook detail with original field provenance and enqueue the existing signed detail worker without stealing processing leases. Full/partial income responses and explicit zero remain authoritative; immutable history and source-key replay are preserved. Owner-scoped provider refresh restores complete monthly component coverage. Native deployed capture/report/replay/zero/missing/Excel/lease/privacy regressions pass in rollback, with no added security advisor findings. Hosted owner browser acceptance remains separate. See [finance contract](ORDER_FINANCE_DETAIL.md#preserve-detail-across-wallet-release--31-october-2026).

# 2026-10-31 — Automatic shipped-return finance losses

[PRODUCTION backend] Shipped refunds retain material and packing costs and use negative provider nett without double seller-shipping deduction. Pending claims reserve consumed costs as estimates; partial-refund retained income remains evidence-based. Existing private maintenance worker now refreshes return and escrow atomically with identity/stale guards, scheduled rechecks and recoverable backoff. Native calculator and controlled-handler regressions, live API/database/report outcomes and deployed worker v13 pass. Cancellation zero-value source migrations are synchronized without changing their original versions. No refund approval, bank/journal posting, customer send or frontend change; hosted owner acceptance remains separate. See [finance contract](ORDER_FINANCE_DETAIL.md#automatic-shipped-return-losses--31-october-2026).

# 2026-10-31 — Shopee-style Inbox order sidebar

[PRODUCTION] One shared compact card in chat-linked and direct/search order views follows marketplace reading order, with extra text at the bottom of the same card. Client-side linked-order status filters, exact cached product/model thumbnails, Malaysia dates, unknown amounts and existing action callbacks are preserved. Release `4502b760` / Workers build `f26f88fd` and hosted staff search-to-chat, both thumbnails, field placement and Unpaid/To Ship interactions pass. Forty-eight desktop/mobile/light/dark controlled assertions, Inbox TypeScript, full build and existing card/catalog checks pass. No customer send or order/payment action; hosted mobile and provider acceptance remain separate. See [sidebar contract](INBOX_ORDER_SIDEBAR.md).

# 2026-10-30 — WhatsApp keyword automation native takeover

Admin V2/backend PRODUCTION via PR #147 release `e06db334` and successful Workers build. Hosted owner settings/history/detail and seller/buyer/conflict preview pass; desktop/mobile visuals and browser logs are clean. The three confirmed external actions are published as skipped and all three native rules are active; other ingestion/media actions remain intact. Native activation boundaries prevent delayed pre-cutover status replay. Rolled-back native boundary/enqueue/dedupe checks and deployed worker heartbeat pass with no retained QA rows or customer test sends. A fresh real native provider/delivery outcome remains unobserved. See [contract and acceptance](WHATSAPP_KEYWORD_AUTOMATION.md).

# 2026-10-30 — Standard packing visibility

[PRODUCTION] Packing is separate in owner Finance/Target card arithmetic and monthly totals, direct order detail and Daily Business Report chart/table/CSV. Highest item tier once per order; direct postal included, pickup zero. Live schema-2 snapshot regeneration and signed-in hosted DOM/interaction checks pass after PR #145 / f56dfa3; screenshots timed out, mobile visual acceptance remains untested. Finance scope versus paid daily-report scope remains explicit. No message sending or canonical order/payment/shipping change. See [packing contract](DAILY_BUSINESS_REPORT.md#standard-packing-visibility--30-october-2026).

# 2026-10-30 — Direct Shopee order finance lifecycle

[PRODUCTION backend] Canonical paid/fulfillable order events now enqueue and kick signed escrow reads, with once-per-minute reconciliation of missing finance rows. Three-order leases, concurrent bounded reads, retry beyond ten attempts, stale-lease protection and recent-detail priority remove the missing-row skip and isolate historical release/refund work. The canonical finance table preserves the first evidenced estimate and its provenance, records post-COMPLETED checks and derives confirmed payout differences only from released amount/time. Active deployed sources match; actual provider reads repaired recent missing prices/fees, observed a new real canonical order and verified an existing completed/released order comparison. Native rollback lifecycle/priority checks, actual-handler/59 operations regressions, local runtime type checks and no-auth 401 pass. Historical enrichment continues; dashboard owner acceptance and exact Seller Centre Paid Order metric/date reconciliation remain separate. No customer send or payment/refund approval is added. See [finance lifecycle contract](SHOPEE_WEBHOOK_OPERATIONS.md#canonical-order-finance-lifecycle--30-october-2026).

# 2026-10-30 — Native AWB preview button actions

Backend deployed; controlled actual action handlers and native rollback checks VERIFIED. Three standalone actions use the internal ClickUp API connection for Review customer AWB/Finished and Complete, with live exact-task/order/options checks, readback, verified projections and shared per-task ledger guards. External action webhook is no longer used by this route. Print/Copy/layout retained. Hosted backend smoke confirms Complete on an already-complete task, with live provider readback/projection and a single sent receipt. Field/status transitions are controlled-provider tests; fresh live transitions and physical printer acceptance remain pending. See [AWB contract](AWB_PREVIEW.md).

# 2026-10-29 — Material stock reconciliation

Active reservation drilldown: private read ACTIVE and controlled Stock desktop/mobile VERIFIED. Material Reserve quantities and the order metric open the same paged, filtered current-allocation read model with exact material totals, canonical statuses and authenticated order links. Native/live sum and privacy checks, rendered navigation/search/pagination/stale/error/retry flows pass. No balance/order mutation is added. Hosted delivery is tracked in this release PR; signed-in operator acceptance remains pending.

Backend and hosted frontend delivery PRODUCTION (PR #140); controlled Stock desktop/mobile behavior VERIFIED. Later backend corrections retain count-covered releases, actual collection, blocked-work wakeup and explicit pending consumption. The owner-approved edible standard-MYR-price formula is active. Canonical completed production establishes a later-count cutoff without marking shipping. Existing private Shopee audit reader exact-order mode and the every-minute stock worker recover missing canonical item/original-price facts with bounded retries, item-only completeness and idempotent audit. Native price/source/ledger tests, actual signed reads, source recovery, replay and unchanged confirmed physical quantities are verified. No frontend or customer/payment/shipping/provider-write action is added. Custom usage, mixed historical count boundaries and signed-in operator acceptance remain pending. See [stock contract](STOCK_MANAGEMENT.md).

# 2026-10-27 — Acrylic production ClickUp actions

VERIFIED controlled full Admin desktop/mobile. Task cards set Finished/AWB Review Customer options or complete the exact ClickUp task through existing active JWT task-clickup v4, private API credentials, permissions/revision/receipt/readback safeguards and source projections. No new backend deployment or migration. Public standalone display remains read-only. Root/Inbox and Admin builds, production/ClickUp regressions and controlled action/error/recovery checks pass. Hosted delivery and signed-in operator acceptance are tracked in the release PR. See [production contract](ACRYLIC_PRODUCTION.md).

# 2026-10-26 — Finance Bills & Reminders

Backend ACTIVE and controlled full Admin bundle VERIFIED. Native private billing tables, service-only invoker RPCs and hourly Supabase Cron support supplier invoices, approved payables, partial/full settlement, bank-feed allocation, reversals, recurring commitments and amount-free operational checks. Existing Finance owner authentication and WhatsApp master/window/idempotency gates are retained. The requested monthly billing check is privately configured and the previous ChatGPT automation paused. Native rolled-back tests, actual-handler guards, builds, existing pickup regressions and desktop/mobile interactions pass. The owner has approved public-repository publication and production release; deployment verification is in progress in PR #137. Hosted signed-in operator acceptance and first scheduled provider delivery remain pending. See [billing contract](FINANCE_BILLS_AND_REMINDERS.md).

# 2026-10-25 — Roadmap AI Checker

Backend ACTIVE; controlled rendered desktop/mobile VERIFIED. Order migration `roadmap_ai_checker` adds owner-only review runs/append-only events and invoker lifecycle/latest-per-item RPCs. Start/checkpoint/end snapshots, exact-item history, interrupted handoff, conflict protection and priority/rank/work labels use the existing roadmap. Native rollback and actual authenticated owner/non-owner/anon tests, seven priority checks, full build and eleven rendered 1440×1000 / 390×844 interactions pass with no application errors. No retained QA rows and no added security advisor findings. The Browser plugin is unavailable; regular Playwright/Chromium validates the actual frontend with isolated transport fixtures. Hosted signed-in owner interactions remain pending. Initial nine priority reviews are explicitly source-only triage and do not advance feature progress/status. See [AI Checker rules and RPC](roadmap/AI_CHECKER_README.md).

# 2026-10-24 — Pickup kiosk landscape display

PRODUCTION frontend delivery; VERIFIED controlled responsive UI. The global `src/styles.css` rule that rendered a full-screen "Sila pusing telefon ke mode menegak" overlay for every landscape viewport at or below 600 CSS pixels has been removed. It incorrectly classified short/scaled desktop windows as phones. Existing kiosk URL, server capability checks, payment/handover logic and responsive layouts are retained; a new folder route is unnecessary. Full-app controlled Chromium reproduces the old failure at 1366×600; queue/customer/search, cash modal/cancel and unpaid handover guards pass at 1366×600, 1093×500, 1440×900, portrait 390×844 and landscape 844×390, with no application errors or horizontal overflow. Full build, Admin V2 source guard and all 28 pickup payment regressions pass. Only synthetic transport is used for these interaction checks; no production order/payment/handover/message is changed. Hosted PR #129 release `edcc3b3` passes Workers Builds and guard; Cloudflare version `46020e00-1f4f-4d4b-bea6-d6a2b7f7a673`. The served `/assets/main-DvVmBUYP.css` is byte-identical to the tested build (SHA-256 `63691fad496a57b934a5785b694d247d79fa6932f8b9b84ed1dbf1c9e2d162c6`), and cloud-browser 1363×936 queue/customer/back reads pass with no orientation overlay. Hosted browser logs retain a pre-existing multiple-GoTrueClient warning plus extension metadata errors. Smaller viewport interactions are controlled tests; standalone Chromium direct-hosted validation is blocked by its environment proxy certificate trust, and the physical staff laptop has not been exercised.

# 2026-10-24 — Pickup payment receipts

VERIFIED controlled sender; backend deployed. Order `whatsapp-send` v30 and `whatsapp-dispatch` v19 match the reviewed source with unchanged in-code authentication. Single and bulk cash/QRPay receipts read current fulfillment status, preserving collected precedence, mixed-bundle counts, per-receipt exclusions, idempotency and Inbox mirroring. The provider utility template `pickup_payment_received_ms` is APPROVED and cached. All 28 actual-handler regressions, read-only production order replay and local Deno type checks pass. A new production customer receipt has not been sent for verification; no payment/order mutation or customer test message was performed. See [contract/evidence](pickup-payment-receipts.md) and PR #128.

# 2026-10-23 — Standalone Task Workspace for trusted PC

Backend ACTIVE; actual standalone desktop/mobile no-login behavior VERIFIED with controlled transport. A revocable URL capability opens the existing full Task Workspace at `/task-workspace/`, without Admin session/sidebar. New scoped station v1 checks its private digest and dedicated active non-login device actor on every request. Existing Task Workspace v19 / ClickUp v4 remain JWT true. Exact original images, status/review/Complete/upload, work/brief and print paths are reused. No browser grant/RLS change; native audit/replay transaction rolls back with zero station QA events. Hosted evidence is recorded in the release PR. See [contract](TASK_WORKSPACE_STATION.md).

# 2026-10-23 — Task panel displayed original images

[VERIFIED controlled UI] Attachment tiles display original bytes and full natural dimensions, with CSS sizing only. The same loaded blob feeds copy, zoom and download; copy makes no new asset/API request. Native browser right-click targets the original image. Actual bundled desktop/mobile checks prove 1200×800 displayed/clipboard pixels, byte-identical source, zero thumbnail requests and all existing panel actions. Hosted release evidence is in the correction PR. See [contract](TASK_WORKSPACE_SIDE_PANEL.md#displayed-original-images--23-october-correction).

# 2026-10-23 — Task Workspace right side panel

Backend and frontend delivery PRODUCTION; actual bundled Admin V2 desktop/mobile/read-only behavior VERIFIED. PR #119 release `f31be77` passed Workers Builds and guard; Cloudflare version `5e52113a-d7b9-4431-bf8b-ae945f1ef0c4`. The public Task Workspace route serves the new `main-DcNf6QDu.js` / `admin-v2-route-XVOMPJCr.js` chain and reaches its login gate. Hosted signed-in interactions remain unexercised. The task list remains interactive beside a resizable panel with live status/Complete and Review customer, original attachment copy/download, direct ClickUp image POST and same-order AWB/reference printing. Service-only ledger migration `task_panel_review_actions` preserves cross-Inbox locks, RLS/invoker grants and unknown-safe receipts. Native rollback leaves zero QA receipts; advisors add no findings. The standalone AWB page/external automation is unchanged. See [contract and evidence](TASK_WORKSPACE_SIDE_PANEL.md).

# 2026-10-23 — Inbox design post and ClickUp status

Backend, hosted delivery and live operational outcome PRODUCTION; full Inbox desktop/mobile controlled behavior VERIFIED. Order and conversation sidebars offer exact task selection, native image paste/drop/upload, unchanged binary POST to ClickUp attachment + linked comment, live status/revision and verified source/cache sync. Image bytes never enter Supabase Storage/Postgres on this path. Active staff/linked canonical context, viewer denial, durable replay/unknown-safe receipts and explicit comment-only resume preserve ownership. Order migration `20261022192847`, Inbox gateway v1 and private Order bridge v4 are active. Native rollback, 27 gateway/provider flows, actual exact-task/status reads and one owner-sample API file/comment readback pass. Read-only live confirmation finds three succeeded PNG uploads with exactly one matching attachment/comment each, plus two printing status changes synchronized to source and Inbox cache. Hosted release evidence is recorded in the release PR; a fresh signed-in browser session was not exercised here. See [contract and operational evidence](INBOX_CLICKUP_DESIGN.md).

# 2026-10-23 — Inbox conversation lifecycle badge

Backend PRODUCTION; actual full Inbox desktop/mobile controlled behavior VERIFIED. One header badge combines scoped prospect/draft/order/source-task/fulfillment facts, including Printing and Task Siap before shipping, mixed task progress and expandable history. Staff can select/reset only prospect stages; real work and current session boundaries take precedence. Inbox invoker/RLS migrations `20261022175236` / `20261022180228`, JWT gateway v5 and private read-only Order bridge v2 preserve canonical ownership/auth. Seventy-nine policy/gateway checks, native authenticated rollback, actual draft/task/canonical-ID bridge reads, unchanged advisors, 182 existing checks, full build/typecheck and desktop/mobile white/black interactions pass. Hosted delivery evidence is recorded in the lifecycle release PR; real hosted staff actions remain unexercised. See [contract](INBOX_CONVERSATION_LIFECYCLE.md).

# 2026-10-22 — Inbox deadline focus

Backend PRODUCTION; full Inbox desktop/mobile controlled deadline focus VERIFIED. Order sidebar and Active Orders default to Segera + Belum Design: overdue, today and tomorrow in Malaysia. Canonical Shopee ship-by / Decocake date-needed badges explain each row; future preorders, missing dates and all dates remain selectable. One read-time policy drives server filtering/counts/pages and global-search fallback; visible tabs refresh every minute/on return. Inbox invoker migration `20261022053220` preserves old clients, RLS and anonymous denial. Native rollback, authenticated actual reads, 59-row live deadline parity, 80 new checks, full build/typecheck and rendered desktop/mobile interactions including automatic day rollover pass. No canonical/task/bridge changes or retained QA rows. Hosted delivery evidence is recorded in the deadline-focus release PR; real hosted staff actions remain unexercised. See [contract](INBOX_ACTIVE_ORDERS.md#deadline-focus).

# 2026-10-22 — Inbox ClickUp design focus

Backend PRODUCTION; full Inbox desktop/mobile controlled design focus VERIFIED. Order sidebar and Active Orders default to Belum Design. Exact linked task stages from the existing ai_order_work_source project into both source-channel caches; any unfinished design component keeps a mixed order visible. Printing/packing/complete, waiting-review and unknown stages are separate, with explicit review edit returning to design. Task-only marketplace/status/review/remap/delete events now enqueue existing durable sync. Worker v7 / marketplace v13 preserve prior auth. Main migration `20261022050036`, Inbox invoker RPC overload `20261022050040`, native rollback, 44 policy checks, full build/typecheck, exact live source/cache stages and rendered desktop/mobile category/channel/search/paging/refresh/stale-request interactions pass. Hosted delivery evidence is recorded in the design-focus release PR; real hosted staff actions remain unexercised. See [contract](INBOX_ACTIVE_ORDERS.md#clickup-design-focus).

# 2026-10-22 — Inbox product category filter

Backend PRODUCTION; full rendered Inbox desktop/mobile controlled category behavior VERIFIED. Order sidebar and Active Orders share Edible Image, Cake Topper, Acrylic, Wafer and Artpaper Gold selection. Server membership/counts apply before paging and combine with existing channel/status/query; mixed orders match each material once. Explicit saved product types win over broad listing text; the global search detail fallback uses the same rules. Inbox migration `20261022040439` adds invoker helpers and a category-aware overload while retaining the old RPC signature. Native 351-row rollback, category checks, full build/typecheck and desktop/mobile interactions pass without page errors or unexpected mutations. Hosted delivery evidence is recorded in the category-filter release PR; real hosted staff actions remain unexercised. See [contract and evidence](INBOX_ACTIVE_ORDERS.md#product-category-filter).

# 2026-10-22 — Inbox active order source

Backend/hosted delivery PRODUCTION; full Inbox desktop/mobile controlled behavior VERIFIED. Canonical positive To Ship eligibility, current unfinished ClickUp task aggregation including cash counter, task-only durable sync, source observation clocks, current MYT priority and authenticated invoker server counts/pages replace stale active flags and the 300-record cap. Both project migrations are version `20261021221354`. Live canonical/cache order sets match exactly and correction jobs completed. Full build/typecheck, 40 policy checks, 351-row rollback and desktop/mobile filter/search/history interactions pass. PR #110 / `11a2d176`, Cloudflare `1cdb4566` and production guard pass; the hosted entry and JavaScript text fingerprint match the tested build, and staff login renders without application errors. Real hosted staff actions remain unexercised. See [contract and evidence](INBOX_ACTIVE_ORDERS.md).

# 2026-10-21 — AI Dashboard task designer workspace

PRODUCTION backend/hosted delivery; controlled full Admin App desktop/mobile VERIFIED. Two product/priority filter rows, task/set list, scoped Shopee/WhatsApp original chat, specs/wording/SKU/assets and paste/private draft/output flow pass. New Order `task-clickup` v1 uses owner-configured private API access, actual provider status options, optimistic status/readback and durable duplicate/unknown-safe attachment/comment receipts. Live migration guards/RLS/rollback pass with no retained QA rows; The owner configured the internal ClickUp token on 23 October; actual API sample creation/file/comment readbacks pass. Authenticated hosted Admin provider actions remain unexercised. PR #108 / 09c918f and Cloudflare d95a32ee pass builds/guards. The hosted route delivers all new desk controls and byte-identical tested CSS, and Secure Admin Login renders. Signed-in hosted staff actions remain unexercised. See [AI Dashboard contract/evidence](AI_ACTION_DASHBOARD.md).

# 2026-10-21 — Task design desk

Backend/hosted delivery PRODUCTION; controlled full Admin App desktop/mobile VERIFIED. PR #106 / b77aa19, Cloudflare beffb403 and guards succeeded; hosted task JS matches tested code after chunk-hash normalization, CSS is byte-identical and the exact route renders Secure Admin Login. Real staff hosted actions remain unexercised. Task detail brings exact SKU/specs, copyable wording, selected/customer/product images and original scoped Shopee/WhatsApp messages together. On-demand bounded WhatsApp cache recovery, authenticated original download/PNG clipboard, paste/upload and explicit native final/QC handoff pass. 57 live-source detail replays and one actual queued-original recovery/download pass with no customer sends or canonical mutations. Order task-workspace v18; Inbox task-brief-media v4 / wasapflow-media v9 retain auth. ClickUp result sync and Marul account mapping are not connected. See [design desk contract/evidence](TASK_DESIGN_DESK.md).

# 2026-10-20 — Inbox product search keyboard focus

Hosted delivery PRODUCTION / controlled desktop/mobile behavior VERIFIED. PR #105 / 545b3bfc, Workers Builds 366b5b9c and guards passed; hosted Inbox JS/CSS are byte-identical to the tested build and the staff login gate renders. Reproduced the owner report (`f` in search, `rozen` in composer). Global composer focus now ignores unrelated DOM updates and respects other editors/modals. Twelve real keyboard/focus checks pass with zero sends/page errors; typecheck, full build and actual full-App desktop/mobile typing pass, including the hosted runtime with an isolated synthetic session/backend fixtures. No real staff session or customer send was required. This replaces the previous incomplete product-search interaction proof. See [regression evidence](INBOX_SHOPEE_CARDS.md#product-search-focus-regression-20-october-2026).

# 2026-10-20 — Unified Inbox Shopee cards

Backend/hosted delivery PRODUCTION / controlled desktop/mobile UI VERIFIED. PR #104 / 9025d443, Cloudflare aa3db808 and production guard passed; actual hosted Inbox JS/CSS are byte-identical to the tested build. Signed-in hosted staff actions remain unexercised. Inbox sender v17 and private bridge v15 preserve JWT/member and custom bridge authentication. Existing iCetak product cache powers bounded shop-derived search. Native order-owner and active-product verification, atomic card snapshots/outbox, actual sent+audit+activity and duplicate non-resend are proven. Shopee product wire type is item; application product selection remains product. No canonical order/product/payment mutation. See [feature and verification](INBOX_SHOPEE_CARDS.md).

# 2026-10-20 — Background order-detail automation

Backend PRODUCTION; controlled Admin V2 desktop/mobile VERIFIED. Every-minute leased worker and initial order/task triggers persist readiness, remarks and change audit without opening the dashboard. Initial per-item order observations are recorded before ClickUp tasks exist and hand off by exact SKU. Missing detail has a 30-minute reread; later questions and design changes require separate admin attention. Exact per-item notes and phone-bound WhatsApp fallback retain session boundaries. Live 72-task runs, correct Cat/Messi note extraction and unchanged-run idempotency verified. The existing hosted component contract displays backend remarks/attention, without a frontend release. Source publication is owner-authorized. See [automation contract](ORDER_DETAIL_AUTOMATION.md).

# 2026-10-20 — Simple customer-detail readiness

PRODUCTION backend/hosted delivery; VERIFIED controlled Admin V2 desktop/mobile. PR #102 / fe2f500 and Cloudflare af1aa5eb pass builds/guards; the exact route loads the new entry and secure login, with current brief labels and exact tested CSS. task-workspace v9 / task-brief-media v2 have exact source/auth readback. Signed-in hosted staff actions remain unexercised. Clear topper name OR age OR wording and edible/wafer/acrylic wording OR image OR both are sufficient for automatic high-confidence designer readiness. Caption-free images and bounded pre-order context are supported. Old Confirmed/paired-age/spec/same-design gates removed; actual uncertainty/conflicts remain review and final file/QC remain separate. Private context invoker preserves previous-order cutoffs across channels; no CRM/draft context change. Product matrix, real scoped reads/boundaries/closed denial, gateway permissions and actual UI passed. See [Task Workspace](TASK_WORKSPACE.md).

# 2026-10-20 — Task readiness briefs

Backend and hosted readiness delivery PRODUCTION / controlled Admin V2 VERIFIED. PR #101 / 90e0208 and Cloudflare 957adbae pass builds and guards; hosted brief labels and exact CSS match the tested UI, and the exact route reaches secure login. task-workspace v4 and read-only Inbox task-brief-media v1 have exact source/auth readback. Per-task product requirements, labelled/scoped chat evidence, confidence/completeness, native confirmation, stale-source reopening and explicit final/QC print readiness are active. Live rollback leaves no QA brief/audit rows. Signed-in hosted staff changes and positive cached-media downloads remain unexercised. See [Task Workspace](TASK_WORKSPACE.md).

# 2026-10-20 — Task Workspace

Backend and hosted delivery PRODUCTION / controlled Admin V2 VERIFIED. PR #100 f9bc1af / Cloudflare build e2088eb1 succeeded; exact Task Workspace route reaches secure Admin Login and hosted task CSS matches the tested build. Native PIC, notes, stage and private design uploads sit beside existing ClickUp/iCetak/Shopee task facts, with version/source checks and audit. Live 57-task read, rolled-back mutation guards, actual-gateway auth/upload tests and controlled desktop/mobile work interactions pass. Signed-in hosted staff and real Storage upload/download remain unexercised; GitHub Actions were queued (equivalent local checks passed). See [Task Workspace](TASK_WORKSPACE.md).

# 2026-10-19 — Unified Inbox search

Backend and hosted delivery PRODUCTION / controlled frontend VERIFIED: PR #99 `5ba24cf`, Worker `e74dbe42` passes Workers Builds/guards; actual Inbox JS is byte-identical to the tested build and hosted login renders without page errors. Candidate-first RPC, exact-order indexes and authenticated invoker execution are live in Inbox only. Screenshot order returns paid READY_TO_SHIP in 35 ms versus 969 ms before (database only); exact ID message-only chats, phone normalization, historical messages, empty queries and limits pass. Desktop/mobile controlled interactions prove remote chat/order visibility/opening beyond initial limits, loading/error/retry, channel filtering and cancelled stale requests. Signed-in hosted staff interaction remains unexercised. See [search evidence](INBOX_SEARCH.md).

# 2026-10-17 — Full storefront catalogue

PRODUCTION storefront/backend/data; controlled ERP owner UI VERIFIED. PR #98 `0c87db99981967baf069913a1e6ac1b6427ba7f6` / Worker `70652bce-1f42-4a55-b470-c2da6a3d709b` passed Workers Builds, guard and deploy. Public shop has 1,738 searchable/buyable designs and six basic services; 266 source products remain for readiness review. Exact models/wording/custom size and private originals reach authoritative checkout/production; preview/configure/publish/restore is audited and bounded. Actual public mobile/desktop home/browse/search/sort/page, five categories, upload/cart/Edit passed without page errors or real orders. Hosted catalogue/configurator/dashboard/Products JS matches tested code after import-filename normalization; Products CSS is exact. Seven migrations and product-admin v4, upload/file v1 and outbox v43 verified. Private QA originals cleaned; no QA order/payment/provider job. Signed-in owner browser and changed-value Shopee writes remain unexercised. See [rollout evidence and review counts](catalog/STOREFRONT_ROLLOUT.md).

# 2026-10-16 — Glossy product storefront

Follow-up PRODUCTION: PR #97 `cbed08b`, Worker `a7222f2e-a272-4e5e-bce2-1ed50926e8ed` clears required-wording feedback immediately on valid input. Actual public-domain mobile/desktop product, gallery, clipboard, options, cart and Edit repeated successfully at 13:50 UTC; served configurator matches tested build. No order/payment submitted.

PRODUCTION: PR #96 `e9a86de`, tested tree `e503ee1`, Worker `0a1a3918-8f00-488e-a764-1eae415bee09` passed hosting/guard. Printed catalogue product pages have compact upper-corner seller/Shopee/share controls and fixed bottom actions opening the existing selection sheet. Happy Birthday hides its field; Custom Words is required and starts blank; cart wording displays once. Pending product navigation is preserved. Actual public CN0790 product, real cover, clipboard, options, cart and Edit passed mobile/desktop without page errors; hosted configurator matches tested code. Basic services retained; no catalogue publication, price/provider changes or actual order/payment submission. See [catalogue evidence](catalog/IMPLEMENTATION.md).

# 2026-10-16 — Products ERP list

Hosted delivery PRODUCTION / controlled UI VERIFIED: PR #95 `b6478e4`, Worker `f3d1c904-0ffd-4561-9598-7dc17fac290e` passed hosting and guard. Products now has compact Shopee-style rows, source price range/stock, separate website price/status, count tabs, inline variations and selected status reads. Live list-contract checks plus rendered ERP desktop/mobile filter/search/expand/Edit/paging/error states pass. Hosted JS matches tested code after normalizing imported filenames; CSS is byte-identical. Exact route reaches Admin Login without app errors; signed-in hosted session is not exercised. No product/provider values were changed. See [catalogue verification](catalog/IMPLEMENTATION.md).

# 2026-10-16 — Shared product catalogue

Hosted delivery and backend/data PRODUCTION; controlled UI VERIFIED. PR #94 `370c2d3` / Worker `a69a5033-5389-46b2-9bb2-fd033f24dbbb` passed builds/guard; actual served Products/configurator code matched the tested build after normalizing imported hash filenames, and Inbox was byte-identical. Exact Products URL renders secure Admin Login without app errors. Authenticated hosted owner actions and changed-value provider writes remain unexercised. Order has 2,004 MY listings / 6,488 models; Inbox cache mirrors all with cover images. Live provider reads: 1,967 NORMAL, 37 UNLIST. Canonical products 2,011 because one legacy product linked; original eight published products preserved, new products start as website drafts. Product admin v3, provider bridge v3 and guarded ClickUp catalogue sync v10 deployed. Catalogue checkout validates price/model/stock before payment reservation. No changed-value provider write performed. See [implementation and verification](catalog/IMPLEMENTATION.md).

# 2026-10-16 — Standalone acrylic office display

PRODUCTION: owner-requested `https://shop.decocake.my/acrylic-production/` renders the shared cutting UI without login/admin shell. PR #93 `ee3dc16ea6363431c8123613d092e755e9f6836e` / Worker `a3d8141c-b35b-4baa-b27d-6499531284ab`; Workers Builds and backend deploy passed. Main-domain no-login stage/Gold/exact-order-search smoke read 14 design tasks with correct A6/2 pcs/set2 evidence. Public GET-only `acrylic-production-display` v1 has exact source/auth readback and a narrow field allowlist; original JWT admin gateway is unchanged and rejects anonymous access. Public possession of the URL permits read access; it is not restricted to office PC/IP. No source/task/stock/customer writes were introduced. See ACRYLIC_PRODUCTION.md.

# 2026-10-16 — Acrylic & Artpaper production queue

Hosted delivery PRODUCTION / controlled Admin V2 VERIFIED: PR #92 release `fea396a4f53e6cc1d53caf8db826965d817444e4` / Cloudflare Worker `80867d5e-1742-4945-bf0d-cd9a685158c6` passed Workers Builds, guard and deploy. Release tree exactly matches the tested source. The hosted root serves the new `main-CsEGlHPM.js` entry and the exact production URL reaches secure Admin Login. JWT acrylic-production v2 and a service-only invoker read expose CF Job Acrylic cake topper / Artpaper only, material/colour/stage filters, design zoom, size/quantity and separate Task IDs. Real 13-task read, model/auth checks and bundled desktop/mobile interactions passed. Live examples have no captured artwork URL; authenticated hosted owner interaction remains unexercised. Existing ClickUp ingestion, source records, stock and notification lifecycles remain. See docs/ACRYLIC_PRODUCTION.md.

# 2026-10-16 — ClickUp job CF in queue

Backend PRODUCTION: outbox v41 adds typed job labels/option IDs by explicit component identity and appends the real ClickUp job CF to component custom_fields. Existing TM adapter forwards it without new inputs; stale cached samples need refreshing. Eleven tests, exact source/auth readback and a real Edible Image production preview pass while price/set remain intact. Earlier owner test now has 3/3 tasks linked and queue processed. Downstream job write awaits a fresh TM run; no historical task update or customer send. See docs/taskmagic-production-price-set.md.

# 2026-10-16 — ClickUp task price and conditional set payload

Backend PRODUCTION / TaskMagic mapping pending owner: Order `clickup-production-outbox` v40 adds saved item unit price × quantity and typed RM/set custom fields, with no set for a single commercial item. Persisted component indices remain stable across one-per-claim retries and split-item amounts are recorded once. Existing shared-secret auth, cached identity, claim and webhook linking contracts remain. Exact two-file bundle/auth readback and eight controlled tests pass; authenticated read-only production previews prove single RM6/no-set and multi RM12/set1 with unchanged queue/task linkage; missing secret is 401. No ClickUp task or customer send was created for QA. Owner must install the prepared Map ClickUp Task V2 adapter and map the active Create Task custom_fields before new tasks receive these values. See docs/taskmagic-production-price-set.md.

# 2026-10-16 — Shopee read warning delivery confirmed

Production 038d219 passed Cloudflare build/guard. Actual hosted Inbox serves the exact tested read-warning asset; login browser smoke passes. The earlier frontend delivery block is resolved. Backend sender v14 / bridge v12 and controlled desktop/mobile verification remain as recorded; authenticated next-reply receipt is still unexercised. See docs/SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-15 — Shopee read receipt verification

Inbox sender v14 and AI bridge v12 deployed with exact source/auth readback; corrected audit fields, post-read provider verification and non-resend warnings. Controlled sender and actual desktop/mobile composer verified; live provider GET reports unread=0 for the latest replied chat and service-role rollback audit passes. Hosted authenticated next-send receipt remains unexercised. See docs/SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-15 — Chat reply state survives fulfillment

- [PRODUCTION backend] Shopee needs_reply/unread are independent of shipped, completed and cancelled order sessions. Sessions still close at fulfillment; successful-send proof, concurrent-inbound protection, manual reply and history guards remain. The latest matched order removes Urgent priority/tag on fulfillment/cancellation and blocks later AI/manual re-addition; a newer active order remains eligible. Service-role native rollback tests cover shipped/cancelled reply retention, closed sessions, urgent removal/re-addition, newer-order protection and successful/failed/concurrent sends; 40 sender and 59 operations checks pass. Provider GET evidence restored three still-unanswered chats without sending or marking provider chats read; newer provider replies/manual completion were preserved. Terminal urgent remaining: zero. Frontend source is unchanged; hosted staff rendering has not been exercised. See docs/SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-14 — Stock management

Backend and hosted delivery PRODUCTION / controlled Admin V2 VERIFIED: PR #89 e72a1cb / Worker 122bdd22 passed Workers Builds/guard/deploy. Exact stock URL renders the secure Admin Login gate; hosted Stock JS/component and CSS match the tested behavior/styles. Private Order stock ledger, 71 materials and owner/manual count/purchase workflow; canonical To Ship reserve, Shipped consumption, pickup consumption only after a current successful ready notification. Bounded every-minute worker is active; actual 45-order reserves match allocations, no failed work or physical deduction with all openings unknown. JWT stock-admin v2 exact source/auth and native rollback/service-role tests pass. Desktop/mobile real App forms and retry behavior, rates, ledger and builds pass. Opening counts, primary wafer and unconfirmed inch/1pc rates await owner input; hosted authenticated owner interaction remains unexercised. See STOCK_MANAGEMENT.md.

# 2026-10-13 — Verified SG token push and release polling

Backend PRODUCTION: the owner generated SG's dedicated rotation key and its actual HTTP push persisted credential version 2 at 10:59:25 MYT, followed by CHAT_READ_VERIFIED / READY. MY independently rotated to version 20 at 10:53 MYT; private boolean checks prove different tokens/key hashes. The external scenario's enabled schedule and next scheduled token refresh remain unobserved.

Order shopee-financial-enrich v10 fixes a moving release-history boundary: extend a short first-page tail before querying, keep subsequent-page ranges fixed and compare completion against that same request snapshot. Seven-day bounds, read-only provider paths, service/JWT auth, ingest/wallet idempotency and existing enrichment limits remain. A mistaken one-time SG next_at of June 2027 was corrected through the existing cursor RPC without changing the date range. The actual 11:14 MYT cron read both shops successfully, persisted six-hour next_at values for 17:14 MYT and finished without error. Exact deployed bundle/auth matches, time/pagination/handler regressions and 31 direct / 59 operations checks pass. At that snapshot: zero failed raw events/finance jobs, 167 completed recoveries, all 42 refunds detailed and 2,293 historical detail jobs still pending. See SHOPEE_SG_TOKEN_PUSH.md and SHOPEE_WEBHOOK_OPERATIONS.md.

# 2026-10-13 — SG connection and provider-proven recovery

Backend PRODUCTION: owner-authorized SG credential import is stored in its isolated Inbox slot; signed escrow/refund reads and CHAT_READ_VERIFIED / READY pass, with unchanged primary MY credential version and token timestamp. Shared provider read checks now scope the shop before limiting conversations, so older SG conversations are found. Five active Edge dependency bundles match source and retain their auth modes. All 42 returns have refund detail; SG release catch-up received 95 rows across 12 API windows, matched 22 canonical releases and retained 73 pending_order rows without creating orders/ledger entries; failed credential jobs were explicitly requeued with prior attempt/error metadata preserved. Order 250707GSUE6A2Y was verified through the signed MY escrow endpoint and its missing Shop ID repaired with evidence. Missing placed_at uses first-recorded created_at for a bounded 90-day release cursor; real rollback cases pass and SG history replay starts 18 July. 31 sender checks, 59 operations checks and session regressions pass. Automatic future SG token push remains pending the actual Activepieces refresh flow URL; no such flow is available in the connected v2taskmagic team. Prepared contract: SHOPEE_SG_TOKEN_PUSH.md. No customer send or refund approval.

# 2026-10-12 — Shopee webhook operations

Backend and hosted delivery PRODUCTION / controlled frontend VERIFIED: durable recovery completed 79 events with zero raw failures; auxiliary notifications/listing/price/promotion/penalty now become audited alerts. Provider-time ship-by updates, return solutions/detail, video URLs and historical/terminal reply/session guards are applied. Direct read-only Shopee finance replaces the old AP dispatch, preserves unknowns, separates MYR/SGD and processes history with bounded cursors/retries. Real rollback tests, 59 operations checks, 30 sender checks, exact 11-function bundle readback and desktop/mobile interactions pass. Admin V2 adds Shopee Monitor and per-shop Settings; hosted signed-in owner interaction remains unexercised. PR #86 release 572b65f / Worker 67c9a35a-aad6-4543-8f4c-f81f80f2dc40 passed Workers Builds and domain guard; the exact hosted Monitor URL reaches secure Admin Login with no application errors. SG import was blocked on 12 October and authorized/verified on 13 October; see the newer entry. See [SHOPEE_WEBHOOK_OPERATIONS.md](SHOPEE_WEBHOOK_OPERATIONS.md).

# 2026-10-11 — Marketplace cancelled status in Unified Inbox

Backend PRODUCTION / controlled card rendering VERIFIED: Order migration 20261010155245 makes CANCELLED win same-provider-time ties and serializes canonical reconciliation. Eight service_role rollback cases and live source/grant checks pass. Only 2610109KDDK929 reconciled; existing worker syncs Inbox CANCELLED / active_order=false, preserving history/payment and the active READY_TO_SHIP control. Actual OrderWorkspaceTab desktop/mobile light/dark rendering removes Aktif for the cancelled card. Hosted signed-in staff interaction remains unexercised. See MARKETPLACE_STATUS_RECONCILIATION.md.

# 2026-10-10 — Draft WhatsApp phone shortcuts

Hosted delivery PRODUCTION / controlled rendered behavior VERIFIED: Draft list/card/details numbers use whatsapp://send?phone=<digits>, with a separate full wa.me URL. PR #84 e071d40 / Worker 59fd3959-1b28-4d16-833a-2504a328e84d passed Workers Builds/guard; hosted App-XRuSgwkf.js and App-CHUY3otE.css contain the shared links/styles. Desktop/mobile click/keyboard, fallback, overflow and builds pass. Native Windows app launch and authenticated hosted owner interaction remain unexercised; no message/data mutation. See DRAFT_LIST_ANALYTICS.md.

# 2026-10-10 — Shopee replies resolve Perlu Balas

Backend PRODUCTION: Inbox complete_shopee_reply validates sent message/audit proof, atomically clears needs_reply/unread for pre-send inbound and preserves customer messages arriving during the provider wait. Shared sender covers Inbox v8 and AI Dashboard bridge v9; auth unchanged and exact bundle readback verified. Thirty sender integration checks and actual SQL rollback cases pass. Screenshot conversation reconciled to false/0 without new messages or provider sends. Inbox existing post-send reload consumes the persisted state; authenticated hosted rendering not exercised because staff session is absent. See SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-10 — WhatsApp API sends in Unified Inbox

Backend PRODUCTION: Order whatsapp-send v29 durably audits successful API sends and mirrors them through the private Inbox order-whatsapp-outbound v1. Dispatch v18 retries logs only, never delivery. Full idempotency conflict index and service-only Inbox RPC applied; exact bundled source/auth readback, real rollback tests, sender retry/audit-failure fixtures and opt-out checks pass. Three proven sent notifications for IC261010-1391 recovered with original text/time/provider IDs, each once; live log API and existing cron mark all synced while preserving the later customer reply/unread state. No recovery provider sends or broad historical backfill. External AP/Make direct sends need their own callback/routing. See WHATSAPP_API_INBOX_SYNC.md.

# 2026-10-10 — Shopee token push without dates

Backend PRODUCTION: minimal App ID / Shop ID / Access Token and blank dates accepted, server receipt time recorded and expiry stays unknown. Same-token retries preserve state; unknown-expiry sends require provider read before claim. Inbox optional-times migration, rotation/config v2, sender v7 and AI bridge v8 have exact source/auth readback. Twenty-eight integration checks, six provider checks and both service-role live rollback suites pass; configured shop/key remain unchanged. Root build passes. Settings sample updated; rendered owner and real automation retry pending. See SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-10 — Shopee direct settings and token rotation

Backend PRODUCTION: Inbox private icetak_shopee_chat_config invoker RPC, shopee-chat-config v1, shopee-token-rotate v1, shopee-chat-send v6 and ai-dashboard-bridge v7; Order shopee-chat-settings v1 validates active owner. Existing ClickUp/AP flow remains the only refresh producer, pushing timestamped scoped updates. SQL rollback/idempotency/privacy tests, 20 integration and six provider checks, exact source/auth readback and real sanitized Order→Inbox config read pass. Empty configuration and anonymous rejections verified; no customer send or ClickUp write. Admin V2 Settings frontend is implemented; owner rendered/provider validation pending login and credential entry. See SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-09 — Draft cancellation audit review

Backend and hosted frontend delivery PRODUCTION / controlled UI VERIFIED: migration 20261009100538 and finance-admin v35 (JWT retained, exact source readback) expose sanitized source/actor/reason/time cancellation/Reopen history without changing mutation contracts. Admin V2 adds source filtering, current cancellation attribution and history on all drafts including reopened ones. Production rollback lifecycle/privacy/pagination/filter tests, 26 report regressions and controlled desktop/mobile UI/Edge authorization checks pass. PR #82 release 9e55979 / Worker 0565d39f-e6b7-46e6-bf23-94543fa4ff5d passed Workers Builds/guard; hosted App-CIyhdYdS.js and App-Bd1cH7jW.css serve the new history/source controls. No historical writes or sends; authenticated hosted owner interaction remains unexercised. See docs/DRAFT_LIST_ANALYTICS.md.

# 2026-10-09 — Draft list and conversion graphs

Backend and frontend delivery PRODUCTION / rendered workflows controlled VERIFIED: migration 20261009080630, service-only invoker finance_admin_draft_report and finance-admin v34 (JWT retained) provide complete filtered cohort totals before pagination. Admin V2 adds default list, cards and graphs, MYT Day/Week/Month, created/sent date basis, source/status/flow/delivery/reason filters and paid canonical conversion. 26 read-only production cohort/pagination tests, Edge auth/filter replay, desktop/mobile App/component interactions and full builds pass. PR #81 release `861f222` / Worker `4a1c2589-41b6-40f7-a9e5-2d55e899592d` passed Workers Builds/guard; hosted admin chain serves `App-CO3ojcGF.js` and new controls/CSS. Authenticated hosted owner interaction remains unexercised. No reporting writes/backfill or customer sends. See docs/DRAFT_LIST_ANALYTICS.md.

# 2026-10-09 — Shopee quotation auto-cancellation

Backend PRODUCTION: migration 20261009051918 and order-draft-customer v13 cancel one recent customer-linked unpaid prepaid quotation on a paid Shopee exact-phone match; delayed CRM mapping is supported. Multi-draft/identity conflicts pause follow-up for admin review, payment/receipt-linked drafts remain protected and stale checkout is blocked. Sixteen real-trigger service_role production rollback cases pass, no QA records remain, Edge source/auth readback matches and security advisor counts are unchanged. PR #80 release `a7fe77c` / Worker `4e47ed25-f864-46fc-b71e-f8e37e9772bd` passed Workers Builds/guard. Exact hosted review/payment HTML renders the cancelled notice without checkout/QR or mutation POST in controlled desktop/mobile Chromium tests. Admin V2 controlled interactions pass; authenticated hosted owner interaction remains unexercised. See docs/SHOPEE_DRAFT_AUTOCANCEL.md.

# iCetak Production State

## 2026-10-08 — AWB preview SKU copy

PRODUCTION: PR #79 release `818130dfbef0074d6db76a5b23505e8f5546abf7` / Worker `642b7957-460b-4b0e-806a-d6c8d1bf6d6f` passed Workers Builds/guard. Each task's ClickUp SKU appears below Finished with a copy icon; empty SKU is omitted and controls stay out of print/PDF. `awb-preview` v6 has exact five-file source readback, unchanged public JWT mode/signed POST boundary and safe live preview/PDF smoke. New service-role-only bounded print-fields RPC reads the latest stored snapshot and preserves the old AWB RPC. Local exact clipboard/Refresh/keyboard/error/mobile/print checks pass; hosted production displays melody cupcake and reports SKU disalin ✓. Copy sends no action POST. The owner-configured webhook is now enabled; no real task action was sent during this SKU QA. See `AWB_PREVIEW.md` for evidence and ingestion timing.

## 2026-10-07 — AWB preview task actions (unconfigured)

PRODUCTION: PR #78 release `efa3db327f32ac08ef87cb3fbf880c31e5c15d5d` / Worker `7ace457e-084e-4f65-a160-adce5a14ff62`. Header Address/Complete actions cover all current preview tasks; Finished below each task covers only that task. Admin V2 Settings owns the private AWB Preview Action Webhook URL through `webhook-forward-settings` v3 (JWT true). `awb-preview` v5 retains public exact-order reads and implements signed, task-scoped POST dispatch with private receipt RPCs. URL remains blank, visible action buttons inactive, no live destination POST sent. Hosted public preview, deployed source readback, unsigned/auth rejection and private DB state smoke checks pass; configured action/Settings behavior verified in controlled tests. See `AWB_PREVIEW.md` for payload, retry limits and unexercised real destination/authenticated hosted Settings flow.

## 2026-10-07 — Direct checkout WhatsApp consent

Backend queue generation PRODUCTION: migration `20261007052454_direct_checkout_whatsapp_consent` persists checkout consent during the initial order INSERT for customer/customer_portal sources. Live RPC/trigger rollback tests confirm one order-created and one payment-received queue entry, opt-out and retry behavior, correct recipient and unchanged non-customer flow. No historical replay or provider send; authenticated browser checkout/provider delivery remain unexercised. See [DIRECT_CHECKOUT_WHATSAPP.md](DIRECT_CHECKOUT_WHATSAPP.md).

Snapshot date: 2026-08-29 MYT.

This is a living production snapshot, not a substitute for checking live services before risky changes.

## GitHub

- Repository: `wings105/icetak-order-app-bolt`
- Production branch: `production`
- Production head observed during this review: `8b38b5a94d892096f3ecd10910bad4a6e1fdfae7`
- `main` and `production` are diverged. Agents must not assume `main` is equivalent to production.

Recent production work includes courier display improvements, QRPay fail-closed reconciliation and per-order WhatsApp auto-send opt-out hardening.

## Supabase: Order System

- Name: `icetak-order-system`
- Project ref: `buivecgahhmrhlmfujgt`
- Status observed: active/healthy

Major live domains observed:

- canonical customers/orders/order_items
- payment sessions/transactions/unmatched transactions/voids
- production components and ClickUp sync/log/outbox data
- shipments/tracking/events/POD and attention alerts
- WhatsApp settings/templates/rules/outbox/notification queues
- marketplace webhook ledger and normalized Shopee/marketplace entities
- customer master/identifiers/source records
- product catalog foundation
- QRPay AI jobs, drafts, corrections and learning rules
- order sessions and fulfillment groups
- CRM profile/notes/tasks/tags
- pickup checkouts, bundle orders, access tokens, handovers and voids
- admin users/permissions/audit and operational runtime settings

Notable active Edge Function families observed:

- core/customer/admin API helpers
- payment sessions and payment matching
- WhatsApp send/dispatch/webhook/proxy/admin/login
- shipping-agent/shipping-api/AWB/POD/tracking
- ClickUp ingest/outbox/callback
- product catalog sync/pull
- QRPay AI worker/bridge/draft review/data/publisher
- order draft customer/trigger/manual paid
- admin order control/review/draft control
- finance webhook/admin/daily QRPay summary
- address import/fetch
- admin WhatsApp window monitor/bridge
- AI learning admin endpoint
- GPT order actions
- pickup receipt

## Supabase: Unified Inbox

- Name: `icetak-unified-inbox`
- Project ref: `uujcqcsfghqkukaydruc`
- Status observed: active/healthy

Major live domains observed:

- customers and channel identities
- conversations and messages
- WasapFlow webhook event ledger
- message media/cache jobs/references
- tags and quick snippets
- Google contacts cache
- external order summaries from Order System
- conversation AI jobs/analyses/semantic prototypes
- conversation activity and order links
- Shopee chat ingest receipts/events/send attempts
- external WhatsApp request audit

Notable active Edge Function families observed:

- WasapFlow webhook/send/template/media/raw/interactive helpers
- 24h window checks
- external WhatsApp send/outbound logging
- Google Contacts bridge
- active order summary sync/health
- conversation AI/semantic triage workers
- Shopee chat ingest/send
- QRPay AI order worker
- pickup AI order trigger
- order draft trigger/from-chat
- draft payment QR endpoints
- admin window bridge
- order session status

## Core production behavior

### Admin
Admin V2 is the supported admin implementation. See `docs/ADMIN_V2_SOURCE_OF_TRUTH.md`.

### Draft engine
Unified draft/order-session behavior is live and is the intended path for QRPay/chat/pickup-assisted order creation. See `docs/UNIFIED_ORDER_DRAFT_ENGINE_V1.md`.

### Payment matching
Production has explicit hardening for unmatched/ambiguous QRPay reconciliation. New matching logic should preserve fail-closed behavior.

### WhatsApp
Production has global safety controls plus per-order opt-out behavior for automatic sends. Any new automatic send path must integrate with these guards.

### Pickup counter
Pickup bundle checkout, notifications, void/review state and QRPay linkage exist in the backend and Admin V2 surfaces.

### AI learning
Draft correction/learning infrastructure and weekly control settings exist. Do not create a second independent learning store without architectural review.

## Known documentation caveats

Some subsystem docs contain point-in-time verification dates or old deployment URLs. Treat them as detailed historical contracts, then verify current production before acting.

`icetak-admin/README.md` is still the generic React/Vite template README and should not be treated as iCetak architecture documentation.

## How to refresh this document

When a meaningful production architecture change ships:

1. Verify the current `production` head.
2. Check affected live Supabase tables/migrations/functions.
3. Update only the sections impacted by the change.
4. Add the production-facing change to `CHANGELOG.md`.
5. If the system boundary/decision changed, update `docs/ARCHITECTURE.md` and `docs/DECISIONS.md` too.

## 2026-10-02 — Unified Inbox hosting

- [PRODUCTION] `https://shop.decocake.my/inbox/` serves the staff Inbox login; `/inbox` redirects to the trailing-slash entry. Frontend source: `apps/inbox/` on `production`, imported from Inbox repository main `fdbcaa291e51fc69634287b9acd4a0a2d95b7f7f`.
- Release `9b35249efe2c03a01994a2a9c8b2b5939b56cd82`; Cloudflare version `69ce3c0d-3f25-4fad-98b5-e7af354fface`. Workers Builds and GitHub guard passed. Production browser verified Inbox page identity/login gate, root catalogue and Edible Image product navigation.
- Local build/typecheck passed. All 79 pre-existing storefront build files were byte-identical except the deliberate shop service-worker cache isolation change. Existing renderer Worker/bindings and mockup build input remain present.
- Backend remains Inbox Supabase `uujcqcsfghqkukaydruc`; both projects were healthy and Inbox conversations/messages/customers RLS was active. No backend migration, credential, webhook or message/order mutation was performed. Authenticated staff Inbox workflows were not exercised.
- See `UNIFIED_INBOX_HOSTING.md` for build and ownership details.


## 2026-09-30 — Business Command Center

- Backend VERIFIED; frontend implementation ATTEMPTED. Five views: Overview, Sales & Chat, Orders & Production, Shipping, Finance & Health; date/source filters and optional 60-second refresh.
- Order System owns operational and audited sales data. Unified Inbox owns chat aggregates. Service-only snapshot RPCs are joined by authenticated admin-command-center (v3) and private token-authenticated command-center-bridge (v1). No browser service/bridge credentials.
- Sales events are idempotent, version checked and audited. Won requires a real noncancelled order plus admin confirmation; quotation requires confirmed dispatch. No messages or order/payment mutations are added.
- Ledger uses existing finance_admin_report posted entries across all finance sources. GMV, cash receipts and Shopee settlement remain separate. Missing settlement is not zero; Shopee COMPLETED is not delivery proof; 1970 ship-by dates are flagged.
- Verified live SQL snapshots, service-only grants, sales lifecycle/retry/version checks in a rolled-back transaction, gateway owner/staff redaction and no-auth rejection, TypeScript and production build/source ownership guard.
- Not verified: desktop/mobile rendered interactions and authenticated hosted frontend. Browser download failed; public site reaches Admin Login. A GitHub commit does not prove frontend hosting publication.
- Existing production webhooks, automations, messaging and customer app preserved; no historical backfill.


## 2026-10-01 — Cake Mockup public sizing tool

- Public route `https://shop.decocake.my/mockup/` is deployed through the existing Cloudflare Workers Builds production pipeline. Release `4e0c89d` and GitHub guard both passed; live public sizing preview is PRODUCTION.
- Browser-only Three.js tool with inch-based geometry: round/rectangular cakes, 1–4 independently sized tiers, edible top/curved-side placement, flat acrylic top/side placement and fit warnings. A labelled Canvas 2D top/front fallback supports browsers without WebGL 2. No backend, order, payment or message writes.
- Public browser checks verify inch/cm conversion, 0.5-inch clearance for 5-inch edible on 6-inch cake, side-height warnings, three-tier acrylic placement, example artwork and PNG preparation/native download link.
- Controlled software-rendered Chromium verifies WebGL 3D and no-WebGL fallback, desktop/mobile interactions, image upload/removal, decoded 1600px PNG downloads, stale-download invalidation and both routes. Production cloud browser disables WebGL and its download-event adapter timed out; hosted 3D and completed downloads in that browser remain unverified. The standalone Chromium public request was blocked by its environment proxy certificate trust, not by an observed site error.
- Owner-supplied edible catalogue update `f2fda399` is PRODUCTION after Cloudflare Workers Builds/guard and public browser smoke. 34 presets cover Round/Square/Rectangular/Love, RM6/RM12/RM24 shape-specific prices, cupcake 1.8-inch RM1.20/pc (24/A4), landscape/portrait and custom quote handling. Live smoke verifies round/love 4-inch RM6 versus square 4-inch RM12, six rectangular dimensions/orientations with retained prices, cupcake capacity/prefill and clipped heart preview. Controlled desktop/mobile WebGL/no-WebGL tests cover every preset, upload footprints and actual decoded PNG downloads. Catalogue/prices are browser-only and do not modify store/backend records.
- See `docs/CAKE_MOCKUP.md` for dimensions, privacy and validation contracts.


## 2026-10-01 — AI order work lifecycle

Order System migrations ai_order_work_lifecycle and ai_order_work_safety applied; private task/set mapping and global order-work RPC verified live and with rollback tests. admin-ai-dashboard v7 ACTIVE, JWT enabled, six sources read back equal. Hourly stored replay enabled; separate hourly ChatGPT provider reconciliation scheduled. Initial pull/project of 49 task snapshots succeeded; scheduled execution not yet verified. Admin UI implementation/build passed, but authenticated rendered check is pending (cloud browser shows Admin Login). See AI_ACTION_DASHBOARD.md; full frontend flow is not yet PRODUCTION.


AI order work release evidence: f0214c0 and 71e35c0 both passed Cloudflare Workers Builds and guard. Four operational migrations applied; exact-status/conflict rollback tests passed, QA cache rows zero. Secure cloud-browser login returned Failed to fetch; authenticated visual verification remains blocked. This is a concrete login/network failure, not a customer-message/order mutation or proof of a broken dashboard. See AI_ACTION_DASHBOARD.md for continuation.


## 2026-10-03 — Shopee order contribution

Backend and controlled frontend VERIFIED. Private material-cost history and per-order snapshots in Order System; finance-admin v28 retains JWT and existing owner permissions. Finance → Untung Order, Marketplace Nett/Untung and separate Settings → Modal Bahan are added to Admin V2. Service-role rollback/trigger tests, Edge auth tests, desktop/mobile rendered workflows, TypeScript and full storefront+Inbox build pass. Release `534d2c9` passed Workers Builds/guard; the live root/admin route serves `App-BhGe7vwM.js` with the new UI and finance actions. Gateway source readback matches and live no-auth requests return 401. No retained QA orders, changed production cost rates, journal entries or historical order backfill. Hosted authenticated owner UI remains unverified. See ORDER_PROFIT.md.


## 2026-10-03 — Full Shopee finance details

Release 695285e passed Workers Builds and GitHub guard. Private immutable finance snapshots, full received-field/source/history display, refund/return loss contribution, server-backed filters/sort/daily/courier charts/full CSV and owner-only Excel preview/import are added. finance-admin v29 is ACTIVE with JWT, source readback equal and no-auth 401. Six original payloads reconcile; live webhook arrivals grew coverage to 28 orders / 29 snapshots at 11:23 MYT. No retained QA orders, changed modal percentages, or finance journal writes. Controlled desktop/mobile and live rollback accounting/import tests pass. Hosted owner login flow remains unverified. See ORDER_FINANCE_DETAIL.md.


## 2026-10-04 — Sales Channel comparison

- Backend and controlled Admin desktop/mobile VERIFIED. Finance → Sales Channel compares Shopee / Deco sales, known shares, trends, receipts/pending evidence, contribution completeness and customer/operational metrics. Hosted frontend smoke pending.
- Order System migration 20261003172037_sales_channel_analytics, service-only invoker reports, finance-admin v31 ACTIVE with JWT/owner checks retained. No business record/journal/notification mutation. See SALES_CHANNEL.md.


## 2026-10-04 — Fokus Customer

User screenshot confirms load recovery after the 8s query repair, but revealed FAILED daily ranking: 1,813 focus rows including completed July orders. Daily-scope correction VERIFIED on the complete 4,056-order/3,436-chat/12-draft snapshot and real desktop/mobile component: 126 daily rows, zero July focus rows, zero fulfilled-order deadline urgency. Current paid work, chat review, future work and history remain separately accessible; routine pickup and unpaid waiting drafts do not clutter daily focus. Counts change with new source data. admin-ai-dashboard v10 ACTIVE, JWT=true and all seven files match readback. No new migration or business mutation; four Order/one Inbox migrations remain. Hosted authenticated owner confirmation of the corrected daily list is pending. See CUSTOMER_FOCUS.md.

Manual/bulk actions VERIFIED on the real component and gateway/model using full actual data + controlled cases. Dah balas records exact chat revision; whole-action completion, design/production, waiting, Undo/reopen and up-to-50 selection reuse private audited state. Partial failure keeps failed targets; lost-response retries do not duplicate events. Live save/audit tests rollback cleanly; service-only grants unchanged. admin-ai-dashboard v11 retains JWT/admin gates, no new migration or canonical/provider mutation. Authenticated hosted-owner saves remain pending. See CUSTOMER_FOCUS.md.

## 2026-10-04 — Order detail collection and scoped sessions

[VERIFIED] Shared per-item detail checks and scoped chat panel in Marketplace Orders / Customer Focus. Separate internal iCetak, ClickUp and chat links; exact task custom-field read model, explicit same-identity WA/Shopee bindings, history/cutoff guards, quantities, conflicts, production locks, deadline and observed manual follow-up. Actual handler/list/panel desktop/mobile checks, source/version/idempotency/reader guards and live rolled-back persistence/audit checks pass. Order System admin-ai-dashboard v13 retains JWT; Inbox ai-dashboard-bridge v3 retains custom token auth; new read RPCs service-only. No retained QA state, historical backfill or provider/order/payment mutation. Shopee automatic sends/default and ClickUp field writeback are blocked by absent adapters; not enabled. Hosted authenticated owner saves remain unverified. See ORDER_DETAIL_COLLECTION.md.

Frontend release `9ebd080` passed Workers Builds/source guard and its public root/admin asset chain contains the detail/session and Marketplace column markers. Marketplace detail/task reads refresh every 60 seconds (controlled fresh-task polling check passes), alongside existing Focus refresh. Hosted authenticated owner saves and absent external-send/writeback adapters remain the limitations above.

2026-10-04 checkout wording correction VERIFIED: the user's 261004PU9CC6BW screenshot revealed unparsed wording and string-checkbox false negatives. Exact live-data and rendered panel now show Detail lengkap 1/1, Note to seller wording, Confirmed (ClickUp): Ya and preserved printing lock. admin-ai-dashboard v14 retains JWT; regression/type/full-build checks pass. No canonical/task/provider mutation. See ORDER_DETAIL_COLLECTION.md.

2026-10-04 complete-task wording correction VERIFIED: three exact source orders (261004PU64CYAS, 261004PQXWU76N, 261004PPSG0SKY) now show complete details in real rendered Focus list/panel. Nonempty final task wording and inline name/age are recognized; empty fields, explicit requirements, quantity/conflict and production guards remain. admin-ai-dashboard v15 source/auth readback matches. No task/provider writes. See ORDER_DETAIL_COLLECTION.md.

2026-10-04 verified webhook phone reconciliation: service-only icetak_reconcile_webhook_phone and crm-identity-ingest v5 deployed with existing custom token auth. Primary and verified WhatsApp identifier owners reconcile on exact authenticated order mapping; conflicts remain review. Exact Ct Izana/izana3005 example merged with one canonical active owner; repeat unchanged and private session binding has one audit event. No outgoing notification, payment/shipping/task status writes. Repository source incorporates previously live v4 behavior. See crm-identity-ingest/README.md.

## 2026-10-04 — Contribution targets

Admin V2 now has a VERIFIED contribution-target read model and direct-order cost review. The Order System privately owns goal/workday settings and direct cost overrides; existing Shopee nett/cost and sales-channel identity/date rules remain authoritative. Dashboard and Finance distinguish known actual/estimated totals, missing orders and overhead goals. finance-admin v32 deployed with unchanged owner/JWT gates; no accounting journal, payment/provider or historical cost backfill. Hosted owner UI interaction remains pending. See [CONTRIBUTION_TARGETS.md](CONTRIBUTION_TARGETS.md) for formulas, cohort limits and evidence.

## 2026-10-05 — WhatsApp Order ID evidence links

[VERIFIED] Inbox message/order-summary triggers create idempotent per-order links from one explicit known Shopee Order ID; 55 recent active-order references recovered. Shared detail scopes now include WhatsApp beside Shopee and stop at the next order reference. Selected single-item artwork counts as received detail, while screenshots, history, conflicts and print-quality QC remain guarded. Actual live source/handler replay for 261004R0RYQ2R7 resolves complete 1/1 / Ready design. admin-ai-dashboard v18 ACTIVE, all eight files match readback and JWT/private grants retained. Regression, rolled-back boundary/retry checks, component server render, typecheck and full build pass. Hosted authenticated owner interaction remains unverified. Outgoing sends and ClickUp writeback remain disabled. See [ORDER_DETAIL_COLLECTION.md](ORDER_DETAIL_COLLECTION.md).

Frontend release `5548f1e` passed Workers Builds and source guard; Cloudflare version `ed9ca73f-b234-457e-b2df-e2d0ad43409c`. Public root/admin asset chain serves the new Order ID binding label in `App-BsbkqW6c.js`. Authenticated owner interaction remains pending.


## 2026-10-05 — AWB reference Print AWB

[PRODUCTION] PR #74 release `d1b697d` passed Workers Builds and GitHub guard; Cloudflare version `1892364c-bc12-4628-b7d4-5d5a8312f6ce`. Public reference toolbar reads matched task AWB link fields through service-only bounded indexed RPC and awb-preview v3. Actual production browser for `261005SQ0C3Y1F` shows the control and clicking opens the existing `14zbjdpktr8` AWB PDF. Duplicate/multiple/missing/unsafe links and desktop/mobile behavior VERIFIED in controlled tests. No historical backfill or business writes. Physical printing not exercised. See [AWB_PREVIEW.md](AWB_PREVIEW.md).


## 2026-10-05 — AWB direct-print correction

[PRODUCTION button/PDF flow; native popup ATTEMPTED] PR #75 release `506dcf7ae72a122e878636906cb453043fa45ae3` passed Workers Builds and guard; Cloudflare version `87e8e039-530a-4cd1-9933-7d97a9b36d1b`. awb-preview v4 proxies only the stored PDF for a task belonging to the requested exact order, with allowed hosts/redirect and byte limits, unchanged PDF bytes and no business writes. Hosted Chrome observes the new Print AWB button, loading and PDF-frame print return without a new tab. Native print UI is not exposed for either print action in this cloud browser; popup contents and physical printing remain unverified. See [AWB_PREVIEW.md](AWB_PREVIEW.md).


## 2026-10-08 — AWB reference task name copy

[PRODUCTION] PR #77 release `a1cc728dcdfa871473f6d2af72be58c2ea89d27c` passed Workers Builds/guard; Cloudflare version `ae7fde23-804c-4333-816f-2e8edf44bb9c`. Each task title has a one-click copy icon with Disalin ✓ feedback. Native clipboard bytes verified in local Chromium; hosted exact-order icon/click feedback verified. Copy controls/status are hidden in print/PDF. No backend or business writes. See [AWB_PREVIEW.md](AWB_PREVIEW.md).
# 2026-10-10 — Inline Inbox reply suggestions

Backend PRODUCTION / controlled rendered behavior VERIFIED: Inbox JWT/staff-only inbox-reply-suggest v1 and private Order inbox-reply-context v1 reuse canonical context and shared SOP rules above the composer. Six-second customer quiet period, 60-second expiry, stale message/customer rejection, editable click-to-draft with append/dedup and explicit Send only. WhatsApp Enter respects expiry. Actual cross-project read and unchanged conversation state, exact auth/bundle readbacks, handler/engine regressions, desktop/mobile light/dark interaction checks and full builds pass. Admin dashboard v20 adds xreply/xbalas shorthand recognition. Hosted authenticated staff interaction remains unexercised; see INBOX_REPLY_SUGGESTIONS.md.


# 2026-10-10 — Inline suggestion cost guard

Delivery PRODUCTION / controlled UI VERIFIED: Inbox inbox-reply-suggest v2 retains JWT/staff auth and adds a service-only atomic 120/hour, 1000/MYT-day, 30s/chat allowance before canonical reads. No polling/expiry/resume refresh or unchanged-context automatic retries; scoped order events, bounded account memory cache, one browser request at a time and error/429 backoff. Live SQL rollback boundary/reset/retention/grant tests and exact gateway v2/auth readback pass; zero persisted QA counters. Ten idle minutes produce zero extra UI requests. Existing composer/send/session rules and Order inbox-reply-context v1 remain unchanged. Hosted authenticated staff interaction remains unexercised. See INBOX_REPLY_SUGGESTIONS.md.


# 2026-10-11 — Reply Knowledge

Backend PRODUCTION / rendered UI VERIFIED: Order Knowledge v2, context v4 and Dashboard v22 share published FAQ retrieval and formal/channel style; Inbox owns successful-human-only learning queue. 19 published / 61 review drafts; five-minute bounded learning batches, copy/automation exclusion and TTL cleanup active. No OpenAI generation or provider sends. Actual desktop/mobile Knowledge controls, tab unmount/no idle polling, live SQL and endpoint source/version outcomes verified; release 1417850 / Worker f9b8b660 builds/deploy/domain guard pass. Hosted Knowledge URL reaches its login gate; Inbox entry index-DUwdbjFj is served. Hosted signed-in staff interaction remains unexercised. See [REPLY_KNOWLEDGE.md](REPLY_KNOWLEDGE.md).

## 2026-12-03 — OpenAI Control

Private OpenAI operational records and seven provider-request observers are deployed. Real scheduled AutoBrief calls have persisted model, token usage and prompt versions. Role/ledger native tests and controlled desktop/mobile component workflows pass. Admin portal frontend delivery and authenticated hosted owner acceptance must be verified separately. See `OPENAI_CONTROL.md` for versions, privacy, credit semantics and remaining acceptance.
