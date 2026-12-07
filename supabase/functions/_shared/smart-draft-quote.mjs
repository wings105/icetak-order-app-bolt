import { smartOrderSchedule } from './smart-order-scheduling.mjs';
const prices={'A7 Mini':[1200,1500],'A6 Standard':[2000,2500],'A5 Large':[3500,4000]};
const kinds=['acrylic','mirror','edible','wafer','burnaway','printed'];
const sizes={acrylic:Object.keys(prices),mirror:Object.keys(prices),printed:['1 pc'],edible:['3 inch','3.5 inch','4 inch','4.5 inch','5 inch','5.5 inch','6 inch','6.5 inch','7 inch','7.5 inch','A6','A5','A4','Cupcake'],wafer:['3 inch','3.5 inch','4 inch','4.5 inch','5 inch','5.5 inch','6 inch','6.5 inch','7 inch','7.5 inch','8 inch','A6','A5','A4']};
export const eligibleAllProductItem=i=>{const k=i.k||i.product_type;if(!kinds.includes(k)||i.is_custom_item||i.customization?.manual_custom_item||i.product_id||i.product_variant_id||i.catalog_slug||i.catalogSlug||(i.seller_deal_price!=null&&i.seller_deal_price!=='')||!Number.isSafeInteger(Number(i.qty))||Number(i.qty)<1||Number(i.qty)>9999)return false;if(k==='burnaway'){const l=i.customization?.layers;return !!l&&sizes.edible.slice(0,10).includes(l.edible?.size)&&sizes.wafer.slice(0,11).includes(l.wafer?.size)&&['Round / Bulat','Square / Petak','Love Shape / Hati'].includes(i.customization?.shape||i.style)}return sizes[k]?.includes(i.size)};
const courierFee={spx:450,jnt:590,ninja:690};
const text=v=>String(v??'').trim();
export function isPublishedCheckoutDraft(d) {
 return !!d?.admin_approved_at && (
  d.status==='ready_customer' ||
  (d.status==='pending_admin' && d.customer_status==='ready')
 );
}
export function eligibleSmartDraft(d) {
 const w=d?.working_draft||{}, items=w.items;
 return d?.payment_required===true && d.payment_mode==='prepaid' && d.payment_status==='unpaid' && d.source_type!=='qrpay_payment' && !d.order_id && isPublishedCheckoutDraft(d) && ['ready','not_sent'].includes(d.customer_status) && w.smart_scheduling_mode==='auto' && !w.combine_with_order_id && ['spx','jnt','ninja'].includes(w.delivery) && Array.isArray(items) && items.length>0 && items.every(eligibleAllProductItem);
}
export function smartRegion(customer) {
 const state=text(customer?.state).toLowerCase().replace(/[^a-z]/g,'');
 const postcode=text(customer?.postcode);
 if(!/^\d{5}$/.test(postcode))return 'unknown';
 if(/sabah|sarawak|labuan/.test(state))return 'east';
 if(/^(kelantan|terengganu|pahang|johor|kedah|perlis|perak|selangor|melaka|malacca|negerisembilan|pulaupinang|penang|kualalumpur|wpkualalumpur|wilayahpersekutuankualalumpur|putrajaya|wpputrajaya|wilayahpersekutuanputrajaya)$/.test(state))return Number(postcode)>=87000?'unknown':'west';
 return 'unknown';
}
export function buildSmartQuote(d,{at,requiredDate,delivery,customer,holidays=[],load='normal',transitDays=null}) {
 if(!eligibleSmartDraft(d))throw Error('smart_ineligible_draft');
 if(!Object.hasOwn(courierFee,delivery))throw Error('smart_invalid_delivery');
 const w=d.working_draft;
 return smartOrderSchedule({at,requiredDate,delivery,region:smartRegion(customer),reviewRequired:w.items.some(i=>i.review==='Need Review'||i.review_required===true),load,holidays,transitDays,items:w.items.map(i=>({qty:Number(i.qty),standardSen:prices[i.size][0],expressSen:prices[i.size][1]})),shippingFeeSen:w.free_shipping===true?0:courierFee[delivery]});
}
export function quoteFingerprint(quote,version,total) {
 const s=quote.selected;
 return JSON.stringify([version,quote.requiredDate,quote.delivery,quote.region,quote.waitingReview,quote.load,s.service,s.dispatchStart,s.dispatchEnd,s.arrivalStart,s.arrivalEnd,s.risk,total,quote.itemPlans?.map(p=>[p.kind,p.process,p.unitPrice,p.qty,p.load,p.selected.dispatchStart,p.selected.dispatchEnd,p.selected.arrivalStart,p.selected.arrivalEnd])||null]);
}
export const processLabel=s=>s==='express'?'Proses Segera (Urgent)':'Proses Biasa (Pre-order)';

export function recalculateLockedSchedule(locked,at,reviewRequired,approvedAt=null) {
 if(!locked?.selected||!['standard','express'].includes(locked.selected.service)||!['spx','jnt','ninja'].includes(locked.delivery)||!['west','east'].includes(locked.region))return null;
 if(typeof at!=='string'||!Number.isFinite(Date.parse(at)))return null;
 const today=new Date(Date.parse(at)+8*3600000).toISOString().slice(0,10),need=locked.requiredDate;
 const q=smartOrderSchedule({at,requiredDate:need&&need>=today?need:null,delivery:locked.delivery,region:locked.region,load:locked.load,holidays:locked.holidays||[],courierClosedDates:locked.courierClosedDates||[],transitDays:locked.transitDays,reviewRequired,approvedAt,items:[{qty:1,standardSen:0,expressSen:0}]});
 const next=q[locked.selected.service],selected={...next,subtotalSen:locked.selected.subtotalSen,totalSen:locked.selected.totalSen,risk:need&&need<today?'late':next.risk};
 return {...locked,actualPaymentAt:at,requiredDate:need,waitingReview:q.waitingReview,selected};
}
