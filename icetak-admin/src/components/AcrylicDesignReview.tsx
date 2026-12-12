import {useCallback,useEffect,useRef,useState} from 'react';
import type {ClipboardEvent,FormEvent} from 'react';
import AcrylicCustomerReview,{ApprovedBadge,type ReviewCard} from './AcrylicCustomerReview';
import {CopyValue} from './TaskPanelControls';
import AcrylicTaskComments from './AcrylicTaskComments';
import ProductionTaskActions from './ProductionTaskActions';
import {dueDateMatches,dueFilters,type DueFilter} from '../lib/acrylicDueDates';
import {localDay} from '../lib/taskDashboard';

type Action = {id:string;operation:'edit'|'approve'|'manual';state:'queued'|'running'|'succeeded'|'failed';error?:string;release_started?:boolean;attachment_id?:string};
type Task = {task_id:string;status?:string;title:string;order_reference:string;due_at:string|null;updated_at:string;image_url:string;original_url:string;operation?:Action['operation'];state?:Action['state']};
type Version = {id:string|null;note:string|null;created_at:string|null};
type Detail = {selected:string|null;viewed:string|null;versions:Version[];image_url:string;original_url:string;updated_at:string;source_attachment_id:string|null;action:Action|null};
type WorkspaceStage='design'|'review'|'production'|'all';
const workspaceStages=[['design','Kerja design'],['review','Review customer'],['production','Sedia cut'],['all','Semua task']] as const;
function taskStage(status:string|undefined):Exclude<WorkspaceStage,'all'>{
 if(status==='review')return 'review';
 if(status==='cake topper - printing')return 'production';
 return 'design';
}
const loginLink='/?admin=v2&view=acrylic-production&aiReview=1';
const fileTypes=['image/png','image/jpeg','image/webp'];
const productionNoteSnippets=[
 '#nota cut seperti size ni',
 '#nota adjust ikut size dia order.',
];
const maxNoteLength=3000;
const pendingLabels={approve:'Menunggu pengesahan ClickUp untuk masuk printing…',edit:'OpenAI sedang siapkan versi baharu…',manual:'Menyimpan design manual dan mengesahkan preview…'};
const dueTime=new Intl.DateTimeFormat('en-MY',{timeZone:'Asia/Kuala_Lumpur',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
function dueLabel(value:string|null){
 const date=value?Date.parse(value):NaN;
 return Number.isFinite(date)?dueTime.format(date):'Tiada due date';
}

async function api(body:Record<string,unknown>|FormData) {
 const {supabase}=await import('../lib/supabase');
 const {data:{session}}=await supabase.auth.getSession();
 if(!session)throw Error('LOGIN_REQUIRED');
 const {data,error}=await supabase.functions.invoke('acrylic-design-review',{body});
 if(error){
  const response=(error as {context?:Response}).context;
  const detail=typeof response?.json==='function'?await response.json().catch(()=>null):null;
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
 MANUAL_PREVIEW_UNCONFIRMED:'Lampiran disimpan. Sambung semakan untuk pastikan preview terkini.',
 ATTACHMENT_MISSING:'Attachment design tiada pada task ClickUp.',
};
const pending=(action:Action|null|undefined)=>action?.state==='queued'||action?.state==='running';

export default function AcrylicDesignReview({onReleased,refreshSignal=0,autoRefresh=true,reviewCards={},onCustomerReviewChanged=onReleased}:{onReleased:()=>void;refreshSignal?:number;autoRefresh?:boolean;reviewCards?:Record<string,ReviewCard>;onCustomerReviewChanged?:()=>void}) {
 const [tasks,setTasks]=useState<Task[]>([]);
 const [selection,setSelection]=useState('');
 const [workspaceStage,setWorkspaceStage]=useState<WorkspaceStage>('design');
 const [query,setQuery]=useState('');
 const [statusOverrides,setStatusOverrides]=useState<Record<string,string>>({});
 const completedTasks=useRef(new Set<string>());
 const [detail,setDetail]=useState<Detail|null>(null);
 const [history,setHistory]=useState<string|null>(null);
 const [mode,setMode]=useState<Action['operation']>('approve');
 const [note,setNote]=useState('');
 const customNote=note.split('\n').filter(line=>!productionNoteSnippets.includes(line.trim().toLowerCase())).join('\n').trimEnd();
 const [reference,setReference]=useState<File|null>(null);
 const [editEnabled,setEditEnabled]=useState(false);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [listError,setListError]=useState('');
 const [detailError,setDetailError]=useState('');
 const [filter,setFilter]=useState<DueFilter>('all');
 const [exactDate,setExactDate]=useState('');
 const [commentRefresh,setCommentRefresh]=useState(0);
 const [fallbackFor,setFallbackFor]=useState('');
 const [readyImage,setReadyImage]=useState('');
 const [filePreview,setFilePreview]=useState('');
 const listRun=useRef(0),detailRun=useRef(0),sending=useRef(false);
 const request=useRef<{id:string;action:string;note:string;file:File|null;version:string|null;source:string|null}|null>(null);

 const loadList=useCallback(async()=>{
  const run=++listRun.current;
  try{
   const list=await api({action:'list'});
   if(run!==listRun.current)return;
   setTasks(list.items.filter((item:Task)=>!completedTasks.current.has(item.task_id)));
   setStatusOverrides(current=>Object.fromEntries(Object.entries(current).filter(([id,status])=>
    list.items.some((item:Task)=>item.task_id===id&&item.status!==status))));
   setEditEnabled(list.edit_enabled);
   setListError('');
  }catch(cause){
   if(run===listRun.current)setListError(cause instanceof Error?cause.message:'Senarai semakan gagal dimuat.');
  }finally{if(run===listRun.current)setLoading(false);}
 },[]);
 const loadDetail=useCallback(async(taskId:string,version:string|null,replace=false)=>{
  if(!taskId)return;
  const run=++detailRun.current;
  try{
   const next:Detail=await api({action:'detail',task_id:taskId,version_id:version});
   if(run!==detailRun.current)return;
   setDetailError('');
   setDetail(previous=>{
    if(!replace&&previous&&previous.viewed===next.viewed&&previous.updated_at===next.updated_at&&
       previous.source_attachment_id===next.source_attachment_id&&(next.viewed||previous.image_url===next.image_url)&&
       previous.action?.state===next.action?.state&&previous.action?.id===next.action?.id)return previous;
    return next;
   });
  }catch(cause){
   if(run===detailRun.current)setDetailError(cause instanceof Error?cause.message:'Versi design gagal dimuat.');
  }
 },[]);
 const refresh=useCallback(()=>{
  void loadList();
  void loadDetail(selection,history,true);
  setCommentRefresh(value=>value+1);
  setFallbackFor('');
 },[loadList,loadDetail,selection,history]);
 const refreshRef=useRef(refresh), lastRefresh=useRef(refreshSignal);
 refreshRef.current=refresh;
 useEffect(()=>{void loadList();return()=>{listRun.current++;};},[loadList]);
 useEffect(()=>{if(lastRefresh.current===refreshSignal)return;lastRefresh.current=refreshSignal;refreshRef.current();},[refreshSignal]);
 useEffect(()=>{
  setDetailError('');
  void loadDetail(selection,history);
  return()=>{detailRun.current++;};
 },[loadDetail,selection,history]);
 useEffect(()=>{
  if(!autoRefresh&&!pending(detail?.action))return;
  const timer=window.setInterval(()=>{
   if(document.visibilityState==='visible'&&!sending.current){
    void loadList();
    void loadDetail(selection,history);
   }
  },pending(detail?.action)?5000:60000);
  return()=>window.clearInterval(timer);
 },[loadList,loadDetail,selection,history,detail?.action?.state,autoRefresh]);
 useEffect(()=>{
  if(!selection||loading||listError||tasks.some(task=>task.task_id===selection))return;
  setSelection('');
  setDetail(null);
  setMessage('Task ini sudah keluar daripada senarai semakan. Semak tab Sedia cut untuk printing.');
  onReleased();
 },[selection,loading,listError,tasks,onReleased]);
 useEffect(()=>{
  if(!reference){setFilePreview('');return;}
  const url=URL.createObjectURL(reference);
  setFilePreview(url);
  return ()=>URL.revokeObjectURL(url);
 },[reference]);

 function changeTask(taskId:string) {
  if(taskId===selection)return;
  request.current=null;
  setSelection(taskId);setHistory(null);setDetail(null);setNote('');setReference(null);setMode('approve');setMessage('');setError('');setReadyImage('');setFallbackFor('');
 }
 function changeMode(next:Action['operation']) {
  setNote('');setReference(null);setMode(next);setError('');
 }
 function pickFile(file?:File) {
  if(!file)return;
  if(!fileTypes.includes(file.type)||!file.size||file.size>8*1024*1024){
   setError('Paste gambar PNG, JPG atau WebP sehingga 8 MB.');
   return;
  }
  setError('');setReference(file);
 }
 function paste(event:ClipboardEvent<HTMLElement>) {
  const file=Array.from(event.clipboardData.items).find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile();
  if(file){event.preventDefault();pickFile(file);}
 }
 const statusFor=(item:Task)=>statusOverrides[item.task_id]||item.status||reviewCards[item.task_id]?.stage;
 const matchesStage=(item:Task)=>workspaceStage==='all'||taskStage(statusFor(item))===workspaceStage;
 const task=tasks.find(item=>item.task_id===selection&&matchesStage(item));
 const cutting=task?taskStage(statusFor(task))==='production':false;
 const primaryImage=detail?.image_url||task?.image_url||'';
 const original=detail?.original_url||task?.original_url||'';
 const preview=fallbackFor===primaryImage?original:primaryImage;
 const imageReady=Boolean(preview&&readyImage===preview);
 const changingVersion=Boolean(history&&(history==='original'?null:history)!==detail?.viewed);
 async function send(event:FormEvent<HTMLFormElement>,retry=false) {
  event.preventDefault();
  const manualRetry=retry&&detail?.action?.operation==='manual';
  if(!task || (!retry&&cutting) || !detail || detailError || changingVersion || sending.current || pending(detail.action) || (!retry&&((mode==='manual'?!reference:!imageReady)||detail.viewed!==detail.selected)))return;
  sending.current=true;
  setBusy(true);setError('');setMessage('');
  try {
   if(retry && detail.action)await api({action:'retry',task_id:selection,id:detail.action.id,manual:manualRetry});
   else{
    const instruction=note.trim(),file=mode==='approve'?null:reference;
    const previous=request.current;
    if(!previous||previous.action!==mode||previous.note!==instruction||previous.file!==file||previous.version!==detail.selected||previous.source!==detail.source_attachment_id){
     request.current={id:crypto.randomUUID(),action:mode,note:instruction,file,version:detail.selected,source:detail.source_attachment_id};
    }
    const body={action:mode,task_id:selection,base_id:detail.selected,updated_at:detail.updated_at,id:request.current!.id,note:instruction,source_attachment_id:detail.source_attachment_id};
    if(file){
     const form=new FormData();
     for(const [key,value] of Object.entries(body))form.set(key,value||'');
     form.set('reference',file);
     await api(form);
    }else await api(body);
    request.current=null;setNote('');setReference(null);
   }
   if(manualRetry||mode==='manual') {
    setMode('approve');
   } else setMessage(retry||mode==='approve'?'Kelulusan diterima. Menunggu semakan ClickUp.':'Arahan edit diterima. Versi baharu akan muncul di sini.');
   setHistory(null);
   await Promise.all([loadList(),loadDetail(selection,null)]);
  }catch(cause){setError(cause instanceof Error?cause.message:'Permintaan gagal dihantar.');}
  finally{sending.current=false;setBusy(false);}
 }

 if(listError==='LOGIN_REQUIRED')return <div className="acp-empty"><h2>Log masuk admin untuk buka Workspace Acrylic</h2><a className="btn btn-outline" href={loginLink}>Buka halaman admin</a></div>;

 const today=localDay(Date.now());
 const visible=tasks.filter(item=>matchesStage(item)
  && `${item.title} ${item.order_reference}`.toLowerCase().includes(query.trim().toLowerCase())
  && (exactDate
   ? Boolean(item.due_at&&Number.isFinite(Date.parse(item.due_at))&&localDay(Date.parse(item.due_at))===exactDate)
   : dueDateMatches(item.due_at,filter,today)));
 function moveToReview(taskId:string){
  setStatusOverrides(current=>({...current,[taskId]:'review'}));
  setMessage('Task dipindahkan ke Review customer.');
  onCustomerReviewChanged();
  void loadList();
 }
 const action=detail?.action;
 const failedApproval=action?.operation==='approve'&&action.state==='failed'&&action.release_started;
 const blocked=pending(action)||busy;
 const manualFailed=action?.operation==='manual'&&action.state==='failed';
 const manualNeedsSync=Boolean(manualFailed&&action?.release_started);
 const manualReady=action?.operation==='manual'&&action.state==='succeeded'&&action.attachment_id===detail?.source_attachment_id;
 const viewedIndex=detail?.versions.findIndex(version=>version.id===detail.viewed)??-1;
 const viewed=detail?.versions[viewedIndex];
 return <section className="acp-ai-review" aria-label="Workspace Acrylic">
  <aside className="acp-ai-tasks">
   <header><h2>Workspace Acrylic</h2><button type="button" className="btn btn-outline" disabled={busy} onClick={()=>{setError('');refresh();}}>Refresh</button></header>
   <div className="acp-pills" role="group" aria-label="Peringkat Workspace Acrylic">
    {workspaceStages.map(([key,label])=><button key={key} type="button" aria-pressed={workspaceStage===key} disabled={busy}
     onClick={()=>{setWorkspaceStage(key);changeTask('');setMessage('');}}>{label}<span>{tasks.filter(item=>key==='all'||taskStage(statusFor(item))===key).length}</span></button>)}
   </div>
   <div className="acp-ai-date">
    <label>Cari task <input type="search" placeholder="Order ID atau nama task" value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <label>Filter due date <select value={filter} onChange={event=>{setFilter(event.target.value as DueFilter);setExactDate('');}}>
     {dueFilters.map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select></label>
    <label>Pilih tarikh <input type="date" value={exactDate} onChange={event=>{setExactDate(event.target.value);setFilter('all');}}/></label>
   </div>
   {loading&&!tasks.length?<p role="status">Memuatkan task…</p>:visible.length===0?<p>{tasks.length?'Tiada task untuk pilihan ini.':'Tiada task Acrylic aktif.'}</p>:<ul>
    {visible.map(item=><li key={item.task_id}><button type="button" disabled={busy} aria-pressed={selection===item.task_id} onClick={()=>changeTask(item.task_id)}>
     <strong>{item.title} <ApprovedBadge card={reviewCards[item.task_id]}/></strong><span>{item.order_reference||item.task_id}</span>
     <small>{item.due_at?'Due '+dueLabel(item.due_at):'Tiada due date'}{!item.image_url?' · Belum ada gambar':''}</small>
     {(item.state==='queued'||item.state==='running')&&<small>{item.operation==='edit'?'Edit AI sedang diproses':item.operation==='manual'?'Manual edit sedang diproses':'Kelulusan sedang diproses'}</small>}
    </button></li>)}
   </ul>}
  </aside>
  <div className="acp-ai-main">
   {message&&<p className="acp-action-success" role="status">{message}</p>}
   {(error||listError||detailError)&&<p className="acp-alert" role="alert">{error||listError||detailError}</p>}
   {!task&&<p>{tasks.length?'Pilih task untuk lihat design.':''}</p>}
   {task&&<>
    <header><div><h2>{task.title} <ApprovedBadge card={reviewCards[task.task_id]}/></h2>
     {reviewCards[task.task_id]?.stage&&<p className="acp-production-stage">{reviewCards[task.task_id].stage}{reviewCards[task.task_id].production_stage?' · '+reviewCards[task.task_id].production_stage:''}</p>}
     <div className="acp-order"><span>{task.order_reference||'Order ID belum tersedia'}</span>{task.order_reference&&<CopyValue value={task.order_reference} label="Order ID"/>}</div>
     <a href={'https://app.clickup.com/t/'+task.task_id} target="_blank" rel="noreferrer">Buka task ClickUp ↗</a>
    </div><div className="acp-ai-meta"><strong>Versi {Math.max(viewedIndex+1,1)}</strong><span>{task.due_at?<time dateTime={task.due_at}>Due {dueLabel(task.due_at)}</time>:'Tiada due date'}</span></div></header>
    {!cutting&&<AcrylicCustomerReview key={'review:'+task.task_id} card={reviewCards[task.task_id]} taskId={task.task_id} image={original} defaultOpen
      sourceAttachment={detail?.source_attachment_id||undefined}
      canUseImage={Boolean(detail&&detail.viewed===detail.selected&&imageReady&&!changingVersion&&!blocked&&!manualNeedsSync&&!detailError&&!(mode==='manual'&&reference))} onChanged={()=>moveToReview(task.task_id)}/>}
    {detail&&original&&<div className="acp-ai-versions acp-pills" role="group" aria-label="Versi design">
     {detail.versions.map((version,index)=><button key={version.id||'original'} type="button" disabled={busy} aria-pressed={detail.viewed===version.id}
      onClick={()=>{if(version.id===detail.viewed)return;setHistory(version.id??'original');}}>{manualReady&&!version.id?'Manual edit':'V'+(index+1)}{version.id===detail.selected?' · Terkini':''}</button>)}
    </div>}
    {viewed?.note&&<p className="acp-ai-version-note">{viewed.note}</p>}
    <AcrylicTaskComments key={task.task_id} taskId={task.task_id} updatedAt={task.updated_at} refresh={commentRefresh}>
    {original?<a className="acp-ai-artwork" href={original} target="_blank" rel="noreferrer" aria-label="Buka design penuh">
     <img src={preview} alt={'Design Acrylic versi '+Math.max(viewedIndex+1,1)} referrerPolicy="no-referrer" onLoad={()=>setReadyImage(preview)} onError={()=>{
      if(preview!==original)setFallbackFor(primaryImage);
      else {setReadyImage('');setError('Gambar gagal dimuat. Tekan Refresh.');}
     }}/>
    </a>:<div className="acp-ai-artwork acp-no-image">Belum ada gambar design</div>}
    </AcrylicTaskComments>
    {cutting&&<ProductionTaskActions taskId={task.task_id} onComplete={()=>{
     completedTasks.current.add(task.task_id);
     changeTask('');setTasks(current=>current.filter(item=>item.task_id!==task.task_id));
     setMessage('Task selesai dan dikeluarkan daripada Workspace Acrylic.');onReleased();
    }}/>}
    {!detail&&!detailError&&<p role="status">Memuatkan versi design…</p>}
    {detail&&(!cutting||failedApproval)&&<>
    {pending(action)&&<p role="status">{action&&pendingLabels[action.operation]}</p>}
    {manualReady&&imageReady&&detail.viewed===detail.selected&&<p className="acp-action-success" role="status">Design manual disimpan pada task. Preview ini ialah design terkini.</p>}
    {action?.state==='failed'&&<p className="acp-alert" role="alert">{issues[action.error||'']||(action.operation==='edit'?'Edit tidak berjaya.':manualFailed?'Design manual belum disahkan.':'Kelulusan belum disahkan oleh ClickUp.')}</p>}
    {manualNeedsSync&&<form className="acp-ai-form" onSubmit={event=>void send(event,true)}>
     <button className="acp-ai-submit" type="submit" disabled={blocked||Boolean(detailError)}>Sambung semakan upload</button>
    </form>}
    {manualNeedsSync?null:detail.viewed!==detail.selected?<p>Pilih versi terkini untuk lulus atau minta edit.</p>:<>
     <div className="acp-pills acp-ai-decisions" role="group" aria-label="Tindakan semakan">
      <button type="button" aria-pressed={mode==='approve'} disabled={blocked||!original} onClick={()=>changeMode('approve')}>Luluskan</button>
      <button type="button" aria-pressed={mode==='edit'} disabled={blocked||!original||!editEnabled||Boolean(failedApproval&&action.release_started)} onClick={()=>changeMode('edit')}>Minta edit AI</button>
      <button type="button" aria-pressed={mode==='manual'} disabled={blocked||Boolean(failedApproval)} onClick={()=>changeMode('manual')}>{original?'Manual edit':'Upload gambar'}</button>
     </div>
     {!editEnabled&&mode==='edit'&&<p>Edit AI dijeda dalam OpenAI Control.</p>}
     {(original||mode==='manual')&&<form className="acp-ai-form" onSubmit={event=>void send(event,Boolean(failedApproval&&mode==='approve'))}>
      <label htmlFor="acp-ai-note">{mode==='edit'?'Arahan edit':mode==='manual'?'Paste design baru dan tulis komen (pilihan)':'Nota untuk production (pilihan)'}</label>
      {mode==='approve'&&original&&<div className="acp-pills" role="group" aria-label="Snippet nota production">
       {productionNoteSnippets.map(snippet=>{
        const value=customNote?customNote+'\n'+snippet:snippet;
        return <button key={snippet} type="button" disabled={blocked||Boolean(failedApproval)||value.length>maxNoteLength}
         aria-pressed={note===value} onClick={()=>setNote(value)}>{snippet}</button>;
       })}
      </div>}
      <textarea id="acp-ai-note" onPaste={mode==='approve'?undefined:paste} value={note} onChange={event=>setNote(event.target.value)} maxLength={maxNoteLength} required={mode==='edit'}
       disabled={blocked||Boolean(failedApproval&&mode==='approve')} placeholder={mode==='edit'?'Taip arahan edit dan paste gambar rujukan di sini jika perlu.':mode==='manual'?'Paste design Photoshop di sini. Komen disimpan pada task.':'Nota ini muncul dalam komen ClickUp.'}/>
      {mode!=='approve'&&<div className="acp-ai-reference">
       {mode==='manual'&&<label>Pilih gambar <input type="file" accept="image/png,image/jpeg,image/webp" disabled={blocked} onChange={event=>pickFile(event.target.files?.[0])}/></label>}
       <span>Paste gambar di atas dengan Ctrl+V atau ⌘V. PNG, JPG atau WebP sehingga 8 MB.</span>
       {reference&&<div>{filePreview&&<img src={filePreview} alt={mode==='manual'?'Design baru untuk upload':'Gambar rujukan terpilih'}/>}<span>{reference.name}</span>
        <button type="button" className="btn btn-outline" disabled={blocked} onClick={()=>setReference(null)}>Buang gambar</button></div>}
      </div>}
      <button className="acp-ai-submit" type="submit" disabled={blocked||Boolean(detailError)||changingVersion||(mode!=='manual'&&!imageReady)||(mode==='edit'&&(!editEnabled||!note.trim()))||(mode==='manual'&&!reference)}>
       {busy?'Menghantar…':mode==='edit'?'Hantar edit ke AI':mode==='manual'?'Simpan gambar design':failedApproval?'Sambung kelulusan':'Lulus & masuk printing'}
      </button>
     </form>}
    </>}
    </>}
   </>}
  </div>
 </section>;
}
