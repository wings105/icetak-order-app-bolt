import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {rm} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const path='.qa-agent-desk.mjs';
const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.invalid/inbox/?desk=draft',pretendToBeVisual:true});
const win=dom.window;
globalThis.window=win;globalThis.document=win.document;globalThis.Event=win.Event;
globalThis.HTMLElement=win.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,'navigator',{value:win.navigator,configurable:true});
let accept=false;
win.confirm=()=>accept;
const actions=[];
const initial={state:'draft',message_id:'m1',version:'v1',active:true,text:'Nak saiz berapa ya?',canTeach:true,teachable:true,channels:['whatsapp']};
let card={...initial};
globalThis.__draft=async(name,{body})=>{
 if(name==='inbox-task-clickup'){
   assert.equal(body.action,'options');assert.equal(body.task_id,'qa1234');assert.equal(body.conversation_id,'thread');
   return {data:{ok:true,attachments:[{id:'preview',url:'https://fixture.invalid/preview',name:'Artwork contoh'}]}};
 }
 assert.equal(name,'inbox-agent-draft');
 let res={ok:true};
 if(body.action==='list')res.rows=['draft','REVIEW_FLOW','SYSTEM_NOTICE'].map(kind=>({kind,display_name:kind,channel:'whatsapp',conversation_id:kind,created_at:new Date().toISOString()}));
 else if(body.action==='view')res.card=card;
 else if(body.action==='references'&&card.message_id==='m9')res={ok:true,evidence:{
   match:'none',reason:'Belum ada order yang disahkan.',decision:'Semak slot',choices:[],missing:[],media:[],
   product:{id:'45678',label:'topper acrylic',messageId:'product',at:'2026-01-01T00:00:00Z'}}};
 else if(body.action==='references')res={ok:true,changed:true,evidence:{match:'single',reason:'Padanan sah',decision:'Semak artwork',
   choices:[{kind:'shopee',ref:'260301ABCD1234'},{kind:'shopee',ref:'260302ABCD1234'}],missing:['Sahkan ejaan'],
   media:[{kind:'image',id:'previous',linked:true}],order:{kind:'shopee',ref:'260301ABCD1234',status:'PROCESSED',payment:'paid',summaryId:'summary',
   items:[{id:'item',title:'Acrylic Gold',style:'Gold',size:'A6',quantity:2}],tasks:[{id:'qa1234',itemId:'item',status:'Design Editing',
   brief:{ready:true,wording:'Contoh nama',images:1,missing:[],units:[]}}]}}};
 else{
   actions.push(body);
   if(body.action==='takeover')card={...initial,active:false,paused:true};
   if(body.action==='resume')card={...initial};
   if(body.action==='generate')card={...initial,version:'v2',text:'Saiz apa ya?'};
   if(body.action==='teach'){card={...card,text:body.text};res.saved=2;}
   if(body.action==='dismiss')card={...initial,state:'skipped',active:false};
   if(body.approved){card={...initial,state:'sent',active:false};res.sent=true;}
 }
 return {data:res};
};
try{
 await build({stdin:{contents:"export {AgentDraft,AgentQueue} from './apps/inbox/src/components/AgentDraft.tsx';",resolveDir:process.cwd(),loader:'tsx'},
  outfile:path,bundle:true,platform:'node',format:'esm',mainFields:['module','main'],jsx:'automatic',external:['react','react/jsx-runtime','react-dom'],loader:{'.css':'empty'},
  plugins:[{name:'fixture',setup(b){
   b.onResolve({filter:/\/supabase$/},()=>({path:'fixture',namespace:'fixture'}));
   b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase={functions:{invoke:globalThis.__draft}};'}));
  }}]});
 const {createElement:h,act}=await import('react'),{createRoot}=await import('react-dom/client');
 const {AgentQueue,AgentDraft}=await import(pathToFileURL(process.cwd()+'/'+path));
 const root=createRoot(document.getElementById('root'));
 const find=label=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
 const click=label=>act(async()=>{assert.ok(find(label),label);find(label).click();});
 const type=value=>act(async()=>{
   const area=document.querySelector('textarea');
   Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype,'value').set.call(area,value);
   area.dispatchEvent(new Event('input',{bubbles:true}));
 });
 let selected;
 await act(async()=>root.render(h(AgentQueue,{selectedId:null,onSelect:id=>selected=id})));
 assert.equal(document.querySelectorAll('.ad-row').length,1);
 await click('Review 1');await act(async()=>document.querySelector('.ad-row').click());assert.equal(selected,'REVIEW_FLOW');
 await click('Notis 1');assert.match(document.querySelector('.ad-row').textContent,/Notifikasi/);
 const show=(id='m1',occupied=false)=>act(async()=>root.render(h(AgentDraft,{conversation:{id:'thread',channel:'whatsapp',messages:[{id,content:'test',direction:'inbound'}]},ready:true,occupied,expired:false})));
 await show();assert.ok(find('Lulus & Hantar'));await show('m1',true);assert.ok(find('Lulus & Hantar').disabled);await show();
 await click('Jana semula');assert.match(document.body.textContent,/Saiz apa ya/);
 await click('Ajar AI');await type('Nak berapa inci ya?');await click('Simpan & guna');assert.equal(actions.length,1);
 accept=true;await click('Simpan & guna');assert.equal(actions.at(-1).publish,true);assert.equal(actions.at(-1).approved,false);
 await click('Ambil alih');assert.equal(find('Lulus & Hantar'),undefined);
 await click('Selesai & sambung agent');await click('Edit & Hantar');await type('Tukar ayat');
 await show('m2');assert.equal(document.querySelector('textarea'),null);assert.equal(find('Lulus & Hantar'),undefined);
 assert.equal(actions.filter(a=>a.approved).length,0);
 await show();await click('Edit & Hantar');await type('Untuk saiz berapa?');await click('Hantar balasan');
 assert.equal(actions.at(-1).action,'edit');assert.equal(actions.at(-1).text,'Untuk saiz berapa?');
 assert.equal(actions.at(-1).before,initial.text);assert.equal(find('Lulus & Hantar'),undefined);
 card={...initial,message_id:'m3'};await show('m3');
 await act(async()=>{const button=find('Lulus & Hantar');button.click();button.click();});
 assert.equal(actions.filter(x=>x.action==='approve').length,1);
 card={...initial,message_id:'m4'};await show('m4');await click('Abaikan');assert.equal(find('Lulus & Hantar'),undefined);
 card={...initial,message_id:'m5',state:'staff',text:'',teachable:false};await show('m5');assert.ok(find('Jana semula'));assert.equal(find('Lulus & Hantar'),undefined);
 assert.doesNotMatch(document.body.textContent,/Belum ada ayat|Ajar AI di Knowledge/);
 card={...card,message_id:'m6',reason:'Review design sedang dikendalikan oleh aliran review'};await show('m6');
 assert.match(document.body.textContent,/dua balasan/);assert.equal(find('Jana semula'),undefined);
 assert.equal(find('Lulus & Hantar'),undefined);assert.equal(document.querySelector('a'),null);
 card={...card,message_id:'m8',refresh:true,reason:'Tetapan berubah.'};await show('m8');
 assert.match(document.body.textContent,/Tiada caj GPT/);assert.ok(find('Jana semula'));
 assert.equal(find('Ajar AI'),undefined);assert.equal(find('Lulus & Hantar'),undefined);
 card={...initial,state:'staff',message_id:'m7',source:'Panduan draf',reason:'Semak lampiran sebelum hantar.',text:'Nak edible atas atau keliling?'};
 await show('m7');assert.match(document.body.textContent,/Semak lampiran/);assert.ok(find('Ajar AI'));assert.ok(find('Lulus & Hantar'));
 await click('Lihat rujukan AI');
 for(const s of ['Acrylic Gold','A6','AutoBrief','Contoh nama','Sahkan ejaan','Design Editing','Dipadankan'])assert.ok(document.body.textContent.includes(s),s);
 assert.ok(find('Lulus & Hantar').disabled);await click('Lihat lampiran ClickUp');assert.match(document.body.textContent,/Artwork contoh/);
 await act(async()=>document.querySelectorAll('.ad-choices button')[1].click());
 assert.equal(actions.at(-1).pick,'260302ABCD1234');assert.equal(actions.at(-1).approved,false);
 assert.equal(document.querySelector('.ad-evidence'),null);
 card={...initial,state:'staff',message_id:'m9',source:'Rujukan produk',teachable:false};
 let jumped;
 await act(async()=>root.render(h(AgentDraft,{conversation:{id:'inquiry',channel:'shopee',messages:[
    {id:'product',direction:'inbound'},{id:'m9',direction:'inbound'}]},ready:true,occupied:false,expired:false,jump:id=>jumped=id})));
 await click('Lihat rujukan AI');
 assert.match(document.body.textContent,/Produk Shopee.*Belum ada order.*topper acrylic.*45678/);
 const count=actions.length;
 await click('Lihat kad produk');assert.equal(jumped,'product');assert.equal(actions.length,count);
 await act(async()=>root.unmount());
 console.log('PASS rendered queue filters, original draft, editing, teaching confirmation, takeover, resume, stale messages, double click, occupied composer and dismissal.');
}finally{dom.window.close();await rm(path,{force:true});}
