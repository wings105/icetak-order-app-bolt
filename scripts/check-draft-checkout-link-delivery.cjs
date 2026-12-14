const assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
let handler,sends=0,approvals=0,sendCode=500,receipt=null;const ledger=new Map();
const token='qrd_'+'1'.repeat(32);
const draft={id:'fixture',source_type:'admin_manual',status:'pending_admin',customer_status:'not_sent',payment_mode:'prepaid',payment_status:'unpaid',payment_required:true,version:1,review_token:token,customer_review_token:'qrc_'+'1'.repeat(32),customer_phone:'601100000000',working_draft:{}};
globalThis.Deno={env:{get:()=>''},serve:h=>handler=h};globalThis.eligibleSmartDraft=()=>false;globalThis.prepaidReviewMessage=async()=> 'Synthetic checkout link';
globalThis.fetch=async(url,req)=>{assert.match(String(url),/\/messages\/send$/);sends++;return new Response(JSON.stringify(receipt||{}),{status:sendCode})};
globalThis.createClient=()=>({
 rpc:async(name,args)=>{if(name==='icetak_admin_approve_draft_for_customer'){approvals++;Object.assign(draft,{version:draft.version+1,status:'ready_customer',customer_status:'ready',admin_approved_at:new Date().toISOString(),working_draft:args.p_payload});return{data:structuredClone(draft)}}assert.equal(name,'icetak_record_generic_draft_learning');return{data:{}}},
 from:table=>{let key,changes,record,write=false;const chain={select:()=>chain,eq:(name,value)=>{key=value;return chain},update:p=>{changes=p;return chain},insert:r=>{record=r;write=true;return chain},maybeSingle:async()=>({data:table==='qrpay_order_drafts'?structuredClone(draft):table==='private_runtime_settings'?{setting_value:'true'}:table==='whatsapp_settings'?{text_value:key==='base_url'?'https://provider.test/bridge':key==='customer_app_base_url'?'https://shop.test':'fixture'}:ledger.get(key)||null}),single:async()=>{assert.equal(table,'whatsapp_outbox');assert.equal(write,true);if(ledger.has(record.idempotency_key))return{error:{code:'23505'}};record.id=record.idempotency_key;ledger.set(record.idempotency_key,record);return{data:{id:record.id}}},then:(resolve,reject)=>{if(changes)if(table==='whatsapp_outbox')Object.assign(ledger.get(key),changes);else if(table==='qrpay_order_drafts')Object.assign(draft,changes);return Promise.resolve({data:[]}).then(resolve,reject)}};return chain}
});
eval(stripTypeScriptTypes(require('node:fs').readFileSync('supabase/functions/qrpay-draft-review/index.ts','utf8').replace(/^import.*$/gm,'')));
async function post(action,other={}){const r=await handler(new Request('https://edge.test',{method:'POST',body:JSON.stringify({token,action,delivery_status_contract:'v1',...other})}));return [r.status,await r.json()]}
(async()=>{
 const p={delivery:'spx',items:[{k:'acrylic',size:'A6 Standard',style:'Gold',qty:1}]};
 const failed=await post('approve_customer',{payload:p});assert.equal(failed[0],200);assert.equal(failed[1].customer.state,'unknown');assert.equal(failed[1].customer.provider_status,'http_500');assert.match(failed[1].customer.link,/order-review\.html/);assert.equal(draft.customer_link_sent_at,undefined);
 const retry=await post('approve_customer',{payload:p});assert.equal(retry[1].already_approved,true);assert.equal(retry[1].customer.state,'unknown');
 assert.equal((await post('resend_customer'))[1].customer.state,'unknown');assert.equal((await post('resend_customer',{delivery_status_contract:undefined}))[0],409);assert.equal(sends,1);assert.equal(approvals,1);
 assert.equal((await post('customer_link_status'))[1].customer.state,'unknown');
 const fresh=()=>{delete draft.customer_link_sent_at;draft.status='pending_admin';draft.customer_status='not_sent';draft.admin_approved_at=null;}
 fresh();sendCode=200;receipt={success:true,message_id:'wamid.fixture'};const sent=await post('approve_customer',{payload:{...p,date_need:'2026-12-20'}});assert.equal(sent[1].customer.sent,true);assert.equal(sent[1].customer.message_id,'wamid.fixture');assert.ok(draft.customer_link_sent_at);assert.equal(sends,2);
 fresh();const opted=await post('approve_customer',{payload:p,whatsapp_opt_in:false});assert.equal(opted[1].customer.skipped,true);assert.match(opted[1].customer.link,/order-review\.html/);assert.equal(sends,2);assert.equal(approvals,3);
 console.log('Actual handler fixture: provider 500 preserves approval/writes unknown, repeat/resend suppressed, acknowledged receipt and opt-out verified.');
})().catch(e=>{console.error(e);process.exitCode=1});