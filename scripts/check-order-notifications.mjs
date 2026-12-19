// Run with node --test scripts/check-order-notifications.mjs (Node 22.13+).
// Exercise both real checkout handlers without starting a sender or creating an order.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8');
const between = (source, start, end) => {
  const i = source.indexOf(start), j = source.indexOf(end, i);
  assert.ok(i >= 0 && j > i, start);
  return source.slice(i, j);
};
const notice = read('order-notifications').replace(/^import .*css';/m, '').replace('export function', 'function');
const guest = between(read('main'), 'async function send(', 'function ensurePaymentConnection(');
const signed = between(read('customer-account'), 'async function beginLoggedCheckout()', 'function cleanOrderUrl(');

function fixture(account, delivery) {
  const calls = [], listeners = [];
  const cart = [{ k: 'acrylic', title: 'Test', qty: 1, size: 'A6', style: 'Gold', price: 20 }];
  const customer = { name: 'Test', phone: '60100000001', address_line1: 'Test', city: 'Test', postcode: '16800', state: 'Kelantan' };
  const cls = new Set(), copy = { dataset: {} }, button = {};
  const label = { querySelector: () => copy, parentElement: { querySelector: () => button },
    classList: { contains: key => cls.has(key), add: key => cls.add(key) } };
  const input = { checked: true, closest: () => label, addEventListener: (_, fn) => listeners.push(fn) };
  const terms = { parentElement: { querySelector: () => terms.summary, prepend: summary => {terms.summary = summary;} } };
  const doc = {
    createElement: () => ({}),
    querySelector: s => s.includes('#terms') ? terms : s === '#date' ? { value: '2027-01-10' } : { dataset: {p: 'QR Pay'} },
    querySelectorAll: s => s.includes(account ? '[data-ca-notify]' : '#notifyWhatsapp') ? [input] : []
  };
  const modal = html => {
    assert.match(html, account ? /data-ca-notify checked/ : /id="notifyWhatsapp" type="checkbox" checked/);
    return { remove() {}, querySelector: s => {
      if (s === (account ? '[data-ca-notify]' : '#notifyWhatsapp')) return input;
      if (s === (account ? '[data-ca-confirm-checkout]' : '#confirmPlaceOrder')) return button;
      return {};
    }};
  };
  const rpc = async (name, args) => {
    calls.push([name, args.payload ?? args.p_payload]);
    throw Error('controlled stop before persistence');
  };
  const context = {
    document: doc, modal, rpc, supabase: { rpc }, customer, cart, customerToken: null, date: '2027-01-10',
    loadAccount: async () => ({customer}), selectedAddress: () => customer, checkoutShipping: () => delivery,
    D: { [delivery]: {name: delivery} }, SHIPPING: {}, ship: delivery, pay: 'QR Pay', total: () => 20,
    money: String, quoteMoney: String, catalogHtml: String, esc: String, normalizeMalaysiaPhone: String,
    sessionValue: () => 'fixture', sessionStorage: { getItem: () => null, setItem() {} },
    localStorage: { getItem: () => JSON.stringify(cart) }, crypto: globalThis.crypto, TextEncoder,
    smartRequestId: async () => 'fixture', fetchDirectQuote: async () => ({canConfirm:true, totalSen:2450}),
    noDateSelected: () => false, productEtaHtml: () => '', quoteAckHtml: () => '', toast() {}, refreshDirectEta() {}
  };
  const api = runInNewContext(stripTypeScriptTypes(notice + '\n' + (account ? signed : guest) +
    '\n;({render:enhanceOrderNotifications,open:' + (account ? 'beginLoggedCheckout' : 'submit') + '})'), context);
  return { ...api, calls, listeners, button, input, copy, terms, cls };
}

for (const account of [false, true]) for (const delivery of ['pickup', 'spx']) {
  for (const optOut of [false, true]) test(`${account ? 'account' : 'guest'} ${delivery} WhatsApp ${!optOut}`, async () => {
    const f = fixture(account,delivery);
    await f.open();
    f.render(); f.render();
    assert.equal(f.listeners.length,1);
    assert.match(f.terms.summary.textContent,/WhatsApp atau chat/);
    assert.match(f.copy.innerHTML,/DecoCake.my.*semakan reka bentuk/);
    assert.match(f.button.textContent,/terima WhatsApp/);
    if (optOut) {
      f.input.checked = false;
      f.listeners[0]();
      assert.match(f.button.textContent,/tanpa WhatsApp/);
      // Back to Edit and a fresh review dialog with the original default.
      f.cls.clear(); f.input.checked = true;
      await f.open(); f.render();
      assert.equal(f.input.checked,false);
      assert.match(f.copy.innerHTML,/dimatikan/);
    }
    assert.equal(f.calls.length,0);
    await f.button.onclick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.calls.length,1);
    const [name,payload] = f.calls[0];
    assert.equal(name, delivery === 'spx' ? (account ? 'icetak_direct_account_checkout_confirm' : 'icetak_direct_checkout_confirm')
      : (account ? 'icetak_customer_checkout' : 'icetak_create_order'));
    assert.equal(payload.notify_whatsapp,!optOut);
    assert.equal(payload.consent,true);
    assert.equal(payload.delivery,delivery);
    assert.equal(payload.total,delivery === 'pickup' ? 20 : 24.5);
  });
}

test('A direct checkout can use its own template permission, with no extra inbound grant', async () => {
  const worker = readFileSync(new URL('../supabase/functions/customer-design-review/index.ts', import.meta.url), 'utf8');
  const fn = between(worker, 'async function reviewTemplatePermission(', 'async function dispatch(');
  const check = runInNewContext(stripTypeScriptTypes(fn + '\nreviewTemplatePermission'), {});
  // No DB in this context. A lookup for another permission would fail.
  for (const enabled of [true,false]) {
    assert.equal(await check({}, {whatsapp:enabled, shopee:false, templateOptIn:enabled}, 'chat'), enabled);
  }
  assert.equal(await check({}, {whatsapp:false, shopee:false, templateOptIn:true}, 'chat'), false);
});

test('Terms explain the scope once, without adding another form or confirmation', () => {
  const entries = [];
  const dialog = {
    querySelector: s => s === 'h2' ? {textContent:'Terma & Notis Privasi'}
      : s === 'button.confirm' ? {before: note => entries.push(note)} : entries[0]
  };
  const describeTerms = runInNewContext(stripTypeScriptTypes(notice + '\ndescribeTerms'), {
    document: {createElement: () => ({})}
  });
  describeTerms(dialog); describeTerms(dialog);
  assert.equal(entries.length,1);
  assert.match(entries[0].innerHTML,/semakan reka bentuk.*penghantaran/);
  assert.match(entries[0].innerHTML,/ask us to stop/);
  assert.doesNotMatch(entries[0].innerHTML,/<(button|input|form)\b/i);
});
