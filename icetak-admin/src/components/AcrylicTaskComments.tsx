import {useCallback,useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {phoneDigits} from './command-center/contracts';
import WhatsAppShortcuts from './command-center/WhatsAppShortcuts';
import {clickupRequest} from '../lib/taskDashboard';

type Comment = {id:string;date:string;author:string;text:string};
type Cursor = {date:string;id:string};
type CommentPage = {comments:Comment[];next_cursor:Cursor|null;phone?:string|null;comments_unavailable?:boolean};
const isProductionNote = (comment:Comment) => /(?<![#\p{L}\p{N}_])#nota(?![\p{L}\p{N}_])/iu.test(comment.text);

function autoBriefBody(text:string,taskId:string) {
 const [marker,...lines]=text.trim().split(/\r?\n/);
 const prefixes=['[iCetak-AutoBrief:'+taskId,'[iCetak-AutoBrief-Acrylic:'+taskId];
 const matches=prefixes.some(prefix=>marker===prefix+']'||(marker.startsWith(prefix+':')&&marker.endsWith(']')));
 return matches?lines.join('\n').trim():'';
}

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

export default function AcrylicTaskComments({taskId,updatedAt,refresh,children,summary}:{taskId:string;updatedAt:string;refresh:number;children?:ReactNode;summary?:ReactNode}) {
 const showAutoBrief=children!=null;
 const section = useRef<HTMLElement>(null);
 const artwork = useRef<HTMLDivElement>(null);
 const dialog = useRef<HTMLDialogElement>(null);
 const request = useRef(0);
 const [nearby,setNearby] = useState(showAutoBrief);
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
   let hasNote=false,hasBrief=false;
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
    hasNote ||= result.comments.some(isProductionNote);
    hasBrief ||= showAutoBrief && result.comments.some(comment=>autoBriefBody(comment.text,taskId));
    if (cursor || (hasNote && (!showAutoBrief || hasBrief))) break;
   } while (next);
  } catch {
   if (sequence === request.current) setError('Komen ClickUp gagal dimuat.');
  } finally {
   if (sequence === request.current) setLoading(false);
  }
 },[taskId,showAutoBrief]);

 useEffect(()=>{
  const target = artwork.current ?? section.current;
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
  const timer=setTimeout(()=>void load(),showAutoBrief?90:0);
  return ()=>{clearTimeout(timer);request.current++;};
 },[nearby,updatedAt,refresh,load,showAutoBrief]);

 const brief=showAutoBrief?page?.comments.map(comment=>autoBriefBody(comment.text,taskId)).find(Boolean):undefined;
 const briefPhone=brief?.match(/^chat whatsapp:[^\r\n]*https:\/\/wa\.me\/(\d{8,15})(?!\d)/im)?.[1];
 const phone=phoneDigits(page?.phone||briefPhone);
 const note = page?.comments.find(isProductionNote);
 const hasHistory = Boolean(page?.comments.length);
 const comments = <section className="acp-comments" ref={section} aria-label="Komen ClickUp">
  {note && <aside className="acp-production-note" aria-label="NOTA PRODUKSI">
   <strong>NOTA PRODUKSI</strong>
   <CommentEntry comment={note} productionNote/>
  </aside>}
  {(hasHistory || phone || error) && <div className="acp-comment-tools">
   {hasHistory && <button type="button" onClick={()=>dialog.current?.showModal()}>Lihat semua komen</button>}
   {error && <button type="button" disabled={loading} onClick={()=>void load()}>Cuba semula komen</button>}
   {!showAutoBrief&&<WhatsAppShortcuts phone={phone} name="customer"/>}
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
 if(!showAutoBrief)return comments;
 return <div className="acp-ai-artwork-layout" ref={artwork}>
  <div className="ac-canvas">{children}</div>
  <aside className="acp-ai-autobrief" aria-label="AutoBrief">
   {summary}
   <div className="ac-contact">
    <h3>Hubungi customer</h3>
    {phone?<><WhatsAppShortcuts phone={phone} name="customer"/><small>+{phone}</small></>:<small>{loading||!page&&!error?'Menyemak nombor…':'Tiada nombor WhatsApp yang disahkan'}</small>}
    {comments}
   </div>
   <details open><summary>AutoBrief</summary>
   {brief?<p className="acp-ai-autobrief-text">{brief.split(/(https:\/\/[^\s<>]+)/gi).map((part,i)=>i%2?<a href={part} key={i} target="_blank" rel="noreferrer">{part.startsWith('https://wa.me/')?'WhatsApp ↗':'Buka pautan ↗'}</a>:part)}</p>:
    <p role="status">{error?'AutoBrief gagal dimuat.':loading||!page?'Memuatkan AutoBrief…':'Tiada AutoBrief untuk task ini.'}</p>}
   </details>
  </aside>
 </div>;
}
