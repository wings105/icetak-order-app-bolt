import { whatsappRules } from './dialogue.ts';
import { canTeach, previewCorrection, publishedPath, revision, simulate, simulateConversation, validConversation } from './simulator.ts';
import { installOpenAiTelemetry } from '../_shared/openai-telemetry.mjs';
import { identity } from '../admin-ai-dashboard/analysis.ts';
import { decide, history, manualBuyer, instructions, products, rules, staff, type Data, type Kind } from './policy.ts';

const base=Deno.env.get('SUPABASE_URL')!;
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const model=Deno.env.get('ICETAK_CUSTOMER_MODEL')||'gpt-4.1-mini';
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
 return res.json();
}
const db=(path:string,data?:Data)=>request(base+'/rest/v1/'+path,{apikey:key,authorization:'Bearer '+key},data);
async function infer(messages:Data[],whatsapp:boolean){
 const transcript=messages.filter(m=>m.direction==='inbound').slice(-5).map(m=>
   String(m.text_content||'').replace(/(?:alamat|address|e-?mail|no tel|phone|nama penuh|akaun)\s*[:=-]?.*/gi,'[…]').replace(/\+?\d(?:[\s-]?\d){6,}/g,'[…]').replace(/https?:\/\/\S+|\S+@\S+|\d{7,}/gi,'[…]').slice(0,280));
 const data=await request('https://api.openai.com/v1/chat/completions',{authorization:'Bearer '+aiKey},{
    model,store:false,max_completion_tokens:220,response_format:{type:'json_object'},
    messages:[{role:'system',content:instructions(whatsapp)},{role:'user',content:JSON.stringify(transcript)}]});
 return JSON.parse(data.choices[0].message.content);
}
async function productLink(k:Kind,marketplace:boolean,shop:string){
 const product=products[k];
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
async function plan(b:Data,token:string) {
 const c=b.conversation;
 if(!c||!uuid.test(c.id)||!['whatsapp','shopee'].includes(c.channel)||!Array.isArray(c.messages)||c.messages.length>100)
   return output({ok:false},400);
 const [contexts,reviews,articles]=await Promise.all([
   db('rpc/icetak_ai_dashboard_context',{p_identities:[identity(c)]}),
   db('customer_design_review_jobs?conversation_id=eq.'+c.id+'&state=in.(queued,dispatching,delivery,waiting,attention)&resolved_at=is.null&select=id&limit=1'),
   db(publishedPath)
 ]);
 const ctx=contexts[c.id];
 if(!ctx)throw Error('NO_CONTEXT');
 const messages=history(c,ctx);
 const facts={conversation:c,messages,context:ctx,articles,activeReview:reviews.length>0,
   status:(ref:string)=>orderStatus(ref,c,ctx,String(b.shop||'')),
   link:(k:Kind,marketplace:boolean)=>productLink(k,marketplace,c.channel==='shopee'?String(b.shop||''):'188218638'),
   price:async(k:Kind,size:string,style:string)=>Number(await db('rpc/icetak_quick_order_price',{
     p_kind:k,p_process:'Pre-order',p_size:size,p_style:style,p_review:'No Review'}))};
 let result=await decide(facts);
 let engine='SOP';
 if(result.reason==='Semak soalan pelanggan'&&aiKey&&b.job?.id&&b.job?.lease){
   try {
     const access=await db('rpc/icetak_openai_access',{p_module_id:'customer-agent'});
     if(access.allowed){
       const budget=await request(inbox,{'x-admin-window-token':token},{action:'budget',payload:b.job});
       if(budget.data?.allowed){
         const recommendation=await infer(messages,c.channel==='whatsapp');
         result=await decide({...facts,recommendation});
         engine='GPT + SOP';
       }
     }
   }catch{engine='Fallback staf';}
 }
 if(result.action==='reply'&&c.channel==='shopee'&&/whatsapp|wasap|decocake\.my|wa\.me|https?:\/\/(?!shopee\.com\.my\/product\/)/i.test(result.text))
   result=staff('Semak saluran');
 if(['prepaid','pickup'].includes(result.action)){
   const pending=await db('qrpay_order_drafts?conversation_id=eq.'+c.id+'&status=in.(pending_admin,ready_customer,change_requested,awaiting_payment)&select=id&limit=1');
   if(pending.length)result=staff('Draf aktif ditemui');
 }
 if(result.action==='reply'&&b.job?.id&&b.job?.lease)await db('rpc/reply_suggestion_remember',{p_data:{
   conversation_id:c.id,inbound_revision:c.inbound_revision,text:result.text,article_id:result.faq?.id??null,article_version:result.faq?.version??null}});
 return output({ok:true,result:{...result,engine,policy:revision}});
}

async function conversationTest(payload:Data) {
 if(!validConversation(payload))return output({ok:false,error:'Semak saluran dan mesej ujian. Had 20 mesej, 800 aksara setiap mesej.'},400);
 const articles=await db(publishedPath);
 try{
   const session=await simulateConversation(payload,articles,{
     link:(k:Kind,m:boolean)=>productLink(k,m,'188218638'),
     price:async(k:Kind,size:string,style:string)=>Number(await db('rpc/icetak_quick_order_price',{
       p_kind:k,p_size:size,p_style:style,p_process:'Pre-order',p_review:'No Review'}))
   });
   return output({ok:true,session});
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
     const raw=await req.text();
     const body=JSON.parse(raw);
     if(body.action==='conversation'){
       if(raw.length>18000)return output({ok:false},413);
       return await conversationTest(body.payload);
     }
     if(body.action==='health'){
       const access=await db('rpc/icetak_openai_access',{p_module_id:'customer-agent'});
       const data=await request(inbox,{'x-admin-window-token':token},{action:'snapshot',payload:{state:'health'}});
       return output({ok:true,gpt_configured:!!aiKey&&access.allowed===true,model,enabled:data.data?.settings?.enabled,channels:[data.data?.settings?.shopee,data.data?.settings?.whatsapp]});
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
   const raw=await req.text();
   if(raw.length>18000)return output({ok:false},413);
   const {action,payload={}}=JSON.parse(raw);
   if(!['snapshot','save','pause','test','preview','conversation'].includes(action))return output({ok:false},400);
   if((['save','preview'].includes(action)&&!manage)||(action==='pause'&&!takeover))return output({ok:false},403);
   if(action==='conversation')return await conversationTest(payload);
   if(action==='test'||action==='preview'){
     const message=String(payload.message||'').trim();
     const channel=payload.channel;
     if(!message||message.length>800||!['whatsapp','shopee'].includes(channel))return output({ok:false,error:'Semak mesej ujian.'},400);
     const articles=await db(publishedPath);
     const read={
       link:(k:Kind,m:boolean)=>productLink(k,m,'188218638'),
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
   return output({...result,manage,takeover,ai:!!aiKey&&access.allowed,model,rules:[...rules,...whatsappRules],products});
 }catch{return output({ok:false,error:'Semakan gagal. Muat semula tetapan.'},503);}
});
