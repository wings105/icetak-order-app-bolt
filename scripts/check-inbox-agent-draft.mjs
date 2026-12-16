import assert from 'node:assert/strict';
import test from 'node:test';
import {deskHandler} from '../supabase/inbox-functions/inbox-agent-draft/handler.ts';
import {notice,work} from '../supabase/inbox-functions/customer-agent-inbox/worker.ts';

const id='10000000-1111-4000-8111-000000000001',mid='10000000-1111-4000-8111-000000000002',job='10000000-1111-4000-8111-000000000003';
function fixture(channel='whatsapp',flags={}){
 const calls=[],text='Nak saiz berapa ya?';
 let reserved=false;
 const handle=deskHandler({
  member:async()=>flags.guest?null:{id:'operator',role:flags.role||'owner',active:!flags.disabled},
  rpc:async(action,data,actor)=>{
   assert.equal(actor,'inbox:operator');calls.push({action,data});
   if(action==='context')return {active:true,text,teachable:true,wordingVersion:1,job_id:job,channel,shop:'fixture',original:{text},
    conversation:{channel,id,revision:'rev',messages:[{id:mid,media_url:'private'}],external_customer_id:'fixture',
      identities:[{channel,external_id:'MY.123',phone:flags.idOnly?null:'fixture'}]}};
   if(action==='reserve'){
     if(flags.stale||reserved)return {error:'CHAT_CHANGED'};
     reserved=true;return {job_id:job,lease:'lease'};
   }
   if(action==='settle')return {state:data.receipt?'sent':'uncertain'};
   return {ok:true};
  },
  policy:async()=>({ok:true,can_send:!flags.blocked}),
  plan:async b=>{
   calls.push({action:'plan',data:b});assert.equal(b.conversation.messages[0].media_url,null);
   return b.lesson?{ok:true,saved:2,answer:b.lesson.answer}:{ok:true,result:{action:'reply',text:flags.changed?'new':text}};
  },
  whatsapp:async data=>{
    if(data.dry_run)return {ok:true,dry_run:true,can_send:true,has_24h_window:!flags.expired,conversation_id:flags.wrong?mid:id};
    calls.push({action:'send',data});if(flags.timeout)throw Error('timeout');
    return {ok:true,provider_message_id:'provider',conversation_id:id};
  },
  shopee:async data=>{calls.push({action:'send',data});return {ok:true,provider_message_id:'provider'};}
 });
 const post=async(action,fields={})=>handle(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify({
   action,conversation_id:id,message_id:mid,version:'version',actor:'spoof',phone:'bad',job_id:mid,before:text,text:'malicious',approved:true,...fields
 })}));
 const run=async(...args)=>(await post(...args)).json();
 return {calls,post,run,sent:()=>calls.filter(x=>x.action==='send').map(x=>x.data)};
}
test('authenticated member, owner-only teaching and explicit send',async()=>{
 for(const flags of [{guest:true},{disabled:true},{role:'visitor'}]){
   const f=fixture('whatsapp',flags);assert.ok([401,403].includes((await f.post('approve')).status));assert.equal(f.calls.length,0);
 }
 const f=fixture('shopee',{role:'agent'});assert.equal((await f.post('teach')).status,403);
 assert.equal((await f.run('edit',{approved:false})).ok,false);assert.equal(f.sent().length,0);
 for(const action of ['reserve','settle','replace'])assert.equal((await f.post(action)).status,400);
});
test('one approval binds original text, server recipient and stable ID, including WhatsApp ID only',async()=>{
 for(const channel of ['whatsapp','shopee']){
   const f=fixture(channel,{idOnly:true});
   const resp=await Promise.all([f.run('approve'),f.run('approve')]);
   assert.equal(resp.filter(x=>x.sent).length,1);assert.equal(f.sent().length,1);
   const [sent]=f.sent();assert.equal(sent.text||sent.message,'Nak saiz berapa ya?');
   assert.equal(sent.request_id,channel==='whatsapp'?'desk:'+job:job);
   if(channel==='whatsapp'){assert.equal(sent.recipient_bsuid,'MY.123');assert.equal(sent.expected_conversation_id,id);}
   else assert.equal(sent.revision,'rev');
 }
});
test('channel, race, policy, recipient and window failures send nothing',async()=>{
 for(const opt of [{blocked:true},{wrong:true},{expired:true},{stale:true},{changed:true}]){
   const f=fixture('whatsapp',opt);assert.equal((await f.run('approve')).ok,false);assert.equal(f.sent().length,0);
 }
 const f=fixture('shopee');
 for(const text of ['whatsapp kita','https://shop.decocake.my/','#ok',''])assert.equal((await f.run('edit',{text})).ok,false);
 assert.equal(f.sent().length,0);assert.equal((await f.run('edit',{text:'Nak size apa?'})).sent,true);
 assert.equal(f.sent()[0].text,'Nak size apa?');
});
test('lost response stays uncertain and cannot be resent',async()=>{
 const f=fixture('whatsapp',{timeout:true});
 assert.match((await f.run('approve')).error,/resit/);
 assert.equal(f.calls.at(-1).action,'settle');assert.equal(f.calls.at(-1).data.receipt,undefined);
 await f.run('approve');assert.equal(f.sent().length,1);
});
test('regenerate, teach, dismiss, pause and resume never send',async()=>{
 const f=fixture();
 for(const action of ['generate','dismiss','takeover','resume'])assert.equal((await f.run(action)).ok,true);
 assert.equal((await f.run('teach',{publish:true,text:'Saiz mana ya?'})).saved,2);
 assert.equal(f.sent().length,0);assert.equal(f.calls.some(x=>x.action==='reserve'),false);
});
test('known Shopee system notice and review response are separate from real questions',async()=>{
 const system={message_type:'system',source:'shopee_webhook'};
 assert.equal(notice('shopee',system),'SYSTEM_NOTICE');
 const text='Thank you for your shopping and comment. Feel free to visit our shop again.';
 assert.equal(notice('shopee',{...system,message_type:'text',text_content:text}),'SYSTEM_NOTICE');
 assert.equal(notice('shopee',{...system,message_type:'text',text_content:text+' how to buy?'}),'');
 assert.equal(notice('whatsapp',{message_type:'system',text_content:'Lulus design'}),'REVIEW_FLOW');
 for(const [message,expected] of [['Lulus design','skipped'],['Boleh ambil hari ni?','hold']]){
   let result;
   await work({id:job,lease:'qa',message_id:mid,channel:'whatsapp',conversation_id:id},{
     rpc:async(a,data)=>{if(a==='read')return {mode:'draft',conversation:{id,revision:'v',channel:'whatsapp',messages:[{id:mid,message_type:'text',text_content:message}]}};
      result=data.state||a;return {};},
     plan:async()=>({result:{action:'staff',reason:'Review design sedang dikendalikan oleh aliran review'}})
   });assert.equal(result,expected);
 }
});
