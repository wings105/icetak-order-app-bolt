import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupLegacyCrmAddress, normalizeCrmOrderPhone } from '../icetak-admin/src/lib/crmOrderLookup.ts';

const id = '11111111-1111-4111-8111-111111111111';
const phone = '60123456789';
const row = { id, phone };
const profile = { id, phone, status: 'active', name: 'Fixture' };
const address = { phone, addressLine1: '12 Jalan Contoh', city: 'Bandar Contoh', postcode: '12345', state: 'Selangor', country: 'Malaysia', source: 'clickup', isDefault: true, isVerified: true };

function mock(list = { total: 1, rows: [row] }, detail = { profile, addresses: [address] }) {
  const calls = [];
  return [async (name, args) => {
    calls.push([name, args]);
    return name === 'icetak_admin_crm_customers' ? { data: list, error: null } : { data: detail, error: null };
  }, calls];
}

test('accept full Malaysian phone forms only', () => {
  assert.equal(normalizeCrmOrderPhone('+60 12-345 6789'), phone);
  assert.equal(normalizeCrmOrderPhone('0123456789'), phone);
  assert.equal(normalizeCrmOrderPhone('ref 60123456789'), '');
  assert.equal(normalizeCrmOrderPhone('6789'), '');
});
test('one exact active CRM profile supplies a legacy suggestion without verification or default', async () => {
  const [rpc, calls] = mock();
  const match = await lookupLegacyCrmAddress('+60123456789', rpc);
  assert.equal(match.id, id);
  assert.equal(match.crm_legacy, true);
  assert.equal(match.addresses[0].address_line1, address.addressLine1);
  assert.equal(match.addresses[0].is_default, false);
  assert.equal('is_verified' in match.addresses[0], false);
  assert.deepEqual(calls, [
    ['icetak_admin_crm_customers', { p_search: phone, p_status: 'all', p_limit: 2, p_offset: 0 }],
    ['icetak_admin_crm_customer_detail', { p_customer_id: id }],
  ]);
});
test('ambiguous or partial CRM result never opens a profile', async () => {
  for (const l of [{ total: 2, rows: [row, row] }, { total: 1, rows: [{ ...row, phone: '601133333333' }] }]) {
    const [rpc, calls] = mock(l);
    assert.equal(await lookupLegacyCrmAddress(phone, rpc), null);
    assert.equal(calls.length, 1);
  }
});
test('no address from a mismatched or inactive detail profile', async () => {
  for (const p of [{ ...profile, id: 'other' }, { ...profile, status: 'merged' }, { ...profile, phone: '601133333333' }]) {
    const [rpc] = mock(undefined, { profile: p, addresses: [address] });
    assert.equal(await lookupLegacyCrmAddress(phone, rpc), null);
  }
});
test('reject wrong source, recipient phone, country, incomplete postcode and multiple legacy addresses', async () => {
  for (const addresses of [
    [{ ...address, source: 'shopee' }], [{ ...address, phone: '601133333333' }],
    [{ ...address, country: 'Singapore' }], [{ ...address, postcode: '00000' }],
    [address, { ...address, addressLine1: '23 Jalan Contoh' }],
  ]) {
    const [rpc] = mock(undefined, { profile, addresses });
    assert.equal(await lookupLegacyCrmAddress(phone, rpc), null);
  }
});
test('respect denied permissions without calling detail', async () => {
  let calls = 0;
  const match = await lookupLegacyCrmAddress(phone, async () => {
    calls++;
    return { data: null, error: new Error('Forbidden') };
  });
  assert.equal(match, null);
  assert.equal(calls, 1);
});
