import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import ProductionTaskActions from '../components/ProductionTaskActions';
import {CopyValue} from '../components/TaskPanelControls';
import AcrylicTaskComments from '../components/AcrylicTaskComments';
import AcrylicCustomerReview,{ApprovedBadge,useAcrylicReviewCards} from '../components/AcrylicCustomerReview';
import AcrylicDesignReview from '../components/AcrylicDesignReview';
import AcrylicCutter,{type CutterAssignments} from '../components/AcrylicCutter';
import {dueDateMatches,dueFilters,type DueFilter} from '../lib/acrylicDueDates';
import {localDay} from '../lib/taskDashboard';
import './AcrylicProduction.css';

type Item={task_id:string;title:string;order_reference:string;stage:string;status:string;material:string;colour:string;colour_source:string;size:string;quantity:number|null;sets:string[];sku:string;due_at:string|null;updated_at:string;issues:string[];images:{url:string;name:string}[];task_url:string};
export type Snapshot={ok:boolean;items:Item[];read_at:string;truncated:boolean;error?:string};
const stages=[['production','Sedia cut'],['review','Review'],['design','Menunggu design'],['all','Semua peringkat']];
const swatches:Record<string,string>={'Gold':'#c5a24c','Silver':'#a4b0bd','Rose Gold':'#c78d86','Black':'#292b32','White':'#fff','Bronze':'#9d7049','Clear / Transparent':'#d8ebef','Pink':'#ef9cc1','Red':'#d94343','Blue':'#4685d5','Green':'#5c9e67','Yellow':'#efcf4e','Orange':'#e69b40','Purple':'#9a72be'};
const time=(value:string)=>new Date(value).toLocaleString('en-MY',{timeZone:'Asia/Kuala_Lumpur',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});

async function readAdminSnapshot():Promise<Snapshot>{
 const {supabase}=await import('../lib/supabase');
 const {data,error}=await supabase.functions.invoke('acrylic-production',{body:{}});
 if(error)throw Error(error.message);return data as Snapshot;
}

export default function AcrylicProduction({readSnapshot=readAdminSnapshot,allowActions=true,showComments=true}:{readSnapshot?:()=>Promise<Snapshot>;allowActions?:boolean;showComments?:boolean}={}){
 const [data,setData]=useState<Snapshot|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const [completeNotice,setCompleteNotice]=useState('');const completed=useRef(new Set<string>());
 const [stage,setStage]=useState(()=>new URLSearchParams(window.location.search).get('aiReview')==='1'?'ai':'production'),[material,setMaterial]=useState('Acrylic'),[colour,setColour]=useState(''),[query,setQuery]=useState(''),[auto,setAuto]=useState(true);
 const [dueFilter,setDueFilter]=useState<DueFilter>('all');
 const [today,setToday]=useState(()=>localDay(Date.now()));
 useEffect(()=>{
  const updateDate=()=>setToday(localDay(Date.now()));
  const timer=window.setInterval(updateDate,60000);
  document.addEventListener('visibilitychange',updateDate);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',updateDate);};
 },[]);
 const [zoom,setZoom]=useState<{item:Item;index:number}|null>(null);const dialog=useRef<HTMLDialogElement>(null),inflight=useRef(false),mounted=useRef(true);
 const [commentRefresh,setCommentRefresh]=useState(0);
 const [reviewRefresh,setReviewRefresh]=useState(0);
 const load=useCallback(async(refreshComments=false)=>{
  if(inflight.current)return;inflight.current=true;setLoading(true);
  try{const next=await readSnapshot();if(!next?.ok)throw Error(next?.error||'Data production tidak tersedia.');if(mounted.current){setData({...next,items:next.items.filter(item=>!completed.current.has(item.task_id))});setError('');if(refreshComments)setCommentRefresh(value=>value+1);}}
  catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Data gagal dimuat.');}
  finally{inflight.current=false;if(mounted.current)setLoading(false);}
 },[readSnapshot]);
 const showProduction=stage!=='ai';
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(showProduction)void load();},[showProduction,load]);
 useEffect(()=>{if(!auto||!showProduction)return;const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},60000);const visible=()=>{if(document.visibilityState==='visible')void load();};document.addEventListener('visibilitychange',visible);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visible);};},[auto,load,showProduction]);
 useEffect(()=>{if(zoom){dialog.current?.showModal();}else{dialog.current?.close();}},[zoom]);
 const refreshAfterReview=useCallback(()=>{void load(true);},[load]);
 const [customerReviewRefresh,setCustomerReviewRefresh]=useState(0);
 const reviewCards=useAcrylicReviewCards(customerReviewRefresh+commentRefresh+reviewRefresh+Number(data?.read_at?Date.parse(data.read_at):0));
 const refreshCustomerReview=useCallback(()=>{setCustomerReviewRefresh(value=>value+1);void load(true);},[load]);
 const all=data?.items||[];
 const scope=useMemo(()=>all.filter(i=>(!material||i.material===material)&&(stage==='all'||i.stage===stage)&&dueDateMatches(i.due_at,dueFilter,today)),[all,material,stage,dueFilter,today]);
 const colours=useMemo(()=>[...new Set([...scope.map(i=>i.colour),...(colour?[colour]:[])])].sort((a,b)=>a==='Belum ditentukan'?1:b==='Belum ditentukan'?-1:a.localeCompare(b)),[scope,colour]);
 const visible=useMemo(()=>scope.filter(i=>(!colour||i.colour===colour)&&`${i.title} ${i.order_reference} ${i.sku} ${i.size} ${i.sets.join(' ')}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>(a.due_at||'9999').localeCompare(b.due_at||'9999')||a.task_id.localeCompare(b.task_id)),[scope,colour,query]);
 const [cutterEnabled,setCutterEnabled]=useState(false);
 const [assignments,setAssignments]=useState<CutterAssignments>({});
 const [cutterSelection,setCutterSelection]=useState<string[]>([]);
 const cutterVisible=stage==='production'&&material!=='Artpaper';
 const warnings=visible.filter(i=>i.issues.length>0).length;
 return <div className="acp-page fade-in">
  <header className="acp-header"><div><p className="acp-eyebrow">PRODUCTION / CUTTING</p><h1>Acrylic & Artpaper</h1><p>Pilih material dan warna sebelum mula cut.</p></div><div className="acp-refresh"><label><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/>Auto refresh 1 minit</label><button className="btn btn-outline" disabled={stage!=='ai'&&loading} onClick={()=>stage==='ai'?setReviewRefresh(value=>value+1):void load(true)}>{stage!=='ai'&&loading?'Memuatkan…':'↻ Refresh'}</button></div></header>
  {stage!=='ai'&&error&&<div className="acp-alert" role="alert">{error} {data?'Paparan masih menggunakan data sebelumnya. Semak semula sebelum cut.':''}<button onClick={()=>void load(true)}>Cuba semula</button></div>}
  {completeNotice&&<p className="acp-action-success" role="status">{completeNotice}</p>}
  <nav className="acp-stages" aria-label="Peringkat kerja">{stages.map(([key,label])=><button key={key} aria-pressed={stage===key} onClick={()=>setStage(key)}>{label}{data&&<span>{all.filter(i=>(!material||i.material===material)&&(key==='all'||i.stage===key)).length}</span>}</button>)}<button type="button" aria-pressed={stage==='ai'} onClick={()=>setStage('ai')}>Semak AI</button></nav>
  {stage==='ai'?<AcrylicDesignReview reviewCards={reviewCards} onCustomerReviewChanged={refreshCustomerReview} onReleased={refreshAfterReview} refreshSignal={reviewRefresh} autoRefresh={auto}/>:<>
  <section className="acp-filters" aria-label="Tapis production">
   <div className="acp-filter-line"><b>Material</b><div className="acp-pills">{[['Acrylic','Acrylic'],['Artpaper','Artpaper'],['','Semua material']].map(([key,label])=><button key={key} aria-pressed={material===key} onClick={()=>{setMaterial(key);setColour('');}}>{label}</button>)}</div></div>
   <div className="acp-filter-line"><b>Warna</b><div className="acp-pills acp-colours"><button aria-pressed={!colour} onClick={()=>setColour('')}>Semua warna <span>{scope.length}</span></button>{colours.map(c=><button key={c} aria-pressed={colour===c} className={c==='Belum ditentukan'?'acp-unknown':''} onClick={()=>setColour(c)}><i style={{background:swatches[c]||'#d7d2c3'}}/>{c}<span>{scope.filter(i=>i.colour===c).length}</span></button>)}</div></div>
   <div className="acp-filter-line"><b>Due date</b><div className="acp-pills" role="group" aria-label="Tapis due date">{dueFilters.map(([key,label])=><button type="button" key={key} aria-pressed={dueFilter===key} onClick={()=>setDueFilter(key)}>{label}</button>)}</div></div>
  </section>
  <div className="acp-results"><div><strong>{colour||'Semua warna'}</strong><span>{visible.length} task{warnings>0?` · ${warnings} perlu semakan`:''}</span></div><input aria-label="Cari task" placeholder="Cari nama task, order atau saiz…" value={query} onChange={e=>setQuery(e.target.value)}/></div>
  {data?.truncated&&<p role="alert" className="acp-alert">Had bacaan dicapai. Senarai mungkin belum lengkap; semak ClickUp sebelum production.</p>}
  {cutterVisible&&<AcrylicCutter colour={colour} selection={cutterSelection} refresh={data?.read_at||''} onAssignments={setAssignments} onChanged={refreshAfterReview} onAvailability={setCutterEnabled}/>}
  {!data&&loading?<div className="acp-empty" role="status">Memuatkan task ClickUp…</div>:visible.length===0?<div className="acp-empty"><span>✓</span><h2>Tiada task untuk pilihan ini</h2><p>Cuba ubah due date, warna, material atau peringkat kerja.</p></div>:<div className="acp-grid">{visible.map(item=><article className="acp-card" key={item.task_id} data-task-id={item.task_id}>
   <div className="acp-card-head"><span className={`acp-material ${item.material==='Artpaper'?'paper':''}`}>{item.material}</span><span>{item.sets.join(' · ')||'Task'}</span></div>
   <div className="acp-images">{item.images.length?item.images.map((img,index)=><button key={img.url} onClick={()=>setZoom({item,index})} aria-label={`Besarkan design ${item.title}${item.images.length>1?` ${index+1}`:''}`}><img src={img.url} alt={img.name||item.title} loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;const label=e.currentTarget.nextElementSibling;if(label)label.textContent='Gambar gagal dimuat. Buka ClickUp.';}}/><span>↗ Besarkan{item.images.length>1?` ${index+1}/${item.images.length}`:''}</span></button>):<div className="acp-no-image">Design belum tersedia<span>Buka task untuk semak attachment.</span></div>}</div>
   {showComments&&<AcrylicTaskComments taskId={item.task_id} updatedAt={item.updated_at} refresh={commentRefresh}/>}
   <div className="acp-card-body"><div className={`acp-colour ${item.colour==='Belum ditentukan'?'unknown':''}`} title={item.colour_source||'Semak warna dalam task'}><i style={{background:swatches[item.colour]||'#d7d2c3'}}/>{item.colour}</div><h2><a href={item.task_url} target="_blank" rel="noopener noreferrer">{item.title} ↗</a> <ApprovedBadge card={reviewCards[item.task_id]}/></h2><div className="acp-order"><span>{item.order_reference||'Order ID belum tersedia'}</span>{item.order_reference&&<CopyValue value={item.order_reference} label="Order ID"/>}</div><a className="acp-open-task" href={item.task_url} target="_blank" rel="noopener noreferrer">Buka task ClickUp ↗</a><div className="acp-specs"><div><span>SAIZ</span><strong>{item.size}</strong></div><div><span>KUANTITI</span><strong>{item.quantity?`${item.quantity} pcs`:'Semak'}</strong></div></div>{item.issues.length>0&&<p className="acp-card-warning">Semak sebelum cut: {item.issues.join(' · ')}</p>}<footer><span className={`acp-stage ${item.stage}`}>{reviewCards[item.task_id]?.stage||item.status}</span>{item.due_at&&<time dateTime={item.due_at}>Due {time(item.due_at)}</time>}</footer></div>
   {cutterVisible&&cutterEnabled&&item.material==='Acrylic'&&<div className="acp-cutter-assignment">
    <label><input type="checkbox" checked={cutterSelection.includes(item.task_id)}
     onChange={e=>setCutterSelection(old=>e.target.checked?[...old,item.task_id]:old.filter(id=>id!==item.task_id))}/> Pilih untuk susun</label>
    {assignments[item.task_id]?.map(row=><p key={row.label}>{row.label} · {row.quantity} pcs · Baki {Math.max(0,row.total-row.cut)} pcs</p>)}
   </div>}
   {reviewCards[item.task_id]?.production_stage&&<div className="acp-production-stage">Production Stage · {reviewCards[item.task_id].production_stage}</div>}
   <AcrylicCustomerReview key={item.task_id} card={reviewCards[item.task_id]} taskId={item.task_id} image={item.images[0]?.url} onChanged={refreshCustomerReview}/>
   {allowActions&&<ProductionTaskActions taskId={item.task_id} onComplete={()=>{completed.current.add(item.task_id);setCompleteNotice('Task disahkan Complete di ClickUp dan dikeluarkan daripada senarai production.');setData(current=>current?{...current,items:current.items.filter(task=>task.task_id!==item.task_id)}:current);}}/>}
  </article>)}</div>}
  </>}
  <p className="acp-footnote">Task dan design mengikut kemas kini ClickUp.{data?` Dibaca ${time(data.read_at)}.`:''} Perubahan muncul selepas webhook task diterima.</p>
  <dialog ref={dialog} className="acp-dialog" onCancel={()=>setZoom(null)} onClose={()=>setZoom(null)} onClick={e=>{if(e.target===dialog.current)setZoom(null);}}>{zoom&&<><header><div><strong>{zoom.item.colour} · {zoom.item.size} · {zoom.item.quantity||'?'} pcs</strong><p>{zoom.item.title}</p></div><button autoFocus onClick={()=>setZoom(null)} aria-label="Tutup design">✕</button></header><img src={zoom.item.images[zoom.index].url} alt={zoom.item.title}/><footer><span>{zoom.item.order_reference}</span><a href={zoom.item.images[zoom.index].url} target="_blank" rel="noopener noreferrer">Buka gambar asal ↗</a></footer></>}</dialog>
 </div>;
}
