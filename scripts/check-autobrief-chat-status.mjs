import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {chatStatus,chatStatusLines} from '../supabase/functions/clickup-order-brief/chat-status.ts';
const original=globalThis.fetch;
let calls=0;
globalThis.fetch=async(_url,options)=>{
 calls++;
 const body=JSON.parse(options.body);
 assert.equal(body.action,'chat_links');
 assert.deepEqual(body.message_ids,['wa']);
 return Response.json({ok:true,whatsapp_url:'https://wa.me/60123456789'});
};
const wa={id:'wa',channel:'whatsapp',direction:'inbound',message_type:'text',text_content:'Nama Ali'},sh={id:'sh',channel:'shopee',direction:'inbound',message_type:'text',text_content:'Nama Ali'};
for(const [messages,w,s] of [[[],'none','none'],[[wa],'present','none'],[[sh],'none','present'],[[wa,sh],'present','present']]){
 const result=await chatStatus({messages},'test','https://inbox.test');
 assert.equal(result.whatsapp,w);assert.equal(result.shopee,s);
 assert.equal(result.whatsapp_url,w==='present'?'https://wa.me/60123456789':null);
 assert.equal(chatStatusLines(result).length,2);
}
assert.equal(calls,2);
const metadataOnly=await chatStatus({messages:[
 {...sh,message_type:'system',text_content:'[Shopee order: 261203ABCDEFGH]'},
 {...sh,message_type:'text',text_content:'[Shopee item: 12345]'},
 {...sh,message_type:'product',text_content:''},
 {...wa,text_content:'[unsupported]'}
]},'test','test');
assert.equal(metadataOnly.whatsapp,'none');
assert.equal(metadataOnly.shopee,'none');
assert.equal(calls,2);
assert.equal((await chatStatus({messages:[{...sh,message_type:'image',text_content:'',media_url:'https://image.test'}]},'test','test')).shopee,'present');

assert.equal((await chatStatus({messages:[{...wa,direction:'outbound'},{...sh,is_history:true}]},'test','test')).whatsapp,'none');
assert.equal((await chatStatus({unavailable:true,messages:[]},'test','test')).whatsapp,'unverified');
globalThis.fetch=async()=>{throw Error('offline')};
assert.equal((await chatStatus({messages:[wa]},'test','test')).whatsapp,'present');
assert.equal((await chatStatus({messages:[wa]},'test','test')).whatsapp_url,null);
globalThis.fetch=async()=>Response.json({ok:true,whatsapp_url:'https://evil.test/60123456789'});
assert.equal((await chatStatus({messages:[wa]},'test','test')).whatsapp_url,null);
const source=readFileSync('supabase/functions/clickup-order-brief/index.ts','utf8').replace(/^import .*;\n/gm,'');
const api=new Function('Deno','installOpenAiTelemetry',stripTypeScriptTypes(source)+';return {briefText,briefComment};')({env:{get:()=>''},serve:()=>{}},()=>{});
const lines=chatStatusLines({whatsapp:'present',shopee:'none',whatsapp_url:'https://wa.me/60123456789'});
const comment=api.briefText('test','CN1001','Sample Child\nTurn 5','','',false,true,98,'',[],{},'TESTORDER').replace('\nSKU product:','\n'+lines.join('\n')+'\nSKU product:');
const ops=api.briefComment(comment);
assert.match(ops.map(o=>o.text).join(''),/chat whatsapp: ✅ https:\/\/wa.me\/60123456789/);
assert.ok(ops.some(o=>o.attributes.link==='https://wa.me/60123456789'));
assert.ok(ops.some(o=>o.text==='✅'&&o.attributes.bold));
assert.ok(ops.some(o=>o.attributes['code-block']));
// Execute the actual authenticated gateway handler, including BSUID metadata lookup.
let handle;
const gateway=readFileSync('supabase/inbox-functions/task-brief-media/index.ts','utf8').replace(/^import .*;\n/gm,'');
let metadataPhone='60123456789';
new Function('Deno','fetch',stripTypeScriptTypes(gateway))({env:{get:()=>''},serve:fn=>{handle=fn}},async url=>{
 if(url.includes('private_runtime_settings'))return Response.json([{setting_value:'test'}]);
 if(url.includes('/messages?'))return Response.json([{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',conversation_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}]);
 if(url.includes('/conversations?'))return Response.json([{external_customer_id:'BSUID-test',metadata:{whatsapp_phone:metadataPhone}}]);
 throw Error('unexpected '+url);
});
const request=(token='test',ids=['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'])=>new Request('https://test',{method:'POST',headers:{'x-admin-window-token':token,'content-type':'application/json'},body:JSON.stringify({action:'chat_links',message_ids:ids})});
assert.equal((await handle(request('wrong'))).status,401);
assert.equal((await handle(request('test',['invalid']))).status,400);
assert.equal((await (await handle(request())).json()).whatsapp_url,'https://wa.me/60123456789');
metadataPhone='invalid';
assert.equal((await (await handle(request())).json()).whatsapp_url,null);
globalThis.fetch=original;
console.log('PASS four channel combinations, outbound/history exclusion, unavailable context, safe link handling, rich copy blocks and authenticated BSUID gateway');
