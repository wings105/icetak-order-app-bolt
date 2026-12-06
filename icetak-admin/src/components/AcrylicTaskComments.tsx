import {useCallback,useEffect,useRef,useState} from 'react';
import {clickupRequest} from '../lib/taskDashboard';

type Comment = {id:string;date:string;author:string;text:string};
type Cursor = {date:string;id:string};
type CommentPage = {comments:Comment[];next_cursor:Cursor|null};

function CommentEntry({comment}:{comment:Comment}) {
 const timestamp = Number(comment.date);
 return <div className="acp-comment-entry">
  <small>{comment.author || 'ClickUp'}{timestamp > 0 && <> · {new Date(timestamp).toLocaleString('en-MY', {
   timeZone:'Asia/Kuala_Lumpur', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit',
  })}</>}</small>
  <p>{comment.text || 'Komen tanpa teks. Semak lampiran di ClickUp.'}</p>
 </div>;
}

export default function AcrylicTaskComments({taskId,updatedAt}:{taskId:string;updatedAt:string}) {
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
   const result:CommentPage = await clickupRequest({action:'comments',task_id:taskId,...(cursor ? {cursor} : {})});
   if (sequence !== request.current) return;
   setPage(current => cursor && current ? {
    ...result,
    comments:[...current.comments,...result.comments.filter(comment=>!current.comments.some(existing=>existing.id===comment.id))],
   } : result);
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
 },[nearby,updatedAt,load]);

 const latest = page?.comments[0];
 return <section className="acp-comments" ref={section} aria-label="Komen terakhir">
  <strong>Komen terakhir</strong>
  {latest ? <CommentEntry comment={latest}/> : <p>{error || (page ? 'Tiada komen.' : 'Memuatkan komen…')}</p>}
  {error && !page && <button type="button" disabled={loading} onClick={()=>void load()}>Cuba semula</button>}
  {latest && <button type="button" onClick={()=>dialog.current?.showModal()}>Lihat semua komen</button>}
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
