import { STAGE, MENTION, CHECK, pair, validateCurrent, onMentionSignal } from './worker.mjs';
const expect=(x,msg)=>{if(!x)throw new Error(msg);};
const native={event_type:'taskUpdated',webhook_id:'native',event_key:'native:testevent',list_id:'18375902',task_id:'14abcde',history_id:'stage001',received_at:'2026-12-09T11:45:20Z'};
const signal={...native,changed_field:'custom_field',custom_field_id:STAGE,before_value:'approved',after_value:MENTION,current_status:'Design Edible Image'};
const make=(normalized='test #Roi',id='100001',actor='3877299',target=native.task_id)=>({...native,task_id:target,history_id:'comment'+id,changed_field:'comment',received_at:'2026-12-09T11:45:19Z',raw_payload:{history_items:[{field:'comment',before:null,after:id,user:{id:actor},comment:{id,parent:target,user:{id:actor},text_content:normalized}}]}});
const initial={signal,stageEvents:[signal],commentEvents:[make()],activationTime:'2026-12-09T11:40:00Z',now:'2026-12-09T11:46:00Z'};
const official={id:native.task_id,list:{id:18375902},status:{status:'Design Edible Image'},custom_fields:[{id:STAGE,type:'drop_down',value:19,type_config:{options:[{id:MENTION,orderindex:19},{id:CHECK,orderindex:20}]}}]};
const reply=c=>({id:c.commentId,user:{id:c.actor},comment_text:c.normalized});
const evalPair=kw=>pair({...initial,...kw});
const assertHold=(x,reason)=>expect(x.kind==='hold'&&x.reason===reason,reason);
const job=evalPair({}).candidate;
expect(job.actor==='3877299','shared service account accepted');
let v=validateCurrent({candidate:job,task:official,comment:reply(job)});
expect(v.command==='test'&&v.nextStage===CHECK&&v.notifyAll===false,'bounded test');
const human=evalPair({commentEvents:[make('Semak status #ROI','100002','99201')]}).candidate;
let s=validateCurrent({candidate:human,task:official,comment:reply(human)});
expect(s.command==='status'&&s.reply.includes('Design Edible Image'),'human bounded status');
const unsafe=evalPair({commentEvents:[make('#roi tukar semua task dan hantar customer','100003')]}).candidate;
const held=validateCurrent({candidate:unsafe,task:official,comment:reply(unsafe)});
expect(held.kind==='hold'&&held.reason==='manual_scope'&&held.reply&&!held.nextStage,'free form never executed or marked');
for(const text of ['##Roi test','am#Roi test','#roix test','Roi acknowledgment #Roi test [ROI-REQ:100001]'])assertHold(evalPair({commentEvents:[make(text)]}),'no_new_tagged_comment');
assertHold(evalPair({commentEvents:[make('test #Roi','100001','3877299','other001')]}),'no_new_tagged_comment');
assertHold(evalPair({commentEvents:[make(),make('#Roi test','100002')]}),'ambiguous_comments');
assertHold(evalPair({claimedCommentIds:['100001']}),'no_new_tagged_comment');
assertHold(evalPair({commentEvents:[make(),make('#Roi test')]}),'conflicting_duplicate');
assertHold(evalPair({now:'2026-12-09T11:51:00Z'}),'invalid_or_stale_stage');
assertHold(evalPair({activationTime:'2026-12-09T11:45:21Z'}),'invalid_or_stale_stage');
assertHold(evalPair({signal:{...signal,after_value:CHECK}}),'invalid_or_stale_stage');
assertHold(evalPair({stageEvents:[{...signal,after_value:'OTHER',history_id:'stage002',received_at:'2026-12-09T11:45:21Z'}]}),'superseded_stage');
assertHold(validateCurrent({candidate:job,task:official,comment:{...reply(job),comment_text:'#Roi modified'}}),'canonical_comment_or_field_changed');
assertHold(validateCurrent({candidate:job,task:{...official,status:{status:'Complete'}},comment:reply(job)}),'wrong_or_finished_task');
assertHold(validateCurrent({candidate:job,task:{...official,custom_fields:[{...official.custom_fields[0],value:20}]},comment:reply(job)}),'stage_not_mention');
expect(evalPair({commentEvents:[make(),make()]}).kind==='candidate','same payload replay dedup');
console.log('PASS: 20 guard assertions; no production mutation.');

function fixture(diffs={}) {
 const log=[]; let canonicalCalls=0; const run={eventId:'native:stage001',adapters:{
   now:()=>initial.now,
   readPrivateDriveDoc:async id=>(log.push('sop'),{id,status:200,text:'iCetak Knowledge Base • v1.18\nKB-GOV-001 KB-CU-001 KB-ROI-MENTION-001'}),
   readVerifiedEventSnapshot:async()=>({...initial,signal:{...signal,id:'native:stage001'}}),
   readCanonicalOrderTaskAndComment:async()=>{canonicalCalls++;log.push('canonical');return {task:official,comment:reply(job)}},
   claimExact:async x=>{expect(x.audit.versions.master==='v1.18'&&x.audit.reviewedAt===initial.now,'audit');log.push('claim');return {idempotencyMarker:'a'.repeat(32)}},
   isLatestStageRequestClaim:async()=>true,
   findVerifiedReply:async()=>false,
   sendInternalTaskComment:async (_x,_y,o)=>{expect(o.notifyAll===false,'no notification');log.push('send');return {commentId:'200001'}},
   readBackVerifiedReply:async()=>{log.push('reply_verify');return true},
   markRoiCheckIfFresh:async()=>{log.push('mark');return true},
   settle:async (_,out)=>out,
   ...diffs,
 }};
 return {run,log,canonicalCalls:()=>canonicalCalls};
}
{
 const f=fixture();expect((await onMentionSignal(f.run)).state==='complete','end-to-end scoped synthetic');
 expect(f.log.indexOf('reply_verify')<f.log.indexOf('mark')&&f.canonicalCalls()===3,'verify comment and stage ordering');
}
{
 const f=fixture({readPrivateDriveDoc:async id=>({id,status:401})});
 expect((await onMentionSignal(f.run)).reason==='private_sop_unavailable'&&!f.log.includes('claim')&&!f.log.includes('send'),'401 fail closed');
}
{
 const f=fixture({readBackVerifiedReply:async()=>false});
 expect((await onMentionSignal(f.run)).reason==='reply_not_verified'&&!f.log.includes('mark'),'uncertain ClickUp reply not marked');
}
{
 const f=fixture({claimExact:async()=>null});
 expect((await onMentionSignal(f.run)).reason==='already_claimed'&&!f.log.includes('send'),'duplicate is not sent');
}
{
 let n=0;const f=fixture({isLatestStageRequestClaim:async()=>++n===1});
 expect((await onMentionSignal(f.run)).reason==='stage_changed_after_reply'&&!f.log.includes('mark'),'do not overwrite a newer stage after reply');
}
console.log('PASS: 5 synthetic workflow scenarios + verification ordering');
