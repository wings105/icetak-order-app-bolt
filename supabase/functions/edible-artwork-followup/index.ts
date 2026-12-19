import {loadScope,loadPrintContext,printRules} from '../clickup-order-brief/print-brief.ts';
type Data=Record<string,any>;
type Deps=Parameters<typeof loadScope>[3];
const aiCheckOption = "d84d57b3-41f3-473d-b502-4e7bf45ace0c";
const text = (v:unknown,n=1600) => typeof v==="string" ? v.trim().slice(0,n) : "";
const norm = (v:unknown) => text(v).toLowerCase().replace(/[″“”"]/g," inch").replace(/\s+/g," ");
const cf = (t:Data,name:string) => (t.custom_fields||[]).find((f:Data)=>norm(f.name)===norm(name));
const checked = (v:unknown) => [true,"true",1,"1"].includes(v as string);
const enc = (v:string) => encodeURIComponent(v);
function assertTask(task:Data,id:string,initial:string) {
 if(task.id!==id||String(task.list?.id)!=="18375902"||task.archived||norm(task.status?.status)!==initial)throw Error("PRINT_TASK_CHANGED");
}


// Only request the missing artwork for a single verified Shopee edible line.
async function requestEdible(scope:Data,task:Data,token:string,bridge:string,d:Deps):Promise<Data>{
 const skip=(reason:string)=>({state:"skipped",reason});
 const age=Date.now()-Date.parse(scope.placed_at);
 if(scope.provider!=="shopee"||scope.target.profile!=="edible"||!scope.single_item_scope||
    scope.note_unverified||scope.staff_artwork_message_id||!scope.buyer_user_id||
    !(age>=900000&&age<86400000)||Date.parse(scope.placed_at)<Date.parse("2026-12-19T00:20:00Z"))return skip("scope");
 const enabled=await d.db("private_runtime_settings?setting_key=eq.order_brief_followup_enabled&select=setting_value&limit=1");
 if(enabled?.[0]?.setting_value!=="true")return skip("disabled");
 const [order]=await d.db("marketplace_orders?id=eq."+scope.order_id+"&select=shop_id,buyer_user_id,current_status,order_sn");
 if(!order?.shop_id||order.current_status!=="READY_TO_SHIP"||order.order_sn!==scope.order_no||
   String(order.buyer_user_id)!==String(scope.buyer_user_id))return skip("order");
 const active=await d.db("marketplace_orders?shop_id=eq."+enc(order.shop_id)+"&buyer_user_id=eq."+enc(scope.buyer_user_id)+
  "&current_status=in.(READY_TO_SHIP,PROCESSED,UNPAID,RETRY_SHIP)&select=id&limit=2");
 if(active.length!==1||active[0].id!==scope.order_id)return skip("ambiguous");
 const items=await d.db("marketplace_order_items?order_id=eq."+scope.order_id+"&is_current=eq.true&select=provider_item_id,variation_name,quantity&limit=2");
 if(items.length!==1||!items[0].provider_item_id||items[0].variation_name!==scope.target.purchased_size||
    Number(items[0].quantity)!==scope.target.quantity)return skip("line");
 const args={shop_id:String(order.shop_id),buyer_user_id:String(scope.buyer_user_id),order_sn:scope.order_no};
 const call=async(body:Data)=>{
  const r=await fetch(d.inbox+"/functions/v1/autobrief-followup",{method:"POST",redirect:"error",
   headers:{"x-admin-window-token":bridge,"content-type":"application/json"},body:JSON.stringify({...args,...body}),signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw Error("FOLLOWUP_UNAVAILABLE");
  return await r.json();
 };
 const provider=await call({action:"inspect"});
 if(!provider.available||!provider.revision||provider.order_sn!==args.order_sn||
    String(provider.buyer_user_id)!==args.buyer_user_id)return skip("provider");
 const ctx=await loadPrintContext(scope,bridge,d);
 if(ctx.unavailable||ctx.truncated||ctx.ambiguous||!Array.isArray(ctx.messages)||
   !["matched","checked_no_relevant_message","identity_unavailable"].includes(ctx.channels?.whatsapp)||
   ctx.messages.some((m:Data)=>m.media_url||m.image_ref||m.media_status==="pending"||
     !["text","order","item","product","system"].includes(m.message_type)||
     (m.channel==="whatsapp"&&(m.direction!=="inbound"||!isGreeting(m.text_content)))))return skip("linked_context");
 const detail=printRules(scope,ctx);
 if(detail.selected.length||detail.flags.length||!detail.missing.includes("Artwork atau gambar rujukan yang dipadankan"))return skip("brief_changed");
 if(scope.recheck) return skip("awaiting_consent_and_approved_template");
 const field=async()=>{
   const fresh=await d.clickup(token,"task/"+task.id);
   assertTask(fresh,task.id,"design edible image");
   const confirmed=cf(fresh,"confirmed");
   if(!confirmed||checked(confirmed.value)||text(cf(fresh,"ORDER ID / customer name")?.value)!==args.order_sn||
     text(cf(fresh,"SKU")?.value)!==text(cf(task,"SKU")?.value)||text(cf(fresh,"Customize Name")?.value)!==text(cf(task,"Customize Name")?.value))return;
   const f=fresh.custom_fields.find((x:Data)=>x.id==="01cec4ef-a30b-443d-a43a-9ab09835b78c");
   const opts=f?.type_config?.options||[],value=f?.value?.id??f?.value;
   const selected=opts.find((o:Data)=>o.id===value||String(o.orderindex)===String(value));
   const target=opts.find((o:Data)=>norm(o.name)==="follow up1");
   if(target?.id&&(value==null||value===""||selected?.id===aiCheckOption||selected?.id===target.id))
     return {id:f.id,value:target.id,done:selected?.id===target.id};
 };
 const before=await field();
 if(!before||before.done)return skip("staff");
 const sent=await call({action:"send",phase:"first",profile:"edible_artwork",target_product_id:String(items[0].provider_item_id),revision:provider.revision});
 const receipt=sent.delivery;
 if(!sent.ok||receipt?.state!=="sent"||!receipt.provider_message_id||!Date.parse(receipt.sent_at))return skip("no_receipt");
 const after=await field();
 if(after&&!after.done)await d.clickup(token,"task/"+task.id+"/field/"+after.id,"POST",{value:after.value});
 return {state:"sent",sent_at:receipt.sent_at,provider_message_id:receipt.provider_message_id,field_confirmed:(await field())?.done===true};
}
function isGreeting(value:unknown){return /^(hi|hai|salam|assalamualaikum|hello|ok|okay|tq|baik|👍|🙏)[.! ]*$/iu.test(text(value));}


const base=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
async function db(path:string,body?:unknown){
 const r=await fetch(base+"/rest/v1/"+path,{method:body?"POST":"GET",redirect:"error",
  headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("db");
 return r.status===204||r.status===201?null:r.json();
}
async function clickup(token:string,path:string,method="GET",body?:unknown){
 const r=await fetch("https://api.clickup.com/api/v2/"+path,{method,redirect:"error",headers:{Authorization:token,"Content-Type":"application/json"},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("task");
 return method==="GET"?r.json():{};
}
async function setting(k:string){return (await db("private_runtime_settings?setting_key=eq."+k+"&select=setting_value&limit=1"))[0]?.setting_value;}
Deno.serve(async req=>{
 const reply=(status:number)=>new Response(null,{status});
 try{
  const token=req.headers.get("x-order-brief-token");
  if(req.method!=="POST"||!token||token!==await setting("order_brief_worker_token"))return reply(401);
  const {task_id:id,recheck}=await req.json();
  if(!/^[a-z0-9_-]{1,80}$/i.test(id))return reply(400);
  const [job]=await db("clickup_order_brief_jobs?task_id=eq."+id+"&select=brief,state,media_receipts");
  const b=job?.brief;
  if(!b||b.confirmed||b.staff_artwork_message_id||b.group_assignment||job.media_receipts?.length||
    !["MISSING_DETAILS","SOURCE_UNAVAILABLE"].includes(b.status)||b.flags?.length||
    !b.missing?.includes("Artwork atau gambar rujukan yang dipadankan"))return reply(204);
  const [snap]=await db("ai_clickup_work_snapshots?task_id=eq."+id+"&select=task_id,list_id,order_reference,marketplace_order_id,clickup_status");
  if(!snap?.marketplace_order_id||snap.order_reference!==b.order_no||norm(snap.clickup_status)!=="design edible image")return reply(204);
  const [click,bridge]=await Promise.all([setting("clickup_designer_api_token"),setting("admin_window_bridge_token")]);
  if(!click||!bridge)return reply(503);
  const deps={db,clickup,inbox:"https://uujcqcsfghqkukaydruc.supabase.co"} as Deps;
  const task=await clickup(click,"task/"+id);
  assertTask(task,id,"design edible image");
  const scope=await loadScope(snap,task,"edible",deps);
  if(scope.order_id!==b.scope?.order_id||scope.target.purchased_size!==b.specification?.purchased_size)return reply(204);
  scope.recheck=recheck===true;
  const outcome=await requestEdible(scope,task,click,bridge,deps);
  await db("rpc/icetak_edible_fu_record",{p_task:id,p_order:b.order_no,p_recheck:scope.recheck,p_result:outcome});
  return reply(204);
 }catch{return reply(503)}
});
