// Pure quote calculator. Inputs must be resolved by trusted backend; no client prices.
// Not wired to checkout, payment, or ClickUp yet.
export function smartOrderSchedule(input) {
  const {at, requiredDate=null, delivery, region, reviewRequired=false, approvedAt=null, load='normal', holidays=[], courierClosedDates=[], items, shippingFeeSen=0, transitDays=null}=input;
  if(!['pickup','spx','jnt','ninja'].includes(delivery))throw Error('invalid_delivery');
  if(delivery!=='pickup'&&!['west','east','unknown'].includes(region))throw Error('invalid_region');
  if(!['normal','busy','peak'].includes(load))throw Error('invalid_load');
  if(!Array.isArray(items)||!items.length||items.some(i=>!Number.isSafeInteger(i.qty)||i.qty<1||!Number.isSafeInteger(i.standardSen)||!Number.isSafeInteger(i.expressSen)||i.standardSen<0||i.expressSen<i.standardSen))throw Error('invalid_server_price_profile');
  if(!Number.isSafeInteger(shippingFeeSen)||shippingFeeSen<0||(delivery==='pickup'&&shippingFeeSen!==0))throw Error('invalid_shipping_fee');
  const parseDay=d=>{if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error('invalid_date');const v=new Date(d+'T12:00:00Z');if(!Number.isFinite(v.getTime())||v.toISOString().slice(0,10)!==d)throw Error('invalid_date');return v};
  const add=(d,n)=>{const v=parseDay(d);v.setUTCDate(v.getUTCDate()+n);return v.toISOString().slice(0,10)};
  const parts=t=>{if(typeof t!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(t)||!Number.isFinite(Date.parse(t)))throw Error('invalid_timestamp');const v=new Date(Date.parse(t)+8*3600000);return {day:v.toISOString().slice(0,10),hour:v.getUTCHours()}};
  const when=parts(at);
  if(approvedAt&&(!reviewRequired||Date.parse(approvedAt)<Date.parse(at)))throw Error('invalid_approval');
  const effective=approvedAt?parts(approvedAt):when;
  for(const d of [...holidays,...courierClosedDates])parseDay(d);
  if(requiredDate!==null){parseDay(requiredDate);if(requiredDate<when.day||requiredDate>add(when.day,365))throw Error('required_date_out_of_range')}
  const closed=new Set(holidays),courierClosed=new Set(courierClosedDates);
  const shopOpen=d=>parseDay(d).getUTCDay()!==5&&!closed.has(d);
  const dispatchOpen=d=>shopOpen(d)&&(delivery==='pickup'||!courierClosed.has(d));
  const nextOpen=(d,open)=>{for(let i=0;i<370;i++,d=add(d,1))if(open(d))return d;throw Error('no_open_day')};
  const step=(d,n,open)=>{d=nextOpen(d,open);for(let i=0;i<n;i++)d=nextOpen(add(d,1),open);return d};
  const base=nextOpen(effective.hour>=12?add(effective.day,1):effective.day,shopOpen);
  const extra={normal:0,busy:1,peak:2}[load],waitingReview=reviewRequired&&!approvedAt;
  if(transitDays!==null&&(!Array.isArray(transitDays)||transitDays.length!==2||transitDays.some(x=>!Number.isInteger(x)||x<1||x>60)||transitDays[0]>transitDays[1]))throw Error('invalid_transit_days');
  const transit=delivery==='pickup'?[0,0]:region==='unknown'?null:transitDays||(region==='west'?(delivery==='jnt'?[1,2]:[1,3]):[5,10]);
  const build=service=>{
    const urgent=service==='express',start=step(base,(urgent?0:2)+(urgent&&delivery!=='pickup'&&load==='busy'&&!waitingReview?0:extra),shopOpen),end=step(base,(urgent?1:3)+extra+(waitingReview?1:0),shopOpen);
    const dispatchStart=nextOpen(start,dispatchOpen),dispatchEnd=nextOpen(end,dispatchOpen);
    const arrivalStart=transit?add(dispatchStart,transit[0]):null,arrivalEnd=transit?add(dispatchEnd,transit[1]):null;
    const subtotalSen=items.reduce((n,i)=>n+i.qty*(urgent?i.expressSen:i.standardSen),0);
    if(!Number.isSafeInteger(subtotalSen+shippingFeeSen))throw Error('invalid_total');
    const risk=!requiredDate?'no_deadline':delivery==='pickup'&&!shopOpen(requiredDate)?'closed':!transit?'unknown':arrivalEnd<=requiredDate?'safe':arrivalStart<=requiredDate?'risk':'late';
    return {service,dispatchStart,dispatchEnd,arrivalStart,arrivalEnd,risk,subtotalSen,totalSen:subtotalSen+shippingFeeSen,productionDueDate:delivery==='pickup'&&requiredDate&&risk==='safe'?requiredDate:dispatchStart};
  };
  const standard=build('standard'),express=build('express');
  const selected=!requiredDate||['safe','closed','unknown'].includes(standard.risk)?standard:express;
  return {asOf:at,requiredDate,delivery,region:delivery==='pickup'?null:region,waitingReview,load,standard,express,selected,canConfirm:!['late','closed','unknown'].includes(selected.risk)&&transit!==null,requiresRiskAcknowledgement:selected.risk==='risk',sameDayTarget:selected.service==='express'&&selected.dispatchStart===when.day&&!waitingReview,transitDays:transit};
}
