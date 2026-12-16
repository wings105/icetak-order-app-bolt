// Read-only evidence for a staff draft. The Inbox link, a quoted reference and
// the operator's selection can rank eligible orders, never grant access.
import {attachProduct} from './draft-timing.ts';
import {confirmedOrder} from '../admin-ai-dashboard/case.ts';
import {caption,eligible} from './media.ts';
import {manualBuyer,type Data,type Facts} from './policy.ts';
type Read=(path:string,body?:Data)=>Promise<any>;
export type Reader={db:Read;bridge:Read;shop:string;pick?:string;now?:number};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const refPattern=/\b(?:IC\d{6}-\d{4,8}|\d{6}[A-Z0-9]{8})\b/ig;
const refOk=/^(?:IC\d{6}-\d{4,8}|\d{6}[A-Z0-9]{8})$/i;
const taskId=/^[a-z0-9_-]{3,36}$/i;
const list=(v:any):Data[]=>Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[];
const safe=(v:unknown,n=90)=>typeof v==='string'?v.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+|\+?\d(?:[ -]?\d){8,}/gi,'…')
 .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,n):'';
const scalar=(v:any)=>safe(typeof v==='number'?String(v):v);
const unique=(values:string[])=>[...new Set(values.filter(Boolean))];
const date=(t:unknown)=>typeof t==='string'&&Number.isFinite(Date.parse(t))?new Date(t).toISOString():'';
const closed=/cancel|refund|return|void|reject|completed|collected|delivered|shipped|to_confirm_receive|in_transit/i;
const warn=(v:any)=>Array.isArray(v)?!!v.length:!!v;
const timeOf=(o:Data)=>o.placed_at||o.created_at;
const refOf=(o:Data)=>String(o.order_sn||o.order_no||'').toUpperCase();
const statusOf=(o:Data)=>[o.status,o.current_status,o.fulfillment_stage,o.fulfillment_status,o.shipment_status,o.payment_status].join(' ');
const active=(o:Data,now:number)=>!closed.test(statusOf(o))&&!o.pickup_collected_at&&!o.delivered_at&&
 Date.parse(timeOf(o))>=now-90*86400000&&Date.parse(timeOf(o))<=now+60000;
const nocase=(v:unknown)=>String(v||'').trim().toLowerCase();
function references(ms:Data[]){
 return unique(ms.filter(m=>m.direction==='inbound'&&m.sender_type==='customer'&&!m.is_history&&
   (m.message_type!=='system'||m.source==='shopee_webhook'&&/^\[Shopee order:/i.test(caption(m))))
   .flatMap(m=>caption(m).toUpperCase().match(refPattern)||[]));
}
function owner(f:Facts){
 const c=f.conversation,x=f.context,customer=x.customer;
 const phones=unique(list(c.identities).filter(i=>i.channel==='whatsapp').map(i=>String(i.phone||'').replace(/\D/g,'').replace(/^0/,'60')));
 return c.channel==='whatsapp'&&x.identity_status==='matched'&&uuid.test(customer?.id)&&
   (!c.master_id||c.master_id===customer.id)&&phones.length===1&&phones[0]===customer.phone;
}
function packItem(i:Data,shop:boolean){
 const title=safe(i.title,125),style=safe(shop?i.variation_name:i.style);
 const variation=style||safe(i.variation);
 const size=scalar(i.size)||variation.match(/\b(?:A[4-7]|\d+(?:[.,]\d+)?\s*(?:inci|inch(?:es)?|cm|mm))\b/i)?.[0]||'';
 const color=(variation+' '+title).match(/\b(?:rose gold|mirror gold|gold|silver|black|white|pink|red|blue|yellow|green|clear|transparent|hitam|putih|merah|biru)\b/i)?.[0]||'';
 return {id:i.id,title,quantity:Number(shop?i.quantity:i.qty)||0,size,style:variation,color,
   sku:safe(i.variation_sku||i.item_sku||i.sku,52),wording:safe(i.wording||i.custom_text,170),
   preview:!!i.design_preview_url,files:0};
}
const allowedImage=(r:Data)=>r.status==='attached'&&!!r.attachment_id&&!!r.message_id&&
 !/resit|receipt|payment|admin|staff/i.test(r.role||'');
function taskEvidence(t:Data,j:Data|undefined,cf:Data,items:Data[],components:Data[],review:Data|undefined,now:number,order:Data){
 const task=String(t.task_id||t.clickup_task_id);
 const b=j?.brief||{};
 const target=b.direct_session?.target_item_id||b.target_item_id;
 const component=components.find(c=>c.clickup_task_id===task||c.id===t.component_id);
 const sku=safe(b.sku||b.specification?.package_sku||cf?.sku,52);
 const exact=unique([target,component?.order_item_id].filter(Boolean));
 const matching=items.filter(i=>exact.length?exact.includes(i.id):
   sku&&(nocase(i.sku)===nocase(sku)||nocase(i.baseSku)===nocase(sku))||
   b.specification?.purchased_size&&nocase(b.specification.purchased_size)===nocase(i.style));
 const conflict=exact.length>1||exact.length===1&&matching.length!==1||
  [b.direct_session?.order_id,b.scope?.order_id,b.order_id].some(k=>k&&k!==order.id)||
  !!b.order_no&&b.order_no!==refOf(order)||!!b.direct_session?.order_no&&b.direct_session.order_no!==refOf(order);
 const multi=items.length>1&&matching.length!==1;
 const item=conflict||multi?undefined:matching[0]||items[0];
 const seen=date(t.observed_at||t.last_synced_at);
 const fresh=!!seen&&now-Date.parse(seen)<86400000&&now>=Date.parse(seen)-60000;
 const receipt=list(j?.media_receipts).filter(allowedImage);
 const wording=safe(b.wording||b.reading_summary?.wording,170);
 const changes=!!b.change_detected||warn(b.pending_change_ids)||warn(b.conflicts)||warn(b.flags)||b.context_state==='ambiguous'||
   b.context_state==='unavailable'||!!b.group_assignment?.needs_review||b.wording_transcription_unverified===true||
   (!!wording&&!!cf?.customize_name&&nocase(wording)!==nocase(safe(cf.customize_name,170)));
 const ready=!!j&&j.state==='completed'&&!conflict&&!multi&&!changes&&!warn(b.missing)&&
   (b.confirmed===true||b.ready===true)&&!['false',false].includes(cf?.confirmed);
 const step=t.progress_stage;
 const stamp=Number.isInteger(step)&&t.rule_matched!==false?step:null;
 return {id:task,itemId:item?.id,sku:conflict?'':sku,status:safe(t.clickup_status),stage:safe(t.customer_stage),
   step,progress:stamp,seen,fresh,updated:date(t.source_updated_at||t.updated_at),review:safe(review?.state||t.review_status),
   reviewAt:date(review?.updated_at),reviewChannel:safe(review?.channel),reviewOpen:!!review&&!review.resolved_at&&
   ['queued','dispatching','delivery','waiting','attention'].includes(review.state),preview:!!review?.attachment_id||!!component?.preview_url,
   custom:conflict?'':safe(cf?.customize_name,170),confirmed:cf?.confirmed==null?null:['true',true,1,'1'].includes(cf.confirmed),
   conflict:!!conflict,multi,brief:!j||conflict?null:{state:safe(j.state),at:date(j.updated_at),ready,changes,
    wording,notes:safe(b.instruction||b.reading_summary?.instruction,185),color:scalar(b.colour),size:scalar(b.print_size||b.size),
    missing:Array.isArray(b.missing)?b.missing.map((s:unknown)=>safe(s,60)).filter(Boolean).slice(0,6):[],
    units:list(b.units).slice(0,10).map(u=>({color:scalar(u.colour),size:scalar(u.size),wording:safe(u.wording,120)})),
    images:unique(receipt.map(r=>String(r.message_id))).length,
    imageIds:unique(receipt.map(r=>String(r.message_id)).filter(id=>uuid.test(id))).slice(0,16),
    filesToReview:warn(b.media_warnings)||warn(b.unassigned_media_ids)||receipt.some(r=>/semakan|reference/i.test(r.role||''))}};
}

async function loadOrder(r:Reader,o:Data,e:Data,links:Data[],now:number){
 const market=!!o.order_sn,kind=market?'shopee':'icetak',ref=refOf(o),id=o.id;
 const hints=links.filter(h=>h.id===id&&h.ref===ref&&h.channel===(market?'shopee':'whatsapp'));
 const match=(market?'marketplace_order_id':'order_id')+'=eq.'+id;
 const [rows,snapshots,components,detail,reviews]=await Promise.all([
   r.db(market?'marketplace_order_items?order_id=eq.'+id+'&is_current=eq.true&select=id,title,quantity,variation_name,variation_sku,item_sku&order=line_no.asc,id.asc&limit=26':
     'order_items?order_id=eq.'+id+'&select=id,title,k,size,style,qty,wording,custom_text,design_preview_url&order=sort_index.asc,id.asc&limit=26'),
   r.db('ai_clickup_work_snapshots?'+match+'&select=task_id,order_reference,component_id,order_id,marketplace_order_id,mapping_status,clickup_status,review_status,customer_stage,progress_stage,rule_matched,observed_at,source_updated_at&order=task_id.asc&limit=26'),
   market?[]:r.db('production_components?order_id=eq.'+id+'&select=id,order_item_id,clickup_task_id,clickup_status,review_status,customer_stage,progress_stage,preview_url,last_synced_at,updated_at&order=id.asc&limit=26'),
   r.db('rpc/icetak_order_detail_sources',{p_keys:[kind+':'+id]}),
   r.db('customer_design_review_jobs?order_reference=eq.'+ref+'&select=task_id,state,updated_at,attachment_id,channel,resolved_at&order=created_at.desc&limit=50')
 ]);
 const items=list(rows).slice(0,25).map(i=>({...packItem(i,market),baseSku:safe(i.item_sku,52)}));
 const valid=snapshots.filter((t:Data)=>t.mapping_status!=='conflict'&&t.mapping_status!=='unlinked'&&
   (!t.order_reference||t.order_reference===ref)&&taskId.test(t.task_id||'')&&
   (market?t.marketplace_order_id===id:t.order_id===id));
 const tasks=[...valid,...components.filter((c:Data)=>taskId.test(c.clickup_task_id||'')&&!snapshots.some((s:Data)=>s.task_id===c.clickup_task_id))].slice(0,25);
 const ids=unique(tasks.map(t=>t.task_id||t.clickup_task_id));
 const [jobs,files]=await Promise.all([
   ids.length?r.db('clickup_order_brief_jobs?task_id=in.('+ids.join(',')+')&order_reference=eq.'+ref+'&select=task_id,order_reference,state,brief,media_receipts,updated_at&limit=25'):[],
   !market&&items.length&&items.every(i=>uuid.test(i.id))?r.db('catalog_order_files?order_item_id=in.('+items.map(i=>i.id).join(',')+')&select=order_item_id&limit=100'):[]
 ]);
 for(const item of items)item.files=files.filter((x:Data)=>x.order_item_id===item.id).length;
 const work=tasks.map(t=>{
   const tid=t.task_id||t.clickup_task_id;
   return taskEvidence(t,jobs.find((j:Data)=>j.task_id===tid&&j.order_reference===ref),detail?.tasks?.[tid],items,components,
     reviews.find((x:Data)=>x.task_id===tid),now,o);
 });
 const missing=e.missing as string[];
 if(!items.length)missing.push('Item belum tersedia.');
 if(valid.length!==snapshots.length||rows.length>25||snapshots.length>25||components.length>25||components.some((p:Data)=>!p.clickup_task_id)||
    tasks.length!==ids.length||reviews.length===50)missing.push('Rekod bertindih atau melebihi had semakan.');
 if(!work.length)missing.push('Task ClickUp belum dipadankan.');
 if(work.some(t=>!t.fresh||t.progress==null))missing.push('Stage ClickUp belum pasti atau rekod lebih 24 jam.');
 if(work.some(t=>t.multi||t.conflict))missing.push('Semak padanan task dengan item.');
 if(work.some(t=>!t.brief))missing.push('AutoBrief belum dipadankan untuk semua task.');
 if(work.some(t=>t.brief&&!t.brief.ready))missing.push('Detail AutoBrief masih perlu semakan.');
 if(work.some(t=>t.brief?.changes))missing.push('Terdapat perubahan atau percanggahan detail.');
 if(work.some(t=>t.brief?.filesToReview))missing.push('Semak fail cetakan dan gambar contoh.');
 if(reviews.some((x:Data)=>!x.resolved_at&&['queued','dispatching','delivery','waiting','attention'].includes(x.state)))e.review=true;
 if(work.some(t=>t.reviewOpen))e.review=true;
 const linked=unique(work.flatMap(t=>t.brief?.imageIds||[]));
 for(const m of e.media)m.linked=linked.includes(m.id);
 if(e.media.some((m:Data)=>!m.linked))missing.push('Lampiran chat belum dipadankan dengan task ini.');
 const shipment=list(o.shipments)[0]||{};
 e.order={kind,ref,summaryId:hints.length===1&&uuid.test(hints[0].summary)?hints[0].summary:undefined,
   status:safe(o.status||o.current_status),payment:safe(o.payment_status),delivery:safe(o.delivery_method),
   fulfillment:safe(o.fulfillment_stage||o.fulfillment_status),shipping:safe(o.shipment_status||shipment.shipment_status),
   courier:safe(o.courier||shipment.courier_name),tracking:safe(o.tracking||shipment.tracking_number),
   due:date(o.date_need||o.ship_by_at),at:date(timeOf(o)),updated:date(o.updated_at||o.latest_provider_update_at),
   closed:closed.test(statusOf(o)),items,tasks:work};
}

export async function orderContext(f:Facts,r:Reader){
 const e=await orderEvidence(f,r);
 await attachProduct(e,f,r);
 return e;
}
async function orderEvidence(f:Facts,r:Reader){
 const x=f.context,c=f.conversation,ms=f.messages,now=r.now??Date.now();
 const e:Data={choices:[],missing:[],media:ms.filter(eligible).map(m=>({id:m.id,kind:m.message_type,at:date(m.created_at),linked:false})),
   review:f.activeReview,match:'none',reason:'Tiada order yang dapat disahkan untuk sesi ini.'};
 const wa=owner(f),isShopee=c.channel==='shopee',uid=String(c.external_customer_id||'');
 if(x.identity_status==='ambiguous'||f.orderFlow?.profile?.blocked||f.orderFlow?.profile?.policy==='manual'||
   (!wa&&!isShopee)||isShopee&&(!r.shop||!uid)){
   e.match='blocked';e.reason='Sahkan identiti pelanggan dahulu.';return e;
 }
 if(wa){
   e.drafts=list(x.drafts).filter(d=>!['confirmed','converted','rejected','cancelled','completed'].includes(d.status))
     .map(d=>({state:safe(d.status),payment:safe(d.payment_status),at:date(d.created_at)}));
   const profile=f.orderFlow?.profile;
   if(f.orderFlow?.options?.history&&profile?.id===x.customer.id){
     e.history={pickups:Number(profile.counts?.pickups||0),total:Number(profile.counts?.total90||0),
       last:list(profile.last).slice(0,6).map(v=>({product:safe(v.k),size:safe(v.size),style:safe(v.style)}))};
   }
 }
 const current=ms.slice(ms.findLastIndex(m=>m.direction==='outbound')+1);
 const recent=references(current),past=references(ms);
 const refs=recent.length?recent:past;
 const one=refs.length===1?refs[0]:'';
 const candidates=[...list(x.orders),...list(x.marketplace_orders)];
 if(!candidates.length&&!one)return e;
 const [links,binding]=await Promise.all([
   r.bridge('draft_links',{conversation_id:c.id}),
   r.db('ai_dashboard_case_orders?conversation_id=eq.'+c.id+'&select=order_id,order_kind,inbound_revision,session_key&limit=1')
 ]);
 const rows:Data[]=[];
 const ids=(s:Data[])=>unique(s.map(o=>o.id).filter(i=>uuid.test(i))).join(',');
 if(wa){
   const customers=await r.db('customers?customer_master_id=eq.'+x.customer.id+'&select=id&limit=100');
   const own=ids(customers);
   const keys=ids(list(x.orders)),extra=one.startsWith('IC')?'order_no.eq.'+one:'';
   const filters=[keys?'id.in.('+keys+')':'',extra].filter(Boolean);
   if(own&&filters.length){
     const direct=await r.db('orders?customer_id=in.('+own+')&or=('+filters.join(',')+')&select=id,customer_id,order_no,status,payment_status,delivery_method,fulfillment_stage,shipment_status,courier,tracking,date_need,created_at,updated_at,pickup_collected_at,delivered_at&order=created_at.desc&limit=10');
     rows.push(...direct.filter((o:Data)=>own.split(',').includes(o.customer_id)&&uuid.test(o.id)&&refOk.test(o.order_no)));
   }
 }
 const keys=ids(list(x.marketplace_orders));
 const filters=[keys?'id.in.('+keys+')':'',isShopee&&/^\d/.test(one)?'order_sn.eq.'+one:''].filter(Boolean);
 if(filters.length){
   const scoped=isShopee?'&shop_id=eq.'+encodeURIComponent(r.shop)+'&buyer_user_id=eq.'+encodeURIComponent(uid):'';
   const shop=await r.db('marketplace_orders?provider=eq.shopee'+scoped+'&or=('+filters.join(',')+')&select=id,shop_id,order_sn,buyer_user_id,buyer_username,current_status,payment_status,fulfillment_status,placed_at,ship_by_at,latest_provider_update_at&order=placed_at.desc&limit=10');
   for(const o of shop){
     const hit=list(x.marketplace_orders).find(t=>t.id===o.id&&t.order_sn===o.order_sn);
     if(!uuid.test(o.id)||!refOk.test(o.order_sn)||await manualBuyer(o.buyer_username))continue;
     if(isShopee?String(o.shop_id)!==r.shop||String(o.buyer_user_id)!==uid:!wa||!hit||hit.buyer_user_id!==o.buyer_user_id)continue;
     rows.push({...o,shipments:hit?.shipments});
   }
 }
 const hint=(o:Data)=>links.some((h:Data)=>h.id===o.id&&h.ref===refOf(o)&&h.primary);
 const confirmed=confirmedOrder(c,{...x,case_order:binding[0]});
 const options=rows.filter(o=>refs.includes(refOf(o))||active(o,now)||hint(o)||o.id===confirmed?.id);
 const choices=options.filter(o=>!refs.length||refs.includes(refOf(o)));
 const card=choices.filter(o=>o.id===confirmed?.id);
 const primary=choices.filter(hint);
 const explicit=choices.filter(o=>refOf(o)===one);
 const picked=choices.filter(o=>refOf(o)===r.pick);
 const open=choices.filter(o=>active(o,now)&&(!wa||!o.order_sn));
 const conflict=refs.some(ref=>!rows.some(o=>refOf(o)===ref))||one&&confirmed&&confirmed.id!==explicit[0]?.id;
 if(conflict){e.match='conflict';e.reason='Nombor order tak sepadan dengan pelanggan atau pengesahan staf.';return e;}
 e.choices=choices.map(o=>({ref:refOf(o),kind:o.order_sn?'shopee':'icetak',at:date(timeOf(o)),status:safe(o.status||o.current_status)}));
 const auto=choices.length===1&&open.length===1?open:[];
 const selected=r.pick?picked:explicit.length?explicit:refs.length>1?[]:card.length?card:primary.length===1&&choices.length===1?primary:auto;
 if(selected.length!==1||r.pick&&card.length&&picked[0]?.id!==card[0].id){
   if(choices.length||refs.length||r.pick){e.match='multiple';e.reason='Pilih order yang betul atau tanya nombor order. Tiada item digabungkan.';}
   return e;
 }
 const o=selected[0];
 e.match=r.pick?'staff':explicit.length?'reference':card.length?'case':primary.length?'link':'single';
 e.reason=({staff:'Dipilih staf untuk mesej ini.',reference:'Nombor order dalam sesi sepadan.',case:'Order disahkan untuk sesi ini.',link:'Pautan order Inbox disahkan.',single:'Satu order aktif yang sepadan.'} as Data)[e.match];
 await loadOrder(r,o,e,links,now);
 return e;
}
