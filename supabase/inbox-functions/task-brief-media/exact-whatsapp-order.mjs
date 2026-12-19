const exactRef = /^(?:ORDER[ \t]+(?:ID|NO)[ \t]*[:#-]?[ \t]*|ID[ \t]*[:#-][ \t]*)?([0-9]{6}[A-Z0-9]{6,18})$/i;
const terminal = new Set(["CANCELLED","CANCELED","COMPLETED","TO_RETURN","RETURNED","SHIPPED","DELIVERED"]);
const validId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const norm=(v)=>String(v??"").trim();
const bsuid=(v)=>/^[A-Z]{2}\.\d{1,40}$/i.test(norm(v))?norm(v).toUpperCase():"";
const ref=(v)=> (exactRef.exec(norm(v).split(/\r?\n/,1)[0])?.[1]||"").toUpperCase();
const weak=(reason)=>({matched:false,reason,messages:[]});
const time=(v)=>Date.parse(String(v??""));
const millis=(n)=>new Date(n).toISOString();
const jq=encodeURIComponent;
const arr=(v)=>Array.isArray(v)?v:[];
async function terminalOlderSiblings(call,otherRefs,order,buyer,shop,placed) {
 if(!otherRefs.length)return true;
 if(otherRefs.some(x=>!/^[A-Z0-9]{10,24}$/.test(x)))return false;
 const rows=arr(await call("/rest/v1/external_order_summaries?source_channel=eq.shopee&order_no=in."+jq("("+otherRefs.join(",")+")")+
  "&select=order_no,shop_id,shopee_buyer_id,order_status,active_order,placed_at&limit=20"));
 return otherRefs.every(sn=>{
  const a=rows.filter(r=>r.order_no===sn);
  return a.length===1&&norm(a[0].shop_id)===shop&&norm(a[0].shopee_buyer_id)===buyer&&
   a[0].active_order===false&&terminal.has(norm(a[0].order_status).toUpperCase())&&time(a[0].placed_at)<placed;
 });
}
async function loadExactWhatsAppBsuid(call,scope,now=Date.now()) {
 const order=norm(scope.order_no??scope.order_sn).toUpperCase(), buyer=norm(scope.buyer_user_id), placed=time(scope.placed_at);
 if(!/^[0-9]{6}[A-Z0-9]{6,18}$/.test(order)||!/^[0-9]{3,24}$/.test(buyer)||!Number.isFinite(placed)||placed>now)
  return weak("INVALID_SCOPE");
 const canon=arr(await call("/rest/v1/external_order_summaries?source_channel=eq.shopee&order_no=eq."+jq(order)+
  "&select=order_no,shop_id,shopee_buyer_id,order_status,active_order,placed_at&limit=2"));
 const shop=norm(canon[0]?.shop_id);
 if(canon.length!==1||!/^[0-9]{1,24}$/.test(shop)||norm(canon[0].shopee_buyer_id)!==buyer||
  canon[0].active_order!==true||time(canon[0].placed_at)!==placed) return weak("CANONICAL_ORDER_MISMATCH");
 const links=arr(await call("/rest/v1/conversation_order_links?order_no=eq."+jq(order)+
  "&unlinked_at=is.null&select=conversation_id,match_method,match_confidence,conversations!inner(channel,archived,external_customer_id,customer_id)&conversations.channel=eq.whatsapp&conversations.archived=eq.false&limit=3"));
 if(links.length!==1||links[0].match_method!=="exact_order_id"||Number(links[0].match_confidence)<0.99||
  links[0].conversations?.channel!=="whatsapp"||links[0].conversations?.archived!==false||
  !validId.test(norm(links[0].conversation_id))) return weak(links.length>1?"MULTIPLE_EXACT_WHATSAPP_ORDER_LINKS":"NO_EXACT_WHATSAPP_ORDER_LINK");
 const cid=links[0].conversation_id;
 const siblings=arr(await call("/rest/v1/conversation_order_links?conversation_id=eq."+jq(cid)+
  "&unlinked_at=is.null&select=order_no&limit=20"));
 if(siblings.length>=20||siblings.filter(x=>x.order_no===order).length!==1||
  !(await terminalOlderSiblings(call,[...new Set(siblings.map(x=>norm(x.order_no)).filter(x=>x!==order))],order,buyer,shop,placed)))
  return weak("MULTIPLE_LINKED_ORDERS");
 const rows=arr(await call("/rest/v1/messages?conversation_id=eq."+jq(cid)+
  "&channel=eq.whatsapp&direction=eq.inbound&sender_type=eq.customer&is_history=eq.false&created_at=gte."+jq(millis(placed))+
  "&created_at=lte."+jq(millis(now))+"&select=id,conversation_id,channel,direction,message_type,text_content,caption,media_url,created_at,sent_at,is_history,provider_message_id,reply_to_provider_message_id,sender_bsuid&order=created_at.asc,id.asc&limit=401"));
 if(rows.length>400)return weak("EXACT_WHATSAPP_CONTEXT_TRUNCATED");
 const bounds=rows.filter(m=>m.conversation_id===cid&&m.channel==="whatsapp"&&m.direction==="inbound"&&m.is_history===false&&
  time(m.created_at)>=placed&&time(m.created_at)<=now);
 const anchors=bounds.filter(m=>ref(m.text_content)===order);
 const sender=bsuid(anchors[0]?.sender_bsuid), conversation=links[0].conversations, customer=norm(conversation.customer_id);
 if(!anchors.length||!norm(anchors[0]?.sender_bsuid))return weak("EXACT_WHATSAPP_BSUID_ANCHOR_REQUIRED");
 if(!sender||anchors.some(m=>bsuid(m.sender_bsuid)!==sender))return weak("WHATSAPP_BSUID_CONVERSATION_MISMATCH");
 if(bsuid(conversation.external_customer_id)!==sender||!validId.test(customer))
  return weak("WHATSAPP_BSUID_CONVERSATION_MISMATCH");
 const identities=arr(await call("/rest/v1/customer_identities?channel=eq.whatsapp&external_id=eq."+jq(sender)+
  "&select=customer_id,external_id,is_verified&limit=2"));
 if(identities.length!==1||identities[0].customer_id!==customer||
  bsuid(identities[0].external_id)!==sender||identities[0].is_verified!==true)
  return weak("WHATSAPP_BSUID_IDENTITY_UNVERIFIED");
 const start=time(anchors[0].created_at);
 const endRow=bounds.find(m=>time(m.created_at)>=start&&ref(m.text_content)&&ref(m.text_content)!==order);
 const end=endRow?time(endRow.created_at):null;
 const messages=bounds.filter(m=>time(m.created_at)>=start&&(end===null||time(m.created_at)<end)&&bsuid(m.sender_bsuid)===sender)
  .map(({sender_bsuid,...m})=>({...m,text_content:typeof m.text_content==="string"?m.text_content.slice(0,2000):m.text_content,
   caption:typeof m.caption==="string"?m.caption.slice(0,2000):m.caption}));
 return {matched:true,conversation_id:cid,match_method:"exact_order_id",messages,start_at:millis(start),end_at:end===null?null:millis(end)};
}
async function supplementAcrylicWhatsApp(call,scope,ctx,now=Date.now()) {
 if(scope?.provider!=="shopee"||!ctx||ctx.ambiguous||ctx.truncated||ctx.cross_channel_exact_order||
  (ctx.unavailable&&ctx.reason!=="EXACT_CONVERSATION_UNAVAILABLE"))return ctx;
 const proof=await loadExactWhatsAppBsuid(call,scope,now);
 if(!proof.matched){
  if(["MULTIPLE_EXACT_WHATSAPP_ORDER_LINKS","MULTIPLE_LINKED_ORDERS","EXACT_WHATSAPP_CONTEXT_TRUNCATED","WHATSAPP_BSUID_CONVERSATION_MISMATCH","WHATSAPP_BSUID_IDENTITY_UNVERIFIED"].includes(proof.reason))
   return {...ctx,ambiguous:true,reason:proof.reason,messages:[]};
  return ctx;
 }
 const prev=arr(ctx.messages);
 if(prev.length+proof.messages.length>400)return {...ctx,truncated:true,reason:"EXACT_WHATSAPP_CONTEXT_TRUNCATED",messages:[]};
 return {...ctx,order_id:scope.order_id,session_id:scope.session_id,conversation_id:ctx.conversation_id||proof.conversation_id,
  scope_start:ctx.scope_start||scope.start_at,scope_end:ctx.scope_end||scope.end_at||null,
  unavailable:false,ambiguous:false,reason:null,cross_channel_exact_order:true,whatsapp_scope_start:proof.start_at,whatsapp_scope_end:proof.end_at,
  messages:[...prev,...proof.messages].sort((a,b)=>time(a.created_at)-time(b.created_at)),
  bindings:[...arr(ctx.bindings),{id:proof.conversation_id,usable:true,source:"exact_whatsapp_order_and_bsuid",start_at:proof.start_at,end_at:proof.end_at}]};
}
export {loadExactWhatsAppBsuid, supplementAcrylicWhatsApp};
