import assert from 'node:assert/strict';
import {formatPrintWording} from '../supabase/functions/clickup-order-brief/wording-style.ts';

globalThis.Deno={env:{get:key=>key==='OPENAI_API_KEY'?'synthetic':key==='ICETAK_BRIEF_MODEL'?'test-model':undefined}};
const originalFetch=globalThis.fetch;
const digest=async value=>value;
let calls=0,output,fail=false;
globalThis.fetch=async(url,options)=>{
 assert.equal(url,'https://api.openai.com/v1/responses');
 const body=JSON.parse(options.body);
 assert.equal(body.store,false);
 assert.match(body.instructions,/personal name/);
 assert.match(body.instructions,/explicit customer request/);
 assert.match(body.instructions,/spaces and line breaks/);
 assert.ok(JSON.parse(body.input[0].content[0].text).wording);
 calls++;
 return fail?Response.json({error:'unavailable'},{status:503}):Response.json({
  model:'test-model',output:[{content:[{type:'output_text',text:JSON.stringify(output)}]}]
 });
};
try{
 const wording='selamat hari lahir\nSAMPLE CHILD 6 tahun ❤️';
 const input={wording,target:{profile:'edible'},note:wording,messages:[]};
 output={wording:'Selamat Hari Lahir\nSAMPLE CHILD 6 Tahun ❤️',confidence:98,reason:'Ordinary wording only'};
 const result=await formatPrintWording(input,digest);
 assert.equal(result.ok,true);
 assert.equal(result.wording,output.wording);
 await formatPrintWording({...input,previous:result},digest);
 assert.equal(calls,1);
 const lower={wording:'happy birthday Ali',note:'Please keep happy birthday lowercase',messages:[]};
 output={wording:lower.wording,confidence:99,reason:'Explicit customer lowercase instruction'};
 assert.equal((await formatPrintWording(lower,digest)).wording,lower.wording);
 for(const changed of [
  'Selamat Hari Lahir\nSAMPLE CHILD 7 Tahun ❤️',
  'Happy Birthday\nSAMPLE CHILD 6 Tahun ❤️',
  'Selamat Hari Lahir SAMPLE CHILD 6 Tahun ❤️',
  'Selamat Hari Lahir\nSAMPLE CHANGED 6 Tahun ❤️'
 ]){
  output={wording:changed,confidence:99};
  const rejected=await formatPrintWording(input,digest);
  assert.equal(rejected.ok,false);
  assert.equal(rejected.wording,wording);
 }
 output={wording:wording.toUpperCase(),confidence:80};
 assert.equal((await formatPrintWording(input,digest)).ok,false);
 fail=true;
 const failed=await formatPrintWording(input,digest);
 assert.equal(failed.wording,wording);
 assert.equal(failed.ok,false);
 const before=calls;
 await formatPrintWording({...input,previous:failed},digest);
 assert.equal(calls,before);
}finally{globalThis.fetch=originalFetch;}
console.log('PASS model title casing, source names/numbers/lines, explicit case instruction, case-only validation, cache and failed-provider fallback');

const {processPrint}=await import('../supabase/functions/clickup-order-brief/print-brief.ts');
const orderId='00000000-0000-4000-8000-000000000001',taskId='style-task',orderNo='261203TESTSTYLE';
const wording='happy birthday\nSAMPLE CHILD 6 tahun',formatted='Happy Birthday\nSAMPLE CHILD 6 Tahun';
const note='Wording: '+wording;
const task={id:taskId,list:{id:'18375902'},status:{status:'design edible image'},attachments:[],custom_fields:[
 {id:'sku',name:'SKU',value:'5 inch'},{id:'order',name:'ORDER ID / customer name',value:orderNo},
 {id:'word',name:'Customize Name',value:note},{id:'review',name:'Review customer',value:null},
 {id:'confirmed',name:'confirmed',value:false}
]};
let saved,comment;
globalThis.fetch=async(url)=>{
 if(String(url).includes('/task-brief-media'))return Response.json({ok:true,context:{order_id:orderId,channels:{shopee:'matched'},messages:[
  {id:orderId,channel:'shopee',direction:'inbound',message_type:'image',created_at:'2026-12-02T01:00:00Z',media_url:'https://img.susercontent.com/style.jpg'}
 ]}});
 assert.equal(url,'https://api.openai.com/v1/responses');
 return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({wording:formatted,confidence:99,reason:'Only ordinary word case'})}]}]});
};
try{
 const deps={inbox:'https://inbox.test',digest,clock:()=>'',rich:text=>[{text}],allowedHost:()=>true,
  summarize:async()=>({}),formatWording:input=>formatPrintWording(input,digest),
  safeDownload:async()=>({bytes:new Uint8Array([255,216,255]),mime:'image/jpeg'}),
  db:async(path,body)=>{
   if(path.startsWith('marketplace_orders?'))return [{id:orderId,provider:'shopee',order_sn:orderNo,placed_at:'2026-12-02T01:00:00Z',current_status:'READY_TO_SHIP',buyer_message:note,detail_complete:true}];
   if(path.startsWith('marketplace_order_items?'))return [{title:'Edible Image Print Only',variation_name:'5 inch',quantity:1}];
   if(path==='rpc/icetak_print_previous_whatsapp_close')return null;
   if(path==='rpc/icetak_record_order_brief'){saved=body;return true;}
   throw Error('Unexpected DB '+path);
  },
  clickup:async(_token,path,method='GET',body)=>{
   if(path==='task/'+taskId)return task;
   if(path.endsWith('/attachment')){const attachment={id:'asset',title:body.get('attachment').name};task.attachments.push(attachment);return attachment;}
   if(path.endsWith('/comment')&&method==='GET')return {comments:[]};
   if(path.endsWith('/comment')){comment=body;return {id:'comment'};}
   if(path.includes('/field/')){task.custom_fields.find(field=>path.endsWith('/'+field.id)).value=body.value;return {};}
   throw Error('Unexpected ClickUp '+path);
  }
 };
 const result=await processPrint({task_id:taskId,source_fingerprint:'test',lease_until:new Date(Date.now()+240000).toISOString()},
  {task_id:taskId,list_id:'18375902',marketplace_order_id:orderId,order_reference:orderNo,clickup_status:'design edible image'},
  {profile:'edible',initial_status:'design edible image'},'test','test',deps);
 assert.equal(result.status,'BRIEF_READY',JSON.stringify(result));
 assert.equal(saved.p_brief.wording,formatted);
 assert.equal(saved.p_brief.actual_buyer_note,note);
 assert.equal(saved.p_brief.wording_style.ok,true);
 assert.equal(task.custom_fields.find(field=>field.id==='word').value,formatted);
 assert.ok(comment.comment.some(part=>part.text.includes(formatted)));
 console.log('PASS actual print worker saves AI capitalization to AutoBrief and Customize Name while retaining original buyer note');
}finally{globalThis.fetch=originalFetch;}
