import {ackLabel} from '../components/StaffQueue';
import CustomerHabits from './CustomerHabits';
import CustomerConversationTest from './CustomerConversationTest';
import CustomerAnswerTest from './CustomerAnswerTest';
import CustomerConcept from './CustomerConcept';
import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import './CustomerAgent.css';

const defaults={buttons:false,intake:true,history:false,autoPay:false,autoCash:false,cashLimit:0};
type Settings={order_options?:typeof defaults;enabled:boolean;revision:number;shopee:string;whatsapp:string;daily_limit:number;vision_limit:number;vision_enabled:boolean};
type Result={ackStatus?:string;ack?:string;route?:string;order_no?:string;text?:string;reason?:string;source?:string;action?:string;engine?:string;policy?:string;visual?:string};
type Job={id:string;conversation_id:string;display_name:string;channel:string;question:string;result:Result;paused:boolean;
 state:string;reason?:string;created_at:string;receipt?:string;draft_id?:string};
type ResponseData={data:{settings:Settings;jobs:Job[];counts:Record<string,number>;used:number;vision_used:number;test_used:number;paused:{conversation_id:string;actor:string}[]};
 manage:boolean;takeover:boolean;ai:boolean;model:string;visionModel?:string;rules:string[];products:Record<string,{detail:string;how:string;slug:string}>;result:Result};
const states:Record<string,string>={queued:'Menunggu',working:'Memproses',draft:'Draf',staff:'Perlu staf',skipped:'Dilangkau',
 sending:'Menghantar',sent:'Diterima penyedia',creating:'Menyediakan order',created:'Draf order dibuat',failed:'Gagal',uncertain:'Semak resit'};
const modes=['off','draft','auto'];
const names:Record<string,string>={edible:'Edible Image',wafer:'Wafer Paper',printed:'Cake Topper',mirror:'Mirror Gold Artpaper',acrylic:'Acrylic',burnaway:'Burn Away Combo'};
const describe=(r:Result)=>r.route==='pickup'?'Cash Counter · '+r.order_no:r.route==='prepaid'?'Prepaid · semak bayaran':r.route==='staff'?'Draf menunggu kelulusan staf':r.text||(r.action==='pickup'?'Draf pickup tunai':r.action==='prepaid'?'Draf prepaid':r.reason);
const chat=(id:string)=>'/inbox/?conversation='+encodeURIComponent(id);
async function api(action:string,payload:object={}):Promise<ResponseData>{
 const {data,error}=await supabase.functions.invoke('customer-agent',{body:{action,payload}});
 if(data?.data?.error==='STALE_SETTINGS')throw Error('Tetapan dah berubah. Muat semula dulu.');
 if(data?.data?.error==='STALE_HANDOFF')throw Error('Semak chat dalam giliran staf di bahagian atas dan pilih Selesai & sambung agent.');
 if(error||!data?.ok||data?.data?.error)throw Error('Tak dapat jalankan tindakan. Semak akses dan sambungan.');
 return data;
}
export default function CustomerAgent(){
 const [info,setInfo]=useState<ResponseData>(),[form,setForm]=useState<Settings>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [state,setState]=useState(''),[offset,setOffset]=useState(0),[notice,setNotice]=useState('');
 const seq=useRef(0);
 const load=useCallback(async (reset=false)=>{
   const id=++seq.current;
   try{const res=await api('snapshot',{state,offset});
     if(id===seq.current){setInfo(res);setForm(v=>reset||!v?res.data.settings:v);setError('');}
   }catch(e){if(id===seq.current)setError((e as Error).message);}
 },[state,offset]);
 useEffect(()=>{const refresh=()=>void load();window.addEventListener('agent-queue',refresh);return()=>window.removeEventListener('agent-queue',refresh);},[load]);
 useEffect(()=>{void load();const t=window.setInterval(()=>{if(!document.hidden)void load();},30000);
  return()=>{window.clearInterval(t);seq.current++;};},[load]);
 async function act(action:string,payload:object){
  setBusy(true);setError('');setNotice('');
  try{
   await api(action,payload);
   if(action==='pause')window.dispatchEvent(new Event('agent-queue'));
   await load(action==='save');setNotice(action==='save'?'Tetapan disimpan.':'Kawalan chat dikemas kini.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 if(!info||!form)return <section className="auto-panel">{error||'Memuat Admin Pelanggan…'} {error&&<button onClick={()=>void load(true)}>Cuba lagi</button>}</section>;
 const {settings,jobs,counts,paused,used}=info.data;
 const stale=settings.revision!==form.revision;
 const opts={...defaults,...form.order_options};
 const setOpts=(patch:Partial<typeof defaults>)=>{
   const next={...opts,...patch};
   if(!next.intake)next.buttons=false;
   if(!next.buttons){next.autoCash=false;next.autoPay=false;}
   setForm({...form,order_options:next});
 };
 const save=(v:Settings)=>{
   if(v.enabled&&v.whatsapp==='auto'&&v.order_options?.autoCash&&!window.confirm('Pickup dipercayai boleh terus jadi order dan masuk giliran task sebelum bayaran. Had RM'+v.order_options.cashLimit+' setiap order. Teruskan?'))return;
   if(v.vision_enabled&&!settings.vision_enabled&&!window.confirm('Fail yang layak dalam Draft atau Auto akan dihantar ke OpenAI dan boleh dikenakan caj. Aktifkan Vision untuk chat pelanggan?'))return;
   if(v.enabled&&[v.shopee,v.whatsapp].includes('auto')&&!window.confirm('Auto akan membalas pelanggan sebenar dan memproses order ikut suis semasa. Teruskan?'))return;
   void act('save',v);
 };
 const pause=(id:string,on:boolean)=>void act('pause',{conversation_id:id,paused:on});
 return <div className="ca">
  <div className="ca-row"><h2>Admin Pelanggan</h2><span className={'ca-pill '+(settings.enabled?'on':'')}>{settings.enabled?'ON':'OFF'}</span>
   <button disabled={busy} onClick={()=>{setNotice('');void load(true);}}>Muat semula</button>
   {settings.enabled&&info.manage&&<button className="ca-stop" disabled={busy} onClick={()=>save({...settings,enabled:false})}>Matikan semua</button>}
  </div>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {stale&&<p role="alert">Tetapan berubah. Muat semula untuk sambung.</p>}
  <div className="ca-split">
   <section><h3>Kawalan balasan</h3>
    <fieldset disabled={busy||!info.manage||stale}>
    <label className="ca-check"><input type="checkbox" checked={form.enabled} onChange={e=>setForm({...form,enabled:e.target.checked})}/> Aktifkan Admin Pelanggan</label>
    <div className="ca-pair">{(['whatsapp','shopee'] as const).map(k=><label key={k}>{k==='whatsapp'?'WhatsApp':'Shopee'}<select value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}>{modes.map(m=><option key={m} value={m}>{m==='off'?'Off':m==='auto'?'Auto':'Draft'}</option>)}</select></label>)}</div>
    <p>Draft simpan cadangan sahaja. Jika perlu staf dalam Auto, agent boleh hantar satu mesej menunggu dan jeda chat. Semak giliran staf di atas. Tukar tetapan membatalkan kerja yang belum dihantar. Permintaan yang sudah dihantar ke penyedia masih boleh selesai.</p>
    <details><summary>Bila agent mula balas?</summary>
     <p>Agent kumpul mesej WhatsApp dan Shopee dalam chat yang sama sebelum memprosesnya.</p>
     <p>Soalan biasa · 8 saat<br/>Salam sahaja atau detail order · 15 saat<br/>Gambar atau PDF · 20 saat<br/>Butang order WhatsApp · terus masuk semakan</p>
     <p>Setiap mesej baharu memulakan semula kiraan, sehingga 45 saat dari mesej pertama. Masa pemprosesan dan penghantaran bergantung pada giliran dan sambungan.</p>
    </details>
    <label>Had panggilan GPT sehari (MYT)<input type="number" min={0} max={5000} value={form.daily_limit} onChange={e=>setForm({...form,daily_limit:Number(e.target.value)})}/></label>
    <p>{info.ai?'Chat '+info.model+' · Vision '+(info.visionModel||info.model):'GPT tidak tersedia'} · {used} digunakan hari ini · <a href="/?admin=v2&view=openai">OpenAI Control</a></p>
    <div className="ca-vision">
      <label className="ca-check"><input type="checkbox" checked={!!form.vision_enabled} onChange={e=>setForm({...form,vision_enabled:e.target.checked})}/> Baca gambar & PDF pelanggan dengan OpenAI Vision</label>
      <label>Had Vision untuk chat sehari (MYT)<input type="number" min={0} max={100} value={form.vision_limit??10} onChange={e=>setForm({...form,vision_limit:Number(e.target.value)})}/></label>
      <p>Chat {info.data.vision_used??0}/{settings.vision_limit??10} · Ujian {info.data.test_used??0}/5 hari ini. Kedua-duanya dikira dalam had GPT. Tetapkan 0 untuk hentikan semua bacaan fail.</p>
      <p>Draft dan Auto boleh dicaj. Maksimum 3 bacaan setiap chat sehari. Fail tak jelas atau melebihi had masuk Perlu staf.</p>
    </div>
    <details><summary>Order WhatsApp dan pelanggan tetap</summary>
     {([['intake','Ambil order'],['buttons','Hantar ringkasan dan butang pengesahan'],['history','Cadang ikut order siap 90 dan 180 hari'],['autoPay','Prepaid pos · hantar pautan checkout'],['autoCash','Pickup dipercayai · cipta order sebelum bayaran']] as const).map(([key,label])=>
       <label className="ca-check" key={key}><input type="checkbox" checked={opts[key]} disabled={key==='buttons'?!opts.intake:key!=='intake'&&!opts.buttons} onChange={e=>setOpts({[key]:e.target.checked})}/>{label}</label>)}
     <label>Had setiap pickup (RM)<input type="number" min={0} max={5000} step="0.01" value={opts.cashLimit} onChange={e=>setOpts({cashLimit:Number(e.target.value)})}/></label>
     <p>Butang sah 15 minit dalam Auto. Jika kelulusan automatik dimatikan, draf menunggu staf. Pickup perlukan kelulusan profil, rekod bersih dan had positif. Prepaid perlu bayaran disahkan.</p>
     {opts.autoCash&&!opts.cashLimit&&<p role="alert">Isi had pickup dahulu.</p>}
    </details>
    <button className="ca-main" disabled={opts.cashLimit<0||opts.cashLimit>5000||(opts.autoCash&&!opts.cashLimit)||form.vision_limit<0||form.vision_limit>100||!Number.isInteger(form.vision_limit)||form.daily_limit<0||form.daily_limit>5000||!Number.isInteger(form.daily_limit)} onClick={()=>save(form)}>Simpan tetapan</button>
    </fieldset>{!info.manage&&<p>Hanya pengurus boleh ubah tetapan.</p>}
   </section>
   <CustomerAnswerTest manage={info.manage}/>
  </div>
  {info.manage&&<CustomerHabits/>}
  <CustomerConversationTest manage={info.manage} canUpload={info.takeover} available={info.ai&&settings.daily_limit>0&&settings.vision_limit>0} onRead={()=>void load()}/>
  <section><CustomerConcept/></section>
  <section><div className="ca-row"><h3>Aktiviti hari ini</h3><small>MYT · kemas kini setiap 30 saat</small></div>
   <div className="ca-row">{['draft','staff','created','sent','failed','uncertain'].map(s=><button key={s} aria-pressed={state===s} onClick={()=>{setState(state===s?'':s);setOffset(0);}}>{states[s]} <b>{counts[s]||0}</b></button>)}</div>
   <div className="ca-row"><h3>Rekod semua tarikh</h3><select aria-label="Tapis rekod" value={state} onChange={e=>{setState(e.target.value);setOffset(0);}}><option value="">Semua status</option>{Object.entries(states).map(([s,name])=><option key={s} value={s}>{name}</option>)}</select></div>
   {!jobs.length&&<p>Belum ada rekod untuk paparan ini.</p>}
   {jobs.slice(0,30).map(j=><article key={j.id}>
    <div className="ca-row"><strong>{j.display_name}</strong><span className="ca-pill">{states[j.state]}</span><small>{j.channel} · {new Date(j.created_at).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'})}</small></div>
    <p>{j.question}</p>
    {j.result.ackStatus&&<p className="ca-visual">{ackLabel[j.result.ackStatus]}{j.result.ackStatus==='accepted'&&j.result.ack&&<><br/>{j.result.ack}</>}</p>}
    {j.result.visual&&<p className="ca-visual">Vision · {j.result.visual} · Semak fail asal sebelum cetak</p>}
    {['staff','draft','created'].includes(j.state)&&/wording|nama|design|topper|acrylic|akrilik|draft/i.test(j.question)&&<CustomerConcept question={j.question}/>}
    {describe(j.result)&&<div className="ca-reply">{describe(j.result)}<small>{[j.result.source,j.result.engine,j.result.policy].filter(Boolean).join(' · ')}</small></div>}
    {j.reason&&j.reason!==describe(j.result)&&<p>{j.reason}</p>}{j.receipt&&<small>Resit {j.receipt}</small>}
    <div className="ca-row"><a href={chat(j.conversation_id)} target="_blank" rel="noreferrer">Buka chat</a>
     {j.result.text&&['staff','draft'].includes(j.state)&&<button onClick={()=>void navigator.clipboard.writeText(j.result.text!).then(()=>setNotice('Draf disalin. Semak chat terkini sebelum hantar.')).catch(()=>setError('Salin teks secara manual.'))}>Salin draf</button>}
     <button disabled={busy||!info.takeover} onClick={()=>pause(j.conversation_id,!j.paused)}>{j.paused?'Sambung agent':'Ambil alih'}</button>
     {j.draft_id&&<a href="/?admin=v2&view=draft-orders">Semak draf order</a>}
    </div>
   </article>)}
   {(offset>0||jobs.length>30)&&<div className="ca-row"><button disabled={!offset} onClick={()=>setOffset(offset-30)}>Sebelum</button><button disabled={jobs.length<=30} onClick={()=>setOffset(offset+30)}>Seterusnya</button></div>}
  </section>
  {!!paused.length&&<section><h3>Chat diambil alih staf</h3>{paused.map(p=><div className="ca-row" key={p.conversation_id}><a href={chat(p.conversation_id)} target="_blank" rel="noreferrer">Buka chat · {p.actor}</a><button disabled={busy||!info.takeover} onClick={()=>pause(p.conversation_id,false)}>Sambung agent</button></div>)}</section>}
  <section><details><summary>Rujukan AI dan panduan produk</summary>
    {info.rules.map(r=><p key={r}>{r}</p>)}
    {Object.entries(info.products).map(([k,v])=><article key={k}><b>{names[k]}</b><p>Minta {v.detail}. {v.how}</p></article>)}
    <a href="/?admin=v2&view=ai-dashboard&ai_tab=knowledge">Urus FAQ dan rujukan</a>
  </details></section>
 </div>;
}
