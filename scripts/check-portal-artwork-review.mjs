import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authorizePortalReview, processPortalReview } from '../supabase/functions/api/portal-review.ts';

const field = '01cec4ef-a30b-443d-a43a-9ab09835b78c';
const marker = '[iCetak portal review review-one]';

function fixture(decision, options = {}) {
  const job = { review_id: 'review-one', task_id: 'test-task', lease_until: '2026-12-12T17:00:00Z', attempts: 1 };
  const context = { task_id: job.task_id, order_no: 'ORDER123', decision, is_current: true,
    comment: decision === 'edit_requested' ? 'Tolong kecilkan tarikh.\nKekalkan warna gold.' : '',
    decided_at: '2026-12-12T16:20:00Z', preview_key: 'preview-one' };
  const task = { id: job.task_id, list: { id: '18375902' }, status: { status: 'Review' },
    attachments: [{ id: options.preview || 'preview-one', title: 'image.png' }],
    custom_fields: [{ id: field, value: 'waiting', type_config: { options: [
      { id: 'waiting', name: 'Review by customer' },
      { id: 'approved', name: 'Approved' },
      { id: 'edit', name: 'Request Editing' },
    ] } }] };
  const comments = options.commentSaved ? [{ id: 'existing', comment_text: marker }] : [];
  const writes = { stage: [], comment: [], saves: [], receipts: [] };
  const db = async (path, init) => {
    if (path.startsWith('private_runtime_settings')) return [{ setting_value: 'fixture-secret' }];
    writes.saves.push(JSON.parse(init.body));
    return [job];
  };
  const rpc = async (name, input) => {
    if (name === 'icetak_claim_portal_review') return [job];
    if (name === 'icetak_portal_review_context') return context;
    assert.equal(name, 'icetak_finish_portal_review');
    writes.receipts.push(input);
    return true;
  };
  const fetch = async (request, init) => {
    const path = new URL(request).pathname;
    assert.equal(new URL(request).hostname, 'api.clickup.com');
    if (path.endsWith('/field/' + field)) {
      const { value } = JSON.parse(init.body);
      writes.stage.push(value);
      task.custom_fields[0].value = value;
      return Response.json({});
    }
    if (path.endsWith('/comment')) {
      if (init.method === 'GET') return Response.json({ comments });
      const body = JSON.parse(init.body);
      writes.comment.push(body);
      return Response.json({ id: 'created' });
    }
    return Response.json(task);
  };
  return { db, rpc, fetch, writes };
}

async function run(sample) {
  const fetch = globalThis.fetch;
  globalThis.fetch = sample.fetch;
  try {
    return await processPortalReview(sample.db, sample.rpc, attachments => attachments[0], () => '');
  } finally {
    globalThis.fetch = fetch;
  }
}

test('portal approval changes the exact ClickUp stage and records the preview', async () => {
  const sample = fixture('approved');
  assert.deepEqual(await run(sample), { ok: true, state: 'synced' });
  assert.deepEqual(sample.writes.stage, ['approved']);
  assert.match(sample.writes.comment[0].comment_text, /Pelanggan luluskan.*portal iCetak/);
  assert.match(sample.writes.comment[0].comment_text, /Fail image\.png/);
  assert.equal(sample.writes.receipts[0].p_comment_id, 'created');
});

test('portal Request Edit copies the wording and reuses a comment already posted by a retry', async () => {
  const fresh = fixture('edit_requested');
  assert.deepEqual(await run(fresh), { ok: true, state: 'synced' });
  assert.deepEqual(fresh.writes.stage, ['edit']);
  assert.match(fresh.writes.comment[0].comment_text, /Tolong kecilkan tarikh\.\nKekalkan warna gold\./);
  const retry = fixture('edit_requested', { commentSaved: true });
  assert.deepEqual(await run(retry), { ok: true, state: 'synced' });
  assert.deepEqual(retry.writes.comment, []);
  assert.equal(retry.writes.receipts[0].p_comment_id, 'existing');
});

test('a newer ClickUp attachment holds the decision without changing stage or posting', async () => {
  const sample = fixture('approved', { preview: 'different-version' });
  assert.deepEqual(await run(sample), { ok: false, state: 'attention' });
  assert.deepEqual(sample.writes.stage, []);
  assert.deepEqual(sample.writes.comment, []);
  assert.equal(sample.writes.saves[0].error_code, 'portal_review_preview_changed');
});

test('the internal endpoint requires its worker token', async () => {
  const db = async () => [{ setting_value: 'secret-for-test' }];
  const request = (value) => new Request('https://example.test/worker', { headers: { 'x-order-brief-token': value } });
  assert.equal(await authorizePortalReview(request(''), db), false);
  assert.equal(await authorizePortalReview(request('wrong'), db), false);
  assert.equal(await authorizePortalReview(request('secret-for-test'), db), true);
});
