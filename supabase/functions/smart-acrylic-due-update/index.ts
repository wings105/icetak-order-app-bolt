import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.51.0';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const out=(x:unknown,status=200)=>Response.json(x,{status,headers:{'cache-control':'no-store'}});
async function setting(key:string){const {data,error}=await db.from('private_runtime_settings').select('setting_value').eq('setting_key',key).maybeSingle();if(error)throw error;return data?.setting_value||'';}
async function digest(s:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).join(',');}
async function rpc(name:string,args:Record<string,unknown>={}){const {data,error}=await db.rpc(name,args);if(error)throw error;return data;}
async function provider(token:string,path:string,method='GET',body?:unknown){const r=await fetch('https://api.clickup.com/api/v2/'+path,{method,headers:{authorization:token,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000),redirect:'error'});if(!r.ok)throw Error('CLICKUP_'+r.status);return r.json();}
async function run(j:any,token:string){
 const valid=()=>rpc('icetak_smart_due_update_valid',{p_id:j.id,p_lease:j.lease});
 const ack=(state:string,error?:string)=>rpc('icetak_smart_ack_due_update',{p_id:j.id,p_lease:j.lease,p_state:state,p_error:error||null});
 const path='task/'+encodeURIComponent(j.task_id);
 try{
  if(!await valid())return await ack('superseded','source_changed');
  const task=await provider(token,path);
  if(String(task.list?.id)!=='18375902'||/^(complete|completed|closed)$/i.test(task.status?.status||''))return await ack('conflict','task_not_active');
  const actual=Number(task.due_date);
  if(actual===Number(j.target_due_ms))return await ack('done');
  if(actual!==Number(j.expected_due_ms))return await ack('conflict','manual_or_provider_due_date_changed');
  if(!await valid())return await ack('superseded','source_changed');
  await provider(token,path,'PUT',{due_date:Number(j.target_due_ms),due_date_time:true});
  const proof=await provider(token,path);
  if(Number(proof.due_date)!==Number(j.target_due_ms))return await ack('retry','readback_pending');
  return await ack('done');
 }catch(e){return await ack('retry',String(e instanceof Error?e.message:'update_failed').replace(/[^A-Za-z0-9_ -]/g,'').slice(0,120))}
}
Deno.serve(async req=>{if(req.method==='GET')return out({service:'smart-acrylic-due-update'});if(req.method!=='POST')return out({error:'METHOD_NOT_ALLOWED'},405);try{const secret=await setting('order_brief_worker_token');if(!secret||await digest(secret)!==await digest(req.headers.get('x-order-brief-token')||''))return out({error:'UNAUTHORIZED'},401);const b=await req.json();if(b.action!=='run')return out({error:'INVALID_ACTION'},400);const token=await setting('clickup_designer_api_token');if(!token)return out({error:'CLICKUP_NOT_CONFIGURED'},503);const j=await rpc('icetak_smart_claim_due_update');return out({ok:true,processed:j?Boolean(await run(j,token)):false});}catch{return out({error:'DUE_UPDATE_FAILED'},503);}});
