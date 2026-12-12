import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {reviewField,taskAttachments} from '../task-clickup/panel.ts';
import {acrylicReviewPreview,previewUploadedAt} from '../customer-design-review/decision.ts';

const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const service={apikey:key,authorization:'Bearer '+key,'content-type':'application/json'};
const headers={'access-control-allow-origin':'https://shop.decocake.my','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,x-client-info,content-type','cache-control':'no-store'};
const out=(data:unknown,status=200)=>Response.json(data,{status,headers});
const validStage=(task:any)=>['acrylic','artpaper','review'].includes(String(task.status?.status).toLowerCase());
async function db(path:string,body?:unknown,method=body===undefined?'GET':'POST'){
 const r=await fetch(url+'/rest/v1/'+path,{method,headers:{...service,prefer:'return=representation'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(16000)});
 if(!r.ok)throw Error('Rekod production tidak dapat disemak.');
 return r.json();
}
const rpc=(name:string,body:unknown)=>db('rpc/'+name,body);
async function reviewArtwork(taskId:string){
 const detail=await rpc('icetak_acrylic_design_review',{p_action:'detail',p_data:{task_id:taskId}});
 const action=detail.action;
 if(action?.operation==='manual'&&(['queued','running'].includes(action.state)||(action.state==='failed'&&action.release_started)))
  throw Error('Design manual belum disahkan. Tunggu preview terkini sebelum hantar.');
 return detail;
}
const setting=async(name:string)=>(await db('private_runtime_settings?setting_key=eq.'+name+'&select=setting_value&limit=1'))[0]?.setting_value;
async function actor(req:Request){
 const a=req.headers.get('authorization');if(!a)return '';
 const r=await fetch(url+'/auth/v1/user',{headers:{apikey:key,authorization:a},signal:AbortSignal.timeout(10000)});
 if(!r.ok)return '';
 const u=await r.json();if(!u.id)return '';
 const [admin]=await db('admin_users?auth_user_id=eq.'+encodeURIComponent(u.id)+'&is_active=eq.true&select=username,role&limit=1');
 if(admin?.role==='owner')return admin.username;
 if(!admin)return '';
 const [grant]=await db('admin_permissions?username=eq.'+encodeURIComponent(admin.username)+'&select=permissions&limit=1');
 return grant?.permissions?.includes('approve_production')?admin.username:'';
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 try{
  if(req.method==='GET')return out({ok:true,cards:await rpc('icetak_acrylic_review_cards',{})});
  if(req.method!=='POST')return out({ok:false},405);
  const staff=await actor(req);if(!staff)return out({ok:false,error:'Log masuk admin dengan kebenaran approve production.'},403);
  const b=await req.json(),id=String(b.task_id||'');
  const resend=b.action==='resend_review';
  if(b.action!=='move_to_review'&&!resend)return out({ok:false,error:'Muat semula paparan. Gunakan butang Masukkan ke Review.'},409);
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id))return out({ok:false},400);
  const [cards,snapshot]=await Promise.all([rpc('icetak_acrylic_review_cards',{}),rpc('icetak_acrylic_production_snapshot',{})]);
  const card=cards[id],row=snapshot.rows?.find((r:any)=>r.task_id===id);
  if(!card||!row||card.approved||!['acrylic','artpaper','review'].includes(card.stage))return out({ok:false,error:'Task tidak tersedia untuk hantar review sekarang.'},409);
  const clickToken=await setting('clickup_designer_api_token');if(!clickToken)throw Error('ClickUp belum disambungkan.');
  async function click(path:string,body?:unknown,method=body===undefined?'GET':'POST'){
   const r=await fetch('https://api.clickup.com/api/v2/'+path,{method,headers:{authorization:clickToken,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(16000)});
   if(!r.ok)throw Error('Kemas kini ClickUp belum disahkan.');
   return r.json();
  }
  const path='task/'+id;
  const current=await click(path);
  if(String(current.id)!==id||String(current.list?.id)!=='18375902'||current.archived||!validStage(current))
   throw Error('Task tidak tersedia untuk dipindahkan ke Review.');
  const field=reviewField(current);
  const stage=field.options.find((o:any)=>o.id===field.value)?.name.trim().toLowerCase();
  const currentStatus=String(current.status?.status).toLowerCase();
  if(stage==='approved')
   throw Error('Stage task sudah Approved.');
  if(currentStatus==='review'&&!resend)return out({ok:true,status:'review',already:true});
  let preview;
  if(!row.jobs?.some((name:string)=>String(name).trim().toLowerCase()==='artpaper')){
   const artwork=await reviewArtwork(id);
   if(artwork.selected)throw Error('Simpan versi AI terkini pada task melalui Manual edit sebelum masuk Review.');
   preview=acrylicReviewPreview(taskAttachments(current),artwork);
   if(!preview)
    throw Error('Lampiran JPG atau PNG terkini belum disahkan pada ClickUp.');
   if(b.source_attachment_id&&b.source_attachment_id!==artwork.original_attachment)
    throw Error('Versi design berubah. Refresh sebelum masuk Review.');
  }
  if(resend){
   if(stage!=='request editing'||!preview||!b.source_attachment_id)throw Error('Hantar semula tersedia selepas customer minta edit dan gambar baharu disimpan.');
   const [previous]=await db('customer_design_review_jobs?task_id=eq.'+id+'&sent_at=not.is.null&select=attachment_id,sent_at,state&order=sent_at.desc&limit=1');
   if(!previous||previous.state!=='revision'||preview.id===previous.attachment_id||!(previewUploadedAt(preview.at)>Date.parse(previous.sent_at)))
    throw Error('Simpan JPG atau PNG baharu selepas permintaan edit sebelum hantar semula.');
   if(currentStatus==='review'){
    const fresh=await click(path);
    if(fresh.date_updated!==current.date_updated||String(fresh.status?.status).toLowerCase()!=='review')throw Error('Task berubah. Muat semula sebelum hantar.');
    await click(path,{status:'acrylic'},'PUT');
    const reopened=await click(path);
    if(String(reopened.status?.status).toLowerCase()!=='acrylic'||!taskAttachments(reopened).some(a=>a.id===preview.id))
     throw Error('Design baharu belum disahkan. Muat semula sebelum masuk Review.');
   }
  }
  await click(path,{status:'review'},'PUT');
  const task=await click(path);
  if(String(task.status?.status).toLowerCase()!=='review')throw Error('Status Review belum disahkan.');
  await rpc('icetak_project_clickup_work',{p_task:task,p_observed_at:new Date().toISOString()});
  return out({ok:true,status:'review'});
 }catch(e){return out({ok:false,error:e instanceof Error?e.message:'Sambungan terganggu.'},409);}
});
