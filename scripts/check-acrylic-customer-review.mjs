import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve,dirname} from 'node:path';
const path=resolve('supabase/functions/acrylic-customer-review/index.ts');
const source=(await readFile(path,'utf8')).replace(/^import 'jsr:.*';$/m,'')
 .replace(/from '(\.\.\/[^']+)'/g,(_,p)=>"from '"+pathToFileURL(resolve(dirname(path),p)).href+"'");
let handle;
globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture',ICETAK_MCP_WHATSAPP_IMAGE_KEY:'fixture'})[k]},serve:fn=>{handle=fn;}};
const id='acrylicQA', field='01cec4ef-a30b-443d-a43a-9ab09835b78c', asset='https://attachments.clickup.com/art.png';
const json=Response.json;
const current={id,list:{id:'18375902'},date_updated:'1234567890123',name:'QA',status:{status:'acrylic'},custom_fields:[{id:field,value:null,type_config:{options:[{id:'waiting',name:'Review by customer',orderindex:9}]}}],attachments:[{id:'art',url:asset,title:'Artwork.png'}]};
const cards={[id]:{stage:'acrylic',review_required:false}};
let designAction=null;
let receipt=null,provider='unknown', delivered=0, writes=0, failStatus=false, open=true, verifyFailure=false;
globalThis.fetch=async(input,init={})=>{
 const u=new URL(input), body=typeof init.body==='string'?JSON.parse(init.body):init.body;
 const n=u.pathname.split('/').at(-1), method=init.method||'GET';
 if(u.hostname==='fixture.supabase.co'){
  if(n==='user')return init.headers.authorization==='Bearer staff'?json({id:'staff'}):json({},401);
  if(n==='admin_users')return json([{username:'QA',role:'owner'}]);
  if(n==='private_runtime_settings')return json([{setting_value:'fixture'}]);
  if(n==='whatsapp_settings')return json([{text_value:'true'}]);
  if(n==='icetak_acrylic_review_cards')return json(cards);
  if(n==='icetak_acrylic_design_review')return json({action:designAction,original_attachment:'art',selected:null,original_url:asset});
  if(n==='icetak_acrylic_production_snapshot')return json({rows:[{task_id:id,attachments:current.attachments}]});
  if(n==='icetak_project_clickup_work'||n==='ingest_clickup_event')return json({});
  if(n==='ai_clickup_work_snapshots')return json([{list_id:'18375902',order_id:'QA',order_reference:'Customer display name',mapping_status:'webapp_id'}]);
  if(n==='orders')return json([{order_no:'IC-QA-001',status:'paid'}]);
  if(n==='acrylic_customer_review_sends'){
   if(method==='GET')return json(receipt?.state==='sent'?[receipt]:[]);
   if(method==='POST'){
    if(receipt?.state!=='failed'&&receipt)return json({},409);
    receipt={id:'00000000-0000-4000-8000-000000000001',...body,state:'sending'};return json([receipt]);
   }
   Object.assign(receipt,body);return json([receipt]);
  }
 }
 if(u.hostname==='attachments.clickup.com')return new Response(Uint8Array.of(137,80,78,71,13,10,26,10,1));
 if(u.hostname.endsWith('.supabase.co')){
  if(n==='acrylic-review-inbox'){
   if(body?.action==='channels'){
    const expires_at=new Date(open?Date.now()+3600000:Date.now()-1000).toISOString();
    return json({ok:true,channels:{shopee:{id:'sho',available:true,expires_at},whatsapp:{id:'wa',available:true,phone:'60123456789',expires_at}}});
   }
   assert.ok(body.get('file') instanceof File);
   delivered++;return json(provider==='sent'?{ok:true,status:'sent',provider_message_id:'msg'}:{ok:false,status:provider});
  }
  if(n==='external-whatsapp-send'){
   if(body.dry_run)return json({ok:true,can_send:true,conversation_id:'wa',phone:'60123456789'});
   delivered++;return json({ok:true,status:'sent',provider_message_id:'wamid',conversation_id:verifyFailure?'other':'wa',phone:'60123456789'});
  }
 }
 if(u.hostname==='api.clickup.com'){
  if(method==='GET')return json(current);
  writes++;
  if(method==='PUT'){if(failStatus)return json({},503);current.status.status=body.status;}
  else current.custom_fields[0].value=body.value;
  return json({});
 }
 throw Error('Unexpected mock route '+u.hostname+'/'+n);
};
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
const post=async(body,auth=true)=>{
 const r=await handle(new Request('https://fixture.supabase.co',{method:'POST',headers:{'content-type':'application/json',...(auth?{authorization:'Bearer staff'}:{})},body:JSON.stringify({task_id:id,...body})}));
 return {status:r.status,data:await r.json()};
};
assert.equal((await post({action:'channels'},false)).status,403);
const channels=(await post({action:'channels'})).data.channels;
assert.ok(channels.whatsapp.expires_at);assert.equal(channels.whatsapp.phone,undefined);
const send={action:'send',channel:'shopee',image_url:asset};
designAction={operation:'manual',state:'running'};
assert.match((await post({...send,source_attachment_id:'art'})).data.error,/Design manual belum disahkan/);
assert.equal(delivered,0);
designAction=null;
open=false;
assert.equal((await post(send)).status,409);assert.equal(delivered,0);assert.equal(writes,0);
open=true;provider='failed';
assert.equal((await post(send)).status,409);assert.equal(writes,0);
provider='unknown';
assert.equal((await post(send)).status,409);assert.equal(writes,0);
assert.equal((await post(send)).status,409);assert.equal(delivered,2);
receipt=null;provider='sent';failStatus=true;
assert.equal((await post(send)).data.pending_sync,true);assert.equal(receipt.state,'sent');
assert.equal(current.status.status,'acrylic');assert.equal(current.custom_fields[0].value,'waiting');
failStatus=false;assert.equal((await post({action:'sync'})).data.status,'review');assert.equal(delivered,3);
receipt=null;current.status.status='acrylic';current.custom_fields[0].value=null;verifyFailure=true;
assert.equal((await post({...send,channel:'whatsapp'})).status,409);assert.equal(current.status.status,'acrylic');
receipt=null;verifyFailure=false;
assert.equal((await post({...send,channel:'whatsapp'})).data.status,'review');
assert.equal(current.custom_fields[0].value,'waiting');assert.equal(receipt.provider_message_id,'wamid');
console.log('Admin boundary, countdown data redaction, closed window, failed/unknown sends, duplicate suppression, provider-confirmed stage update and retry passed.');
