import { installOpenAiTelemetry, openAiPauseResponse } from '../_shared/openai-telemetry.mjs';
installOpenAiTelemetry('qrpay-ai-order-bridge');
// @ts-nocheck
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const U=Deno.env.get('SUPABASE_URL')||'',K=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const db=createClient(U,K,{auth:{persistSession:false}});
const H={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'content-type,x-qrpay-ai-token','cache-control':'no-store'};
const out=(x:any,s=200)=>new Response(JSON.stringify(x),{status:s,headers:H});
const text=(v:any)=>v==null?'':String(v).trim();
const digits=(v:any)=>{let d=text(v).replace(/\D/g,'');if(!d)return'';if(d.startsWith('0'))d='6'+d;else if(d.startsWith('1'))d='60'+d;return /^601\d{8,9}$/.test(d)?d:''};
async function workerToken(){const q=await db.from('private_runtime_settings').select('setting_value').eq('setting_key','qrpay_ai_worker_token').maybeSingle();return text(q.data?.setting_value)}
async function auth(req:Request){const e=await workerToken();return!!e&&req.headers.get('x-qrpay-ai-token')===e}
async function waSetting(key:string){const q=await db.from('whatsapp_settings').select('secret_value,text_value,value').eq('key',key).maybeSingle();return text(q.data?.secret_value)||text(q.data?.text_value)||text(q.data?.value?.url)}
async function identity(conversationId:string){if(!conversationId)return{};const url=await waSetting('unified_inbox_24h_url');if(!url)return{};try{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({conversation_id:conversationId})}),j=await r.json().catch(()=>({}));if(!r.ok||j.ok===false)return{};return{phone:digits(j.phone)||null,bsuid:text(j.bsuid)||null,username:text(j.username)||null,customer_master_id:text(j.customer_master_id)||null,whatsapp_link:text(j.whatsapp_link)||null}}catch{return{}}}
function canon(raw:any){const p=structuredClone(raw||{});p.customer=p.customer||{};p.customer.phone=digits(p.customer.phone)||'';p.delivery=text(p.delivery||'unknown').toLowerCase();p.delivery_fee=Math.max(0,Number(p.delivery_fee||0));p.items=Array.isArray(p.items)?p.items.map((x:any,i:number)=>{let k=text(x?.k||x?.product_type||x?.title).toLowerCase();if(/acrylic|akrilik/.test(k))k='acrylic';else if(/edible/.test(k))k='edible';else if(/wafer/.test(k))k='wafer';else if(/burn/.test(k))k='burnaway';else if(/mirror/.test(k))k='mirror';else k='printed';const w=text(x?.wording||x?.custom_text);return{...x,k,product_type:k,title:text(x?.title)||({printed:'Cake Topper',edible:'Edible Image',acrylic:'Acrylic Cake Topper',wafer:'Wafer Paper',burnaway:'Burn Away Combo',mirror:'Mirror Gold Topper'} as any)[k],qty:Math.max(1,Number(x?.qty||1)),price:Math.max(0,Number(x?.price||0)),size:text(x?.size),style:text(x?.style),wording:w,custom_text:w,review:x?.review||'Need Review',review_required:true,customization:{...(x?.customization||{}),ai_pending_confirmation:true,set_hint:x?.customization?.set_hint||i+1}}}):[];return p}
async function notify(draftId:string,token:string){try{const r=await fetch(`${U}/functions/v1/admin-review-link-dispatch`,{method:'POST',headers:{'content-type':'application/json','x-admin-order-token':token},body:JSON.stringify({action:'send_draft_link',draft_id:draftId})}),j=await r.json().catch(()=>({}));return r.ok&&j.ok!==false?{sent:true,...(j.result||{})}:{sent:false,error:j.error||`HTTP ${r.status}`}}catch(e){return{sent:false,error:String(e)}}}
async function createGeneric(b:any,token:string){
  const p=canon(b.payload||{}),conversationId=text(b.conversation_id||p.conversation_id||p?.evidence?.conversation_id),resolved=await identity(conversationId);
  const id={...resolved,phone:resolved.phone||digits(b.phone)||null,bsuid:resolved.bsuid||text(b.bsuid||b.user_id||b.recipient_bsuid)||null,username:resolved.username||text(b.username)||null,customer_master_id:resolved.customer_master_id||text(b.customer_master_id)||null,scope:'waba:'+(await waSetting('waba_id')||'939302461880264')};
  if(!p.customer.phone)p.customer.phone=id.phone||'';
  if(!p.customer.name)p.customer.name=text(b.customer_name)||'WhatsApp Customer';
  if(id.bsuid){const synced=await db.rpc('icetak_ensure_whatsapp_customer_master',{p_bsuid:id.bsuid,p_username:id.username,p_phone:id.phone,p_display_name:p.customer.name,p_scope:id.scope});if(synced.error)throw synced.error;id.customer_master_id=synced.data?.customer_master_id||id.customer_master_id}
  p.whatsapp_identity=id;p.evidence={...(p.evidence||{}),conversation_id:conversationId,whatsapp_identity:id,provider_message_id:text(b.provider_message_id)||null,bridge_version:'unified-draft-bridge-v2-bsuid'};
  const q=await db.rpc('icetak_create_generic_order_draft',{p_source_type:text(b.source_type)||'chat_trigger',p_conversation_id:conversationId||null,p_customer_phone:p.customer.phone||null,p_customer_name:p.customer.name||null,p_payload:p,p_request_key:text(b.request_key)||null,p_cutoff_at:b.cutoff_at||new Date().toISOString(),p_trigger_message_id:b.trigger_message_id||null,p_payment_mode:text(b.payment_mode)||'prepaid',p_actor:text(b.actor)||'draft-trigger'});
  if(q.error)throw q.error;
  const draftId=q.data?.id||q.data?.draft_id;
  return{...q.data,customer_master_id:id.customer_master_id||null,bsuid:id.bsuid||null,username:id.username||null,notification:draftId?await notify(draftId,token):{sent:false,reason:'no_draft_id'}}
}
async function createQr(job:any,payload:any,token:string){const p=canon(payload),id=await identity(text(job.matched_conversation_id||p.conversation_id));if(!p.customer.phone)p.customer.phone=id.phone||digits(job.matched_phone)||'';p.whatsapp_identity=id;p.evidence={...(p.evidence||{}),whatsapp_identity:id,bridge_version:'qrpay-draft-bridge-v3-order-session'};const q=await db.rpc('icetak_create_or_update_qrpay_draft',{p_job_id:job.id,p_payload:p,p_internal_token:token});if(q.error)throw q.error;const draftId=q.data?.draft_id||q.data?.id;let sessionId=q.data?.order_session_id||null;if(draftId&&!sessionId){const draft=await db.from('qrpay_order_drafts').select('order_session_id').eq('id',draftId).maybeSingle();if(draft.error)throw draft.error;sessionId=draft.data?.order_session_id||null}return{...q.data,order_session_id:sessionId,notification:draftId?await notify(draftId,token):{sent:false,reason:'no_draft_id'}}}

async function reviewContext(transactionId:string){
 const [orders,drafts]=await Promise.all([db.rpc('finance_admin_qrpay_match_candidates',{p_transaction_id:transactionId}),db.rpc('finance_admin_qrpay_draft_candidates',{p_transaction_id:transactionId})]);
 if(orders.error)throw orders.error;if(drafts.error)throw drafts.error;
 return {admin_phone:digits(await waSetting('admin_order_notify_phone')),already_matched:orders.data?.already_matched===true,transaction:orders.data?.transaction,candidates:[...(orders.data?.candidates||[]),...(drafts.data?.candidates||[])]};
}
async function queueMatchReview(b:any){
 const q=await db.from('qrpay_ai_jobs').select('*').eq('id',b.job_id).single();if(q.error)throw q.error;
 const j=q.data,context=await reviewContext(j.transaction_id);
 if(context.already_matched||j.order_id)return {skipped:true,reason:'already_matched'};
 const candidates=Array.isArray(b.candidates)?b.candidates.slice(0,3):[];
 const phase=b.phase==='final'?'final':'initial',app=(await waSetting('customer_app_base_url')||'https://shop.decocake.my').replace(/\/$/,'');
 const lines=candidates.map((c:any,i:number)=>[
  `${i+1}. ${text(c.name)||'Customer'} · ${text(c.phone)||'phone belum dikenal pasti'}`,
  c.order_no?`Order/draft: ${text(c.order_no)} · Baki RM${Number(c.outstanding_before||0).toFixed(2)}`:'',
  `Sebab: ${(c.reasons||[]).map(text).join(', ')}`,
  c.message_at?`Mesej: ${new Intl.DateTimeFormat('ms-MY',{timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'}).format(new Date(c.message_at))} · ${text(c.message_text).slice(0,180)}`:'',
  c.phone?`Chat: https://wa.me/${digits(c.phone)}`:''
 ].filter(Boolean).join('\n')).join('\n\n');
 const msg=['🟡 QRPAY TANPA PADANAN — ADMIN SAHKAN',`Amaun: RM${Number(j.amount).toFixed(2)}`,`Transaksi: ${j.transaction_id}`,`Masa bayaran: ${new Intl.DateTimeFormat('ms-MY',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'}).format(new Date(j.payment_received_at))}`,context.transaction?.sender_name?`Pembayar: ${text(context.transaction.sender_name)}`:'',phase==='final'?'Semakan akhir: mesej sehingga 30 minit selepas bayaran.':'Semakan awal: mesej berhampiran bayaran.','',lines||'Tiada calon yang munasabah. Semak secara manual.','',`Semak dan sahkan padanan: ${app}/?admin=v2&view=qrpay-summary`,'Cadangan sahaja. Bayaran belum dipadankan.'].filter(Boolean).join('\n');
 const admin=await waSetting('admin_order_notify_phone');if(!digits(admin))throw Error('Admin notification phone belum ditetapkan');
 const key=`qrpay-unmatched-review:${j.transaction_id}:${phase}`;
 const insert=await db.from('notification_queue').upsert({event_type:'qrpay_unmatched_review',channel:'whatsapp',phone:digits(admin),payload:{mode:'auto',text:msg,phone:digits(admin),event_type:'qrpay_unmatched_review',transaction_id:j.transaction_id,candidates,requires_admin_confirmation:true},status:'pending',idempotency_key:key},{onConflict:'idempotency_key',ignoreDuplicates:true});if(insert.error)throw insert.error;
 return {queued:true,candidates,phase};
}

const allowed=new Set(['status','matched_conversation_id','matched_phone','matched_bsuid','matched_username','matched_customer_master_id','matched_customer_name','match_score','match_reason','extraction','evidence','locked_at','completed_at','updated_at','next_attempt_at','last_error']);
Deno.serve(async req=>{if(req.method==='OPTIONS')return new Response('ok',{headers:H});if(req.method!=='POST')return out({ok:false,error:'POST required'},405);if(!await auth(req))return out({ok:false,error:'Unauthorized'},401);const token=req.headers.get('x-qrpay-ai-token')||'',b=await req.json().catch(()=>({}));try{
 if(b.action==='review_context')return out({ok:true,...await reviewContext(text(b.transaction_id))});
 if(b.action==='queue_match_review')return out({ok:true,...await queueMatchReview(b)});
 if(b.action==='claim'){const q=await db.rpc('claim_qrpay_ai_jobs',{p_limit:Math.max(1,Math.min(10,Number(b.batch_size||3)))});if(q.error)throw q.error;return out({ok:true,jobs:q.data||[]})}
 if(b.action==='openai_access'){const q=await db.rpc('icetak_openai_access',{p_module_id:'inbox-order-draft-trigger'});if(q.error)throw q.error;return out({ok:true,access:q.data});}
 if(b.action==='openai_record'){const data={...b.data,module_id:'inbox-order-draft-trigger'};const q=await db.rpc('icetak_openai_record',{p_data:data});if(q.error)throw q.error;return out(q.data);}
 if(b.action==='draft_openai_extract'||b.action==='draft_openai_health'){
  const paused=await openAiPauseResponse('qrpay-ai-order-bridge',{status:503});if(paused)return paused;
  if(b.origin_module==='inbox-order-draft-trigger'){const q=await db.rpc('icetak_openai_access',{p_module_id:'inbox-order-draft-trigger'});if(q.error||q.data?.allowed!==true)return out({ok:false,reason:q.data?.reason||'OPENAI_CONTROL_UNAVAILABLE'},503);}
  const key=Deno.env.get('OPENAI_API_KEY')||'',model='gpt-6.1-terra',health=b.action==='draft_openai_health';
  if(!key)return out({ok:false,provider:'openai',model,reason:'missing_key'});
  const system=health?'Return JSON only.':text(b.system_prompt),user=health?'Return {"ok":true}':text(b.order_transcript);
  if(!system||!user||system.length>48000||user.length>120000)return out({ok:false,reason:'invalid_input'},400);
  try{
    const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},signal:AbortSignal.timeout(25000),body:JSON.stringify({model,reasoning_effort:health?'none':'low',store:false,response_format:{type:'json_object'},max_completion_tokens:health?128:6000,messages:[{role:'system',content:system},{role:'user',content:user}]})});
    if(!r.ok){const j=await r.json().catch(()=>({}));console.warn('draft_openai_bridge_failed',r.status,j?.error?.code||'api_error');return out({ok:false,provider:'openai',model,http_status:r.status,reason:j?.error?.code||'api_error'});}
    const j=await r.json();const result=JSON.parse(j?.choices?.[0]?.message?.content||'');
    if(!result||typeof result!=='object'||Array.isArray(result))return out({ok:false,provider:'openai',model,reason:'invalid_result'});
    return out({ok:true,provider:'openai',model,http_status:r.status,...(health?{reason:'connected'}:{extraction:result})});
  }catch(e){console.warn('draft_openai_bridge_exception',e instanceof Error?e.name:'error');return out({ok:false,provider:'openai',model,reason:'request_or_json_error'})}
 }
 if(b.action==='learning_context'){const q=await db.rpc('icetak_qrpay_active_learning_context');if(q.error)throw q.error;return out({ok:true,rules:q.data||[]})}
 if(b.action==='prior_product_context'){
  const conv=text(b.conversation_id),boundary=Date.parse(text(b.opened_at)),cutoff=Date.parse(text(b.cutoff_at));
  if(!/^[0-9a-f-]{36}$/i.test(conv)||!Number.isFinite(boundary)||!Number.isFinite(cutoff)||cutoff<boundary||cutoff-boundary>48*3600000)return out({ok:true,variant:null});
  const q=await db.from('qrpay_order_drafts').select('id,order_id,converted_at,confirmed_draft').eq('conversation_id',conv).eq('status','confirmed').not('order_id','is',null).lte('converted_at',text(b.opened_at)).gte('converted_at',new Date(cutoff-48*3600000).toISOString()).order('converted_at',{ascending:false}).limit(1).maybeSingle();
  if(q.error)throw q.error;const items=q.data?.confirmed_draft?.items;
  if(!Array.isArray(items)||items.length!==1)return out({ok:true,variant:null});
  const item=items[0],k=text(item.k||item.product_type),size=text(item.size),style=text(item.style);
  if(k!=='acrylic'||!/^A[567] (?:Mini|Standard|Large)$/.test(size)||!['Gold','Rose Gold','Silver','Black','Dark Blue','Bronze'].includes(style))return out({ok:true,variant:null});
  return out({ok:true,variant:{k,title:'Acrylic Cake Topper',size,style},previous_draft_id:q.data.id,previous_order_id:q.data.order_id});
 }
 if(b.action==='order_session_context'){const q=await db.rpc('icetak_order_session_context',{p_conversation_id:b.conversation_id||null,p_customer_phone:digits(b.phone)||null});if(q.error)throw q.error;return out({ok:true,...(q.data||{})})}
 if(b.action==='order_session_status_batch'){if(!Array.isArray(b.conversations)||b.conversations.length>1000)return out({ok:false,error:'A maximum of 1000 conversations is allowed'},400);const seen=new Set<string>(),conversations:any[]=[];for(const row of b.conversations){const id=text(row?.conversation_id).toLowerCase();if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)||seen.has(id))continue;seen.add(id);conversations.push({conversation_id:id,phone:digits(row?.phone)||null})}const q=await db.rpc('icetak_order_session_status_batch',{p_conversations:conversations});if(q.error)throw q.error;return out({ok:true,sessions:q.data||{}})}
 if(b.action==='update_job'){const patch:any={};for(const[k,v]of Object.entries(b.patch||{}))if(allowed.has(k))patch[k]=k==='extraction'?canon(v):v;if('matched_phone'in patch)patch.matched_phone=digits(patch.matched_phone)||null;patch.updated_at=new Date().toISOString();const q=await db.from('qrpay_ai_jobs').update(patch).eq('id',b.job_id).select('*').maybeSingle();if(q.error)throw q.error;return out({ok:true,job:q.data})}
 if(b.action==='create_draft'||b.action==='create_order'){const q=await db.from('qrpay_ai_jobs').select('*').eq('id',b.job_id).single();if(q.error)throw q.error;return out({ok:true,mode:'draft_only',legacy_action_redirected:b.action==='create_order',result:await createQr(q.data,b.payload,token)})}
 if(b.action==='create_generic_draft')return out({ok:true,mode:'draft_only',result:await createGeneric(b,token)});
 if(b.action==='create_pickup_order'){const p=canon(b.payload||{}),requestKey=text(b.request_key)||`pickup:${Date.now()}`,result=await createGeneric({...b,payload:p,source_type:'pickup_trigger',payment_mode:'cash_counter',request_key:requestKey,conversation_id:p.conversation_id||p?.evidence?.conversation_id,actor:'pickup-ai-trigger'},token);await db.from('pickup_ai_requests').upsert({request_key:requestKey,conversation_id:text(p.conversation_id)||null,phone:digits(p.customer?.phone)||null,status:'draft_created',request_payload:p,extraction:p,evidence:{...(p.evidence||{}),draft_id:result.id||result.draft_id||null},updated_at:new Date().toISOString()},{onConflict:'request_key'}).catch(()=>null);return out({ok:true,mode:'draft_only',legacy_action_redirected:true,result})}
 return out({ok:false,error:'Unsupported action'},400)
}catch(e){console.error('qrpay-ai-order-bridge',e);return out({ok:false,error:e instanceof Error?e.message:String(e)},500)}});
