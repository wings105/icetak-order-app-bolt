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
const current={id,list:{id:'18375902'},name:'QA',status:{status:'acrylic'},custom_fields:[{id:field,value:null,type_config:{options:[{id:'approved',name:'Approved',orderindex:1},{id:'edit',name:'Request Editing',orderindex:2}]}}],attachments:[{id:'art',url:asset,title:'Artwork.png',date:'1797000000000'}]};
const cards={[id]:{stage:'acrylic',review_required:false}};
let designAction=null, selected=null, previous=[];
const writes=[];
globalThis.fetch=async(input,init={})=>{
 const u=new URL(input), body=typeof init.body==='string'?JSON.parse(init.body):init.body;
 const n=u.pathname.split('/').at(-1), method=init.method||'GET';
 if(u.hostname==='fixture.supabase.co'){
  if(n==='user')return init.headers.authorization==='Bearer staff'?Response.json({id:'staff'}):Response.json({},401);
  if(n==='admin_users')return Response.json([{username:'QA',role:'owner'}]);
  if(n==='private_runtime_settings')return Response.json([{setting_value:'fixture'}]);
  if(n==='icetak_acrylic_review_cards')return Response.json(cards);
  if(n==='icetak_acrylic_design_review')return Response.json({action:designAction,original_attachment:'art',selected});
  if(n==='icetak_acrylic_production_snapshot')return Response.json({rows:[{task_id:id,jobs:['Acrylic cake topper']}]});
  if(n==='customer_design_review_jobs')return Response.json(previous);
  if(n==='icetak_project_clickup_work')return Response.json({});
 }
 if(u.hostname==='api.clickup.com'&&u.pathname.endsWith('/field/'+noticeId)&&method==='POST'){
  routeWrites.push(body);current.custom_fields[1].value=body.value;return new Response(null,{status:204});
 }
 if(u.hostname==='api.clickup.com'&&u.pathname.endsWith('/task/'+id)){
  if(method==='GET')return Response.json(current);
  if(method==='PUT'){writes.push(body);current.status.status=body.status;return Response.json(current);}
 }
 throw Error('Unexpected route '+u.hostname+'/'+n);
};
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
const post=async(body,auth=true)=>{
 const r=await handle(new Request('https://fixture.supabase.co',{method:'POST',headers:{'content-type':'application/json',...(auth?{authorization:'Bearer staff'}:{})},body:JSON.stringify({task_id:id,...body})}));
 return {status:r.status,data:await r.json()};
};
const noticeId='a8d00473-0010-4310-a0f0-aea2cf1a2f67',routeWrites=[];
current.date_updated='100';
current.custom_fields.push({id:noticeId,type:'labels',type_config:{options:[{id:'wa',label:'REVIEW-WA'},{id:'shop',label:'Review ke ShopeeChat'},{id:'stop',label:'No Review'}]},value:['other','wa']});
current.custom_fields.push({name:'Job',type:'labels',type_config:{options:[{id:'job',label:'Acrylic cake topper'}]},value:['job']});
const inspect={action:'workspace_info'};
assert.equal((await post(inspect,false)).status,403);
const info=(await post(inspect)).data;
assert.equal(info.images[0].id,'art');assert.equal(info.route,'whatsapp');
const change={action:'set_route',channel:'shopee',updated:'100',previous:'whatsapp'};
assert.equal((await post(change,false)).status,403);
assert.equal((await post({...change,updated:'99'})).status,409);
current.custom_fields[1].value.push('stop');
assert.equal((await post(change)).status,409);current.custom_fields[1].value.pop();
assert.equal((await post(change)).data.route,'shopee');
assert.equal((await post(change)).status,409);
assert.deepEqual(routeWrites,[{value:['other','shop']}]);
assert.equal((await post({action:'move_to_review',channel:'whatsapp'})).status,409);
const handoff={action:'move_to_review',source_attachment_id:'art'};
assert.equal((await post(handoff,false)).status,403);
assert.equal((await post({action:'send',channel:'shopee'})).status,409);
assert.equal((await post({...handoff,source_attachment_id:'old'})).status,409);
designAction={operation:'manual',state:'running'};
assert.match((await post(handoff)).data.error,/Design manual belum disahkan/);
designAction=null; selected='private'; assert.equal((await post(handoff)).status,409); selected=null;
current.custom_fields[0].value='approved'; assert.equal((await post(handoff)).status,409); current.custom_fields[0].value=null;
assert.equal(writes.length,0);
assert.equal((await post(handoff)).data.status,'review');
assert.equal((await post(handoff)).data.already,true);
assert.deepEqual(writes,[{status:'review'}]);
const resend={...handoff,action:'resend_review'};
assert.equal((await post(resend)).status,409);
current.custom_fields[0].value='edit';
previous=[{attachment_id:'art',sent_at:'2026-12-01T01:00:00Z',state:'revision'}];
assert.equal((await post(resend)).status,409);
previous[0].attachment_id='older-art';
assert.equal((await post(resend)).data.status,'review');
assert.deepEqual(writes,[{status:'review'},{status:'acrylic'},{status:'review'}]);
console.log('Acrylic handoff writes only Review status, rejects stale or pending artwork and repeats safely.');
