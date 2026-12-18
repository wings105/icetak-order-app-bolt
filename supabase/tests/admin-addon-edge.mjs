import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const src=(await readFile(new URL('../functions/admin-draft-control/index.ts',import.meta.url),'utf8')).replace(/^import .*?;\n/,'');
const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.deepEqual(code.diagnostics,[]);
let serve;
globalThis.Deno={env:{get:()=> 'https://synthetic.invalid'},serve:fn=>{serve=fn}};
let perm=['create_order','verify_payments'];
const parent={id:'00000000-0000-4000-8000-000000000001',order_no:'IC260101-0001',delivery:'spx',can_combine:true,
 customer:{name:'Synthetic',phone:'60129999999',address_line1:'1 Jalan Ujian',postcode:'16000',city:'Test City',state:'Kelantan'}};
const draft={id:'00000000-0000-4000-8000-000000000002',review_token:'qrd_'+ 'a'.repeat(32),payment_mode:'prepaid',draft_total:20,working_draft:{}};
let calls=[];
globalThis.fetch=async(url,opts={})=>{
 const p=new URL(url).pathname.split('/').at(-1), b=opts.body?JSON.parse(opts.body):null;
 calls.push([p,b]);
 const answers={user:{id:'00000000-0000-4000-8000-000000000003'},admin_users:[{username:'synthetic',role:'owner'}],admin_permissions:[{permissions:perm}],
 icetak_admin_addon_parent:parent,icetak_admin_addon_bank:{transaction_id:'test-ref',amount:20},
 qrpay_order_drafts:[],icetak_create_generic_order_draft:draft,icetak_save_qrpay_order_draft:draft,
 "qrpay-draft-review":undefined};
 const data=p==='qrpay-draft-review'?{ok:true,customer:{sent:false,link:'https://synthetic.invalid/customer'}}
 : p==='icetak_admin_confirm_addon_payment'?{success:true,order_no:'IC260101-0002',order_db_id:'00000000-0000-4000-8000-000000000004'}
 : answers[p];
 if(data===undefined)throw Error('Unexpected request: '+p);
 return Response.json(data);
};
await import('data:text/javascript;base64,'+Buffer.from(code.outputText).toString('base64'));
const invoke=async(body,auth=true)=>await serve(new Request('https://synthetic.invalid/admin-draft-control',{method:'POST',headers:auth?{authorization:'Bearer fake','content-type':'application/json'}:{},body:JSON.stringify(body)}));
const base={action:'compose_order',request_id:'00000000-0000-4000-8000-000000000000',parent_order_no:'IC260101-0001',combine_shipment:true,
 payload:{customer:{name:'False',phone:'60128888888'},items:[{kind:'acrylic'}],delivery:'ninja',delivery_fee:99,date_need:'2026-12-24',payment_mode:'prepaid'}};
assert.equal((await invoke({action:'addon_context'},false)).status,401);
perm=['create_order'];assert.equal((await invoke({action:'addon_bank_lookup',transaction_id:'test-ref'})).status,403);
perm=['create_order','verify_payments'];
assert.equal((await invoke({...base,operation:'confirm_qrpay',transaction_id:'test-ref'})).status,400);
assert.equal(calls.find((x)=>x[0]==='icetak_create_generic_order_draft'),undefined);
let response=await invoke({...base,operation:'send_customer'});
assert.equal(response.status,200);assert.equal((await response.json()).customer_sent,false);
let data=calls.find(x=>x[0]==='icetak_create_generic_order_draft')[1].p_payload;
assert.equal(data.customer.phone,parent.customer.phone);assert.equal(data.delivery,'spx');assert.equal(data.delivery_fee,0);
assert.equal(data.combine_with_order_id,parent.id);
assert.equal(calls.find(x=>x[0]==='qrpay-draft-review')[1].whatsapp_opt_in,false);
calls=[];
response=await invoke({...base,operation:'confirm_qrpay',transaction_id:'test-ref',bank_evidence_confirmed:true});
assert.equal(response.status,200);assert.equal((await response.json()).order_no,'IC260101-0002');
assert(calls.some(x=>x[0]==='icetak_admin_confirm_addon_payment'));
assert(!calls.some(x=>x[0]==='qrpay-draft-review'));
console.log('PASS: unauthenticated requests, verify-payment roles, trusted recipient/fee, no notification, both Edge paths');
