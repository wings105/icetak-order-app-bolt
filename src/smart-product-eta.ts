
import {supabase} from './appdeploy-client';
import './smart-product-eta.css';

type EtaItem={k?:string;product_type?:string;process?:string;review?:string;review_required?:boolean};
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
 const status=q.risk==='safe'?'Dijangka sempat':q.risk==='risk'?'Ada risiko sampai lewat':q.risk==='late'?'Dijangka tidak sempat':'Pilih tarikh untuk semak risiko';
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
