
import {supabase} from './appdeploy-client';
import './smart-product-eta.css';

export type EtaItem={k?:string;product_type?:string;process?:string;review?:string;review_required?:boolean};
type Address={state?:string;postcode?:string}|null;
export type ProductEta={status:string;paymentDate?:string;requiredDate?:string;dispatchStart?:string;dispatchEnd?:string;arrivalStart?:string;arrivalEnd?:string;risk?:string;waitingReview?:boolean;transitDays?:number[]};
const safe=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
const fmt=(d?:string)=>d&&/^\d{4}-\d{2}-\d{2}$/.test(d)?new Date(d+'T12:00:00+08:00').toLocaleDateString('ms-MY',{day:'numeric',month:'short',timeZone:'Asia/Kuala_Lumpur'}):'—';
const range=(a?:string,b?:string)=>a===b?fmt(a):fmt(a)+' – '+fmt(b);
export const etaItems=(items:EtaItem[])=>items.map(i=>({k:i.k||i.product_type,process:i.process||'Pre-order',review:i.review,review_required:i.review_required===true}));
export async function fetchProductEta(items:EtaItem[],delivery:string,address:Address,date:string):Promise<ProductEta>{
 if(!address?.postcode||!address?.state)return {status:'unknown_address'};
 const {data,error}=await supabase.rpc('icetak_checkout_product_eta' as any,{p_items:etaItems(items),p_delivery:delivery,p_state:address.state,p_postcode:address.postcode,p_required_date:date||null} as any);
 if(error)throw new Error(error.message);
 return data as ProductEta;
}
export function productEtaHtml(q:ProductEta){
 if(q.status!=='ok')return '<p class="smart-eta-note">'+(q.status==='unknown_address'?'Lengkapkan alamat dan poskod untuk anggaran.':'Anggaran belum tersedia. Sila semak dengan seller jika ada tarikh penting.')+'</p>';
 const status=q.risk==='safe'?'Dijangka sempat':q.risk==='risk'?'Ada risiko sampai lewat':q.risk==='late'?'Risiko lewat tinggi':'Pilih tarikh untuk semak risiko';
 const labels=['Bayar','Anggaran pos','Anggaran sampai','Tarikh perlu'],dates=[fmt(q.paymentDate),range(q.dispatchStart,q.dispatchEnd),range(q.arrivalStart,q.arrivalEnd),fmt(q.requiredDate)],icons=['💳','📦','🚚','📅'];
 return '<div class="smart-eta-grid">'+labels.map((l,i)=>'<div><span>'+icons[i]+'</span><small>'+l+'</small><b>'+safe(dates[i])+'</b></div>').join('')+'</div><p class="smart-eta-risk '+safe(q.risk)+'">'+status+'</p>'+(q.waitingReview?'<p class="smart-eta-note">Pengesahan design yang lewat boleh mengubah anggaran.</p>':'')+'<p class="smart-eta-note">Anggaran jika bayar sekarang, bukan jaminan. Proses segera hanya untuk penyediaan produk, bukan servis penghantaran ekspres.</p>';
}
const slots=new WeakMap<HTMLElement,{key:string}>();
export function mountProductEta(host:HTMLElement|null,items:EtaItem[],delivery:string,address:Address,date:string){
 if(!host)return;
 if(delivery==='pickup'||!items.length){host.hidden=true;slots.delete(host);return;}
 host.hidden=false;
 const key=JSON.stringify([etaItems(items),delivery,address?.state,address?.postcode,date]);
 if(slots.get(host)?.key===key)return;
 const request={key};slots.set(host,request);
 host.innerHTML='<b>Anggaran jadual tempahan</b><p class="smart-eta-note">Mengira anggaran…</p>';
 void fetchProductEta(items,delivery,address,date).then(q=>{if(slots.get(host)===request&&host.isConnected)host.innerHTML='<b>Anggaran jadual tempahan</b>'+productEtaHtml(q);}).catch(()=>{if(slots.get(host)===request&&host.isConnected)host.innerHTML='<b>Anggaran jadual tempahan</b><p class="smart-eta-note">Anggaran sementara tidak tersedia.</p>';});
}

export type DirectQuote=ProductEta&{urgentUpgradeAvailable?:boolean;urgentUpgradeApplied?:boolean;urgentUpgradeAdditionalSen?:number;service?:string;fingerprint?:string;canConfirm?:boolean;requiresRiskAcknowledgement?:boolean;totalSen?:number;subtotalSen?:number;items?:{unitPrice:number;process:string;qty:number;catalogFixed:boolean}[]};
export const urgentSelected=()=>sessionStorage.getItem('smart_force_urgent')==='1';
export const clearUrgentSelection=()=>sessionStorage.removeItem('smart_force_urgent');
export async function fetchDirectQuote(items:EtaItem[],delivery:string,address:Address,date:string,forceUrgent=urgentSelected()):Promise<DirectQuote>{
 if(!address?.postcode||!address?.state)return {status:'unknown_address'};
 const {data,error}=await supabase.rpc('icetak_direct_checkout_quote_v2' as any,{p_items:items,p_delivery:delivery,p_state:address.state,p_postcode:address.postcode,p_date:date||null,p_force_urgent:forceUrgent} as any);
 if(error)throw new Error(error.message);
 return data as DirectQuote;
}
export const quoteMoney=(sen:number)=>'RM'+(sen/100).toFixed(2);
export const processText=(p?:string)=>p==='Urgent'?'Proses Segera (Urgent)':'Proses Biasa (Pre-order)';
export const quoteAckHtml=(q:DirectQuote|null)=>q?.requiresRiskAcknowledgement?'<label class="smart-risk-confirm"><input type="checkbox" data-smart-risk-ack><span><b>'+'Persetujuan Penghantaran'+'</b><small>Saya faham dan bersetuju meneruskan tempahan berdasarkan anggaran penerimaan pada <strong>'+safe(range(q.arrivalStart,q.arrivalEnd))+'</strong>.</small><small>Penghantaran mungkin tiba lebih awal atau lewat daripada anggaran. Sekiranya berlaku kelewatan atau kehilangan parcel, pihak kami akan membantu semakan dengan courier.</small></span></label>':'';
export function highlightRiskAck(root:HTMLElement){const tick=root.querySelector<HTMLInputElement>('[data-smart-risk-ack]');tick?.closest('label')?.classList.add('needs-ack');tick?.focus();tick?.scrollIntoView({behavior:'smooth',block:'center'});tick?.addEventListener('change',()=>tick.closest('label')?.classList.remove('needs-ack'),{once:true})}
export const noDateSelected=()=>Boolean(document.querySelector<HTMLInputElement>('#smartNoDate')?.checked);
const directSlots=new WeakMap<HTMLElement,{key:string}>();
export function mountDirectQuote(host:HTMLElement|null,items:EtaItem[],delivery:string,address:Address,date:string){
 if(!host)return;const root=host.closest('main.checkout');const oldUpgrade=root?.querySelector('[data-urgent-upgrade]');if(delivery==='pickup'||!items.length){host.hidden=true;directSlots.delete(host);oldUpgrade?.remove();clearUrgentSelection();return;}host.hidden=false;const forceUrgent=urgentSelected();
 const key=JSON.stringify([items,delivery,address?.state,address?.postcode,date,forceUrgent]);
 if(directSlots.get(host)?.key===key)return;
 const request={key};directSlots.set(host,request);
 oldUpgrade?.remove();
 const put=(el:Element|null,s:string)=>{if(el&&el.textContent!==s)el.textContent=s};
 const invalidate=()=>{root?.querySelectorAll('[data-smart-item-price],[data-smart-subtotal],[data-smart-total]').forEach(el=>put(el,'—'));put(document.querySelector('[data-smart-place-total]'),'—')};
 invalidate();host.innerHTML='<b>Anggaran jadual tempahan</b><p class="smart-eta-note">Mengira harga dan anggaran…</p>';
 const courierButtons=Array.from(root?.querySelectorAll<HTMLElement>('[data-courier-eta]')||[]);
 const codes=['spx','jnt','ninja'];
 const putCourier=(code:string,q:DirectQuote)=>{const el=courierButtons.find(e=>e.dataset.courierEta===code);if(!el)return;if(q.status!=='ok'){el.textContent=q.status==='unknown_address'?'Lengkapkan alamat untuk anggaran':'Anggaran belum tersedia';return}const transit=q.transitDays||[],risk=q.risk==='safe'?'Dijangka sempat':q.risk==='risk'?'Ada risiko lewat':q.risk==='late'?'Risiko lewat tinggi':'';el.innerHTML='<b>Anggaran sampai: '+safe(range(q.arrivalStart,q.arrivalEnd))+'</b>'+(transit.length===2?'<small>Transit biasa '+safe(transit[0]===transit[1]?String(transit[0]):transit.join('–'))+' hari</small>':'')+(risk?'<small class="smart-eta-risk '+safe(q.risk)+'">'+risk+'</small>':'')};
 for(const el of courierButtons)el.textContent='Mengira anggaran…';
 const pending=Object.fromEntries(codes.map(code=>[code,fetchDirectQuote(items,code,address,date,forceUrgent).then(q=>{if(directSlots.get(host)===request&&host.isConnected)putCourier(code,q);return q}).catch(err=>{if(directSlots.get(host)===request&&host.isConnected)putCourier(code,{status:'unavailable'});if(code===delivery)throw err;return {status:'unavailable'} as DirectQuote})]));
 void pending[delivery].then(q=>{
  if(directSlots.get(host)!==request||!host.isConnected)return;
  host.innerHTML='<b>Anggaran jadual tempahan</b>'+productEtaHtml(q);
  if(q.status!=='ok'||!q.items)return;
  if(forceUrgent&&!q.urgentUpgradeApplied){clearUrgentSelection();mountDirectQuote(host,items,delivery,address,date);return;}
  const dateAnchor=root?.querySelector('#smartNoDate')?.closest('label')||root?.querySelector('#dateNeedRow');
  if(dateAnchor&&q.urgentUpgradeAvailable){const label=document.createElement('label');label.className='smart-urgent-upgrade';label.dataset.urgentUpgrade='1';label.innerHTML='<input type="checkbox" '+(q.urgentUpgradeApplied?'checked':'')+'><span><b>⚡ Upgrade ke Proses Segera (Urgent)</b><small>Utamakan tempahan untuk diproses lebih awal. '+((q.urgentUpgradeAdditionalSen||0)>0?'Caj tambahan '+quoteMoney(q.urgentUpgradeAdditionalSen||0)+'.':'Tiada caj produk tambahan.')+' Harga dan ETA dikira semula.</small></span>';dateAnchor.after(label);label.querySelector('input')!.onchange=ev=>{sessionStorage.setItem('smart_force_urgent',(ev.target as HTMLInputElement).checked?'1':'0');mountDirectQuote(host,items,delivery,address,date)};}
  else if(dateAnchor&&q.service==='express'){const note=document.createElement('small');note.dataset.urgentUpgrade='1';note.className='smart-eta-note';note.textContent='Proses segera dipilih secara automatik berdasarkan jadual tempahan.';dateAnchor.after(note);}
  root?.querySelectorAll('.checkout-item').forEach((el,i)=>{const row=q.items?.[i];if(!row)return;put(el.querySelector('[data-smart-item-price]'),quoteMoney(Math.round(row.unitPrice*100)));put(el.querySelector('[data-smart-item-process]'),processText(row.process)+(row.catalogFixed?' · Harga katalog':''))});
  put(root?.querySelector('[data-smart-subtotal]')||null,quoteMoney(q.subtotalSen||0));put(root?.querySelector('[data-smart-total]')||null,quoteMoney(q.totalSen||0));put(document.querySelector('[data-smart-place-total]'),quoteMoney(q.totalSen||0));
 }).catch(()=>{if(directSlots.get(host)===request&&host.isConnected)host.innerHTML='<b>Anggaran jadual tempahan</b><p class="smart-eta-note">Harga dan anggaran sementara tidak tersedia. Sila semak semula sebelum meneruskan.</p>';});
}
export async function smartRequestId(payload:Record<string,unknown>){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload))))).map(x=>x.toString(16).padStart(2,'0')).join('');
 let old:{hash:string;id:string}|null=null;try{old=JSON.parse(sessionStorage.getItem('smart_direct_request')||'null')}catch{}
 if(!old||old.hash!==hash){old={hash,id:crypto.randomUUID()};sessionStorage.setItem('smart_direct_request',JSON.stringify(old))}
 return old.id;
}
