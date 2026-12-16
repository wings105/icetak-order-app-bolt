// Synthetic fixtures; no network, secrets, or production writes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { WA_FIELD, bsuidValue, normalizedHandle, selectProof, sameExistingNote, fieldDecision } from "../supabase/functions/_shared/wa-order-staff-sync.mjs";

const REF="261216ABCDEF12", SHOP="188218638", BUYER="12345";
const BSUID="MY.ENT.synthetic-test", HANDLE="@synthetic_user";
const CID="35596f89-b493-465a-b10d-602e381ce310", CUSTOMER="7bd47355-ca81-4bb5-ae30-e92c1467995b";
const now=Date.parse("2026-12-16T01:05:00Z"), placed=new Date(now-400000).toISOString();
Date.now=()=>now;
const expectedLink="https://wa.me/synthetic_user";
const LINK_FIELD="a335212d-dde1-4096-b6c0-4580498f1dee";
const msg={channel:"whatsapp",direction:"inbound",sender_type:"customer",message_type:"text",is_history:false,created_at:new Date(now-1000).toISOString(),text_content:REF,sender_phone:null,sender_bsuid:BSUID,sender_username:HANDLE};
assert.equal(normalizedHandle(HANDLE),HANDLE);
assert.equal(normalizedHandle("@bogus\nhttps://example.com"),"");
assert.equal(bsuidValue(HANDLE),"");
assert.equal(fieldDecision(HANDLE,BSUID),"preserve");
assert.deepEqual(selectProof([msg],REF,Date.parse(placed),now,BSUID),{bsuid:BSUID,handle:HANDLE});
for(const change of [{sender_phone:"601112345678"},{sender_bsuid:"MY.ENT.other"},{is_history:true},{text_content:"X"+REF},{text_content:REF+"Y"},{created_at:"2026-01-01T00:00:00Z"}]){
  assert.equal(selectProof([{...msg,...change}],REF,Date.parse(placed),now,BSUID),null);
}
assert.equal(selectProof([msg,{...msg,sender_bsuid:"MY.ENT.other"}],REF,Date.parse(placed),now,BSUID),null);
assert.equal(sameExistingNote([{comment_text:"#NOTA WA: "+HANDLE+". Customer beri "+REF}],REF,HANDLE),true);
const fixtureCore=readFileSync(new URL("../supabase/functions/_shared/wa-order-staff-sync.mjs",import.meta.url),"utf8").replace(/^export /gm,"");
function entry(path, fetchMock){
  const ts=readFileSync(new URL("../supabase/functions/"+path+"/index.ts",import.meta.url),"utf8");
  let serve;
  const deno={env:{get:(k)=>k==="SUPABASE_URL"?"https://example.test":"fake-test-key"},serve:(h)=>{serve=h}};
  const body=stripTypeScriptTypes(ts.replace(/^import .*?;\s*/gm,""),{mode:"transform"});
  new Function("Deno","fetch",fixtureCore+"\n"+body)(deno,fetchMock);
  return async (b,key="test-bridge")=>serve(new Request("https://example.test",{method:"POST",headers:{"x-admin-window-token":key,"content-type":"application/json"},body:JSON.stringify(b)}));
}
const json=(x,s=200)=>Response.json(x,{status:s});
const env=(key)=>({admin_window_bridge_token:"test-bridge",shopee_phone_capture_enabled:"true",clickup_designer_api_token:"fake-test-clickup",shopee_whatsapp_staff_sync_after:new Date(now-86400000).toISOString()}[key]);
const requestKey=(url)=>url.searchParams.get("setting_key")?.slice(3);
const row={order_no:REF,order_sn:REF,buyer_user_id:BUYER,shopee_buyer_id:BUYER,current_status:"READY_TO_SHIP",buyer_username:"synthetic",placed_at:placed};
function inbox(options={}){
  return entry("shopee-phone-capture-lookup",async(raw,opts)=>{
    const u=new URL(raw),p=u.pathname.split("/").at(-1);
    if(p==="private_runtime_settings")return json([{setting_value:env(requestKey(u))}]);
    if(p==="shopee_phone_capture")return json([]);
    if(p==="external_order_summaries"){assert.equal(u.searchParams.get("shop_id"),"eq."+SHOP);return json([{...row,shopee_buyer_id:options.otherBuyer?"987":BUYER}]);}
    if(p==="conversation_order_links")return json([{order_no:REF,conversation_id:CID}]);
    if(p==="conversations")return json(options.ambiguous?[{id:CID},{id:CID}]:[{id:CID,customer_id:CUSTOMER,external_customer_id:BSUID}]);
    if(p==="customer_identities")return json([{external_id:BSUID,normalized_phone:options.knownPhone?"601112345678":null}]);
    if(p==="messages")return json(options.message===undefined?[msg]:options.message);
    throw Error("unexpected_inbox_request:"+p);
  });
}
const input={action:"wa_staff_lookup",orders:[{ref:REF,buyer:BUYER}]};
assert.equal((await inbox()(input,"bad")).status,401);
assert.equal((await inbox()({ ...input,orders:[{ref:REF,buyer:BUYER},{ref:REF,buyer:BUYER}]})).status,500);
assert.deepEqual(await (await inbox()(input)).json(),{ok:true,rows:[{ref:REF,bsuid:BSUID,handle:HANDLE}]});
for(const options of [{otherBuyer:true},{ambiguous:true},{knownPhone:true},{message:[]}]){
  assert.deepEqual(await (await inbox(options)(input)).json(),{ok:true,rows:[]});
}
function worker(options={}){
 const uid="1727468c-fd70-488d-a87f-cc727d5d22ae",refId="a8996f77-fcf9-4804-84bb-89f97905473d";
 const cf={id:WA_FIELD,type:"short_text",value:options.initial??""};
 const linkField={id:LINK_FIELD,type:"url",value:options.initialLink??""};
 const task={id:"test1234",list:{id:"18375902"},status:{type:"custom",status:"acrylic"},custom_fields:[cf,linkField,{id:uid,value:BUYER},{id:refId,value:REF}]};
 let claim=null,notes=[...(options.notes??[])], writes=[];
 const localInbox=inbox(options);
 const run=entry("shopee-phone-clickup-sync",async(raw,opts={})=>{
  const u=new URL(raw),p=u.pathname,method=opts.method??"GET",b=opts.body&&JSON.parse(opts.body);
  if(p.includes("/functions/v1/shopee-phone-capture-lookup"))return localInbox(b);
  if(p.endsWith("/private_runtime_settings"))return json([{setting_value:env(requestKey(u))}]);
  if(p.includes("/api/v2/list/"))return json({tasks:options.noTask?[]:options.doubleTask?[task,{...task,id:"test1235"}]:[task],last_page:true});
  if(p.endsWith("/marketplace_orders"))return json([{...row,current_status:options.status??"READY_TO_SHIP",placed_at:options.placedAt??placed}]);
  if(p.endsWith("/test1234"))return json(task);
  if(p.endsWith("/field/"+WA_FIELD)){
    assert.equal(method,"POST");
    writes.push("bsuid");cf.value=b.value;return json({});
  }
  if(p.endsWith("/field/"+LINK_FIELD)){
    assert.equal(method,"POST");
    writes.push("link");linkField.value=b.value;return json({});
  }
  if(p.endsWith("/comment")){
    if(method==="GET")return json({comments:notes});
    writes.push("comment");
    assert.equal(b.notify_all,false);
    if(options.dropNote)return json({error:"no response"},503);
    const note={id:"1",comment_text:b.comment_text};notes.push(note);return json({id:note.id});
  }
  if(p.endsWith("/shopee_wa_clickup_note_claims")){
    if(method==="GET")return json(claim?[claim]:[]);
    if(method==="POST"){if(claim)return json([]);claim={state:b.state};return json([claim]);}
    if(method==="PATCH"){claim.state=b.state;return json([]);}
  }
  if(p.endsWith("/shopee_phone_clickup_sync_runs"))return json([]);
  throw Error("unexpected_worker_request:"+p);
 });
 return {run,writes,cf,linkField,get notes(){return notes;},get claim(){return claim;}};
}
const repeated=worker();
assert.equal((await (await repeated.run({})).json()).wa_notes,1);
assert.equal((await (await repeated.run({})).json()).wa_notes,0);
assert.deepEqual(repeated.writes,["bsuid","link","comment"]);
assert.match(repeated.notes[0].comment_text,/\[WA-LINK:/);
assert.equal(repeated.cf.value,HANDLE);
assert.equal(repeated.linkField.value,expectedLink);
assert.ok(repeated.notes[0].comment_text.split(/\s+/).includes(expectedLink));
const legacy=worker({initial:HANDLE});
assert.equal((await (await legacy.run({})).json()).wa_notes,1);
assert.deepEqual(legacy.writes,["link","comment"]);
assert.equal(legacy.cf.value,HANDLE);
const manual=worker({notes:[{comment_text:"#NOTA WA: "+HANDLE+". Customer beri "+REF}]});
assert.equal((await (await manual.run({})).json()).wa_notes,1);
assert.deepEqual(manual.writes,["bsuid","link","comment"]);
const uncertain=worker({dropNote:true});
assert.equal((await (await uncertain.run({})).json()).wa_errors,1);
assert.equal((await (await uncertain.run({})).json()).wa_uncertain,1);
assert.deepEqual(uncertain.writes,["bsuid","link","comment"]);
const old=worker({placedAt:"2026-12-16T00:45:59Z"});
assert.equal((await (await old.run({})).json()).wa_notes,1);
assert.deepEqual(old.writes,["bsuid","comment"]);
assert.equal(old.cf.value,BSUID);
const linkConflict=worker({initialLink:"https://wa.me/different_user"});
await linkConflict.run({}); assert.deepEqual(linkConflict.writes,[]);
const hasLink=worker({initial:HANDLE,initialLink:expectedLink,
 notes:[{comment_text:"#NOTA WA: "+HANDLE+". WhatsApp: "+expectedLink+" [WA-LINK:"+REF+"]"}]});
await hasLink.run({}); assert.deepEqual(hasLink.writes,[]);
const noUsername=worker({message:[{...msg,sender_username:"@bad!handle"}]});
await noUsername.run({});assert.equal(noUsername.linkField.value,"");
assert.equal(noUsername.cf.value,BSUID);
const dry=worker();
assert.equal((await (await dry.run({dry_run:true})).json()).wa_matches,1);
assert.deepEqual(dry.writes,[]);
for(const opt of [{initial:"MY.ENT.other"},{status:"CANCELLED"},{doubleTask:true},{noTask:true},{message:[]}]){
  const x=worker(opt);assert.equal((await (await x.run({})).json()).wa_notes,0);
  assert.deepEqual(x.writes,[]);
}
const arriving={noTask:true};const lateTask=worker(arriving);
assert.equal((await (await lateTask.run({})).json()).wa_notes,0);
arriving.noTask=false;assert.equal((await (await lateTask.run({})).json()).wa_notes,1);
const priorTask={message:[]};const lateChat=worker(priorTask);
assert.equal((await (await lateChat.run({})).json()).wa_notes,0);
priorTask.message=[msg];assert.equal((await (await lateChat.run({})).json()).wa_notes,1);
console.log("PASS WhatsApp exact-order no-phone staff sync: synthetic Edge entrypoints, negatives, legacy, dedup and uncertainty");
