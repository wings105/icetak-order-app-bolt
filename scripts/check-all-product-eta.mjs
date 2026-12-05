import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {Script} from 'node:vm';
const read=p=>readFileSync(p,'utf8');
const main=read('src/main.ts'),account=read('src/customer-account.ts'),edge=read('supabase/functions/order-draft-customer/index.ts'),html=read('public/order-review.html');
assert.ok(main.includes('refreshDirectEta')&&main.includes('fetchDirectQuote(cart,ship,customer'));
assert.ok(account.includes('mountDirectQuote')&&account.includes('fetchDirectQuote(cart,shipping,address||null'));
assert.ok(edge.includes("body.action === 'fixed_eta'")&&html.includes("api('fixed_eta'"));
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)){if(m[1].trim())new Script(m[1]);}
console.log('PASS all-product ETA integration anchors and draft script syntax');

assert.ok(main.includes('icetak_direct_checkout_confirm')&&account.includes('icetak_direct_account_checkout_confirm'));

assert.ok(html.includes('\n.smart-timeline{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))')&&!html.includes('\\n.smart-timeline'));
assert.ok(html.includes('etaLateActions')&&html.includes('fixedBlocks')&&edge.includes("['risk','late'].includes(eta.risk)")&&edge.includes('fixed_eta_risk'));

assert.ok(html.includes("api('courier_quotes'")&&html.includes('etaConfirmRisk')&&main.includes('data-courier-eta'));

assert.ok(html.includes('smart_admin_date_suggested===true')&&html.includes('smartDate||null'));

assert.ok(html.includes('smartUrgent')&&html.includes('force_urgent:smart.schedule.urgentUpgradeApplied===true'));
assert.ok(main.includes('force_urgent:quote.urgentUpgradeApplied===true')&&account.includes('force_urgent:quote.urgentUpgradeApplied===true'));
assert.ok(read('src/smart-product-eta.ts').includes('icetak_direct_checkout_quote_v2')&&edge.includes('customer_force_urgent:body.force_urgent===true'));
