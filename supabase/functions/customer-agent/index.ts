import {correction,renderReply,restorePrompts,wordingPath} from './wording.ts';
import {available,hasReferences} from './sales.ts';
import {assistDraft} from './draft-assist.ts';
import {attachProduct} from './draft-timing.ts';
import {orderContext} from './order-context.ts';
import {fingerprint,mediaFacts,orderAnswer,propose,type Proposal} from './order-reply.ts';
import {analyse,eligible,maxRequest,mediaError,protectedMedia,summary} from './media.ts';
import { whatsappRules } from './dialogue.ts';
import { canTeach, previewCorrection, publishedPath, revision, simulate, simulateConversation, validConversation } from './simulator.ts';
import { installOpenAiTelemetry } from '../_shared/openai-telemetry.mjs';
import { identity } from '../admin-ai-dashboard/analysis.ts';
import { decide, helpReply, history, manualBuyer, products, rules, staff, type Data, type Kind } from './policy.ts';
import {classifyPrompt,contextForGPT,intents,needsHelp} from './help.ts';

const base=Deno.env.get('SUPABASE_URL')!;
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const fallbackModel=Deno.env.get('ICETAK_CUSTOMER_MODEL')||'gpt-4.1-mini';
const models=['gpt-4.1-mini','gpt-6-luna'];
const aiKey=Deno.env.get('OPENAI_API_KEY');
const inbox='https://uujcqcsfghqkukaydruc.supabase.co/functions/v1/customer-agent-inbox';
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type,x-client-info','access-control-allow-methods':'POST,OPTIONS','cache-control':'no-store'};
const output=(data:Data,status=200)=>Response.json(data,{status,headers:cors});
const uuid=/^[a-f0-9-]{36}$/i;
installOpenAiTelemetry('customer-agent');

async function request(url:string,headers:Record<string,string>,data?:Data) {
 const res=await fetch(url,{headers:{...headers,'content-type':'application/json'},method:data?'POST':'GET',
   body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(14000),redirect:'error'});
 if(!res.ok)throw Error('UPSTREAM_'+res.status);
 // Void PostgREST RPCs (including reply_suggestion_remember) return HTTP 204.
 if(res.status===204)return null;
 return res.json();
}
const db=(path:string,data?:Data)=>request(base+'/rest/v1/'+path,{apikey:key,authorization:'Bearer '+key},data);
const qa='00000000-0000-4000-8000-000000000001';
const selected=async(token:string)=>{
 const {data}=await request(inbox,{'x-admin-window-token':token},{action:'models'});
 if(!Number.isInteger(data?.version))throw Error('MODEL_CONFIG');
 return {chat:data.chat||fallbackModel,vision:data.vision||fallbackModel,version:data.version};
};
async function modelAvailable(name:string){
 if(!aiKey||!models.includes(name))return false;
 try{return (await request('https://api.openai.com/v1/models/'+name,{authorization:'Bearer '+aiKey})).id===name;}
 catch{return false;}
}
const mediaAPI=(token:string)=>({
 model:fallbackModel,
 access:async()=>!!aiKey&&(await db('rpc/icetak_openai_access',{p_module_id:'customer-agent'})).allowed===true,
 countPages:async(bytes:Uint8Array)=>(await import('./pdf.ts')).countPages(bytes),
 bridge:async(action:string,payload:Data)=>(await request(inbox,{'x-admin-window-token':token},{action,payload})).data,
 provider:async(body:Data)=>{
   const {vision}=await selected(token);
   return request('https://api.openai.com/v1/responses',{authorization:'Bearer '+aiKey},{
     ...body,model:vision,...(vision==='gpt-6-luna'?{reasoning:{effort:'none'}}:{})});
 }
});
async function uploadTest(payload:Data,token:string,tester:string){
 if(payload?.confirm_cost!==true||typeof payload?.caption!=='string'||payload.caption.length>800||
   protectedMedia(payload.caption)||typeof payload?.data!=='string')
   return output({ok:false,error:'Guna fail ujian tanpa data sensitif dan sahkan caj Vision.'});
 try{
   const read=await analyse(mediaAPI(token),{tester},{data:payload.data,mime:payload.mime});
   return output({ok:true,ref:read.ref,summary:summary(read.result),cached:!!read.cached});
 }catch(e){return output({ok:false,error:mediaError((e as Error).message)});}
}
async function boundedBody(req:Request,limit:number){
 if(Number(req.headers.get('content-length'))>limit||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();
 let len=0,raw='';
 while(true){
   const {done,value}=await reader.read();
   if(done)return raw+decoder.decode();
   len+=value.length;
   if(len>limit){await reader.cancel();return null;}
   raw+=decoder.decode(value,{stream:true});
 }
}
async function infer(transcript:Data[],model:string){
 const data=await request('https://api.openai.com/v1/chat/completions',{authorization:'Bearer '+aiKey},{
    model,store:false,max_completion_tokens:100,...(model==='gpt-6-luna'?{reasoning_effort:'none'}:{}),
    response_format:{type:'json_schema',json_schema:{name:'shop_intent',strict:true,schema:{
      type:'object',additionalProperties:false,properties:{intent:{type:'string',enum:intents},language:{type:'string',enum:['ms','en']}},required:['intent','language']}}},
    messages:[{role:'system',content:classifyPrompt},{role:'user',content:JSON.stringify(transcript)}]});
 const choice=data.choices?.[0];
 if(choice?.finish_reason!=='stop'||choice?.message?.refusal)throw Error('NO_HINT');
 const h=JSON.parse(choice.message.content);
 if(!intents.includes(h?.intent)||!['ms','en'].includes(h.language))throw Error('INVALID_HINT');
 return {intent:h.intent,language:h.language};
}
async function productLink(k:Kind,marketplace:boolean,shop:string,insideShopee=false){
 // The wafer-only listing is distinct from the two-layer combo.
 const product=k==='wafer'&&marketplace&&insideShopee?{...products[k],listing:'25664013325'}:products[k];
 if(marketplace&&(!product.listing||shop!=='188218638'))return '';
 const slug=marketplace?'shopee-'+shop+'-'+product.listing:product.slug;
 const [row]=await db('products?is_published=eq.true&status=eq.active&slug=eq.'+slug+'&select=slug,shopee_url&limit=1');
 if(!row)return '';
 if(!marketplace)return 'https://shop.decocake.my/#/product/'+product.slug;
 return row.shopee_url==='https://shopee.com.my/product/'+shop+'/'+product.listing?row.shopee_url:'';
}
async function orderStatus(ref:string,c:Data,ctx:Data,shop:string) {
 if(c.channel==='shopee'){
   const candidate=ctx.marketplace_orders?.find((o:Data)=>o.order_sn===ref);
   if(!candidate||!shop||!c.external_customer_id)return '';
   const [row]=await db('marketplace_orders?provider=eq.shopee&order_sn=eq.'+ref+'&shop_id=eq.'+encodeURIComponent(shop)
     +'&buyer_user_id=eq.'+encodeURIComponent(c.external_customer_id)+'&select=current_status,buyer_username&limit=1');
   if(!row||await manualBuyer(row.buyer_username))return '';
   const labels:Record<string,string>={SHIPPED:'dalam penghantaran',COMPLETED:'selesai',CANCELLED:'dibatalkan',READY_TO_SHIP:'menunggu penghantaran'};
   const label=labels[row.current_status];
   return label?'Order '+ref+' '+label+'. Boleh semak perkembangan di bahagian pesanan Shopee ya.':'';
 }
 if(ctx.identity_status!=='matched'||!ctx.orders?.some((o:Data)=>o.order_no===ref))return '';
 const [row]=await db('orders?order_no=eq.'+ref+'&select=whatsapp_opt_in,status,fulfillment_stage,pickup_collected_at,pickup_ready_at,delivered_at,tracking&limit=1');
 if(!row?.whatsapp_opt_in||/cancel|void|refund/i.test(row.status))return '';
 if(row.pickup_collected_at)return 'Order '+ref+' dah diambil ya.';
 if(row.delivered_at)return 'Rekod penghantaran untuk '+ref+' menunjukkan parcel dah sampai.';
 if(row.pickup_ready_at&&[row.status,row.fulfillment_stage].includes('ready_for_pickup'))return 'Order '+ref+' dah boleh pickup 😊';
 if(row.fulfillment_stage==='shipped'&&/^[a-z0-9-]{6,35}$/i.test(row.tracking||''))return 'Order '+ref+' dah dipos. Nombor tracking '+row.tracking+'.';
 return '';
}
// OpenAI receives no buyer text, IDs, artwork, notes or amounts here.
// Each allowed sentence is grounded in the same checked facts. Insert the
// verified variant locally, after the model returns an allowed template.
async function phrase(p:Proposal,token:string,job:Data){
 const gate=await db('rpc/icetak_openai_access',{p_module_id:'customer-agent'});
 if(!gate?.allowed)return;
 const {chat}=await selected(token);
 const budget=await request(inbox,{'x-admin-window-token':token},{action:'budget',payload:job});
 if(!budget.data?.allowed)return;
 const payload=await request('https://api.openai.com/v1/chat/completions',{authorization:'Bearer '+aiKey},{
   model:chat,store:false,max_completion_tokens:220,...(chat==='gpt-6-luna'?{reasoning_effort:'none'}:{}),
   response_format:{type:'json_schema',json_schema:{name:'grounded_reply',strict:true,schema:{
     type:'object',properties:{reply:{type:'string',enum:p.choices}},required:['reply'],additionalProperties:false}}},
   messages:[{role:'system',content:'Write a warm, natural and concise shop reply using only one of the provided factual phrasings. Keep placeholders unchanged.'},
     {role:'user',content:JSON.stringify({language:p.language,intent:p.intent,options:p.choices})}]});
 const choice=payload.choices?.[0];
 if(choice?.finish_reason!=='stop'||choice.message?.refusal)return;
 const n=p.choices.indexOf(JSON.parse(choice.message.content).reply);
 return n>=0?n:undefined;
}

async function plan(b:Data,token:string) {
 const c=b.conversation;
 if(!c||!uuid.test(c.id)||!['whatsapp','shopee'].includes(c.channel)||!Array.isArray(c.messages)||c.messages.length>100)
   return output({ok:false},400);
 const [contexts,reviews,articles,words]=await Promise.all([
   db('rpc/icetak_ai_dashboard_context',{p_identities:[identity(c)]}),
   db('customer_design_review_jobs?conversation_id=eq.'+c.id+'&state=in.(queued,dispatching,delivery,waiting,attention)&resolved_at=is.null&select=id&limit=1'),
   db(publishedPath),db(wordingPath(c.channel))
 ]);
 const ctx=contexts[c.id];
 if(!ctx)throw Error('NO_CONTEXT');
 const messages=restorePrompts(history(c,ctx),words);
 const api=mediaAPI(token);
 const files:Data[]=messages.filter(eligible);
 for(const file of files)delete file.vision;
 const desk=b.action==='desk',draft=desk||b.draftOnly===true;
 const previous=files.filter(file=>desk&&uuid.test(file.id||'')||messages.indexOf(file)<messages.findLastIndex((m:Data)=>m.direction==='outbound'));
 if(previous.length&&(b.job?.lease||desk)){
   const cached=await api.bridge('lookup',{conversation_id:c.id,ids:previous.map(m=>m.id)}).catch(()=>({}));
   for(const m of previous)m.vision=cached?.[m.id];
 }
 let visual='';
 const readFile=async(m:Data)=>{
   if(!b.job?.id||!b.job?.lease)throw Error('DISABLED');
   const read=await analyse(api,{id:b.job.id,lease:b.job.lease,conversation_id:c.id,revision:c.revision,message_id:m.id});
   visual=summary(read.result)+(read.cached?' · cache':'');
   return read.result;
 };
 const ident=identity(c);
 const phone=String(ident.phone||'').replace(/\D/g,'').replace(/^0/,'60');
 const matched=c.channel==='whatsapp'&&phone&&ctx.identity_status==='matched'&&ctx.customer?.phone===phone&&(!ident.master_id||ident.master_id===ctx.customer.id);
 const profile=matched?await db('rpc/icetak_agent_history',{p_master:ctx.customer.id}):null;
 const orderFlow={...b.flow,profile};
 const facts={orderFlow,quote:(cart:Data)=>db('rpc/icetak_agent_quote',{p_cart:cart}),readFile,conversation:c,messages,context:ctx,articles,activeReview:reviews.length>0,
   status:(ref:string)=>orderStatus(ref,c,ctx,String(b.shop||'')),
   link:(k:Kind,marketplace:boolean)=>productLink(k,marketplace,c.channel==='shopee'?String(b.shop||''):'188218638',c.channel==='shopee'),
   price:async(k:Kind,size:string,style:string)=>Number(await db('rpc/icetak_quick_order_price',{
     p_kind:k,p_process:'Pre-order',p_size:size,p_style:style,p_review:'No Review'}))};
 // Read pre-purchase evidence before collecting sales details. Only Draft
 // may use order records to compose a post-purchase answer.
 const shop=String(b.shop||'');
 let checked:Data|null=draft?await orderContext(facts,{db,bridge:api.bridge,shop,pick:b.pick}).catch(()=>{
   console.warn('DRAFT_CONTEXT_UNAVAILABLE');
   return {order:undefined,match:'error',reason:'Rujukan order tak dapat disemak. Cuba semula sebelum sahkan butiran.',missing:[],choices:[],media:[],review:facts.activeReview};
 }):null;
 const evidence=checked;
 if(!draft&&c.channel==='shopee'&&shop&&c.external_customer_id&&!ctx.marketplace_orders?.length&&!ctx.case_order){
   checked={match:'none',review:facts.activeReview};
   await attachProduct(checked,facts,{db,bridge:api.bridge,shop});
 }
 // A first-time WhatsApp contact can obtain a read-only preview without
 // granting CRM access or manufacturing a profile for the acceptance RPC.
 const firstContact=draft&&c.channel==='whatsapp'&&checked?.match==='blocked'&&ctx.identity_status==='unmatched'&&
   !ctx.customer&&!c.master_id&&phone&&!ctx.orders?.length&&!ctx.marketplace_orders?.length&&!ctx.drafts?.length;
 if(checked?.product&&!checked.product.kind&&shop==='188218638'&&checked.product.id===products.printed.listing)
   checked.product.kind='printed';
 const eligibleSale=checked?.match==='none'&&!checked.review&&!checked.drafts?.length&&!checked.choices?.length;
 const sales=firstContact||eligibleSale?
   {draft,shop,product:checked?.product,listing:(url:string,item:Data)=>available(db,url,item)}:undefined;
 let result=await decide({...facts,sales});
 let engine=visual?'Vision + SOP':'SOP';
 if(evidence)mediaFacts(evidence,messages);
 const collecting=['Detail Shopee','Draf WhatsApp'].includes(result.source);
 const grounded=evidence&&!collecting?propose(facts,result,evidence):undefined;
 let phrasing=0;
 if(grounded){
   if(grounded.intent==='logistics'&&evidence?.order&&
       (c.channel==='whatsapp'&&evidence.order.kind==='icetak'||c.channel==='shopee'&&evidence.order.kind==='shopee')){
     const status=await facts.status(evidence.order.ref).catch(()=>'');
     if(status){grounded.choices=[status];grounded.reason='Status disemak pada rekod order pelanggan.';}
   }
   if(desk&&b.phrasing===1)phrasing=1;
   if(!desk&&grounded.choices.length>1&&!files.length&&aiKey&&b.job?.id&&b.job?.lease){
     const n=await phrase(grounded,token,b.job).catch(()=>undefined);
     if(n!==undefined){phrasing=n;engine='GPT + rekod';}
   }
   result=orderAnswer(grounded,phrasing);
 }else if(!collecting&&!files.length&&needsHelp(facts,result)&&aiKey&&b.job?.id&&b.job?.lease){
   try {
     const access=await db('rpc/icetak_openai_access',{p_module_id:'customer-agent'});
     const transcript=contextForGPT(messages);
     if(access.allowed&&transcript.at(-1)?.role==='customer'){
       const {chat}=await selected(token);
       const budget=await request(inbox,{'x-admin-window-token':token},{action:'budget',payload:b.job});
       if(budget.data?.allowed){
         const recommendation=await infer(transcript,chat);
         result=await helpReply(facts,result,recommendation);
         engine='GPT + SOP';
       }
     }
   }catch{engine='Fallback staf';}
 }
 // Only the authenticated Inbox worker or the desk can request staff suggestions.
 if(draft&&!grounded&&!collecting)result=assistDraft(facts,result);
 const display=renderReply(result,c.channel,words,articles);
 result={...result,text:display.text};
 if((result.action==='reply'||result.source==='Panduan draf')&&c.channel==='shopee'&&/whatsapp|wasap|decocake\.my|wa\.me|https?:\/\/(?!shopee\.com\.my\/product\/)/i.test(result.text))
   result=staff('Semak saluran');
 if(result.cart||(collecting&&c.channel==='whatsapp')||['prepaid','pickup','checkout'].includes(result.action)){
   const pending=await db('qrpay_order_drafts?conversation_id=eq.'+c.id+'&status=in.(pending_admin,ready_customer,change_requested,awaiting_payment)&select=id&limit=1');
   if(pending.length)result=staff('Draf aktif ditemui');
 }
 // Inbox staff can replay the current SOP without reserving GPT, sending,
 // changing an order or writing a new learning snapshot.
 const w=(result.action==='reply'||result.source==='Panduan draf')&&result.text===display.text?display.wording:undefined;
 const scope=evidence&&(collecting||grounded||evidence.order||'product' in evidence||evidence.choices.length||evidence.review)?
   {contextKey:await fingerprint(collecting?{evidence,preview:result.text}:evidence),phrasing,...(evidence.match==='staff'?{pick:b.pick}:{})}:{};
 if(b.action==='desk'){
   if(b.lesson){
     if(!w||!b.actor||w.answer!==b.lesson.before||w.version!==b.lesson.version)
       return output({ok:false,error:'Cadangan berubah. Jana semula dahulu.'});
     const change=correction({transcript:[{role:'assistant',index:0,result:display}]},
       {...w,index:0,before:w.answer,answer:b.lesson.answer},c.channel);
     if(!change.data)return output({ok:false,error:change.error});
     const saved=await db('rpc/icetak_agent_wording_save',{p_actor:b.actor,p_data:change.data});
     if(!saved?.version)return output({ok:false,error:'Versi, draf FAQ atau padanan berubah. Semak Knowledge.'});
     return output({ok:true,saved:saved.version,answer:change.data.answer});
   }
   return output({ok:true,...(b.references?{evidence:{...evidence,checkedAt:new Date().toISOString(),decision:result.reason||result.source}}:{}),
     result:{...result,...scope,engine,policy:revision,teachable:!!w,
     channels:w?.channels,wordingVersion:w?.version}});
 }
 if(result.action==='reply'&&!collecting&&!result.cart&&b.job?.id&&b.job?.lease)await db('rpc/reply_suggestion_remember',{p_data:{
   conversation_id:c.id,inbound_revision:c.inbound_revision,text:result.text,article_id:result.faq?.id??null,article_version:result.faq?.version??null}});
 return output({ok:true,result:{...result,...scope,visual,engine,policy:revision,teachable:!!w,channels:w?.channels,wordingVersion:w?.version}});
}

async function conversationTest(payload:Data,token:string,tester:string,save?:{actor:string;edit:Data}) {
 if(!validConversation(payload))return output({ok:false,error:'Semak saluran dan mesej ujian. Had 20 mesej, 800 aksara setiap mesej.'},400);
 const ids=payload.turns.flatMap(t=>t.ref?[t.ref]:[]);
 if(ids.length&&!tester)return output({ok:false},403);
 const refs=ids.length?await mediaAPI(token).bridge('lookup',{tester,ids}):{};
 if(ids.some(id=>!refs[id]))return output({ok:false,error:'Bacaan fail dah luput. Mulakan conversation baharu.'});
 const replay=async()=>{
   const [articles,words]=await Promise.all([db(publishedPath),db(wordingPath(payload.channel))]);
   return simulateConversation(payload,articles,{
     words,listing:(url:string,item:Data)=>available(db,url,item),quote:(cart:Data)=>db('rpc/icetak_agent_quote',{p_cart:cart}),
     link:(k:Kind,m:boolean)=>productLink(k,m,'188218638',payload.channel==='shopee'),
     price:async(k:Kind,size:string,style:string)=>Number(await db('rpc/icetak_quick_order_price',{
       p_kind:k,p_size:size,p_style:style,p_process:'Pre-order',p_review:'No Review'}))
   },refs);
 };
 try{
   const session=await replay();
   if(!save)return output({ok:true,session});
   const change=correction(session,save.edit,payload.channel);
   if(!change.data)return output({ok:false,error:change.error});
   const result=await db('rpc/icetak_agent_wording_save',{p_actor:save.actor,p_data:change.data});
   if(!result?.version)return output({ok:false,error:result?.error==='DRAFT'
     ?'FAQ ada draf belum diterbitkan. Semak Knowledge supaya draf tak ditimpa.'
     :result?.error==='DUPLICATE'?'Ayat ini sudah digunakan untuk langkah lain. Pilih ayat berbeza.'
     :'Versi dah berubah. Muat semula sesi sebelum simpan.'});
   const updated=await replay().catch(()=>null);
   const current=updated?.transcript.find((t:Data)=>t.role==='assistant'&&t.index===save.edit.index)?.result?.wording;
   const verified=current?.version===result.version&&current?.answer===change.data.answer;
   return output({ok:true,saved:result.version,verified,session:updated});
 }catch(e){
   if(['INVALID_CONVERSATION','CONVERSATION_COMPLETE','STAFF_REPLY_NOT_EXPECTED'].includes((e as Error).message))
     return output({ok:false,error:'Sesi ujian berubah. Mulakan conversation baharu atau semak balasan staf.'},400);
   throw e;
 }
}

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return output({ok:true});
 if(req.method!=='POST')return output({ok:false},405);
 try{
   const internal=req.headers.get('x-admin-window-token');
   const authorization=req.headers.get('authorization')||'';
   if(!internal&&!authorization.startsWith('Bearer '))return output({ok:false},401);
   const [setting]=await db('private_runtime_settings?setting_key=eq.admin_window_bridge_token&select=setting_value&limit=1');
   const token=setting?.setting_value;
   if(!token)throw Error('NO_BRIDGE');
   if(internal){
     if(token!==internal)return output({ok:false},401);
     const raw=await boundedBody(req,maxRequest);
     if(!raw)return output({ok:false},413);
     const body=JSON.parse(raw);
     if(body.action==='desk')return await plan({...body,job:undefined},token);
     if(body.action==='save_wording')return output({ok:false},403);
     if(body.action==='analyse_media')return await uploadTest(body.payload,token,qa);
     if(body.action==='conversation'){
       if(raw.length>24000)return output({ok:false},413);
       return await conversationTest(body.payload,token,qa);
     }
     if(body.action==='complete_order'){
       const event=await mediaAPI(token).bridge('accept',{id:body.job?.id,lease:body.job?.lease});
       if(!hasReferences(event))return output({ok:false});
       const saved=await db('rpc/icetak_agent_accept',{p_event:event});
       return saved?.draft_id?output({ok:true,saved}):output({ok:false});
     }
     if(body.action==='health'){
       const access=await db('rpc/icetak_openai_access',{p_module_id:'customer-agent'});
       const data=await request(inbox,{'x-admin-window-token':token},{action:'snapshot',payload:{state:'health'}});
       const settings=data.data?.settings;
       const available=body.verify_models&&access.allowed?await Promise.all(models.map(async m=>[m,await modelAvailable(m)])):undefined;
       return output({ok:true,gpt_configured:!!aiKey&&access.allowed===true,model:settings.chat_model||fallbackModel,visionModel:settings.vision_model||fallbackModel,available,order_options:settings.order_options,vision_enabled:settings.vision_enabled,enabled:settings.enabled,channels:[settings.shopee,settings.whatsapp]});
     }
     return await plan(body,token);
   }
   const user=await request(base+'/auth/v1/user',{apikey:key,authorization}).catch(()=>null);
   if(!user?.id)return output({ok:false},401);
   const [admin]=await db('admin_users?auth_user_id=eq.'+user.id+'&is_active=eq.true&select=role,username&limit=1');
   if(!admin)return output({ok:false},403);
   const [row]=await db('admin_permissions?username=eq.'+encodeURIComponent(admin.username)+'&select=permissions&limit=1');
   const permissions=Array.isArray(row?.permissions)?row.permissions:[];
   const manage=admin.role==='owner'||permissions.includes('manage_admins');
   const takeover=manage||permissions.includes('manage_customers');
   if(!takeover&&!permissions.includes('view_customers'))return output({ok:false},403);
   const raw=await boundedBody(req,takeover?maxRequest:72000);
   if(!raw)return output({ok:false},413);
   const {action,payload={}}=JSON.parse(raw);
   if(action==='analyse_media')return takeover?await uploadTest(payload,token,user.id):output({ok:false},403);
   if(action==='save_wording'){
     if(!manage)return output({ok:false},403);
     if(raw.length>32000||!payload.edit||!payload.session)return output({ok:false,error:'Semak sesi dan ayat.'},400);
     return await conversationTest(payload.session,token,user.id,{actor:admin.username,edit:payload.edit});
   }
   if(raw.length>24000)return output({ok:false},413);
   if(action==='models'||action==='set_models'){
     if(!manage)return output({ok:false},403);
     if(action==='set_models'){
       const picks=[...new Set<string>([payload.chat,payload.vision])];
       if(!Number.isInteger(payload.version)||picks.some(m=>!models.includes(m))||
          !(await Promise.all(picks.map(modelAvailable))).every(Boolean))return output({ok:false,error:'Akses model belum dapat disahkan. Tetapan asal dikekalkan.'});
       const saved=await request(inbox,{'x-admin-window-token':token},{action,payload,actor:admin.username});
       if(saved.data?.error)return output({ok:false,error:'Tetapan berubah. Muat semula dahulu.'});
     }
     return output({ok:true,data:await selected(token),models});
   }
   if(action==='alerts'||action==='waiting'){
     const data=await request(inbox,{'x-admin-window-token':token},{action,payload:{offset:payload.offset},actor:admin.username});
     return output({...data,takeover});
   }
   if(action==='profile'&&uuid.test(payload.id))return output({ok:true,manage,profile:await db('rpc/icetak_agent_history',{p_master:payload.id})});
   if(action==='candidates'&&manage)return output({ok:true,rows:await db('rpc/icetak_agent_candidates',{})});
   if(action==='preferences'&&manage){
     const saved=await db('rpc/icetak_agent_preferences',{p_updates:payload.updates,p_actor:admin.username}).catch(()=>null);
     return saved?.saved?output({ok:true,...saved}):output({ok:false,error:'Profil berubah atau belum layak. Muat semula.'});
   }
   if(!['snapshot','save','pause','test','preview','conversation'].includes(action))return output({ok:false},400);
   if((['save','preview'].includes(action)&&!manage)||(action==='pause'&&!takeover))return output({ok:false},403);
   if(action==='conversation')return await conversationTest(payload,token,takeover?user.id:'');
   if(action==='test'||action==='preview'){
     const message=String(payload.message||'').trim();
     const channel=payload.channel;
     if(!message||message.length>800||!['whatsapp','shopee'].includes(channel))return output({ok:false,error:'Semak mesej ujian.'},400);
     const [articles,words]=await Promise.all([db(publishedPath),db(wordingPath(channel))]);
     const read={words,
       link:(k:Kind,m:boolean)=>productLink(k,m,'188218638',payload.channel==='shopee'),
       price:async(k:Kind,size:string,style:string)=>Number(await db('rpc/icetak_quick_order_price',{
         p_kind:k,p_size:size,p_style:style,p_process:'Pre-order',p_review:'No Review'}))};
     if(action==='preview')return output(await previewCorrection({...payload,message},articles,read));
     const result=await simulate(message,channel,articles,read);
     let article=null;
     if(manage&&result.faq?.id){
       const [row]=await db('reply_knowledge?id=eq.'+result.faq.id+'&select=id,draft,version,published,published_version&limit=1');
       if(!row||row.published_version!==result.faq.version)return output({ok:false,error:'FAQ berubah. Uji semula.'});
       article=row;
     }
     const editable=manage&&await canTeach(message,channel,articles,result);
     if(editable&&!article&&message.length<=200){
       const rows=await db('reply_knowledge?published=is.null&draft->>title=eq.'+encodeURIComponent(message)
         +'&select=id,draft,version,published,published_version&limit=10');
       const drafts=rows.filter((r:Data)=>r.draft?.channels?.includes(channel));
       if(drafts.length===1)article=drafts[0];
     }
     return output({ok:true,result,article,editable});
   }
   const result=await request(inbox,{'x-admin-window-token':token},{action,payload,actor:admin.username});
   const access=await db('rpc/icetak_openai_access',{p_module_id:'customer-agent'}).catch(()=>({allowed:false}));
   return output({...result,manage,takeover,ai:!!aiKey&&access.allowed,model:result.data?.settings?.chat_model||fallbackModel,
      visionModel:result.data?.settings?.vision_model||fallbackModel,rules:[...rules,...whatsappRules],products});
 }catch{return output({ok:false,error:'Semakan gagal. Muat semula tetapan.'},503);}
});
