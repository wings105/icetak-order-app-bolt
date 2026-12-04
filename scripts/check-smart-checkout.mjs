import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
for(const name of ['public/order-review.html','public/qrpay-draft.html']){
 const html=readFileSync(name,'utf8');
 const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(x=>x[1]).filter(x=>x.trim());
 assert.ok(scripts.length,name+' script found');
 for(const [i,script] of scripts.entries())new Script(script,{filename:name+'#'+i});
}
const checkout=readFileSync('public/order-review.html','utf8');
assert.ok(checkout.includes('smart-timeline')&&checkout.includes('Proses Segera (Urgent)')&&checkout.includes('bukan penghantaran ekspres'));
assert.ok(checkout.includes('quote_fingerprint:smart.fingerprint')&&checkout.includes('risk_ack:smartAck'));
const edge=readFileSync('supabase/functions/order-draft-customer/index.ts','utf8');
assert.ok(edge.includes("db.rpc('icetak_customer_confirm_smart_checkout'")&&edge.includes('body.quote_fingerprint!==smart.fingerprint'));
assert.ok(edge.includes('publicDraft(await load(token))'));
const outbox=readFileSync('supabase/functions/clickup-production-outbox/index.ts','utf8');
assert.ok(outbox.includes('customer_required_date:')&&outbox.includes('schedule?.selected?.productionDueDate'));
console.log('PASS smart checkout script syntax and integration anchors');
