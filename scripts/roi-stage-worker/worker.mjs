// Pure, fail-closed matching for one ClickUp ORDER event. No external calls or mutations.
const ORDER = '18375902';
const STAGE = '01cec4ef-a30b-443d-a43a-9ab09835b78c';
const MENTION = 'ee4abff1-afd9-4657-b41e-ce9d51e9bca9';
const CHECK = 'cf6c7fe3-fc62-4b83-a33c-9bd0859e71aa';
const TAG = /(^|[^\p{L}\p{N}_#])#roi(?=$|[^\p{L}\p{N}_])/iu;
const SAFE_STATUS = /^[\p{L}\p{N} .()\/-]{1,80}$/u;
const CLOSED = /^(complete|closed|cancelled|canceled|cancel order|print alamat|edible image -printing)$/i;
const taskRE = /^[a-z0-9]{4,32}$/;
const eventRE = /^[A-Za-z0-9_-]{4,64}$/;
const commentRE = /^[0-9]{4,30}$/;
const actorRE = /^[1-9][0-9]{0,19}$/;
const MAX_CODEPOINTS = 1800;
function timestamp(value) { const n=Date.parse(value); return Number.isFinite(n) ? n : NaN; }
function body(str) { return typeof str==='string' ? str.replace(/\r\n/g,'\n').replace(/^[ \t\n\r]+|[ \t\n\r]+$/g,'') : ''; }
function canonicalNative(e) {
 return e?.event_type==='taskUpdated' && e.webhook_id==='native' &&
   typeof e.event_key==='string' && e.event_key.startsWith('native:') &&
   e.list_id===ORDER && taskRE.test(e.task_id??'');
}
function active(status) { return typeof status==='string' && status.trim().length>0 && !CLOSED.test(status.trim()); }
function latestStageSignal(c) {
 return canonicalNative(c) && c.changed_field==='custom_field' && c.custom_field_id===STAGE &&
   c.after_value===MENTION && typeof c.history_id==='string' && eventRE.test(c.history_id) &&
   c.before_value!==c.after_value && active(c.current_status);
}
// A validated job may be retried only when the preceding attempt did not write, or a canonical
// readback found its idempotency footer. No "latest comment wins" or caller/account special case.
export function pair({signal,stageEvents,commentEvents,now,activationTime,claimedCommentIds=[]}) {
 const t=timestamp(signal?.received_at), cutoff=timestamp(activationTime), n=timestamp(now);
 if(!latestStageSignal(signal) || ![t,cutoff,n].every(Number.isFinite) || t<cutoff || t>n || n-t>300000)
   return {kind:'hold',reason:'invalid_or_stale_stage'};
 if(!Array.isArray(stageEvents) || !Array.isArray(commentEvents)) return {kind:'hold',reason:'insufficient_evidence'};
 for(const x of stageEvents) {
   if(!canonicalNative(x) || x.task_id!==signal.task_id || x.changed_field!=='custom_field' || x.custom_field_id!==STAGE || x.history_id===signal.history_id) continue;
   const xt=timestamp(x.received_at);
   // Superseded transitions and equal-time ambiguous stage writes fail closed.
   if(!Number.isFinite(xt) || xt>=t) return {kind:'hold',reason:'superseded_stage'};
 }
 const used=new Set(claimedCommentIds.map(String));const eligible=new Map();
 for(const ev of commentEvents) {
   const u=timestamp(ev?.received_at);
   if(!canonicalNative(ev) || ev.task_id!==signal.task_id || ev.changed_field!=='comment' || !Number.isFinite(u) || u<cutoff || u<t-300000 || u>t+120000 || u>n) continue;
   const history=ev.raw_payload?.history_items;
   if(!Array.isArray(history)) continue;
   for(const h of history) {
     const c=h?.comment, id=c?.id, actor=h?.user?.id, b=body(c?.text_content);
     if(h?.field!=='comment'||h.before!=null||h.after!==id||c?.parent!==signal.task_id||
         typeof actor!=='string'||!actorRE.test(actor)||actor!==c?.user?.id||
         typeof id!=='string'||!commentRE.test(id)||!TAG.test(b)||Array.from(b).length>MAX_CODEPOINTS||
         /\[ROI-REQ:/i.test(b)||used.has(id))continue;
     const prior=eligible.get(id);
     if(prior && (prior.actor!==actor || prior.normalized!==b)) return {kind:'hold', reason:'conflicting_duplicate'};
     eligible.set(id,{taskId:signal.task_id,commentId:id,actor,normalized:b,historyId:signal.history_id});
   }
 }
 if(eligible.size!==1) return {kind:'hold',reason:eligible.size===0?'no_new_tagged_comment':'ambiguous_comments'};
 return {kind:'candidate',candidate:[...eligible.values()][0]};
}
export function validateCurrent({candidate,task,comment}) {
 if(!candidate || task?.id!==candidate.taskId || String(task?.list?.id)!==ORDER || !active(task?.status?.status))
   return {kind:'hold',reason:'wrong_or_finished_task'};
 const cf=task.custom_fields?.find(f=>f.id===STAGE&&f.type==='drop_down');
 const selected=cf?.type_config?.options?.find(o=>o.id===MENTION);
 if(!selected || (cf.value!==MENTION && (!Number.isInteger(Number(selected.orderindex)) || cf.value==null || String(cf.value)!==String(selected.orderindex))))
   return {kind:'hold',reason:'stage_not_mention'};
 const next=cf.type_config.options.find(o=>o.id===CHECK);
 if(!next || !comment || String(comment.id)!==candidate.commentId ||
      String(comment.user?.id)!==candidate.actor || body(comment.comment_text)!==candidate.normalized ||
      /\[ROI-REQ:/i.test(candidate.normalized))
   return {kind:'hold',reason:'canonical_comment_or_field_changed'};
 // Never give free-form comment text to a shell, API, model or external service.
 const remaining=body(candidate.normalized.replace(TAG,'$1')).replace(/^[\s:,.!–—-]+|[\s:,.!–—-]+$/g,'').replace(/\s+/g,' ').toLowerCase();
 const footer='\n\n[ROI-REQ:'+candidate.commentId+']';
 if(/^(test|ujian)$/.test(remaining))return {kind:'bounded',command:'test',reply:'Roi: ujian berjaya. Mention diterima.'+footer,nextStage:CHECK,notifyAll:false};
 if(/^(semak|check) (task|status)$/.test(remaining))
   // Use verified task status internally, not name, customer info, notes or attachments.
   return {kind:'bounded',command:'status',reply:'Roi: status task ini ialah '+(SAFE_STATUS.test(task.status.status.trim())?task.status.status.trim():'aktif')+'.'+footer,nextStage:CHECK,notifyAll:false};
 return {kind:'hold',reason:'manual_scope',reply:'Roi: arahan diterima. Belum dilaksanakan secara automatik.'+footer,notifyAll:false};
}
const SOP = [
 ['master','1PJ0Djqq95AIIIYLKjXOyVSLYCqtZP6aC7cMazMn84vg',['KB-GOV-001','KB-ROI-MENTION-001']],
 ['orders','1mHjOdneIpf70QJ5hCEcyXBYob-hDlJYpXdwfl5Y7vVo',['KB-CU-001']],
 ['systems','1YzRiPxidM6FHmIF2RayfGq5BUQV6djM831aLUS3xg9E',['KB-ROI-MENTION-001','KB-CU-001']],
];
function readSOPVersion(text) {
 const line=text.split('\n').slice(0,8).find(l=>/Rujukan rasmi operasi|iCetak Knowledge Base/.test(l));
 return line?.match(/\bv\d+\.\d+(?:\.\d+)?\b/)?.[0];
}
// Adapter contract is intentionally private. Incoming HTTP cannot inject a SOP receipt,
// event history, token, API host, commenter ID, action functions, or time methods.
export async function onMentionSignal({eventId, adapters:d}) {
 let audit;
 try {
   const versions=Object.fromEntries(await Promise.all(SOP.map(async ([key,id,rules])=>{
     const doc=await d.readPrivateDriveDoc(id);
     if(doc?.status!==200 || doc.id!==id || typeof doc.text!=='string' ||
         !rules.every(r=>doc.text.includes(r)))throw Error('private_sop_unavailable');
     const v=readSOPVersion(doc.text);
     if(!v)throw Error('private_sop_version_missing');
     return [key,v];
   })));
   audit={reviewedAt:d.now(),versions,rules:['KB-GOV-001','KB-ROI-MENTION-001','KB-CU-001']};
 } catch (_) {return {state:'blocked',reason:'private_sop_unavailable'};}
 const snapshot=await d.readVerifiedEventSnapshot(eventId);
 if(!snapshot||snapshot.signal?.id!==eventId)return {state:'held',reason:'event_missing'};
 const result=pair({...snapshot,now:d.now()});
 if(result.kind!=='candidate')return {state:'held',reason:result.reason};
 const c=result.candidate;
 const initial=await d.readCanonicalOrderTaskAndComment(c.taskId,c.commentId);
 const path=validateCurrent({candidate:c,...initial});
 if(!path.reply)return {state:'held',reason:path.reason};
 // Claim is atomic with unique task/comment and stage-event fences. It must reject other
 // comment/stage payloads and already completed or leased jobs, even on delivery replay.
 const claim=await d.claimExact({eventId,taskId:c.taskId,commentId:c.commentId,historyId:c.historyId,audit});
 if(!claim)return {state:'ignored',reason:'already_claimed'};
 const key=claim.idempotencyMarker; // stable unguessable marker, generated and retained server-side
 if(typeof key!=='string'||!/^[a-f0-9]{32,64}$/.test(key))return {state:'held',reason:'idempotency_not_available'};
 const reply=path.reply+'\n[ROI-RUN:'+key+']';
 try {
   const fresh=await d.readCanonicalOrderTaskAndComment(c.taskId,c.commentId);
   const recheck=validateCurrent({candidate:c,...fresh});
   if(recheck.reply!==path.reply || !(await d.isLatestStageRequestClaim(claim)))
     return await d.settle(claim,{state:'held',reason:'input_changed'});
   // Verification uses canonical ClickUp readback of this task and response comment
   // from the server writer; uncertain sends are held, never blindly retried.
   let written=await d.findVerifiedReply(claim,reply);
   if(!written) {
     const sent=await d.sendInternalTaskComment(claim,reply,{notifyAll:false});
     written=await d.readBackVerifiedReply(claim,sent?.commentId,reply);
   }
   if(!written)return await d.settle(claim,{state:'held',reason:'reply_not_verified'});
   if(path.kind!=='bounded')return await d.settle(claim,{state:'held',reason:'manual_scope',replyVerified:true});
   const postReply=await d.readCanonicalOrderTaskAndComment(c.taskId,c.commentId);
   if(validateCurrent({candidate:c,...postReply}).reply!==path.reply || !(await d.isLatestStageRequestClaim(claim)))
     return await d.settle(claim,{state:'held',reason:'stage_changed_after_reply',replyVerified:true});
   const marked=await d.markRoiCheckIfFresh(claim,path.nextStage);
   return await d.settle(claim,{state:marked?'complete':'held',reason:marked?'verified':'stage_not_verified',replyVerified:true});
 } catch (_) { return await d.settle(claim,{state:'held',reason:'result_uncertain'}); }
}
export { STAGE, MENTION, CHECK };
