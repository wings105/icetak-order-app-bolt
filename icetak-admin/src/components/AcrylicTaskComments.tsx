import {useCallback,useEffect,useRef,useState} from 'react';
import WhatsAppShortcuts from './command-center/WhatsAppShortcuts';
import {clickupRequest} from '../lib/taskDashboard';

type Comment = {id:string;date:string;author:string;text:string};
type Cursor = {date:string;id:string};
type CommentPage = {comments:Comment[];next_cursor:Cursor|null;phone?:string|null;comments_unavailable?:boolean};
const isProductionNote = (comment:Comment) => /(?<![#\p{L}\p{N}_])#nota(?![\p{L}\p{N}_])/iu.test(comment.text);

function CommentEntry({comment,productionNote=false}:{comment:Comment;productionNote?:boolean}) {
 const legacyApproval=/^Design Acrylic diluluskan oleh [^\r\n]+\./i.test(comment.text);
 let text=legacyApproval?comment.text.replace(/^Fail diluluskan:[ \t]+https:\/\/\S+[ \t]*$/gim,'').trim():comment.text;
 if(productionNote){
  if(legacyApproval)text=text.replace(/^Design Acrylic diluluskan oleh [^\r\n]+\.\r?\n*/i,'');
  text=text.replace(/(^|\s)#nota(?=\s|$)/giu,'$1').trim();
 }
 const timestamp = Number(comment.date);
 return <div className="acp-comment-entry">
  <small>{comment.author || 'ClickUp'}{timestamp > 0 && <> · {new Date(timestamp).toLocaleString('en-MY', {
   timeZone:'Asia/Kuala_Lumpur', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit',
  })}</>}</small>
  <p>{text || 'Komen tanpa teks. Semak lampiran di ClickUp.'}</p>
 </div>;
}

export default function AcrylicTaskComments({taskId,updatedAt,refresh}:{taskId:string;updatedAt:string;refresh:number}) {
 const section = useRef<HTMLElement>(null);
 const dialog = useRef<HTMLDialogElement>(null);
 const request = useRef(0);
 const [nearby,setNearby] = useState(false);
 const [page,setPage] = useState<CommentPage|null>(null);
 const [loading,setLoading] = useState(false);
 const [error,setError] = useState('');

 const load = useCallback(async (cursor?:Cursor) => {
  const sequence = ++request.current;
  setLoading(true);
  setError('');
  try {
   let next = cursor;
   const seen = new Set<string>();
   // Search newest-first across ClickUp pages, reusing those pages in the history dialog.
   do {
    if (next) {
     const key = `${next.date}:${next.id}`;
     if (seen.has(key)) throw Error('Cursor komen ClickUp berulang.');
     seen.add(key);
    }
    const result:CommentPage = await clickupRequest(next
     ? {action:'comments',task_id:taskId,cursor:next}
     : {action:'card_details',task_id:taskId});
    if (sequence !== request.current) return;
    const append = Boolean(next);
    setPage(current => append && current ? {
     ...current,
     next_cursor:result.next_cursor,
     comments:[...current.comments,...result.comments.filter(comment=>!current.comments.some(existing=>existing.id===comment.id))],
    } : result);
    if (result.comments_unavailable) throw Error('Komen ClickUp gagal dimuat.');
    next = result.next_cursor ?? undefined;
    if (cursor || result.comments.some(isProductionNote)) break;
   } while (next);
  } catch {
   if (sequence === request.current) setError('Komen ClickUp gagal dimuat.');
  } finally {
   if (sequence === request.current) setLoading(false);
  }
 },[taskId]);

 useEffect(()=>{
  const target = section.current;
  if (!target) return;
  if (typeof IntersectionObserver === 'undefined') {setNearby(true);return;}
  const observer = new IntersectionObserver(entries=>{
   if (entries.some(entry=>entry.isIntersecting)) {
    setNearby(true);
    observer.disconnect();
   }
  },{rootMargin:'160px'});
  observer.observe(target);
  return ()=>observer.disconnect();
 },[]);

 useEffect(()=>{
  if (!nearby) return;
  void load();
  return ()=>{request.current++;};
 },[nearby,updatedAt,refresh,load]);

 const note = page?.comments.find(isProductionNote);
 const hasHistory = Boolean(page?.comments.length);
 return <section className="acp-comments" ref={section} aria-label="Komen ClickUp">
  {note && <aside className="acp-production-note" aria-label="NOTA PRODUKSI">
   <strong>NOTA PRODUKSI</strong>
   <CommentEntry comment={note} productionNote/>
  </aside>}
  {(hasHistory || page?.phone || error) && <div className="acp-comment-tools">
   {hasHistory && <button type="button" onClick={()=>dialog.current?.showModal()}>Lihat semua komen</button>}
   {error && <button type="button" disabled={loading} onClick={()=>void load()}>Cuba semula komen</button>}
   <WhatsAppShortcuts phone={page?.phone} name="customer"/>
  </div>}
  <dialog className="acp-comment-dialog" ref={dialog} aria-label="Komen ClickUp" onClick={event=>{
   if(event.target === event.currentTarget) event.currentTarget.close();
  }}>
   <header><strong>Komen ClickUp</strong><button type="button" aria-label="Tutup komen" onClick={()=>dialog.current?.close()}>✕</button></header>
   <div className="acp-comment-history">
    {page?.comments.map(comment=><CommentEntry key={comment.id} comment={comment}/>)}
    {error && <p role="alert">{error}</p>}
   </div>
   {page?.next_cursor && <footer><button type="button" disabled={loading} onClick={()=>void load(page.next_cursor!)}>
    {loading ? 'Memuatkan…' : 'Muatkan komen lama'}
   </button></footer>}
  </dialog>
 </section>;
}
