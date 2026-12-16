import { bsuidValue, orderRef, selectProof, uuid } from '../_shared/wa-order-staff-sync.mjs';
const base=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const headers={apikey:key,authorization:"Bearer "+key};
async function db(path:string){const r=await fetch(base+"/rest/v1/"+path,{headers,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("db:"+r.status);return await r.json();}
function same(a:string,b:string){if(!a||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
function reply(v:unknown,status=200){return new Response(JSON.stringify(v),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});}

const SHOP = "188218638";
async function exactWhatsAppRows(orders: unknown[], now: number){
  // Only provider order references; never search by a shipping/contact number.
  if (orders.length > 25 || orders.some((x:any)=>!x || !orderRef(x.ref) || !/^\d{1,24}$/.test(String(x.buyer)))) throw Error("INVALID_WA_ORDERS");
  const ids = [...new Set(orders.map((x:any)=>String(x.ref)))];
  if(ids.length!==orders.length) throw Error("DUPLICATE_WA_ORDERS");
  if(!ids.length) return [];
  const summaries=await db("external_order_summaries?shop_id=eq."+SHOP+"&active_order=eq.true&order_no=in.("+ids.join(",")+")&select=order_no,shopee_buyer_id,placed_at&limit=51");
  const links=await db("conversation_order_links?source_project=eq.icetak-order-system&order_no=in.("+ids.join(",")+")&unlinked_at=is.null&match_method=eq.exact_order_id&match_confidence=gte.0.99&select=order_no,conversation_id&limit=101");
  if(links.length>=101||summaries.length>=51) return [];
  const reply=[];
  for(const candidate of orders as {ref:string,buyer:string}[]){
    const known=summaries.filter((r:any)=>r.order_no===candidate.ref);
    if(known.length!==1||String(known[0].shopee_buyer_id)!==String(candidate.buyer))continue;
    const placed=Date.parse(known[0].placed_at);
    if(!Number.isFinite(placed)||placed>now||placed<now-30*86400000)continue;
    const refs=[...new Set<string>(links.filter((r:any)=>r.order_no===candidate.ref&&uuid(r.conversation_id)).map((r:any)=>String(r.conversation_id)))];
    if(!refs.length) continue;
    const conversations=await db("conversations?id=in.("+refs.join(",")+")&channel=eq.whatsapp&select=id,customer_id,external_customer_id&limit=3");
    if(conversations.length!==1) continue;
    const c=conversations[0];
    const expected=bsuidValue(c.external_customer_id);
    if(!uuid(c.id)||!uuid(c.customer_id)||!expected)continue;
    const identity=await db("customer_identities?customer_id=eq."+c.customer_id+"&channel=eq.whatsapp&is_verified=eq.true&external_id=eq."+encodeURIComponent(expected)+"&select=external_id,normalized_phone&limit=2");
    if(identity.length!==1||String(identity[0].normalized_phone??"").trim())continue;
    const messages=await db("messages?conversation_id=eq."+c.id+
      "&channel=eq.whatsapp&direction=eq.inbound&sender_type=eq.customer&message_type=eq.text&is_history=eq.false"+
      "&created_at=gte."+encodeURIComponent(new Date(placed).toISOString())+
      "&text_content=ilike.*"+candidate.ref+"*&select=channel,direction,sender_type,message_type,is_history,sent_at,created_at,text_content,sender_phone,sender_bsuid,sender_username&order=created_at.desc&limit=101");
    const proof=selectProof(messages,candidate.ref,placed,now,expected);
    if(proof)reply.push({ref:candidate.ref,...proof});
  }
  return reply;
}

Deno.serve(async req=>{try{
if(req.method!=="POST")return reply({ok:false},405);
const expected=(await db("private_runtime_settings?setting_key=eq.admin_window_bridge_token&select=setting_value&limit=1"))[0]?.setting_value||"";
if(!same(req.headers.get("x-admin-window-token")||"",expected))return reply({ok:false},401);
const body=await req.json();
if(body.action==='wa_staff_lookup'){
  if(!Array.isArray(body.orders))return reply({ok:false},400);
  return reply({ok:true,rows:await exactWhatsAppRows(body.orders,Date.now())});
}
if(!Array.isArray(body.ids)||body.ids.length>100||body.ids.some((x:unknown)=>typeof x!=="string"||!/^\d{1,24}$/.test(x)))return reply({ok:false},400);
if(!body.ids.length)return reply({ok:true,rows:[]});
const ids=[...new Set(body.ids)].join(",");
const rows=await db("shopee_phone_capture?shop_id=eq.188218638&state=eq.ready&select=buyer_user_id,phone&buyer_user_id=in.("+ids+")");
return reply({ok:true,rows});
}catch{return reply({ok:false,error:"lookup_failed"},500);}});