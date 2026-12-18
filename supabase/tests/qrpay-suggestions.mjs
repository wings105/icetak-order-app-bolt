// Node 24. Execute the actual Edge handler with inert, in-memory providers.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../functions/finance-admin/index.ts', import.meta.url),'utf8')
  .replace(/^import "jsr:@supabase\/functions-js\/edge-runtime.d.ts";/, '');
const date = '2026-01-01';
const row = {provider:'bank-test',transaction_id:'synthetic',source:'unmatched',workflow_status:'missed',
  workflow_state:'active',amount:1,paid_at:'2026-01-01T01:00:00Z',identity_confirmed:false,phone:null};
const candidate = {phone:'60100000000',name:'Calon Ujian',message_at:row.paid_at,
  message_text:'private test message',conversation_id:'private-conversation',requires_admin_confirmation:true,
  reasons:['closest_message_2m','receipt_near_payment','unapproved_reason']};
const job = {provider:row.provider,transaction_id:row.transaction_id,status:'unmatched',mode:'live',
  match_reason:'awaiting_admin_confirmation',evidence:{requires_admin_confirmation:true,review_candidates:[candidate]}};
export const fixture = () => {
  const state = {role:'owner',manage:true,rows:[{...row}],jobs:structuredClone([job]),drafts:{},writes:[],calls:[]};
  let handler;
  async function fetch(url,init) {
    const path = new URL(url).pathname.split('/').pop();
    state.calls.push(path);
    switch (path) {
      case 'user': return Response.json({id:'fixture'});
      case 'admin_users': return Response.json([{username:'admin1',role:state.role}]);
      case 'admin_permissions': return Response.json([{permissions:state.manage?['view_finance','manage_finance']:['view_finance']}]);
      case 'finance_admin_qrpay_range_with_progress':
        return Response.json({rows:state.rows,totals:{total_count:1,total_amount:1},date,from_date:date,to_date:date,is_single_day:true,generated_at:row.paid_at});
      case 'finance_admin_qrpay_linked_drafts': return Response.json(state.drafts);
      case 'qrpay_ai_jobs': return state.offline?new Response('unavailable',{status:503}):Response.json(state.jobs);
      case 'finance_admin_qrpay_identity_update': {
        const args=JSON.parse(init.body);
        state.writes.push(args);
        state.rows[0]={...state.rows[0],identity_confirmed:true,sender_name:args.p_name,phone:args.p_phone};
        return Response.json({transaction_id:args.p_transaction_id,name:args.p_name,phone:args.p_phone});
      }
      default: throw Error('Unexpected operation '+path);
    }
  }
  runInNewContext(stripTypeScriptTypes(source),{
    Deno:{env:{get:key=>key==='SUPABASE_URL'?'https://test.invalid':'fixture'},serve:f=>{handler=f}},
    fetch,Response,URLSearchParams,
  });
  state.invoke = async (body={action:'qrpay_range',to:date},auth=true)=>{
    const res=await handler(new Request('https://test.invalid',{method:'POST',headers:auth?{authorization:'Bearer fixture'}:{},body:JSON.stringify(body)}));
    return {status:res.status,...await res.json()};
  };
  return state;
};
async function verify() {
  const s=fixture(), summary=await s.invoke();
  const first=summary.data.rows[0];
  assert.equal(first.phone,null);
  assert.equal(first.suggested_customers[0].rank,1);
  assert.deepEqual(first.suggested_customers[0].reasons,['closest_message_2m','receipt_near_payment']);
  assert.doesNotMatch(JSON.stringify(first),/private|unapproved|conversation_id|message_text/);
  assert.equal((await s.invoke(undefined,false)).status,403);
  s.role='staff';
  assert.equal((await s.invoke()).status,403);
  s.role='owner';
  for(const change of [{phone:'known'},{order_id:'linked'},{draft_id:'draft'},{bundle_checkout_id:'bundle'},
    {workflow_status:'ignored'},{workflow_state:'ignored'},{workflow_status:'matched_order'},{identity_confirmed:true},{source:'matched'}]) {
    const t=fixture(); Object.assign(t.rows[0],change);
    assert.equal((await t.invoke()).data.rows[0].suggested_customers,undefined);
    assert(!t.calls.includes('qrpay_ai_jobs'));
  }
  for(const change of [{mode:'dry_run'},{mode:null},{matched_phone:'known'},{order_id:'test'},{status:'completed'},
    {provider:'other'},{transaction_id:'other'},{match_reason:'other'},{evidence:{}},
    {evidence:{...job.evidence,excluded_conversation_ids:[candidate.conversation_id]}}]) {
    const t=fixture();Object.assign(t.jobs[0],change);
    assert.equal((await t.invoke()).data.rows[0].suggested_customers,undefined);
  }
  const t=fixture();
  t.jobs[0].evidence.review_candidates=[{...candidate,phone:'invalid'},candidate,{...candidate,requires_admin_confirmation:false},candidate];
  assert.deepEqual((await t.invoke()).data.rows[0].suggested_customers.map(c=>c.rank),[2]);
  t.jobs.push(job);
  assert.equal((await t.invoke()).data.rows[0].suggested_customers,undefined);
  t.offline=true;
  const fallback=await t.invoke();
  assert(fallback.data.suggestions_unavailable && fallback.data.rows.length===1);
  const body={action:'qrpay_identity_update',transaction_id:row.transaction_id,name:candidate.name,phone:candidate.phone,
    update_order:false,suggestion_rank:1,suggestion_date:date,identity_reviewed:true};
  s.manage=false;
  assert.equal((await s.invoke(body)).status,403);
  s.manage=true;
  for(const change of [{identity_reviewed:false},{update_order:true},{suggestion_rank:2},{phone:'60100000001'}]){
    assert((await s.invoke({...body,...change})).status>=400);
  }
  s.drafts.synthetic={draft_id:'fresh'};
  assert.equal((await s.invoke(body)).status,409);
  delete s.drafts.synthetic;
  assert.equal(s.writes.length,0);
  assert.equal((await s.invoke(body)).status,200);
  assert.equal((await s.invoke(body)).status,409);
  assert.equal(s.writes.length,1);
  assert.equal(s.writes[0].p_update_order,false);
  assert(!s.calls.some(p=>/match_order|bulk_match|payment_update|create_order|send/.test(p)));
  console.log('PASS finance authentication, projection, redaction, exclusions, ranking, fallback, approval and stale cases');
}
if(import.meta.main)await verify();
