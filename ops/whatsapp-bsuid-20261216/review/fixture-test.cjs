const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(process.argv[2] || './index.ts','utf8');
const start=source.indexOf("  const taskBsuid = channel === 'whatsapp'");
const end=source.indexOf('  const { data: brief }',start);
assert(start>0&&end>start);
const partial=stripTypeScriptTypes(source.slice(start,end),{mode:'transform'});
const event=(o={})=>({channel:'whatsapp',order:{reference:'261299CASEVALID',shopee:true,whatsapp:true},phone:'',task:{id:''},previous:null,enabled:true,result:{ok:true,conversation_id:'exact-chat',bsuid:'MY.ENT.fixture100'},...o});
async function run(input){
 const calls=[];
 const fn=vm.runInNewContext('(async (input, calls) => {const {channel,order,phone,task,previous}=input; const taskWhatsAppId=(task)=>/^[A-Z]{2}\\.(?:ENT\\.)?[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/i.test(task.id)?task.id:""; const whatsappUserId = (value) => taskWhatsAppId({id:value||""}); const whatsappReviewAllowed=async(order,contact)=>{calls.push(["gate",Boolean(contact)]);return input.enabled&&order.whatsapp&&(!order.shopee||Boolean(contact));}; const conn={bridge:async(x)=>{calls.push(["resolve",x.action]);return input.result;}}; '+partial+';return {destination,context};})');
 try{return {calls,v:await fn(input,calls)}}catch(e){return {calls,e:e.message}}
}
(async()=>{
 let x=await run(event({task:{id:'@staff_handle'}}));assert.equal(x.v.destination.bsuid,'MY.ENT.fixture100');assert.deepEqual(x.calls.map(a=>a[0]),['resolve','gate']);assert(!('direct'in x.v.context));
 x=await run(event({result:{ok:false,reason:'ambiguous_reference'}}));assert.equal(x.e,'ambiguous_reference');
 for(const bsuid of [null, '@staff_handle', '60123456789']){x=await run(event({result:{ok:true,conversation_id:'matched',bsuid}}));assert.equal(x.e,'review_whatsapp_identity_unverified')}
 x=await run(event({enabled:false}));assert.equal(x.e,'review_whatsapp_identity_unverified');
 x=await run(event({previous:{conversation_id:'unrelated'}}));assert.equal(x.e,'review_original_conversation_changed');
 x=await run(event({phone:'60123456789',result:{ok:true,conversation_id:'exact-chat'}}));assert.equal(x.v.context.direct.phone,'60123456789');assert.deepEqual(x.calls.map(a=>a[0]),['gate','resolve']);
 x=await run(event({task:{id:'MY.ENT.fixture200'}}));assert.equal(x.e,'review_whatsapp_id_changed');
 x=await run(event({channel:'shopee',result:{ok:true,conversation_id:'shopee-chat'}}));assert.equal(x.v.destination.conversation_id,'shopee-chat');assert.equal(x.calls.length,1);
 console.log('10 fixture assertions passed; no network or customer sends');
})().catch(e=>{console.error(e);process.exitCode=1});
