import {useCallback,useEffect,useRef,useState} from 'react';
import {acrylicCutterInvoke} from '../lib/taskTransport';

type Point=[number,number];
type Order={task_id:string;order_reference:string;quantity:number;order_quantity:number;cut_quantity:number};
type Sheet={id:string;created_at:string;number:number;version:number;colour:string;thickness:number;state:'draft'|'locked'|'cut';orders:Order[];
 sync:{task_id:string;state:string;error?:string}[]};
type Snapshot={enabled:boolean;sheets:Sheet[];issues:{task_id:string;order_reference:string;reason:string}[]};
export type CutterAssignments=Record<string,{label:string;quantity:number;cut:number;total:number}[]>;
const stateLabels={draft:'Sedia muat turun',locked:'Dikunci',cut:'Siap Cut'};
const sheetLabel=(sheet:Sheet)=>'Sheet '+String(sheet.number).padStart(2,'0')+' · V'+sheet.version;

export default function AcrylicCutter({colour,selection,refresh,onAssignments,onChanged,onAvailability}:{
 colour:string;selection:string[];refresh:string;onAssignments:(next:CutterAssignments)=>void;onChanged:()=>void;onAvailability:(enabled:boolean)=>void;
}) {
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [preview,setPreview]=useState<{sheet:Sheet;paths:Point[][]}|null>(null);
 const [confirmation,setConfirmation]=useState<{sheet:Sheet;action:'complete'|'cancel'}|null>(null);
 const [reason,setReason]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 const confirmDialog=useRef<HTMLDialogElement>(null);
 const request=useRef(0);
 const reload=useCallback(async()=>{
  const seq=++request.current;
  try {
   const data=await acrylicCutterInvoke({action:'list'}) as Snapshot|null;
   if(seq!==request.current)return;
   setSnapshot(data);
   onAvailability(data?.enabled===true);
   const assignments:CutterAssignments={};
   for(const sheet of data?.sheets||[])for(const order of sheet.orders) {
    (assignments[order.task_id]??=[]).push({label:sheetLabel(sheet),quantity:order.quantity,cut:order.cut_quantity,total:order.order_quantity});
   }
   onAssignments(assignments);
  } catch(error) {
   if(seq===request.current)setMessage(error instanceof Error?error.message:'Fail Cutter gagal dimuat.');
  }
 },[onAssignments,onAvailability]);
 useEffect(()=>{void reload();return()=>{request.current++;};},[refresh,reload]);
 useEffect(()=>{
  if(preview)dialog.current?.showModal();else dialog.current?.close();
 },[preview]);
 useEffect(()=>{
  if(confirmation)confirmDialog.current?.showModal();else confirmDialog.current?.close();
 },[confirmation]);

 async function act(action:string,sheet?:Sheet) {
  setBusy(true);setMessage('');
  try {
   const data=await acrylicCutterInvoke({action,...(sheet?{sheet_id:sheet.id,version:sheet.version}:{}),
    ...(action==='arrange'?{tasks:selection}:{}),...(action==='cancel'?{reason}:{}),
   });
   if(!data)throw Error('Sesi production tamat. Buka semula sesi.');
   if(action==='preview'&&sheet)setPreview({sheet,paths:data.geometry});
   if(action==='download'&&sheet){
    const file=new Blob([data.svg],{type:'image/svg+xml'});
    const url=URL.createObjectURL(file);
    const link=document.createElement('a');
    link.href=url;
    link.download='ACRYLIC-'+sheet.colour.toUpperCase().replace(/[^A-Z0-9]+/g,'-')+'-A4-'+
     new Date(sheet.created_at??Date.now()).toLocaleDateString('sv-SE',{timeZone:'Asia/Kuala_Lumpur'}).replaceAll('-','')+
     '-S'+String(sheet.number).padStart(2,'0')+'-V'+sheet.version+'.svg';
    link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
   }
   if(action==='arrange')setMessage('Roi sedang menyusun. Senarai akan dikemas kini selepas selesai.');
   if(action==='complete')setMessage('Siap Cut direkodkan. Status ClickUp dipaparkan pada sheet.');
   if(action==='cancel')setMessage('Sheet dibatalkan. Roi akan sediakan versi baharu.');
   setConfirmation(null);
   if(action!=='preview')await reload();
   if(action==='complete')onChanged();
  }catch(error){
   setMessage(error instanceof Error?error.message:'Fail Cutter gagal diproses.');
   setConfirmation(null);
  }finally{setBusy(false);}
 }
 return <section className="acp-cutter" aria-labelledby="acp-cutter-title">
  <header><h2 id="acp-cutter-title">Fail Cutter</h2>
   {snapshot?.enabled&&<button type="button" className="btn btn-outline" disabled={busy} onClick={()=>void act('arrange')}>
    {selection.length?'Susun pilihan ('+selection.length+')':'Susun semula'}
   </button>}
  </header>
  {message&&<p role="status">{message}</p>}
  {!snapshot&&!message&&<p>Guna pautan PC produksi atau login untuk membuka Fail Cutter.</p>}
  {snapshot&&!snapshot.enabled&&<p>Fail Cutter menunggu pengesahan profil mesin.</p>}
  {snapshot?.enabled&&<>
   {!snapshot.sheets.length&&<p>Tiada sheet tersedia.</p>}
   {snapshot.sheets.filter(sheet=>!colour||sheet.colour===colour).map(sheet=><article key={sheet.id} className="acp-cutter-sheet">
    <div><strong>{sheet.colour} · {sheet.thickness} mm · {sheetLabel(sheet)} · {sheet.orders.reduce((n,o)=>n+o.quantity,0)} pcs</strong>
     <p>{stateLabels[sheet.state]}</p>
     {sheet.state==='cut'&&<p>{sheet.sync.filter(s=>s.state==='synced').length} ke print alamat · {sheet.sync.filter(s=>s.state!=='synced').length} belum segerak</p>}
     {sheet.orders.map(order=><p key={order.task_id}>{order.order_reference} · {order.quantity} pcs di sheet ini
      {sheet.state==='cut'&&(' · '+order.cut_quantity+'/'+order.order_quantity+' sudah dipotong')}</p>)}
     {sheet.sync.filter(s=>s.error).map(s=><p key={s.task_id} className="acp-card-warning">{sheet.orders.find(o=>o.task_id===s.task_id)?.order_reference} · {s.error}</p>)}
    </div>
    <div className="acp-cutter-actions">
     <button type="button" className="btn btn-outline" disabled={busy} onClick={()=>void act('preview',sheet)}>Preview</button>
     <button type="button" className="btn btn-outline" disabled={busy} onClick={()=>void act('download',sheet)}>Download SVG</button>
     {sheet.state!=='cut'&&<button type="button" className="btn btn-primary" disabled={busy||sheet.state!=='locked'} onClick={()=>setConfirmation({action:'complete',sheet})}>Siap Cut</button>}
     {sheet.state==='locked'&&<button type="button" className="btn btn-outline" disabled={busy} onClick={()=>{setReason('');setConfirmation({action:'cancel',sheet});}}>Batal sheet</button>}
    </div>
   </article>)}
   {!!snapshot.issues.length&&<details><summary>Perlu Semak ({snapshot.issues.length})</summary>
    <ul>{snapshot.issues.map(issue=><li key={issue.task_id+issue.reason}>{issue.order_reference||issue.task_id} · {issue.reason}</li>)}</ul>
   </details>}
  </>}
  <dialog ref={dialog} className="acp-dialog acp-cutter-preview" onClose={()=>setPreview(null)}>
   {preview&&<>
    <header><strong>{preview.sheet.colour} · {preview.sheet.thickness} mm · {sheetLabel(preview.sheet)}</strong>
     <button type="button" className="btn btn-outline" onClick={()=>setPreview(null)}>Tutup</button></header>
    <svg role="img" aria-label="Susunan laluan potong A4 landscape" viewBox="0 0 297 210">
     <rect x="8.8" y="3.4" width="279.4" height="203.2" fill="none" stroke="#7d7468" strokeDasharray="3 2" strokeWidth=".3"/>
     <g fill="none" stroke="#c60000" strokeWidth=".3">{preview.paths.map((p,i)=><path key={i} d={'M'+p.map(([x,y])=>x+' '+y).join('L')+'Z'}/>)}</g>
    </svg>
    <footer>{preview.sheet.orders.map(order=><span key={order.task_id}>{order.order_reference} · {order.quantity} pcs</span>)}</footer>
   </>}
  </dialog>
  <dialog ref={confirmDialog} className="acp-dialog acp-cutter-preview" onClose={()=>setConfirmation(null)}>
   {confirmation&&<><header><strong>{confirmation.action==='complete'?'Sahkan Siap Cut':'Batal sheet'} · {sheetLabel(confirmation.sheet)}</strong></header>
    {confirmation.action==='complete'?<p>Sahkan semua keping dalam sheet ini sudah dipotong.</p>:
     <label>Sebab pembatalan<textarea value={reason} maxLength={300} onChange={e=>setReason(e.target.value)}/></label>}
    <footer><button type="button" className="btn btn-outline" disabled={busy} onClick={()=>setConfirmation(null)}>Kembali</button>
     <button type="button" className="btn btn-primary" disabled={busy||(confirmation.action==='cancel'&&reason.trim().length<3)}
      onClick={()=>void act(confirmation.action,confirmation.sheet)}>Sahkan</button></footer>
   </>}
  </dialog>
 </section>;
}
