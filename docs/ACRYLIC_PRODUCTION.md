# Acrylic & Artpaper production

Status: hosted delivery PRODUCTION / controlled Admin V2 VERIFIED; authenticated hosted owner interaction remains unexercised.

Route: `https://shop.decocake.my/?admin=v2&view=acrylic-production`.
Sidebar: **Production Acrylic**. Existing admin login and owner / view_orders / approve_production access required.

## Operator flow

Default: **Acrylic → Sedia cut**. Material buttons separate Acrylic and Artpaper; colour buttons filter task cards for the material currently loaded. Review and Menunggu design show upcoming work; Semua peringkat combines the three. Each card retains its actual ClickUp Task ID, original task title, order reference, set, colour, size, quantity and due date. Different tasks sharing an Order ID are never collapsed. Search matches title, order, SKU, size and set. Design buttons open a keyboard-accessible zoom dialog and an explicit original image link.

Only CF **job** selections `Acrylic cake topper` and `Artpaper` qualify. Ordinary Cake topper, Edible and Wafer jobs are excluded even at Cake Topper - Printing. Active statuses are `acrylic`, `artpaper`, `review` and `cake topper - printing`; other statuses disappear on the next read. Dual-material jobs appear under Semua material with a review warning.

The authenticated Admin page now supports direct ClickUp production actions (see below). Stock remains controlled by canonical fulfillment events.

Cards show **Nota Produksi** below the design when a ClickUp comment contains `#NOTA`, regardless of capitalization. The card shows the newest tagged comment and checks older comment pages when needed. **Lihat semua komen** still opens the task's comment history. **Refresh** also rereads comments for cards that have loaded them. The note and comment history use the existing Admin session or scoped office link.

## Existing raw data path

Existing ClickUp task-update ingestion → `clickup_webhook_events` / `ai_clickup_work_snapshots` and `clickup_awb_preview_tasks` → service-only SECURITY INVOKER `icetak_acrylic_production_snapshot()` → JWT + active-admin checked `acrylic-production` → Admin V2.

The SQL read uses indexed latest complete per-task snapshots to resolve job options by ID/orderindex, task SKU, optional colour/size/quantity fields and due date. Existing work snapshots supply current status/title/order/set. Deleted tasks are suppressed. The existing image projection/helper supplies every current image from the latest captured image-bearing comment, or the latest image attachment. Only approved HTTPS ClickUp image URLs are returned; deleted images are suppressed. Missing images are explicitly shown, never replaced by a marketplace product thumbnail. Upstream must deliver the complete Get Task snapshot and image-comment history as usual; opening this page does not call ClickUp or reconstruct absent history.

A read-only exact-component/marketplace-item fallback supplies canonical order evidence without exposing customer/contact/payment data. Raw ClickUp colour is resolved in priority order: explicit colour field, task title, task SKU. Compound names (Rose Gold, Gold Glitter, Mirror Pink, Light Blue etc.) are matched before simple colours. Multiple colours remain unknown. Only unambiguous order evidence may fill missing colour. Unknown values are never defaulted to Gold. The source is available in the colour tooltip. This projection does not apply Finance SKU override writes or change order facts.

Size/quantity use explicit fields, then task title/SKU and exact item evidence. Missing or conflicting material/colour/size/quantity displays a **Semak sebelum cut** warning. Task title is a work summary, not inferred customer wording.

At most 500 qualifying tasks are returned, with a visible truncation warning if exceeded. No historical backfill, new trigger or scheduled backend job is introduced. Auto refresh is every 60 seconds only while the page is visible, with one request at a time; manual Refresh is available. A failed refresh retains previous cards with a stale-data warning and retry. The UI updates after the usual webhook arrives.

## Verification — 16 October 2026

- Real read returned 13 qualifying tasks: one Cake Topper - Printing, one Review, eleven Acrylic; all current colours Gold. Duplicate order references retain distinct Task IDs. The older Silver task lacks the required job selection and is excluded.
- Source projection, image availability and service-only grants queried live. No current production/review example has a captured image URL; placeholders are expected until upstream supplies the artwork. Snapshot measured approximately 41ms at this cohort size.
- `acrylic-production` v2 ACTIVE with verify_jwt=true. Three-file source/auth readback matches exactly; real anonymous POST is rejected 401. Controlled actual-handler tests prove valid owner/staff, inactive/nonstaff rejection and permission checks; hosted signed-in user request remains unexercised.
- Actual bundled Admin V2 App rendered with live read DTOs and controlled API responses in Chromium 153, desktop 1440×1100 / mobile 390×844. Default stage/counts, stage/material/colour filters, search, duplicate task preservation, compound/unknown colour cases, image zoom/Escape, failed-refresh stale cards and recovery passed. No page errors or mobile overflow. Mixed-colour/Artpaper/image cases use explicitly controlled fixtures because this live cohort has only Gold and no images.
- Root + Inbox build and standalone Admin TypeScript/build passed; production model/gateway, stock gateway and existing AWB image tests passed. Browser plugin unavailable; regular Playwright used. Standard browser download failed; a temporary Chromium runtime from npm supported the controlled rendering checks. A source-dev Vite optimization error in the existing MarketplaceOrders lazy import was avoided by testing the bundled App, matching production bundling.

Commands: `npm run check:acrylic-production`, `npm run check:stock-admin`, `node --experimental-strip-types scripts/check-awb-preview.mjs`, `npm run build`, `npm --prefix icetak-admin run build`.

Rollback: revert the Admin route/sidebar/page and disable the new gateway if necessary. The read-only RPC may remain private; no source records or workflows require reversal.

## Hosted release

PR #92 merged as `fea396a4f53e6cc1d53caf8db826965d817444e4`; its tree `27accd0c42d2788a7de6c02cb875c6abe665220a` exactly matches the tested source. Workers Builds, guard and deploy succeeded. Worker version `80867d5e-1742-4945-bf0d-cd9a685158c6`. The main domain serves the same new `main-CsEGlHPM.js` entry observed on the feature preview; the exact route renders Admin Login. Cloud logs show an existing multiple-GoTrue-client warning and an extension metadata error, without an app failure. Authenticated hosted task rendering has not been exercised. Direct JavaScript-asset navigation is blocked by the cloud browser; exact feature asset bytes were not read through that browser. Controlled bundled App behavior remains verified above.


## Standalone office display — 16 October 2026

Owner explicitly requested one URL without Admin V2 or login for the acrylic office desktop. New route `/acrylic-production/` mounts the same AcrylicProduction component through a supplied display reader, without App/sidebar/topbar or admin-session bootstrap. Its HTML has noindex/nofollow/noarchive and no-referrer metadata; these are indexing hints, not access control.

The distinct `acrylic-production-display` Edge Function is intentionally public (`verify_jwt=false`) and supports GET/OPTIONS only. It calls the same private read RPC and returns an explicit cutting-display allowlist: task identity/name/reference, stage/material/colour, size/quantity/set, due/update times, issues and safe image/task links. SKU and colour-source metadata are blanked; raw fields, contacts, addresses, prices, payment data and private errors are excluded. Browser requests omit credentials and do not instantiate or call the admin client. Existing `acrylic-production` remains JWT=true and active-admin checked; no database/RLS/auth changes are made.

This is a public read-only URL; possession of the URL permits viewing, and it is not restricted by PC, office IP or network. It does not grant access to task edits, completion actions, customer messages or inventory operations. ClickUp links may independently require ClickUp login. The normal webhook and 60-second visible-page refresh remain unchanged.

Validation: root/Inbox build, model/auth regression, Admin V2/stock gateway checks and new public GET-only/field-allowlist/failure tests pass. Live display v1 is ACTIVE with verify_jwt=false and exact three-file source readback; anonymous GET returns 14 qualifying tasks, POST returns 405, and the original admin gateway still returns 401 without auth. Hosted feature preview rendered the actual standalone entry without login or admin navigation: default Sedia cut 0, Menunggu design 14, Gold 14; stage/colour filters, an exact order search returning one set2 task and refresh retaining all 14 Gold cards passed. Current live tasks have no captured artwork URL. The only observed console error came from the browser extension, not the application. PR #93 merged as `ee3dc16ea6363431c8123613d092e755e9f6836e`; Worker `a3d8141c-b35b-4baa-b27d-6499531284ab` passed Workers Builds and backend deploy. The main-domain route `https://shop.decocake.my/acrylic-production/` rendered without login/sidebar, read the 14-task cohort and passed stage/Gold filter plus the exact order search (A6, 2 pcs, set2). No app console error was observed; extension metadata errors remain unrelated. This standalone surface is PRODUCTION.


## Direct production actions — 27 October 2026

Status: VERIFIED controlled full Admin desktop/mobile; hosted signed-in provider acceptance remains pending.

Each Admin task card has **FINISHED product Printed**, **AWB/address printed** and **Complete**. The first two set the existing Review Customer dropdown to the exact matching live option. There is no Complete dropdown option; Complete sets the actual task status to `complete`, following the existing Task Workspace contract. After verified completion the card disappears and a page confirmation remains; an in-flight older refresh cannot reintroduce it during that page session.

The browser calls the existing JWT-protected `task-clickup` v4 using its existing private API token, permissions, exact task membership, live option/revision checks, action receipts, provider write/readback and full-snapshot projection. No new Edge Function, database trigger, migration or external automation is required. Options are read only when an operator clicks, avoiding one provider read per displayed card or refresh. Only provider-confirmed results show success. Duplicate clicks are locked; uncertain results expose receipt reconciliation without a blind resend; known rejected requests retain their request ID for retry.

The standalone `/acrylic-production/` now shows the same production actions (1 November correction below). Production actions still require a valid signed-in staff session or the existing trusted-PC capability. They do not imply canonical order payment, fulfillment or stock completion.

Verification: `check:acrylic-production`, `check:task-clickup`, complete root/Inbox build and Admin TypeScript/build pass. Actual root-bundled Admin in controlled Chromium at 1440×1000 and 390×1000 passes exact task/field/status/revision mapping, zero idle ClickUp calls, Review success/already-set, missing option, permission denial, rejection/retry ID, unknown receipt lock/reconcile and Artpaper Complete removal, with no page errors or horizontal overflow. Browser plugin unavailable; regular Playwright used. No real production task is changed for testing. Hosted signed-in operator/provider acceptance remains to be exercised.


## Standalone action parity — 1 November 2026

[PRODUCTION visual parity] Release `85da71c` removes the standalone-only `allowActions=false` override, so the existing shared ProductionTaskActions component renders all three controls on every card. No duplicate action implementation or backend auth change. An optional `#access=tw_…` fragment configures the existing Task Workspace station transport; otherwise actions reuse the persisted signed-in staff session. Anonymous snapshot GET remains unchanged; a bare public URL alone does not authorize writes. Trusted-PC capability is never included in tracked source.

Cloudflare build `a5be8348-c92f-4954-9966-5570dabcfd63` and Public Domain Guard passed. Actual hosted `/acrylic-production/` renders all three buttons on the three current production cards, without sidebar/login bootstrap. Existing acrylic model/admin authorization and public GET allowlist regressions pass. Real task mutations and station-authenticated provider acceptance were not exercised; no task status was changed for verification.


## Trusted-PC action access correction — 1 November 2026

[VERIFIED backend/controlled actions; hosted frontend smoke pending] The earlier standalone change proved button visibility only. A bare anonymous URL still cannot write. Dedicated Acrylic/Artpaper workstation links now use an unguessable `ap_` fragment capability, checked by `acrylic-production-actions` against a service-only SHA-256 digest and an active device-only staff actor. Existing admin and `tw_` transport remain unchanged.

The capability only admits options, the two exact production Review Customer options, Complete status, and actor-scoped receipt reconciliation. Task membership must match the current Acrylic/Artpaper projection before reads/writes; completed tasks retain receipt recovery. It cannot use Task Workspace, connect keys, change unrelated statuses/fields, comment, upload or access other jobs. No raw credential is checked in. Disable `acrylic_production_station` or its device actor to revoke the link. The private link must be bookmarked on the production PC; ordinary bare links require the existing admin session.

Real shared handler tests verify both Review options and Complete with provider readback, projection/audit, receipt after removal, auth/permission/revocation, exact scope, option/status guards and redaction. Existing task-clickup/acrylic regressions and root+Inbox build pass. Live gateway v1 exact source readback matches; real ClickUp options return configured/can_edit true and 17 review options. An invalid live status is rejected before any write. Real customer-task mutations are deliberately unexercised. Lost-response mutations on the dedicated transport surface receipt recovery rather than a blind retry.

## Admin review of acrylic AI designs

Open **Semak AI** in Acrylic Production with an owner account or active staff with permission to approve production. The office link opens the same tab and offers the Admin sign-in link when needed. The queue reads current image attachments from active Acrylic and Review tasks. It prefers the image selected by the latest ClickUp image comment and otherwise uses the latest available image attachment. V1 loads the large ClickUp thumbnail directly, with the original attachment as a fallback. Archived, completed and printing tasks are excluded.

The original design is V1. **Minta edit AI** accepts text and an optional PNG, JPG or WebP pasted into the instruction field. The queue has a due-date filter, and each review includes the Order ID copy control, WhatsApp shortcuts and ClickUp comment history. The worker edits the selected design using the same image model and daily limit as Acrylic automation. Edit requests have their own switch under OpenAI Control and use the main OpenAI switch. A completed edit appears as a new version. Versions can be opened at full size, and only the latest can be submitted for approval.

**Manual edit** accepts a pasted PNG, JPG or WebP up to 8 MB, plus an optional ClickUp comment. It uploads the original bytes to the task and confirms that the new attachment is the latest preview. The current artwork and in-flight upload are checked before review sending is enabled. Staff send the confirmed design through the existing ShopeeChat or WhatsApp buttons or approve it for printing.

**Lulus & masuk printing** verifies the exact version and current ClickUp task. It posts the approval, includes the optional production note with `#NOTA`, and moves the task to **Cake Topper – Printing**. The worker verifies the final status and associates the approved attachment with the production snapshot. A disrupted release can be resumed with its existing receipt. A generation with an uncertain outcome is never charged again automatically.

Checks use the actual gateway and worker with controlled ClickUp and OpenAI responses, a PostgreSQL queue fixture, and desktop/mobile browser flows. No customer task is edited for testing.

## Fail Cutter

The Acrylic Sedia cut tab has an operator panel in Admin V2 and on the existing Acrylic workstation link. The public display keeps its anonymous read-only queue. The cutter function independently checks the scoped workstation credential or the active admin session with production permission.

The Order System stores the original approved attachment identity, per-copy reservations, scaled vector geometry, SVG versions, operator events and per-task sync records. The minute worker uses the existing order-brief worker credential. It traces one uncached image at a time, rebuilds unlocked drafts after queue or approval changes, and can prioritise a selected set of orders on its own sheets. Failed or stale sources appear in **Perlu Semak**. The trace uses closed pixel-boundary contours, keeps holes, and flags ambiguous topology. Nesting tries four rotations without mirroring and bounds every contour by conservative row envelopes to enforce clearance. Legacy A7 labels require physical dimensions. A **max** dimension uses proportional fit; explicit exact cuts set both axes. An order-specific verified override is tied to its approved attachment.

Download locks the version and retains its exact SVG for repeat downloads. Use **Batal sheet** with a reason to replace a locked sheet before cutting. **Siap Cut** records the operator and allocates a ClickUp update only after all copies in the same approved version are cut. The existing task ClickUp adapter handles writing and verifying the original task. Provider changes are checked before a write, and stale or conflicting tasks remain visible for review. The cutter never creates a ClickUp task.

### Activation

Apply the Order System migration, deploy the `acrylic-cutter` Edge Function with its in-code auth, and ship the frontend together. The worker and write paths are paused until the private runtime configuration is enabled. After a dry import of an SVG from this implementation, record the verified material and machine profile in the existing private runtime settings under `acrylic_cutter_config`. Example profile values below are for a test fixture:

```json
{
  "enabled": false,
  "profiles": {
    "Gold": {
      "default_thickness_mm": 2,
      "thicknesses": {
        "2": { "margin_mm": 1, "clearance_mm": 1 }
      }
    }
  },
  "orders": {}
}
```

Optional per-task overrides under `orders` can specify `attachment_id`, `thickness_mm`, `size` with width/height in mm and mode `exact` or `fit`, and `multipart` for explicitly approved separate parts. A legacy approval without a matching historical transition can be confirmed by an owner against the exact current ClickUp revision using `approval_revision` and `attachment_id`. Keep that confirmation private. A paused flag stops plan and sync claims and operator mutations. Preserve locked files and completion records for rollback and reconciliation.

Run `node --experimental-strip-types scripts/check-acrylic-cutter.mjs` for dimension, contour, SVG and authorization regressions. The machine import should verify A4 landscape, red cut paths, exact measurements for the test artwork, holes, and the absence of guide lines.
