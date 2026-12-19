import test from 'node:test';
import assert from 'node:assert/strict';
import {decide} from '../supabase/functions/customer-agent/policy.ts';
import {available,hasReferences} from '../supabase/functions/customer-agent/sales.ts';
import {fields} from '../supabase/functions/customer-agent/sale-fields.ts';
import {work} from '../supabase/inbox-functions/customer-agent-inbox/worker.ts';
import {simulateConversation} from '../supabase/functions/customer-agent/simulator.ts';
const at='2026-12-19T12:00:00Z';
const url='https://shopee.com.my/product/188218638/23050028163';
const other='https://shopee.com.my/product/188218638/44959223429';
const opener='Nak order acrylic topper warna gold. Nama Mira & Hana. Kek 6 inci. Nak guna 25 Disember.';
const ready='Nak acrylic A6 Gold nama "Mira" 1 pc';
const photo={message_type:'image',vision:{pages:[{product:'acrylic',category:'topper'}]}};
const quote=async cart=>({safe:true,items:cart.items.map(x=>({...x,price:20})),estimate:'2026-12-23',
 delivery_fee:6,total:cart.items.reduce((t,x)=>t+20*x.qty,cart.delivery==='pickup'?0:6)});
const sales={draft:true,shop:'188218638',listing:async()=>true};
const read={link:async()=>url,listing:sales.listing,quote,price:async()=>20};
function chat(channel='whatsapp',overrides={}){
 const messages=[];
 const f={...read,messages,conversation:{channel},context:{},articles:[],activeReview:false,status:async()=>'',
   orderFlow:{options:{intake:true,buttons:false}},sales,...overrides};
 const send=async(text,extra={})=>{
   messages.push({id:'m'+messages.length,created_at:at,direction:'inbound',sender_type:'customer',message_type:'text',text_content:text,...extra});
   const r=await decide(f);
   assert.ok(!('cart' in r||'buttons' in r||'quote' in r||'acceptedRevision' in r));
   assert.ok(['reply','staff','ignore'].includes(r.action));
   if(channel==='shopee')assert.doesNotMatch(r.text,/decocake|whatsapp|order-review|token=|kaunter|pickup|#ok/i);
   if(r.text)messages.push({direction:'outbound',sender_type:'seller',message_type:'text',text_content:r.text});
   return r;
 };
 return {send,messages,f};
}

test('WhatsApp Draft carries explicit choices, reference and amendments but cannot accept a payment',async()=>{
 let reads=0;
 const {send}=chat('whatsapp',{quote:async cart=>{reads++;assert.equal(cart.items[0].media,'m2');return quote(cart)}});
 assert.match((await send(opener)).text,/cadangkan A6/);
 assert.match((await send('Nak font macam ni',photo)).text,/rujukan/);
 assert.match((await send('A6')).text,/berapa pcs/);
 const result=await send('1 pc SPX Selangor 40100');
 assert.match(result.text,/Mirror Gold A6 Standard “Mira & Hana” × 1 · RM20.00 · contoh font/);
 assert.match(result.text,/2026-12-25.*\nJumlah RM26.00/);
 assert.doesNotMatch(result.text,/tekan Betul|token|order-review/);
 assert.match((await send('Ubah')).text,/yang mana/);
 const change=await send('Tukar nama "MIRA & HANA"');
 assert.match(change.text,/MIRA & HANA/);
 assert.equal((await send('Betul')).action,'staff');
 assert.equal(reads,2);
});

test('dates are local, cake is not artwork size, and ambiguous dates or wording do not quote',async()=>{
 assert.equal(fields('25 Disember','2026-12-24T16:01:00Z').date,'2026-12-25');
 for(const date of ['31/02/2027','1/1','31/12/26','1/12/2026 dan 25/12/2026'])
    assert.ok(fields(date,at).error,date);
 assert.equal(fields('nama "Gold A6" 6 inch cake',at).text,'');
 const {send}=chat();
 assert.match((await send('Nak order edible untuk kek 6 inci')).text,/saiz cetakan/);
 for(const bad of ['nama "Mira" nama "Hana"','nama "https://bad.invalid"','nama "WA 123456789"','nama "test@bad.invalid"'])
   assert.ok(fields(bad,at).error,bad);
});

test('authenticated WhatsApp simulation obtains a fresh quote after Edit and uses only a real button for checkout',async()=>{
 const turns=[{text:opener},{text:'Nak font macam ni',sample:true},{text:'A6 1 pc SPX 40100 Selangor'},
   {text:'Ubah',choice:'edit'},{text:'tukar warna ke Silver'},{text:'Betul',choice:'ok'}].map(t=>({role:'customer',...t}));
 // Keep the replay independent of the host clock.
 turns[0].text=opener.replace('25 Disember','25 Disember 2026');
 const run=await simulateConversation({channel:'whatsapp',scenario:'regular',turns},[],read);
 assert.equal(run.complete,true);
 assert.equal(run.transcript[5].result.buttons,true);
 assert.match(run.transcript[9].text,/Silver.*contoh font/);
 assert.match(run.transcript.at(-1).text,/Prepaid/);
 const typed=await simulateConversation({channel:'whatsapp',scenario:'regular',turns:[...turns.slice(0,3),{role:'customer',text:'Betul'}]},[],read);
 assert.equal(typed.waitingForStaff,true);
 assert.equal(typed.complete,false);
 assert.ok(hasReferences({offer:{cart:{items:[{media:'photo'}]}},media:[{message_id:'photo',media_url:'fixture'}]}));
 assert.equal(hasReferences({offer:{cart:{items:[{media:'photo'}]}},media:[]}),false);
});

test('Shopee edits stay in Shopee through a fresh summary, exact card and explicit confirmation',async()=>{
 const product={kind:'acrylic',id:'44959223429',messageId:'card'};
 for(const draft of [true,false]){
   const {send,messages}=chat('shopee',{sales:{...sales,product,draft},quote:async()=>assert.fail('No WA quote on Shopee')});
   messages.push({id:'card',message_type:'system',direction:'inbound',sender_type:'customer',source:'shopee_webhook',text_content:'[Shopee item: 44959223429]'});
   assert.match((await send('nak yang ni A6 Gold 1 pc')).text,/tulis/);
   const summary=await send('nama "Mira"');
   assert.ok(summary.text.includes(other));
   assert.doesNotMatch(summary.text,/RM|Beli Sekarang/);
   assert.match((await send('Ubah')).text,/yang mana/);
   const edit=await send('tukar warna ke Silver');
   assert.match(edit.text,/Silver/);
   assert.doesNotMatch(edit.text,/Gold/);
   const ok=await send('Betul');
   assert.match(ok.text,/Beli Sekarang/);
   assert.ok(ok.text.includes(other)&&!ok.text.includes(url));
 }
});

test('no bypass by unconfirmed text, a different listing, edited summary, review, protected media or a paid order',async()=>{
 const checkout=/Beli Sekarang/;
 for(const input of ['ok','Betul tapi nak ubah','tukar warna Silver','refund','dah order','confirm design','Betul\nubah']){
   const {send}=chat('shopee');await send(ready);
   assert.doesNotMatch((await send(input)).text,checkout);
 }
 for(const variant of ['edited','changed','stock','review','order','stale','ambiguous']){
   const {send,messages,f}=chat('shopee');
   await send(ready);
   if(variant==='edited')messages.at(-1).text_content+=' revised';
   if(variant==='changed')f.link=async()=>other;
   if(variant==='stock')f.sales={...sales,listing:async()=>false};
   if(variant==='review')f.activeReview=true;
   if(variant==='order')messages.push({direction:'inbound',sender_type:'customer',message_type:'system',source:'shopee_webhook',text_content:'[Shopee order: 12345678ABCDEF]'});
   if(variant==='stale')messages[0].is_history=true;
   if(variant==='ambiguous')f.context={identity_status:'ambiguous'};
   assert.doesNotMatch((await send('Betul')).text,checkout,variant);
 }
 const {send}=chat('shopee',{link:async()=>url.replace('188218638','123')});
 assert.equal((await send(ready)).action,'staff');
 const file=await chat().send(ready+' pickup 25/12/2026',{message_type:'image',vision:{pages:[{category:'payment'}]}});
 assert.equal(file.action,'staff');
 assert.equal((await chat('whatsapp',{quote:async()=>({safe:false})}).send(ready+' pickup 25/12/2026')).action,'staff');
});

test('variation and quantity must match exactly before Shopee checkout',async()=>{
 const item={k:'acrylic',style:'Gold',size:'A6 Standard',qty:2};
 const gold={name:'Gold,A6 (5.5x4inch) max',stock:2,active:true};
 const db=variants=>async()=>[{shopee_url:url,product_variants:variants}];
 assert.ok(await available(db([gold]),url,item));
 for(const v of [[],[gold,gold],[{...gold,stock:1}],[{...gold,active:false}],[{...gold,name:'Rose Gold,A6'}],[{...gold,name:'Gold,A7'}]])
   assert.equal(await available(db(v),url,item),false);
 assert.ok(await available(db([{...gold,name:'6 × 6 inch,⚫ Round / Bulat'}]),url,{k:'edible',style:'Round / Bulat',size:'6 inch',qty:1}));
});

test('worker in Draft persists the preview only and never touches payment or sends',async()=>{
 for(const channel of ['shopee','whatsapp']){
   const {send,f}=chat(channel);
   const result=await send(ready+(channel==='whatsapp'?' pickup 25/12/2026':''));
   const conversation={...f.conversation,id:'thread',revision:'rev',messages:f.messages.slice(0,1)};
   const calls=[];
   await work({conversation_id:'thread',channel,message_id:'m0'},{
     rpc:async(action,body)=>{calls.push(action);if(action==='read')return {conversation,mode:'draft'};
       assert.equal(body.state,'draft');assert.equal(body.result.text,result.text);},
     plan:async req=>{assert.equal(req.draftOnly,true);return {result};}
   });
   assert.deepEqual(calls,['read','finish']);
 }
});

test('a missing font reference blocks the offer until the classified file arrives',async()=>{
 const {send}=chat();
 assert.match((await send(ready+' pickup 25/12/2026 font macam ni')).text,/gambar contoh font/);
 assert.match((await send('gambar',photo)).text,/contoh font/);
});

test('short opener, product choice, two names and size stay together',async()=>{
 const {send}=chat('whatsapp');
 assert.match((await send('nak order')).text,/edible/);
 assert.match((await send('acrylic gold A6')).text,/tulis/);
 assert.match((await send('Mira & Hana')).text,/berapa pcs/);
 assert.match((await send('1 pc pickup 25 Disember')).text,/Mira & Hana/);
});

test('real planner, desk revalidation and simulation all use the same isolated sales paths',async()=>{
 const original={fetch:globalThis.fetch,Deno:globalThis.Deno};
 const id='00000000-0000-4000-8000-000000000101';
 let handler,active=false;
 const unexpected=[];
 try{
   globalThis.Deno={env:{get:k=>k==='SUPABASE_URL'?'https://fixture.invalid':'test'},serve:fn=>handler=fn};
   globalThis.fetch=async(urlString,options)=>{
     const u=new URL(urlString),route=u.pathname.replace(/^\/rest\/v1\//,'');
     const payload=options.body?JSON.parse(options.body):{};
     if(route==='private_runtime_settings')return Response.json([{setting_value:'test'}]);
     if(route==='rpc/icetak_ai_dashboard_context')return Response.json({[id]:{identity_status:'unmatched',marketplace_orders:[]}});
     if(route==='customer_design_review_jobs')return Response.json(active?[{id}]:[]);
     if(['qrpay_order_drafts','rpc/icetak_agent_wording','reply_knowledge'].includes(route))return Response.json([]);
     if(route==='products')return Response.json([{slug:'shopee-188218638-23050028163',shopee_url:url,
       product_variants:[{name:'Gold,A6 (5.5x4inch) max',stock:1,active:true}]}]);
     if(route==='rpc/icetak_agent_quote')return Response.json(await quote(payload.p_cart));
     unexpected.push(route);throw Error('Unexpected call');
   };
   await import('../supabase/functions/customer-agent/index.ts?salesIntegration');
   const plan=async body=>{
     const res=await handler(new Request('https://fixture.invalid/',{method:'POST',headers:{'x-admin-window-token':'test'},
       body:JSON.stringify(body)}));
     assert.equal(res.status,200);
     return res.json();
   };
   for(const channel of ['whatsapp','shopee']){
     const text=ready+(channel==='whatsapp'?' 25/12/2026 SPX Selangor 40100':'');
     const conversation={id,channel,external_customer_id:'demo',identities:[{channel,phone:'0000000000'}],
       last_inbound_at:at,messages:[{id,created_at:at,text_content:text,direction:'inbound',sender_type:'customer',message_type:'text'}]};
     const context={conversation,shop:sales.shop,flow:{options:{intake:true,buttons:false}}};
     const {result:r}=await plan({...context,draftOnly:true,job:{id,lease:id}});
     assert.equal(r.action,'reply');assert.match(r.text,/Mira/);
     assert.equal(r.teachable,false);assert.ok(r.contextKey);
     assert.ok(!r.quote&&!r.cart&&!r.buttons);
     const replay=await plan({...context,action:'desk'});
     assert.equal(r.contextKey,replay.result.contextKey);
     assert.equal(r.text,replay.result.text);
     active=true;
     assert.doesNotMatch((await plan({...context,action:'desk'})).result.text,/Mira/);
     active=false;
   }
   const sim=await simulateConversation({channel:'shopee',turns:[ready,'Betul'].map(text=>({role:'customer',text}))},[],read);
   assert.match(sim.transcript.at(-1).text,/Beli Sekarang/);
   assert.deepEqual(unexpected,[]);
 }finally{Object.assign(globalThis,original);}
});
