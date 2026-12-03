import test from 'node:test';
import assert from 'node:assert/strict';
import { createObservedFetch, requestMetadata } from '../supabase/functions/_shared/openai-telemetry.mjs';
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','x-request-id':'req-test'}});
function observer(fetchImpl,record=()=>{}){const pending=[];return {pending,fetch:createObservedFetch({fetchImpl,moduleId:'test',record:async data=>record(data),waitUntil:p=>pending.push(p),uuid:()=> '7f4e93cb-850a-4050-83de-22f838041607'})};}
test('Preserves request and caller response while storing usage and system instructions only',async()=>{
 const records=[];let sent;const response=json({model:'actual-model',usage:{input_tokens:12,output_tokens:4},output:[{text:'private output'}]});
 const o=observer(async(...args)=>{sent=args;return response},r=>records.push(r));
 const init={method:'POST',headers:{authorization:'Bearer not-recorded'},body:JSON.stringify({model:'requested',instructions:'System',input:[{role:'user',content:[{type:'input_text',text:'private customer transcript'}]}]})};
 const actual=await o.fetch('https://api.openai.com/v1/responses',init);assert.equal(actual,response);assert.equal(sent[1],init);assert.equal((await actual.json()).model,'actual-model');await Promise.all(o.pending);
 assert.equal(records[0].usage.input_tokens,12);assert.equal(records[0].model,'actual-model');assert.equal(records[0].instructions,'System');assert.ok(!JSON.stringify(records).includes('private'));assert.ok(!JSON.stringify(records).includes('Bearer'));
});
test('Records provider failures without modifying provider response',async()=>{
 const rows=[];const o=observer(async()=>json({error:{code:'insufficient_quota',message:'excluded detail'}},429),r=>rows.push(r));
 assert.equal((await o.fetch('https://api.openai.com/v1/chat/completions',{method:'POST',body:'{"model":"m"}'})).status,429);await Promise.all(o.pending);assert.equal(rows[0].error_code,'insufficient_quota');assert.equal(rows[0].usage,null);assert.ok(!JSON.stringify(rows).includes('excluded detail'));
});
test('Retains original timeout identity; logging rejection cannot break operational request',async()=>{
 const error=new DOMException('private payload','TimeoutError');const rows=[];const o=observer(async()=>{throw error},r=>{rows.push(r);throw Error('db unavailable')});
 await assert.rejects(o.fetch('https://api.openai.com/v1/images/generations',{method:'POST',body:'{"model":"image"}'}),e=>e===error);await Promise.all(o.pending);assert.equal(rows[0].error_code,'request_timeout');
});
test('Ignores non-provider traffic and free model access checks',async()=>{
 let calls=0;const o=observer(async()=>{calls++;return json({ok:true})},()=>assert.fail('must not record'));
 await o.fetch('https://api.openai.com/v1/models/m');await o.fetch('https://api.openai.com.evil.test/v1/responses',{method:'POST'});assert.equal(calls,2);assert.equal(o.pending.length,0);
});
test('Image form instructions exclude bytes and redact credentials',()=>{
 const form=new FormData();form.append('model','image');form.append('prompt','Draw words sk-notarealkey123456789');form.append('image',new Blob(['secret image']));const data=requestMetadata({body:form});assert.equal(data.requested_model,'image');assert.ok(data.instructions.includes('[REDACTED]'));assert.ok(!JSON.stringify(data).includes('secret image'));
});
