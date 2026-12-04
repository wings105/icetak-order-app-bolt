import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {Script} from 'node:vm';
const read=p=>readFileSync(p,'utf8');
const main=read('src/main.ts'),account=read('src/customer-account.ts'),edge=read('supabase/functions/order-draft-customer/index.ts'),html=read('public/order-review.html');
assert.ok(main.includes('refreshDirectEta')&&main.includes('fetchProductEta(cart,ship,customer,date)'));
assert.ok(account.includes('mountProductEta')&&account.includes('fetchProductEta(cart,shipping,address||null,date)'));
assert.ok(edge.includes("body.action === 'fixed_eta'")&&html.includes("api('fixed_eta'"));
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)){if(m[1].trim())new Script(m[1]);}
console.log('PASS all-product ETA integration anchors and draft script syntax');
