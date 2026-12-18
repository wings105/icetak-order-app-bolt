import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previewCopy } from '../supabase/functions/customer-design-review/preview-copy.ts';
import { decisionCopy } from '../supabase/inbox-functions/customer-review-inbox/decision-copy.ts';

const sample = {
  orderId: 'DEMO-018',
  item: 'Acrylic cake topper A6 Standard · Gold',
  channel: 'whatsapp',
  pickup: true,
  deadline: Date.parse('2030-12-17T06:30:00Z'),
  postageDate: Date.parse('2030-12-16T16:00:00Z'),
};

test('pickup ends at the button prompt even if dates are supplied', () => {
  assert.equal(previewCopy(sample), [
    'Review order DEMO-018',
    'Acrylic cake topper A6 Standard · Gold',
    '',
    'Design okay?',
    '`Click button for fast process ⚡`',
  ].join('\n'));
});

test('postal review keeps the local reply deadline and estimated postage', () => {
  const item = 'Edible Image A4 (7.5 × 11in) · ✨ Custom';
  assert.equal(previewCopy({ ...sample, item, pickup: false }), [
    'Review order DEMO-018',
    item,
    '',
    'Design okay?',
    '`Click button for fast process ⚡`',
    '',
    '```Kalau tiada balasan sebelum 17 Disember, 2.30 petang, kami akan teruskan dengan design ini.```',
    '',
    'Jangkaan pos pada 17 Disember sekitar pukul 5.00 petang.',
  ].join('\n'));
});

test('dates can differ or be absent without inventing deadlines', () => {
  const postal = { ...sample, pickup: false, postageDate: Date.parse('2030-12-18T02:00:00Z') };
  assert.match(previewCopy(postal), /17 Disember, 2\.30 petang.*18 Disember sekitar pukul 5\.00 petang/s);
  assert.doesNotMatch(previewCopy({ ...postal, deadline: undefined, postageDate: NaN }), /Disember|petang|Invalid/);
});

test('text chat avoids button prompts and keeps revised and multi-size instructions', () => {
  const chat = { ...sample, channel: 'shopee', pickup: false };
  assert.match(previewCopy(chat), /Balas di sini untuk proses cepat/);
  assert.doesNotMatch(previewCopy(chat), /button|`/i);
  assert.match(previewCopy({ ...chat, revised: true, multipleSizes: true }),
    /Semua design terbaru okay\?.*Reply pada gambar terbaru.*saiz mana/s);
});

for (const channel of ['whatsapp', 'shopee']) {
  for (const decision of ['approved', 'revision']) {
    test(channel + ' ' + decision + ' identifies the item and order', () => {
      const approved = decision === 'approved';
      assert.equal(decisionCopy({ ...sample, decision, channel }), [
        'Terima kasih.',
        approved ? 'Permintaan lulus diterima.' : 'Permintaan edit diterima.',
        'Item: Acrylic cake topper A6 Standard · Gold',
        channel === 'whatsapp' ? '`ID: DEMO-018`' : 'ID: DEMO-018',
        '',
        approved ? 'Kami akan proses secepat mungkin.' : 'Kami akan semak semula secepat mungkin.',
      ].join('\n'));
    });
  }
}

test('no acknowledgement for unanswered reviews or ambiguous decisions', () => {
  for (const decision of ['no_response', 'waiting', 'unknown']) {
    assert.equal(decisionCopy({ ...sample, decision }), '');
  }
});

test('a multi-line item stays on a single line in the receipt', () => {
  const text = decisionCopy({ ...sample, item: 'Edible\nImage\tA4', decision: 'approved' });
  assert.match(text, /\nItem: Edible Image A4\n/);
});
