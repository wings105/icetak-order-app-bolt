import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import {knowledgeApi} from '../lib/knowledgeApi';

type Draft={title:string;answer:string;category:string;product_scope:string;keywords:string;aliases:string;
  channels:string[];source:string;review_note:string};
type Article={id:string;version:number;draft:Draft;published?:Draft;published_version?:number};
type Result={mayUseGPT?:boolean;ack?:string;text:string;action:string;reason:string;source:string;kind?:string;link?:string;policy:string;
  faq?:{id:string;title:string;version:number;reference:string;match:string}};
type Test={result:Result;article?:Article;editable?:boolean};
const knowledge='/?admin=v2&view=ai-dashboard&ai_tab=knowledge';
const labels:Record<string,string>={whatsapp:'WhatsApp',shopee:'Shopee'};
const uniqueLines=(text:string)=>Array.from(new Set(text.split('\n').map(s=>s.trim()).filter(Boolean))).join('\n');

async function simulate(action:'test'|'preview',payload:object):Promise<Test>{
 const {data,error}=await supabase.functions.invoke('customer-agent',{body:{action,payload}});
 if(error||!data?.ok)throw Error(data?.error||'Ujian gagal. Semak sambungan dan akses.');
 return data;
}
function initialDraft(message:string,channel:string,test:Test):Draft{
 const {result,article}=test;
 const plain=result.link?result.text.replace(result.link,'').trim():result.text;
 const draft=article?structuredClone(article.draft):{
   title:message.slice(0,200),answer:plain,category:result.link?'Cara checkout':'Admin Pelanggan',
   product_scope:result.kind&&message.toLowerCase().includes(result.kind)?result.kind:'',
   keywords:'',aliases:'',channels:[channel],source:'Panduan pemilik · Admin Pelanggan',review_note:''
 };
 if(draft.title.trim()!==message)draft.aliases=uniqueLines(draft.aliases+'\n'+message);
 return draft;
}
function suggestions(question:string,res:Result){
 const names:Record<string,string>={edible:'edible',acrylic:'acrylic',burnaway:'burn away',printed:'printed topper',wafer:'wafer',mirror:'Mirror Gold Artpaper'};
 const product=names[res.kind||''];
 if(res.link&&product){
   const destination=res.link.startsWith('https://shopee.com.my/')?' di Shopee':' di website';
   return ['Macam mana nak order ','Camne nak beli ','Cara checkout ','Mcm mana nk tempah '].map(prefix=>prefix+product+destination);
 }
 return [question.replace(/\bmacam mana\b/ig,'mcm mana').replace(/\bnak\b/ig,'nk').replace(/\bdalam\b/ig,'dlm'),
   question.replace(/\bmcm mana\b/ig,'macam mana').replace(/\bnk\b/ig,'nak').replace(/\bdlm\b/ig,'dalam')].filter(s=>s!==question);
}

export default function CustomerAnswerTest({manage}:{manage:boolean}){
 const [message,setMessage]=useState('mcm mana nk order edible dlm shopee');
 const [channel,setChannel]=useState('whatsapp');
 const [test,setTest]=useState<Test>();
 const [row,setRow]=useState<Article>();
 const [draft,setDraft]=useState<Draft>();
 const [proposed,setProposed]=useState<Result>();
 const [busy,setBusy]=useState(false),[note,setNote]=useState(''),[error,setError]=useState('');
 const [dirty,setDirty]=useState(false),lock=useRef(false);
 const question=message.trim();
 const result=test?.result;
 const editing=!!draft;
 const changed=!!row?.published&&row.version!==row.published_version;
 const editable=test?.editable===true;
 useEffect(()=>{
   if(!dirty)return;
   const prevent=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
   window.addEventListener('beforeunload',prevent);
   return()=>window.removeEventListener('beforeunload',prevent);
 },[dirty]);
 function reset(){
   setError('');setNote('');setTest(undefined);setProposed(undefined);setRow(undefined);setDirty(false);setDraft(undefined);
 }
 function startEdit(){
   if(!test||!manage)return;
   const form=initialDraft(question,channel,{...test,article:row});
   setDraft(form);setDirty(!row||row.draft.aliases!==form.aliases);setError('');setNote('');
 }
 function change(patch:Partial<Draft>){
   setDraft(v=>v&&({...v,...patch}));setDirty(true);setProposed(undefined);setNote('');setError('');
 }
 async function run(action:'test'|'preview'|'save'|'publish'){
   if(lock.current)return;
   lock.current=true;setBusy(true);setError('');setNote('');
   try{
     const payload={message:question,channel};
     if(action==='test'){
       setTest(undefined);setRow(undefined);
       const current=await simulate('test',payload);
       setTest(current);setRow(current.article);
       return;
     }
     if(!manage||!draft)return;
     const doc={...draft,aliases:uniqueLines(draft.aliases)};
     if(!doc.answer.trim()||!doc.title.trim()||!doc.source.trim()||doc.aliases.length>2000)
       throw Error('Lengkapkan tajuk, jawapan dan sumber. Had soalan alternatif ialah 2,000 aksara.');
     if(action==='publish'||action==='preview'){
       const checked=await simulate('preview',{...payload,draft:doc,id:row?.id});
       setProposed(checked.result);
       if(action==='preview')return;
       if(!window.confirm('Terbitkan jawapan ini ke Knowledge untuk '+doc.channels.map(c=>labels[c]).join(' dan ')+'? Ia akan digunakan untuk soalan yang sepadan. Suis Auto kekal seperti sekarang.'))return;
     }
     let saved=row;
     if(dirty||!saved){
       saved=(await knowledgeApi({action:'save',id:row?.id,version:row?.version,draft:doc})).row as Article;
       setRow(saved);setDirty(false);setDraft(saved.draft);
       setNote('Draf disimpan. Jawapan yang sedang digunakan belum berubah.');
     }
     if(action==='save')return;
     const published=(await knowledgeApi({action:'publish',id:saved.id,version:saved.version})).row as Article;
     setNote('Jawapan rasmi diterbitkan · v'+published.published_version+'.');
     setDraft(undefined);setProposed(undefined);setTest(undefined);setRow(undefined);
     const current=await simulate('test',payload);
     setTest(current);setRow(current.article);
     if(current.result.faq?.id!==published.id||current.result.faq?.version!==published.published_version)
       throw Error('FAQ sudah terbit tetapi ujian ini guna sumber lain. Semak padanan sebelum guna Auto.');
     setNote('Jawapan rasmi v'+published.published_version+' digunakan dalam ujian semula.');
   }catch(e){
     const msg=(e as Error).message;
     setError(msg.includes('VERSION_CONFLICT')?'Artikel sudah diubah oleh admin lain. Salin teks jika perlu, tutup editor dan uji semula.':msg);
   }finally{lock.current=false;setBusy(false);}
 }
 return <section className="ca-test">
   <h3>Uji mesej</h3><p>Semak SOP, FAQ dan katalog tanpa GPT, penghantaran atau order sebenar.</p>
   <label>Saluran<select disabled={busy||editing} value={channel} onChange={e=>{reset();setChannel(e.target.value);}}>
     <option value="whatsapp">WhatsApp</option><option value="shopee">Shopee</option></select></label>
   <label>Mesej contoh<textarea disabled={busy||editing} rows={3} maxLength={800} value={message} onChange={e=>{reset();setMessage(e.target.value);}}/></label>
   {!editing&&<div className="ca-row">
     <button className="ca-main" disabled={busy||!question} onClick={()=>void run('test')}>{result?'Uji semula':'Lihat jawapan'}</button>
     {manage&&editable&&<button onClick={startEdit} disabled={busy}>Betulkan jawapan</button>}
   </div>}
   {result&&<><div className="ca-reply" role="status">{result.text||result.reason}<small>{result.source}</small></div>
     {result.mayUseGPT&&<p>Dalam Auto, GPT boleh bantu faham soalan ini jika akses dan kuota tersedia. Ujian teks ini guna SOP sahaja.</p>}
     {result.ack&&<div className="ca-ack"><small>Jika masih perlu staf dan Auto dibenarkan · sekali sahaja</small>{result.ack}</div>}
     <details><summary>Lihat sumber jawapan</summary>
      {result.faq?<><b>{result.faq.title} · v{result.faq.version}</b><p>{result.faq.reference}</p>
       <small>{result.faq.match==='exact'?'Padanan tajuk atau soalan alternatif':'Padanan kata kunci'}</small></>
       :<p>{result.source} · {result.policy}{result.reason?' · '+result.reason:''}</p>}
      {result.link&&<a href={result.link} target="_blank" rel="noreferrer">Buka pautan produk yang disahkan</a>}
      <p><a href={knowledge} target="_blank" rel="noreferrer">Buka Knowledge dan sejarah versi</a></p>
     </details>
     {!manage&&<small>Hanya pengurus Knowledge boleh membetulkan jawapan.</small>}
     {manage&&!editable&&<small>Kes ini ikut semakan khas. FAQ tidak boleh mengubah harga, status, bayaran atau tindakan order.</small>}
   </>}
   {draft&&manage&&test&&<fieldset className="ca-editor" disabled={busy}>
     <legend>{row?'Edit FAQ':'Jawapan baharu'}</legend>
     {row&&!row.published&&<p role="status">Draf belum diterbitkan ditemui. Semak dahulu sebelum guna sebagai jawapan rasmi.</p>}
     {changed&&<p role="status">Ada draf lebih baharu daripada jawapan aktif. Semak semua perubahan sebelum terbit.</p>}
     {draft.review_note&&<p role="alert">Selesaikan nota semakan dalam <a href={knowledge}>Knowledge</a> dahulu. {draft.review_note}</p>}
     <label>Tajuk FAQ<input type="text" maxLength={200} value={draft.title} onChange={e=>change({title:e.target.value})}/></label>
     <label>Jawapan rasmi<textarea rows={5} maxLength={4000} value={draft.answer} onChange={e=>change({answer:e.target.value})}/></label>
     <small>Jangan masukkan data pelanggan atau harga tetap. {result?.link?'Pautan produk ditambah automatik daripada katalog.':'Sistem menyemak pautan produk semasa checkout.'}</small>
     <label>Sumber rujukan<input type="text" maxLength={1000} value={draft.source} onChange={e=>change({source:e.target.value})}/></label>
     <label>Produk berkaitan<input type="text" placeholder="Contoh: edible, icing sheet" maxLength={300} value={draft.product_scope} onChange={e=>change({product_scope:e.target.value})}/></label>
     <div className="ca-row">{Object.entries(labels).map(([key,name])=><label key={key} className="ca-check">
       <input type="checkbox" checked={draft.channels.includes(key)} disabled={key===channel} onChange={e=>change({channels:e.target.checked?[...draft.channels,key]:draft.channels.filter(c=>c!==key)})}/>{name}
     </label>)}</div>
     <details open><summary>Ajar AI untuk soalan serupa</summary>
       <p>Tambah ayat dengan maksud yang sama, satu setiap baris. Semak ejaan produk dan saluran sebelum terbit.</p>
       <label>Soalan alternatif<textarea rows={3} maxLength={2000} value={draft.aliases} onChange={e=>change({aliases:e.target.value})}/></label>
       <div className="ca-row">{suggestions(question,test.result).filter(s=>![question,draft.title,...draft.aliases.split('\n')].includes(s)).map(s=>
        <button key={s} onClick={()=>change({aliases:uniqueLines(draft.aliases+'\n'+s)})}>+ {s}</button>)}</div>
     </details>
     <div className="ca-row">
       <button onClick={()=>void run('preview')}>Uji draf</button>
       <button disabled={!dirty} onClick={()=>void run('save')}>Simpan draf</button>
       <button onClick={()=>{if(dirty&&!window.confirm('Tutup tanpa simpan perubahan?'))return;setDraft(undefined);setDirty(false);setProposed(undefined);setError('');}}>Tutup editor</button>
     </div>
     {proposed&&<div className="ca-reply" role="status"><small>Pratonton draf</small>{proposed.text}</div>}
     <button className="ca-main" disabled={!!draft.review_note||(!dirty&&!!row?.published&&!changed)} onClick={()=>void run('publish')}>Simpan sebagai jawapan rasmi</button>
   </fieldset>}
   {busy&&<small role="status">Sedang menyemak…</small>}{note&&<p role="status">{note}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
