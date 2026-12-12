# AutoBrief product references and labelled wording

Order System owns `clickup-order-brief`, `clickup_order_brief_jobs` and the canonical
`marketplace_order_items` used by this workflow. Unified Inbox continues to own
chat/media evidence. This source starts from the live v40 worker, preserving its
existing authentication, scope, media, comment and field-write safeguards.

## Product context

Current order rows supply title, item/variation SKU, Shopee product/variation ID,
variation and quantity. The exact target SKU must resolve to one row. Product
title and product ID appear beside SKU in the single AutoBrief comment and are
persisted in its private job brief. Only printable customer wording enters
Customize Name. These reference fields are also sent to the existing advisory
Responses request and included in its cache signature; a title/ID change cannot
reuse analysis from the older input.

## Deterministic labelled Buyer Note

For a note such as `Theme Alpha - Sample One turns 5`, a label may be an exact
SKU, exact product ID or a complete phrase occurring in exactly one ordered
product title. The rule requires one labelled line per current order line, full
one-to-one coverage, standard glossy CN/YS SKUs, valid IDs/quantities, and a
related task for every SKU. It never assigns by array position or hardcoded
theme names. Duplicate themes/SKUs, missing coverage, instructions, conflicting
staff wording, unverified chat or a separate substantive customer reply keep
the order in review. That buyer-note rule is separate from the catalogue-backed chat rule below.

A verified match gives the exact suffix wording a rule score of 95. Existing
paid-order, 15-minute, status, missing-detail and post-confirmation guards still
apply. AI remains advisory; its confidence cannot independently confirm fields.
The worker applies only to active ORDER LIST tasks in DESIGN EDITING -TOPPER.

## Verification and release

Run `node --experimental-strip-types scripts/check-autobrief-product-context.mjs`.
This executes the real request builder and worker with controlled transports:
reordered items, title/SKU/ID labels, ambiguous/duplicate/missing labels, staff and
chat conflicts, unpaid orders, exact CF/comment/persistence, replay and auth.
Existing worker selftests and detail/readiness regressions remain applicable.

Deployment is scoped to Order System `clickup-order-brief`; preserve its existing
`verify_jwt=false` platform mode and mandatory in-code `x-order-brief-token`
validation. Never publish its runtime token. No frontend, shipping function,
database schema or notification deployment is required for this change.

## Production evidence — 2 November 2026

The product-context release is active in worker v42 (v41 behavior, normalized
source ending). Source readback matches the tested file. Authenticated runtime
status and the existing selftest pass. An owner-scoped three-item real order
produced separate correct wording, 95% deterministic confidence, Confirmed and
Ai Check; original AutoBrief comment IDs were retained. Exact ClickUp custom
fields and comment bodies were read back, alongside persisted product references.
A transient context read correctly held one item for review and a subsequent
successful read completed it. The same live AI preview, now including product
titles/IDs, independently assigned the target wording at 98%; this remains an
advisory result rather than write authority. No customer chat send, payment,
shipping change or new task was involved. Full product-card sequence matching,
multi-item chat reassignment and later media-change acceptance remain separate.


## Catalogue-backed product-card chat — 5 November 2026

The worker retains exact-session inbound `[Shopee item: ID]` references as
product evidence. It reads `product_channel_listings` by exact Shopee shop/item
identity and joins canonical `products` for title and parent SKU. The catalogue
must agree with the ordered product ID and task SKU; array position is never a
mapping key. Website publication status does not determine catalogue identity.
No catalogue records are changed.

For distinct glossy items with quantity one, a product card scopes the following
bounded name and separate age line. An explicit `Yg <unique title phrase> tulis
<wording>` selects that ordered product even before its next card. Every ordered
item must have an unambiguous wording and sibling task. Unknown cards, duplicate
identities, incomplete coverage, unsupported media, conflicts, nonempty buyer
notes, staff wording differences and unavailable/truncated/ambiguous context
remain in review. Existing paid/time/initial-status/confirmation guards remain.
This is deterministic association, not AI authority or unrestricted chat inference.

An accepted match scores 95 and persists item ID, canonical catalogue ID, title,
assignments and source messages in `product_card_rule`. Each original AutoBrief
comment shows its own card ID/title and wording proof with MYT timestamps; cards
are no longer rendered as unexplained images. Printable wording alone enters
Customize Name; Ai Check and Confirmed follow the existing verified-field path.

Verification: `node scripts/check-autobrief-product-card.mjs` executes the actual
parser, catalogue loader and worker for two distinct synthetic designs, including
provider merge of a card represented as an empty image. Catalogue/coverage,
staff/context/media guards, replay and zero-send checks pass. The same suite
passes against the live source with its initial-status lifecycle. Existing
product-context and explicit-wording regressions pass. Live v71 recovered both
owner-selected items at 95%; ClickUp API readback verified exact wording, Ai
Check, Confirmed, original comment IDs and item-specific proof. No customer send.
Concurrent live acrylic and lifecycle modules were retained unchanged; this
release's repository diff contains only the scoped glossy matching change.


## Explicit shared name and age notes — 5 November 2026

A three-line Buyer Note containing labelled name, labelled numeric age and an
explicit all-topper scope is parsed into separate printable wording and
production instruction. For example `Nama: Sample Child`, `Umur: 5`,
`Dua2 topper sama nama & umur` yields `Sample Child 5`; the scope sentence never
enters printable wording. Two/both must agree with total ordered quantity;
all/semua covers the verified glossy order. SKU/product IDs, task mapping,
quantity, context, later chat and staff-conflict guards remain mandatory.
The existing raw note copied into Customize Name may be cleaned only when it
exactly matches the source note; a different staff value remains protected.

The bounded source rule scores 95, bypassing only the generic multi-item cap.
Payment, lifecycle/initial status, time and unresolved-detail gates remain.
AI model confidence alone still cannot promote arbitrary content to confirmed.
Existing cached analysis is signature-checked against the current inputs.

Each initial brief now includes `Ringkasan bacaan & pemahaman AI / AutoBrief`:
source, product/message counts, extracted name and age where verified, shared
instruction, printable wording and confirmation/review result. Current model
summary/confidence appears when its input signature is checked that run.
`reading_summary` and `shared_name_age_rule` persist private provenance beside
full Buyer Note and existing proof, without creating another comment.

Validation command: `node scripts/check-autobrief-shared-name-age.mjs`.
The actual worker suite exercises both task outcomes, raw-note CF cleanup,
model summary display, replay/no sends, and malformed, staff/context/media,
quantity and scope guards. It also supports a deployed-source file argument
for exercising the concurrent lifecycle implementation without replacing it.

Production evidence: worker v72 source patch preserves all concurrent lifecycle
and acrylic modules. Exact selected two-task canaries complete without errors;
direct ClickUp reads verify clean shared wording, 95%, Ai Check, Confirmed and
unchanged comment IDs. Both comments contain the source/understanding summary
and current-input AI interpretation at 98%. No customer-send receipts created.


## Unlabelled custom-name chat — 6 November 2026

For one verified CUSTOM NAME glossy topper and one matching task, a plain
customer name is printable custom text without a Nama/Custom Name label. An
optional separate numeric age must follow the name in the same conversation
within 15 minutes. Real/escaped multiline messages and identical repeated names
and ages are accepted; distinct names/ages, logistics/instructions, unsupported
media, unverified scope, staff differences or multiple items remain in review.
Current-session, payment, initial-status and confirmed-task lifecycle guards stay.
The deterministic source rule scores90; no model-confidence promotion is needed.
An original Shopee order-card marker is preserved across provider merges so it
is not mistaken for an unnamed image. Name/age proof and the source understanding
summary are retained in the existing original AutoBrief comment and private job.

Actual worker tests: `node scripts/check-autobrief-bare-name.mjs` exercises name
only, separate age, lowercase, multiline, duplicate/conflict, session/media/staff,
logistics/scope, exact CF/comment outcome, no sends and baseline replay. The same
suite passes against live lifecycle source; existing card/shared-note/explicit
wording/product-context suites pass. Deployed v73 exact selected-task recovery
and ClickUp readback verify clean wording90%, Ai Check, Confirmed and original
comment identity with reading summary. Other live modules remain byte-identical.


## One name defaults across two custom sets — 7 November 2026

Owner policy: when a two-unit glossy order supplies one unambiguous name in Buyer
Note or exact-session chat, use it for both CUSTOM NAME sets unless another
instruction distinguishes the items. No explicit same-name sentence is needed.
One SKU with quantity two and two distinct custom SKUs are supported. An order
with one custom and one ready-stock item applies the text only to the custom
item; a ready-stock target cannot enter this path. Product IDs, standard glossy
SKUs, quantities, unique custom task mapping and current context are mandatory.

Buyer Note labels are decoded and cleaned for interpretation; source chat proof
retains its original text. A shared optional age is accepted, including `6y`.
Different names/ages, item-specific instructions, additional unsupported detail,
media, staff differences, unknown scope or missing mappings do not use the
assumption. Existing catalogue-specific matching remains authoritative. Current
payment, initial-status, confirmation lock and unresolved-detail guards remain.

The bounded rule scores92 and stores `two_custom_name_rule`; its instruction and
reading summary explicitly state the default assumption and its custom-item
scope. AI confidence is not used to override conflicting customer evidence.

Run `node scripts/check-autobrief-two-custom-name.mjs`: actual worker tests cover
both custom task outcomes, note/chat/labels, quantity-two, ready-stock exclusion,
conflicts/instructions/staff/context, no sends and baseline replay. The same
suite passes on live lifecycle source; prior relevant regressions also pass.

Production verification: live v74 exact-task canary recovered the only current
eligible blocked two-unit order (one custom plus one ready-stock product).
Direct ClickUp readback confirms the custom task's correct name/age92%, Ai Check,
Confirmed and stable original comment with scope summary; ready stock remains
unchanged and no customer send occurs. v75 additionally deduplicates multiline
proof by message ID; actual baseline/live tests and exact native comment cleanup
readback verify one source proof while preserving rich formatting. Two-custom
set association is proven by controlled actual-worker tests for both task paths;
no current unconfirmed two-custom order was available for a live two-task run.
Concurrent lifecycle/acrylic modules are preserved unchanged.


## AI confirmation grounded in customer evidence — 7 November 2026

Owner-authorized AI confidence >=90 can promote a low-confidence initial glossy
brief only when its input signature is checked against the current order/chat.
The current active provider order must have one CUSTOM NAME product, quantity
one and one matching task. AI needs_review must be false; target SKU must match,
all cited IDs must belong to verified inbound session evidence, and the latest
explicit customer wording message must be cited. Model wording must exactly
match that source; printable punctuation and capitalization come from customer.

Earlier punctuation-only variants do not create a semantic conflict. Different
names/ages remain held unless an explicit latest correction already scopes the
source; age conflicts, later changes, staff or buyer-note differences, unresolved
details, ambiguous/truncated/unavailable context and multi-item targets are held.
A model score alone never supplies missing authority. Payment, initial-status,
confirmation locking and post-confirmation observation remain unchanged.

The existing initial comment records AI confirmation, score, latest source time,
full proof and reading summary. Layout reference requests and requested arrival
dates are separate instructions, with arrival described as a customer request.
`ai_confirmation_rule` records provenance and `ai_mode=evidence_confirm`; other
model results remain advisory. Image links/backups and media warnings remain.

Run `node scripts/check-autobrief-ai-confirm.mjs`. Actual baseline/live worker
checks cover score/current-input/evidence/latest/SKU/name-age/staff/note/context/
quantity/later-change guards, CF/comment/instruction outcome, no sends and replay.

Production evidence: worker v76 matches the tested source and preserves all live
acrylic/lifecycle modules. Exact selected-task canary completes in evidence_confirm
mode at94%; direct ClickUp reads verify exact latest punctuation, Customize Name,
Ai Check, Confirmed, original comment identity, both existing media references
and separate layout/arrival-request instructions. No customer send receipts.
This releases initial brief confirmation, not a promise of delivery or design QC.

## Edible Image and Wafer Paper pilot

The immutable Edible and Wafer creation routes share the print brief worker.
Shopee resolves its linked ShopeeChat and a separately verified WhatsApp thread
for the order day in MYT. WhatsApp requires exact inbound order evidence, with
phone verification when the task supplies a phone. If the order number is absent
from WhatsApp chat, the phone field can match a unique verified WhatsApp
conversation for a buyer with one Shopee order that day. Same-day competing
orders require an exact order anchor. A ClickUp phone update requeues a pending
Shopee print brief and requests an exact-task run. DecoCake and pickup use the
canonical WhatsApp session, including messages from before order creation.

The worker preserves the purchased variation and resolves the requested print
size separately. Burn Away selection is bound to the catalogue layer mapping
and the customer message for that component. Each distinct order-scoped image
maps to one unit when the count matches. Unlabelled images for distinct lines of
the same Edible listing follow the Shopee line order. For one unit with several
images, the worker attaches all scoped images for admin review. For two units
with one image, the worker attaches it and asks admin to review unless the
customer explicitly requests the same artwork for both. A missing phone and
no relevant customer evidence may produce SOURCE_UNAVAILABLE. A failed file
download with a matched source needs review. The job reuses its comment and a
deterministic attachment filename on retry.

`print_preview` reads a single task without writing to ClickUp. `print_run`
uses the existing claim and lease, with an optional exact task ID. Scheduled
claims require a canonical order timestamp at or after the configured rollout.
An older comment from a different brief profile is ineligible for this writer.
After saving a `BRIEF_READY` comment and its required attachments, the worker
sets Review Customer to Ai Check when blank or at follow up1, then ticks
Confirmed. The saved confirmation starts the existing post-confirmation
message observer. AI summaries of unresolved evidence remain advisory.
The summary request includes the JSON instruction in the message input for
OpenAI JSON mode. The job records a provider HTTP status or a short response
error code when the summary fails.
Staff design and print approval use their existing workflow.

Production preview verified two separate Burn Away image links and bytes,
a direct custom print size, and a missing-source case. A controlled ClickUp
transport verified upload, clickable source links and replay deduplication.
A fresh scheduled order and production ClickUp attachment readback are pending.

### Separate WhatsApp sessions for multiple Shopee orders

The next verified Shopee order ID closes the preceding WhatsApp evidence window,
including when that ID is in an image caption. A ready brief records its last
WhatsApp message time independently of fulfillment. The next order uses that
boundary and its own exact order ID; a later worker run time cannot hide messages
already sent for the newer order. Images in the same WhatsApp conversation with
the same provider timestamp may share the caption's order scope. If the group
has multiple images for one unit, staff review the attached material.


## OpenAI confirmation for split name and age evidence — 9 November 2026

When rules leave an active, verified single custom item below the confirmation
threshold, OpenAI can confirm a labelled Buyer Note name with a separate age
message in the order chat. The current analysis must score at least 90%, identify
the correct SKU and cite the latest age evidence. If the customer repeats the
name in chat, the model must also cite a matching name message. The model's name
and age must agree with the sources. The printable text retains the customer's
age unit, for example `12 Tahun`, and omits the field labels.

Different names or ages, unresolved chat instructions, media, staff text that
differs from the note or final wording, and unverified context keep the task
in review. The original comment records the evidence and OpenAI confidence.

Worker v88 confirmed the selected live order at 98%. ClickUp readback verified
the wording, Ai Check, Confirmed and the updated original comment.
`scripts/check-autobrief-ai-confirm.mjs` covers both evidence paths on the
repository and deployed worker sources. Checkout-note and render-age checks
pass. The existing WhatsApp-session fixture fails on both the baseline and
the updated source because its mock lacks the route lookup.


## OpenAI confirmation for labelled multi-item chat — 10 November 2026

Worker v91 can confirm each SKU independently when the current OpenAI analysis
scores at least 90% and cites the matching customer message. Every custom
item must have one unique task and one labelled message with name and age.
The label may match the SKU, product ID, catalogue phrase or a unique
one-letter substitution in a substantial catalogue phrase. The validated
wording uses the customer's spelling and age phrase. Duplicate labels,
incomplete coverage, conflicting evidence, unresolved instructions and
different staff wording remain in review.

The two live tasks completed with 98% and 95%. Direct ClickUp readback
verified the wording, Ai Check, Confirmed and original proof comments.
The AI confirmation script tests both SKU matches and rejects cross-item
citations, changed names or ages, duplicate labels and ambiguous products.

## OpenAI priority for exact labelled wording — 16 November 2026

Worker v99 prioritizes current OpenAI evidence at 90% or higher when the
initial parser flags missing wording, name or design mode. The model must
agree with the exact customer wording in the evidence cited for that SKU.
A heading like `Yang utk <product>` can identify the item, and the wording
retains the greeting and age line break. Other missing requirements and genuine
conflicts still go to review.

Both tasks in a production order confirmed at 98%. ClickUp readback matched
Customize Name, Ai Check, Confirmed and the proof comments on each. The
AI confirmation check covers the heading and rejects a mismatched age or
citation, a score below 90%, and missing size.

## OpenAI confirmation from unlabelled chat — 17 November 2026

For one verified glossy custom item, a standalone customer message can be
the exact print wording without a name or wording label. Current OpenAI
analysis must score at least 90%, cite the message and match its text. The
worker saves the original spelling, punctuation and line breaks. Competing
details, media, conflicting staff wording and unresolved requirements still
need review. The AI confirmation check covers two-line wording, mismatches,
alternative wording and no-send behavior.

## OpenAI priority and delivery-only notes — 18 November 2026

OpenAI analyzes verified glossy custom orders before confirmation, including
orders the initial parser regards as clear. A single-item Buyer Note can
confirm at 90% or higher if the model selects the exact source wording.
For recognised delivery-only postscripts, Customize Name stores the print
wording and the brief records the delivery instruction separately.
Render v7 allows that verified instruction alongside the wording. Design
instructions, preview requests and existing artwork controls still require
review. Mixed output with suspected delivery prose is withheld until verified.

## OpenAI decides glossy wording — 18 November 2026

The glossy worker accepts current OpenAI decisions at 90% or higher with verified source quotes and SKU. It preserves the requested language and keeps names, ages and punctuation. The model may correct proven ordinary-word typos. Unsupported changes, failed requests and uncertain decisions stay in review. The no-details shipment default remains an operational policy.

## Exact-order note with shared chat ambiguity — 19 November 2026

An exact Shopee order note is available to OpenAI even if other active
orders make shared chat ambiguous. This path requires no scoped messages
and a complete context read. It sends the order note alone and records
order_buyer_note evidence scope. Chat-only evidence and unavailable or
truncated contexts retain their existing guards. Ambiguous follow-ups
remain blocked.

## Shared chat across mixed orders — 19 November 2026

OpenAI can allocate messages and artwork across several active orders and
mixed categories in one order. The authenticated Inbox group gateway resolves
the current order identity from external order summaries, includes only active
orders linked by the exact shop/buyer identity or normalized phone, and retrieves
a bounded customer conversation window. A group with incomplete/truncated
sources stays in review. The worker provides every active order item and task
to OpenAI, validates selected source IDs and exact text excerpts, and passes
only the target's selected evidence to its category worker.

Glossy uses the assigned evidence in its wording decision. Acrylic uses it in
the primary artwork/wording analysis. Edible and wafer use the assigned artwork,
print mode, wording and size in the existing attachment/confirmation flow.
The purchased size and item quantity remain checked before print readiness.
When several different purchased sizes match a task equally, the task needs
staff to identify its actual purchased variant before allocation can confirm it.

The brief records group_assignment with the model, source IDs, reason,
confidence, input hash and selected task ID. The group decision is reused only
when the entire group input matches. The existing confirmation lifecycle
continues to flag later customer changes for review.

Run node scripts/check-autobrief-group-context.mjs and
node scripts/check-autobrief-ai-confirm.mjs. The group regression exercises
glossy/acrylic/edible assignment across mixed orders, source quote validation,
media identity, cached replay and provider errors. Actual edible and acrylic
preview entry points are also exercised with controlled transports.

## Labels inside quoted AI evidence — 20 November 2026

OpenAI may quote a whole source line such as Nama followed by the requested
name while selecting just the name for print. Evidence comparison accepts
this removal of leading field labels on each source line. It keeps the
original quote in the audit and never rewrites the model wording. Changed
names, ages, additional greetings and unrelated source IDs remain rejected.

## Birthday age intent — 20 November 2026

For custom birthday toppers, a name together with Turn, Turns, Turning or
an age with Tahun/years old in a buyer note or relevant chat is an explicit
wording request. OpenAI assesses completeness without demanding a separate
print instruction. It retains the supplied phrase, numbers and language.
The changed input policy invalidates stale cached analysis.

## Bare birthday ages — 23 November 2026

For custom birthday toppers, buyer-supplied name plus a standalone number
is explicit name/age wording without requiring an age label or unit.
OpenAI preserves the source wording and does not add a unit or greeting.
Conflicting evidence or numbers explicitly referring to quantity, date,
order reference or size remain for review. The input revision refreshes
stale model analysis and the worker checks the quoted wording as before.

## Multiple names and physical quantity — 23 November 2026

For glossy custom birthday toppers, purchased quantity determines the
physical sets. One set with two names/ages uses both together in one design.
Two sets with two distinct names/ages use one paired name/age per set.
OpenAI preserves all printable wording and records an explicit designer
allocation instruction. This internal note does not request a customer
preview. A single shared name still applies to both sets unless instructed
otherwise. Explicit customer allocation takes precedence. The same policy
is supplied to the mixed-order allocation stage. Source signatures refresh
under the changed policy. Designer instructions continue through the normal
manual artwork path when the template needs layout review.

## Shared wording across custom designs — 23 November 2026

The glossy wording model receives the verified group assignment for its
target task/SKU, including note spans, message IDs and the assignment reason.
A single shared name/age applies to all custom-name toppers in the same
order, including different designs sharing a theme. Distinct per-item
instructions take precedence. Duplicate themes alone are not an ambiguity.
The wording cache includes allocation evidence so an outdated assignment
cannot reuse the previous model decision. Actual worker regression covers
two same-theme SKUs with one shared name/age through both model stages.


## Chat channel indicators — 3 December 2026

Glossy, acrylic and edible/wafer briefs include `chat whatsapp` and
`chat shopeechat` after the order reference. Inbound messages from the bounded
order context and verified OpenAI item allocation determine presence. Historical
messages, outbound automation and Shopee product/order metadata cards do not count. Checked empty channels show
`❌ (tiada chat)`; incomplete context shows `⏳ (belum dapat disahkan)`.

The authenticated Inbox gateway resolves a WhatsApp link from the actual matched
inbound message conversation. Provider `metadata.whatsapp_phone` supports BSUID
identities; otherwise a valid numeric WhatsApp external identity can be used.
Multiple or invalid phone identities produce no guessed link. Rich comments retain
copyable SKU/wording blocks and clickable `wa.me` links. Each job saves
`chat_status` alongside its existing evidence. No historical backfill is performed.
The authenticated `chat_preview` action reads exact glossy order context and
returns the same rich comment operations without model calls or mutations.

Verification covers both channels, each channel alone, neither, outbound/history
exclusion, unavailable context, BSUID phone resolution, invalid link rejection,
authentication, grouped acrylic and print previews and existing glossy writeback
regressions. Deployed worker v126 and Inbox gateway v16 passed a read-only exact
direct-order preview with WhatsApp presence and a clickable phone link.


## AI capitalization of ordinary wording — 3 December 2026

OpenAI capitalizes the first letter of each ordinary printable word for glossy
and edible/wafer AutoBriefs, including short words and age units. The existing
acrylic policy uses the same convention. Personal names, initials, acronyms,
brands and abbreviations retain their supplied spelling and case. Explicit
customer case instructions and lettering inside final artwork take precedence.

Glossy validates source wording without case sensitivity and retains the model
output in AutoBrief and Customize Name. The group allocator applies the style
to edible/wafer print.wording while quoting source evidence exactly. A single
print item with extracted wording uses a cached OpenAI capitalization request.
That request accepts only case changes at confidence 90 or higher. It preserves
characters, line breaks, spaces and numbers. On a failed or uncertain style
request, the original wording remains available and the brief records the reason.

The normal print worker test verifies the formatted comment, Customize Name
writeback and retained Buyer Note. Regression tests cover source validation,
explicit lowercase intent, cache reuse and invalid output/provider failures.
Live mixed-order preview verified title-cased ordinary wording and the original
names at 96% confidence. Previously confirmed briefs follow their existing
lifecycle and are not backfilled by this release.


## Superseded and duplicate wording evidence — 7 December 2026

Glossy source grounding verifies every model quote against bound inbound messages
or the exact checkout note. When OpenAI cites both an earlier note and corrected
chat, or repeats wording across sources, the verifier may use an ordered subset
of those complete validated spans to support the final model wording. With at most
six spans, this bounded check examines at most 63 subsets. It never drops words
inside a quoted span or invents wording. Name/age, source identity, current model
input, confidence, scope and protected staff-edit guards continue to apply.

The selected spans and excluded contextual spans are retained separately in the
confirmation audit. The model prompt requests final wording quotes only and uses
other evidence IDs for correction context. Cached high-confidence decisions can
be verified again without another model request. Controlled real-worker tests
cover stale-note/replacement-chat, duplicate and split quotes, invalid evidence,
changed names/ages and existing staff edits.


## Ordinary spelling verification — 12 December 2026

Glossy wording that fails exact grounding solely because of small letter-only
word edits can request an independent OpenAI spelling assessment. This extends
the legacy typo exceptions without enumerating every misspelling. The verifier
receives the exact note, bound messages, selected source spans and proposed
changes, and approves only unambiguous ordinary-word corrections in the same
language/meaning at confidence 90 or higher. It must preserve personal names,
initials, brands, abbreviations, ages, dates and customer exact-spelling intent.

Word count and unchanged tokens stay fixed; number, symbol, word insertion or
deletion changes cannot use this path. Each lexical edit is bounded to at most
three character edits and one third of word length (rounded up). The full source
quotes still need to pass order-scoped grounding. Source and output must match
the saved verification receipt exactly. The existing primary decision confidence,
SKU, session, unpaid-order and staff-edit guards remain active.

Successful and rejected checks are cached against the complete current context,
source and output; failed checks retry after five minutes. The job stores the
receipt in AI analysis and successful confirmation audit. No new spelling call
is made for unchanged wording or existing exact/legacy-typo matches. Tests cover
English/Malay ordinary spelling, protected name rejection, number/date/symbol
changes, additions, provider errors, confidence and cache invalidation, plus the
actual glossy Customize Name/Confirmed/comment writeback.
