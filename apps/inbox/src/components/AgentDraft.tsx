import {useEffect,useRef,useState} from 'react';
import {Check,ChevronRight,RefreshCw,Sparkles} from 'lucide-react';
import {supabase} from '../lib/supabase';
import type {Conversation} from '../types';
import {ReplySuggestion} from './ReplySuggestion';
import {AgentReferences,type Evidence} from './AgentReferences';
import './AgentDraft.css';

type Row={conversation_id:string;channel:string;display_name:string;kind:string;created_at:string};
type Card={message_id:string;version:string;inactive?:boolean;paused?:boolean;state?:string;active?:boolean;refresh?:boolean;
  text?:string;reason?:string;source?:string;teachable?:boolean;canTeach?:boolean;channels?:string[]};
type Result={card?:Card;rows?:Row[];sent?:boolean;saved?:number;changed?:boolean;same?:boolean;evidence?:Evidence};
const labels:Record<string,string>={draft:'Draf',staff:'Perlu staf',failed:'Gagal',uncertain:'Semak resit',
 REVIEW_FLOW:'Review design',SYSTEM_NOTICE:'Notifikasi'};
const signal=()=>window.dispatchEvent(new Event('agent-desk'));
function manualStep(reason=''){
 if(/review design|aliran review/i.test(reason))return 'Semak status Review design dulu supaya pelanggan tak terima dua balasan.';
 if(/bertindih|identiti|akaun manual/i.test(reason))return 'Semak identiti pelanggan dan order sebelum balas sendiri.';
 if(/bayaran|resit|payment/i.test(reason))return 'Semak transaksi dalam Payments sebelum sahkan apa-apa kepada pelanggan.';
 if(/arahan|polisi|perubahan|draf aktif|tempahan semasa/i.test(reason))return 'Semak arahan terakhir dan rekod order. Ambil alih jika perlu balas sendiri.';
 return '';
}
async function request(action:string,body:Record<string,unknown>={}):Promise<Result>{
 const {data,error}=await supabase.functions.invoke('inbox-agent-draft',{body:{action,...body}});
 if(error||!data?.ok)throw Error(data?.error||'Tak dapat sahkan tindakan. Semak chat dan muat semula.');
 return data;
}

export function AgentQueue({onSelect,selectedId}:{onSelect:(id:string)=>void;selectedId:string|null}){
 const [rows,setRows]=useState<Row[]>(),[group,setGroup]=useState('work'),[error,setError]=useState(false);
 useEffect(()=>{
   let n=0;
   const load=async()=>{
     if(document.hidden)return;
     const token=++n;
     try{
       const response=await request('list');
       if(token===n){setRows(response.rows||[]);setError(false);}
     }catch{if(token===n)setError(true);}
   };
   void load();const timer=window.setInterval(load,30000);
   window.addEventListener('agent-desk',load);document.addEventListener('visibilitychange',load);
   return()=>{n++;window.clearInterval(timer);window.removeEventListener('agent-desk',load);document.removeEventListener('visibilitychange',load);};
 },[]);
 const groups=[['work','Untuk semak'],['REVIEW_FLOW','Review'],['SYSTEM_NOTICE','Notis']];
 const matches=(r:Row,key:string)=>key==='work'?!['REVIEW_FLOW','SYSTEM_NOTICE'].includes(r.kind):key===r.kind;
 const shown=rows?.filter(r=>matches(r,group));
 return <section className="ad-queue" aria-label="Giliran Draf AI">
   <div className="ad-title"><strong>Draf AI</strong><span>24 jam terakhir</span>
    <button onClick={signal} aria-label="Muat semula giliran"><RefreshCw size={14}/></button></div>
   <div className="ad-filters">{groups.map(([key,label])=><button key={key} onClick={()=>setGroup(key)} aria-pressed={group===key}>
     {label} {rows?.filter(row=>matches(row,key)).length}</button>)}</div>
   {error?<p role="alert">Giliran tak dapat dimuatkan. Cuba muat semula.</p>:!shown?<p>Memuatkan chat…</p>:
    !shown.length?<p>Tiada chat dalam senarai ini.</p>:shown.map(row=>
     <button className="ad-row" key={row.conversation_id} aria-current={row.conversation_id===selectedId}
       onClick={()=>onSelect(row.conversation_id)}>
       <span><strong>{row.display_name||'Pelanggan'}</strong><small>{row.channel==='whatsapp'?'WhatsApp':'Shopee'} · {labels[row.kind]}</small></span>
       <time>{new Date(row.created_at).toLocaleTimeString('ms-MY',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kuala_Lumpur'})}</time>
       <ChevronRight size={14}/>
     </button>)}
   {rows?.length===200&&<p>200 rekod terkini dipaparkan.</p>}
 </section>;
}

type Props={conversation:Conversation;ready:boolean;occupied:boolean;expired:boolean;onPick:(text:string)=>void;jump?:(id:string)=>void};
export function AgentDraft(props:Props){
 const messages=props.conversation.messages;
 const last=messages[messages.length-1];
 if(!props.ready||!last||['pending','unknown','failed'].includes(last.status||''))return null;
 return <Desk key={props.conversation.id+':'+last.id+':'+last.content} {...props} lastId={last.id}/>;
}
function Desk({conversation,lastId,ready,occupied,expired,onPick,jump}:Props&{lastId:string}){
 const [evidence,show]=useState<Evidence>(),[stale,setStale]=useState(false);
 const [card,setCard]=useState<Card>(),[mode,setMode]=useState(''),[text,edit]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('');
 const [refresh,reload]=useState(0);
 const lock=useRef(false);
 const id=conversation.id;
 useEffect(()=>{
   let live=true,timer=0,attempt=0;
   async function read(){
     try{
       const {card:next}=await request('view',{conversation_id:id});
       if(!live||!next)return;
       if(!next.inactive&&next.message_id!==lastId){setCard(undefined);setError('Chat berubah. Buka semula chat terkini.');return;}
       setCard(next);
       if(['queued','working','sending'].includes(next.state||'')&&attempt++<22)timer=window.setTimeout(read,4000);
     }catch{if(live)setError('Draf belum dapat dimuatkan. Cuba semula.');}
   }
   void read();
   return()=>{live=false;window.clearTimeout(timer);};
 },[id,lastId,refresh]);
 function update(){setMode('');show(undefined);setStale(false);setCard(undefined);reload(n=>n+1);}
 async function act(action:string,pick?:string){
   if(lock.current||!card)return;
   if(action==='teach'&&!window.confirm('Simpan ayat ini untuk semua padanan yang sama di '+(card.channels||[conversation.channel]).join(' dan ')+'? Tiada mesej dihantar.'))return;
   lock.current=true;setBusy(true);setNote('');setError('');
   try{
     const response=await request(action,{conversation_id:id,message_id:lastId,version:card.version,pick,
       before:card.text,text:['edit','teach'].includes(action)?text.trim():undefined,
       approved:action==='approve'||action==='edit',publish:action==='teach'});
     if(action==='references'){
       show(response.evidence);setStale(!!response.changed);
       return;
     }
     setNote(response.sent?'Diterima penyedia. Semak status di chat.':response.saved?
       (response.changed?'Ayat disimpan. Chat dah berubah.':'Ayat disimpan untuk padanan seterusnya. Tiada mesej dihantar.'):
       action==='generate'?(response.same&&!card.text?'':response.same?'Tiada perubahan pada draf.':'Panduan dan konteks disemak semula.'):
       action==='dismiss'?'Draf diabaikan. Tiada mesej dihantar.':action==='takeover'?'Agent dijeda.':'Agent disambung untuk mesej baharu.');
     update();signal();
     if(response.sent)window.dispatchEvent(new Event('agent-desk-sent'));
   }catch(e){
     setError((e as Error).message);
     if(action!=='teach'){update();signal();}
   }finally{lock.current=false;setBusy(false);}
 }
 if(card?.inactive)return <ReplySuggestion conversation={conversation} ready={ready} onPick={onPick}/>;
 const pending=['queued','working'].includes(card?.state||'');
 const check=['sending','uncertain','creating'].includes(card?.state||'');
 const routed=card?.reason==='REVIEW_FLOW'||card?.reason==='SYSTEM_NOTICE';
 const active=card?.active;
 const manual=active&&!card?.text&&manualStep(card?.reason);
 if(!active&&!pending&&!check&&!card?.paused&&!routed&&!note&&!error)return null;
 const blocked=busy||occupied||expired||stale;
 return <section className="ad-draft" aria-label="Cadangan Admin Pelanggan">
   <div className="ad-title"><Sparkles size={14}/><strong>{routed?labels[card!.reason!]:card?.paused?'Agent dijeda':
     pending?'Mengumpul mesej…':check?'Semak resit':active&&card?.text?'Cadangan AI':active?'Perlu staf':'Draf AI'}</strong>
     {active&&<span>{card?.source||'Panduan kedai'} · Belum dihantar</span>}
     {!mode&&<button disabled={busy} aria-label="Muat semula draf" onClick={()=>{setError('');setNote('');update();}}><RefreshCw size={14}/></button>}
   </div>
   {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
   {check&&<p>Semak status penghantaran dahulu. Jangan hantar semula.</p>}
   {routed&&<p>{card?.reason==='REVIEW_FLOW'?'Semak di Review design.':'Notifikasi sistem. Tiada balasan diperlukan.'}</p>}
   {active&&card?.reason&&<small>{card.state==='failed'?'Sambungan terganggu. Cuba Jana semula.':card.reason}</small>}
   {active&&!card?.text&&!mode&&card?.state!=='failed'&&<p>{manual||(card?.refresh?
     'Semakan ini guna teks sahaja. Tiada caj GPT atau Vision dan tiada mesej dihantar.':
     'Semak mesej dan lampiran terakhir. Jika perlu balas, pilih Ambil alih dan taip di ruang mesej.')}</p>}
   {active&&!mode&&<div><button className="ad-toggle" disabled={busy} aria-expanded={!!evidence}
    onClick={()=>evidence?show(undefined):void act('references')}>{evidence?'Tutup rujukan AI':'Lihat rujukan AI'}</button>
    {stale&&<p className="ad-warn">Rujukan berubah. Jana semula sebelum hantar.</p>}
    {evidence&&<AgentReferences e={evidence} conversation={conversation} busy={busy} jump={jump} pick={ref=>void act('generate',ref)}/>}
   </div>}
   {mode?<div>
      <label>{mode==='teach'?'Ayat umum untuk padanan seterusnya · '+card?.channels?.join(' dan '):'Balasan untuk chat ini sahaja'}
        <textarea autoFocus rows={3} maxLength={mode==='teach'?600:2000} disabled={busy}
         value={text} onChange={e=>edit(e.target.value)}/></label>
      {mode==='teach'&&<small>Jangan letak nama pelanggan, harga, butiran bayaran atau janji siap.</small>}
      <div className="ad-actions"><button className="ad-primary" disabled={busy||!text.trim()||text.trim()===card?.text||(mode==='edit'&&blocked)}
          onClick={()=>void act(mode)}>{mode==='teach'?'Simpan & guna':'Hantar balasan'}</button>
        <button disabled={busy} onClick={()=>{setMode('');setError('');}}>Batal</button></div>
   </div>:<>
     {active&&card?.text&&<p className="ad-copy">{card.text}</p>}
     {active&&card?.text&&occupied&&<small>Kosongkan ruang mesej atau lampiran dahulu.</small>}
     <div className="ad-actions">
      {active&&card?.text&&<>
       <button className="ad-primary" disabled={blocked} onClick={()=>void act('approve')}><Check size={14}/>Lulus &amp; Hantar</button>
       <button disabled={blocked} onClick={()=>{edit(card.text!);setMode('edit');}}>Edit &amp; Hantar</button>
      </>}
      {active&&!manual&&<button disabled={busy} onClick={()=>void act('generate')}>Jana semula</button>}
      {active&&card?.teachable&&card.canTeach&&card.text&&<button disabled={busy} onClick={()=>{edit(card.text!);setMode('teach');}}>Ajar AI</button>}
      {active&&card?.text&&card.canTeach&&!card.teachable&&<a href="/?admin=v2&view=ai-dashboard&ai_tab=knowledge" target="_blank" rel="noreferrer">Urus FAQ ↗</a>}
      {active&&<button disabled={busy} onClick={()=>void act('dismiss')}>Abaikan</button>}
      {(active||pending||card?.paused)&&!check&&<button disabled={busy} onClick={()=>void act(card?.paused?'resume':'takeover')}>{card?.paused?'Selesai & sambung agent':'Ambil alih'}</button>}
     </div>
   </>}
   {busy&&<small role="status">Sedang diproses…</small>}
 </section>;
}
