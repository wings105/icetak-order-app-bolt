import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import {sendShopee} from '../_shared/shopee-send.ts';
const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false}});
const out=(data:unknown,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const phone=(s:unknown)=>String(s||'').replace(/\D/g,'').replace(/^0/,'60');

Deno.serve(async req=>{
 if(req.method!=='POST')return out({ok:false},405);
 try{
  const token=req.headers.get('x-admin-window-token');
  const {data:auth}=await db.from('private_runtime_settings').select('setting_value').eq('setting_key','admin_window_bridge_token').maybeSingle();
  if(!token||!auth?.setting_value||token!==auth.setting_value)return out({ok:false},401);
  const multipart=req.headers.get('content-type')?.startsWith('multipart/form-data');
  const form=multipart?await req.formData():null;
  const input=form?Object.fromEntries(form):await req.json();
  const ref=String(input.reference||'');
  if(!/^[a-zA-Z0-9-]{5,40}$/.test(ref))return out({ok:false},400);
  const {data:scope,error}=await db.rpc('icetak_order_detail_context',{p_orders:[{reference:ref,key:'review'}]});
  if(error)return out({ok:false},503);
  const allBindings=scope?.review?.bindings||[];
  const bindings=allBindings.filter((b:any)=>b.usable&&(!b.end_at||Date.parse(b.end_at)>Date.now()));
  const channels:Record<string,any>={};
  for(const type of ['shopee','whatsapp']){
   const ids=[...new Set(bindings.filter((b:any)=>b.channel===type).map((b:any)=>b.id))];
   // Orders without an exact WhatsApp chat link can use the canonical
   // delivery phone, provided it resolves to exactly one customer and chat.
   if(type==='whatsapp'&&!allBindings.some((b:any)=>b.channel==='whatsapp')&&!scope?.review?.ambiguous){
    const verified=phone(input.verified_phone);
    if(/^60\d{8,11}$/.test(verified)){
     const {data:matches}=await db.from('customer_identities').select('customer_id').eq('channel','whatsapp').eq('normalized_phone',verified).limit(10);
     const customers=[...new Set((matches||[]).map(i=>i.customer_id))];
     if(customers.length===1&&(matches?.length||0)<10){
      const {data:chats}=await db.from('conversations').select('id').eq('channel','whatsapp').eq('customer_id',customers[0]).eq('archived',false).limit(2);
      if(chats?.length===1)ids.push(chats[0].id);
     }
    }
   }
   if(ids.length!==1)continue;
   const {data:c}=await db.from('conversations').select('id,channel,customer_id,last_inbound_at,last_message_at,window_expires_at,external_customer_id').eq('id',ids[0]).eq('channel',type).eq('archived',false).maybeSingle();
   if(!c)continue;
   const expiry=Date.parse(c.window_expires_at||'')||Date.parse(c.last_inbound_at||'')+86400000;
   let number='';
   if(type==='whatsapp'){
    const {data:identities}=await db.from('customer_identities').select('normalized_phone').eq('customer_id',c.customer_id).eq('channel','whatsapp');
    const numbers=[...new Set((identities||[]).map((i:any)=>phone(i.normalized_phone)).filter((n:string)=>/^60\d{8,11}$/.test(n)))];
    if(numbers.length===1&&(!input.verified_phone||phone(input.verified_phone)===numbers[0]))number=numbers[0] as string;
   }
   channels[type]={id:c.id,expires_at:Number.isFinite(expiry)?new Date(expiry).toISOString():null,
    available:type==='shopee'||!!number,phone:number,revision:c.last_message_at};
  }
  if(input.action==='channels')return out({ok:true,channels});
  const c=channels.shopee;
  if(input.action!=='send_shopee'||!c||!idPattern.test(String(input.request_id))||!input.actor||
     !(input.file instanceof File)||Date.parse(c.expires_at||'')<=Date.now()||!c.expires_at)
   return out({ok:false,status:'failed',error:'ShopeeChat belum tersedia atau 24H Closed.'},409);
  return sendShopee(db,{file:input.file,message_type:'image',conversation_id:c.id,order_no:ref,revision:c.revision,request_id:input.request_id},{id:null,label:String(input.actor)});
 }catch{return out({ok:false,error:'Sambungan Inbox terganggu.'},503);}
});
