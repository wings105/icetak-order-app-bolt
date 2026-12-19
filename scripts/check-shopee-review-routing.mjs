import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
import * as route from '../supabase/functions/_shared/review-route.ts';
import * as decision from '../supabase/functions/customer-design-review/decision.ts';
import * as copy from '../supabase/functions/customer-design-review/conversation.ts';
import * as fallback from '../supabase/functions/customer-design-review/shopee-fallback.ts';
import {priorForReview} from '../supabase/inbox-functions/task-brief-media/prior-review.mjs';

const sn = '261219ABC3DEF4', buyer = '123456', shop = '56789';
const placedAt = '2026-12-19T03:30:00Z';
const placed = Date.parse(placedAt);
const wa = '11111111-1111-4111-8111-111111111111', sh = '22222222-2222-4222-8222-222222222222';
const first = {id:'detail',channel:'whatsapp',direction:'inbound',message_type:'text',
  text_content:'Nama: Contoh',conversation_id:wa,is_history:false,created_at:'2026-12-19T03:17:00Z'};
const anchor = {...first,id:'anchor',text_content:sn,created_at:'2026-12-19T03:36:00Z'};
const choose = (messages, opts={}) => route.chooseReviewRoute({provider:'shopee',contextVerified:true,placedAt,messages,...opts});
const scope = {provider:'shopee',order_no:sn,buyer_user_id:buyer,placed_at:placedAt};
const canonical = {order_no:sn,placed_at:placedAt,shopee_buyer_id:buyer,active_order:true};
const context = {messages:[anchor],ambiguous:false};
const evidence = (messages,orders=[canonical]) => priorForReview(async (path,body)=>{
  if (path.includes('external_order_summaries')) return orders;
  assert.equal(body.p_scope.allow_whatsapp_phone_fallback,false);
  return {channels:{whatsapp:'matched'},messages};
},scope,context,placed+3600000);

test('Shopee picks verified inbound detail before, at and after purchase, even with a buyer note',()=>{
  for (const offset of [-300000,0,60000]) {
    const result = choose([{...first,created_at:new Date(placed+offset).toISOString()}],{note:'Shopee'});
    assert.equal(result.channel,'whatsapp');
    assert.equal(result.conversation_id,wa);
    assert.deepEqual(result.evidence,['detail']);
  }
  assert.equal(choose([{...first,message_type:'image',text_content:'[Image]'}],{detailIds:['detail']}).channel,'whatsapp');
  assert.equal(choose([{...first,message_type:'document',text_content:'[Document]'}],{detailIds:[]}).channel,'shopee');
});
test('Do not promote a bare phone, greeting, receipt, order ID, seller, history, conflicting or unbound proof',()=>{
  for (const patch of [{text_content:'Salam'},{text_content:sn},{text_content:'0123456789'},{text_content:'Resit bayaran'},
      {text_content:'Berapa harga design?'},{text_content:'Sempat pos sebelum birthday?'},{text_content:'Dah order'},
      {direction:'outbound'},{sender_type:'staff'},{is_history:true},{conversation_id:''},{channel:'shopee'},
      {created_at:'bad'},{created_at:'2999-01-01'},{id:''}]) {
    assert.equal(choose([{...first,...patch}],{detailIds:['detail']}).channel,'shopee',JSON.stringify(patch));
  }
  assert.equal(choose([first,{...anchor,conversation_id:sh}]).channel,'shopee');
  assert.equal(choose([], {note:'Nama: contoh',phone:'60100000000'}).channel,'shopee');
  assert.equal(choose([first],{contextVerified:false}).channel,'shopee');
  assert.equal(choose([first],{placedAt:''}).channel,'shopee');
});
test('Exact order anchor recovers earlier details without adding evidence to artwork',async()=>{
  for (const m of [first,{...first,message_type:'image',media_url:'fixture',text_content:'[Image]'}]) {
    const updated = await evidence([m,anchor]);
    assert.equal(updated.messages.length,1);
    assert.equal(updated.messages[0].text_content,sn);
    assert.deepEqual(choose(updated.messages).evidence,['detail']);
    assert.equal(choose(updated.messages,{placedAt:'2026-12-19T03:35:00Z'}).channel,'shopee');
    assert.equal(context.messages[0].review_prior,undefined);
  }
});
test('Earlier evidence never crosses a rival order, buyer, history, missing anchor or chat boundary',async()=>{
  for (const rows of [[first],[{...first,text_content:'Hi'},anchor],[{...first,conversation_id:sh},anchor],
      [first,{...anchor,id:'another',text_content:'261219OTHER123'},anchor],[{...first,is_history:true},anchor],
      [{...first,text_content:'Harga design?'},anchor],[{...first,direction:'outbound'},anchor]]) {
    assert.equal(await evidence(rows),context);
  }
  for (const orders of [[],[canonical,canonical],[{...canonical,shopee_buyer_id:'98765'}],[{...canonical,active_order:false}]]) {
    assert.equal(await evidence([first,anchor],orders),context);
  }
  assert.equal(await priorForReview(async()=>{throw Error('timeout')},scope,context),context);
});
test('Fallback is limited to an initial claim and deterministic read-only refusals',()=>{
  const job={state:'dispatching'},order={shopee:true,shopeeIdentity:{buyer_user_id:buyer,shop_id:shop}};
  assert.ok(fallback.initialShopeeReview(job,order,null));
  for(const change of [{reason:'whatsapp_review_retry_preflight'},{provider_ids:['partial']},{sent_at:'sent'},
    {attachment_id:'claimed'},{channel:'whatsapp'},{conversation_id:wa},{previous_review_id:'old'},{state:'delivery'}]) {
    assert.equal(fallback.initialShopeeReview({...job,...change},order,null),false);
  }
  assert.equal(fallback.initialShopeeReview(job,order,{}),false);
  assert.equal(fallback.initialShopeeReview(job,{...order,shopee:false},null),false);
  for (const reason of ['inbox_review_unavailable','whatsapp_template_unconfirmed','whatsapp_dispatch_unconfirmed','whatsapp_id_mismatch']) {
    assert.equal(fallback.safeRefusal({ok:false,reason}),false);
  }
  assert.equal(fallback.safeRefusal({ok:false,reason:'whatsapp_review_opt_in_required',provider_ids:['possible']}),false);
});

// Exercise the actual worker and authenticated Inbox handler. No network, DB
// credentials or provider calls. All effects terminate in the fixtures below.
const source = path => stripTypeScriptTypes(readFileSync(new URL('../supabase/'+path+'/index.ts',import.meta.url),'utf8')
  .replace(/^import .*;$/gm,''));
const orderCode = source('functions/customer-design-review').split('Deno.serve(')[0] + '\ndispatch';
const inboxCode = source('inbox-functions/customer-review-inbox');
const globals={crypto,Response,URL,FormData,File,TextEncoder,AbortSignal,Uint8Array};
const future=new Date(Date.now()+48*3600000).toISOString();
const phone='60100000000', request='33333333-3333-4333-8333-333333333333';
const template={name:'preview',status:'APPROVED',category:'UTILITY',language:'ms',components:[
  {type:'HEADER',format:'IMAGE'},{type:'BODY',text:'Review {{1}}'},
  {type:'BUTTONS',buttons:[{type:'QUICK_REPLY',text:'Lulus design'},{type:'QUICK_REPLY',text:'Minta ubah'}]}]};

function simulate(options={}) {
  const events=[], updates=[], sends=[], switches=[];
  let needsCard=options.newChat;
  const task={id:'fixture',list:{id:'18375902'},status:{status:'Review'},date_updated:'v1',
    attachments:[{is_image:true,name:'preview.jpg',id:'art',at:'2026-12-19T06:00:00Z'}],
    custom_fields:[{id:route.REVIEW_NOTICE_ID,type:'labels',value:[options.route||'wa','urgent',...(options.held?['manual']:[])],
      type_config:{options:[{id:'wa',label:'Review-WA'},{id:'sh',label:'REVIEW ke shopeechat'},
        {id:'manual',label:'Manual Review'},{id:'urgent',label:'URGENT'}]}},
      {id:'1a42fde0-d52a-4911-827d-d89e7bd3b7bd',value:phone}]};
  const chat={id:wa,customer_id:'buyer',last_customer_message_at:new Date(Date.now()-(options.hours??1)*3600000).toISOString(),
    window_expires_at:future};
  const identity={normalized_phone:phone,customer_id:'buyer',is_verified:true};
  const records={ai_clickup_work_snapshots:{order_reference:sn,marketplace_order_id:'market'},
    marketplace_orders:{order_sn:sn,provider:'shopee',placed_at:placedAt,buyer_user_id:buyer,shop_id:shop,
      buyer_username:options.sg?'scommercetrading':'fixture',current_status:'READY_TO_SHIP',
      internal_order_id:options.optOut?'direct':null},
    orders:{whatsapp_opt_in:false},marketplace_order_items:[{variation_name:'4 inci'}],
    clickup_order_brief_jobs:{brief:{profile:'edible',review_route:{channel:'whatsapp',conversation_id:options.proof||wa}}},
    whatsapp_settings:{text_value:'on'},acrylic_customer_review_sends:[],
    customer_design_review_jobs:options.previous||null,customer_review_whatsapp_permissions:options.permission||null,
    customer_identities:[identity]};
  const db={from(table){
    const filters={}; let update;
    return {select(){return this},eq(k,v){filters[k]=v;return this},in(){return this},neq(){return this},not(){return this},order(){return this},
      limit(){return this},update(v){update=v;return this},then(resolve){resolve(this.maybeSingle())},
      maybeSingle(){
        if (update) { updates.push(update);return {data:options.leaseLost?null:{id:request}}; }
        if (table==='private_runtime_settings') return {data:{setting_value:filters.setting_key==='customer_design_review_template'?'preview':'fixture'}};
        if (table==='conversations') return {data:filters.channel==='shopee'?
          {id:sh,external_customer_id:options.badBuyer?'999':buyer,shop_id:shop,last_message_at:future}:
          filters.id?chat:options.noWa?[]:[chat]};
        if (!(table in records)) throw Error('unexpected table '+table);
        return {data:records[table]};
      }};
    },rpc(name,args){
      if(name==='icetak_review_shopee_chat'){
        if(args.p_order_no!==sn || args.p_shop!==shop || args.p_buyer!==buyer) throw Error('unmatched card');
        if(args.p_confirm) needsCard=false;
        return {data:{conversation_id:sh,card_required:needsCard,card_confirmed:!needsCard,
          card_request_id:'55555555-5555-4555-8555-555555555555'}};
      }
      return {data:{review:{bindings:needsCard?[]:[{channel:'shopee',id:sh,usable:true}]}}};
    },
    storage:{from(){return {upload(){events.push('upload');return {}},
      createSignedUrl(){return {data:{signedUrl:'https://buivecgahhmrhlmfujgt.supabase.co/storage/v1/object/sign/customer-review-media/'+request+'?token=mock'}}}}}}};
  let handler;
  const common={...globals,createClient:()=>db,Deno:{env:{get:()=> 'fixture'},serve(fn){handler=fn}}};
  runInNewContext(inboxCode,{...common,crmDesignReviewConsent:async()=>options.crm||'none',
    sendShopee:async(_db,message)=>{
      sends.push('shopee-'+message.message_type);
      if (message.message_type==='order' && options.cardFailed) return Response.json({status:'unknown'});
      if (message.message_type==='text' && options.partial) return Response.json({status:'unknown'});
      if (message.message_type==='text') events.push(message.text);
      return Response.json({ok:true,status:'sent',provider_message_id:'shop-'+message.message_type});
    },
    fetch:async(url,init)=>{
      if (url.endsWith('/templates')) return Response.json(options.templateMissing?[]:[template]);
      if (url.endsWith('/messages/template')) {
        sends.push('template'); return Response.json(options.unknown?{}:{message_id:'provider'});
      }
      if(!url.endsWith('/external-whatsapp-send')) throw Error('network blocked');
      const req=JSON.parse(init.body);
      if(req.dry_run) return Response.json({ok:true,can_send:true,conversation_id:wa,phone});
      sends.push('interactive');
      return Response.json(options.unknown?{}:{status:'sent',conversation_id:wa,provider_message_id:'provider'});
    }});
  const dispatch=runInNewContext(orderCode,{...common,...route,...fallback,...decision,...copy,
    installOpenAiTelemetry(){},WHATSAPP_ID_FIELD:'bsuid',whatsappUserId:()=>'',taskAttachments:t=>t.attachments,
    reviewField:()=>({options:[]}),panelFields:()=>({products:['Edible Image']}),
    originalAttachment:()=>({mime:'image/jpeg',bytes:new Uint8Array([1,2])})});
  const conn={click:async(path,body)=>{
    if(body){switches.push(body.value);if(!options.failReadback)task.custom_fields[0].value=body.value;task.date_updated='v2';}
    return structuredClone(task);
  },bridge:async(body)=>{
    const form=body instanceof FormData;
    const data=form?Object.fromEntries(body):body;
    events.push(data.channel+':'+data.action);
    if (data.action==='review_eligibility') {
      if(options.timeout) throw Error('timeout');
      if(options.changed) task.date_updated='changed';
      if(options.replaced) task.attachments[0].id='other';
    }
    const response=await handler(new Request('https://example.invalid/',{method:'POST',
      headers:{'x-admin-window-token':'fixture',...(form?{}:{'content-type':'application/json'})},
      body:form?body:JSON.stringify(body)}));
    return response.json();
  }};
  const run=()=>dispatch({id:request,task_id:'fixture',state:'dispatching',lease_until:future,
    text_request_id:'44444444-4444-4444-8444-444444444444'},conn);
  return {run,events,updates,sends,switches};
}

test('Session with no permanent grant uses only interactive WhatsApp',async()=>{
  const fx=simulate(); await fx.run();
  assert.deepEqual(fx.sends,['interactive']);
  assert.equal(fx.updates.at(-1).state,'delivery');
  assert.deepEqual(fx.events,['whatsapp:resolve','whatsapp:review_eligibility','upload','whatsapp:send']);
  assert.equal(fx.switches.length,0);
});
test('A closed session with valid CRM or order permission uses one verified template',async()=>{
  for(const config of [{crm:'granted'},{permission:{source:'buyer_request',confirmed_at:'2026-01-01'}}]) {
    const fx=simulate({hours:25,...config}); await fx.run();
    assert.deepEqual(fx.sends,['template']);
    assert.equal(fx.updates.at(-1).state,'delivery');
    assert.equal(fx.updates.at(-1).review_cutoff_at,null);
  }
});
for (const [name,options] of [
  ['window expired without permission',{hours:24}],
  ['no approved template',{hours:25,crm:'granted',templateMissing:true}],
  ['order opted out',{optOut:true}],['revoked CRM permission overrides an open window',{crm:'revoked'}],
  ['revoked task permission',{permission:{revoked_at:placedAt}}],['unavailable WhatsApp chat',{noWa:true}],
]) test('First review via Shopee for '+name,async()=>{
  const fx=simulate(options);await fx.run();
  assert.deepEqual(fx.sends,['shopee-image','shopee-text']);
  assert.equal(fx.events.includes('upload')||fx.events.includes('whatsapp:send'),false);
  assert.ok(fx.events.some(v=>v.includes('Balas di sini')));
  assert.equal(fx.switches.length,1);
  assert.deepEqual([...fx.switches[0]],['sh','urgent']);
  assert.equal(fx.updates.at(-2).conversation_id,sh);
  assert.equal(fx.updates.at(-2).channel,'shopee');
  assert.equal(fx.updates.at(-1).state,'delivery');
});
test('No double send after an unknown WhatsApp outcome or partial Shopee acceptance',async()=>{
  for (const cfg of [{unknown:true},{hours:26,crm:'granted',unknown:true},{hours:26,partial:true}]) {
    const fx=simulate(cfg);await fx.run();
    assert.equal(fx.updates.at(-1).state,'attention');
    assert.deepEqual(fx.sends,cfg.partial?['shopee-image','shopee-text']:cfg.hours?['template']:['interactive']);
    if(cfg.partial) assert.deepEqual([...fx.updates.at(-1).provider_ids],['shop-image']);
  }
});
for (const [name,config,error] of [
  ['timeout',{timeout:true},/timeout/],['changed task',{changed:true},/task_changed/],
  ['changed artwork',{replaced:true},/preview_unverified/],['changed WA proof',{proof:sh},/conversation_changed/],
  ['manual hold',{held:true},/notice_held/],['failed ClickUp readback',{failReadback:true},/readback_failed/],
  ['lost lease',{leaseLost:true},/writeback_unconfirmed/],['different Shopee buyer',{badBuyer:true},/buyer_mismatch/],
  ['excluded shop',{sg:true},/order_not_active/],
]) test('Stop before dispatch for '+name,async()=>{
  const fx=simulate({hours:26,...config});
  await assert.rejects(fx.run(),error);
  assert.deepEqual(fx.sends,[]);
});
test('A revised preview stays in its original conversation even if WhatsApp closes', async()=>{
  const previous={id:'old',attachment_id:'old-art',sent_at:placedAt,channel:'whatsapp',conversation_id:wa,provider_ids:['old']};
  const fx=simulate({hours:30,previous});await fx.run();
  assert.equal(fx.switches.length,0);
  assert.deepEqual(fx.sends,[]);
  assert.equal(fx.updates.at(-1).state,'attention');
});
test('Default Shopee review never reaches WhatsApp',async()=>{
  const fx=simulate({route:'sh'});await fx.run();
  assert.deepEqual(fx.sends,['shopee-image','shopee-text']);
  assert.equal(fx.events.some(e=>e.startsWith('whatsapp')),false);
  assert.equal(fx.switches.length,0);
});
test('One confirmed order card can open the correct Shopee thread before fallback',async()=>{
  const fx=simulate({hours:25,newChat:true});await fx.run();
  assert.deepEqual(fx.sends,['shopee-order','shopee-image','shopee-text']);
  assert.equal(fx.updates.at(-1).state,'delivery');
  const denied=simulate({hours:25,newChat:true,cardFailed:true});
  await assert.rejects(denied.run(),/order_card_unconfirmed/);
  assert.deepEqual(denied.sends,['shopee-order']);
});
