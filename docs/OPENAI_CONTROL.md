# OpenAI Control

Status: backend production observations and controlled desktop/mobile component workflows verified; hosted signed-in owner acceptance remains separate.

Admin V2 route: `/?admin=v2&view=openai`. Navigation, lazy page and permissions live in `icetak-admin/`.

## Ownership and access

Order System owns the private `openai_control` schema: module catalogue, immutable credit observations/movements, content-addressed source/runtime prompts, API calls, exact-model rates and management notes. RLS limits reads to active owner/admin or `manage_admins`; direct client mutations are not granted. The public authenticated admin RPC checks the active database role on every request. A private mutation helper preserves actor, request UUID and duplicate/conflict behavior. Telemetry ingestion is service-only.

No OpenAI credentials are added or copied. System/developer instructions and image-generation prompts are retained; user transcripts, image files, provider output and request headers are excluded. Credentials are redacted/rejected defensively. Runtime prompts may contain customer wording and are never public.

## Credit and cost semantics

- Balance records are dated observations, not a live OpenAI billing query. The existing acrylic checkpoint is adopted with its original timestamp and provenance.
- Topup/refund/adjustment records document an already completed action; the portal does not purchase credits.
- Existing acrylic job costs and its bounded estimate are shown separately. They are not added to the new general API subtotal, which would double count overlapping work.
- Text estimates require a manually recorded exact-model rate. Cached input is charged separately. Rates are snapshotted per call; later edits do not rewrite past costs.
- Missing usage/rates and image costs remain unknown in the general log. They are not converted to zero. Official billing/usage links remain the reconciliation source.
- Ledger and notes retain all rows; the current page displays the latest 100. API logs have filters and paging; prompt inventory has paging. JSON export explicitly exports the displayed snapshot.

## Instrumented runtime

| Project | Function | Deployed observer version |
| --- | --- | --- |
| Order | clickup-order-brief | 130 |
| Order | acrylic-auto-image | 10 |
| Order | qrpay-ai-order-bridge | 36 |
| Order | order-draft-trigger | 5 |
| Order | render-template-ai | 5 |
| Order | ai-qc | 6 |
| Inbox | order-draft-trigger | 16 |

The shared observer preserves the original request, response, exceptions, model and retries. It records IDs, endpoint, actual/requested model, token usage, duration, status/error code and a prompt-content version asynchronously. It does not introduce a model call or a customer send. Free `/models` checks are excluded. Telemetry failure does not retry an OpenAI operation.

Inbox direct OpenAI calls use the existing authenticated order bridge for telemetry; bridge fallback calls are observed once in Order System. QRPay and rules-only modules which do not call OpenAI do not create fabricated provider-use entries.

Module defaults are reviewed source facts, not claims about unobserved environment overrides. The last actual model is taken from provider responses. Source prompt expressions come from reviewed live snapshots; the pinned acrylic prompt builder is included. Future runtime prompt changes create new content versions automatically. Source catalogue metadata should be refreshed during later worker releases using `scripts/openai-source-inventory.mjs`.

## Verification

- Native transactional test: authenticated snapshot, note retry dedupe, direct-write rejection, exact cached-token cost and non-admin denial; changes rolled back.
- Observer tests: original request/response identity, quota failures, original timeout identity, isolation from non-provider/free requests and image/credential exclusion.
- Existing acrylic transport tests pass unchanged.
- Actual component exercised with an isolated synthetic RPC adapter in managed Chromium at desktop and phone widths: prompts/modal, credit, note, rate, log tabs, exactly three saves, no document overflow. Screenshots inspected. Production credentials were not injected into the fixture.
- Actual scheduled AutoBrief calls persisted successful model/usage/prompt records after deployment; no paid test generation or manual customer send was triggered.
- Root storefront and Inbox builds pass. Standalone Admin TypeScript has the existing unrelated `DailyBusinessReport.tsx:62` nullable metric error; the new page introduces no additional diagnostics.
- Security advisor readback contains no `openai_control` issue. Hosted owner authentication and save acceptance remain to be observed.
