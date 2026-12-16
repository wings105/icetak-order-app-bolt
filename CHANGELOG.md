# 2026-12-16 — Match new topper wording to order variations in Inbox Draft

- [VERIFIED] Staff drafts pair current customer wording with the correct topper colour and keep letter case instructions on that line. Tested reordered items, missing or conflicting wording, unlabelled text with a confirmed brief, and isolation from Auto and shared teaching. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-16 — Review order evidence in Unified Inbox drafts

- [VERIFIED] Staff can inspect verified Shopee and DecoCake order items, chat images, AutoBrief details, ClickUp stages and attachments. Multiple matches require clarification or a verified selection. A changed order blocks approval of an older draft. Tested the planner, rendered panel, isolated channels, model fallback and simulated approval. Signed-in staff and provider checks remain pending. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-16 — Keep open staff cases visible after settings changes

- [VERIFIED] Staff can request a fresh text draft for unresolved, current messages after configuration changes. Previous wording, approvals and order actions stay unavailable. Tested with isolated Inbox fixtures covering settings races, mode changes and stale approval attempts. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-16 — Caption-aware staff drafts in Unified Inbox

- [VERIFIED] Draft mode can suggest a follow-up from captions and grouped messages without reading attachments. Shopee item and order cards are distinguished from files. Owners can teach eligible staff prompts inline. Review and sensitive cases retain manual checks. Tested planner, replay, channel isolation and rendered controls with simulated senders. Signed-in delivery still requires provider checks. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-16 — Review AI drafts in Unified Inbox

- [VERIFIED] Staff can open the original chat, approve or edit one text, regenerate, dismiss and take over. Owners can publish eligible wording separately. Recognised design responses and Shopee notices have their own lists. Fixed false failures after successful empty database responses. Tested rendered controls, isolated SQL claims, simulated senders and receipt protection. Signed-in live delivery remains pending. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-16 — Admin Pelanggan settings save

- [VERIFIED] Fixed settings and model updates rejected by the Inbox API database guard. The panel checks saved values before showing success and explains how to recover from an interrupted save. Tested through the deployed Inbox API with rollback and the rendered admin component. Signed-in staff verification remains pending. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-16 — Admin Pelanggan groups consecutive messages

- [VERIFIED] WhatsApp and Shopee now collect related messages before replying. The waiting period depends on the message type and stops extending after 45 seconds. WhatsApp order buttons go directly to the existing checks. A new simulator action tests several customer messages with one reply. Controlled database and rendered interface tests passed. Live customer delivery remains untested. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-15 — Acrylic review workspace and cutting board

- [VERIFIED] Acrylic Production adds a responsive design queue, attachment comparison, zoom, keyboard navigation, review routing and direct card access. The authenticated Notice action preserves other labels and checks the ClickUp revision. Auto Review retains delivery ownership. Desktop and mobile layouts, controlled task workflows and the live access guard were checked. Signed-in provider operations remain untested. See [Acrylic Production](docs/ACRYLIC_PRODUCTION.md).

# 2026-12-14 — Staff handoff and personalisation in Admin Pelanggan

- [VERIFIED] Customers asking to customise a name now get material choices and channel-specific examples. Unclear questions can use a bounded intent classifier before review. Eligible Auto cases get a single holding message and a paused chat. Admin V2 shows the staff queue, receipts and resume action. Chat and Vision model controls are separate. Controlled checks covered both channels, replay protection, budget refusal and rendered controls. Signed-in staff and live delivery checks remain pending. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-14 — Acrylic design examples during order intake

- [VERIFIED] Fixed the repeated size question when a customer asks for examples. WhatsApp has a separate editable reply for the official gallery and cake mockup. The previous editor blocked both links. Checked the rendered editor, order continuity, isolated database save and Shopee routing with synthetic conversations. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-14 — Edit replies in conversation tests

- [VERIFIED] Owners and authorized managers can edit eligible channel guidance and publish existing FAQ wording inside the conversation test. Controlled checks covered saving, restoring the original guidance, stale versions and unpublished drafts. Live staff acceptance remains pending. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-14 — Topper materials in Admin Pelanggan

- [VERIFIED] Admin Pelanggan uses the full Mirror Gold Artpaper name and asks which material the customer wants when only the mirror gold finish is specified. Controlled conversations confirmed separate Acrylic Mirror Gold and Mirror Gold Artpaper quotes, catalog links and order summaries. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-14 — Repeat orders in Admin Pelanggan

- [PRODUCTION] WhatsApp order collection adds optional repeat suggestions from settled orders, CRM controls, itemized quotes, approval buttons and a conversation simulator. Pickup and prepaid use separate approval paths. Controlled tests use synthetic inputs. Live provider delivery, payment and ClickUp acceptance remain pending. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-14 — Image and PDF support for Admin Pelanggan

- [VERIFIED] Admin Pelanggan adds opt-in image and PDF classification with per-chat reuse, budget limits, staff handoff and a paid file action in the conversation simulator. Controlled React tests and production backend probes with synthetic artwork verified file analysis, duplicate reuse, PDF page selection, Shopee checkout and simulated WhatsApp intake. Signed-in staff acceptance and real customer delivery remain untested. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-13 — Full conversation testing in Admin Pelanggan

- [VERIFIED] Admin Pelanggan adds a conversation simulator with customer and staff turns, channel reset, per-answer sources and a simulated order-draft endpoint. Current SOP, FAQ and catalogue drive the conversation. Rendered React interactions, protected staff handoff, retry/reset, completed intake and input bounds passed in CI. Production backend probes confirmed quote and intake context and no real order or send. Hosted signed-in staff acceptance remains untested. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-13 — WhatsApp conversation style in Admin Pelanggan

- [VERIFIED] WhatsApp replies ask for the next missing detail, distinguish size choices for quotes from order intake and request an Order ID for purchases already made. Same-day enquiries on both channels give staff a suggested response without committing to a dispatch date. All 30 agent tests passed, including checkout, review, order confirmation and message delivery guards. Customer delivery and signed-in staff acceptance remain untested. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-13 — Customer checkout and inline FAQ corrections

- [VERIFIED] Admin Pelanggan recognizes conversational Shopee checkout requests and keeps the product link tied to the current listing. Managers can correct and preview an answer, add alternative questions, publish to Knowledge and check the selected version. Desktop and mobile simulations, a rollback-only Knowledge lifecycle check and 22 agent tests passed. Signed-in hosted publication and customer delivery were not exercised. See [Admin Pelanggan](docs/CUSTOMER_AGENT.md).

# 2026-12-13 — Admin Pelanggan in Automation

- [VERIFIED] Admin Pelanggan adds channel controls, staff takeover, a safe message simulator, six product guides and lettering drafts. Controlled desktop and mobile checks, synthetic order intake and mocked sends passed. Hosted sign-in, provider delivery, real checkout and review acceptance remain unverified. See [operator guide](docs/CUSTOMER_AGENT.md).

# 2026-12-12 — OpenAI ordinary spelling verification

- [PRODUCTION] Glossy AutoBrief accepts ordinary-word typo corrections beyond its legacy typo list after exact-context OpenAI verification at confidence 90 or above. The audit records each letter-only correction while preserving source wording, names, ages and numbers. Tests cover multiple languages, cache invalidation, rejected identity/number/date/symbol edits, unavailable providers and actual worker writeback. Deployed worker v142 confirmed the reported case at 98% with corrected wording.

# 2026-12-12 — ClickUp Review uses the Notice route

- [PRODUCTION] A task entering Review on the production list uses its live Notice route for customer delivery regardless of the actor or Review Required checkbox. The active database trigger passed rollback replay checks. Controlled worker checks covered ShopeeChat and WhatsApp sends, receipt writeback and missing or conflicting routes. See [Customer Design Review](docs/CUSTOMER_DESIGN_REVIEW.md).

# 2026-12-10 — Manual artwork in Acrylic AI review

- [VERIFIED] Semak AI accepts pasted Photoshop artwork with an optional ClickUp comment. After the task attachment is verified, the preview displays the upload and the operator can send it for customer review or approve it for printing. Worker and rendered desktop/mobile checks covered pending uploads, the exact new attachment, and explicit review sending. See [Acrylic Production](docs/ACRYLIC_PRODUCTION.md).

# 2026-12-09 — ClickUp artwork in Acrylic AI review

- [VERIFIED] Acrylic AI review lists active Acrylic designs with a ClickUp image attachment. V1 loads the large ClickUp image directly with an original-image fallback. The review tab includes due dates and filters, order ID copy, WhatsApp shortcuts, comment history and clipboard references in the edit form. Controlled desktop, mobile, SQL and worker checks passed.

# 2026-12-09 — Acrylic AI review

- [VERIFIED] The Semak AI tab previews the current Acrylic AI design, accepts edit instructions with optional pasted artwork, and preserves versions. Admin approval publishes the exact approved design and optional production note to ClickUp and moves the task to printing. Controlled worker, PostgreSQL and desktop/mobile review flows passed. See [Acrylic Production](docs/ACRYLIC_PRODUCTION.md).

# 2026-12-09 — Acrylic production notes

- [VERIFIED] Acrylic and Artpaper cards highlight the newest ClickUp comment tagged `#NOTA` in the Nota Produksi box. The tag is case-insensitive, older comment pages are searched as needed, and cards without a tagged comment omit the box. Controlled desktop and mobile checks passed for the standalone entry, manual refresh and comment history. See [Acrylic Production](docs/ACRYLIC_PRODUCTION.md).

# 2026-12-07 — Corrected customer wording evidence

- [PRODUCTION] Glossy AutoBrief accepts OpenAI final wording supported by a complete ordered subset of validated source quotes when stale checkout text or duplicate evidence is also cited. Unused quotes remain contextual audit evidence. Source/name/age/staff guards remain active. Controlled worker regressions and exact-task production readback verified corrected Customize Name, Confirmed and the existing AutoBrief comment at 98% without another model request.

# 2026-12-04 — OpenAI ON/OFF switches

- [VERIFIED] OpenAI Control has a master switch and seven independent usage switches, shared acrylic Settings state and an admin audit history. Runtime gates stop new work and provider requests, including Inbox fallback. Native rollback tests, actual-handler tests and controlled desktop/mobile interactions pass; guarded edge packages are deployed. Hosted signed-in owner acceptance remains pending. See [OpenAI Control](docs/OPENAI_CONTROL.md).

# 2026-12-03

- [PRODUCTION] AutoBrief uses OpenAI to capitalize ordinary printable words for glossy and edible/wafer, matching the acrylic convention. The print worker saves the formatted wording and retains the original Buyer Note. Case-only validation, cache/provider failure guards, category handoff and a live mixed-order preview passed. See [AutoBrief contract](docs/AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-12-03 — AutoBrief chat channel references

- [PRODUCTION] Glossy, acrylic and edible/wafer briefs show customer WhatsApp and ShopeeChat presence independently. Matched WhatsApp chats include a verified clickable phone link when available. Empty and unverified contexts are distinguished, with existing copyable wording preserved. Controlled channel/category checks and a deployed exact-order read-only preview pass.

# 2026-11-28 — Office bulk AWB print

- [VERIFIED] The office page previews selected A4 sheets, groups shared AWBs and completes only explicitly confirmed tasks. Controlled Chromium checks covered selection, a missing label, two-page and one-page PDF output, and task-scoped completion. Physical printer QA remains pending.

# 2026-11-26 — Combined AWB and order reference print

- [VERIFIED] The AWB preview offers a separate one-sheet A4 print action. A controlled Chromium PDF contained one A6 label above four labelled reference images on a single A4 page. Physical printer acceptance remains pending.

# 2026-11-23 — Shared target allocation handoff

- [PRODUCTION] AutoBrief v117 passes verified task allocation into the glossy wording decision. A shared name and age applies to all custom-name toppers in the same order, including different SKUs with the same theme, unless the buyer supplies distinct item instructions.

# 2026-11-23 — Names follow purchased quantity

- [PRODUCTION] AutoBrief v116 follows purchased birthday-topper quantity when several names are supplied. One set includes both names/ages together; two sets with two names allocate one name/age per set. OpenAI records the designer allocation instruction and preserves the full printable wording.

# 2026-11-23 — Bare birthday age wording

- [PRODUCTION] AutoBrief v115 tells OpenAI that a customer name followed by a bare number is explicit birthday name and age wording. It preserves the original phrase and refreshes cached analysis under the new policy.

# 2026-11-20 — Birthday age intent

- [PRODUCTION] AutoBrief v112 tells OpenAI that a buyer name with Turn/Turns and an age in birthday-topper checkout notes or order chat is explicit printable wording. The model preserves the supplied phrase and line breaks. Changed policy inputs invalidate cached analysis.

# 2026-11-20 — OpenAI wording evidence labels

- [PRODUCTION] AutoBrief v111 accepts OpenAI wording when exact source quotes include removable name/age field labels. Customer names, age values and source IDs remain verified. Controlled worker tests cover split messages, label removal and rejection of changed names or ages.

# 2026-11-19 — Mixed order chat allocation

- [PRODUCTION] AutoBrief v110 adds OpenAI allocation of shared buyer chat across active orders and mixed glossy, acrylic, edible and wafer tasks. The authenticated Inbox gateway supplies the bounded group, and each category worker receives verified selected evidence. Allocation reasons and source IDs are saved in the brief.

# 2026-11-19 — Buyer Note isolation

- [PRODUCTION] AutoBrief v106 allows OpenAI to confirm an exact-order Buyer Note when multiple active orders make shared chat ambiguous. The worker sends only the selected order note to the model in this path and records the source limitation in the brief.

# 2026-11-18 — Glossy AutoBrief decisions

- [PRODUCTION] AutoBrief v102 uses OpenAI as the sole source of glossy print wording. The worker verifies submitted evidence and permits narrowly validated ordinary-word typo corrections without changing the customer language, name or age. Unverified model output stays in review.

# 2026-11-18

- [PRODUCTION] AutoBrief v101 asks OpenAI to read verified custom glossy topper details before saving Customize Name, including when the initial parser is confident. Render v7 accepts a verified delivery-only Buyer Note beside exact print wording. See [AutoBrief product context](docs/AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-17

- [PRODUCTION] AutoBrief gives OpenAI priority when it cites complete unlabelled chat wording at 90% or higher for one verified glossy custom topper. Customize Name retains the original casing and line breaks. See [AutoBrief product context](docs/AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-16

- [PRODUCTION] AutoBrief v99 gives matching OpenAI evidence priority when the initial cake-topper parser lacks wording or design mode. A product heading followed by multiline wording can confirm its own SKU. Production verification covered two items at 98% with exact wording, Ai Check, Confirmed and evidence in both ClickUp briefs. See [AutoBrief product context](docs/AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-15

- [PRODUCTION] Edible/Wafer AutoBrief uses order-scoped image counts, attaches disputed artwork for admin review, and rechecks Shopee and WhatsApp when a task's phone changes. Exact-task ClickUp readback verified two attachments, the existing brief comment, Ai Check and Confirmed. The live Inbox phone lookup and a rolled-back webhook dispatch test verified the phone path. See [AutoBrief product context](docs/AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-10

- [PRODUCTION] AutoBrief v91 confirms labelled custom items per SKU when OpenAI cites matching customer wording and every item is uniquely mapped. ClickUp readback verified both tasks at 98% and 95%. See [AutoBrief product context](docs/AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-09

- [PRODUCTION] AutoBrief v88 can use OpenAI to confirm a verified single custom item when the Buyer Note supplies the name and the order chat supplies the age. The current analysis must cite the relevant evidence and agree with the source. Live readback verified 98%, the original age unit, Ai Check, Confirmed and the existing proof comment. See [AutoBrief product context](docs/AUTOBRIEF_PRODUCT_CONTEXT.md).

# 2026-11-09

- [PRODUCTION] AutoBrief Render v5 and AI QC v4 preserve age units from verified checkout notes when the confirmed wording abbreviates the age. QC treats structured checkout labels as metadata and still checks each visible layer. A corrected YS0312 PNG passed live vision QC and ClickUp field sync in pilot mode. Native render, age mapping and QC checks passed.

- [PRODUCTION] AutoBrief v83 confirms a verified single-item multiline checkout note when Customize Name contains a copy of the note. Mirrored text and the exact Shopee order card without artwork instructions no longer block confirmation. Live verification confirmed the clean wording, Ai Check, Confirmed and the original comment ID. Regression checks cover staff overrides, other cards, media and changed replies.

- [VERIFIED] Native ClickUp Queue task creation leaves the Confirmed checkbox unchecked, including when a component carries an old Confirmed value. A controlled worker run verifies the outbound task body and component linkage. AutoBrief can set Confirmed after its own checks.

# 2026-11-07

- [PRODUCTION] AutoBrief can confirm AI>=90 only when current-input analysis cites the latest exact customer wording for one verified custom item and context/staff/note/name-age/conflict gates pass. Worker v76 real-task ClickUp readback verifies94%, exact latest punctuation, Ai Check, Confirmed, original proof comment and separate image/arrival-request instructions. Actual baseline/live positive/negative/replay/no-send tests and existing regressions pass; other runtime modules preserved. See [contract](docs/AUTOBRIEF_PRODUCT_CONTEXT.md#ai-confirmation-grounded-in-customer-evidence--7-november-2026).

## 2026-11-07 — MCP OAuth code-save timeout recovery

- [VERIFIED controlled recovery; owner linking pending] Diagnose actual post-login
  code persistence HTTP500/SQLSTATE57014 amid database timeouts. Retry the same
  code hash once with conflict-ignore/minimal return, preserving one-use PKCE and
  permanent-error rejection. Bound authorization calls, attempt session cleanup
  on failure and emit safe stage/request-ID diagnostics. Twenty handler regressions
  and live rollback idempotency/PKCE/replay tests pass. No real ChatGPT linking or
  sustained provider-outage repair is claimed. Consent/gateway form CSP also
  permits the two existing ChatGPT callback hosts; controlled Chrome proves
  self-only 302 blocking and exact-host navigation recovery. See docs/ICETAK_MCP.md.

## 2026-11-07 — MCP popup consent cookies

- [VERIFIED controlled popup; owner linking pending] Reproduce `consent_expired`
  in a connected-Chrome opaque-origin popup and identify `cookie_missing`. Use
  Secure/HttpOnly/SameSite=None per-form cookies while retaining signed double-submit,
  request/expiry and foreign-Origin guards. The same popup and normal tab reach
  expected credential rejection with invalid QA credentials after v7 deployment.
  Fifteen regressions pass; actual owner ChatGPT connection remains unverified.
  Safe error reasons distinguish missing cookies from expiry. See docs/ICETAK_MCP.md.

## 2026-11-07 — Parallel MCP consent forms

- [PRODUCTION backend; owner linking pending] Isolate signed consent cookies per
  form so a later Connect/tab cannot invalidate an earlier form. Reproduced the
  cookie overwrite in connected Chrome, then verified both parallel forms reach
  credential validation using invalid QA credentials. Fourteen regression tests
  pass; real owner OAuth linking remains pending. See docs/ICETAK_MCP.md.

## 2026-11-07 — MCP OAuth consent submission

- [PRODUCTION backend; owner login pending] Bind OAuth consent
  forms to an expiring signed browser cookie and hidden field, allowing opaque/missing
  Origin without accepting unbound submissions. Foreign origins, tampered/expired
  requests and missing cookies remain blocked. Restart Connect after an old form fails.
  Owner login and full ChatGPT linking still require user acceptance.

# 2026-11-07

- [PRODUCTION] AutoBrief defaults one note/chat name to both custom sets in a two-unit glossy order unless another instruction distinguishes them. Quantity-two, note/chat, conflicts/staff/context, ready-stock exclusion and both actual task paths pass controlled tests; live current custom-task recovery verifies92%, Ai Check, Confirmed and original source/scope comment. Worker v75 deduplicates multiline proof; no customer sends or unrelated module changes. A fresh live two-custom order remains an acceptance case. See [contract](docs/AUTOBRIEF_PRODUCT_CONTEXT.md#one-name-defaults-across-two-custom-sets--7-november-2026).

# 2026-11-06

- [PRODUCTION] AutoBrief treats an unlabelled customer name and optional separate age as customization for one verified custom glossy topper, tolerates identical repetitions and retains source/understanding proof. Worker v73 and exact-task ClickUp readback verify90%, clean Customize Name, Ai Check, Confirmed and original comment identity. Actual worker baseline/live, context/staff/media/conflict/logistics guards and existing regressions pass; no sends or concurrent module changes. See [contract](docs/AUTOBRIEF_PRODUCT_CONTEXT.md#unlabelled-custom-name-chat--6-november-2026).

## 2026-11-06 — Owner MCP bridge

- [PRODUCTION backend; ChatGPT acceptance pending] Provisioned owner OAuth/PKCE MCP
  tools, forward-only exact-order AutoBrief events, persistent signed delivery queue and
  guarded idempotent ClickUp review comments. Hosted auth/read and consent HTML/CSP,
  actual-handler/gateway and native rollback regressions pass. No operational subscription
  or customer send added; owner plugin linking and closed-browser ClickUp result remain
  unverified. See [MCP contract](docs/ICETAK_MCP.md).

## 2026-11-06 — AI Designer and QC ClickUp fields

- [PRODUCTION] Completed native renders synchronize Review customer to the existing Render ai option; QC decisions synchronize designflow to existing Ai QC pass/hold/fail/retry options. A private versioned outbox verifies source and provider readback with bounded retries. Both real fields were observed on an explicitly selected operational task. Printing pilot policy and task status remain unchanged. See docs/CLICKUP_DESIGNFLOW_SYNC.md.

## 2026-11-06 — AI QC Topper pilot

- [PRODUCTION] Private native QC queue and OpenAI vision compare rendered topper PNGs with scoped customer evidence, AutoBrief and template. An explicitly selected real pilot passed exact name/number/unit reading; source, byte-hash and version checks gate approval. Provider/lease failures remain bounded holds/retries.
- [PRODUCTION] Signed-in owner QC log in Render Templates displays the latest real PASS, summary, template version and explicit pilot mode. Controlled actual-worker tests prove native final-file/brief/readiness printing handoff and receipt reconciliation. Printing auto-release remains disabled during calibration; no claim of real unattended release or calibrated accuracy. See docs/AI_QC_TOPPER.md.

## 2026-11-06 — Conditional age label rendering

- [VERIFIED] Native AutoBrief render bridge extracts exact name/age spans from confirmed wording and supports separate number, prefix and suffix inputs. Actual-worker transport tests prove TURN/TURNS above, TAHUN/YEARS OLD below, one upload and receipt verification; ambiguous text stays held and existing full-age fields preserve units.
- [VERIFIED] Template editor and vision draft schema support the same conditional age sources with three preview cases. Layout changes remain drafts until operator confirmation; fresh hosted layout acceptance is separate from controlled worker proof.

# 2026-11-06 — Catalogue-linked Render Studio

- [PRODUCTION backend and hosted editor] Render Templates adds searchable SKU list, Add New Template from catalogue products/variants, paired raw/reference paste/drop/upload and product-gallery selection, reusable font names/aliases, native queued vision draft setup, comparison/overlay, sample wording tests and explicit confirmation. Drafts preserve the last confirmed renderer version; stale results, duplicate jobs/publications, missing fonts/mapping and private access are guarded. Signed-in hosted list/editor/SKU/font/paste and real two-layer vision delivery pass alongside native rollback/actual-handler tests, TypeScript, full build and PR #164/#165 deployment checks. Operator approval of the generated draft remains deliberate; broad typography and a fresh natural five-minute order acceptance remain separate. See [contract](docs/RENDER_STUDIO.md).

# 2026-11-06 — Native AutoBrief template rendering

- [PRODUCTION backend; ATTEMPTED authenticated editor] Server-owned queue waits at least five minutes after AutoBrief confirmation, applies Admin-managed field mappings without translating wording/age units, checks fresh paid/design/order/template state and uploads one deterministic PNG attachment to the exact ClickUp task. Deployed worker and actual provider receipt readback pass; cron is active. Optional missing inputs, ambiguous patterns, revision holds and uncertain-upload reconciliation are covered. Existing confirmed orders are not backfilled. PR #162 release `534f517` passed Workers Builds and guard. Admin mapping/log controls build successfully; hosted route reaches the login gate, with signed-in interactions and fresh naturally occurring confirmation acceptance still pending. See [contract](docs/AUTOBRIEF_RENDER_AUTOMATION.md).

# 2026-11-05

- [VERIFIED] Daily Business Report now includes stored estimated Shopee cash-out, daily/MTD/channel cost bridges, matched-order coverage, pending sales, category-price fallback and detailed CSV. Native/live backend and actual formatter checks pass; changed Admin types, root/Inbox builds and server-rendered component content pass. Hosted signed-in UI and next scheduled provider delivery remain unverified. See [contract](docs/DAILY_BUSINESS_REPORT.md#daily-and-mtd-cost-bridges--5-november-2026).

# 2026-11-05

- [PRODUCTION] AutoBrief confirms explicit shared name/age notes for all verified glossy toppers, separates the scope instruction from printable text and cleans CF only when it matches the source note. Worker v72 and real two-task ClickUp readback verify correct clean wording, 95%, Ai Check, Confirmed and original comments containing source/understanding/current-input AI summaries. Actual worker baseline/live, replay and negative guard tests plus existing card/context/wording suites pass. No sends; concurrent lifecycle/acrylic modules preserved. See [contract](docs/AUTOBRIEF_PRODUCT_CONTEXT.md#explicit-shared-name-and-age-notes--5-november-2026).

# 2026-11-05

- [PRODUCTION] AutoBrief resolves Shopee card IDs through the exact shop/item catalogue listing and canonical SKU/title, then associates item-scoped name/age or an explicit unique design label. Live v71 and real ClickUp readback verify two separate 95% wordings, Ai Check, Confirmed, unchanged comment IDs and card ID/title proof. Conflicting, incomplete, unknown-product and media contexts remain review; no customer sends. Actual worker/catalogue/guard/replay tests and existing wording/product-context suites pass. Concurrent acrylic/lifecycle runtime modules preserved. See [contract](docs/AUTOBRIEF_PRODUCT_CONTEXT.md#catalogue-backed-product-card-chat--5-november-2026).

## [PRODUCTION] 2026-11-04 — Explicit latest chat wording

AutoBrief recognizes Tulis, Latest Tulis, wording and Custom name labels with real or escaped newlines. An explicit latest correction supersedes older chat wording and ages; checkout/staff conflicts and incomplete, ambiguous or multi-item context still require review. AI remains advisory. Live worker v68 preserves the concurrent acrylic modules. Exact-task production readback verified the latest full wording, 90% confidence, Ai Check, confirmed and the existing comment identity. Controlled actual parser/decision tests passed; the durable Node regression script was added but could not be run locally because the executor was unavailable.

# 2026-11-03

- [PRODUCTION] AutoBrief preserves original converted pickup/prepaid draft wording and image when a later independent request appears in the same chat. Worker v54 requires matching canonical draft/session IDs and bounds proof before the new request; missing/mismatched evidence still holds. Actual-handler/replay guards and real exact-task recovery verify 88% wording, Ai Check, existing confirmation, one original image attachment and the same comment. See [contract](docs/AUTOBRIEF_FOLLOWUP.md#preserve-original-converted-draft-evidence--3-november-2026).

# 2026-11-03

- [PRODUCTION] Historical/completed/cancelled Shopee order links no longer block AutoBrief when the authoritative reader proves one usable current order session. Worker v53 retains active ambiguity/truncation/closed-boundary guards. Actual-handler tests and a real exact-order canary prove one card then one fixed detail text, follow up1, separate provider receipts and the same brief comment. See [contract](docs/AUTOBRIEF_FOLLOWUP.md#historical-shopee-links-versus-current-session--3-november-2026).

# 2026-11-03

- [VERIFIED] Website cake topper AutoBrief includes pre-checkout WhatsApp details inside the canonical customer-phone session, with earlier closed-order and next-order boundaries. Existing unique-chat and 15-minute gates remain. Active migration, native rollback phone/window/ACL checks and actual worker 14:59.999/15:00/CF/proof tests pass; fresh autonomous website acceptance remains pending. See [contract](docs/AUTOBRIEF_FOLLOWUP.md#website-checkout-phone-session--3-november-2026).

# 2026-11-03

- [VERIFIED] Cake topper AutoBrief reads the original WhatsApp session for converted Decocake pickup/prepaid drafts and a unique post-checkout window for website orders. Canonical component/item identity, session boundaries, escaped lines, exact wording, CF/Ai Check/Confirmed and one-comment replay pass actual-handler and native rollback tests. Order v52 / Inbox media v8 are deployed; real session provenance/new-request review is verified without customer sends or field writes. Fresh autonomous successful direct CF assignment remains pending. See [contract](docs/AUTOBRIEF_FOLLOWUP.md#decocake-pickup-website-and-converted-whatsapp-drafts--3-november-2026).

# 2026-11-03

- [VERIFIED] AutoBrief missing-detail automation sends the exact native Shopee order card before its first fixed text, with independent private receipts, card-gated text claims, bounded recovery of the earlier first-chat rejection and card status in the existing brief/log snapshot. Actual combined handler and native rollback tests prove sequencing, unknown/failure/reply/concurrency guards and no premature follow up1. Inbox v8 / Order v50 are deployed; live existing card/text adoption adds zero sends. Fresh autonomous provider delivery remains pending. See [contract](docs/AUTOBRIEF_FOLLOWUP.md#order-card-before-first-detail-request--3-november-2026).

## 2026-11-03 — Order Detail Home navigation

- [PRODUCTION] The customer Order Detail bar has a centered accessible Home icon linking to the shop root in the same tab. Existing title/back control and sticky scrolling stay intact. Hosted desktop/mobile centering, non-overlap, sticky position and actual root navigation are verified; production build passes. See [navigation contract](docs/SHIPPING_AGENT_GUIDE.md#order-detail-home-link).

## 2026-11-03 — Customer pickup BOX guide

- [PRODUCTION] Pickup cards link the location, show owner-specified hours and provide a paid-only BOX control opening the supplied original photo in a same-page dialog. Stage-aware instructions distinguish production, ready collection and already-collected orders; Ready to Process is not pickup readiness. Existing confirmation notes now match BOX self-collection while payment/collection gates remain unchanged. Actual hosted paid-ready, paid-production, unpaid and collected read/interaction checks, photo popup, renderer regressions and production build pass. See [pickup guide contract](docs/CUSTOMER_PICKUP_GUIDE.md).

## 2026-11-03 — Stable customer item header emoji

- [PRODUCTION] The small image beside each customer order item name is replaced with an accessible cake emoji, preventing conflicting image enrichers from assigning an internal media URI there. The separate component/design preview code stays unchanged. Production build and hosted emoji/no-header-image/original-loaded-preview checks pass. See [customer item header contract](docs/SHIPPING_AGENT_GUIDE.md#customer-item-header-emoji).

## 2026-11-03 — Customer courier icons

- [PRODUCTION] Customer shipment, awaiting-tracking and pickup headers use the owner's supplied SPX, J&T, Ninja Van and Pickup images as compact same-origin default icons, with accessible names and safe unknown-courier text fallback. Original file hashes, alias mapping, current renderer regression, production build and hosted SPX size/loading/POD interaction checks pass. See [shipping contract](docs/SHIPPING_AGENT_GUIDE.md#default-courier-icons).

## 2026-11-03 — Compact customer POD popup

- [PRODUCTION] Delivered now shows compact POD1/POD2/POD3 text controls, with no inline proof thumbnails. Clicking loads a same-page image/PDF dialog. Hosted tests verify image loading, one-tab behavior, close button, Escape and focus restoration; current-renderer regression and production build pass. See [shipping contract](docs/SHIPPING_AGENT_GUIDE.md#customer-portal-pod).

## 2026-11-03 — Customer portal Proof of Delivery

- [PRODUCTION] The current customer portal gains delivered POD thumbnails/PDF links and an explicit courier-unavailable state. Its token-scoped shipment API recovers available provider POD into private storage with per-shipment claim, exact identity, delivery, host, size and file-signature guards. Actual provider archival, helper/renderer regressions, production build, hosted gallery/image-opening and desktop/mobile browser checks pass. See [shipping contract](docs/SHIPPING_AGENT_GUIDE.md#customer-portal-pod).

## 2026-11-03 — Pending Pickup provider cancellation recovery

- [PRODUCTION backend] Periodic read-only ParcelDaily tracking reconciles confirmed cancellations for unresolved, unscanned AWBs into iCetak shipment/tracking state with private check receipts and idempotent events. Requested cancellation, identity/error responses and scan races leave shipment status unchanged; superseded AWBs cannot overwrite their orders’ current shipment. Actual provider reads, persisted cancellation/remaining-pending readback, zero customer jobs, native rollback regressions and actual-handler tests pass. See [shipping contract](docs/SHIPPING_AGENT_GUIDE.md#pending-pickup-provider-cancellation-reconciliation).

## 2026-11-03 — Pending Pickup admin digest

- [VERIFIED backend; scheduled delivery pending] Internal daily MYT digest identifies generated AWBs lacking a physical first scan, including older unresolved bookings, and excludes cancelled/completed/scanned parcels. A private daily receipt and queue key prevent duplicate admin digests; existing WhatsApp window/template/outbox rules apply, with dispatch-time master/recipient guards. Native rolled-back exclusion/empty/master/replay/safe-retry/privacy tests, actual-handler clock/window tests and deployed read-only preview pass without sends. Utility-template approval and first scheduled delivery remain pending. See [shipping contract](docs/SHIPPING_AGENT_GUIDE.md#daily-pending-pickup-admin-digest).

## 2026-11-03 — SPX alphabetic tracking suffixes

- [PRODUCTION backend] Shared courier/link helpers accept optional A–Z suffixes while preserving the complete SPX number and existing Ninja/J&T rules. Existing newly supported unsent shipments are privately snapshotted, held with per-shipment auto-send OFF and refreshed without historical sends. Live link/hold/queue readback, native A–Z/invalid-input assertions and rolled-back queue/payload/replay regressions pass. No customer messages were sent. See [shipping contract](docs/SHIPPING_AGENT_GUIDE.md#spx-alphabetic-suffixes).

## 2026-11-03 — Shipping credit browser request correction

- [PRODUCTION] shipping-credit v4 permits the Supabase browser SDK x-client-info preflight header and explicit POST/OPTIONS methods. The prior server-only smoke missed this browser transport failure. Actual signed-in hosted Shipping now displays the provider balance without errors; statement and API refresh controls are verified. The actual-handler regression now asserts the full browser preflight contract. Other wallet/template acceptance limits remain in [credit contract](docs/PARCELDAILY_CREDIT.md).

## 2026-11-03 — ParcelDaily credit statement

- [VERIFIED backend; frontend delivery pending] Private wallet ledger records idempotent confirmed shipment charge deltas and refunds, serialized live provider balance snapshots, monthly MYT totals and receipt-based topup classification. Five-minute cron and event kicks are active; low-credit episodes use existing admin recipient/master/window/outbox controls and a dedicated utility template pending provider approval. Native rollback and actual-handler regressions plus full builds pass. Historical topup amounts are unavailable from the public API; hosted UI acceptance is tracked separately. See [credit contract](docs/PARCELDAILY_CREDIT.md).

## 2026-11-03 — [VERIFIED] Complete multiline AutoBrief notes

- Complete single-product Buyer Notes with explicit name and age can reach 88% and Confirmed/Ai Check independently of ambiguous linked-chat matching. Fresh provider order/no substantive reply, unique product/task, paid/status/time and staff/conflict gates remain required.
- Actual combined handler tests prove ordinary/escaped/labelled multiline notes, CF/comment/replay and zero sends; negative product/context/staff/reply cases pass. Worker v49 is deployed; scoped live verification is tracked in the AutoBrief checker. See [contract](docs/AUTOBRIEF_FOLLOWUP.md#complete-multiline-buyer-note--3-november-2026).

## 2026-11-02 — [VERIFIED] AutoBrief logs and brief remarks

- Admin V2 Automation gains a private read-only AutoBrief tab with Order ID, phase/status filtering, receipt details and meaningful transition history. API acceptance, staff observations and unknown outcomes stay distinct; unchanged polls do not create log spam, and failed refreshes retain their last receipt snapshot.
- Order v46 updates the same AutoBrief comment with a stable MYT follow-up/cut-off/default/review remark. Live exact-task readback confirms it without a duplicate comment or new send attempt. Gateway/formatter and workflow regressions, native rolled-back privacy/history/filter/pagination/recovery checks, root/Inbox/Admin builds and controlled desktop/375px browser interactions pass. Backend gateway v5 and Inbox v7 are active; frontend delivery `60950cbd` passed Workers build `71d2e99b` and the hosted route renders its login gate; signed-in acceptance remains pending. See [contract](docs/AUTOBRIEF_FOLLOWUP.md#admin-v2-logs-and-brief-remarks--2-november-2026).

## 2026-11-02 — [PRODUCTION backend] Glossy AutoBrief detail follow-up

- Owner's 15-minute policy sends one fixed Shopee detail request and records follow up1; clear exact-order replies update wording/brief/Ai Check. A shipment-day 14:00 MYT notice permits lowercase hb only after confirmed delivery. Order ID is included in AutoBrief comments.
- Same shop credentials/signing transport, fresh provider/linked-context and live task guards, private per-phase receipts, unknown-safe reconciliation and bounded minute/deadline dispatch are active. Existing real manual delivery is adopted without resending; live comment/order-reference and minute dispatch smoke pass. Actual combined-worker clock/CF/send/reply/duplicate/unknown/guard tests and native rolled-back receipt/ACL checks pass; future real deadline delivery remains unobserved. See [follow-up contract](docs/AUTOBRIEF_FOLLOWUP.md).

## 2026-11-02 — [PRODUCTION] AutoBrief product references and per-item wording

- AutoBrief includes exact ordered product title and Shopee product ID in its comment, persisted references and advisory AI input/cache. Unique Buyer Note labels map to current product titles/SKUs/IDs without array-order assignment; ambiguous, conflicting or unverified cases retain review.
- Live scoped three-item writebacks, product references, 95% rule confirmation and unchanged comment IDs verified. Actual AI title-based matching and controlled handler/guard/replay, existing selftests and detail/readiness regressions pass. Source is synchronized from the live worker into production; product-card sequence mapping remains separate. See [AutoBrief contract](docs/AUTOBRIEF_PRODUCT_CONTEXT.md).

## 2026-11-01 — [VERIFIED] Acrylic trusted-PC production action access

- Corrects the earlier visibility-only release: dedicated Acrylic/Artpaper links can authenticate production actions without an admin login, with a revocable scoped capability and device audit actor. Public bare URLs still do not authorize writes.
- Both printed Review values and Complete pass real shared-handler controlled tests, including provider readback/audit, receipt recovery after removal, stale/retry guards and denied unrelated actions. Live option access and rejection guards verified; customer-task mutation remains unexercised. See [acrylic production](docs/ACRYLIC_PRODUCTION.md#trusted-pc-action-access-correction--1-november-2026).

## 2026-11-01 — [PRODUCTION] Standalone acrylic production action buttons

- The single-link acrylic page now renders the same FINISHED product Printed, AWB/address printed and Complete controls as Admin V2. Existing staff sessions or a supplied trusted-PC fragment authorize actions through the unchanged audited transport.
- Hosted page confirms all three controls on current production cards; Cloudflare build/domain guard and acrylic data/auth regressions pass. Real task mutations were not exercised. See [acrylic production](docs/ACRYLIC_PRODUCTION.md#standalone-action-parity--1-november-2026).

## 2026-10-31 — [PRODUCTION] Preserve Shopee fee detail at wallet release

- Release-only snapshots retain known webhook detail with original field provenance and wake the existing signed detail worker. Full/partial income responses, explicit zero, immutable history, source-key idempotency and processing leases are preserved.
- Owner-scoped signed API refresh and ingestion restore complete monthly component coverage. Native capture/report/replay/missing/zero/Excel/lease/privacy assertions pass in rollback; no added security advisor findings. Hosted owner browser acceptance remains separate. See [finance contract](docs/ORDER_FINANCE_DETAIL.md#preserve-detail-across-wallet-release--31-october-2026).

## 2026-10-31 — [VERIFIED] Lightning shortcut starts slash snippets

- Lightning inserts `/`, focuses the composer and reuses an existing trailing shortcut. Type the shortcut and Enter to expand its text; normal next Enter/Send is preserved. Existing drafts survive and an unmatched shortcut cannot be accidentally sent by Enter.
- Actual enhancer with React state at desktop/mobile, TypeScript and Inbox build pass. No customer sends. See [snippet behavior](docs/INBOX_QUICK_SNIPPETS.md).

## 2026-10-31 — [PRODUCTION] Customer-status chat filter

- A separate status filter shares the header lifecycle resolver and combines with tag/channel/reply/search; remote results respect active filters. A staff-readable, service-written revisioned index, bounded canonical batches, check coverage/time and retry keep stale status explicit. Conversation/tag paging removes API row-cap truncation.
- Native rollback permission/invalidation/race/fairness checks, actual batch handler tests, 79 lifecycle regressions, desktop/mobile interactions, TypeScript and full build pass. Backend gateway/index and hosted staff status-filter/search/header parity are verified, including all 4,427 loaded chats; release 53ce00e3 with fbf456fc/aa3246a7 refinements passed Workers Builds. Existing triage batches increase from two to four with aging fairness; backlog is not claimed cleared. No customer sends. See [lifecycle contract](docs/INBOX_CONVERSATION_LIFECYCLE.md#31-october--customer-status-list-filter-and-derived-index).

## 2026-10-31

- [PRODUCTION backend] Shipped Shopee returns retain consumed material/packing and seller deductions as negative contribution. Pending claims remain provisional; paired return/escrow rechecks are atomic and scheduled with retry backoff. Native, handler and live provider/report checks pass. See `docs/ORDER_FINANCE_DETAIL.md`.

## 2026-10-31 — [VERIFIED] One-tap Shopee stickers

- Selecting a sticker immediately uses the existing sender; remove the preview and second Hantar sticker action. Pending clicks are locked, success closes the picker and failures stay visible for manual retry.
- Actual React picker desktop/mobile interaction checks, TypeScript and Inbox build pass. Controlled callbacks only; no customer test message. See [sticker contract](docs/SHOPEE_CHAT_DIRECT_SETUP.md#2026-10-31--one-tap-sticker-picker).

## 2026-10-31 — [PRODUCTION] Shopee-style Inbox order sidebar

- Chat-linked and direct/search orders share a compact card: status/Order ID, item thumbnail/title/SKU with price and quantity at the right, payment/logistics/dates/note, existing actions and additional text at the bottom of the same card. Customer-linked status filters and exact item/model catalog-image fallback preserve unknown versus real-zero prices and Malaysia time.
- Actual React desktop/mobile/light/dark verification passes 48 outcome assertions, with no page errors or customer sends; TypeScript, full shop+Inbox build and existing Shopee card/catalog checks pass. Release 4502b760 passed Workers build f26f88fd; hosted staff search-to-chat, both thumbnails, lower extra fields and Unpaid/To Ship filtering are observed. Hosted mobile and customer/provider sends remain separate. See [sidebar contract](docs/INBOX_ORDER_SIDEBAR.md).

## 2026-10-30 — [PRODUCTION] Native WhatsApp keyword automation controls and takeover

- Admin V2 Automation now manages the three seller-command rules, private QR configuration, match preview and paged run/event audit. Private Inbox capture/leases and the authenticated manager gateway retain canonical draft/session, notification, opt-out and idempotency guards. Exact draft review links are resolved on demand for managers only.
- PR #147 release `e06db334` passed guards and Workers build `97b46381-731b-4244-b1cc-d51b21b74ae0`. Signed-in hosted settings save, actual history/detail, seller/buyer/conflict preview and desktop/mobile visual checks pass without browser warning/error logs. Native SQL rollback, actual worker/gateway/React DOM, existing session/learning checks and builds pass.
- Only the three confirmed external HTTP actions were newly skipped and published; reload confirms their saved state and the ingestion flow remains enabled. All three native rules are active with private configuration and owner audit. A further activation-boundary guard rejects delayed pre-cutover message status echoes; deployed rollback checks prove fresh enqueue, replay dedupe and stable settings edits, with no retained QA rows or customer test send. A fresh real native provider/delivery outcome is still unobserved. See [automation contract](docs/WHATSAPP_KEYWORD_AUTOMATION.md).

## 2026-10-30 — [PRODUCTION] Known finance component subtotals

- Finance and Target card arithmetic displays observed component subtotals with per-component known/total counts and explicit partial-data notes. A missing row no longer hides all observed sales, fees, material or adjustment values. All-unknown fields stay unknown, known zero stays zero, and empty cohorts show zero. Profit/contribution headlines and eligible cohorts remain unchanged; components with different coverage are not represented as a full reconciliation.
- Native rollback partial/unknown/zero/empty assertions pass. PR #146 release f46da62 passed Workers Builds d5732add and domain guard; signed-in hosted Finance confirms observed totals/coverage and unchanged actual-profit gating, Dashboard confirms numeric month/today components, and browser warning/error logs are empty. Desktop screenshot inspected for coverage wrapping; mobile visual QA remains untested. No provider, order, payment, cost-approval or messaging mutations.

## 2026-10-30 — [PRODUCTION] Standard packing in Finance and reports

- Highest item packing tier is applied once per order regardless of quantity; direct postal orders share the estimate and pickup is zero. Finance separates packing from other extras in card arithmetic, order details/rows and monthly totals. Target & Baki shows the eligible whole-month packing/channel split; known-contribution and daily-report scopes remain explicit.
- Daily report schema 2 exposes total/channel/per-order packing in the chart, table and CSV. Older saved snapshots regenerate via the existing generate-only action without enqueueing WhatsApp or replacing historical delivery receipts.
- Four live migrations, native rollback max-tier/arithmetic/snapshot/private-grant checks and 83 existing pickup zero-cost reads pass. PR #145 release f56dfa3 passed Workers Builds and domain guard; signed-in hosted Finance, Target & Margin and Daily Report DOM/interaction reads confirm separate packing labels, monthly split, saved schema-2 snapshot and table column. Browser error/warning log is empty. Screenshot capture timed out twice; pixel-level and mobile screenshot checks were not completed. No messages or canonical order/payment/shipping changes.

# 2026-10-30 — Direct Shopee order finance lifecycle

- [PRODUCTION backend] Canonical paid/fulfillable order events now enqueue and kick signed escrow reads, with once-per-minute reconciliation of missing finance rows. Three-order leases, concurrent bounded reads, retry beyond ten attempts, stale-lease protection and recent-detail priority remove the missing-row skip and isolate historical release/refund work. The canonical finance table preserves the first evidenced estimate and its provenance, records post-COMPLETED checks and derives confirmed payout differences only from released amount/time. Active deployed sources match; actual provider reads repaired recent missing prices/fees, observed a new real canonical order and verified an existing completed/released order comparison. Native rollback lifecycle/priority checks, actual-handler/59 operations regressions, local runtime type checks and no-auth 401 pass. Historical enrichment continues; dashboard owner acceptance and exact Seller Centre Paid Order metric/date reconciliation remain separate. No customer send or payment/refund approval is added. See [finance lifecycle contract](docs/SHOPEE_WEBHOOK_OPERATIONS.md#canonical-order-finance-lifecycle--30-october-2026).

## 2026-10-30

- [VERIFIED] AWB Preview buttons use native ClickUp API actions: exact Review customer AWB/Finished options and Complete status, verified provider readback/projections and shared receipt concurrency guards. Actual handlers, native rollback and builds pass; hosted operational acceptance remains separate. See docs/AWB_PREVIEW.md.

# 2026-10-29 — Material stock reconciliation

- [VERIFIED controlled UI; private read ACTIVE] Reserve quantities and the Order reserve metric open a filtered active-order list with exact material quantities, canonical statuses, order links, full totals and pagination. Native grouping/exclusion/privacy checks and actual desktop/mobile drilldown/search/link/stale-response/retry interactions pass. Ledger writes are unchanged; hosted release evidence is tracked in the release PR. See `docs/STOCK_MANAGEMENT.md`.

- [PRODUCTION backend] Owner-approved edible usage follows standard MYR item value divided by the A4 reference price, preserving original-price quantities, override/currency/bundle guards and fulfilled idempotency. Canonical completed production before a stocktake releases counted reserves. The existing private Shopee reader and stock cron now recover missing item/price facts with exact-order proof, bounded retries and item-only completeness. Native outcome checks, signed provider reads, actual recovery/replay and unchanged physical-count checks pass; custom usage and mixed historical count boundaries remain reviewable. See `docs/STOCK_MANAGEMENT.md`.

- [PRODUCTION backend] Count-covered prepared/fulfilled orders release stale reserves without another raw-stock deduction; actual collection timestamps are recognized, stocktakes wake blocked work, and unresolved fulfilled usage stays reviewable instead of reserving future material. Native cutoff/privacy/cohort replay and unchanged physical-balance checks pass. Existing consumed receipts and notification guards are retained. See `docs/STOCK_MANAGEMENT.md`.

- [VERIFIED] Material stock uses server-ranked critical balances, ledger/allocation checks and incomplete-usage warnings; canonical status/item/history events release or consume reservations correctly, with a newer-stocktake guard. Owner-confirmed standard glossy usage is one A4 plus equal tape; unconfirmed sizes remain reviewable. Native rolled-back ledger/replay checks and controlled desktop/mobile Stock interactions pass. Hosted release and signed-in operator acceptance are tracked separately; see `docs/STOCK_MANAGEMENT.md`.

# 2026-10-28 — Task Workspace reference side panel

- [VERIFIED controlled UI] Task clicks can open the existing order reference page in the right panel or the normal task panel. The selected mode is remembered per browser, and a missing order reference offers the normal panel. The exact same-origin reference page retains its existing print and action controls; navigation waits for in-flight reference actions or AWB retrieval. A hosted desktop preview exercised both modes, persistence, task switching, missing-order handling, the real reference display and a synthetic in-flight action; Print AWB reached its popup handoff. Admin and root/Inbox builds plus Workspace/station/AWB checks pass. Mobile, hosted signed-in operator acceptance and physical printing remain unverified. See docs/TASK_WORKSPACE_SIDE_PANEL.md.

# 2026-10-27 — Task list column order and original CF/date colours

- [VERIFIED controlled full UI; private read ACTIVE] Task / item is followed by Order ID, SKU, Set and Customize Name. Selected Review Customer chips and menu choices retain original provider colours; private snapshot reads resolve actual selected names/colours by UUID or numeric option index rather than normalized workflow labels. Calendar-day urgency in Malaysia renders earlier days red, today yellow and later dates unchanged, with a local minute rollover timer. Actual full Workspace column/colour/dropdown and midnight-boundary checks, Admin TypeScript/build and root/Inbox build pass. Service-only grants are retained; hosted owner acceptance remains pending. See docs/TASK_WORKSPACE_LIST_ACTIONS.md.

# 2026-10-27 — Task Workspace list review, links and Complete

- [VERIFIED controlled component; read extension ACTIVE] Task list gains original provider Review Customer options, exact HTTPS AWB link/order_link columns with copy, and per-task Complete through the existing authenticated/capability ClickUp API. Live options/revisions, receipts/readback and list refresh remain authoritative; uncertain outcomes require reconciliation. Private snapshot read exposes only the two additional CF values without widening grants or adding provider polling. Actual component action/link/revision checks and existing workspace/ClickUp regressions pass; Admin and full builds pass. Hosted signed-in operator acceptance remains pending. See docs/TASK_WORKSPACE_LIST_ACTIONS.md.

# 2026-10-27 — Task Workspace readable fields and copy fallback

- [VERIFIED controlled component] Task list values increase from 11px to 14px with larger column/group labels and badges. CF copy retains exact full/multiline values, stops click propagation and falls back to a selected temporary textarea when the Clipboard API is absent or denied, restoring focus and cleaning up afterward. Actual React CopyValue clipboard readback, denied-API fallback, 14px computed table font and zero browser errors pass in controlled Chromium. Admin and complete root/Inbox builds pass. Hosted owner/embed acceptance remains pending.

# 2026-10-27 — Acrylic production ClickUp actions

- [VERIFIED controlled UI] Each Admin Acrylic/Artpaper task card gains FINISHED product Printed and AWB/address printed shortcuts to the existing Review Customer field, plus Complete to the actual ClickUp task status. Existing authenticated task-clickup API owns permissions, live options/revisions, audited idempotent writes, provider readback and projection refresh. Click locks, unknown receipt reconciliation, stable rejected retries and confirmed card removal pass in the actual bundled Admin at desktop/mobile sizes. Public standalone display remains read-only. Existing production/ClickUp regressions and full builds pass; hosted signed-in provider acceptance remains pending. See docs/ACRYLIC_PRODUCTION.md.

# 2026-10-26 — Finance bills and native reminders

- [VERIFIED controlled UI; backend ACTIVE] Owner-only Finance Bills & Reminders adds supplier invoices, approval/payables journals, partial/full settlement, bank-feed allocation without duplicate expenses, reversal/void, recurring rules, ageing, CSV, reminder history and audit. Native Supabase Cron uses the existing guarded WhatsApp queue; the requested monthly provider billing check is privately configured and its prior ChatGPT automation paused. Rolled-back native financial/scheduler tests, ten gateway/sender checks, existing 28 pickup regressions, source guards and full builds pass. Actual production Admin bundle passes 1440×1000 / 390×844 CRUD, partial payment, exact history, recurring controls, supplier, settings and search checks with isolated transport and no page errors. Backend functions are deployed and unauthenticated Finance is denied. Production frontend delivery confirmation, signed-in hosted operator acceptance and first scheduled provider delivery remain pending; owner-approved release PR #137. See docs/FINANCE_BILLS_AND_REMINDERS.md.

# 2026-10-25 — Roadmap AI Checker and priority queue

- [VERIFIED controlled UI; backend ACTIVE] Owner roadmap adds AI Checker beside Changelog with start/checkpoint/end logs, scope, evidence, MYT timestamps, before/after progress, resume/blocked states and exact-item paged history. Invoker owner/RLS lifecycle atomically updates roadmap metadata with audit, rejects stale snapshots, prevents duplicate active reviews and preserves append-only events. Priority labels, within-priority order, work-type filters, action queue and mandatory AI README are available. Native rollback lifecycle/owner/non-owner/anon regressions, seven priority assertions, full build and eleven actual desktop/mobile interaction checks pass without page errors. Initial priority triage preserves feature progress/status and explicitly does not claim runtime verification. Signed-in hosted owner interaction remains pending; this feature does not schedule or launch an AI. See docs/roadmap/AI_CHECKER_README.md.

# 2026-10-25 — Unified Inbox Teal branding

- [VERIFIED controlled UI] Applied the owner-selected Teal Inbox artwork to Inbox favicon/ICO, Apple touch icon, installable PWA icons, login and navigation branding, and the Admin V2 Channel / Inbox menu. Versioned asset filenames and a new Inbox-only cache version refresh the artwork; legacy icon.svg embeds the same image. Actual built Inbox desktop/mobile light/dark, local-session navigation/theme and isolated real Sidebar click checks pass without page errors; favicon/manifest images are readable and byte-identical to packaged assets. Root/Inbox builds, Inbox typecheck and source guard pass. Hosted publication and installed-device icon refresh remain separate checks. See docs/UNIFIED_INBOX_HOSTING.md.


# 2026-10-25 — Task Workspace compact list

- [VERIFIED] Hide Detail / readiness and PIC from the Task Workspace list and reclaim their table width. The panel retains both controls. Actual desktop/mobile rendering, remaining column alignment/toggle, copy, sorting, refresh and panel interactions pass without application errors or source mutations. Build/typecheck pass; hosted release evidence is recorded in the release PR. See docs/TASK_WORKSPACE.md.

# 2026-10-25 — Task Workspace status order and field actions

- [VERIFIED] Task Workspace uses the owner's fixed ClickUp group/picker order and remembers its existing due/latest sort choice. Table custom fields gain exact-value copy controls; phone values in table and panel link through the native WhatsApp URI. Actual desktop/mobile, light/dark, refresh/reload, clipboard and no-mutation checks pass; native WhatsApp launch remains unexercised. Other views and backend contracts are unchanged. See docs/TASK_WORKSPACE.md; hosted release evidence is recorded in the release PR.

# 2026-10-25 — Daily Business Report visual dashboard

- [VERIFIED controlled UI] Replaced the text-first web report with four primary KPIs, an interactive daily sales/order trend, channel donut with MTD/day selection, like-for-like comparison/forecast bars, known cost bars, coverage ring and operational attention counts. Charts drill into a searchable, paginated order table with filtered CSV export. WhatsApp history is a separate tab and automation settings collapse below the analysis; sender, scheduler and snapshot calculations are unchanged. Exact saved-snapshot trend/channel totals and null-value coverage checks pass. Actual page with the Admin shell passes desktop 1580×1080 and mobile 390×844 chart toggle, keyboard/day/channel drill-down, paging and controlled settings save without page errors, KPI clipping or document overflow. Builds and source guard pass. Hosted authenticated owner interaction remains unexercised. See docs/DAILY_BUSINESS_REPORT.md.

# 2026-10-24 — Pickup kiosk landscape display

- [PRODUCTION] Removed the global portrait-only overlay that covered short landscape windows at 600 CSS pixels or less, including trusted counter laptops under Windows scaling/browser zoom. The existing pickup-kiosk URL and responsive layouts are retained. Actual full-app controlled Chromium reproduces the original overlay at 1366×600 and verifies queue, customer/search, cash dialog/cancel and unpaid handover gating at 1366×600, 1093×500, 1440×900, 390×844 and 844×390 without page errors, horizontal overflow or real service mutations. Full storefront/Inbox build, source guard and 28 existing pickup payment regressions pass. PR #129 release `edcc3b3` and production guard passed; Cloudflare Workers Build `cc5384d4-9be7-4c0a-b53d-1b59481f0ce7` deployed version `46020e00-1f4f-4d4b-bea6-d6a2b7f7a673`. Hosted `/assets/main-DvVmBUYP.css` is byte-identical to the tested build and the public kiosk queue → customer → back read-only smoke passes. Physical staff laptop remains unexercised.

# 2026-10-24 — Pickup payment receipts

- [VERIFIED controlled sender; backend deployed] Single pickup and cash/QRPay bulk receipts use current ready/collected/pending fulfillment status instead of the generic processing promise. Mixed bundles summarize every included order; status is refreshed before dispatch. Approved `pickup_payment_received_ms` covers closed chat windows, and template approval waits preserve delivery retries. Actual-handler regression tests cover 28 scenarios, read-only production order replay and exact deployed source/auth checks pass (`whatsapp-send` v30, `whatsapp-dispatch` v19). Production customer receipt delivery remains unexercised; tests send no customer messages or payment mutations. See [contract and evidence](docs/pickup-payment-receipts.md); PR #128.

# 2026-10-23 — Trusted PC Task Workspace

- [VERIFIED controlled UI; backend ACTIVE] A standalone Task Workspace URL opens the complete list and sidepanel without Admin navigation or person login. A revocable task-scoped capability and dedicated device audit identity preserve task/version/idempotency guards; normal admin JWT and browser RLS stay intact. Actual desktop/mobile no-session, original image/copy, dropdown/Complete/upload/print checks, gateway boundaries and native audit/replay rollback pass. See docs/TASK_WORKSPACE_STATION.md; hosted delivery evidence is recorded in the release PR.

# 2026-10-23 — Display original task images

- [VERIFIED] Task panel image elements now use original attachment bytes, so native right-click Copy image uses original resolution. Copy gambar reuses the displayed original without another download/API call. Actual bundled desktop/mobile checks prove original source bytes and 1200×800 displayed/clipboard pixels, no thumbnail request and unchanged panel actions. Build/typecheck pass. Hosted delivery evidence is recorded in the correction PR.

# 2026-10-23 — Task Workspace right side panel

- [PRODUCTION delivery; VERIFIED controlled UI] Task clicks retain the list beside a resizable panel with searchable live ClickUp status/review, exact-task Complete, production shortcuts, copyable fields, all original attachments and same-order AWB/reference iframe printing. Direct design POST avoids new Supabase image storage. Actual bundled Admin desktop/mobile/read-only interactions and native rollback/API guards pass; native Photoshop/physical printing and signed-in hosted provider actions remain unexercised. PR #119 / release `f31be77` passed production guard and Workers Builds; the live Admin entry serves the new asset chain. See `docs/TASK_WORKSPACE_SIDE_PANEL.md`.

# 2026-10-23

- [PRODUCTION] Inbox order/conversation sidebars add exact-task design paste/drop/upload, direct ClickUp attachment + linked comment and live status changes. Failed receipt reads preserve pending recovery; verification rate limits allow comment-only resume without duplicate uploads. This upload path stores no image in Supabase Storage/Postgres. Native rollback, 27 gateway/provider flows, actual internal-token sample file/comment readback and full desktop/mobile clipboard/recovery/permissions/themes pass. Live operational readback additionally verifies three distinct PNG uploads/linked comments and two printing transitions synchronized to both source and Inbox cache. Hosted delivery proof is recorded in the release PR. See [contract and operational evidence](docs/INBOX_CLICKUP_DESIGN.md).

- [PRODUCTION backend; VERIFIED controlled UI] Conversation header shows one compact prospect/order/task/shipping badge with exact task progress, Printing/Task Siap before shipment, repeat-purchase isolation and an expandable order/task popover. Staff can correct/reset session-scoped prospect labels; viewers stay read-only. JWT/RLS source and private canonical bridge, native rollback, actual source reads, 79 lifecycle checks and full desktop/mobile white/black flows pass. Hosted delivery evidence is recorded in the release PR. See [contract](docs/INBOX_CONVERSATION_LIFECYCLE.md).

# 2026-10-22

- [VERIFIED] QRPay Match Order candidates display their creation date and Malaysia time below the customer contact, including drafts and existing orders. Controlled desktop/mobile checks cover midnight timezone conversion, missing dates, search, selection and close, with no payment mutations; targeted TypeScript passes. Hosted production confirmation pending.

- [PRODUCTION backend; VERIFIED controlled UI] Inbox Order/Active Orders default to Segera + Belum Design, focusing overdue/today/tomorrow in Malaysia. Canonical Shopee ship-by and Decocake date-needed badges explain urgency; future preorders, missing dates and all dates remain independently available. Server counts/pages, global search, history and automatic day rollover retain category/design/channel filters. Native rollback, authenticated live reads, exact 59-row date-policy parity, 80 deadline checks and full desktop/mobile behavior pass. Hosted delivery evidence is recorded in the deadline-focus release PR. See [contract](docs/INBOX_ACTIVE_ORDERS.md#deadline-focus).

- [PRODUCTION backend; VERIFIED controlled UI] Inbox Order/Active Orders default to Belum Design using all linked ClickUp tasks across Shopee and Decocake. Printing, packing/ready-stock and complete tasks leave designer focus; waiting review and unknown mappings have separate filters, while explicit review edits re-enter design. Mixed orders remain when any task still needs design. Both bridges now project task stages and task-only marketplace/review/remap/delete events refresh the durable cache. Native rollback, 44 design-policy checks, live exact source/cache comparison and full desktop/mobile interactions pass. Hosted delivery evidence is recorded in the design-focus release PR. See [contract](docs/INBOX_ACTIVE_ORDERS.md#clickup-design-focus).

- [PRODUCTION backend; VERIFIED controlled UI] Inbox Order and Active Orders have Edible Image, Cake Topper, Acrylic, Wafer and Artpaper Gold filters with independent order counts. Mixed orders match each included material; explicit product types and material-specific listing rules avoid treating Acrylic/Edible listings as printed toppers. Category selection combines with channel/status/search and resets paging. Native 351-row rollback, 18 category checks and full rendered desktop/mobile interactions pass. Hosted delivery evidence is recorded in the category-filter release PR. See [contract](docs/INBOX_ACTIVE_ORDERS.md#product-category-filter).

- [PRODUCTION backend/hosted delivery; VERIFIED controlled UI] Inbox Active Orders/To Ship follow valid unshipped Shopee orders and unfinished ClickUp-backed Decocake work, including cash counter. Server counts/history paging replace the 300-row cap; terminal/test urgency and task-only sync/stale response cases are corrected. Live backend reconciliation, 351-row rollback, 40 policy checks and full Inbox desktop/mobile interactions pass. PR #110 / `11a2d176`, Cloudflare `1cdb4566` and production guard pass; the hosted Inbox entry and served JavaScript text fingerprint match the tested build and staff login renders without application errors. Real hosted staff actions remain unexercised. See [contract and release evidence](docs/INBOX_ACTIVE_ORDERS.md).

## 2026-10-21 — AI task and designer workspace

- [PRODUCTION backend/hosted delivery; VERIFIED controlled UI] AI Dashboard defaults to a task/set list with product and priority filters, original scoped Shopee/WhatsApp chat and copyable task/order design materials. Adds paste/private draft and explicit ClickUp status/attachment/comment controls, owner connection settings, durable duplicate/unknown-send guards and readback. Full App desktop/mobile, clipboard/media/upload/provider replay/navigation/permission checks and backend regressions pass; live migration/claim rollback/RLS and JWT deployment readback pass. No real provider writes: production ClickUp access still needs owner setup. PR #108 / 09c918f and Cloudflare d95a32ee pass builds/guards. The hosted route delivers all new desk controls and byte-identical tested CSS, and Secure Admin Login renders. Signed-in hosted staff actions remain unexercised. See docs/AI_ACTION_DASHBOARD.md.

# 2026-10-20 — Shopee order and product cards

## 2026-10-21 — AI Dashboard chat focus

- [PRODUCTION hosted delivery; VERIFIED controlled UI] Removed the “Kerja order seluruh sistem” block and its background work requests from AI Action Dashboard. The existing chat queues, search and Knowledge tab remain. Full Admin App at 1700×1000 and 390×844 verifies the block is absent, no `work` request runs and chat search/queue and Knowledge switching work without runtime errors. Admin TypeScript and full production build pass. Released in PR #107 / 97162b3; absence confirmed in hosted delivery.

## 2026-10-21 — Task design desk

- [PRODUCTION backend/hosted delivery; VERIFIED controlled UI] Task Workspace opens exact specs/SKU, copyable wording, image materials and scoped original Shopee/WhatsApp messages together. Adds real image clipboard/original download, bounded WhatsApp original-cache recovery, paste/upload, direct task links and guarded native final/QC production handoff. Full Admin desktop/mobile interactions, 57 live-source detail replays, one live original recovery/download, auth/asset/session/retry guards and builds pass. PR #106 / b77aa19, Cloudflare beffb403 and guards passed; hosted task JS matches tested code after chunk-hash normalization, CSS is exact and Secure Admin Login renders. Real staff hosted actions and external ClickUp/Marul delivery remain unexercised/unconnected. See docs/TASK_DESIGN_DESK.md.

## 2026-10-20 — Inbox product search focus

- [PRODUCTION hosted delivery; VERIFIED controlled UI] Product search keeps keyboard focus while loading/results update, so `frozen` can be typed after one click. The global composer helper respects other fields/modals while preserving new-chat/post-send focus. Twelve desktop/mobile keyboard/focus regressions and full-App desktop/mobile typing, Inbox typecheck and full build pass. PR #105 / 545b3bfc, Workers Builds 366b5b9c and guards succeeded; hosted JS/CSS are byte-identical to the tested build and the staff login gate renders. Hosted desktop/mobile typing also passes with controlled fixtures. See docs/INBOX_SHOPEE_CARDS.md.

- [PRODUCTION backend/hosted delivery; VERIFIED controlled UI] Unified Inbox adds native Shopee order cards and shop-scoped, paginated iCetak product search/cards. Explicit buyer preview, live order-owner/product-status proof, atomic card audit/history and duplicate/unknown-send guards reuse the existing sender. Actual authorized order + product sends and identical-UUID non-resend verified; desktop/mobile actual components, native rollback and existing chat tests pass. PR #104 / 9025d443 and Cloudflare aa3db808 passed CI; actual hosted Inbox JS/CSS are byte-identical to the tested build. Signed-in hosted staff actions remain unexercised. See docs/INBOX_SHOPEE_CARDS.md.

# 2026-10-20

- [PRODUCTION] Background task-detail worker persists initial order information before tasks exist and current active-task information, 30-minute rereads and admin attention for later questions/wording changes. Exact labelled multi-item notes and scoped WhatsApp phone fallback are supported. Live 72-task worker/idempotency and controlled desktop/mobile review/acknowledgement pass; existing hosted component compatibility verified; source publication owner-authorized. See docs/ORDER_DETAIL_AUTOMATION.md.

## 2026-10-20 — Simple task customer-detail rules

- [PRODUCTION backend/hosted delivery; VERIFIED controlled UI] PR #102 / fe2f500 and Cloudflare af1aa5eb pass builds/guards; new hosted labels, exact CSS and secure route confirmed. Topper name/age/custom wording, and edible/wafer/acrylic wording/image/both auto-confirm designer readiness without extra source checkbox/spec/same-design gates. Caption-free images, checkout notes and bounded exact-session pre-order chat feed the brief with provenance. Conflicts/uncertainty remain review; production final/QC remains separate. Real cross-channel cutoff/closed checks, actual gateway/model/media-context tests and desktop/mobile App verification pass. See docs/TASK_WORKSPACE.md.

## 2026-10-20 — Task readiness briefs

- [PRODUCTION backend/hosted delivery; VERIFIED controlled UI] PR #101 / 90e0208, Cloudflare 957adbae and guards pass. Task Workspace shows per-task missing fields, exact scoped chat/task/order evidence, completeness/confidence, editable product briefs, current-source admin confirmation and selected final/QC print readiness. Explicit labelled chat specifications retain item/session isolation; source/rule changes expire older confirmation. Live rollback, actual gateway/model and desktop/mobile checks pass; hosted brief labels/CSS and secure route verified. Signed-in hosted staff mutations and positive cached-image downloads remain unexercised. See docs/TASK_WORKSPACE.md.

## 2026-10-19 — Unified Inbox search

- [PRODUCTION backend/hosted delivery; VERIFIED controlled UI] PR #99 / `5ba24cf`, Worker `e74dbe42` passes Workers Builds/guards; actual hosted Inbox JS is byte-identical to the tested build and its staff login renders without page errors. Candidate-first search and indexed exact IDs return the screenshot order `2610180JM6FM25` in 35 ms versus 969 ms before (database only), retain message-only chats and normalize Malaysian phones. Authenticated SQL regressions and desktop/mobile historical chat opening, orders outside the first 300, loading/error/retry, channel filtering and obsolete-request cancellation pass. Signed-in hosted staff interaction remains unexercised. See docs/INBOX_SEARCH.md.

## 2026-10-17 — Shared storefront catalogue

- [PRODUCTION] PR #98 / `0c87db9`, Worker `70652bce` delivers owner bulk preview/configure/readiness/publish/restore and the approved customer purchase sheet with exact models, wording, custom measurements and private originals. The live shop now browses/searches 1,738 designs alongside six basic services; 266 source products remain in review. Actual desktop/mobile browse, five production categories, upload/cart/Edit and hosted bundle checks pass; real rollback tests cover pricing, QR retry/allocation, shipping, components and private files. No QA order/payment/provider send. See docs/catalog/STOREFRONT_ROLLOUT.md.

## 2026-10-16 — Glossy product purchase UI

- [PRODUCTION] Required Custom Words feedback clears immediately on valid input. PR #97 / cbed08b, Worker a7222f2e; repeated actual public-domain product, image/gallery, clipboard, custom validation, cart and Edit checks pass at mobile/desktop without order/payment creation.

- [PRODUCTION] Catalogue Cake Topper Glossy pages use small corner seller/Shopee/share icons and fixed bottom purchase actions opening a selection sheet. Happy Birthday keeps its field hidden; Custom Words opens an empty required field and preserves toggled input. Cart wording is no longer duplicated; edit, hash/path navigation and the basic-service controls pass actual customer-app desktop/mobile checks. No product publication or real order/payment/provider write. PR #96 / e9a86de and Cloudflare 0a1a3918 deployed; actual public product/mobile/desktop options, clipboard, cart and Edit smoke passed without application errors or order creation.

- [PRODUCTION] Products uses a compact Shopee-style ERP list with status-count tabs, separate Shopee/website prices, aggregate source stock, inline model rows and page selection for status checks. Live read-contract and rendered desktop/mobile search/filter/expand/Edit/pagination/error states pass; PR #95 / b6478e4 passed hosting and guard; hosted Products JS matches the tested module after normalizing imported filenames and CSS is byte-identical. Authenticated hosted session remains unexercised. See docs/catalog/IMPLEMENTATION.md.

- [PRODUCTION] Shared Shopee/website catalogue: imported 2,004 MY listings and 6,488 models with complete cover/cache images; provider reads confirmed 1,967 active / 37 unlisted. Admin Products, exact Inbox model fallback and storefront variation/cart passed rendered desktop/mobile tests. Server-authoritative order/payment price, model ownership, import preservation and outbound queue recovery passed rollback assertions. PR #94 / `370c2d3` passed hosting builds and domain guard; hosted Products/configurator code and Inbox asset match the tested release. Changed-value Shopee writes and authenticated hosted owner session have not been exercised. See docs/catalog/IMPLEMENTATION.md.

## 2026-10-16 — Standalone acrylic office display

- [PRODUCTION] `/acrylic-production/` opens a dedicated read-only cutting display without login or Admin V2 navigation. Owner-authorized public GET gateway exposes only task/display fields; original admin access remains protected. PR #93 / Worker a3d8141c passed build/deploy and actual main-domain stage/Gold/search smoke with 14 tasks. Usual ClickUp ingestion and one-minute visible-page refresh remain. This public URL is not PC/IP restricted. See docs/ACRYLIC_PRODUCTION.md.

- [VERIFIED] Admin V2 Production Acrylic separates Acrylic/Artpaper work by CF Job, stage and material colour; live 13-task read, bundled desktop/mobile filters/search/zoom/retry and active-admin gateway checks passed. Backend deployed; authenticated hosted owner flow remains unexercised. See docs/ACRYLIC_PRODUCTION.md.

## 2026-10-16 — ClickUp job

- [PRODUCTION] Outbox v41 includes existing ClickUp job label option IDs in typed custom_fields by component type; unknown custom jobs stay unmatched. Eleven controlled tests and real authenticated preview/source/auth readback pass, preserving RM/set and processed queue state. Existing TM Code forwards job; downstream job task write awaits a fresh run.

## 2026-10-16

- [PRODUCTION] ClickUp production queue v40 projects per-task MYR prices and conditional set labels; exact deployed source/auth and real single/multi-order read-only previews verified with unchanged queue/linkage. Eight controlled payload/handler/adapter tests pass. TaskMagic canvas mapping and downstream RM/set task writes remain pending owner action; see docs/taskmagic-production-price-set.md.

## 2026-10-16 — Shopee read receipts hosted delivery

- [PRODUCTION backend and hosted delivery / VERIFIED controlled frontend] PR #91, production 038d219 passed Cloudflare Workers Builds and guard. Live Inbox JS exactly matches the desktop/mobile-tested read-warning build; login smoke has no runtime errors. Provider POST/GET and corrected audit schema were verified. Authenticated next reply remains unexercised. See docs/SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-15 — Chat reply state survives fulfillment

- [PRODUCTION backend] Shopee needs_reply/unread are independent of shipped, completed and cancelled order sessions. Sessions still close at fulfillment; successful-send proof, concurrent-inbound protection, manual reply and history guards remain. The latest matched order removes Urgent priority/tag on fulfillment/cancellation and blocks later AI/manual re-addition; a newer active order remains eligible. Service-role native rollback tests cover shipped/cancelled reply retention, closed sessions, urgent removal/re-addition, newer-order protection and successful/failed/concurrent sends; 40 sender and 59 operations checks pass. Provider GET evidence restored three still-unanswered chats without sending or marking provider chats read; newer provider replies/manual completion were preserved. Terminal urgent remaining: zero. Frontend source is unchanged; hosted staff rendering has not been exercised. See docs/SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-14 — Material stock management

## 2026-10-15

- [VERIFIED controlled sender/frontend; backend deployed] Shopee reply read sync now requires matching provider readback, records supported audit fields and surfaces read/audit warnings without resending successful messages. Inbox v14 and AI bridge v12 source/auth match; live provider GET and service-role rollback audit pass. Desktop/mobile composer and success/failure/concurrent-inbound checks pass. Hosted authenticated next reply remains unexercised. See docs/SHOPEE_CHAT_DIRECT_SETUP.md.

- [VERIFIED] Unified Inbox Shopee composer offers 30 official orangutan stickers with preview and explicit send, preserved text drafts and existing authenticated/idempotent sender audit/reply guards. Real ChatArea desktop/mobile and 40 sender checks pass; Inbox sender v13 source/auth and rollback persistence verified. Hosted signed-in use pending. See docs/SHOPEE_CHAT_DIRECT_SETUP.md.

- [PRODUCTION backend and hosted delivery / VERIFIED controlled frontend] PR #89 e72a1cb / Worker 122bdd22 passed builds/guard/deploy and hosted Stock URL/bundle smoke. Add Admin V2 Stok with balances, opening counts, purchases, physical count/waste/manual usage, size rates, reusable item mappings, review and movements. Canonical orders reserve at To Ship; Shipped or successfully notified ready pickups consume once. Equal glossy/double tape, separate Burn Away sizes, artpaper gold and acrylic colour quantities are preserved. Private service-only ledger/JWT gateway, bounded cron, request receipts, cutover, rate freeze and late linking pass native rollback/auth and desktop/mobile interaction checks. Actual reserves reconcile; all 71 opening balances remain unknown and no physical production deduction is invented. Owner must enter counts, choose wafer and confirm inch/1pc rates. Hosted signed-in owner flow remains unexercised. See docs/STOCK_MANAGEMENT.md.

# 2026-10-13 — SG token delivery and bounded release polling

- [PRODUCTION backend] Verify the owner's actual SG token push and provider read readiness with a dedicated shop key. Correct the SG one-time cursor delay and stop release catch-up chasing each cron's moving endpoint. Order finance v10 now finishes catch-up and schedules six-hour polling: actual MY/SG cron persisted 17:14 MYT next runs and completed without error. Fixed pagination, seven-day bounds, simulated 90-day/six-minute convergence and actual-handler auth/delay/backoff tests pass, with 31 direct and 59 operations checks. Retain separate currency wallets and the sole external refresh producer; its next scheduled token push is still unobserved. See docs/SHOPEE_SG_TOKEN_PUSH.md and docs/SHOPEE_WEBHOOK_OPERATIONS.md.

## 2026-10-13 — Shopee product cards and received stickers

- [VERIFIED] Controlled desktop/mobile rendering with actual webhook data shows nested variation name, selected-variation price and product thumbnail. Received sticker package/ID resolves to verified Shopee CDN imagery; missing images show a readable fallback. Chat message projection now includes existing provider type/metadata, without adding list payloads, polling, API calls or backfills. Inbox typecheck/build and RM6/RM12, sticker, missing-asset, text and overflow checks pass. Hosted signed-in staff rendering remains unexercised.

## 2026-10-13 — Shopee image composer

- [VERIFIED] Controlled desktop/mobile paste → preview → Enter sends exactly one image; multipart Shopee upload/send, persisted image state, duplicate guard and read synchronization pass mocked integration checks. Inbox typecheck/build pass. Real authenticated customer delivery remains unexercised. See docs/SHOPEE_IMAGE_SEND.md.

# 2026-10-13 — Shopee SG connection and historical release recovery

- [PRODUCTION backend] Owner-authorized SG import passes signed escrow/refund reads and chat readiness; MY credential version and token timestamp are unchanged. Fix shop-scoped conversation selection before the 200-row limit in all five deployed shared callers. Requeue blocked SG jobs and repair missing Shop ID for 250707GSUE6A2Y using the successful signed MY provider read. All 42 return refund details are now available. Bounded SG release catch-up received 95 rows, applied 22 and held 73 pending canonical order identity; 21 positive releases use only the SGD wallet. Preserve release history when placed_at is missing, with a first-recorded fallback and unchanged seven-day windows/90-day start bound. 31 sender checks, 59 operations checks, exact deployed source/auth readback and real cursor rollback cases pass. No customer send/refund approval. Future SG token push still needs the actual existing AP refresh flow URL; prepared request in docs/SHOPEE_SG_TOKEN_PUSH.md.

# 2026-10-12 — Shopee webhook recovery and operations

- [PRODUCTION backend and hosted delivery / VERIFIED controlled frontend] Recover 79 failed/chat events with zero raw failures; expose previously unused notification/listing/price/promotion/penalty as audited alerts; project provider-time ship-by changes and return solutions/refund detail. Close terminal sessions without historical replay reopening reply/order context or replacing current identity, and recover both video URLs. Direct finance reads keep missing values unknown, require release proof and separate MYR/SGD wallets; history continues under bounded job/cursor limits. Admin V2 Monitor, shop-isolated Settings and richer Inbox cards pass desktop/mobile interactions, 59 operations checks, 30 sender checks, real database rollback suites, builds and exact deployed bundle readback. PR #86 release 572b65f / Worker 67c9a35a-aad6-4543-8f4c-f81f80f2dc40 passed Workers Builds and domain guard; the exact hosted Monitor URL reaches secure Admin Login with no application errors. SG credential import remains blocked pending explicit destination approval; hosted signed-in owner interaction remains unexercised. See docs/SHOPEE_WEBHOOK_OPERATIONS.md.

# 2026-10-11 — Reply Knowledge and automatic style learning

- [PRODUCTION delivery / VERIFIED controlled staff UI] AI Dashboard Knowledge manages versioned FAQ articles and channel style settings. Nineteen useful owner-reference FAQs are published; 61 unresolved articles remain drafts. Shared suggestions use published facts plus canonical runtime order evidence. Forward-only confirmed human replies learn safe style and fact-equivalent wording; generated copies/automation are excluded. Bounded batching/retry/retention and existing Inbox budgets remain. Live SQL/endpoint/auth/readback and rendered desktop/mobile/tab-idle checks pass; release 1417850 / Worker f9b8b660 passed builds/deploy/domain guard. The exact Knowledge URL reaches the secure hosted login gate and Inbox serves the expected new entry; hosted signed-in staff interaction remains unexercised. See docs/REPLY_KNOWLEDGE.md.

# 2026-10-11 — Marketplace cancellation status

- [PRODUCTION backend / VERIFIED controlled UI] CANCELLED wins same-provider-time webhook ties in canonical reconciliation. Eight real service_role rollback cases and live source/grant checks pass. Exact reported order 2610109KDDK929 now syncs to Inbox as CANCELLED / inactive through the existing worker; original history/payment and READY_TO_SHIP control preserved. Actual linked-order component desktop/mobile light/dark tests confirm Aktif absent only on cancelled card. No broad backfill or provider send; signed-in hosted staff interaction remains unexercised. See docs/MARKETPLACE_STATUS_RECONCILIATION.md.

# 2026-10-10 — Inline suggestion cost control

- [PRODUCTION] Unified Inbox removes periodic/expiry/global-order suggestion refresh, reuses bounded account-scoped fresh cache, serializes requests and backs off failures/429. Gateway v2 enforces shared 120/hour, 1000/MYT day and 30s/chat claims before chat/canonical reads. Real SQL rollback limit/reset/retention/grant tests, exact gateway/auth readback, 10-minute zero-request idle test, scoped orders/cache/debounce/backoff/stale-chat tests, composer/theme/mobile QA and builds pass. Release b343a80 / Worker f33edf17 served the exact tested Inbox JS; Workers Builds and domain guard pass. No customer/order/provider writes; only bounded counters. Hosted authenticated staff interaction remains unexercised; see docs/INBOX_REPLY_SUGGESTIONS.md.

# 2026-10-10

- [PRODUCTION] Draft customer phone now links to the registered WhatsApp app; the second line shows its full wa.me URL in list/card/details. Controlled desktop/mobile click and keyboard destinations, fallbacks and builds pass; PR #84 e071d40 / Worker 59fd3959 hosted JS/CSS and deployment guard checks pass. Native Windows WhatsApp launch and signed-in hosted owner interaction remain unexercised.

# 2026-10-10 — Shopee reply state

- [PRODUCTION backend] Successful Shopee replies from Inbox and AI Dashboard now automatically resolve Perlu Balas, with an atomic guard retaining newer customer messages. Failed/unknown sends retain reply status; sent request replay repairs state without another send. Private migration, exact deployed source/auth readback, 30 sender checks and real SQL rollback coverage pass. Screenshot chat repaired without resending; existing frontend reload retained. Hosted staff rendering remains unexercised. See docs/SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-10 — WhatsApp API outbound Inbox logging

- [PRODUCTION backend] Successful Order WhatsApp API sends now mirror saved text/time/provider IDs to Unified Inbox independently of app echo. Audit registration fails closed; private log endpoint deduplicates identity and message IDs; dispatcher retries only logging. Source/auth readback, real SQL rollback and sender failure/idempotency/opt-out checks pass. Three user-reported notification records recovered once and synced through the live API/cron without resending customer messages or changing the later reply/unread state. External provider callers remain outside this sender scope; see docs/WHATSAPP_API_INBOX_SYNC.md.

# 2026-10-10 — Shopee token push simplification

- [PRODUCTION backend] Token rotation accepts three fields without dates, records receipt time and preserves retries; unknown expiry uses provider read before any send claim. Applied private RPC and four deployed functions verified by live rollback tests/source/auth readback and 28 integration checks; no real messages/token/ClickUp mutations. Settings sample updated; owner rendered automation retry remains pending.

# 2026-10-10 — Shopee direct configuration backend

- [PRODUCTION backend] Owner-only Shopee settings gateway, private versioned config RPC and dedicated hashed-key token rotation endpoint deployed and smoke-checked. Identical rotation retries are idempotent; stale/conflicting/wrong-shop/revoked-key input is rejected. Inbox/Dashboard sender retains the shared ledger and adds shop/expiry/read-check guards. Exact five-function source/auth readback, 20 integration checks, six provider-result tests, SQL rollback tests and live sanitized bridge/anonymous rejection checks pass; advisor counts unchanged. Configuration is empty, no customer sends or ClickUp writes. Settings frontend/provider outcome verification remains pending owner login and credential entry; see docs/SHOPEE_CHAT_DIRECT_SETUP.md.

# 2026-10-09

- [PRODUCTION] Draft list/card exposes cancellation/Reopen history, auto system/manual admin/unknown source filter and current actor/time. Existing audit survives Reopen; service-only sanitized read RPC and finance-admin v35 verified with real rollback cancellation/reopen/recancel, privacy/paging/filter tests and desktop/mobile rendered workflows. PR #82 release 9e55979 deployed; hosted asset history/filter/API/CSS checks and Workers Builds/guard pass. Authenticated hosted owner interaction remains unexercised.

## 2026-10-09

- [PRODUCTION delivery / VERIFIED controlled UI] Draft Orders adds default list and graph views with MYT Day/Week/Month, complete server-filtered sent/paid-closed/cancelled percentages, cancelled-reason drilldown, time trend and source conversion. Converted unpaid orders remain separate. Migration 20261009080630 and finance-admin v34 installed; 26 read-only production cohorts/pagination, Edge auth/filter replay and desktop/mobile App/component interactions pass. PR #81 release `861f222` passed Workers Builds/guard; hosted root/admin asset chain contains the new controls/CSS. Authenticated hosted owner interaction remains unexercised. See docs/DRAFT_LIST_ANALYTICS.md.

- [PRODUCTION] Paid Shopee exact-phone matches now cancel one recent unpaid customer-linked prepaid quotation with customer_order_shopee and its Shopee Order ID. Follow-ups/payment sessions stop; ambiguous matches require admin review; paid/receipt-linked drafts and stale checkout are protected. Sixteen real-trigger service_role production rollback tests and Edge source/auth readback pass. PR #80 release `a7fe77c` passed Workers Builds/guard; exact hosted cancellation HTML passes controlled desktop/mobile rendering without checkout or mutation POST. Admin V2 controlled interactions pass; authenticated hosted owner interaction remains unexercised. See docs/SHOPEE_DRAFT_AUTOCANCEL.md.

## 2026-10-07

- [PRODUCTION] Cash at Counter draft actions now persist matching draft/order WhatsApp choices: Send Link defaults ON, including payment/ready pickup notifications; Confirm Pickup Order and explicit opt-out are OFF even when an old draft flag is ON. Installed production RPC rollback, Edge handler retry/queue regressions, source readback, hosted HTML equality and desktop/mobile hosted review interaction pass. Existing send guards remain; no historical replay or customer messages from QA. See docs/CASH_DRAFT_WHATSAPP.md.

- [PRODUCTION] Direct customer checkout now saves WhatsApp consent before notification processing. Existing order-created/payment-received queues generate once for opted-in orders; OFF, retries and non-customer flows remain guarded. Actual live RPC/trigger rollback tests pass; no historical replay or provider messages were sent by tests. See docs/DIRECT_CHECKOUT_WHATSAPP.md.

- [VERIFIED] Sales SKU category buttons filter ranking, KPI totals, trends, SKU drilldown and CSV through the existing catalogue/title mapping; unclassified items use Lain-lain. Live category totals reconcile and full-order profit allocation is preserved. Desktop/mobile interaction, gateway permissions, admin and full production builds pass; hosted owner confirmation pending.

## 2026-10-05 — [VERIFIED] Shopee and WhatsApp order detail evidence

Explicit known Order IDs now create idempotent WhatsApp evidence links and feed the shared scoped detail evaluator/Focus model alongside Shopee sessions. Selected artwork captions fill single-image item requirements; order screenshots/receipts/history and conflicting/multi-item evidence remain guarded. Real 261004R0RYQ2R7 source reads and actual handler replay resolve Detail lengkap 1/1 / Ready design. Backend deployed with private grants/auth retained; 55 recent active-order reference links recovered. Regression, rollback boundary/retry/trigger tests, source readback, component server render, typecheck and full build pass. Hosted owner/browser interaction remains unverified due to failed Chromium download. No outgoing messages or canonical order/task/payment mutations. See docs/ORDER_DETAIL_COLLECTION.md.

## 2026-10-04 — [VERIFIED] Admin loading and Customer Focus timeout

Fixes the observed Inbox statement timeout with bounded indexed chat batches, exact-key order-detail snapshots and shared overlapping gateway reads. Preserves full coverage, ordering, revisions and private auth; incomplete batches fail explicitly. Marketplace reuses completed detail scans for detail-only filters and skips hidden-tab polling. Focus prevents overlapping refresh and shows backend reasons. Finance keeps same-scope values during refresh with stale-error labels; Dashboard avoids its duplicate initial margin read. Live equivalent-result/private-grant tests, deployed full-coverage smoke and real desktop/mobile Admin tests pass; one authenticated focus read took 4.649 seconds versus earlier 8–18 seconds. Hosted owner interaction remains pending. See docs/ADMIN_READ_PERFORMANCE.md.

## 2026-10-04 — [VERIFIED] Paid sales and cancelled follow-up view

Command Center GMV and Sales Channel sales exclude unpaid, partial and cancelled orders. Receipt evidence takes precedence over recorded Paid status; refund/void safeguards remain. Pending balances and original cancelled records are retained. Dashboard links to the date-scoped cancelled Finance view for manual follow-up; no messages or duplicate orders are created. Live rollback tests and actual App desktop/mobile with live read-only reports pass without runtime errors. Hosted owner interaction remains pending.

## 2026-10-04 — [VERIFIED] Finance card sales, fee and cost breakdowns

Target month/today/channel and Untung Order cards show server-aggregated sales, fees, courier, adjustments, nett and material/extra costs. Gross GMV and eligible contribution have explicit labels; remainder/daily goal show formulas. Same headline cohorts, missing-data handling and private grants checked live; real read-only reports rendered in desktop/mobile Admin App with no runtime errors. Hosted owner confirmation pending.

## 2026-10-04 — [VERIFIED] Real order contribution targets

- [VERIFIED] Marketplace Orders opens with To Ship by default; explicit valid status links and manual All selection remain available. Rendered initial RPC/tab, invalid-link fallback and All/To Ship interactions pass; Admin build passes.

Adds Target & Baki to Admin V2 Dashboard and Finance → Target & Margin. Shopee uses net release/escrow after fees; direct uses customer receipt less courier, material and extra costs. Actual AWB charges replace courier estimates; missing data, receipt evidence and actual/estimated costs remain explicit. Includes overhead/owner-income goals, Saturday–Thursday workdays/holidays, dynamic remaining daily target, per-order direct cost review, filters and existing Shopee detail. Live rollback financial/audit/access tests, gateway auth tests, rendered real App desktop/mobile and live-report checks pass; existing profit/channel regressions pass. Finance v32 keeps JWT and owner gates. Hosted authenticated-owner interaction remains pending. See docs/CONTRIBUTION_TARGETS.md.

## 2026-10-04 — [VERIFIED] Trusted webhook phone reconciles Shopee/WhatsApp CRM masters

Exact-order authenticated phone mappings now use both primary phone and verified inbound WhatsApp identifiers. Service-only atomic reconciliation prefers the WhatsApp owner, merges through the existing CRM contract and fixes ClickUp staging references; invalid/order-mismatch/different/competing verified phones stay review cases. CSV/reference-free mappings cannot auto-merge. Real ingest handler fixtures and live rolled-back exact-order/guard/retry tests pass; v5 source/token-auth readback matches. Owner-authorized 261004Q6YDX95C merge persists with identity matched; audited WhatsApp order interval and supplied wording are saved, final artwork remains unselected. See crm-identity-ingest/README.md.

## 2026-10-04 — [VERIFIED] Marketplace order detail filters

Adds a detail filter beside Marketplace search: complete, missing, review, follow-up due, waiting, detail deadline, ready design and production lock. Intersects existing search/platform/shipping filters, evaluates every matching source page before 50-row result pagination and shows scan progress/exact matched total. Uses existing authenticated reads, sequence guards and nonoverlapping refresh; failures have retry and are never classified as missing. Real rendered 123-order/three-source-batch checks prove late-page matches, pagination, search/status intersection, empty/retry and desktop/mobile without runtime errors. Admin typecheck and production build pass. Hosted owner interaction remains pending. See ORDER_DETAIL_COLLECTION.md.

## 2026-10-04 — [VERIFIED] Recognize complete ClickUp custom wording

Corrects false missing name/age for completed topper tasks with supplied Customize Name. Recognizes inline name/age and full birthday wording; exact assigned confirmed/production task text can satisfy inferred wording without overriding explicit staff requirements. Regression and rendered real gateway/list/panel checks pass for MOHAMMAD ARYAN (6 TAHUN), Olivia's 2nd Birthday and Captain TIYEN turns 9. Empty fields, quantities, conflicts and production locks retain their guards. admin-ai-dashboard v15 source readback matches and retains JWT; no task/provider writes. See docs/ORDER_DETAIL_COLLECTION.md.

## 2026-10-04 — [VERIFIED] Recognize checkout topper wording and ClickUp checkbox values

Fixes a user-reported false missing-detail case: explicit wording on topper notes now populate wording and supersede title-only name/age inference; matching ClickUp text is normalized without false conflict. String/boolean confirmed values render accurately as ClickUp facts. Exact live order data and real desktop/mobile panel confirm complete 1/1 without age, confirmed Ya and retained production lock; ambiguity/explicit-rule guards remain. admin-ai-dashboard v14 retains JWT; no task/provider writes. Hosted authenticated owner refresh pending. See docs/ORDER_DETAIL_COLLECTION.md.

## 2026-10-04 — [VERIFIED] Per-order detail and linked chat sessions

Marketplace and Customer Focus lists share per-item completeness and a Detail / session panel. Reads exact ClickUp custom fields, distinguishes internal/task/chat links, binds same-identity WA/Shopee scopes, records explicit deadline/manual follow-up and protects quantities, changed item facts, conflicts and production locks. Actual handler/rendered desktop/mobile and live rollback audit tests pass; service-only read RPCs, JWT dashboard and custom-token bridge preserve access. Marketplace refreshes scoped detail/task facts every 60 seconds; the rendered fresh-task polling check passes. Initial release 9ebd080 passed Workers Builds/source guard and served asset smoke. No automated Shopee sends/default or ClickUp writeback: adapters are not connected. Hosted authenticated owner saves remain pending. See docs/ORDER_DETAIL_COLLECTION.md.

## 2026-10-04 — [VERIFIED] Customer Focus manual and bulk actions

Adds Dah balas, ✓ Selesai, Design siap and checkbox bulk actions with optional remarks, completed review, Undo/reopen and explicit partial failure/retry. External-reply marks are conversation-scoped; they preserve unfinished design. New chat reopens reply work, while actual task changes invalidate design observations. Real gateway/model/component desktop/mobile checks, auth/stale/idempotency guards and live rolled-back save/audit tests pass; no retained QA state or business mutation. admin-ai-dashboard v11 keeps JWT/admin gates and the existing private save RPC. Hosted authenticated-owner save confirmation remains pending. See docs/CUSTOMER_FOCUS.md.

## 2026-10-04 — [VERIFIED] Customer Focus inline shortcuts

Adds WhatsApp app / wa.me buttons, source Shopee username and small copy controls for order IDs, phone, related references and tracking. Compact source and Pos/Pickup badges stay in the pinned customer column. Real desktop/mobile component, clipboard, link, search and navigation checks pass; Admin type/build checks pass. Hosted authenticated-owner interaction remains pending. No backend or priority changes. See docs/CUSTOMER_FOCUS.md.

## 2026-10-04 — [VERIFIED] Customer Focus daily scope

Corrects the owner's reported ranking failure: July COMPLETED orders and old chat/deadline combinations no longer dominate daily focus. Full actual-data comparison reduces 1,813 to 126 daily rows with zero July focus rows; current chat/paid, future work, pickup and historical filters remain accessible. Real desktop/mobile component tests, regressions, Admin type/build checks pass; admin-ai-dashboard v10 source/auth readback verified. Hosted authenticated owner confirmation remains pending. See docs/CUSTOMER_FOCUS.md.

## 2026-10-04 — [VERIFIED] Shopee / Deco Sales Channel comparison

Finance → Sales Channel compares known MYR goods sales, percentage, trend, average order, contribution completeness, receipt/pending evidence, fees/refunds/shipping losses, repeat customers, fulfillment timing and top products. Scoped order filters/CSV and existing detail routes retain owner Finance access. Live SQL and controlled desktop/mobile checks pass; hosting smoke pending. See docs/SALES_CHANNEL.md.

- [PRODUCTION] Admin prepaid/chat draft review notifications now use the idempotent WhatsApp notification queue instead of an unlogged direct WasapFlow call. Provider failures are persisted with bounded retries, a minute scheduler dispatches delayed retries, successful delivery updates `admin_link_sent_at`, and an audit event is recorded. Production smoke recovered all four missed evening drafts exactly once: four queue rows sent, four draft timestamps set and four audit events recorded.\n\n# Changelog

## 2026-10-03 — Sales SKU analytics

- [VERIFIED] Finance → Sales SKU adds rolling day/week/month/quarter/half-year/year/all/custom periods, top-SKU bars, net-unit/sales/order/allocated-profit ranking, search, CSV and SKU trend/order drilldown. Latest Excel rows take precedence over normalized webhook items without duplicate counting; returns, cancelled/unpaid exclusions, currency/shop scope and incomplete contribution are explicit. Live reports reconcile all seven periods and selected-SKU detail; actual Admin desktop/mobile tests and existing finance regressions pass. Read-only private RPC migration is applied and finance-admin v30 preserves JWT/owner access. Hosted authenticated owner smoke remains separate; see `docs/SALES_SKU.md`.

## 2026-10-03 — Shopee order contribution and material settings

- [VERIFIED] Finance → Untung Order separates released/escrow income and actual/estimated contribution, exposes per-item material and extra order costs, flags incomplete data, and shows owner-only Nett/Untung in Marketplace Orders. Separate Settings → Modal Bahan holds four initial percentages and optional SKU/unit costs with frozen historical versions. Live service-role rollback tests prove release/zero/fee/currency/cost/version/trigger/permission behavior; gateway auth tests and rendered desktop/mobile workflows pass, with no app runtime errors. finance-admin v28 is deployed with JWT verification preserved. Frontend release `534d2c9` passed Workers Builds/guard and the live JavaScript asset contains the new UI/actions. Authenticated hosted-owner smoke remains unverified; see `docs/ORDER_PROFIT.md`.

## 2026-10-02 — Unified Inbox on shop Cloudflare hosting

- [PRODUCTION] Unified Inbox is served at `shop.decocake.my/inbox/` with isolated assets, dependencies, PWA scope/cache and its existing Inbox Supabase backend. Release `9b35249` passed Workers Builds/guard; production browser verified the staff login page, `/inbox` redirect and storefront catalogue-to-product navigation. All 79 original storefront build files remained byte-identical except the intentional service-worker isolation change. Authenticated Inbox workflows remain untested; no messages, orders or backend data were changed. See `docs/UNIFIED_INBOX_HOSTING.md`.

## 2026-10-01 — SPX tracking suffix recovery

- [PRODUCTION] Tracking-link and courier recognition accept ParcelDaily SPX numbers ending in `A` as well as existing numeric `MY` numbers, preserving the complete provider number. Live migration `20261001095802_spx_tracking_suffix` applied; 11 valid/invalid/courier regression cases passed. Five first-scan notifications blocked today were recovered through the existing guarded queue: all five reached `sent` at 17:58 MYT with one attempt and a provider message ID each. A rollback retry test retained exactly five queue rows. No master/per-order controls, historical migration files, or sent/cancelled notification policies were changed.

## 2026-10-01 — Operational order work read model

- [VERIFIED] Private ClickUp projection links legacy Order SN / explicit Webapp IDs and preserves separate set progress. Global order work reads current order/payment/shipment/task state independently of chat review. Printing/completion retire earlier work; shipment movement retires postage work; new review corrections remain actionable. Live SQL grants/mapping, rollback lifecycle and actual gateway controlled-response tests passed; v7 sources read back after deploy. Rendered frontend and first scheduled provider backup remain pending; this entry does not claim UI verification.


## 2026-09-27 — AWB reference preview

- [PRODUCTION] AWB sheets now use a 4×4 grid (16 tasks per A4). Customize Name is projected from raw ClickUp custom fields and shown below each task title with wrapping; blank values are omitted. Existing rows were backfilled for this field. Production browser verified order 260924U9ED78FC with both customization texts and all 1 + 2 direct ClickUp images. Build and image-selection checks pass. Physical printer and multi-sheet output remain unverified.

- [PRODUCTION] Public `?awbpreview=<custom-field-order-id>` page groups ClickUp tasks into A4 sheets with one A6 quadrant per task, wrapped titles and all images from the latest image comment. Private indexed projection updates from raw task events; endpoint exposes print fields only. Browser-verified on shop.decocake.my: 260924U9ED78FC shows two tasks with 1 + 2 images; IC260922-7118 shows one missing preview and one round image; Refresh reloads and Print becomes enabled after images load. Physical printer output, mobile viewport and multi-sheet print output not verified. Build and image-selection regression checks pass.

- [PRODUCTION] WhatsApp 24-hour windows are monotonic when delayed WasapFlow events arrive: old customer messages can no longer overwrite newer session timestamps, existing stale conversations were backfilled, and `check-24h-window` independently selects the newest inbound/customer timestamp. Production verification reduced stale window rows from 48 to 0, false-closed active conversations from 2 to 0, and returned `can_send_freeform=true` for customer `60126253704` until 23 Sep 2026 10:51 MYT.

- [PRODUCTION] AI Dashboard now classifies the newest actionable customer request, shows a concise case brief (request, confirmed facts, missing checks and next action), and requires an explicit admin/session-bound order confirmation before order/payment/shipping facts are used. Added guarded shortcuts to the existing Draft Orders, Create Order and canonical order/marketplace views; no draft, payment, order status or customer message is created automatically. Production browser, gateway guards, build/type checks and rolled-back SQL idempotency/security tests passed.

- [PRODUCTION] Admin V2 AI Dashboard now defaults to an inline conversation workspace with expand, Card/List alternatives, per-customer order-stage filters and two WhatsApp links prefilled from the edited reply. Authenticated desktop smoke verified real To Ship/Completed filtering, AI panel, encoded multiline prefill and unsaved-switch warning. Added qualitative confidence evidence and a separate audited conversation-feedback/SOP approval dataset; SQL rollback tests and gateway guard tests passed. Model retraining/auto-send remain off; browser training submission and mobile QA remain unverified. See `docs/AI_ACTION_DASHBOARD.md`.

- [PRODUCTION] AI Dashboard conversation workspace now provides a customer rail, readable WhatsApp/Shopee timeline, date/session markers, chat search and sender/attachment filters, image preview, message copy and quoted notes, alongside Order & CRM and Semakan AI tabs. Verified in authenticated production Browser at 1363×936: real conversations, image load, search/filter results, order/payment context, exact order-ID clipboard copy, and unsaved customer-switch protection. No customer send or review mutation was submitted; mobile device validation remains pending.

- [PRODUCTION] Draft-to-order conversion now preserves a saved CRM `customer.address_id` when creating the canonical order, preventing duplicate-address unique-constraint failures caused by harmless spacing differences. Verified on production by recovering paid draft `5ef69019-b775-451b-8615-748f4c7b4a07` into order `IC260917-4487`, linking transaction `941473576Q` (RM19.50), reusing the single saved address, and queuing one idempotent ClickUp outbox event.
- [PRODUCTION] Compact punctuated Malaysian addresses (for example `No.85,Taman Irama`) are accepted across customer checkout and database guards while genuinely short addresses remain blocked; paid drafts now show a recoverable error instead of an endless spinner when order creation fails. Verified with live trigger tests, Edge Function v12, and the deployed payment page.
- [PRODUCTION] Customer checkout Confirm is atomic and retry-safe across courier/free-shipping flows; fixed PostgreSQL 42702 ambiguity, prevents duplicate payment sessions, recovers post-confirm network failures, and renders structured errors instead of `[object Object]`. Verified against the live RPC with rollback-isolated SPX/free-shipping and retry tests.
This file is reliable shared memory for meaningful production-facing or architecture-level changes. It is not intended to mirror every commit or every coding attempt.

## Status policy

Only record a change here when it has reached one of these evidence levels:

- `[VERIFIED]` — the requested outcome has been tested and observed, but final production confirmation is not yet established.
- `[PRODUCTION]` — the change is in the production source/runtime and the requested outcome has been smoke-checked successfully on production.

Do **not** record speculative fixes, code-only attempts, failed verification, or changes the user reports as still not working as completed items. Those belong in commits/PR handoff notes until they are proven.

If a previously recorded success is later disproved, correct its status/entry rather than preserving a false success record.

See `docs/VERIFICATION_PROTOCOL.md`.


## 2026-09-06 — [PRODUCTION] QRPay unmatched payments fail closed without AI drafts

- Disabled the `unmatched_payment_queue_qrpay_ai` trigger in Order System production.
- Preserved `zz_auto_reconcile_unmatched_payment`: a unique exact-amount eligible draft/order may still auto-link.
- Payments with no unique exact match now remain unmatched for manual review instead of creating a speculative AI draft from nearby WhatsApp messages.
- Production rollback smoke test confirmed an unmatched payment created no AI job and no draft, while the canonical auto-reconcile trigger remained active.

## 2026-08-30 — [PRODUCTION] Evidence-based completion and AI handoff policy

- Added the mandatory `ATTEMPTED -> VERIFIED -> PRODUCTION` work-status model for all coding agents.
- Agents may no longer claim `done`, `fixed`, `working` or `live` from a code edit/build/merge alone.
- Added outcome-specific verification rules for UI, backend, database, payments, WhatsApp, ClickUp and deployment work.
- Added explicit handling for cases where the user checks the real system and reports that a claimed change is absent or broken: the work returns to ATTEMPTED/FAILED until re-verified.
- Added a troubleshooting order for source/deploy/cache/route/runtime mismatches before repeating arbitrary patches.
- Changelog entries are now reserved for meaningful VERIFIED or PRODUCTION outcomes; failed attempts remain in Git/PR handoff history.
- Added a non-blocking PR documentation reminder so missing verification/changelog review is surfaced as a warning rather than preventing work.
- No application logic, database schema, Edge Function behavior or live business workflow is changed by this policy release.

## 2026-08-29 — [PRODUCTION] AI portability / project memory

- Added repository-level `AGENTS.md` as the mandatory entry point for coding agents.
- Added ecosystem architecture documentation covering customer app, Admin V2, Order System, Unified Inbox, ClickUp, WhatsApp, QRPay, payments and shipping.
- Recorded the two live Supabase project boundaries so agents do not modify the wrong backend.
- Recorded `production` as the live code reference and documented that `main` must not be assumed equivalent.
- Added architecture decisions for draft-first order creation, order-session boundaries, fail-closed payment matching, WhatsApp guardrails and integration ownership.
- Added a deployment/change runbook and cross-AI handoff procedure.
- No application logic, database schema or live function behavior changed in this documentation release.

## 2026-08-27 — Customer tracking display

- Production customer tracking UI improved courier label visibility.

## 2026-08-26 — QRPay and WhatsApp safety hardening

- QRPay unmatched payment reconciliation hardened to fail closed rather than force an uncertain match.
- Per-order WhatsApp opt-out behavior hardened for automatic sends.

## 2026-08-24 to 2026-08-26 — Pickup / tracking controls

- Pickup bundle receipt/review and QRPay linkage work added.
- Per-shipment/per-order automatic tracking notification controls hardened.
- SPX pickup-hold mapping preserved as in-transit behavior where intended.

## 2026-08-21 to 2026-08-22 — Session isolation, AI learning and pickup counter

- Order-session isolation and draft lifecycle boundaries introduced/hardened.
- Weekly AI learning control-center infrastructure added.
- Pickup counter bundle checkout, payment/notification and void-related backend flows added.

## 2026-08-19 to 2026-08-20 — Draft/admin and WhatsApp window operations

- Customer shop checkout/draft flows extended.
- Admin WhatsApp window monitoring added.
- Manual draft/payment flow and late QR/counter reconciliation improved.

## 2026-08-13 to 2026-08-16 — Unified draft engine and payment recovery

- Unified order sessions and draft-first lifecycle established for QRPay, chat/prepaid and pickup flows.
- Draft pricing, address validation, customer checkout and payment linking/recovery iteratively hardened.
- Shipping/payment attention paths added for operational recovery.

For exact implementation history, inspect Git commits and Supabase migration history on the relevant production system.


## 2026-09-30 — Business Command Center

- [VERIFIED backend; ATTEMPTED UI] Whole-system snapshots and audited sales tracking deployed to both Supabase projects. Live SQL, rolled-back sales lifecycle/idempotency tests, gateway role redaction and TypeScript/build checks passed. Five-view frontend implemented; visual interactions and hosting publication remain unverified. See docs/PRODUCTION_STATE.md for scope and limits.



## 2026-10-01 — SKU renderer v3

- [PRODUCTION public render/export; VERIFIED engine; ATTEMPTED authenticated editor] SKU renderer adds per-layer curve direction/strength, rotation, tracking, horizontal/vertical scale and multiple field bindings while reading legacy one-region templates. Public production smoke on YS0184 proves down-curve wording, input invalidation and a decoded 2480×3508 PNG preserving the full template. Initial setup reuses the owner's uploaded artwork and records one audited version-1 save. Controlled tests prove two inputs/three layers, both curve directions, transform bounds, auto-fit, stale-render rejection, legacy save compatibility and API guards. GitHub and Cloudflare builds pass; authenticated admin interactions and mobile QA remain unverified. See docs/RENDER_TEMPLATES_V2.md.

## 2026-10-01 — Cake Mockup sizing configurator

- [PRODUCTION public sizing preview; VERIFIED 3D and PNG downloads] `/mockup` provides scale-based round/rectangular cake preview, 1–4 independently sized tiers, edible on top/curved sides and flat acrylic on top/sides. Live public checks confirm the route, inch/cm conversion, 5-inch edible on a 6-inch cake (0.5-inch margin), side-height warnings/removal, 3-tier acrylic placement and PNG preparation with a download link. Cloudflare Workers Builds and GitHub guard pass for release `4e0c89d`. Software-rendered Chromium desktop 1536×1024/mobile 390×844 checks pass for both WebGL 3D and no-WebGL 2D, presets, upload/removal, actual decoded 1600px PNG downloads, stale download invalidation, square cakes, both route forms and mobile controls, with no runtime errors/overflow. Cloud browser has WebGL disabled; its download-event adapter times out, so hosted 3D and completed cloud-browser downloads are not independently claimed. Build, targeted TypeScript and geometry regressions pass. See `docs/CAKE_MOCKUP.md`.

## 2026-10-01 — Edible sizes, shapes and prices in Cake Mockup

- [PRODUCTION public catalogue; VERIFIED 3D and PNG downloads] `/mockup` adds 34 owner-supplied edible presets with shape-specific RM6/RM12/RM24 pricing and the round cupcake 1.8-inch RM1.20/pc, 24/A4 preset. Square and Rectangular are separate; Love renders a true clipped heart. Rectangular landscape/portrait swaps dimensions while preserving preset price. Uploads retain selected edible footprints; custom dimensions request a quote. Shape, orientation and price appear in PNG/WhatsApp summaries. Controlled WebGL/no-WebGL desktop/mobile tests pass for every preset, six rectangular orientations, alpha-mask silhouette, uploads, decoded 1600px PNG downloads, stale-export invalidation and acrylic regression; geometry/price regressions, TypeScript and build pass. Catalogue release `f2fda399` passed Cloudflare Workers Builds/GitHub guard; live public smoke verifies four shapes, shape-specific 4-inch prices, all six rectangular dimensions/orientations, cupcake price/capacity and the clipped heart preview. Cloud-browser proof uses the labelled 2D fallback; hosted 3D and completed cloud-browser downloads are not independently claimed. See `docs/CAKE_MOCKUP.md`.


## 2026-10-01 — [PRODUCTION] Native PNG renderer output for automation

- Same-project `/render-test/output.png` now returns native PNG via Bearer POST or a 30-minute signed GET; shared Canvas engine preserves configured curves/strokes/transforms and excludes guides. YS0184 accepts name/age with `{{name}} turns {{age}}`, preserving old full-phrase links.
- render-template v4 and service-only/RLS key RPCs support render-only key rotation/revocation/rate limits; admin editor includes pattern labels, output-link and key controls. Authenticated Admin interactions remain unverified.
- Release 3bb9fad passed current GitHub guard/Cloudflare build. Live signed GET decoded and visually checked at 2480×3508 (5,092,393 bytes); authenticated POST returned matching output and retry cache hit. Live missing-field/no-auth/tamper rejection and public age-edit/regenerate checks pass. Desktop public UI verified; mobile not verified.
- Activepieces Code adapter and setup guide added; controlled multipart upload/comment/retry tests pass. Not installed/tested in owner's AP and no real ClickUp post performed. Temporary QA key removed. See docs/RENDER_AUTOMATION_AP.md.


## 2026-10-03 — [PRODUCTION] Full Shopee order finance

Grouped raw finance fields/source/history, refund shipping-loss contribution retaining incurred costs, server filters/numeric sort, daily/courier charts and full CSV export. Owner-only Excel preview/import matches order/shop/currency, deduplicates and keeps webhook priority. Six real payloads reconcile; rollback accounting/import tests and desktop/mobile field/filter/export/XLSX flows pass. Backend finance-admin v29 retains JWT and permissions. Release 695285e passed Cloudflare Workers Builds and GitHub guard; published root/admin assets confirmed. Hosted owner flow unverified. See docs/ORDER_FINANCE_DETAIL.md.


## 2026-10-04 — Fokus Customer

- [FAILED LIVE LOAD; controlled checks only] Admin sidebar sortable list joins orders, active drafts, payment evidence, customer chat, per-set ClickUp progress/due/needed dates and shipment state. Prior filters/multi-sort/columns/CSV/Urus checks passed in controlled desktop/mobile, but the user's live screenshot overrides the release claim: full snapshot hit PostgREST's 8s timeout. Backend gateway v9 and private Inbox bridge v2 retain auth; hosted owner interaction/recovery remains unverified. See docs/CUSTOMER_FOCUS.md.
- [VERIFIED — backend repair] Full focus snapshot uses indexed latest-full ClickUp events/archive time and a once-built task date map. All 4,053 orders serialize in 1,120ms under the actual 8s service-role budget; normalized old/new order/task/date contents agree. Complete chats/drafts/identities and full-data focusRows succeed. No increased role/global timeout or business record/auth changes. Owner UI recovery still pending; see docs/CUSTOMER_FOCUS.md.
# 2026-10-05

- [PRODUCTION] AWB reference page adds Print AWB from the matched ClickUp tasks' latest AWB link fields, deduplicates shared PDFs and opens each document in a new tab for printing. Actual-order controlled desktop/mobile interaction and private indexed RPC checks pass; awb-preview v3 is active. PR #74 release d1b697d passed Workers Builds and source guard; production browser shows Print AWB and opens the existing PDF for task 14zbjdpktr8. See docs/AWB_PREVIEW.md.

- [PRODUCTION button/PDF flow; native popup ATTEMPTED] Print AWB now fetches the exact matched task PDF through awb-preview v4 and invokes the local PDF frame's print action without a new tab. PR #75 release 506dcf7 passed Workers Builds/guard; live hosted click verifies loading, frame/returned print call and no new tab. Original PDF bytes, task membership and bounded source retrieval checked; controlled desktop/mobile failure/retry/reference-print checks pass. The cloud browser does not expose native print dialogs, so popup contents and physical output remain unverified. See docs/AWB_PREVIEW.md.


## 2026-10-08 — [PRODUCTION] Copy AWB reference task names

Small title icons copy the original full task name and show Disalin ✓; retry/manual-copy feedback handles denied clipboard access. Copy controls and feedback are excluded from print/PDF. Exact native clipboard bytes, long/Unicode/newline titles, second-sheet task mapping, keyboard/Refresh/denial, desktop/mobile and A4 print/PDF exclusion pass in the actual controlled entry; full build and existing preview regression pass. PR #77 release a1cc728 passed Workers Builds and guard; hosted production shows the icon and success feedback on click. Cloud clipboard-read adapter does not expose native bytes; those were checked locally. See docs/AWB_PREVIEW.md.

## 2026-10-07 [PRODUCTION] — AWB preview task action buttons (unconfigured)

Added Address/Complete header actions for all preview tasks and one Finished action below each task's images, with task-scoped JSON, loading/results, retry-only-failed and private receipt deduplication. Added Admin V2 Settings AWB Preview Action Webhook URL using existing admin authorization. Controlled rendered AWB/Settings tests, backend handler and live rollback receipt tests pass; production URL intentionally unconfigured. Print/PDF excludes controls. PR #78 release `efa3db3` / Worker `7ace457e-084e-4f65-a160-adce5a14ff62` passes CI and hosted production preview smoke. AWB v5 and Settings v3 source/auth modes verified, unsigned action/auth rejection confirmed, receipts zero and original PDF proxy retained. Real owner webhook delivery and authenticated hosted Settings session remain unexercised; see AWB_PREVIEW.md.

## 2026-10-08 [PRODUCTION] — SKU copy beneath Finished in AWB preview

Added ClickUp SKU text and a copy icon beneath each task's Finished button. Exact SKU-only clipboard copying, empty omission, Refresh/keyboard/error retry, task 17, desktop/mobile and print/PDF exclusion pass in the actual rendered entry. Private read-only snapshot RPC preserves AWB lookup and existing RPC compatibility; live value, bounds and grants verified. No webhook POST on copy. PR #79 release 818130d passed Workers Builds/guard; production browser shows melody cupcake beneath Finished and confirms SKU disalin ✓. awb-preview v6 source readback and safe preview/PDF smoke pass; details in AWB_PREVIEW.md.
## 2026-10-10 — [VERIFIED] Inline Unified Inbox reply suggestions

Minimal SOP suggestion above the composer inserts editable text, preserves existing drafts and requires explicit Send. Six-second customer burst debounce, fresh canonical order/work context, 60-second expiry and stale chat/customer safeguards. Inbox staff/private cross-project endpoints deployed and smoke-tested without writes/sends; desktop/mobile light/dark actual-component interactions pass. WhatsApp expired-window Enter guard fixed. Authenticated hosted staff interaction remains unexercised. See docs/INBOX_REPLY_SUGGESTIONS.md.

## 2026-10-12

- [VERIFIED] Finance Sales SKU adds Acrylic colour filters, colour-separated rows/CSV and reconciled colour breakdown. Private owner-editable variation mappings include reset/idempotency/audit. Historical report totals, service-role rollback lifecycle/grants, gateway auth, desktop/mobile component interactions and root/admin builds verified. Backend migration and finance-admin v36 deployed. PR #85 production build/guard passed and hosted Admin V2 serves the new frontend bundle; authenticated hosted Finance interaction remains unexercised. See docs/SALES_SKU.md.
# 2026-10-19 — Task Workspace

- [PRODUCTION] Task Workspace backend and frontend delivery released in PR #100; grouped Designer/Printing/Acrylic lists and detail use existing ClickUp/iCetak/Shopee facts plus private native PIC, note, stage and file work. Live rollback guards and controlled desktop/mobile work flows are VERIFIED. Hosted route/login and CSS delivery checked; signed-in hosted use and real Storage upload/download remain unexercised. See `docs/TASK_WORKSPACE.md`.

## 2026-12-03 — OpenAI Control

- [VERIFIED] Admin V2 OpenAI Control records dated credit/topup entries, module/model sources, versioned prompt content, API usage and management notes. Private role-checked RPCs and service-only observers pass native transaction tests; actual scheduled AutoBrief calls persist successful usage/prompt records. Controlled desktop/mobile forms and prompt interactions pass. Existing acrylic costs are shown separately; dated balances and partial token estimates retain their scope. Hosted signed-in owner acceptance remains pending. See `docs/OPENAI_CONTROL.md`.
