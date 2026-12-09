import {useEffect,useState} from 'react';

export type ReviewCard={stage:string;production_stage?:string;approved?:boolean;review_required?:boolean;sent?:boolean;pending_sync?:boolean};
type Channel={expires_at:string|null;available:boolean};
const env=import.meta.env;
const base=env.VITE_SUPABASE_URL||env.SUPABASE_URL||'';
const endpoint=base+'/functions/v1/acrylic-customer-review';
export const reviewLogin='/?admin=v2&view=acrylic-production';

export function useAcrylicReviewCards(refresh:number) {
 const [cards,setCards]=useState<Record<string,ReviewCard>>({});
 useEffect(()=>{
  if(!base)return;
  const controller=new AbortController();
  void fetch(endpoint,{signal:controller.signal,credentials:'omit',cache:'no-store'}).then(async response=>{
   if(response.ok && !controller.signal.aborted){const data=await response.json();if(!controller.signal.aborted&&data.ok)setCards(data.cards);}
  }).catch(()=>{});
  return()=>controller.abort();
 },[refresh]);
 return cards;
}

export function ApprovedBadge({card}:{card?:ReviewCard}) {
 return card?.approved?<span className="acp-approved">✓ Approved</span>:null;
}

async function request(input:Record<string,unknown>){
 const {supabase}=await import('../lib/supabase');
 const {data:{session}}=await supabase.auth.getSession();
 if(!session)throw Error('LOGIN_REQUIRED');
 const response=await fetch(endpoint,{method:'POST',headers:{authorization:'Bearer '+session.access_token,'content-type':'application/json'},
  body:JSON.stringify(input),signal:AbortSignal.timeout(100000),credentials:'omit'});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data?.ok)throw Error(data?.error||'Sambungan review terganggu.');
 return data;
}

function countdown(channel:Channel|undefined,now:number) {
 if(!channel)return 'Tiada chat dipautkan';
 const ms=Date.parse(channel.expires_at||'')-now;
 if(!(ms>0))return '24H Closed';
 const total=Math.floor(ms/60000);
 return Math.floor(total/60)+'j '+String(total%60).padStart(2,'0')+'m';
}

export default function AcrylicCustomerReview({card,taskId,image,version,sourceAttachment,canUseImage=true,defaultOpen=false,onChanged}:{
 card?:ReviewCard;taskId:string;image?:string;version?:string|null;sourceAttachment?:string;canUseImage?:boolean;defaultOpen?:boolean;onChanged:()=>void;
}) {
 const [open,setOpen]=useState(defaultOpen),[now,setNow]=useState(Date.now()),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState('');
 const [channels,setChannels]=useState<Record<string,Channel>|null>(null);
 const eligible=Boolean(card&&!card.approved&&card.stage!=='cake topper - printing'&&(image||card.pending_sync));
 useEffect(()=>{
  if(!open||!eligible||card?.pending_sync)return;
  let active=true;
  setChannels(null);setError('');
  void request({action:'channels',task_id:taskId}).then(data=>{if(active)setChannels(data.channels);})
   .catch(e=>{if(active)setError(e.message);});
  const timer=window.setInterval(()=>setNow(Date.now()),1000);
  return()=>{active=false;window.clearInterval(timer);};
 },[open,eligible,taskId,card?.pending_sync]);
 if(!card||!eligible)return null;
 const pending=Boolean(card.pending_sync);
 async function submit(channel?:string){
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{
   const data=await request({action:channel?'send':'sync',task_id:taskId,channel,image_url:image,version_id:version,source_attachment_id:sourceAttachment});
   setMessage(data.message||'Review dihantar. Stage ClickUp disahkan sebagai Review by customer.');
   onChanged();
  }catch(e){setError(e instanceof Error?e.message:'Penghantaran tidak dapat disahkan.');}
  finally{setBusy(false);}
 }
 return <details className="acp-customer-review" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>{pending?'Review dihantar · stage belum disahkan':card.sent?'Review telah dihantar' :card.review_required?'Perlu review · Hantar review':'Hantar review kepada customer'}</summary>
  {open&&<div className="acp-customer-review-body">
   {error==='LOGIN_REQUIRED'?<a href={reviewLogin}>Log masuk admin untuk hantar review</a>:error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
   {pending?<button type="button" disabled={busy} onClick={()=>void submit()}>Sambung kemas kini stage</button>:
    (['shopee','whatsapp'] as const).map(channel=>{
     const detail=channels?.[channel],enabled=detail?.available&&Date.parse(detail.expires_at||'')>now;
     return <div className="acp-review-channel" key={channel}>
      <button type="button" className="acp-review-send" data-channel={channel} disabled={busy||!enabled||!image||!canUseImage}
       onClick={()=>void submit(channel)}>Hantar review ke {channel==='shopee'?'ShopeeChat':'WhatsApp'}</button>
      <small>{channels?countdown(detail,now):error?'Status chat tidak tersedia':'Semak status chat…'}{detail&&!detail.available?' · Tidak tersedia':''}</small>
     </div>;
    })}
  </div>}
 </details>;
}
