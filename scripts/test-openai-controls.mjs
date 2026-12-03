import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {createObservedFetch,createAccessCheck} from '../supabase/functions/_shared/openai-telemetry.mjs';

test('OFF blocks provider traffic and creates no fabricated usage row; ON preserves request',async()=>{
 let enabled=true,provider=0,checks=0;const rows=[],pending=[];
 const fetchImpl=async(input,init)=>{provider++;assert.equal(init.body,'{"model":"m"}');return Response.json({model:'m',usage:{input_tokens:1,output_tokens:1}})};
 const observed=createObservedFetch({fetchImpl,moduleId:'test',record:async r=>rows.push(r),waitUntil:p=>pending.push(p),checkAccess:async()=>{checks++;return{allowed:enabled,reason:'OPENAI_MODULE_OFF'}}});
 const init={method:'POST',body:'{"model":"m"}'};
 assert.equal((await observed('https://api.openai.com/v1/responses',init)).status,200);enabled=false;
 const blocked=await observed('https://api.openai.com/v1/responses',init);assert.equal(blocked.status,503);assert.equal((await blocked.json()).error.code,'OPENAI_MODULE_OFF');await Promise.all(pending);
 assert.equal(provider,1);assert.equal(checks,2);assert.equal(rows.length,1);
});
test('Unavailable or malformed control responses fail closed without an OpenAI request',async()=>{
 for(const transport of [async()=>{throw Error('offline')},async()=>Response.json({unexpected:true}),async()=>Response.json({}, {status:503})]){
  let provider=0;const checkAccess=createAccessCheck({fetchImpl:transport,url:'https://fixture.test',service:'fixture',moduleId:'test'});
  const observed=createObservedFetch({fetchImpl:async()=>{provider++;throw Error('must not run')},moduleId:'test',record:async()=>{},checkAccess});
  const response=await observed('https://api.openai.com/v1/images/generations',{method:'POST',body:'{}'});assert.equal(response.status,503);assert.equal(provider,0);
 }
});
test('Cross-project bridge reader checks every attempt and does not retain an ON cache',async()=>{
 let allowed=true,reads=0;const check=createAccessCheck({moduleId:'inbox',access:async()=>{reads++;return{allowed,reason:'OPENAI_MASTER_OFF'}}});
 assert.equal((await check()).allowed,true);allowed=false;assert.deepEqual(await check(),{allowed:false,reason:'OPENAI_MASTER_OFF'});assert.equal(reads,2);
});
test('Control check does not touch unrelated endpoints or free model checks',async()=>{
 let checks=0,calls=0;const f=createObservedFetch({fetchImpl:async()=>{calls++;return Response.json({})},moduleId:'x',record:async()=>{},checkAccess:async()=>{checks++;return{allowed:false}}});
 await f('https://api.openai.com/v1/models/m');await f('https://other.test/v1/responses',{method:'POST'});assert.equal(checks,0);assert.equal(calls,2);
});

function actualHandler(path,kind){
 const source=readFileSync(path,'utf8');let code;
 if(kind==='brief')code=source.slice(source.indexOf('async function handleRequest('),source.lastIndexOf('\nDeno.serve'))+'\ncaptured=handleRequest;';
 else code=source.slice(source.lastIndexOf('Deno.serve'));
 let captured;const events=[];
 const context={Request,Response,JSON,Date,Error,AbortSignal,console,captured:null,Deno:{env:{get:()=>''},serve:fn=>{captured=fn}},
  setting:async()=> 'worker-fixture',equalToken:async(a,b)=>a===b,sha:async x=>x,
  auth:async r=>r.headers.get('x-order-brief-token')==='worker-fixture',
  openAiPauseResponse:async(_id,opt={})=>{events.push('pause');return Response.json({ok:(opt.status||200)<400,skipped:'OPENAI_MODULE_OFF'},{status:opt.status||200})},
  res:(data,status=200)=>Response.json(data,{status}),out:(data,status=200)=>Response.json(data,{status}),response:(data,status=200)=>Response.json(data,{status}),H:{},
  text:x=>String(x||''),
  db:kind==='bridge'?{rpc:async name=>{events.push(name);if(name==='icetak_qrpay_active_learning_context')return{data:[],error:null};throw Error('Unexpected mutation '+name)}}:async path=>{events.push(path);if(path.startsWith('clickup_order_brief_settings'))return[{enabled:true}];throw Error('Unexpected mutation '+path)},
  rpc:async name=>{events.push(name);if(name==='config')return{enabled:true,model:'image'};throw Error('Unexpected claim '+name)},
  rest:async()=>[{setting_value:'worker-fixture'}],
  cleanError:e=>String(e.message),fetch:async()=>{throw Error('Provider must never be called while OFF')},
 };
 const script=stripTypeScriptTypes(code,{mode:'strip'});vm.runInNewContext(script,context);return{handler:captured||context.captured,events};
}
for(const [name,path,kind,expected]of[
 ['AutoBrief','supabase/functions/clickup-order-brief/index.ts','brief',200],
 ['Acrylic','supabase/functions/acrylic-auto-image/worker.ts','acrylic',200],
 ['Render Template','supabase/functions/render-template-ai/index.ts','template',200],
 ['AI QC','supabase/functions/ai-qc/index.ts','qc',200],
 ['Order draft','supabase/functions/order-draft-trigger/index.ts','draft',503],
 ['Inbox draft','supabase/inbox-functions/order-draft-trigger/index.ts','draft',503],
 ['OpenAI bridge','supabase/functions/qrpay-ai-order-bridge/index.ts','bridge',503],
])test(`${name}: actual handler preserves authentication and pauses before claims or business writes`,async()=>{
 const {handler,events}=actualHandler(path,kind);
 const req=authorized=>new Request('https://fixture.test',{method:'POST',headers:{'content-type':'application/json',...(authorized?{'x-order-brief-token':'worker-fixture'}:{})},body:JSON.stringify({action:kind==='bridge'?'draft_openai_extract':'run'})});
 assert.equal((await handler(req(false))).status,401);assert.equal(events.includes('pause'),false);
 const response=await handler(req(true));assert.equal(response.status,expected);assert.equal((await response.json()).skipped,'OPENAI_MODULE_OFF');
 assert.ok(!events.some(x=>/claim|create|save|record|complete/.test(x)),events.join(','));
});
test('Bridge non-OpenAI reads stay available while usage is OFF',async()=>{
 const {handler,events}=actualHandler('supabase/functions/qrpay-ai-order-bridge/index.ts','bridge');
 const r=await handler(new Request('https://fixture.test',{method:'POST',headers:{'x-order-brief-token':'worker-fixture'},body:'{"action":"learning_context"}'}));assert.equal(r.status,200);assert.equal(events.includes('pause'),false);
});
