import {clickUpAssetUrl,originalAttachment} from '../task-clickup/panel.ts';

type Data = Record<string, any>;
const MODULE = 'acrylic-design-review';
const OUTPUT = 'acrylic-ai-output';
const REFERENCES = 'acrylic-review-references';
const PRINTING = 'cake topper - printing';
const REVIEW_STAGES = ['acrylic', 'review'];
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TASK = /^[a-zA-Z0-9_-]{1,80}$/;
const MAX_REFERENCE = 8 * 1024 * 1024;
const ORIGIN = 'https://shop.decocake.my';
const headers = {
 'access-control-allow-origin': ORIGIN,
 'access-control-allow-methods': 'POST,OPTIONS',
 'access-control-allow-headers': 'content-type,authorization,apikey,x-client-info',
 'cache-control': 'no-store',
 'x-content-type-options': 'nosniff',
};
const reply = (data: unknown, status = 200) => Response.json(data, {status, headers});
const statusOf = (task: Data) => String(task.status?.status ?? '').trim().toLowerCase();
const revisionPath = (task: string, version: string) => 'review/' + task + '/' + version + '.png';
const sha = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
function sameDigest(a: Uint8Array, b: Uint8Array) {
 return a.reduce((diff, byte, index) => diff | (byte ^ b[index]), 0) === 0;
}
function mimeOf(bytes: Uint8Array) {
 if (bytes.length < 32) return null;
 if ('137,80,78,71,13,10,26,10' === bytes.slice(0,8).join(',')) return 'image/png';
 if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
 if (String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP') return 'image/webp';
 return null;
}
function validatePng(bytes: Uint8Array) {
 if (mimeOf(bytes)!=='image/png' || bytes.byteLength > 20*1024*1024) throw Error('INVALID_GENERATED_IMAGE');
 const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if (view.getUint32(16)!==1760 || view.getUint32(20)!==1280) throw Error('INVALID_GENERATED_SIZE');
}
const MESSAGE: Record<string,string> = {
 TASK_NOT_REVIEWABLE:'Task ini sudah keluar daripada senarai semakan AI.',
 TASK_CHANGED:'Task berubah di ClickUp. Semak semula versi dan muat semula.',
 VERSION_CHANGED:'Ada versi baharu. Semak versi terkini sebelum teruskan.',
 TASK_BUSY:'Permintaan untuk task ini sedang diproses.',
 OPENAI_PAUSED:'Edit AI dijeda dalam OpenAI Control.',
 DAILY_LIMIT:'Had penjanaan Acrylic hari ini telah dicapai.',
 GENERATION_UNKNOWN:'OpenAI belum mengesahkan hasil. Semak status dahulu sebelum hantar permintaan baharu.',
 OPENAI_IMAGE_FAILED:'OpenAI gagal menghasilkan versi baharu. Cuba semula.',
 INVALID_GENERATED_IMAGE:'Hasil AI gagal pengesahan PNG.',
 INVALID_GENERATED_SIZE:'Saiz hasil AI tidak sepadan dengan 1760 × 1280.',
 REQUEST_CONFLICT:'Permintaan ini sudah digunakan untuk arahan lain.',
 CLICKUP_UNAVAILABLE:'Sambungan ClickUp terganggu. Cuba semula.',
 DESIGN_FILE_UNAVAILABLE:'Fail design tidak dapat dibuka.',
 ATTACHMENT_MISSING:'Attachment versi asal tiada pada task ClickUp.',
 UPLOAD_UNCONFIRMED:'ClickUp belum mengesahkan attachment. Semak dan sambung kelulusan asal.',
 COMMENT_UNCONFIRMED:'ClickUp belum mengesahkan komen. Semak dan sambung kelulusan asal.',
 APPROVAL_RETRY_REQUIRED:'Sambung tindakan terdahulu sebelum tindakan baharu.',
 MANUAL_PREVIEW_UNCONFIRMED:'Lampiran disimpan. Sambung semakan untuk pastikan preview terkini.',
 INVALID_REFERENCE:'Pilih gambar PNG, JPG atau WebP sehingga 8 MB.',
};

export function createAcrylicDesignReview({url,key,aiKey,fetcher=fetch,schedule}:{url:string;key:string;aiKey:string;fetcher?:typeof fetch;schedule?:(work:Promise<unknown>)=>void}) {
 const service = {apikey:key,authorization:'Bearer '+key};
 async function request(endpoint:string,init:RequestInit={},timeout=20000) {
  return fetcher(endpoint,{...init,redirect:'error',signal:AbortSignal.timeout(timeout)});
 }
 async function db(path:string, body?:unknown) {
  const r = await request(url+'/rest/v1/'+path,{method:body===undefined?'GET':'POST',headers:{...service,'content-type':'application/json'},
   ...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data = await r.json().catch(()=>null);
  if (!r.ok) throw Error(Object.keys(MESSAGE).includes(data?.message)?data.message:'DATABASE_UNAVAILABLE');
  return data;
 }
 const rpc = (p_action:string,p_data:Data={}) => db('rpc/icetak_acrylic_design_review',{p_action,p_data});
 const setting = async (name:string) => (await db('private_runtime_settings?setting_key=eq.'+name+'&select=setting_value&limit=1'))[0]?.setting_value || '';
 async function clickup(token:string,path:string,body?:unknown,method=body===undefined?'GET':'POST') {
  const form = body instanceof FormData;
  const r = await request('https://api.clickup.com/api/v2/'+path,{method,headers:{authorization:token,...(!form?{'content-type':'application/json'}:{})},
   ...(body===undefined?{}:{body:form?body:JSON.stringify(body)})});
  const result = await r.json().catch(()=>null);
  if (!r.ok || !result || result.err) throw Error('CLICKUP_UNAVAILABLE');
  return result;
 }
 async function liveTask(token:string,taskId:string) {
  const task = await clickup(token,'task/'+taskId);
  if (task.id!==taskId || String(task.list?.id)!=='18375902' || task.archived) throw Error('TASK_NOT_REVIEWABLE');
  return task;
 }
 async function readFile(bucket:string,path:string,optional=false) {
  const r=await request(url+'/storage/v1/object/'+bucket+'/'+path,{headers:service});
  if (optional && [400,404].includes(r.status)) return null;
  if (!r.ok) throw Error('DESIGN_FILE_UNAVAILABLE');
  return new Uint8Array(await r.arrayBuffer());
 }
 async function putFile(bucket:string,path:string,bytes:Uint8Array,mime:string) {
  const r=await request(url+'/storage/v1/object/'+bucket+'/'+path,{method:'POST',headers:{...service,'content-type':mime,'x-upsert':'false'},body:new Blob([new Uint8Array(bytes)])});
  if (!r.ok && ![400,409].includes(r.status)) throw Error('DESIGN_FILE_UNAVAILABLE');
  const stored=await readFile(bucket,path);
  if (!stored || stored.length!==bytes.length || stored.some((byte,index)=>byte!==bytes[index])) throw Error('REQUEST_CONFLICT');
 }
 async function sign(path:string) {
  const r=await request(url+'/storage/v1/object/sign/'+OUTPUT+'/'+path,{method:'POST',headers:{...service,'content-type':'application/json'},body:'{"expiresIn":900}'});
  const data=await r.json().catch(()=>null);
  if (!r.ok || !String(data?.signedURL||'').startsWith('/object/sign/'+OUTPUT+'/')) throw Error('DESIGN_FILE_UNAVAILABLE');
  return url+'/storage/v1'+data.signedURL;
 }
 async function requireAdmin(req:Request) {
  const authorization=req.headers.get('authorization');
  if (!authorization) return null;
  const r=await request(url+'/auth/v1/user',{headers:{apikey:key,authorization}},10000);
  const user=await r.json().catch(()=>null);
  if (!r.ok || !user?.id) return null;
  const [admin]=await db('admin_users?auth_user_id=eq.'+encodeURIComponent(user.id)+'&is_active=eq.true&select=username,role&limit=1');
  if (!admin) return null;
  if (admin.role==='owner') return admin.username as string;
  const [grant]=await db('admin_permissions?username=eq.'+encodeURIComponent(admin.username)+'&select=permissions&limit=1');
  return grant?.permissions?.includes('approve_production') ? admin.username as string : null;
 }
 async function edit(job:Data, record:(receipt?:Data,state?:string,error?:string)=>Promise<void>) {
  const path=revisionPath(job.task_id,job.id);
  const token=await setting('clickup_designer_api_token');
  const task=await liveTask(token,job.task_id);
  if (!REVIEW_STAGES.includes(statusOf(task)) || String(task.date_updated)!==job.expected_task_updated) throw Error('TASK_CHANGED');
  if (job.receipt.generation_started) {
   const previous=await readFile(OUTPUT,path,true);
   if (!previous) throw Error('GENERATION_UNKNOWN');
   validatePng(previous);
   await record({},'succeeded');
   return;
  }
  const original=task.attachments?.find((asset:Data)=>!asset.deleted&&!asset.is_deleted&&String(asset.id)===job.original_attachment);
  if (!original) throw Error('ATTACHMENT_MISSING');
  const base=job.base_path
   ? await readFile(OUTPUT,job.base_path)
   : (await originalAttachment({
    url:clickUpAssetUrl(original.url||original.download_url),is_image:true,
   },fetcher)).bytes;
  const baseMime=base && mimeOf(base);
  const reference=job.reference_mime?await readFile(REFERENCES,job.task_id+'/'+job.id):null;
  if (!base || !baseMime || base.length>20*1024*1024 || (job.reference_mime && (!reference || mimeOf(reference)!==job.reference_mime))) throw Error('DESIGN_FILE_UNAVAILABLE');
  if (!aiKey) throw Error('OPENAI_PAUSED');
  const reserved=await rpc('reserve',{id:job.id,lease:job.lease});
  if (!reserved.ok) throw Error(reserved.error);
  const form=new FormData();
  const args={model:reserved.model,size:'1760x1280',quality:'high',n:'1',background:'opaque',output_format:'png',
   prompt:['Edit the first input, the exact current acrylic cake topper design. Apply only the requested artwork changes.',
    'Keep text, unit count, layout, proportions and other design details unless the requested changes explicitly replace them. If a second input is supplied, it is a visual reference, not the design to edit.',
    'One flat 55:40 artwork sheet, black solid silhouette on pure white. Keep the topper connected for tracing and no stick unless requested. No shadows or mockups.',
    'Admin edit instruction:',job.note].join('\n')};
  for (const [name,value] of Object.entries(args)) form.set(name,value);
  form.append('image[]',new Blob([base],{type:baseMime}),'current.'+baseMime.split('/')[1]);
  if (reference) form.append('image[]',new Blob([reference],{type:job.reference_mime}),'reference.'+job.reference_mime.split('/')[1]);
  let result:Response;
  try {
   result=await request('https://api.openai.com/v1/images/edits',{method:'POST',headers:{authorization:'Bearer '+aiKey},body:form},180000);
  } catch { throw Error('GENERATION_UNKNOWN'); }
  if (!result.ok) throw Error(result.headers.get('x-icetak-openai-control')?'OPENAI_PAUSED':'OPENAI_IMAGE_FAILED');
  const data=await result.json().catch(()=>null);
  const encoded=data?.data?.[0]?.b64_json;
  if (typeof encoded!=='string' || encoded.length>28*1024*1024) throw Error('INVALID_GENERATED_IMAGE');
  const bytes=Uint8Array.from(atob(encoded),letter=>letter.charCodeAt(0));
  validatePng(bytes);
  await putFile(OUTPUT,path,bytes,'image/png');
  await record({},'succeeded');
 }
 async function findComment(token:string,taskId:string,marker:string) {
  let query='';
  for (let i=0;i<8;i++) {
   const {comments=[]}=await clickup(token,'task/'+taskId+'/comment'+query);
   const match=comments.find((c:Data)=>String(c.comment_text??'').split(/\r?\n/).includes(marker));
   if (match) return match;
   if (comments.length<25) break;
   const last=comments.at(-1);
   const next='?'+new URLSearchParams({start:String(last.date),start_id:String(last.id)});
   if (query===next) throw Error('COMMENT_UNCONFIRMED');
   query=next;
  }
  return null;
 }
 async function approve(job:Data,record:(receipt?:Data,state?:string,error?:string)=>Promise<void>) {
  const token=await setting('clickup_designer_api_token');
  if (!token) throw Error('CLICKUP_UNAVAILABLE');
  const path='task/'+job.task_id, stamp='[iCetak:'+job.id+']';
  let task=await liveTask(token,job.task_id);
  const status=statusOf(task);
  if (!REVIEW_STAGES.includes(status) && !(status===PRINTING && job.receipt.status_started)) throw Error('TASK_CHANGED');
  if (!job.receipt.validated) {
   if (String(task.date_updated)!==job.expected_task_updated) throw Error('TASK_CHANGED');
   await record({validated:true});
  }
  const list=await clickup(token,'list/18375902');
  const target=list.statuses?.find((row:Data)=>String(row.status).trim().toLowerCase()===PRINTING)?.status;
  if (!target) throw Error('CLICKUP_UNAVAILABLE');
  const filename='Acrylic_AI_'+job.task_id+'_approved_'+(job.base_id||'v1')+'.png';
  const attachmentFor=(current:Data)=>current.attachments?.find((a:Data)=>!a.deleted&&!a.is_deleted&&(job.base_id?
   (a.title||a.name)===filename:String(a.id)===job.original_attachment));
  let attachment=attachmentFor(task);
  if (!attachment && job.base_id) {
   if (job.receipt.upload_started) throw Error('UPLOAD_UNCONFIRMED');
   const bytes=await readFile(OUTPUT,job.base_path);
   if (!bytes) throw Error('DESIGN_FILE_UNAVAILABLE');
   validatePng(bytes);
   const form=new FormData();
   form.append('attachment',new Blob([bytes],{type:'image/png'}),filename);
   await record({upload_started:true});
   await clickup(token,path+'/attachment',form);
   task=await liveTask(token,job.task_id);
   attachment=attachmentFor(task);
  }
  const imageUrl=clickUpAssetUrl(attachment?.url || attachment?.download_url);
  if (!attachment?.id || !imageUrl) throw Error('ATTACHMENT_MISSING');
  let comment=await findComment(token,job.task_id,stamp);
  if (!comment) {
   if (job.receipt.comment_started) throw Error('COMMENT_UNCONFIRMED');
   const note=job.note.replace(/(^|\s)#nota(?=\s|$)/giu,'$1').trim();
   const text=[note?'#NOTA\n'+note:'Design Acrylic diluluskan.',stamp].join('\n\n');
   await record({comment_started:true});
   await clickup(token,path+'/comment',{comment_text:text,notify_all:false});
   comment=await findComment(token,job.task_id,stamp);
   if (!comment?.id) throw Error('COMMENT_UNCONFIRMED');
  }
  task=await liveTask(token,job.task_id);
  if (statusOf(task)!==PRINTING) {
   if (!REVIEW_STAGES.includes(statusOf(task)) || !attachmentFor(task)) throw Error('TASK_CHANGED');
   await record({status_started:true});
   await clickup(token,path,{status:target},'PUT');
   task=await liveTask(token,job.task_id);
  }
  if (statusOf(task)!==PRINTING || !attachmentFor(task)) throw Error('TASK_CHANGED');
  const image={id:String(attachment.id),url:imageUrl,title:attachment.title||attachment.name||filename,type:attachment.mimetype||attachment.mime_type||'image/png',thumbnail_large:clickUpAssetUrl(attachment.thumbnail_large)};
  await db('rpc/icetak_project_clickup_work',{p_task:task,p_observed_at:new Date().toISOString()});
  await db('rpc/ingest_clickup_event',{p_event:{
    event_key:'icetak-acrylic-approval:'+job.id,task_id:job.task_id,task_name:task.name,list_id:'18375902',
    current_status:task.status.status,task_updated_at:String(task.date_updated),event_type:'taskUpdated',
    raw_payload:{task,source:'icetak_acrylic_design_review',history_items:[{comment:{id:comment.id,date:String(comment.date),comment:[{type:'image',image}]}}]},
  }});
  await record({attachment_id:String(attachment.id),comment_id:String(comment.id),status:task.status.status},'succeeded');
 }
 async function manual(job:Data,record:(receipt?:Data,state?:string,error?:string)=>Promise<void>) {
  const token=await setting('clickup_designer_api_token');
  if (!token) throw Error('CLICKUP_UNAVAILABLE');
  const path='task/'+job.task_id, stamp='[iCetak:'+job.id+']';
  const ext=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'} as Record<string,string>)[job.reference_mime];
  if (!ext) throw Error('INVALID_REFERENCE');
  const filename='Acrylic_Manual_'+job.id+'.'+ext;
  const activeAttachment=(task:Data)=>task.attachments?.find((a:Data)=>!a.deleted&&!a.is_deleted&&(a.title||a.name)===filename);
  let task=await liveTask(token,job.task_id);
  if (!REVIEW_STAGES.includes(statusOf(task))) throw Error('TASK_CHANGED');
  if (!job.receipt.validated) {
   if (String(task.date_updated)!==job.expected_task_updated ||
       (job.original_attachment && !task.attachments?.some((a:Data)=>String(a.id)===job.original_attachment&&!a.deleted&&!a.is_deleted))) throw Error('TASK_CHANGED');
   await record({validated:true});
  }
  let attachment=activeAttachment(task);
  if (!attachment) {
   if (job.receipt.upload_started) throw Error('UPLOAD_UNCONFIRMED');
   const bytes=await readFile(REFERENCES,job.task_id+'/'+job.id);
   if (!bytes || mimeOf(bytes)!==job.reference_mime) throw Error('INVALID_REFERENCE');
   const form=new FormData();
   form.append('attachment',new Blob([bytes],{type:job.reference_mime}),filename);
   await record({upload_started:true});
   await clickup(token,path+'/attachment',form);
   task=await liveTask(token,job.task_id);
   attachment=activeAttachment(task);
  }
  const imageUrl=clickUpAssetUrl(attachment?.url);
  if (!attachment?.id || !imageUrl) throw Error('UPLOAD_UNCONFIRMED');
  if (!REVIEW_STAGES.includes(statusOf(task))) throw Error('TASK_CHANGED');
  let comment=await findComment(token,job.task_id,stamp);
  if (!comment) {
   if (job.receipt.comment_started) throw Error('COMMENT_UNCONFIRMED');
   await record({comment_started:true});
   await clickup(token,path+'/comment',{comment_text:['Design Acrylic dikemas kini secara manual.',job.note,stamp].filter(Boolean).join('\n\n'),notify_all:false});
   comment=await findComment(token,job.task_id,stamp);
   if (!comment?.id) throw Error('COMMENT_UNCONFIRMED');
  }
  task=await liveTask(token,job.task_id);
  if (!REVIEW_STAGES.includes(statusOf(task)) || String(activeAttachment(task)?.id)!==String(attachment.id)) throw Error('TASK_CHANGED');
  const image={id:String(attachment.id),url:imageUrl,title:filename,type:job.reference_mime,thumbnail_large:clickUpAssetUrl(attachment.thumbnail_large)};
  await db('rpc/icetak_project_clickup_work',{p_task:task,p_observed_at:new Date().toISOString()});
  await db('rpc/ingest_clickup_event',{p_event:{
   event_key:'icetak-acrylic-manual:'+job.id,task_id:job.task_id,task_name:task.name,list_id:'18375902',
   current_status:task.status.status,task_updated_at:String(task.date_updated),event_type:'taskUpdated',
   raw_payload:{task,source:'icetak_acrylic_design_review',history_items:[{comment:{id:comment.id,date:String(comment.date),comment:[{type:'image',image}]}}]},
  }});
  const detail=await rpc('detail',{task_id:job.task_id});
  if (detail.original_attachment!==image.id || detail.selected) throw Error('MANUAL_PREVIEW_UNCONFIRMED');
  await record({attachment_id:image.id,comment_id:String(comment.id)},'succeeded');
 }
 async function startManual(id:string) {
  if (!schedule) return;
  const job=await rpc('claim',{id});
  if (job) schedule(work(job).catch(()=>{}));
 }
 async function work(job:Data) {
  const record=async (receipt:Data={},state?:string,error?:string)=>{
   await rpc('state',{id:job.id,lease:job.lease,receipt,state,error});
   Object.assign(job.receipt,receipt);
  };
  try {
   if (job.operation==='edit') await edit(job,record);
   else if (job.operation==='manual') await manual(job,record);
   else await approve(job,record);
  } catch (error) {
   const code=error instanceof Error?error.message:'FAILED';
   await record({},'failed',Object.hasOwn(MESSAGE,code)?code:job.operation==='edit'?'OPENAI_IMAGE_FAILED':'CLICKUP_UNAVAILABLE');
  }
 }
 return async (req:Request) => {
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers});
  if (req.method!=='POST') return reply({ok:false,error:'POST_REQUIRED'},405);
  if (req.headers.get('origin') && req.headers.get('origin')!==ORIGIN) return reply({ok:false,error:'ORIGIN_NOT_ALLOWED'},403);
  try {
   const workerToken=req.headers.get('x-order-brief-token');
   if (workerToken) {
    const expected=await setting('order_brief_worker_token');
    if (!expected || !sameDigest(await sha(workerToken),await sha(expected))) return reply({ok:false,error:'UNAUTHORIZED'},401);
    if ((await req.json()).action!=='run') return reply({ok:false,error:'INVALID_ACTION'},400);
    const job=await rpc('claim');
    if (job && schedule) schedule(work(job).catch(()=>{}));
    else if (job) await work(job);
    return reply({ok:true,accepted:Boolean(job)});
   }
   const actor=await requireAdmin(req);
   if (!actor) return reply({ok:false,error:'Akses ini untuk admin dengan kebenaran lulus production.'},403);
   const type=req.headers.get('content-type')||'';
   const multipart=type.startsWith('multipart/form-data');
   const input=req.body?.getReader();
   if (!input) return reply({ok:false,error:'Permintaan kosong.'},400);
   const limit=multipart?MAX_REFERENCE+65536:16000;
   const parts:BlobPart[]=[];
   let size=0;
   for (;;) {
    const chunk=await input.read();
    if (chunk.done) break;
    size+=chunk.value.length;
    if (size>limit) {await input.cancel();return reply({ok:false,error:MESSAGE.INVALID_REFERENCE},413);}
    parts.push(new Uint8Array(chunk.value));
   }
   const reader=new Response(new Blob(parts),{headers:{'content-type':type}});
   const form=multipart?await reader.formData():null;
   const body:Data=form?Object.fromEntries(form):await reader.json();
   if (body.action==='list') {
    const list=await rpc('list');
    return reply({...list,items:list.items.flatMap((item:Data)=>{
     const original_url=clickUpAssetUrl(item.original_url);
     return [{...item,original_url,image_url:clickUpAssetUrl(item.image_url)||original_url}];
    })});
   }
   const task_id=String(body.task_id||'');
   if (!TASK.test(task_id)) return reply({ok:false,error:'Task tidak sah.'},400);
   if (body.action==='retry') {
    if (!UUID.test(body.id||'')) return reply({ok:false,error:'Permintaan tidak sah.'},400);
    const result=await rpc('retry',{id:body.id,task_id});
    if (body.manual===true && result.state==='queued') await startManual(body.id);
    return reply(result);
   }
   if (body.action==='detail') {
    const detail=await rpc('detail',{task_id});
    const versions=[{id:null,note:null,created_at:null},...detail.versions];
    const requested=body.version_id==='original'?null:body.version_id||detail.selected;
    const selected=versions.find(item=>item.id===requested);
    if (!selected) return reply({ok:false,error:MESSAGE.VERSION_CHANGED},409);
    const original=clickUpAssetUrl(detail.original_url);
    if (detail.original_attachment && !original) throw Error('ATTACHMENT_MISSING');
    const image=selected.id?await sign(revisionPath(task_id,selected.id)):clickUpAssetUrl(detail.image_url)||original;
    return reply({ok:true,versions,selected:detail.selected,viewed:selected.id,
     updated_at:detail.updated_at,source_attachment_id:detail.original_attachment,action:detail.action,
     image_url:image,original_url:selected.id?image:original});
   }
   const operation=body.action;
   const id=body.id,base_id=body.base_id||null;
   const note=typeof body.note==='string'?body.note.trim():'';
   const expected_task_updated=String(body.updated_at||'');
   const source_attachment_id=String(body.source_attachment_id||'');
   if (!['approve','edit','manual'].includes(operation) || !UUID.test(id||'') || (base_id&&!UUID.test(base_id)) ||
      !/^\d{10,16}$/.test(expected_task_updated) || (operation!=='manual'&&!source_attachment_id) || source_attachment_id.length>200 || note.length>3000 || (operation==='edit'&&!note)) {
    return reply({ok:false,error:'Semak versi dan arahan sebelum hantar.'},400);
   }
   if (operation==='edit') {
    const access=await db('rpc/icetak_openai_access',{p_module_id:MODULE});
    if (!access?.allowed) throw Error('OPENAI_PAUSED');
   }
   const reference=form?.get('reference');
   let reference_mime:null|string=null;
   if (operation==='manual' && !reference) throw Error('INVALID_REFERENCE');
   if (reference!==undefined && reference!==null) {
    if (operation==='approve' || !(reference instanceof File) || !reference.size || reference.size>MAX_REFERENCE) throw Error('INVALID_REFERENCE');
    const bytes=new Uint8Array(await reference.arrayBuffer());
    reference_mime=mimeOf(bytes);
    if (!reference_mime || reference.type!==reference_mime) throw Error('INVALID_REFERENCE');
    await putFile(REFERENCES,task_id+'/'+id,bytes,reference_mime);
   }
   const result=await rpc('submit',{task_id,id,base_id,actor,operation,note,expected_task_updated,reference_mime,source_attachment_id});
   if (operation==='manual' && result.state==='queued') await startManual(id);
   return reply(result,202);
  } catch (error) {
   const code=error instanceof Error?error.message:'FAILED';
   return reply({ok:false,error:MESSAGE[code]||'Sambungan semakan AI terganggu. Cuba semula.',code},Object.hasOwn(MESSAGE,code)?409:503);
  }
 };
}
