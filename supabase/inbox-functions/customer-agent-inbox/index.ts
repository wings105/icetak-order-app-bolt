import {retrieve} from './media.ts';
import {work} from './worker.ts';
type Data=Record<string,any>;
const base=Deno.env.get('SUPABASE_URL')!;
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const order='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/';
const here=base+'/functions/v1/';
const out=(data:Data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
async function call(url:string,headers:Record<string,string>,data?:Data,timeout=10000){
 const r=await fetch(url,{method:data?'POST':'GET',headers:{...headers,'content-type':'application/json'},
  body:data?JSON.stringify(data):undefined,redirect:'error',signal:AbortSignal.timeout(timeout)});
 if(!r.ok)throw Error('REQUEST_FAILED');
 return await r.json();
}
const db=(path:string,data?:Data)=>call(base+'/rest/v1/'+path,{apikey:key,authorization:'Bearer '+key},data);
Deno.serve(async req=>{
 const token=req.headers.get('x-admin-window-token');
 if(req.method!=='POST'||!token)return out({ok:false},401);
 try{
   const rows=await db('private_runtime_settings?setting_key=in.(admin_window_bridge_token,qrpay_ai_worker_token)&select=setting_key,setting_value');
   const settings=Object.fromEntries(rows.map((r:Data)=>[r.setting_key,r.setting_value]));
   if(token!==settings.admin_window_bridge_token)return out({ok:false},401);
   const {action,payload={},actor}=await req.json();
   const handoff=['hold','hold_done','pause','alerts','waiting','models','set_models'];
   const rpc=(op:string,data:Data)=>db(handoff.includes(op)?'rpc/icetak_agent_handoff':['read','save','receipt','accept'].includes(op)?'rpc/icetak_agent_buttons':'rpc/icetak_customer_agent',{p_action:op,p_data:data,p_actor:actor||'worker'});
   const vision=(op:string,data:Data)=>db('rpc/icetak_agent_media',{p_action:op,p_data:data,p_actor:actor||'worker'});
   if(action==='draft_links'){
     // A link is a hint only. Order System independently checks ownership.
     // Keep URLs, names, phone numbers, addresses and other chats out of this read.
     const id=String(payload.conversation_id||'');
     if(!/^[a-f0-9-]{36}$/i.test(id))return out({ok:false},400);
     const links:Data[]=await db('conversation_order_links?conversation_id=eq.'+id+
       '&source_project=eq.icetak-order-system&unlinked_at=is.null&select=order_no,order_system_order_id,is_primary,match_method,external_order_id&order=is_primary.desc,linked_at.desc&limit=24');
     const refs=links.map(x=>x.order_no).filter(x=>/^(?:IC\d{6}-\d{4,8}|\d{6}[A-Z0-9]{8})$/i.test(x));
     const rows:Data[]=refs.length?await db('external_order_summaries?source_project=eq.icetak-order-system&order_no=in.('+refs.join(',')+
       ')&select=id,order_no,order_system_order_id,source_channel,external_order_id&limit=48'):[];
     const data=links.flatMap(l=>{
       const hit=rows.filter(r=>r.order_no===l.order_no&&r.external_order_id===l.external_order_id&&
         (!l.order_system_order_id||r.order_system_order_id===l.order_system_order_id));
       if(hit.length!==1||!hit[0].order_system_order_id)return [];
       const h=hit[0];
       return [{ref:h.order_no,id:h.order_system_order_id,summary:h.id,channel:h.source_channel,
         primary:l.is_primary===true&&['manual','exact_order_id'].includes(l.match_method)}];
     });
     return out({ok:true,data});
   }
   if(['snapshot','budget','lookup','begin','complete'].includes(action))return out({ok:true,data:await vision(action,payload)});
   if(['pause','save','accept','alerts','waiting','models','set_models'].includes(action))return out({ok:true,data:await rpc(action,payload)});
   if(action==='media'){
     const cfg=await vision('settings',{});
     if(!cfg?.vision_enabled||!cfg.enabled||!cfg.vision_limit||!cfg.daily_limit)return out({ok:true,data:{error:'DISABLED'}});
     const read=await rpc('read',payload);
     if(read.error||read.conversation?.id!==payload.conversation_id)return out({ok:false},403);
     if(read.conversation.channel==='whatsapp'){
       const allow=await call(order+'automation-order-policy',{'x-automation-token':settings.qrpay_ai_worker_token},{conversation_id:read.conversation.id});
       if(allow.ok!==true||allow.can_send!==true)return out({ok:true,data:{error:'POLICY'}});
     }
     return out({ok:true,data:await retrieve(payload,read,cfg,db,base,key)});
   }
   if(action!=='process')return out({ok:false},400);
   const t=settings.qrpay_ai_worker_token;
   if(!t)throw Error('WORKER_UNAVAILABLE');
   const jobs=await rpc('claim',{});
   const bridge={'x-admin-window-token':token};
   const results=await Promise.allSettled(jobs.map((job:Data)=>work(job,{
     checkout:job=>call(order+'customer-agent',bridge,{action:'complete_order',job},45000),
     rpc,plan:b=>call(order+'customer-agent',bridge,b,41000),
     policy:b=>call(order+'automation-order-policy',{'x-automation-token':t},b),
     whatsapp:b=>call(here+'external-whatsapp-send',{'x-icetak-key':t,'x-client-id':'icetak-automation'},b,35000),
     shopee:b=>call(here+'ai-dashboard-bridge',bridge,b,44000),
     draft:b=>call(here+'order-draft-trigger',{'x-order-draft-token':t},b,65000)
   })));
   return out({ok:true,claimed:jobs.length,errors:results.filter(r=>r.status==='rejected').length});
 }catch{return out({ok:false,error:'WORKER_UNAVAILABLE'},503);}
});
