import test from 'node:test';
import assert from 'node:assert/strict';
import {applyLearningRules, filterOrderEvidenceMessages} from './ai-learning-engine.ts';
import {productPrice, recentSegment, QUOTE_PROMPT} from './seller-quote.mjs';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const rules=['variation_from_nearest_item_context','price_from_latest_explicit_seller_quote','price_from_quick_order_variation','qty_from_nearest_explicit_item_count','shipping_from_quick_order_delivery','shipping_from_latest_explicit_quote','preserve_distinct_products','date_from_latest_customer_need','reference_from_latest_media'].map(strategy_key=>({strategy_key}));
export const invoice=[
 'Saiz: 4 inci (bulat)','Kuantiti: 20 pcs (5 helai A4)',
 '• Edible Image: 5 helai × RM24 = RM120','• Caj potong: 5 helai × RM5 = RM25',
 '• Postage: ~RM4.50~ FREE','Jumlah keseluruhan: RM145.00',
 'Tempoh penyediaan: 1–2 hari bekerja selepas pembayaran, tidak termasuk tempoh penghantaran.'
].join('\n');
const msg=(text_content,direction="outbound",id="quote")=>({text_content,direction,id,created_at:"2026-12-16T11:54:43Z"});
const item={k:'edible',qty:20,size:'4 inch',style:'Round / Bulat',price:0,review:'No Review',wording:'Name',referenceUrl:'fixture:image'};
const base={items:[item],delivery:'spx',delivery_fee:4.5};
const run=(text,initial=base,flow='chat_trigger',promptInjected=true,active=rules)=>applyLearningRules(initial,filterOrderEvidenceMessages(Array.isArray(text)?text:[msg(text)]).messages,active,{flow,promptInjected,referenceTime:'2026-12-16T12:01:14Z'});
const check=(d,n,addon,total)=>{
 const i=d.items[0]; assert.equal(i.size,'4 inch');assert.equal(i.style,'Round / Bulat');assert.equal(i.qty,n);
 assert.equal(i.price,6);assert.equal(i.seller_deal_price,undefined);assert.equal(d.price_adjustments.custom_addon,addon);
 assert.equal(d.delivery_fee,0);assert.equal(i.price*n+addon+d.delivery_fee,total);assert.deepEqual(d.evidence.seller_quote.issues,[]);
 assert.equal(d.evidence.seller_quote.expected_sen,total*100);
};
test('quoted sheets are layout and cutting is a single add-on',()=>{
 const d=run([msg('4 inch 20 pcw','inbound'),msg(invoice),msg('Ok once I pay I will update','inbound'),msg('#ok')]);
 check(d,20,25,145);assert.equal(d.free_shipping,true);assert.equal(d.items[0].referenceUrl,'fixture:image');assert.equal(d.items[0].wording,'Name');
 assert.equal(d.evidence.seller_quote.finished.sheets,5);
});
test('rejected model values cannot issue a deal or discount',()=>{
 const d=run(invoice,{...base,items:[{...item,qty:5,size:'A4',price:25,seller_deal_price:25}],price_adjustments:{discount_value:200}});
 check(d,20,25,145);assert.equal(d.price_adjustments.discount_value,undefined);
});
test('no model and a different quoted quantity',()=>{
 const alt=invoice.replace('20 pcs','12 pcs').replaceAll('5 helai','3 helai').replace('RM120','RM72').replace('RM25','RM15').replace('145.00','87.00').replaceAll('×','x').replace('~RM4.50~ FREE','PERCUMA');
 check(run(alt,{...base,items:[{...item,qty:1,size:'A4'}]},'chat_trigger',false),12,15,87);
});
test('no learning rules still records finished units and quote',()=>{
 const d=run(invoice,{...base,items:[{...item,qty:5,size:'A4',price:25}]},'chat_trigger',false,[]);
 assert.equal(d.items[0].size,'4 inch');assert.equal(d.items[0].qty,20);assert.equal(d.evidence.seller_quote.cutting_sen,2500);
});
test('roles cannot leak into unit prices',()=>{
 for(const x of ['• Caj potong: 5 helai × RM5 = RM25','Delivery RM4.50','Deposit RM50','Jumlah RM145','Baki RM200','2pcs A4 RM48','Edible 5 helai × RM24 = RM120','Diskaun RM5','Edible RM10 × 2 = RM30','Postage ~RM5~ FREE','Total (SPX): RM145','Edible RM12 RM36'])assert.equal(productPrice(x),null,x);
 assert.deepEqual(productPrice('Edible 24x2pcs 48'),{price:24,qty:2});
 assert.deepEqual(productPrice('Edible 2pcs × RM24 = RM48'),{price:24,qty:2});
 assert.deepEqual(productPrice('Acrylic RM20 x 2 = RM40'),{price:20,qty:2});
});
test('real A4 and separate unit deals survive',()=>{
 const d=run('2pcs A4 rm48\nSPX RM4.50\nTotal RM52.50',{...base,items:[{...item,size:'A4',style:'Full Landscape',qty:2}]});
 assert.equal(d.items[0].size,'A4');assert.equal(d.items[0].price,24);assert.equal(d.delivery_fee,4.5);assert.equal(d.evidence.seller_quote.expected_sen,5250);
 const deal=run('Edible RM5 x 20 = RM100\nCaj potong RM25\nPostage FREE\nTotal RM125');
 assert.equal(deal.items[0].seller_deal_price,5);assert.equal(deal.price_adjustments.custom_addon,25);
});
test('pickup stays pickup and no paid postage applies',()=>{
 const d=run(invoice,base,'pickup_trigger');check(d,20,25,145);assert.equal(d.delivery,'pickup');assert.ok(!d.free_shipping);
});
test('buyer, conditional offers and templates cannot waive shipping',()=>{
 for(const text of [[msg('Free shipping','inbound')],'Free shipping if over RM300','Postage tak free','Postage FREE untuk Sabah','Postage FREE?','Price list\nFree shipping','Postage RM4.50']){
 const d=run(text,{...base,free_shipping:true});assert.ok(!d.free_shipping,JSON.stringify(text));}
});
test('bad arithmetic, mixed products and buyer revision require review',()=>{
 const multi={...base,items:[item,{k:'acrylic',qty:1,size:'A7 Mini',style:'Gold'}]};
 for(const d of [run(invoice.replace('RM25','RM99')),run(invoice.replace('RM120','RM125')),run(invoice,multi),run([msg(invoice),msg('tukar 12 pcs','inbound')])]){
 assert.ok(d.evidence.seller_quote.issues.length);assert.ok(!d.price_adjustments?.custom_addon);}
});
test('current quote replaces old data across gaps and within the deal',()=>{
 const old={...msg('Edible RM28\nPostage FREE\nTotal RM28'),created_at:'2026-11-05T02:00:00Z'};
 assert.equal(recentSegment([old,msg('4 inch','inbound')]).length,1);
 const d=run([msg(invoice),msg('Edible RM6 x 20 = RM120\nSPX RM4.50\nJumlah RM124.50')]);
 assert.ok(!d.free_shipping);assert.ok(!d.price_adjustments);assert.equal(d.evidence.seller_quote.expected_sen,12450);
});
test('prompt is part of the deployed extraction path and edge TS parses',()=>{
 const s=readFileSync(new URL('./index.ts',import.meta.url),'utf8');assert.match(s,/\$\{QUOTE_PROMPT\}/);assert.match(QUOTE_PROMPT,/finished pieces/);
 assert.ok(stripTypeScriptTypes(s).includes('Deno.serve'));
});
test('model disagreement flags the draft without changing quoted totals',()=>{
 const d=run(invoice,{...base,quote_check:{pieces:5,sheets:20,grand_total:504.5,cutting_total:25}});
 assert.equal(d.evidence.seller_quote.expected_sen,14500);assert.equal(d.items[0].price,6);
 assert.ok(d.evidence.seller_quote.issues.includes('check_grand_total'));
 assert.ok(d.evidence.seller_quote.issues.includes('check_pieces'));
});
test('split seller posts are one quote, buyer price does not become the total',()=>{
 const msgs=invoice.split('\n').map((s,i)=>msg(s,'outbound','s'+i));
 check(run([...msgs,msg('total RM50','inbound')]),20,25,145);
});
test('unrelated product and actual unit deals use normal Quick Order rules',()=>{
 const d=run('Acrylic A7 Mini Gold RM13\nPostage SPX RM4.50\nTotal RM17.50',{...base,items:[{k:'acrylic',qty:1,size:'A7 Mini',style:'Gold',price:0}]});
 assert.equal(d.items[0].seller_deal_price,13);assert.equal(d.items[0].catalog_price,12);
 assert.ok(!d.free_shipping);assert.equal(d.evidence.seller_quote.expected_sen,1750);
});
