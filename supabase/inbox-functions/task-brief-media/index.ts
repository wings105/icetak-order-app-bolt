import { priorForReview } from './prior-review.mjs';
import { loadExactWhatsAppBsuid, supplementAcrylicWhatsApp } from './exact-whatsapp-order.mjs';
// Read-only cached media signing for the Order project's exact task/session brief gateway.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {selectApprovedPreview} from './approved-preview.mjs';
const base=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const headers={apikey:key,authorization:`Bearer ${key}`,'content-type':'application/json'};
const out=(data:unknown,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
async function call(path:string,body?:unknown){const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const d=await r.json();if(!r.ok)throw Error('MEDIA_UNAVAILABLE');return d;}

const imageMime=(mime:string)=>/^image\/(?:png|jpeg|webp|gif)$/i.test(mime);
async function imageKey(secret:string){return crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
const imagePayload=(id:string)=>new TextEncoder().encode('icetak-brief-image-v1:'+id);
async function imageToken(id:string,secret:string){
 const bytes=await crypto.subtle.sign('HMAC',await imageKey(secret),imagePayload(id));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
async function verifyImageToken(id:string,value:string,secret:string){
 if(!/^[a-f0-9]{64}$/.test(value))return false;
 return crypto.subtle.verify('HMAC',await imageKey(secret),new Uint8Array(value.match(/../g)!.map(x=>parseInt(x,16))),imagePayload(id));
}
async function openImage(req:Request){
 const params=new URL(req.url).searchParams,id=params.get('image')||'',signature=params.get('token')||'';
 if(!/^\d{1,40}$/.test(id))return out({ok:false,error:'INVALID_IMAGE'},400);
 const rows=await call('/rest/v1/private_runtime_settings?setting_key=eq.admin_window_bridge_token&select=setting_value&limit=1');
 const secret=rows[0]?.setting_value;
 if(!secret||!await verifyImageToken(id,signature,secret))return out({ok:false,error:'INVALID_IMAGE_LINK'},403);
 const cached=await call('/rest/v1/message_media?provider_media_id=eq.'+id+'&download_status=eq.ready&select=storage_path,mime_type&order=updated_at.desc&limit=1');
 const file=cached[0];
 if(!file?.storage_path||!imageMime(file.mime_type||''))return out({ok:false,error:'IMAGE_UNAVAILABLE'},404);
 const path=String(file.storage_path).split('/').map(encodeURIComponent).join('/');
 const response=await fetch(base+'/storage/v1/object/authenticated/whatsapp-media/'+path,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok){await response.body?.cancel();return out({ok:false,error:'IMAGE_UNAVAILABLE'},404);}
 return new Response(response.body,{headers:{'content-type':file.mime_type,'content-disposition':'inline; filename="icetak-'+id+'"','cache-control':'private, max-age=3600','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'}});
}

Deno.serve(async req=>{
 if(req.method==='GET'){try{return await openImage(req);}catch{return out({ok:false,error:'IMAGE_UNAVAILABLE'},503);}}
 if(req.method!=='POST')return out({ok:false},405);
 try{
  const rows=await call('/rest/v1/private_runtime_settings?setting_key=eq.admin_window_bridge_token&select=setting_value&limit=1');
  const token=req.headers.get('x-admin-window-token');if(!token||token!==rows[0]?.setting_value)return out({ok:false},401);
  const input=await req.json();
  if(input.action==='chat_links'){
   const ids=input.message_ids;
   if(!Array.isArray(ids)||!ids.length||ids.length>150||ids.some((id:unknown)=>typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id)))return out({ok:false,error:'INVALID_MESSAGE_IDS'},400);
   const messages=await call('/rest/v1/messages?id=in.('+ids.join(',')+')&channel=eq.whatsapp&direction=eq.inbound&is_history=eq.false&select=id,conversation_id&limit=150');
   const conversations=[...new Set(messages.map((m:any)=>m.conversation_id))];
   if(!conversations.length)return out({ok:true,whatsapp_url:null});
   const chats=await call('/rest/v1/conversations?id=in.('+conversations.join(',')+')&channel=eq.whatsapp&select=external_customer_id,metadata&limit=150');
   const phones=[...new Set(chats.map((c:any)=>String(c.metadata?.whatsapp_phone||c.external_customer_id||'').replace(/@(?:s\.whatsapp\.net|c\.us)$/,'').replace(/^\+/,'')))];
   const phone=phones.length===1&&/^[1-9]\d{7,14}$/.test(String(phones[0]))?phones[0]:null;
   return out({ok:true,whatsapp_url:phone?'https://wa.me/'+phone:null});
  }
  if(input.action==='buyer_note'){
   const order=String(input.order_sn||'').trim(), shop=String(input.shop_id||'').trim();
   if(!/^[0-9A-Z]{10,24}$/.test(order)||!/^[0-9]{1,20}$/.test(shop))return out({ok:false,error:'INVALID_ORDER_ID'},400);
   const configs=await call('/rest/v1/private_runtime_settings?setting_key=eq.'+
      encodeURIComponent(shop==='188218638'?'shopee_chat_direct_config':'shopee_chat_direct_config:'+shop)+
      '&select=setting_value&limit=1');
   const config=JSON.parse(String(configs?.[0]?.setting_value||'{}'));
   if(config.enabled!==true||String(config.shop_id)!==shop||config.environment!=='production'
    ||!config.partner_id||!config.partner_key||!config.access_token)return out({ok:true,available:false,reason:'SHOPEE_CONFIG_UNAVAILABLE'});
   const path='/api/v2/order/get_order_detail',time=Math.floor(Date.now()/1000),partner=String(config.partner_id);
   const keyBytes=new TextEncoder().encode(String(config.partner_key));
   const k=await crypto.subtle.importKey('raw',keyBytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
   const bytes=await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(partner+path+time+String(config.access_token)+shop));
   const signature=Array.from(new Uint8Array(bytes)).map(x=>x.toString(16).padStart(2,'0')).join('');
   const params=new URLSearchParams({partner_id:partner,timestamp:String(time),access_token:String(config.access_token),
     shop_id:shop,sign:signature,order_sn_list:order,response_optional_fields:'buyer_user_id,buyer_username'});
   const remote=await fetch('https://partner.shopeemobile.com'+path+'?'+params,{
     headers:{'accept':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)
   });
   if(!remote.ok)return out({ok:true,available:false,reason:'SHOPEE_HTTP_'+remote.status});
   const data=await remote.json();
   if(data.error)return out({ok:true,available:false,reason:'SHOPEE_PROVIDER_ERROR'});
   const matches=(data.response?.order_list||[]).filter((o:Record<string,unknown>)=>String(o.order_sn)===order);
   if(matches.length!==1)return out({ok:true,available:false,reason:'ORDER_NOT_VERIFIED'});
   return out({ok:true,available:true,order_sn:order,shop_id:shop,
      buyer_note:typeof matches[0].message_to_seller==='string'?matches[0].message_to_seller.slice(0,2000):'',
      buyer_user_id:matches[0].buyer_user_id==null?null:String(matches[0].buyer_user_id)});
  }

  if(input.action==='order_proof'){
   const order=String(input.order_sn||'').trim(),placed=String(input.placed_at||''),buyer=String(input.buyer_user_id||'').trim();
   const placedMs=Date.parse(placed);
   if(!/^[A-Z0-9]{10,24}$/.test(order)||!Number.isFinite(placedMs))
    return out({ok:false,error:'INVALID_ORDER_PROOF_INPUT'},400);
   const wa=Date.parse(placed)>=Date.parse("2026-12-16T00:17:14Z")?await loadExactWhatsAppBsuid(call,{order_no:order,buyer_user_id:buyer,placed_at:placed}):{matched:false,reason:"BEFORE_BSUID_ROLLOUT"};
   const scope={provider:"shopee",order_no:order,placed_at:placed,buyer_user_id:buyer};
   if(wa.matched)return out({ok:true,...await priorForReview(call,scope,wa)});
   if(['MULTIPLE_EXACT_WHATSAPP_ORDER_LINKS','MULTIPLE_LINKED_ORDERS','EXACT_WHATSAPP_CONTEXT_TRUNCATED','WHATSAPP_BSUID_CONVERSATION_MISMATCH','WHATSAPP_BSUID_IDENTITY_UNVERIFIED'].includes(wa.reason))
    return out({ok:true,...wa});
   const linked=await call('/rest/v1/conversation_order_links?order_no=eq.'+encodeURIComponent(order)+
     '&unlinked_at=is.null&select=conversation_id,match_method,match_confidence&limit=3');
   if(linked.length!==1||!['exact_order_id','buyer_id'].includes(String(linked[0].match_method))||Number(linked[0].match_confidence)<0.99)
    return out({ok:true,matched:false,reason:'NO_UNAMBIGUOUS_ORDER_LINK'});
   const conversation=String(linked[0].conversation_id);
   if(!/^[0-9a-f-]{36}$/i.test(conversation))return out({ok:true,matched:false});
   // A 99% buyer-id match is usable only if the order's actual Shopee buyer ID
   // matches the exact conversation identity, and no competing order is bound.
   if(linked[0].match_method==='buyer_id'){
    if(!/^\d{3,20}$/.test(buyer))return out({ok:true,matched:false,reason:'BUYER_ID_REQUIRED'});
    const profiles=await call('/rest/v1/conversations?id=eq.'+conversation+
      '&channel=eq.shopee&select=external_customer_id&limit=1');
    if(profiles.length!==1||String(profiles[0].external_customer_id)!==buyer)
     return out({ok:true,matched:false,reason:'BUYER_ID_MISMATCH'});
    const competing=await call('/rest/v1/external_order_summaries?shopee_buyer_id=eq.'+buyer+
      '&order_no=neq.'+encodeURIComponent(order)+'&active_order=eq.true&select=order_no&limit=2');
    if(competing.length)return out({ok:true,matched:false,reason:'COMPETING_ACTIVE_ORDER'});
   }
   const others=await call('/rest/v1/conversation_order_links?conversation_id=eq.'+conversation+
     '&unlinked_at=is.null&select=order_no&limit=10');
   if(others.some((x:{order_no:string})=>x.order_no!==order))
    return out({ok:true,matched:false,reason:'MULTIPLE_LINKED_ORDERS'});
   const from=new Date(placedMs-60*60*1000).toISOString();
   const items=await call('/rest/v1/messages?conversation_id=eq.'+conversation+
     '&direction=eq.inbound&is_history=eq.false&created_at=gte.'+encodeURIComponent(from)+
     '&select=id,conversation_id,channel,direction,text_content,caption,created_at,message_type,media_url,is_history'+
     '&order=created_at.asc&limit=100');
   const proof={matched:true,match_method:linked[0].match_method,conversation_id:conversation,messages:items};
   return out({ok:true,...await priorForReview(call,scope,proof)});
  }
  if(input.action==='acrylic_context'){
   const existing=await call('/rest/v1/rpc/icetak_acrylic_brief_context',{p_scope:input.scope});
   const ctx=Date.parse(String(input.scope?.placed_at??""))>=Date.parse("2026-12-16T00:17:14Z")?await supplementAcrylicWhatsApp(call,input.scope,existing):existing;
   return out({ok:true,context:await priorForReview(call,input.scope,ctx)});
  }
  if(input.action==='print_shopee_context'){
   return out({ok:true,context:await call('/rest/v1/rpc/icetak_print_brief_shopee_context',{p_scope:input.scope})});
  }
  if(input.action==='approved_direct_preview'){
   const order=String(input.order_no||''),orderId=String(input.order_id||''),conversation=String(input.conversation_id||'');
   const placed=Date.parse(String(input.placed_at||'')), now=Date.now();
   const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
   if(!/^IC[0-9]{6}-[0-9]{4}$/.test(order)||!idPattern.test(orderId)||!idPattern.test(conversation)||
      !Number.isFinite(placed)||placed>now||placed<now-7*86400000)return out({ok:true,preview:null});
   const links=await call('/rest/v1/conversation_order_links?conversation_id=eq.'+conversation+
    '&unlinked_at=is.null&select=order_no,order_system_order_id&limit=41');
   if(links.length>=41||!links.some((l:any)=>l.order_no===order&&l.order_system_order_id===orderId))return out({ok:true,preview:null});
   const other=[...new Set<string>(links.map((l:any)=>String(l.order_no||'')).filter((r:string)=>r!==order&&/^(?:IC[0-9]{6}-[0-9]{4}|[0-9A-Z]{12,24})$/.test(r)))];
   if(other.length){
    const siblings=await call('/rest/v1/external_order_summaries?order_no=in.('+other.join(',')+
      ')&or=(active_order.eq.true,placed_at.gte.'+encodeURIComponent(new Date(placed).toISOString())+')&select=order_no&limit=1');
    if(siblings.length)return out({ok:true,preview:null});
   }
   const after=encodeURIComponent(new Date(placed).toISOString());
   const messages=await call('/rest/v1/messages?conversation_id=eq.'+conversation+
    '&channel=eq.whatsapp&is_history=eq.false&created_at=gte.'+after+
    '&select=id,direction,provider_message_id,reply_to_provider_message_id,sent_at,created_at,message_type,status,text_content,caption,raw_payload,is_history'+
    '&order=created_at.asc&limit=201');
   const end=input.end_at?Math.min(Date.parse(String(input.end_at)),now+1):now+1;
   return out({ok:true,preview:selectApprovedPreview(messages,placed,end,now)});
  }
  if(input.action==='direct_context'){
   if(!input.scope||input.scope.eligible!==true||!/^([0-9a-f-]{36})$/i.test(String(input.scope.order_id||'')))return out({ok:false,error:'INVALID_DIRECT_SCOPE'},400);
   return out({ok:true,context:await call('/rest/v1/rpc/icetak_autobrief_whatsapp_context',{p_scope:input.scope})});
  }

  if(input.action==='group_context'){
   const reference=String(input.order_no||'').trim();
   if(!/^[A-Za-z0-9-]{8,32}$/.test(reference))return out({ok:false,error:'INVALID_GROUP_ORDER'},400);
   const current=await call('/rest/v1/external_order_summaries?order_no=eq.'+encodeURIComponent(reference)+
    '&select=order_no,shop_id,shopee_buyer_id,customer_phone_normalized,placed_at&limit=2');
   if(current.length!==1)return out({ok:true,available:false,reason:'GROUP_ORDER_IDENTITY_UNAVAILABLE'});
   const root=current[0],identity=[];
   if(/^\d{3,20}$/.test(String(root.shopee_buyer_id||''))&&/^\d{1,20}$/.test(String(root.shop_id||'')))
    identity.push('and(shopee_buyer_id.eq.'+root.shopee_buyer_id+',shop_id.eq.'+root.shop_id+')');
   if(/^60\d{8,11}$/.test(String(root.customer_phone_normalized||'')))
    identity.push('customer_phone_normalized.eq.'+root.customer_phone_normalized);
   if(!identity.length)return out({ok:true,available:false,reason:'GROUP_IDENTITY_UNAVAILABLE'});
   const orders=await call('/rest/v1/external_order_summaries?active_order=eq.true&or=('+identity.join(',')+
    ')&select=order_no,placed_at,items&order=placed_at.asc&limit=13');
   if(orders.length>12)return out({ok:true,available:false,reason:'GROUP_TOO_LARGE'});
   if(!orders.some((o:any)=>o.order_no===reference))return out({ok:true,available:false,reason:'GROUP_ORDER_INACTIVE'});
   const refs=orders.map((o:any)=>String(o.order_no));
   if(refs.some((v:string)=>!/^[A-Za-z0-9-]{8,32}$/.test(v)))throw Error('INVALID_GROUP_REFERENCE');
   const links=await call('/rest/v1/conversation_order_links?unlinked_at=is.null&order_no=in.('+refs.join(',')+
    ')&select=conversation_id&limit=30');
   const conversations=new Set<string>(links.map((x:any)=>String(x.conversation_id)));
   if(root.shopee_buyer_id){
    const chats=await call('/rest/v1/conversations?channel=eq.shopee&external_customer_id=eq.'+
     encodeURIComponent(root.shopee_buyer_id)+'&select=id&limit=5');
    for(const chat of chats)conversations.add(chat.id);
   }
   if(root.customer_phone_normalized){
    const identities=await call('/rest/v1/customer_identities?normalized_phone=eq.'+root.customer_phone_normalized+
     '&select=customer_id&limit=3');
    const customers=[...new Set(identities.map((x:any)=>x.customer_id))];
    if(customers.length===1){
     const chats=await call('/rest/v1/conversations?customer_id=eq.'+customers[0]+
      '&channel=eq.whatsapp&select=id&limit=6');
     for(const chat of chats)conversations.add(chat.id);
    }else if(customers.length>1)return out({ok:true,available:false,reason:'GROUP_PHONE_IDENTITY_AMBIGUOUS'});
   }
   if(conversations.size>20)return out({ok:true,available:false,reason:'GROUP_CHAT_TOO_LARGE'});
   const earliest=Math.min(...orders.map((o:any)=>Date.parse(o.placed_at)));
   if(!Number.isFinite(earliest))throw Error('GROUP_TIME_UNAVAILABLE');
   const from=new Date(earliest-3600000).toISOString(),to=new Date().toISOString();
   const messages=conversations.size?await call('/rest/v1/messages?conversation_id=in.('+[...conversations].join(',')+
    ')&is_history=eq.false&created_at=gte.'+encodeURIComponent(from)+'&created_at=lte.'+encodeURIComponent(to)+
    '&select=id,conversation_id,channel,direction,text_content,caption,created_at,message_type,media_url,is_history,reply_to_provider_message_id'+
    '&order=created_at.asc&limit=151'):[];
   return out({ok:true,available:true,order_no:reference,orders,messages,truncated:messages.length>150,scope_start:from,scope_end:to});
  }

  if(input.action==='context'){
   if(!Array.isArray(input.orders)||!input.orders.length||input.orders.length>50)return out({ok:false},400);
   return out({ok:true,contexts:await call('/rest/v1/rpc/icetak_task_automation_context',{p_orders:input.orders})});
  }
  if(input.action&&input.action!=='prepare')return out({ok:false},400);
  if(input.action==='prepare'&&(!Array.isArray(input.ids)||input.ids.length>4))return out({ok:false},400);
  if(!Array.isArray(input.ids)||input.ids.length>20||input.ids.some((x:unknown)=>typeof x!=='string'||!/^\d{1,40}$/.test(x)))return out({ok:false},400);
  const media:Record<string,unknown>={};
  await Promise.all([...new Set<string>(input.ids)].map(async id=>{
   let cached=await call(`/rest/v1/message_media?provider_media_id=eq.${id}&download_status=eq.ready&select=storage_path,mime_type&order=updated_at.desc&limit=1`);
   if(!cached[0]&&input.action==='prepare'){
    // Only the selected task's gateway supplies IDs. No list poll or background mass recovery.
    if(input.ids.length>4)throw Error('PREPARE_LIMIT');
    const attempts=await call(`/rest/v1/message_media?provider_media_id=eq.${id}&select=download_status,updated_at&order=updated_at.desc&limit=1`);
    const recentFailure=attempts[0]?.download_status==='failed'&&Date.now()-Date.parse(attempts[0]?.updated_at)<900000;
    if(!recentFailure){try{
     const response=await fetch(base+'/functions/v1/wasapflow-media?id='+id+'&cache_only=1',{headers:{'x-admin-window-token':token},signal:AbortSignal.timeout(45000)});
     await response.body?.cancel();
     if(response.ok)cached=await call(`/rest/v1/message_media?provider_media_id=eq.${id}&download_status=eq.ready&select=storage_path,mime_type&order=updated_at.desc&limit=1`);
    }catch{/* Return an explicit unavailable asset; never hide the rest of the task. */}}
   }
   const file=cached[0];if(!file?.storage_path||!/^image\/(?:png|jpeg|webp|gif)$/i.test(file.mime_type||'')){media['wasapflow-media://'+id]={available:false};return;}
   const signed=await call('/storage/v1/object/sign/whatsapp-media/'+String(file.storage_path).split('/').map(encodeURIComponent).join('/'),{expiresIn:900});
   media['wasapflow-media://'+id]={available:true,url:base+'/storage/v1'+signed.signedURL,
    open_url:base+'/functions/v1/task-brief-media?image='+id+'&token='+await imageToken(id,token)};
  }));
  return out({ok:true,media});
 }catch{return out({ok:false,error:'MEDIA_UNAVAILABLE'},503);}
});
