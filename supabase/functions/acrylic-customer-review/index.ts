import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {clickUpAssetUrl,originalAttachment,reviewField,REVIEW_FIELD} from '../task-clickup/panel.ts';
import {previewItem} from '../awb-preview/preview.ts';

const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const inbox='https://uujcqcsfghqkukaydruc.supabase.co/functions/v1/';
const service={apikey:key,authorization:'Bearer '+key,'content-type':'application/json'};
const headers={'access-control-allow-origin':'https://shop.decocake.my','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,x-client-info,content-type','cache-control':'no-store'};
const out=(data:unknown,status=200)=>Response.json(data,{status,headers});
const validStage=(task:any)=>['acrylic','artpaper','review'].includes(String(task.status?.status).toLowerCase());
const opt=(task:any)=>reviewField(task).options.find((o:any)=>o.name.trim().toLowerCase()==='review by customer');
const terminal=(s:unknown)=>/cancel|complet|shipped|delivered|closed|returned|collected|to.?confirm.?receive/i.test(String(s||''));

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
async function orderFor(taskId:string){
 const [s]=await db('ai_clickup_work_snapshots?task_id=eq.'+taskId+'&select=order_id,marketplace_order_id,order_reference,list_id,mapping_status&limit=1');
 if(s?.list_id!=='18375902')throw Error('Order task belum dipadankan.');
 if(s.marketplace_order_id){
  const [m]=await db('marketplace_orders?id=eq.'+s.marketplace_order_id+'&select=order_sn,current_status,fulfillment_status,internal_order_id&limit=1');
  if(!m||m.order_sn!==s.order_reference||terminal(m.current_status)||terminal(m.fulfillment_status))throw Error('Order Shopee belum dipadankan atau sudah ditutup.');
  let whatsapp=true,verifiedPhone='';
  if(m.internal_order_id){
   const [o]=await db('orders?id=eq.'+m.internal_order_id+'&select=whatsapp_opt_in,status,admin_status,delivery_phone&limit=1');
   whatsapp=Boolean(o&&o.whatsapp_opt_in!==false&&!terminal(o.status)&&!terminal(o.admin_status));
   if(whatsapp)verifiedPhone=String(o.delivery_phone||'');
  }
  return {reference:m.order_sn,whatsapp,verifiedPhone};
 }
 if(!s.order_id)throw Error('Order task belum dipadankan.');
 const [o]=await db('orders?id=eq.'+s.order_id+'&select=order_no,status,admin_status,fulfillment_stage,whatsapp_opt_in,delivery_phone&limit=1');
 if(!o||(o.order_no!==s.order_reference&&s.mapping_status!=='webapp_id')||terminal(o.status)||terminal(o.admin_status)||terminal(o.fulfillment_stage))throw Error('Order task belum dipadankan atau sudah ditutup.');
 return {reference:o.order_no,whatsapp:o.whatsapp_opt_in!==false,verifiedPhone:o.whatsapp_opt_in!==false?String(o.delivery_phone||''):''};
}
async function bridge(body:Record<string,unknown>|FormData){
 const token=await setting('admin_window_bridge_token');if(!token)throw Error('Sambungan Inbox belum tersedia.');
 return fetch(inbox+'acrylic-review-inbox',{method:'POST',headers:{'x-admin-window-token':token,...(body instanceof FormData?{}:{'content-type':'application/json'})},
  body:body instanceof FormData?body:JSON.stringify(body),signal:AbortSignal.timeout(65000),redirect:'error'});
}
async function channelDetails(order:{reference:string;whatsapp:boolean;verifiedPhone:string}){
 const response=await bridge({action:'channels',reference:order.reference,verified_phone:order.verifiedPhone});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data?.ok)throw Error('Saluran customer gagal dimuat.');
 const config=order.whatsapp?await db('whatsapp_settings?key=eq.enabled&select=secret_value,text_value&limit=1'):[];
 const waEnabled=!!Deno.env.get('ICETAK_MCP_WHATSAPP_IMAGE_KEY')&&['true','1','yes','enabled','on'].includes(String(config[0]?.secret_value||config[0]?.text_value||'').toLowerCase());
 const channels=data.channels||{};
 if(channels.whatsapp)channels.whatsapp.available=Boolean(channels.whatsapp.available&&waEnabled);
 return channels;
}
async function wasap(order:string,channel:any,image:string,requestId:string){
 const apiKey=Deno.env.get('ICETAK_MCP_WHATSAPP_IMAGE_KEY');if(!apiKey)throw Error('WhatsApp belum disambungkan.');
 const request={request_id:'acp-review:'+requestId,phone:channel.phone,type:'image',url_image:image,
  caption:'Salam, ini design untuk order '+order+'. Boleh semak ejaan dan susunan? Balas APPROVED jika sudah OK, atau beritahu perubahan yang diperlukan.'};
 const send=async(dry:boolean)=>{
  const response=await fetch(inbox+'external-whatsapp-send',{method:'POST',headers:{'content-type':'application/json','x-client-id':'icetak-mcp-image','x-icetak-key':apiKey},
   body:JSON.stringify({...request,...(dry?{dry_run:true,request_id:'acp-check:'+requestId}:{})}),signal:AbortSignal.timeout(30000),redirect:'error'});
  return response.json().catch(()=>({}));
 };
 const check=await send(true);
 if(check.ok!==true||check.can_send!==true||check.conversation_id!==channel.id||check.phone!==channel.phone)
  return {ok:false,status:'failed',error:'Chat WhatsApp tidak sepadan dengan order atau 24H Closed.'};
 const result=await send(false);
 if(result.conversation_id!==channel.id||result.phone!==channel.phone)return {ok:false,status:'unknown'};
 return result;
}

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 try{
  if(req.method==='GET')return out({ok:true,cards:await rpc('icetak_acrylic_review_cards',{})});
  if(req.method!=='POST')return out({ok:false},405);
  const staff=await actor(req);if(!staff)return out({ok:false,error:'Log masuk admin dengan kebenaran approve production.'},403);
  const b=await req.json(),id=String(b.task_id||'');
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id))return out({ok:false},400);
  const [cards,snapshot]=await Promise.all([rpc('icetak_acrylic_review_cards',{}),rpc('icetak_acrylic_production_snapshot',{})]);
  const card=cards[id],row=snapshot.rows?.find((r:any)=>r.task_id===id);
  if(!card||!row||card.approved||!['acrylic','artpaper','review'].includes(card.stage))return out({ok:false,error:'Task tidak tersedia untuk hantar review sekarang.'},409);
  if(b.action==='channels'){
   const channels=card.pending_sync?{}:await channelDetails(await orderFor(id));
   return out({ok:true,channels:Object.fromEntries(Object.entries(channels).map(([k,c]:[string,any])=>[k,{expires_at:c.expires_at,available:c.available}]))});
  }
  if(b.action!=='send'&&b.action!=='sync')return out({ok:false},400);
  const clickToken=await setting('clickup_designer_api_token');if(!clickToken)throw Error('ClickUp belum disambungkan.');
  async function click(path:string,body?:unknown,method=body===undefined?'GET':'POST'){
   const r=await fetch('https://api.clickup.com/api/v2/'+path,{method,headers:{authorization:clickToken,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(16000)});
   if(!r.ok)throw Error('Kemas kini ClickUp belum disahkan.');
   return r.json();
  }
  const path='task/'+id;
  const current=await click(path);
  if(String(current.id)!==id||String(current.list?.id)!=='18375902'||current.archived||!validStage(current)||!opt(current))
   throw Error('Task atau pilihan Review by customer belum dapat disahkan.');
  if(reviewField(current).options.some((o:any)=>o.id===reviewField(current).value&&o.name.trim().toLowerCase()==='approved'))
   throw Error('Stage task sudah Approved.');
  const recent='acrylic_customer_review_sends?task_id=eq.'+id+'&state=eq.sent&order=created_at.desc&limit=1';
  let [receipt]=await db(recent);
  if(receipt&&!receipt.provider_message_id)throw Error('Resit penghantaran belum disahkan.');
  if(!receipt){
   if(b.action==='sync')return out({ok:false,error:'Tiada penghantaran yang menunggu kemas kini stage.'},409);
   if(!['shopee','whatsapp'].includes(b.channel))return out({ok:false},400);
   const order=await orderFor(id),channels=await channelDetails(order),channel=channels[b.channel];
   if(!channel?.available||!(Date.parse(channel.expires_at||'')>Date.now()))return out({ok:false,error:'Saluran tidak tersedia atau 24H Closed.'},409);
   let original='',download='',version:string|null=null;
   if(b.version_id){
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(b.version_id))return out({ok:false},400);
    const d=await reviewArtwork(id);
    if(d.selected!==b.version_id||d.original_attachment!==b.source_attachment_id)throw Error('Versi design berubah. Refresh sebelum hantar.');
    version=d.selected; original=d.original_attachment;
   }else{
    const expected=previewItem(row).images[0]?.url;
    let manual;
    if(b.source_attachment_id){
     const d=await reviewArtwork(id);
     if(d.selected||d.original_attachment!==b.source_attachment_id||clickUpAssetUrl(d.original_url)!==clickUpAssetUrl(b.image_url))
      throw Error('Versi design berubah. Refresh sebelum hantar.');
     manual=current.attachments?.find((a:any)=>String(a.id)===b.source_attachment_id&&clickUpAssetUrl(a.url)===clickUpAssetUrl(b.image_url));
    }
    const a=manual||current.attachments?.find((x:any)=>clickUpAssetUrl(x.url)===expected&&clickUpAssetUrl(b.image_url)===expected);
    if(!a||a.deleted||a.is_deleted||!a.id)throw Error('Lampiran design berubah. Refresh sebelum hantar.');
    original=String(a.id);download=clickUpAssetUrl(a.url);
   }
   if(!current.attachments?.some((a:any)=>String(a.id)===original&&!a.deleted&&!a.is_deleted))throw Error('Lampiran asal tidak lagi ada.');
   const storagePath='review/'+id+'/'+version+'.png',assetKey=version||original;
   let file:File|null=null;
   if(b.channel==='shopee'){
    if(version){
     const res=await fetch(url+'/storage/v1/object/acrylic-ai-output/'+storagePath,{headers:service,signal:AbortSignal.timeout(16000)});
     if(!res.ok)throw Error('Fail design revisi gagal dibuka.');
     file=new File([await res.blob()],'Design-review.png',{type:'image/png'});
    }else{
     const a=await originalAttachment({url:download,is_image:true});
     if(!['image/png','image/jpeg','image/gif'].includes(a.mime)||a.bytes.length>10485760)throw Error('Gambar ShopeeChat perlu PNG atau JPG sehingga 10 MB.');
     file=new File([new Uint8Array(a.bytes)],'Design-review.'+a.mime.split('/')[1],{type:a.mime});
    }
   }else if(version){
    const res=await fetch(url+'/storage/v1/object/sign/acrylic-ai-output/'+storagePath,{method:'POST',headers:service,body:'{"expiresIn":7200}',signal:AbortSignal.timeout(16000)});
    const data=await res.json();
    if(!res.ok||!String(data.signedURL||'').startsWith('/object/sign/acrylic-ai-output/'))throw Error('Fail design revisi gagal dibuka.');
    download=url+'/storage/v1'+data.signedURL;
   }
   const beforeSend=await click(path);
   if(String(beforeSend.date_updated)!==String(current.date_updated)||!validStage(beforeSend)||beforeSend.archived)
    throw Error('Task berubah sebelum penghantaran. Refresh dan semak kembali.');
   try{[receipt]=await db('acrylic_customer_review_sends',{task_id:id,artwork_key:assetKey,actor:staff,channel:b.channel});}
   catch{return out({ok:false,error:'Penghantaran ini sudah direkod. Semak chat asal sebelum cuba lagi.'},409);}
   const patch=(data:unknown)=>db('acrylic_customer_review_sends?id=eq.'+receipt.id,data,'PATCH');
   let result;
   try{
    if(file){
     const form=new FormData();form.set('action','send_shopee');form.set('request_id',receipt.id);
     form.set('reference',order.reference);form.set('actor',staff);form.set('file',file);
     const response=await bridge(form);result=await response.json().catch(()=>({}));
    }else result=await wasap(order.reference,channel,download,receipt.id);
   }catch{result={status:'unknown'};}
   if(result.ok!==true||result.status!=='sent'||!result.provider_message_id){
    await patch({state:result.status==='failed'||result.error_code==='template_required'?'failed':'unknown'});
    return out({ok:false,error:result.status==='failed'||result.error_code==='template_required'?(result.error||'Provider menolak penghantaran.'):'Penghantaran belum disahkan. Semak chat asal sebelum cuba lagi.'},409);
   }
   await patch({state:'sent',provider_message_id:String(result.provider_message_id)});
  }
  try{
   let task=await click(path);
   const next=opt(task),status=String(task.status?.status||'').toLowerCase();
   if(!next||!validStage(task)||task.archived||reviewField(task).options.some((o:any)=>o.id===reviewField(task).value&&o.name.trim().toLowerCase()==='approved'))
    throw Error('Task berubah selepas dihantar.');
   if(reviewField(task).value!==next.id)await click(path+'/field/'+REVIEW_FIELD,{value:next.id});
   if(status!=='review')await click(path,{status:'review'},'PUT');
   task=await click(path);
   if(String(task.status?.status).toLowerCase()!=='review'||reviewField(task).value!==next.id)throw Error('Stage belum disahkan.');
   await rpc('icetak_project_clickup_work',{p_task:task,p_observed_at:new Date().toISOString()});
   await rpc('ingest_clickup_event',{p_event:{event_key:'acrylic-customer-review:'+receipt.id,task_id:id,task_name:task.name,list_id:'18375902',current_status:task.status.status,task_updated_at:String(task.date_updated),event_type:'taskUpdated',raw_payload:{task,source:'acrylic_customer_review'}}});
   await db('acrylic_customer_review_sends?id=eq.'+receipt.id,{state:'synced',updated_at:new Date().toISOString()},'PATCH');
   return out({ok:true,status:'review',production_stage:'Review by customer'});
  }catch{return out({ok:true,pending_sync:true,message:'Review sudah dihantar. Tekan Sambung kemas kini stage untuk sahkan ClickUp.'});}
 }catch(e){return out({ok:false,error:e instanceof Error?e.message:'Sambungan terganggu.'},409);}
});
