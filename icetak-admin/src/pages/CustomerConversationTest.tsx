import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import './CustomerConversationTest.css';

type Input={role:'customer'|'staff';text:string;ref?:string;choice?:string;sample?:boolean};
type Result={buttons?:boolean;action:string;text:string;reason:string;source:string;policy:string;faq?:{title:string;version:number;reference:string}};
type Entry={role:'customer'|'staff'|'assistant'|'notice';text:string;index:number;result?:Result};
type Session={transcript:Entry[];waitingForStaff:boolean;complete:boolean;remaining:number;policy:string};
function encode(file:File){
 return new Promise<string>((resolve,reject)=>{
   const reader=new FileReader();
   reader.onerror=()=>reject(Error('Fail tak dapat dibuka.'));
   reader.onload=()=>resolve(String(reader.result).split(',')[1]);
   reader.readAsDataURL(file);
 });
}
type Props={canUpload?:boolean;available?:boolean;onRead?:()=>void};
export default function CustomerConversationTest({canUpload,available,onRead}:Props){
 const [file,setFile]=useState<File>(),[notice,setNotice]=useState('');
 const picker=useRef<HTMLInputElement>(null);
 const remove=()=>{if(picker.current)picker.current.value='';setFile(undefined);};
 const [scenario,setScenario]=useState('');
 const [channel,setChannel]=useState('whatsapp'),[turns,setTurns]=useState<Input[]>([]);
 const [session,setSession]=useState<Session>(),[text,setText]=useState(''),[role,setRole]=useState<Input['role']>('customer');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),log=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight});},[session]);
 const reset=(next=channel)=>{
   if((file||turns.length)&&!window.confirm('Mulakan conversation baharu? Perbualan ujian ini akan dikosongkan.'))return;
   remove();setNotice('');setChannel(next);if(next!=='whatsapp')setScenario('');setTurns([]);setSession(undefined);setText('');setRole('customer');setError('');
 };
 const send=async(paid=false,choice='',label='')=>{
   if(lock.current||(!text.trim()&&!file&&!label)||(file&&(!paid||!canUpload||!available||role!=='customer'||session?.waitingForStaff))||session?.complete||session?.remaining===0)return;
   lock.current=true;setBusy(true);setError('');
   const turn:Input=label?{role:'customer',text:label,...(choice?{choice}:{sample:true})}:{role,text:text.trim()};
   setNotice('');
   try{
     if(file){
       const result=await supabase.functions.invoke('customer-agent',{body:{action:'analyse_media',payload:{
         confirm_cost:true,caption:turn.text,data:await encode(file),mime:file.type}}});
       if(result.error||!result.data?.ok||!result.data.ref)throw Error(result.data?.error||'Bacaan gagal. Semak had dan akses OpenAI.');
       turn.ref=result.data.ref;
       setNotice(result.data.cached?'Bacaan terdahulu digunakan. Tiada panggilan baharu.':'Bacaan Vision direkod. Semak fail asal untuk ejaan dan ukuran.');
       onRead?.();
     }
     const next=[...turns,turn];
     const {data,error:problem}=await supabase.functions.invoke('customer-agent',{body:{action:'conversation',payload:{channel,turns:next,...(scenario?{scenario}:{})}}});
     if(problem||!data?.ok)throw Error(data?.error||'Ujian gagal. Mesej belum dimasukkan. Cuba lagi.');
     remove();setSession(data.session);setTurns(next);setText('');setRole('customer');
   }catch(e){setError((e as Error).message);}
   finally{lock.current=false;setBusy(false);window.setTimeout(()=>input.current?.focus(),0);}
 };
 const done=session?.complete||session?.remaining===0;
 return <section className="ca-conversation">
   <div className="ca-row"><h3>Uji conversation penuh</h3><span className="ca-pill">Simulasi</span></div>
   <p>Jadi customer dan sambung chat sampai confirmation. Guna SOP, FAQ dan katalog semasa. Teks tanpa GPT. Tiada mesej kepada pelanggan atau order sebenar.</p>
   <div className="ca-row">
     <label>Saluran ujian<select value={channel} disabled={busy} onChange={e=>reset(e.target.value)}>
       <option value="whatsapp">WhatsApp</option><option value="shopee">Shopee</option>
     </select></label>
     <button disabled={busy||(!turns.length&&!file)} onClick={()=>reset()}>Conversation baharu</button>
   </div>
   {channel==='whatsapp'&&<label>Profil ujian WhatsApp<select value={scenario} disabled={busy||!!turns.length} onChange={e=>setScenario(e.target.value)}>
    <option value="">SOP biasa</option><option value="trusted">Pickup dipercayai</option><option value="regular">Pelanggan biasa</option>
    <option value="prepaid">Prepaid sahaja</option><option value="manual">Staf sahaja</option>
   </select></label>}
   {scenario&&<p>Profil rekaan · edible 6 inci bulat · 4 pickup · had contoh RM100. Cuba “nak repeat macam biasa” atau “nak acrylic A6 gold 1 pc nama "Aina" pickup” dan beri tarikh. Tiada order atau caj untuk gambar contoh.</p>}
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
   {scenario&&!session?.waitingForStaff&&!session?.complete&&session?.remaining!==0&&<div className="ca-row">
     {session?.transcript.slice(-1)[0]?.result?.buttons&&[['ok','Betul'],['edit','Ubah'],['staff','Tanya admin']].map(([cmd,label])=>
       <button key={cmd} disabled={busy||!!file||!!text} onClick={()=>void send(false,cmd,label)}>{label}</button>)}
     <button disabled={busy||!!file||!!text} onClick={()=>void send(false,'','Gambar contoh')}>Gambar contoh (percuma)</button>
   </div>}
   {done?<p role="status">{session?.complete&&scenario?'Simulasi selesai. Tiada mesej, order atau bayaran sebenar.':session?.complete?'Simulasi sampai ke langkah draf order. Staf masih perlu semak sebelum order sebenar.':'Had 20 mesej dicapai. Mulakan conversation baharu untuk ujian seterusnya.'}</p>:
   <form onSubmit={e=>{e.preventDefault();void send();}}>
     <label>Hantar sebagai<select disabled={busy} value={role} onChange={e=>setRole(e.target.value as Input['role'])}>
       <option value="customer">Customer</option>
       {session?.waitingForStaff&&<option value="staff">Balasan staf</option>}
     </select></label>
     <label>Mesej ujian<textarea ref={input} rows={3} maxLength={800} disabled={busy} value={text}
       placeholder="Contoh — nak edible 5 inci bulat"
       onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(!file&&e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/></label>
     {canUpload&&role==='customer'&&!session?.waitingForStaff&&<div className="ca-vision">
       <label>Fail ujian · JPG, PNG atau PDF sehingga 3 halaman · 2 MB
         <input type="file" ref={picker} accept="image/jpeg,image/png,application/pdf" disabled={busy||!available}
           onChange={e=>{
             const f=e.target.files?.[0];setNotice('');setError('');
             if(f&&(f.size>2*1024*1024||!f.size||!['image/jpeg','image/png','application/pdf'].includes(f.type))){
               remove();setError('Pilih JPG, PNG atau PDF yang sah sehingga 2 MB.');return;
             }
             setFile(f);
           }}/>
       </label>
       {!available?<p>Bacaan fail dimatikan. Semak had dan OpenAI Control.</p>:
        <small>Guna fail contoh tanpa data peribadi. Hanya butang Vision menghantar fail kepada OpenAI, walaupun Auto OFF. Ujian boleh dicaj.</small>}
       {file&&<button type="button" disabled={busy} onClick={remove}>Buang fail</button>}
     </div>}
     <div className="ca-row">{file?<button className="ca-main" disabled={busy||!available} type="button" onClick={()=>void send(true)}>{busy?'Menyemak…':'Hantar ujian & baca dengan Vision (bercaj)'}</button>:
       <button className="ca-main" disabled={busy||!text.trim()} type="submit">{busy?'Menyemak…':'Hantar mesej ujian'}</button>}
       <small>{session?session.remaining:20} mesej berbaki{!file&&' · Enter untuk hantar, Shift+Enter untuk baris baharu'}</small></div>
   </form>}
   {notice&&<p role="status">{notice}</p>}
   {error&&<p role="alert">{error}</p>}
   <small>Muat semula untuk kosongkan chat ujian. Ringkasan fail boleh diguna semula oleh akaun sama selama 24 jam. Audio perlu staf.</small>
 </section>;
}
