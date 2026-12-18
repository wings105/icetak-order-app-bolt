import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import './StaffQueue.css';

type Case={job_id:string;conversation_id:string;channel:string;opened_at:string;display_name:string;reason:string;question:string;paused:boolean;
 ack_status:string;acknowledgement?:string;receipt?:string};
export const ackLabel:Record<string,string>={
 draft:'Draft · tiada penghantaran',silent:'Tiada mesej menunggu',blocked:'Penghantaran disekat · semak chat',
 sending:'Semak resit dahulu · jangan hantar semula',uncertain:'Resit belum pasti · semak chat dahulu',
 accepted:'Mesej menunggu diterima penyedia',cooldown:'Tiada ulangan dalam 24 jam'
};
export default function StaffQueue(){
 const [count,setCount]=useState(0),[rows,setRows]=useState<Case[]>([]),[open,setOpen]=useState(false);
 const [offset,setOffset]=useState(0),[canAct,setCanAct]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const seq=useRef(0);
 const load=useCallback(async()=>{
   const id=++seq.current;
   try{
     const {data,error}=await supabase.functions.invoke('customer-agent',{body:{action:open?'waiting':'alerts',payload:{offset}}});
     if(id!==seq.current)return;
     if(error||!data?.ok||!Number.isInteger(data.data?.total))throw Error();
     setError('');setCount(data.data.total);setCanAct(data.takeover);
     if(open){
       if(offset>0&&offset>=data.data.total)setOffset(0);
       setRows(data.data.rows||[]);
     }
   }catch{if(id===seq.current)setError('Tak dapat semak giliran staf.');}
 },[open,offset]);
 useEffect(()=>{
   const tick=()=>{if(!document.hidden)void load();};
   tick();const timer=window.setInterval(tick,30000);
   document.addEventListener('visibilitychange',tick);window.addEventListener('agent-queue',tick);
   return()=>{++seq.current;window.clearInterval(timer);document.removeEventListener('visibilitychange',tick);window.removeEventListener('agent-queue',tick);};
 },[load]);
 const resolve=async(item:Case)=>{
   if(!window.confirm(item.paused?'Dah semak dan balas pelanggan? Tutup kes dan sambung agent untuk mesej baharu.':'Tandakan kes ini selesai selepas semakan?'))return;
   setBusy(true);setNotice('');
   try{
     const {data,error}=await supabase.functions.invoke('customer-agent',{body:{action:'pause',payload:{conversation_id:item.conversation_id,job_id:item.job_id,paused:false}}});
     if(error||!data?.ok||data.data?.error)throw Error(data?.data?.error==='IN_FLIGHT'?'Penghantaran masih diproses. Semak resit dahulu.':'Kes berubah atau sambungan terganggu. Semak semula.');
     window.dispatchEvent(new Event('agent-queue'));
   }catch(e){setNotice((e as Error).message);void load();}
   finally{setBusy(false);}
 };
 if(!count&&!error)return null;
 return <aside className="staff-queue" aria-label="Giliran staf">
   <div className="sq-row"><strong role="status">{count>0?count+' chat perlu staf':'Giliran staf'}</strong>
     {error&&<span role="alert">{error}</span>}
     <button type="button" aria-expanded={open} onClick={()=>{setOffset(0);setOpen(!open);setNotice('');}}>{open?'Tutup':'Semak chat'}</button>
     {error&&<button onClick={()=>void load()}>Cuba lagi</button>}</div>
   {open&&<div className="sq-list">
     {notice&&<p role="alert">{notice}</p>}
     {rows.map(item=><article key={item.job_id}>
       <div className="sq-row"><b>{item.display_name}</b><span>{item.channel==='whatsapp'?'WhatsApp':'Shopee'} · {new Date(item.opened_at).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'})}</span>{item.paused&&<b>Agent dijeda</b>}</div>
       <p>{item.question}</p>
       <small>{item.reason} · {ackLabel[item.ack_status]||'Semak chat'}</small>
       <div className="sq-row"><a href={'/inbox/?conversation='+encodeURIComponent(item.conversation_id)} target="_blank" rel="noreferrer">Buka chat ↗</a>
        {canAct&&<button type="button" disabled={busy} onClick={()=>void resolve(item)}>{item.paused?'Selesai & sambung agent':'Tandakan selesai'}</button>}</div>
     </article>)}
     {offset>0&&<button onClick={()=>setOffset(offset-30)}>Sebelum</button>}
     {count>offset+30&&<button onClick={()=>setOffset(offset+30)}>Seterusnya</button>}
   </div>}
 </aside>;
}
