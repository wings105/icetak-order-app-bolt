import {handleEngineering,isEngineeringBearer,engineeringTools} from '../../supabase/functions/icetak-mcp/engineering.ts';
import {sha} from '../../supabase/functions/icetak-mcp/protocol.ts';
const token='eng_'+'a'.repeat(64);
const task='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const session='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const request='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
function assert(ok:unknown,message:string){if(!ok)throw Error(message);}
function req(method:string,params?:unknown,bearer=token,origin?:string){return new Request('https://icetak-mcp.msg-ebye.workers.dev/mcp',{method:'POST',headers:{authorization:'Bearer '+bearer,'content-type':'application/json',...(origin?{origin}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});}
Deno.test('engineering discovery, auth hash, exact route and no legacy tools',async()=>{
 const h=await sha(token);let calls=0;
 const db=async(path:string,body?:unknown)=>{const a=body as Record<string,unknown>;assert(path==='rpc/icetak_engineering_agent_call','unexpected endpoint');assert(a.p_hash===h,'bad auth hash');assert(!JSON.stringify(a).includes(token),'raw bearer forwarded');calls++;return {agent_id:'synthetic'};};
 assert(isEngineeringBearer(req('tools/list')),'routing prefix absent');assert(!isEngineeringBearer(req('tools/list',{},'ordinary-oauth-token')),'legacy bearer captured');
 const r=await handleEngineering(req('tools/list'),db),j=await r.json();
 assert(r.status===200&&j.result.tools.length===12&&j.result.tools.every((t:{name:string})=>t.name.startsWith('engineering_')),'tool list leaked');
 assert(engineeringTools.length===12&&calls===1,'unexpected discovery behavior');
 const legacy=await handleEngineering(req('tools/call',{name:'send_order_whatsapp_image',arguments:{}}),db);assert((await legacy.json()).result.isError,'operational action accepted');
 const event=await handleEngineering(req('events/subscribe',{}),db);assert((await event.json()).error.code===-32601,'events access allowed');
 console.log('PASS: isolated engineering MCP discovery and operational isolation');
});
Deno.test('unknown, malformed, revoked credentials and origin denied',async()=>{
 let calls=0;const denied=async()=>{calls++;throw Error('not authorized');};
 assert((await handleEngineering(req('tools/list',{},'eng_bad'),denied)).status===401&&calls===0,'malformed accepted');
 assert((await handleEngineering(req('tools/list'),denied)).status===401&&calls===1,'revoked accepted');
 assert((await handleEngineering(req('tools/list',{},token,'https://evil.invalid'),denied)).status===403&&calls===1,'origin accepted');
 console.log('PASS: invalid credential and origin rejected');
});
Deno.test('mutation uses exact action and idempotency fields; bad inputs rejected',async()=>{
 let operations:string[]=[];
 const db=async(_p:string,body?:unknown)=>{const a=body as Record<string,any>;operations.push(a.p_action);if(a.p_action==='checkpoint'){assert(a.p_args.request_id===request&&a.p_args.version===1,'request fields lost');return {ok:true,version:2};}return {agent_id:'synthetic'};};
 const args={task_id:task,session_id:session,request_id:request,version:1,payload:{summary:'synthetic',next_action:'test'}};
 const good=await handleEngineering(req('tools/call',{name:'engineering_checkpoint',arguments:args}),db);
 const j=await good.json();assert(JSON.parse(j.result.content[0].text).version===2&&operations.join(',')==='context,checkpoint','mutation routing failed');
 for(const wrong of [{...args,agent_id:task},{...args,version:'1'},{...args,task_id:'not-a-uuid'}]){
  const v=await handleEngineering(req('tools/call',{name:'engineering_checkpoint',arguments:wrong}),db);assert((await v.json()).result.isError,'invalid arguments accepted');
 }
 assert(operations.filter(x=>x==='checkpoint').length===1,'bad request reached mutation');
 console.log('PASS: validated mutation routing and request identity');
});
Deno.test('readiness is advisory, errors sanitized and request limit enforced',async()=>{
 const db=async(_p:string,b?:unknown)=>{const a=b as Record<string,unknown>;if(a.p_action==='deploy_check')return {authorized:false,advisory:true};if(a.p_action==='checkpoint')throw Object.assign(new Error('secret fixture'),{provider_code:'40001'});return {};};
 const d=await handleEngineering(req('tools/call',{name:'engineering_deploy_check',arguments:{task_id:task}}),db);
 assert(JSON.parse((await d.json()).result.content[0].text).authorized===false,'deploy authority');
 const e=await handleEngineering(req('tools/call',{name:'engineering_checkpoint',arguments:{task_id:task,session_id:session,request_id:request,version:1,payload:{}}}),db);
 const t=await e.text();assert(t.includes('STALE_VERSION_READ_CONTEXT')&&!t.includes('secret fixture'),'error leaked');
 const big=await handleEngineering(req('tools/list',{huge:'x'.repeat(66000)}),db);assert(big.status===413,'oversized accepted');
 console.log('PASS: advisory-only deploy check, sanitized failure and body bound');
});

Deno.test('live operational handler still routes health, auth and engineering isolation',async()=>{
 const {handle}=await import('../../supabase/functions/icetak-mcp/index.ts');
 const health=await handle(new Request('https://icetak-mcp.msg-ebye.workers.dev/health'));
 const v=await health.json();assert(health.status===200&&v.version==='1.2.4'&&v.event==='autobrief.confirmed','legacy health changed');
 const md=await handle(new Request('https://icetak-mcp.msg-ebye.workers.dev/.well-known/oauth-authorization-server'));
 const meta=await md.json();assert(meta.scopes_supported.includes('roi:subscribe')&&meta.scopes_supported.includes('whatsapp:image:send')&&!meta.scopes_supported.includes('engineering:manage'),'legacy scope boundary changed');
 const anon=await handle(new Request('https://icetak-mcp.msg-ebye.workers.dev/mcp',{method:'POST',body:'{}'}));assert(anon.status===401,'legacy anonymous accepted');
 const invalid=await handle(req('tools/list',{},'eng_bad'));assert(invalid.status===401,'malformed engineering bearer fell through');
 console.log('PASS: actual handler legacy discovery and anonymous/engineering rejection');
});
