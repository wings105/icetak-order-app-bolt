import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import './CustomerConversationTest.css';

type Input={role:'customer'|'staff';text:string};
type Result={action:string;text:string;reason:string;source:string;policy:string;faq?:{title:string;version:number;reference:string}};
type Entry={role:'customer'|'staff'|'assistant'|'notice';text:string;index:number;result?:Result};
type Session={transcript:Entry[];waitingForStaff:boolean;complete:boolean;remaining:number;policy:string};
export default function CustomerConversationTest(){
 const [channel,setChannel]=useState('whatsapp'),[turns,setTurns]=useState<Input[]>([]);
 const [session,setSession]=useState<Session>(),[text,setText]=useState(''),[role,setRole]=useState<Input['role']>('customer');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),log=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight});},[session]);
 const reset=(next=channel)=>{
   if(turns.length&&!window.confirm('Mulakan conversation baharu? Perbualan ujian ini akan dikosongkan.'))return;
   setChannel(next);setTurns([]);setSession(undefined);setText('');setRole('customer');setError('');
 };
 const send=async()=>{
   if(lock.current||!text.trim()||session?.complete||session?.remaining===0)return;
   lock.current=true;setBusy(true);setError('');
   const next=[...turns,{role,text:text.trim()}];
   try{
     const {data,error:problem}=await supabase.functions.invoke('customer-agent',{body:{action:'conversation',payload:{channel,turns:next}}});
     if(problem||!data?.ok)throw Error(data?.error||'Ujian gagal. Mesej belum dimasukkan. Cuba lagi.');
     setSession(data.session);setTurns(next);setText('');setRole('customer');
   }catch(e){setError((e as Error).message);}
   finally{lock.current=false;setBusy(false);window.setTimeout(()=>input.current?.focus(),0);}
 };
 const done=session?.complete||session?.remaining===0;
 return <section className="ca-conversation">
   <div className="ca-row"><h3>Uji conversation penuh</h3><span className="ca-pill">Simulasi</span></div>
   <p>Jadi customer dan sambung chat sampai confirmation. Guna SOP, FAQ dan katalog semasa. Tiada panggilan GPT, mesej dihantar, bayaran atau order sebenar.</p>
   <div className="ca-row">
     <label>Saluran ujian<select value={channel} disabled={busy} onChange={e=>reset(e.target.value)}>
       <option value="whatsapp">WhatsApp</option><option value="shopee">Shopee</option>
     </select></label>
     <button disabled={busy||!turns.length} onClick={()=>reset()}>Conversation baharu</button>
   </div>
   {!turns.length&&<div className="ca-row ca-examples"><span>Cuba mula dengan</span>
     {['Nak order edible','Nak order acrylic','Nak order printed topper'].map(q=><button key={q} disabled={busy} onClick={()=>{setText(q);input.current?.focus();}}>{q}</button>)}
   </div>}
   <div className="ca-chatlog" ref={log} role="log" aria-label="Conversation ujian" aria-live="polite" aria-busy={busy}>
     {!session&&<p className="ca-chat-empty">Taip mesej pertama sebagai customer.</p>}
     {session?.transcript.map((entry,i)=><div key={i} className={'ca-bubble ca-bubble-'+entry.role}>
       <small>{entry.role==='customer'?'Customer':entry.role==='staff'?'Staf · balasan manual dalam simulasi':entry.role==='assistant'?'Admin Pelanggan':'Status simulasi'}</small>
       <div>{entry.text}</div>
       {entry.role==='notice'&&entry.result?.action==='staff'&&entry.result.text&&<div className="ca-staff-suggestion"><small>Cadangan untuk staf</small>{entry.result.text}</div>}
       {entry.result&&<details><summary>Sumber jawapan</summary>
         <p>{entry.result.source} · {entry.result.policy}</p>
         {entry.result.reason&&<p>{entry.result.reason}</p>}
         {entry.result.faq&&<p>{entry.result.faq.title} · v{entry.result.faq.version}<br/>{entry.result.faq.reference}</p>}
       </details>}
     </div>)}
     {busy&&<p role="status">Admin sedang menyemak…</p>}
   </div>
   {session?.waitingForStaff&&<p className="ca-chat-handoff">Kes ini perlu staf. Pilih Balasan staf untuk menyambung sebagai staf. Teks ini hanya digunakan dalam sesi ujian.</p>}
   {done?<p role="status">{session?.complete?'Simulasi sampai ke langkah draf order. Staf masih perlu semak sebelum order sebenar.':'Had 20 mesej dicapai. Mulakan conversation baharu untuk ujian seterusnya.'}</p>:
   <form onSubmit={e=>{e.preventDefault();void send();}}>
     <label>Hantar sebagai<select disabled={busy} value={role} onChange={e=>setRole(e.target.value as Input['role'])}>
       <option value="customer">Customer</option>
       {session?.waitingForStaff&&<option value="staff">Balasan staf</option>}
     </select></label>
     <label>Mesej ujian<textarea ref={input} rows={3} maxLength={800} disabled={busy} value={text}
       placeholder="Contoh — nak edible 5 inci bulat"
       onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/></label>
     <div className="ca-row"><button className="ca-main" disabled={busy||!text.trim()} type="submit">{busy?'Menyemak…':'Hantar mesej ujian'}</button>
       <small>{session?session.remaining:20} mesej berbaki · Enter untuk hantar, Shift+Enter untuk baris baharu</small></div>
   </form>}
   {error&&<p role="alert">{error}</p>}
   <small>Sesi ini disimpan dalam halaman ini sahaja. Muat semula atau keluar halaman akan mengosongkannya. Ujian teks sahaja, fail gambar dan audio belum disokong.</small>
 </section>;
}
