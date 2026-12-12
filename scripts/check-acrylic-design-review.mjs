import assert from 'node:assert/strict';
import {createAcrylicDesignReview} from '../supabase/functions/acrylic-design-review/handler.ts';

const taskId='qa-acrylic', id='aaaa0000-1111-4222-8333-444444444444';
const version2='bbbb0000-1111-4222-8333-444444444444';
const updated='1796822400000', path=taskId+'/'+('a'.repeat(32))+'.png';
const url='https://fixture.supabase.co';
const bytes=Buffer.alloc(40);
Buffer.from('89504e470d0a1a0a','hex').copy(bytes);
bytes.writeUInt32BE(1760,16);bytes.writeUInt32BE(1280,20);
const storage=new Map([['acrylic-ai-output/'+path,bytes]]);
const original={id:'original-file',title:'Acrylic_AI_'+taskId+'.png',url:'https://attachments.clickup.com/original.png'};
const thumbnail='https://t123.p.clickup-attachments.com/large.png';
const manual={id:'manual-file',title:'manual.jpg',url:'https://attachments.clickup.com/manual.jpg',mimetype:'image/jpeg'};
const jpg=Buffer.alloc(48);Buffer.from('ffd8ff','hex').copy(jpg);
const state={openAI:true,approver:true,task:{id:taskId,name:'QA Acrylic',status:{status:'acrylic'},list:{id:'18375902'},
 date_updated:updated,attachments:[original]}, detail:{original_attachment:original.id,original_path:path,versions:[],selected:null,action:null,updated_at:updated,image_url:thumbnail,original_url:original.url},
 job:null,requests:[],edits:[],comments:[],uploads:0,releases:0,projection:[],records:[],loseStatusResponse:false,providerReads:0,signs:0};
const json=(value,status=200)=>Response.json(value,{status});
const fetcher=async (target,init={})=>{
 const u=new URL(target), method=init.method||'GET';
 const body=typeof init.body==='string'?JSON.parse(init.body):init.body;
 if(u.hostname==='fixture.supabase.co') {
  if(u.pathname==='/auth/v1/user')return init.headers.authorization==='Bearer qa-admin'?json({id:'qa-user'}):json({},401);
  if(u.pathname.endsWith('/admin_users'))return json([{role:'staff',username:'tester'}]);
  if(u.pathname.endsWith('/admin_permissions'))return json([{permissions:state.approver?['approve_production']:['view_orders']}]);
  if(u.pathname.endsWith('/private_runtime_settings'))return json([{setting_value:u.search.includes('order_brief_worker_token')?'worker-qa':'clickup-qa'}]);
  if(u.pathname.endsWith('/icetak_openai_access'))return json({allowed:state.openAI});
  if(u.pathname.endsWith('/icetak_acrylic_design_review')) {
   if(body.p_action==='list')return json({ok:true,items:[{task_id:taskId,image_url:thumbnail,original_url:original.url},{task_id:'manual',image_url:'https://unrelated.example/large',original_url:manual.url},{task_id:'empty',status:'acrylic',original_url:null},{task_id:'printing',status:'cake topper - printing',original_url:manual.url},{task_id:'invalid',original_url:'https://unrelated.example/design'}],edit_enabled:state.openAI});
   if(body.p_action==='detail')return json(state.detail);
   if(body.p_action==='submit'){state.requests.push(body.p_data);return json({ok:true,state:'queued'});}
   if(body.p_action==='retry')return json({ok:true,state:'queued'});
   if(body.p_action==='claim')return json(state.job);
   if(body.p_action==='state'){state.records.push(body.p_data);return json({ok:true});}
   if(body.p_action==='reserve')return json(state.openAI?{ok:true,model:'qa-image'}:{ok:false,error:'OPENAI_PAUSED'});
  }
  if(u.pathname.includes('/storage/v1/object/sign/')){state.signs++;return json({signedURL:u.pathname.replace('/storage/v1','')+'?token=qa'});}
  if(u.pathname.includes('/storage/v1/object/')){
   const key=u.pathname.split('/storage/v1/object/')[1];
   if(method==='POST'){
    if(storage.has(key))return json({},409);
    storage.set(key,Buffer.from(await body.arrayBuffer()));return json({});
   }
   return storage.has(key)?new Response(storage.get(key)):json({},404);
  }
  if(u.pathname.endsWith('/icetak_project_clickup_work')||u.pathname.endsWith('/ingest_clickup_event')){
   state.projection.push(body);return json({ok:true});
  }
 }
 if(u.hostname==='api.openai.com'){
  assert.equal(u.pathname,'/v1/images/edits');
  state.edits.push({files:body.getAll('image[]'),prompt:body.get('prompt')});
  return json({data:[{b64_json:bytes.toString('base64')}]});
 }
 if(target===manual.url)return new Response(jpg);
 if(u.hostname==='api.clickup.com'){
  if(method==='GET')state.providerReads++;
  if(u.pathname.endsWith('/list/18375902'))return json({statuses:[{status:'cake topper - printing'}]});
  if(u.pathname.endsWith('/attachment')){
   state.uploads++;
   const title=body.get('attachment').name;
   state.task.attachments.push({id:'uploaded-version',title,url:'https://attachments.clickup.com/revised.png'});
   return json({id:'uploaded-version'});
  }
  if(u.pathname.endsWith('/comment')){
   if(method==='POST')state.comments.unshift({id:'qa-comment',date:updated,comment_text:body.comment_text});
   return json(method==='POST'?{id:'qa-comment'}:{comments:state.comments});
  }
  if(u.pathname.endsWith('/task/'+taskId)){
   if(method==='PUT'){
    state.releases++;state.task.status.status=body.status;
    if(state.loseStatusResponse)throw Error('network');
   }
   return json(state.task);
  }
 }
 throw Error('Unexpected test request '+u.pathname);
};
const handler=createAcrylicDesignReview({url,key:'test-service',aiKey:'test-ai',fetcher});
const call=async (body,{worker=false,admin=true}={})=>{
 const form=body instanceof FormData;
 const auth=worker?{'x-order-brief-token':'worker-qa'}:admin?{authorization:'Bearer qa-admin'}:{};
 const r=await handler(new Request(url,{method:'POST',headers:{...auth,...(!form?{'content-type':'application/json'}:{})},body:form?body:JSON.stringify(body)}));
 return {status:r.status,data:await r.json()};
};
assert.equal((await call({action:'list'},{admin:false})).status,403);
state.approver=false;
assert.equal((await call({action:'list'})).status,403);
state.approver=true;
const all=(await call({action:'list'})).data.items;
assert.equal(all.length,5);
assert.equal(all[2].original_url,'');
assert.equal(all[3].status,'cake topper - printing');
assert.equal(all[1].image_url,manual.url);
const v1=(await call({action:'detail',task_id:taskId})).data;
assert.equal(v1.image_url,thumbnail);
assert.equal(v1.original_url,original.url);
assert.equal(v1.source_attachment_id,original.id);
assert.equal(state.signs,0);
assert.equal(state.providerReads,0);
const asInput={task_id:taskId,id,base_id:null,source_attachment_id:original.id,updated_at:updated,note:'Rapatkan nama'};
state.openAI=false;
assert.equal((await call({action:'edit',...asInput})).data.code,'OPENAI_PAUSED');
state.openAI=true;
assert.equal((await call({action:'edit',...asInput})).status,202);
assert.equal(state.requests.at(-1).reference_mime,null);

const makeForm=()=>{
 const form=new FormData();
 for(const [name,value] of Object.entries({action:'edit',...asInput,id:version2}))form.set(name,value||'');
 form.set('reference',new File([bytes],'reference.png',{type:'image/png'}));
 return form;
};
assert.equal((await call(makeForm())).status,202);
assert.equal(state.requests.at(-1).reference_mime,'image/png');
const run=async (operation,extras={})=>{
 state.records=[];
 state.job={...state.requests.at(-1),operation,lease:id,expected_task_updated:updated,receipt:{},
  original_attachment:original.id,base_path:path,...extras};
 assert.equal((await call({action:'run'},{worker:true})).status,200);
 return state.records.at(-1);
};
assert.equal((await run('edit')).state,'succeeded');
assert.equal(state.edits[0].files.length,2);
assert.match(state.edits[0].prompt,/Rapatkan nama/);
assert.equal((await run('edit',{receipt:{generation_started:true}})).state,'succeeded');
assert.equal(state.edits.length,1);
assert.equal((await run('edit',{id,receipt:{generation_started:true}})).error,'GENERATION_UNKNOWN');
assert.equal((await run('edit',{id,reference_mime:null})).state,'succeeded');
assert.equal(state.edits.at(-1).files.length,1);
assert.equal((await run('approve',{expected_task_updated:'0000000000000'})).error,'TASK_CHANGED');
assert.equal(state.releases,0);

state.detail.versions=[{id:version2,note:'Rapatkan nama'}];state.detail.selected=version2;
assert.equal((await call({action:'detail',task_id:taskId,version_id:'original'})).data.viewed,null);
const edited=(await call({action:'detail',task_id:taskId})).data;
assert.equal(edited.viewed,version2);
assert.match(edited.image_url,/\?token=qa$/);
assert.equal(state.signs,1);
state.task.attachments.push(manual);
assert.equal((await run('edit',{base_path:null,original_attachment:manual.id,reference_mime:null,
 id:'cccc0000-1111-4222-8333-444444444444'})).state,'succeeded');
assert.equal(state.edits.at(-1).files[0].type,'image/jpeg');
// A manual upload must attach the exact file and select it without OpenAI or printing.
const manualId='dddd0000-1111-4222-8333-444444444444';
const manualForm=new FormData();
for(const [name,value] of Object.entries({...asInput,action:'manual',id:manualId,note:'Design dari Photoshop'}))
 manualForm.set(name,value||'');
assert.equal((await call({action:'manual',...asInput,id:manualId})).data.code,'INVALID_REFERENCE');
manualForm.set('reference',new File([jpg],'photoshop.jpg',{type:'image/jpeg'}));
state.openAI=false;
assert.equal((await call(manualForm)).status,202);
assert.equal(state.requests.at(-1).reference_mime,'image/jpeg');
const checks={uploads:state.uploads,edits:state.edits.length,releases:state.releases,comments:state.comments.length};
assert.equal((await run('manual')).error,'MANUAL_PREVIEW_UNCONFIRMED');
assert.equal(state.uploads,checks.uploads+1);
assert.equal(state.edits.length,checks.edits);
assert.equal(state.releases,checks.releases);
assert.equal(state.comments.length,checks.comments+1);
assert.match(state.comments[0].comment_text,/Design dari Photoshop/);
const event=state.projection.at(-1).p_event;
assert.equal(event.raw_payload.history_items[0].comment.comment[0].image.id,'uploaded-version');
assert.equal(event.current_status,'acrylic');
const earlierDetail={...state.detail};
state.detail.original_attachment='uploaded-version';
state.detail.selected=null;
const finish=await run('manual',{receipt:{validated:true,upload_started:true,comment_started:true}});
assert.equal(finish.state,'succeeded');
assert.equal(finish.receipt.attachment_id,'uploaded-version');
assert.equal(state.uploads,checks.uploads+1);
assert.equal(state.comments.length,checks.comments+1);
state.detail=earlierDetail;
state.comments.shift();
state.uploads=checks.uploads;
state.projection=[];
state.task.attachments.pop();
state.openAI=true;
const firstId='eeee0000-1111-4222-8333-444444444444';
const oldAttachments=state.task.attachments;
state.task.attachments=[];
const savedDetail=state.detail;
state.detail={...state.detail,original_attachment:null,original_url:null,image_url:null,selected:null,versions:[]};
assert.equal((await call({action:'detail',task_id:taskId})).data.image_url,'');
const firstUpload=new FormData();
for(const [name,value] of Object.entries({...asInput,action:'manual',id:firstId,source_attachment_id:'',note:'First artwork'}))firstUpload.set(name,value||'');
firstUpload.set('reference',new File([jpg],'first.jpg',{type:'image/jpeg'}));
assert.equal((await call(firstUpload)).status,202);
assert.equal(state.requests.at(-1).source_attachment_id,'');
state.detail.original_attachment='uploaded-version';
assert.equal((await run('manual',{original_attachment:null})).state,'succeeded');
assert.equal(state.task.attachments.length,1);
assert.equal(state.task.status.status,'acrylic');
state.task.attachments=oldAttachments;
state.detail=savedDetail;
state.uploads=0;
state.comments.shift();
state.projection=[];
const approve={action:'approve',task_id:taskId,id,base_id:version2,source_attachment_id:original.id,updated_at:updated,note:'Potong dua unit #nota'};
assert.equal((await call(approve)).status,202);
const approvedPath='review/'+taskId+'/'+version2+'.png';
state.loseStatusResponse=true;
assert.equal((await run('approve',{base_path:approvedPath})).state,'failed');
assert.equal(state.releases,1);
const receipt=Object.assign({},...state.records.map(record=>record.receipt));
assert.equal(receipt.status_started,true);
state.loseStatusResponse=false;
assert.equal((await run('approve',{base_path:approvedPath,receipt})).state,'succeeded');
assert.equal(state.uploads,1);
assert.equal(state.comments.length,1);
assert.equal(state.comments[0].comment_text,'#NOTA\nPotong dua unit\n\n[iCetak:'+id+']');
assert.equal(state.releases,1);
assert.equal(state.task.status.status,'cake topper - printing');
assert.equal(state.projection.at(-1).p_event.raw_payload.history_items[0].comment.comment[0].image.id,'uploaded-version');
console.log('Acrylic review worker and gateway: admin permissions, original and revised preview, text/image edits, AI pause, uncertain generation, stale approval, note, correct attachment, verified ClickUp printing and receipt recovery passed.');
