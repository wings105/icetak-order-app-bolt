import {useState} from 'react';
import {inboxClickUp,type ClickUpResult} from '../lib/inboxClickUp';
import {useMediaUrl} from '../lib/mediaProxy';
import type {Conversation} from '../types';
import {InboxClickUpArtwork} from './InboxClickUpArtwork';

type Item={id:string;title:string;size:string;style:string;color:string;sku:string;quantity:number;wording:string;files:number;preview:boolean};
type Unit={wording:string;size:string;color:string};
type Brief=Unit&{at:string;ready:boolean;changes:boolean;state:string;notes:string;missing:string[];images:number;units:Unit[]};
type Task={id:string;itemId?:string;status:string;stage:string;review:string;fresh:boolean;seen:string;
 reviewChannel:string;reviewAt:string;preview:boolean;custom:string;confirmed:boolean|null;brief:Brief|null;conflict:boolean;multi:boolean};
type Choice={ref:string;kind:string;at:string;status:string};
type Order=Choice&{summaryId?:string;payment:string;delivery:string;fulfillment:string;shipping:string;courier:string;
 tracking:string;due:string;items:Item[];tasks:Task[]};
type Media={id:string;kind:string;reading?:string;linked:boolean;at:string};
export type Evidence={match:string;order?:Order;product?:{id:string;messageId:string;label:string;at:string};choices:Choice[];reason:string;missing:string[];decision:string;
 drafts?:{state:string;payment:string;at:string}[];history?:{pickups:number;total:number;last:{product:string;size:string;style:string}[]};
 media:Media[];checkedAt:string;review:boolean;privateMedia?:boolean};
const stamp=(s:string)=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur',
 day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
const join=(...values:(string|undefined|false)[])=>values.filter(Boolean).join(' · ');
const shop=(c:Choice)=>c.kind==='shopee'?'Shopee':'DecoCake';

function Thumbnail({url}:{url:string}){
 const {objectUrl,loading}=useMediaUrl(url);
 return objectUrl?<a href={objectUrl} target="_blank" rel="noreferrer"><img src={objectUrl} alt="Gambar pelanggan" /></a>:
   <small>{loading?'Memuatkan…':'Semak gambar asal'}</small>;
}
function Artwork({conversationId,summary,task}:{conversationId:string;summary:string;task:string}){
 const [data,setData]=useState<ClickUpResult>(),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function read(){
   if(busy)return;
   setBusy(true);setError(false);
   try{setData(await inboxClickUp({action:'options',conversation_id:conversationId,summary_id:summary,task_id:task}));}
   catch{setError(true);}
   finally{setBusy(false);}
 }
 return <div>{data?<InboxClickUpArtwork options={data}/>:<button disabled={busy} onClick={()=>void read()}>
   {busy?'Membaca ClickUp…':error?'Cuba lagi · lampiran ClickUp':'Lihat lampiran ClickUp'}</button>}
   {error&&<small> Lampiran belum dapat disemak. Buka task asal.</small>}</div>;
}

export function AgentReferences({e,conversation,busy,pick,jump}:{e:Evidence;conversation:Conversation;busy:boolean;
 pick:(reference:string)=>void;jump?:(id:string)=>void}){
 const o=e.order,p=e.product;
 return <div className="ad-evidence" aria-label="Rujukan draf">
   <div className="ad-title"><b>{o?shop(o)+' · '+o.ref:p?'Produk Shopee':'Padanan order'}</b><small>Semakan {stamp(e.checkedAt)} MYT</small></div>
   <p>{e.reason}</p>
   {p&&<section>
     <b>Kad pelanggan · {p.label}</b>
     <small>ID produk {p.id} · {stamp(p.at)} MYT</small>
     {jump&&conversation.messages.some(m=>m.id===p.messageId&&m.direction==='inbound')&&
       <button onClick={()=>jump(p.messageId)}>Lihat kad produk</button>}
   </section>}
   {e.review&&<p className="ad-warn">Review design aktif. Semak jawapan pelanggan di aliran review.</p>}
   {e.drafts?.map((d,n)=><p key={n}>Draf order · {join(d.state,d.payment,stamp(d.at))}</p>)}
   {e.history&&<details><summary>Sejarah · Pickup {e.history.pickups} daripada {e.history.total} order siap dalam 90 hari</summary>
     {e.history.last.map((v,n)=><p key={n}>Order siap terakhir · {join(v.product,v.size,v.style)}</p>)}</details>}
   {(e.choices.length>1||!o&&e.choices.length===1)&&!e.review&&<div>
    <b>Pilih order untuk draf ini</b><small> Pilihan akan jana semula tanpa hantar.</small>
    <div className="ad-choices">{e.choices.map(c=><button key={c.kind+c.ref} disabled={busy||c.ref===o?.ref}
      aria-pressed={c.ref===o?.ref} onClick={()=>pick(c.ref)}>{shop(c)} · {c.ref}<small>{join(stamp(c.at),c.status)}</small></button>)}</div>
   </div>}
   {o&&<>
    <dl>
      <dt>Order</dt><dd>{join(stamp(o.at),o.status,o.payment&&'Bayaran '+o.payment)}</dd>
      <dt>Penghantaran</dt><dd>{join(o.delivery,o.fulfillment,o.shipping,o.courier,o.tracking)||'Belum direkod'}</dd>
      {o.due&&<><dt>{o.kind==='shopee'?'Had pos':'Tarikh perlu'}</dt><dd>{stamp(o.due)} MYT</dd></>}
    </dl>
    <div className="ad-grid">{o.items.map((i,n)=><section key={i.id}>
      <b>Item {n+1} · {i.title||i.sku||'Produk'} × {i.quantity}</b>
      <p>{join(i.style,i.size&&!i.style.includes(i.size)&&i.size,i.color&&!i.style.includes(i.color)&&i.color)}</p>
      {i.wording&&<p>Wording · {i.wording}</p>}
      <small>{join(i.sku,i.files>0&&i.files+' fail order',i.preview&&'Preview direkod')}</small>
    </section>)}</div>
   </>}
   {!!e.media.length&&<div><b>Lampiran chat · {e.media.length}</b>
     <div className="ad-images">{e.media.map(m=>{
       const message=conversation.messages.find(x=>x.id===m.id&&x.direction==='inbound');
       return <div key={m.id}>
        {!e.privateMedia&&m.kind==='image'&&message?.mediaUrl&&<Thumbnail url={message.mediaUrl}/>}
        <small>{join(stamp(m.at),m.kind==='image'?'Gambar':'Fail',m.linked?'Dipadankan':'Belum dipadankan')}</small>
        {m.reading&&<p>{m.reading}</p>}
        {message&&jump&&<button onClick={()=>jump(m.id)}>Lihat dalam chat</button>}
       </div>;
     })}</div>
   </div>}
   {o?.tasks.map(t=>{
    const b=t.brief,item=o.items.findIndex(i=>i.id===t.itemId);
    return <section key={t.id}>
      <div className="ad-title"><b>ClickUp {item>=0?'· Item '+(item+1):'· Semak item'}</b>
       {/^[a-z0-9_-]{3,36}$/i.test(t.id)&&<a target="_blank" rel="noreferrer" href={'https://app.clickup.com/t/'+t.id}>Buka task ↗</a>}</div>
      <p>{join(t.status,t.stage,t.review&&'Review '+t.review,t.reviewChannel,t.preview&&'Preview direkod')}</p>
      <small>{join('Sync '+stamp(t.seen),!t.fresh&&'Semak semula di ClickUp',t.confirmed===true&&'Detail ditanda Confirmed')}</small>
      {t.custom&&<p>Customize Name · {t.custom}</p>}
      {b?<div className="ad-brief">
       <b>AutoBrief · {b.ready?'Detail disahkan':'Perlu semak'}</b> <small>{join(b.state,stamp(b.at))}</small>
       {b.wording&&<p>Wording · {b.wording}</p>}
       {b.notes&&<p>Arahan · {b.notes}</p>}
       <p>{join(b.size,b.color,b.images+' lampiran dipadankan',b.changes&&'Perubahan dikesan')}</p>
       {b.units.map((u,k)=><p key={k}>Unit {k+1} · {join(u.wording,u.size,u.color)}</p>)}
       {!!b.missing.length&&<p>Semak · {b.missing.join(', ')}</p>}
      </div>:<p>AutoBrief belum dapat dipadankan.</p>}
      {o.summaryId&&!t.conflict&&<Artwork conversationId={conversation.id} summary={o.summaryId} task={t.id}/>}
    </section>;
   })}
   {!!e.missing.length&&<div className="ad-warn"><b>Perlu semak</b><ul>{e.missing.map(s=><li key={s}>{s}</li>)}</ul></div>}
   <p><b>Asas cadangan</b> · {e.decision}</p>
 </div>;
}
