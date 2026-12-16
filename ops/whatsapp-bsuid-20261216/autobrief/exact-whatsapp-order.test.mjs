import {strict as assert} from "node:assert";
import {test} from "node:test";
import {loadExactWhatsAppBsuid,supplementAcrylicWhatsApp} from "./exact-whatsapp-order.mjs";

const now=Date.parse("2026-12-16T00:15:00Z"), placed="2026-12-15T23:49:07Z";
const order="26121628D1GENU", old="261209DY3MWPXB", newer="26121628D1GENZ";
const cid="f69d391c-8395-4f24-9ca2-167332728240";
const common={conversation_id:cid,channel:"whatsapp",direction:"inbound",is_history:false,sender_bsuid:"MY.111111",message_type:"text"};
const stamp=[
 ["before","2026-12-15T23:40:00Z","Approved final"],
 ["pre-anchor","2026-12-15T23:53:00Z","Old final approved"],
 ["anchor","2026-12-15T23:56:46Z",order],
 ["new","2026-12-15T23:57:30Z","Details semua sama mcm hritu"],
 ["alien","2026-12-15T23:58:30Z","alien","MY.999999"],
 ["other-anchor","2026-12-16T00:00:30Z",newer],
 ["after","2026-12-16T00:01:30Z","wrong new order"],
];
const data=stamp.map(([id,created_at,text_content,user])=>({...common,id,created_at,text_content,sender_bsuid:user||common.sender_bsuid}));
const scope={provider:"shopee",order_no:order,buyer_user_id:"11111",placed_at:placed,order_id:cid,start_at:placed};
const verified={order_no:order,shop_id:"123",shopee_buyer_id:"11111",order_status:"READY_TO_SHIP",active_order:true,placed_at:placed};
const historical={...verified,order_no:old,placed_at:"2026-12-09T01:48:06Z",order_status:"CANCELLED",active_order:false};
function db({hist=historical,links=1,rows=data,siblings=[order,old],canonical=verified,external="MY.111111",actorIsVerified=true,identityCount=1}={}){
 return async p=>p.includes("/external_order_summaries?")?(p.includes("order_no=eq.")?[canonical]:hist?[hist]:[]):
 p.includes("conversation_order_links?order_no=eq.")?Array.from({length:links},()=>({conversation_id:cid,match_method:"exact_order_id",match_confidence:"1",conversations:{channel:"whatsapp",archived:false,external_customer_id:external,customer_id:cid}})):
 p.includes("conversation_order_links?conversation_id=eq.")?siblings.map(order_no=>({order_no})):
 p.includes("/messages?")?rows:p.includes("/customer_identities?")?Array.from({length:identityCount},()=>({customer_id:cid,external_id:"MY.111111",is_verified:actorIsVerified})):[];
}
test("The new episode alone is passed; not historical approval, other sender or later order",async()=>{
 const r=await loadExactWhatsAppBsuid(db(),scope,now);
 assert.equal(r.matched,true);assert.deepEqual(r.messages.map(x=>x.id),["anchor","new"]);
 assert.equal("sender_bsuid" in r.messages[0],false);
});
test("Active, unknown, different buyer and different shop siblings fail closed",async()=>{
 for(const hist of [{...historical,active_order:true,order_status:"READY_TO_SHIP"},null,{...historical,shopee_buyer_id:"888"},{...historical,shop_id:"666"}])
  assert.equal((await loadExactWhatsAppBsuid(db({hist}),scope,now)).matched,false);
});
test("Multiple WhatsApp conversations and hidden BSUID fail closed",async()=>{
 assert.equal((await loadExactWhatsAppBsuid(db({links:2}),scope,now)).matched,false);
 assert.equal((await loadExactWhatsAppBsuid(db({rows:data.map(m=>({...m,sender_bsuid:null}))}),scope,now)).matched,false);
});
test("Original usable phone context and preexisting ambiguity preserved",async()=>{
 for(const ctx of [{cross_channel_exact_order:true},{ambiguous:true}])
  assert.equal(await supplementAcrylicWhatsApp(db(),scope,ctx,now),ctx);
});
test("Acrylic can consume an exact-order WhatsApp BSUID without phone",async()=>{
 const r=await supplementAcrylicWhatsApp(db(),scope,{unavailable:true,reason:"EXACT_CONVERSATION_UNAVAILABLE",messages:[]},now);
 assert.equal(r.cross_channel_exact_order,true);assert.equal(r.unavailable,false);
 assert.equal(r.messages.length,2);assert.equal(r.order_id,cid);
});
test("Reject malformed BSUID, conversation actor mismatch, unverified and duplicate identity",async()=>{
 for(const opts of [{rows:data.map(m=>({...m,sender_bsuid:"opaque"}))},{external:"MY.999999"},{actorIsVerified:false},{identityCount:2}])
  assert.equal((await loadExactWhatsAppBsuid(db(opts),scope,now)).matched,false);
});
