import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import './CustomerConversationTest.css';

type Input={more?:boolean;role:'customer'|'staff';text:string;ref?:string;choice?:string;sample?:boolean};
type Wording={kind:'prompt'|'faq';original:string;answer:string;version:number;channels:string[];id?:string;sampleLinks?:string[]};
type Edit={index:number;target:Wording;value:string};
type Result={mayUseGPT?:boolean;ack?:string;wording?:Wording;buttons?:boolean;action:string;text:string;reason:string;source:string;policy:string;faq?:{title:string;version:number;reference:string}};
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
type Props={manage?:boolean;canUpload?:boolean;available?:boolean;onRead?:()=>void};
export default function CustomerConversationTest({manage,canUpload,available,onRead}:Props){
 const [file,setFile]=useState<File>(),[notice,setNotice]=useState('');
 const picker=useRef<HTMLInputElement>(null);
 const remove=()=>{if(picker.current)picker.current.value='';setFile(undefined);};
 const [scenario,setScenario]=useState('');
 const [channel,setChannel]=useState('whatsapp'),[turns,setTurns]=useState<Input[]>([]);
 const [session,setSession]=useState<Session>(),[text,setText]=useState(''),[role,setRole]=useState<Input['role']>('customer');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [edit,setEdit]=useState<Edit>(),[editError,setEditError]=useState('');
 const [savedAt,setSavedAt]=useState<number>();
 const editor=useRef<HTMLTextAreaElement>(null);
 const lock=useRef(false),log=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{
   if(savedAt!==undefined)log.current?.querySelector('[data-saved]')?.scrollIntoView?.({block:'nearest'});
   else log.current?.scrollTo({top:log.current.scrollHeight});
 },[session,savedAt]);
 useEffect(()=>{if(edit){editor.current?.focus();editor.current?.scrollIntoView?.({block:'nearest'});}},[edit?.index]);
 const sessionInput=(items:Input[])=>({channel,turns:items,...(scenario?{scenario}:{})});
 const apply=async(refresh=false)=>{
   if(lock.current||!manage||(!refresh&&!edit))return;
   lock.current=true;setBusy(true);setEditError('');setError('');setNotice('');
   const current=sessionInput(turns);
   try{
     const body=refresh?{action:'conversation',payload:current}:{action:'save_wording',payload:{
       session:current,edit:{index:edit!.index,kind:edit!.target.kind,id:edit!.target.id,version:edit!.target.version,
         original:edit!.target.original,before:edit!.target.answer,answer:edit!.value.trim()}
     }};
     const {data,error:problem}=await supabase.functions.invoke('customer-agent',{body});
     if(problem||!data?.ok)throw Error(data?.error||'Tak dapat sahkan perubahan. Muat semula sesi dan semak versi sebelum cuba lagi.');
     if(!refresh&&(!data.verified||!data.session)){
       setEditError('Versi '+data.saved+' disimpan tetapi paparan terkini belum disahkan. Muat semula sesi.');return;
     }
     setSession(data.session);setSavedAt(refresh?undefined:edit!.index);
     setEdit(undefined);
     setNotice(refresh?'Sesi dimuat semula dengan jawapan terkini.':'Ayat disimpan dan digunakan · v'+data.saved+'.');
   }catch(e){
     if(edit)setEditError((e as Error).message);else setError((e as Error).message);
   }finally{lock.current=false;setBusy(false);}
 };
 const reset=(next=channel)=>{
   if((file||turns.length)&&!window.confirm('Mulakan conversation baharu? Perbualan ujian ini akan dikosongkan.'))return;
   remove();setEdit(undefined);setSavedAt(undefined);setNotice('');setChannel(next);if(next!=='whatsapp')setScenario('');setTurns([]);setSession(undefined);setText('');setRole('customer');setError('');
 };
 const lines=text.split(/\r?\n/).map(t=>t.trim()).filter(Boolean);
 const allowGroup=role==='customer'&&!file&&!session?.waitingForStaff;
 const send=async(paid=false,choice='',label='',group=false)=>{
   if(group&&(!allowGroup||lines.length<2||lines.length>(session?.remaining??20)))return;
   if(edit||lock.current||(!text.trim()&&!file&&!label)||(file&&(!paid||!canUpload||!available||role!=='customer'||session?.waitingForStaff))||session?.complete||session?.remaining===0)return;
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
     const additions:Input[]=group?lines.map((value,i)=>({role:'customer',text:value,...(i<lines.length-1?{more:true}:{})})):[turn];
     const next=[...turns,...additions];
     const {data,error:problem}=await supabase.functions.invoke('customer-agent',{body:{action:'conversation',payload:sessionInput(next)}});
     if(problem||!data?.ok)throw Error(data?.error||'Ujian gagal. Mesej belum dimasukkan. Cuba lagi.');
     remove();setSavedAt(undefined);setSession(data.session);setTurns(next);setText('');setRole('customer');
   }catch(e){setError((e as Error).message);}
   finally{lock.current=false;setBusy(false);window.setTimeout(()=>input.current?.focus(),0);}
 };
 const done=session?.complete||session?.remaining===0;
 return <section className="ca-conversation">
   <div className="ca-row"><h3>Uji conversation penuh</h3><span className="ca-pill">Simulasi</span></div>
   <p>Jadi customer dan sambung chat sampai confirmation. Guna SOP, FAQ dan katalog semasa. Ujian teks terus memaparkan jawapan tanpa menunggu atau menggunakan GPT. Tiada mesej kepada pelanggan atau order sebenar.</p>
   <div className="ca-row">
     <label>Saluran ujian<select value={channel} disabled={busy||!!edit} onChange={e=>reset(e.target.value)}>
       <option value="whatsapp">WhatsApp</option><option value="shopee">Shopee</option>
     </select></label>
     {manage&&turns.length>0&&!edit&&<button type="button" disabled={busy} onClick={()=>void apply(true)}>Muat semula sesi</button>}
     <button disabled={busy||!!edit||(!turns.length&&!file)} onClick={()=>reset()}>Conversation baharu</button>
   </div>
   {manage&&<small>Betulkan ayat pada balasan admin. Untuk contoh acrylic di WhatsApp, boleh masukkan pautan Galeri dan Mockup. Harga dan pengesahan order dikawal sistem.</small>}
   {channel==='whatsapp'&&<label>Profil ujian WhatsApp<select value={scenario} disabled={busy||!!turns.length} onChange={e=>setScenario(e.target.value)}>
    <option value="">SOP biasa</option><option value="trusted">Pickup dipercayai</option><option value="regular">Pelanggan biasa</option>
    <option value="prepaid">Prepaid sahaja</option><option value="manual">Staf sahaja</option>
   </select></label>}
   {scenario&&<p>Profil rekaan · edible 6 inci bulat · 4 pickup · had contoh RM100. Cuba “nak repeat macam biasa” atau “nak acrylic A6 gold 1 pc nama "Aina" pickup” dan beri tarikh. Tiada order atau caj untuk gambar contoh.</p>}
   {!turns.length&&<div className="ca-row ca-examples"><span>Cuba mula dengan</span>
     {['Nak order edible','Nak order acrylic','Nak order printed topper'].map(q=><button key={q} disabled={busy} onClick={()=>{setText(q);input.current?.focus();}}>{q}</button>)}
     <button type="button" disabled={busy} onClick={()=>{setText('Salam kak\nNak order edible\n6 inch\nBulat');input.current?.focus();}}>Contoh 4 mesej</button>
   </div>}
   <div className="ca-chatlog" ref={log} role="log" aria-label="Conversation ujian" aria-live="polite" aria-busy={busy}>
     {!session&&<p className="ca-chat-empty">Taip mesej pertama sebagai customer.</p>}
     {session?.transcript.map((entry,i)=><div key={i} className={'ca-bubble ca-bubble-'+entry.role}>
       <small>{entry.role==='customer'?'Customer':entry.role==='staff'?'Staf · balasan manual dalam simulasi':entry.role==='assistant'?'Admin Pelanggan':'Status simulasi'}</small>
       {entry.role==='notice'&&entry.result?.mayUseGPT&&<p>Dalam Auto, GPT boleh bantu faham soalan ini jika akses dan kuota tersedia. Ujian teks ini guna SOP sahaja.</p>}
       {entry.role==='notice'&&entry.result?.ack&&<div className="ca-ack"><small>Jika masih perlu staf dan Auto dibenarkan · sekali sahaja</small>{entry.result.ack}</div>}
       <div>{entry.text}</div>
       {manage&&entry.role==='assistant'&&entry.result?.wording&&<>
         <div className="ca-word-row" data-saved={savedAt===entry.index?'yes':undefined}>
           {!edit&&<button type="button" disabled={busy} onClick={()=>{
             const target=entry.result!.wording!;
             setNotice('');setError('');setEditError('');setEdit({index:entry.index,target,value:target.answer});
           }}>Betulkan ayat</button>}
           {savedAt===entry.index&&<small role="status">Disimpan ✓</small>}
           {entry.result.wording.kind==='prompt'&&entry.result.wording.version>0&&<small>Ayat tersimpan · v{entry.result.wording.version}</small>}
         </div>
         {edit?.index===entry.index&&<div className="ca-word-editor">
           <label>Ayat balasan<textarea ref={editor} rows={3} maxLength={600} value={edit.value} disabled={busy}
             onChange={e=>{setEditError('');setEdit({...edit,value:e.target.value});}}/></label>
           <small>{edit.target.sampleLinks?'Guna untuk permintaan contoh design acrylic sahaja':edit.target.kind==='faq'?'Kemas kini FAQ dan semua soalan sepadannya':'Guna untuk semua soalan dengan ayat panduan yang sama'} di {edit.target.channels.map(c=>c==='whatsapp'?'WhatsApp':'Shopee').join(' dan ')}. Berkuat kuasa bila disimpan. Tiada mesej dihantar.</small>
           {edit.target.sampleLinks&&<>
             <small>Boleh tampal link kedai dengan atau tanpa https:// atau tambah di bawah.</small>
             <div className="ca-row">{edit.target.sampleLinks.map(url=>{
               const value=[edit.value.trimEnd(),url].filter(Boolean).join('\n');
               const present=edit.value.includes(url.replace(/^https:\/\//,'').replace(/\/$/,''));
               return <button key={url} type="button" disabled={busy||present||value.length>600} onClick={()=>{
                 setEditError('');setEdit({...edit,value});editor.current?.focus();
               }}>{url.endsWith('/mockup/')?'Mockup kek':'Galeri acrylic'}{present?' ✓':' +'}</button>;
             })}</div>
           </>}
           {edit.target.kind==='faq'&&entry.text.trim()!==edit.target.answer.trim()&&<small>Pautan katalog kekal automatik.</small>}
           {editError&&<p role="alert">{editError}</p>}
           <div className="ca-row">
             <button type="button" className="ca-main" disabled={busy||!edit.value.trim()||edit.value.trim()===edit.target.answer} onClick={()=>void apply()}>Simpan &amp; guna</button>
             <button type="button" disabled={busy} onClick={()=>{setEdit(undefined);setEditError('');}}>Batal</button>
             {edit.target.kind==='prompt'&&edit.target.answer!==edit.target.original&&<button type="button" disabled={busy} onClick={()=>{setEditError('');setEdit({...edit,value:edit.target.original});}}>Isi ayat asal</button>}
           </div>
           {editError&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Muat semula versi semasa dan buang suntingan ini?'))void apply(true);}}>Muat semula sesi</button>}
         </div>}
       </>}
       {entry.role==='notice'&&entry.result?.action==='staff'&&entry.result.text&&<div className="ca-staff-suggestion"><small>Cadangan untuk staf</small>{entry.result.text}</div>}
       {entry.result&&<details><summary>Sumber jawapan</summary>
         <p>{entry.result.source} · {entry.result.policy}</p>
         {entry.result.reason&&<p>{entry.result.reason}</p>}
         {entry.result.faq&&<p>{entry.result.faq.title} · v{entry.result.faq.version}<br/>{entry.result.faq.reference}</p>}
       </details>}
     </div>)}
     {busy&&!edit&&<p role="status">Admin sedang menyemak…</p>}
   </div>
   {session?.waitingForStaff&&<p className="ca-chat-handoff">Kes ini perlu staf. Dalam Auto, semak notifikasi di bahagian atas admin. Pilih Balasan staf untuk sambung ujian. Tiada mesej sebenar dihantar.</p>}
   {!edit&&scenario&&!session?.waitingForStaff&&!session?.complete&&session?.remaining!==0&&<div className="ca-row">
     {session?.transcript.slice(-1)[0]?.result?.buttons&&[['ok','Betul'],['edit','Ubah'],['staff','Tanya admin']].map(([cmd,label])=>
       <button key={cmd} disabled={busy||!!file||!!text} onClick={()=>void send(false,cmd,label)}>{label}</button>)}
     <button disabled={busy||!!file||!!text} onClick={()=>void send(false,'','Gambar contoh')}>Gambar contoh (percuma)</button>
   </div>}
   {done?<p role="status">{session?.complete&&scenario?'Simulasi selesai. Tiada mesej, order atau bayaran sebenar.':session?.complete?'Simulasi sampai ke langkah draf order. Staf masih perlu semak sebelum order sebenar.':'Had 20 mesej dicapai. Mulakan conversation baharu untuk ujian seterusnya.'}</p>:
   <form hidden={!!edit} style={edit?{display:'none'}:undefined} onSubmit={e=>{e.preventDefault();void send();}}>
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
       {allowGroup&&lines.length>1&&<button type="button" disabled={busy||lines.length>(session?.remaining??20)} onClick={()=>void send(false,'','',true)}>Hantar sebagai {lines.length} mesej</button>}
       <small>{session?session.remaining:20} mesej berbaki{!file&&' · Enter untuk hantar, Shift+Enter untuk baris baharu'}</small></div>
     {allowGroup&&lines.length>1&&<small>{lines.length>(session?.remaining??20)?'Bilangan baris melebihi baki mesej ujian.':'Setiap baris berisi jadi satu mesej pelanggan. Agent semak semuanya sekali selepas baris terakhir.'}</small>}
   </form>}
   {notice&&<p role="status">{notice}</p>}
   {error&&<p role="alert">{error}</p>}
   <small>Pilih Conversation baharu untuk kosongkan chat ujian. Ringkasan fail boleh diguna semula oleh akaun sama selama 24 jam. Audio perlu staf.</small>
 </section>;
}
