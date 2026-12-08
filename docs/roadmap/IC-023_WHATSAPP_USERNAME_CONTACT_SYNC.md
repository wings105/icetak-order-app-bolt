# IC-023 — WhatsApp Username CRM & Identity / Contact Sync
Planning & implementation handoff · 2026-12-08 · NOT deployed

## Outcome and boundaries
Recognise repeat customers without requiring a phone number; optionally sync eligible contacts to Google Contacts and validate whether WhatsApp recognises a username-only synced contact for Status. CRM remains canonical. Google sync, native WhatsApp saved-contact recognition and Status eligibility are separate outcomes. No promise of Status visibility, no automatic marketing sends, no bypass of phone privacy. No live customer data, secrets or credentials in this document.

Existing master: [IC-023](ROADMAP_MASTER_PLAN_2026.md#ic-023). Dependency: IC-057 Customer CRM Identity & Address Merge; preserve its evidence-based merge rules. SOP FIRST (KB-GOV-001): consult current Master SOP and Inbox/System modules via authorised knowledge base before setup; record version, time, rule and approval. This plan is not a new SOP or deployment approval.

## Stage 1 — Capability spike (blocking gate)
- Inspect current provider webhook schema with authorised test events; record phone presence/absence, username changes, BSUID and its business scope. Do not assume external_id always holds BSUID.
- Audit existing Google Contacts autosave worker and its TaskMagic executor: caller, auth, eligibility, normalisation, dedupe, response and retry. Existing phone path must continue unchanged.
- Use an isolated test flow (not the production phone router) with the intended authorised Google account and Contacts write OAuth scope. Search for existing test record; create only one consenting test contact. No fabricated phone.
- Google People API request: POST https://people.googleapis.com/v1/people:createContact, Content-Type application/json. Example (placeholder username, replace with authorised test identity):
```json
{
  "names": [{"givenName": "TEST Contact"}],
  "imClients": [{"username": "example_test_username", "protocol": "custom", "formattedProtocol": "WhatsApp", "type": "other"}]
}
```
Verify current Person/ImClient schema before calling; formattedProtocol may be output-only or ignored, so check actual returned representation and use a supported alternative field if required. Request/inspect names, imClients, phoneNumbers, metadata, userDefined via supported read mask. Save returned resourceName/etag privately. Verify via get/read in the same account. Do not persist real BSUID in Google for the spike.
- Android: check contact sync enabled and correct account, refresh contacts, confirm username field and contact present without phone. Compare against manually saved username-only contact in native WhatsApp; record desktop/mobile versions, whether native saved state persists and whether username is recognised. Do not infer from a Google API 200.
- With two consenting test accounts, test Status privacy My Contacts / exclusions / mutual save, comparing native username save vs Google-created username and phone control. Create a fresh test Status after settings are set; record observations both directions. No customer mass sync.
- Decision gate: if Google-created username is recognised, proceed to username sync pilot. If it only appears in phonebook, keep username in CRM and mark native recognition unsupported/unverified; investigate official supported native contact capability. If absent, defer username auto-save and offer manual native save. No scraping, bypass or bulk UI automation without separate feasibility/privacy review.

## Stage 2 — CRM identity contract
Reuse existing customer master and channel identity records; map verified provider identity to immutable internal customer ID. Scope provider IDs to the correct business; never merge solely by display name, mutable username or unverified phone from chat/shipping recipient. Preserve username history and verified phone provenance. If number becomes available later, attach to the same verified identity; conflicts route to manual review. Preserve historical chat/order boundaries. Verify existing schema and unique constraints before any migration.
Proposed sync record (names illustrative, not a schema prescription): customer_id, provider_scope, google_resource_name, google_etag, desired_version, applied_version, status, retry_count, last_error_code, last_sync_at, eligibility/consent. Restrict access and redact logs. Reuse existing cache where appropriate; do not use cache as source of identity.

## Stage 3 — Single writer integration
- Existing backend remains orchestration owner; one authorised executor writes to Google (existing TaskMagic flow if suitable, otherwise supported backend People API integration). Authenticate webhook/server requests; reject unsigned/untrusted inputs. Do not send raw tokens or full payloads to logs.
- Enqueue on new eligible customer or verified identity/name/phone change. CRM-only if no eligible identity, user opted out, or stage 1 not passed. Existing phone path retains validated E.164 normalization and safe duplicate checks.
- Suggested minimal payload: internal customer ID, authorised display name, nullable verified phone, nullable verified username, provider scope, identity version, idempotency key; only necessary fields cross the boundary. Keep BSUID local unless a documented need and permission exist.
- Store returned resourceName and etag. On subsequent changes use people:updateContact with current etag and explicit updatePersonFields; preserve unrelated fields and staff edits. If mapping missing, reconcile existing contact before create. Search limitations: username custom/IM field may not be searchable, so rely on durable resource mapping, not name alone. Treat create timeout as uncertain; reconcile before retry; no blind repeated creates. Unique queue key/lease, sequential writes, backoff on transient/429, review on ambiguity/401/403. Sync failure must never block orders/chat.
- Use feature flag default OFF for username-only; do not add a parallel production writer. Test with sample cohort before gradual rollout. Opt-out/delete policy and retention need owner approval; remove only records/fields owned by automation under approved procedure.

## Stage 4 — Monitoring, acceptance & rollout
Expose internal status (CRM-only, pending, Google-synced, failed/review; native WhatsApp recognition separate and initially unknown). Counters: attempts, successes, skips, duplicate prevented, conflict, retry, auth errors. Manual retry/reconcile with audit, no credentials or PII in public dashboard.
Test matrix:
1. Existing valid phone customer: no regression; replay twice -> one contact.
2. New username-only customer: no fabricated phone; only allowed after stage 1.
3. Username changes: update same mapped contact, no duplicate.
4. Verified phone arrives later: update same identity and mapped contact, conflict -> review.
5. Same name/different provider scope or username reuse: no false merge.
6. Parallel/replayed event, response lost, timeout, rate-limit, revoked OAuth: retry/reconcile safely.
7. Existing manual contact and non-owned fields preserved.
8. Android sync and WhatsApp recognition separately verified; Status privacy matrix documented, not assumed.
9. Opt-out and rollback: stop new username jobs, retain mappings, phone flow healthy.
10. No external messages, mass export, public customer PII or change to order/production flow.

Rollout sequence: isolated spike -> owner gate -> dry-run -> limited consenting cohort -> evidence review -> enable flag with monitoring. Rollback: disable username-only flag, drain/hold its queue, keep existing phone processing, preserve evidence and mapping; do not mass-delete contacts.

## Handoff checklist
- [ ] Audit provider and existing autosave path.
- [ ] Create isolated test flow and verify OAuth/People API.
- [ ] Record Google / Android / WhatsApp / Status results independently.
- [ ] Owner decision on supported username route, consent and eligibility.
- [ ] Implement scoped identity + single writer + dedupe and update semantics.
- [ ] Pass regression tests, rollout/rollback checklist and audit.
- [ ] Update same IC-023 roadmap card as milestones pass, only mark completed with evidence.
