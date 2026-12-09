import {useCallback,useEffect,useRef,useState} from 'react';
import type {ClipboardEvent,FormEvent} from 'react';

type Action = {id:string;operation:'edit'|'approve';state:'queued'|'running'|'succeeded'|'failed';error?:string;release_started?:boolean};
type Task = {task_id:string;title:string;order_reference:string;operation?:Action['operation'];state?:Action['state']};
type Version = {id:string|null;note:string|null;created_at:string|null};
type Detail = {selected:string|null;viewed:string|null;versions:Version[];image_url:string;updated_at:string;action:Action|null};
const loginLink='/?admin=v2&view=acrylic-production&aiReview=1';
const fileTypes=['image/png','image/jpeg','image/webp'];

async function api(body:Record<string,unknown>|FormData) {
 const {supabase}=await import('../lib/supabase');
 const {data:{session}}=await supabase.auth.getSession();
 if(!session)throw Error('LOGIN_REQUIRED');
 const {data,error}=await supabase.functions.invoke('acrylic-design-review',{body});
 if(error){
  const response=(error as {context?:Response}).context;
  const detail=await response?.json().catch(()=>null);
  throw Error(detail?.error||'Sambungan semakan terganggu. Cuba semula.');
 }
 if(!data?.ok)throw Error(data?.error||'Tindakan semakan gagal.');
 return data;
}

const issues:Record<string,string>={
 TASK_CHANGED:'Task berubah di ClickUp. Muat semula sebelum teruskan.',
 OPENAI_PAUSED:'Edit AI dijeda dalam OpenAI Control.',
 DAILY_LIMIT:'Had penjanaan Acrylic hari ini telah dicapai.',
 GENERATION_UNKNOWN:'OpenAI belum mengesahkan hasil edit. Hantar arahan baharu hanya jika mahu cuba lagi.',
 OPENAI_IMAGE_FAILED:'OpenAI gagal menghasilkan versi baharu.',
 INVALID_GENERATED_SIZE:'Saiz hasil AI tidak sepadan dengan design Acrylic.',
 UPLOAD_UNCONFIRMED:'ClickUp belum mengesahkan lampiran versi ini.',
 COMMENT_UNCONFIRMED:'ClickUp belum mengesahkan nota kelulusan.',
 ATTACHMENT_MISSING:'Attachment design tiada pada task ClickUp.',
};
const pending=(action:Action|null|undefined)=>action?.state==='queued'||action?.state==='running';

export default function AcrylicDesignReview({onReleased}:{onReleased:()=>void}) {
 const [tasks,setTasks]=useState<Task[]>([]);
 const [selection,setSelection]=useState('');
 const [detail,setDetail]=useState<Detail|null>(null);
 const [history,setHistory]=useState<string|null>(null);
 const [mode,setMode]=useState<Action['operation']>('approve');
 const [note,setNote]=useState('');
 const [reference,setReference]=useState<File|null>(null);
 const [editEnabled,setEditEnabled]=useState(false);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [readyImage,setReadyImage]=useState('');
 const imageReady=Boolean(detail?.image_url&&readyImage===detail.image_url);
 const [filePreview,setFilePreview]=useState('');
 const fileInput=useRef<HTMLInputElement>(null),sequence=useRef(0),sending=useRef(false);
 const request=useRef<{id:string;action:string;note:string;file:File|null;version:string|null}|null>(null);

 const load=useCallback(async(taskId:string,version:string|null,initial=false)=>{
  const current=++sequence.current;
  if(initial)setLoading(true);
  try {
   const list=await api({action:'list'});
   if(current!==sequence.current)return;
   const nextTasks:Task[]=list.items;
   setTasks(nextTasks);
   setEditEnabled(list.edit_enabled);
   if(!taskId)return;
   if(!nextTasks.some(task=>task.task_id===taskId)){
    setSelection('');
    setDetail(null);
    setMessage('Task ini sudah keluar daripada senarai semakan. Semak tab Sedia cut untuk printing.');
    onReleased();
    return;
   }
   const next:Detail=await api({action:'detail',task_id:taskId,version_id:version});
   if(current!==sequence.current)return;
   setDetail(previous=>{
    if(!initial && previous && previous.viewed===next.viewed && previous.updated_at===next.updated_at &&
       previous.action?.state===next.action?.state && previous.action?.id===next.action?.id) return previous;
    return next;
   });
  } catch(cause) {
   if(current===sequence.current)setError(cause instanceof Error?cause.message:'Semakan gagal dimuat.');
  } finally {
   if(current===sequence.current)setLoading(false);
  }
 },[onReleased]);

 useEffect(()=>{
  setError('');
  void load(selection,history,true);
  return ()=>{sequence.current++;};
 },[load,selection,history]);
 useEffect(()=>{
  const timer=window.setInterval(()=>{
   if(document.visibilityState==='visible'&&!sending.current)void load(selection,history);
  },pending(detail?.action)?5000:30000);
  return ()=>window.clearInterval(timer);
 },[load,selection,history,detail?.action?.state]);
 useEffect(()=>{
  if(!reference){setFilePreview('');return;}
  const url=URL.createObjectURL(reference);
  setFilePreview(url);
  return ()=>URL.revokeObjectURL(url);
 },[reference]);

 function changeTask(taskId:string) {
  if(taskId===selection)return;
  request.current=null;
  setSelection(taskId);setHistory(null);setDetail(null);setNote('');setReference(null);setMode('approve');setMessage('');setReadyImage('');
 }
 function pickFile(file?:File) {
  if(!file)return;
  if(!fileTypes.includes(file.type)||!file.size||file.size>8*1024*1024){
   setError('Pilih fail PNG, JPG atau WebP sehingga 8 MB.');
   return;
  }
  setError('');setReference(file);
 }
 function paste(event:ClipboardEvent<HTMLElement>) {
  const file=Array.from(event.clipboardData.items).find(item=>item.kind==='file'&&fileTypes.includes(item.type))?.getAsFile();
  if(file){event.preventDefault();pickFile(file);}
 }
 async function send(event:FormEvent<HTMLFormElement>,retry=false) {
  event.preventDefault();
  if(!detail || sending.current || pending(detail.action) || (!retry&&(!imageReady||detail.viewed!==detail.selected)))return;
  sending.current=true;
  setBusy(true);setError('');setMessage('');
  try {
   if(retry && detail.action)await api({action:'retry',task_id:selection,id:detail.action.id});
   else{
    const instruction=note.trim(),file=mode==='edit'?reference:null;
    const previous=request.current;
    if(!previous||previous.action!==mode||previous.note!==instruction||previous.file!==file||previous.version!==detail.selected){
     request.current={id:crypto.randomUUID(),action:mode,note:instruction,file,version:detail.selected};
    }
    const body={action:mode,task_id:selection,base_id:detail.selected,updated_at:detail.updated_at,id:request.current!.id,note:instruction};
    if(file){
     const form=new FormData();
     for(const [key,value] of Object.entries(body))form.set(key,value||'');
     form.set('reference',file);
     await api(form);
    }else await api(body);
    request.current=null;setNote('');setReference(null);
   }
   setMessage(retry||mode==='approve'?'Kelulusan dihantar ke ClickUp.':'Arahan edit diterima. Versi baharu akan muncul di sini.');
   setHistory(null);
   await load(selection,null);
  }catch(cause){setError(cause instanceof Error?cause.message:'Permintaan gagal dihantar.');}
  finally{sending.current=false;setBusy(false);}
 }

 if(error==='LOGIN_REQUIRED')return <div className="acp-empty"><h2>Log masuk admin untuk semak design AI</h2><a className="btn btn-outline" href={loginLink}>Buka halaman admin</a></div>;

 const task=tasks.find(item=>item.task_id===selection);
 const action=detail?.action;
 const failedApproval=action?.operation==='approve'&&action.state==='failed'&&action.release_started;
 const blocked=pending(action)||busy;
 const viewedIndex=detail?.versions.findIndex(version=>version.id===detail.viewed)??-1;
 const viewed=detail?.versions[viewedIndex];
 return <section className="acp-ai-review" aria-label="Semak AI">
  <aside className="acp-ai-tasks">
   <header><h2>Semak design AI</h2><button type="button" className="btn btn-outline" disabled={busy} onClick={()=>{setError('');void load(selection,history,true);}}>Refresh</button></header>
   {loading&&!tasks.length?<p role="status">Memuatkan design…</p>:tasks.length===0?<p>Tiada design AI menunggu semakan.</p>:<ul>
    {tasks.map(item=><li key={item.task_id}><button type="button" disabled={busy} aria-pressed={selection===item.task_id} onClick={()=>changeTask(item.task_id)}>
     <strong>{item.title}</strong><span>{item.order_reference||item.task_id}</span>
     {(item.state==='queued'||item.state==='running')&&<small>{item.operation==='edit'?'Edit sedang diproses':'Kelulusan sedang diproses'}</small>}
    </button></li>)}
   </ul>}
  </aside>
  <div className="acp-ai-main">
   {message&&<p className="acp-action-success" role="status">{message}</p>}
   {error&&<p className="acp-alert" role="alert">{error}</p>}
   {!detail&&<p>{loading&&selection?'Memuatkan versi…':tasks.length?'Pilih task untuk lihat design.':''}</p>}
   {detail&&task&&<>
    <header><div><h2>{task.title}</h2><a href={'https://app.clickup.com/t/'+task.task_id} target="_blank" rel="noreferrer">Buka task ClickUp ↗</a></div><strong>Versi {viewedIndex+1}</strong></header>
    <div className="acp-ai-versions acp-pills" role="group" aria-label="Versi design">
     {detail.versions.map((version,index)=><button key={version.id||'original'} type="button" disabled={busy} aria-pressed={detail.viewed===version.id}
      onClick={()=>{if(version.id===detail.viewed)return;setReadyImage('');setHistory(version.id??'original');}}>V{index+1}{version.id===detail.selected?' · Terkini':''}</button>)}
    </div>
    {viewed?.note&&<p className="acp-ai-version-note">{viewed.note}</p>}
    <a className="acp-ai-artwork" href={detail.image_url} target="_blank" rel="noreferrer" aria-label="Buka design penuh">
     <img src={detail.image_url} alt={'Design Acrylic versi '+(viewedIndex+1)} onLoad={()=>setReadyImage(detail.image_url)} onError={()=>{setReadyImage('');setError('Gambar gagal dimuat. Tekan Refresh.');}}/>
    </a>
    {pending(action)&&<p role="status">{action?.operation==='edit'?'OpenAI sedang siapkan versi baharu…':'Menunggu pengesahan ClickUp untuk masuk printing…'}</p>}
    {action?.state==='failed'&&<p className="acp-alert" role="alert">{issues[action.error||'']||(action.operation==='edit'?'Edit tidak berjaya.':'Kelulusan belum disahkan oleh ClickUp.')}</p>}
    {detail.viewed!==detail.selected?<p>Pilih versi terkini untuk lulus atau minta edit.</p>:<>
     <div className="acp-pills acp-ai-decisions" role="group" aria-label="Tindakan semakan">
      <button type="button" aria-pressed={mode==='approve'} disabled={blocked} onClick={()=>{setNote('');setMode('approve');}}>Luluskan</button>
      <button type="button" aria-pressed={mode==='edit'} disabled={blocked||!editEnabled||Boolean(failedApproval&&action.release_started)} onClick={()=>{setNote('');setMode('edit');}}>Minta edit AI</button>
     </div>
     {!editEnabled&&<p>Edit AI dijeda dalam OpenAI Control.</p>}
     <form className="acp-ai-form" onSubmit={event=>void send(event,Boolean(failedApproval&&mode==='approve'))} onPaste={mode==='edit'?paste:undefined}>
      <label htmlFor="acp-ai-note">{mode==='edit'?'Arahan edit':'Nota untuk production (pilihan)'}</label>
      <textarea id="acp-ai-note" value={note} onChange={event=>setNote(event.target.value)} maxLength={3000} required={mode==='edit'}
       disabled={blocked||Boolean(failedApproval&&mode==='approve')} placeholder={mode==='edit'?'Contoh: Rapatkan dua nama dan kekalkan font.':'Nota ini muncul dalam komen ClickUp.'}/>
      {mode==='edit'&&<div className="acp-ai-reference">
       <input ref={fileInput} type="file" accept={fileTypes.join(',')} hidden onChange={event=>{pickFile(event.target.files?.[0]);event.target.value='';}}/>
       <button type="button" className="btn btn-outline" disabled={blocked} onClick={()=>fileInput.current?.click()}>Pilih gambar rujukan</button>
       <span>Atau paste gambar dalam ruang arahan.</span>
       {reference&&<div>{filePreview&&<img src={filePreview} alt="Gambar rujukan terpilih"/>}<span>{reference.name}</span>
        <button type="button" className="btn btn-outline" disabled={blocked} onClick={()=>setReference(null)}>Buang gambar</button></div>}
      </div>}
      <button className="acp-ai-submit" type="submit" disabled={blocked||!imageReady||(mode==='edit'&&(!editEnabled||!note.trim()))}>
       {busy?'Menghantar…':mode==='edit'?'Hantar edit ke AI':failedApproval?'Sambung kelulusan':'Lulus & masuk printing'}
      </button>
     </form>
    </>}
   </>}
  </div>
 </section>;
}
