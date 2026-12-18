// Engineering-only MCP transport. No operational tools, provider credentials or arbitrary SQL.
import {developerTools,enabled,runDeveloper} from './developer.ts';
import {SourceError} from './dev-providers.ts';
import {sha} from './protocol.ts';
type Obj=Record<string,any>;
const names=['context','start','claim','heartbeat','checkpoint','blocked','resume','finish','deploy_check','testing','ready_for_review','release_claim'] as const;
const uuid={type:'string',format:'uuid',maxLength:36}, version={type:'integer',minimum:0,maximum:Number.MAX_SAFE_INTEGER};
const obj={type:'object',additionalProperties:true}, ttl={type:'integer',minimum:30,maximum:900};
const descriptions:Record<string,string>={
 context:'Read assigned engineering tasks and checkpoints only. Read AGENTS.md and current private SOP before edits. Optional task_id gives exact history.',
 start:'Register task and declared exact resources. Supply task_id, session_id, request_id, version=0 and payload with actual SOP receipt, title, objective, module, branch, base_sha, resources and next_action. Agent identity comes from the credential.',
 claim:'Atomically claim declared resources; resources is a map of exact keys to null. Conflict means stop affected work.',
 heartbeat:'Update task heartbeat; optional tokens map renews held leases atomically. Use returned task version.',
 checkpoint:'Record summary, next action, evidence and changed files. Use fresh version and request ID.',
 blocked:'Record blocker, summary and next action; releases claims.',
 resume:'Resume assigned stopped task using a new session and fresh SOP/baseline receipt; owner must assign cross-agent handoff first.',
 finish:'Finish tested work with evidence_level=verified, evidence, summary and next_action. Cannot attest production or deploy.',
 deploy_check:'Read advisory release readiness and current lock validity. Never grants deploy authorization.',
 testing:'Transition to testing with summary and next_action.',
 ready_for_review:'Transition tested task to ready for review with summary and next_action.',
 release_claim:'Release specified claims using map of key to decimal-string fencing token.'
};
const payloadSchema={type:'object',additionalProperties:false,properties:Object.fromEntries(['title','objective','module','branch','base_sha','current_base_sha','sop_version','module_version','sop_checked_at','summary','next_action','blocker','pr_url','commit_sha','rollback','evidence_level','resources','files','evidence','rule_ids'].map(k=>[k,['resources','files','evidence','rule_ids'].includes(k)?{type:'array',maxItems:100,items:{type:'string',maxLength:1000}}:{type:'string',maxLength:2000}]))};
const base={task_id:uuid,session_id:uuid,request_id:uuid,version};
export const engineeringTools=names.map(n=>{
 const props:Obj=n==='context'?{task_id:uuid}:n==='deploy_check'?{task_id:uuid,session_id:uuid,tokens:obj}:n==='claim'||n==='release_claim'?{...base,resources:obj,ttl}:n==='heartbeat'?{...base,tokens:obj,ttl}:{...base,payload:payloadSchema};
 const required=n==='context'?[]:n==='deploy_check'?['task_id']:['task_id','session_id','request_id','version',...((n==='claim'||n==='release_claim')?['resources']:n==='heartbeat'?[]:['payload'])];
 return {name:'engineering_'+n,description:descriptions[n],inputSchema:{type:'object',additionalProperties:false,properties:props,required},annotations:{readOnlyHint:n==='context'||n==='deploy_check',destructiveHint:false,idempotentHint:true,openWorldHint:false}};
});
const response=(x:unknown,status=200)=>Response.json(x,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export function isEngineeringBearer(req:Request){return /^Bearer eng_/i.test(req.headers.get('authorization')||'');}
type DB=(path:string,body?:unknown)=>Promise<any>;
export async function handleEngineering(req:Request,db:DB,oauthHash?:string):Promise<Response>{
 const token=req.headers.get('authorization')?.match(/^Bearer (eng_[0-9a-f]{64})$/)?.[1];
 if(!token&&!oauthHash)return response({error:'unauthorized'},401);
 const origin=req.headers.get('origin');
 if(origin&&!(oauthHash&&origin==='https://claude.ai')&&!['https://icetak-mcp.msg-ebye.workers.dev','https://chatgpt.com','https://chat.openai.com'].includes(origin))return response({error:'invalid_origin'},403);
 const hash=oauthHash??await sha(token!);
 const call=(action:string,args:Obj)=>db('rpc/icetak_engineering_agent_call',{p_hash:hash,p_action:action,p_args:args});
 // Authenticate before returning discovery or handling any method. No raw token or hash in replies.
 let ctx:Obj;try{ctx=await call('context',{});}catch{return response({error:'engineering_unauthorized_or_unavailable'},401);}
 const developer=enabled(ctx);
 if(oauthHash&&!developer)return response({error:'forbidden'},403);
 const legacy=developer?engineeringTools.filter(t=>['engineering_context','engineering_deploy_check'].includes(t.name)):engineeringTools;
 if(req.method==='DELETE')return new Response(null,{status:204});
 if(req.method!=='POST')return response({error:'method_not_allowed'},405);
 const reader=req.body?.getReader();if(!reader)return response({error:'missing_body'},400);
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>65536){await reader.cancel();return response({error:'request_too_large'},413);}chunks.push(r.value);}}catch{return response({error:'invalid_body'},400);}
 const data=new Uint8Array(size);let i=0;for(const c of chunks){data.set(c,i);i+=c.length;}
 let rpc:Obj;try{rpc=JSON.parse(new TextDecoder().decode(data));}catch{return response({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}},400);}
 if(!rpc||rpc.jsonrpc!=='2.0'||typeof rpc.method!=='string')return response({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}},400);
 if(rpc.id===undefined&&rpc.method.startsWith('notifications/'))return new Response(null,{status:202});
 if(rpc.id===undefined)return response({jsonrpc:'2.0',id:null,error:{code:-32600,message:'ID required'}},400);
 const reply=(result:unknown)=>response({jsonrpc:'2.0',id:rpc.id,result});
 const err=(message:string)=>reply({isError:true,content:[{type:'text',text:message}]});
 if(rpc.method==='initialize')return reply({protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(rpc.params?.protocolVersion)?rpc.params.protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'icetak-engineering',version:developer?'0.2.0':'0.1.0'},instructions:developer?'Start with dev_bootstrap. Read current SOP before dev_checkin. Renew leases, checkpoint, verify, then dev_checkout. Owner must assign stopped tasks and authorize releases.':'Engineering-only credential. SOP FIRST; read AGENTS.md and private SOP, context, start, claim, checkpoint and finish. Deploy check is advisory. No order or deployment permissions.'});
 if(developer&&rpc.method==='server/discover')return reply({resultType:'complete',supportedVersions:['2026-07-28'],capabilities:{tools:{}},serverInfo:{name:'icetak-engineering',version:'0.2.0'}});
 if(rpc.method==='ping')return reply({});
 if(rpc.method==='tools/list')return reply({tools:developer?[...developerTools,...legacy]:legacy});
 if(rpc.method!=='tools/call')return response({jsonrpc:'2.0',id:rpc.id,error:{code:-32601,message:'Method not found'}});
 const p=rpc.params||{},def=legacy.find(t=>t.name===p.name),a=p.arguments??{};
 if(developer&&typeof p.name==='string'&&p.name.startsWith('dev_')){
   try{
    const result=await runDeveloper(p.name,a,ctx,(action,args,observed={})=>
     db('rpc/icetak_engineering_dev',{p_hash:hash,p_action:action,p_args:args,p_observed:observed}));
    return reply({...(result.ok===false?{isError:true}:{}),content:[{type:'text',text:JSON.stringify(result)}]});
   }catch(e){
    if(e instanceof SourceError)return err(e.message);
    const code=(e as {provider_code?:string})?.provider_code;
    return err(code==='42501'?'ENGINEERING_FORBIDDEN':code==='40001'?'STALE_VERSION_READ_CONTEXT':
      code==='55000'?'REVALIDATE_SOP_STATE_FENCES_OR_TESTS':code==='22023'?'INVALID_ARGUMENTS':'DEVELOPER_CALL_FAILED_READ_CONTEXT');
   }
 }
 if(!def||!a||typeof a!=='object'||Array.isArray(a))return err('UNKNOWN_TOOL_OR_INVALID_ARGUMENTS');
 const props=def.inputSchema.properties as Obj;
 if(Object.keys(a).some(k=>!Object.hasOwn(props,k))||def.inputSchema.required.some(k=>!Object.hasOwn(a,k)))return err('INVALID_ARGUMENTS');
 for(const [k,v] of Object.entries(a)){const s=props[k];if(s.type==='string'&&(typeof v!=='string'||!/^[-0-9a-f]{36}$/i.test(v)))return err('INVALID_UUID');if(s.type==='integer'&&(typeof v!=='number'||!Number.isSafeInteger(v)||Number(v)<s.minimum||Number(v)>s.maximum))return err('INVALID_INTEGER');if(s.type==='object'&&(!v||typeof v!=='object'||Array.isArray(v)))return err('INVALID_OBJECT');}
 try{return reply({content:[{type:'text',text:JSON.stringify(await call(def.name.slice(12),a))}]});}
 catch(e){const code=(e as any)?.provider_code;return err(code==='42501'?'ENGINEERING_FORBIDDEN':code==='40001'?'STALE_VERSION_READ_CONTEXT':code==='55000'?'INVALID_STATE_READ_CONTEXT':code==='22023'?'INVALID_ENGINEERING_ARGUMENTS':'ENGINEERING_CALL_FAILED_READ_CONTEXT');}
}
