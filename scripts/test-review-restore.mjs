import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const src=stripTypeScriptTypes(fs.readFileSync('supabase/functions/customer-design-review/index.ts','utf8'))
const run=Function('db','norm','responseBatch','finishSuperseded','taskState','update','REVIEW_FIELD',src.slice(src.indexOf('async function noteOnce'),src.indexOf('async function revisionReferences'))+src.slice(src.indexOf('async function returnRevision'),src.indexOf('async function response('))+';return returnRevision')
for(const scenario of ['ok','missing','conflict','changed','retry','staff','new preview','different batch','wafer paper','acrylic','design editing -topper','invalid list','duplicate']){
const orig=['wafer paper','acrylic','design editing -topper'].includes(scenario)?scenario:'design edible image'
const job={id:'1',event_key:'k',task_id:'t',attachment_id:'img',sent_at:1,provider_ids:['m'],reply_id:'r',response_evidence:['r'],edit_flow:{summary:['edit'],pendingProof:{signature:'s',replyId:'r',preview:'img',event:'k',comment:'edit'}}}
let stage='review by customer',status=scenario==='changed'?'printing':'review',writes=0,notes=0
const history=[{id:'a',date:1,comment_text:'[iCetak review 1 delivery] Fail: preview'}]
if(scenario==='staff') history.unshift({id:'b',date:2,comment_text:'manual'})
if(scenario==='duplicate')history.unshift({id:'b',date:2,comment_text:'[iCetak review 1 revision] edit'})
const db={from(){return this},select(){return this},eq(){return this},gte(){return this},neq(){return this},limit(){return {data:scenario==='conflict'?[1]:[]}},maybeSingle(){return {data:scenario==='missing'?null:{before_value:{status:orig},after_value:{status:'review'}}}}}
let fail=scenario==='retry'
const conn={bridge:async()=>({ok:true}),click:async(p,b)=>{if(p.startsWith('list'))return {id:scenario==='invalid list'?0:18375902,statuses:[{status:orig}]};if(!b)return {comments:history};writes++;if(p.includes('field'))stage='request editing';else if(b.status)status=b.status;else {history.unshift({id:'c',date:3,comment_text:b.comment_text});notes++;if(fail){fail=false;throw Error('timeout')}return {id:3}}}}
const call=()=>run(db,x=>String(x).toLowerCase(),()=>({signature:scenario==='different batch'?'z':'s'}),async()=>false,async()=>({task:{status:{status}},stage,preview:{name:scenario==='new preview'?'new':'preview'},options:[{name:'request editing',id:2}]}),async(j,x)=>Object.assign(j,x),'field')(job,'task/t',conn,'s',{})
if(['missing','conflict','changed','staff','new preview','different batch','invalid list'].includes(scenario)){await assert.rejects(call);assert.equal(writes,0);continue}
if(fail) await assert.rejects(call,/timeout/)
await call();assert.equal(status,orig);assert.equal(stage,'request editing');assert.equal(notes,scenario==='duplicate'?0:1);assert.equal(job.state,'revision')
}
console.log('13 passed')