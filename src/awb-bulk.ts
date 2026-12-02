import './awb-preview.css';
import './awb-bulk.css';
import {prepareCombined} from './awb-combined-print';

const base='https://buivecgahhmrhlmfujgt.supabase.co';
const publicKey='sb_publishable_0ObnGfl4fOoi10FcBb3g-A_h4nvwkyd';
const key=location.hash.slice(1)||localStorage.getItem('awb-office-key')||'';
type QueueOrder={order_reference:string;task_ids:string[];ready_count:number;total_count:number;tasks:{task_id:string;status:string}[]};
const readyStatus=(status:string)=>['print alamat','print awb'].includes(String(status||'').trim().toLowerCase());
const fullyReady=(row:QueueOrder)=>Number.isInteger(row.total_count)&&row.total_count>0&&row.ready_count===row.total_count&&row.task_ids.length===row.total_count;
const sameTasks=(a:string[],b:string[])=>a.length===b.length&&a.every(id=>b.includes(id));
function waiting(row:QueueOrder){return `${row.ready_count??0}/${row.total_count??'?'} siap · Menunggu task lain: ${(row.tasks||[]).filter(t=>!readyStatus(t.status)).map(t=>t.status||'Status kosong').join(', ')||'semak status task'}`;}
type Item={task_id:string;awb_url:string;title:string;customize_name:string;images:{url:string}[]};
type Order={row:QueueOrder;box:HTMLInputElement;status:HTMLElement;sheets:HTMLElement[];requests:Map<string,string>;done:Set<string>;ready:boolean};
const orders:Order[]=[];
let batch:Set<Order>|undefined;
let busy=true;
const root=document.querySelector<HTMLElement>('#app')!;
document.body.classList.add('awb-preview-page','awb-bulk');
document.title='Bulk Print AWB · iCetak';
root.innerHTML='<header class="batch-bar"><h1>Bulk Print AWB</h1><nav class="awb-tabs" aria-label="Halaman AWB"><button type="button" id="tab-queue" aria-pressed="true">Queue Print</button><button type="button" id="tab-history" aria-pressed="false">Log Print</button></nav><button id="refresh">Muat semula</button><button id="print" disabled>Print</button><button id="complete" disabled>Complete batch</button><p role="status"></p></header><section id="orders"></section><div id="pages"></div><section id="awb-history" hidden><h2>Log Print AWB</h2><div class="awb-history-filter"><label for="history-date">Tarikh (MY)</label><input id="history-date" type="date"><button id="history-refresh" type="button">Cari / Muat semula</button></div><p>Rekod klik Print, bukan pengesahan cetakan fizikal. Cetakan semula direkod berasingan.</p><p id="history-summary" role="status"></p><div class="awb-history-table"><table><thead><tr><th>Masa Print (MY)</th><th>Order ID</th><th>Task</th><th>Muka A4</th><th>Batch</th></tr></thead><tbody id="history-rows"></tbody></table></div><div class="awb-history-filter"><button type="button" id="history-prev" disabled>← Sebelum</button><button type="button" id="history-next" disabled>Seterusnya →</button></div></section><button type="button" id="awb-back-top" aria-label="Kembali ke atas" title="Kembali ke atas">↑ Top</button>';
const btn=(id:string)=>root.querySelector<HTMLButtonElement>('#'+id)!;
const message=root.querySelector('p')!;
btn('awb-back-top').onclick=()=>window.scrollTo({top:0,left:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
function update(){
 const selected=orders.filter(o=>o.ready&&o.box.checked);
 for(const o of orders){
  o.box.disabled=busy||!o.ready||Boolean(batch&&!batch.has(o));
  for(const page of o.sheets)page.hidden=!o.box.checked;
 }
 btn('print').disabled=busy||!selected.length;
 btn('print').textContent='Print '+selected.reduce((n,o)=>n+o.sheets.length,0)+' muka A4';
 btn('complete').disabled=busy||!batch||!selected.length;
 btn('complete').textContent='Complete '+(batch?selected.length:0)+' order';
 btn('refresh').disabled=busy;
 btn('tab-history').disabled=busy;
 btn('tab-queue').disabled=busy;
}
async function json(url:string,options:RequestInit={}){
 const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(70000),...options});
 const data=await r.json();
 if(!r.ok||data.ok===false)throw Error(data.error||data.message||'Permintaan gagal.');
 return data;
}
function queue():Promise<QueueOrder[]>{
 return json(base+'/rest/v1/rpc/awb_office_queue',{method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({p_key:key})});
}
function officeRpc<T>(name:string,params:Record<string,unknown>):Promise<T>{
 return json(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({p_key:key,...params})});
}
type HistoryRow={batch_id:string;order_reference:string;task_ids:string[];page_count:number;printed_at:string};
type HistoryResult={rows:HistoryRow[];total:number;pages:number};
const historyPanel=root.querySelector<HTMLElement>('#awb-history')!;
const historyDate=root.querySelector<HTMLInputElement>('#history-date')!;
const historyRows=root.querySelector<HTMLElement>('#history-rows')!;
const historySummary=root.querySelector<HTMLElement>('#history-summary')!;
const dateParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
historyDate.value=['year','month','day'].map(type=>dateParts.find(p=>p.type===type)!.value).join('-');
let historyOffset=0,historyRequest=0;
async function loadHistory(offset=0){
 const request=++historyRequest;
 historyRows.replaceChildren();historySummary.textContent='Memuat log…';
 btn('history-prev').disabled=true;btn('history-next').disabled=true;
 if(!historyDate.value){historySummary.textContent='Pilih tarikh.';return;}
 try{
  const data=await officeRpc<HistoryResult>('awb_office_print_history',{p_date:historyDate.value,p_offset:offset});
  if(request!==historyRequest)return;
  historyOffset=offset;
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  for(const record of data.rows){
   const tr=document.createElement('tr');
   for(const value of [formatter.format(new Date(record.printed_at)),record.order_reference,String(record.task_ids.length),String(record.page_count),record.batch_id.slice(0,8)]){
    const td=document.createElement('td');td.textContent=value;tr.append(td);
   }
   historyRows.append(tr);
  }
  historySummary.textContent=data.total?data.total+' rekod order · '+data.pages+' muka A4 · Papar '+(offset+1)+'–'+(offset+data.rows.length):'Tiada rekod untuk tarikh ini.';
  btn('history-prev').disabled=offset===0;btn('history-next').disabled=offset+data.rows.length>=data.total;
 }catch(e){if(request===historyRequest)historySummary.textContent='Log gagal dimuatkan: '+(e as Error).message;}
}
function showHistory(show:boolean){
 if(busy)return;
 root.classList.toggle('awb-show-history',show);
 historyPanel.hidden=!show;
 btn('tab-queue').setAttribute('aria-pressed',String(!show));
 btn('tab-history').setAttribute('aria-pressed',String(show));
 if(show)void loadHistory();
 window.scrollTo(0,0);
}
btn('tab-queue').onclick=()=>showHistory(false);
btn('tab-history').onclick=()=>showHistory(true);
btn('history-refresh').onclick=()=>void loadHistory();
historyDate.onchange=()=>void loadHistory();
btn('history-prev').onclick=()=>void loadHistory(Math.max(0,historyOffset-100));
btn('history-next').onclick=()=>void loadHistory(historyOffset+100);
const preview=(ref:string)=>json(base+'/functions/v1/awb-preview?order_id='+encodeURIComponent(ref));
function element(tag:string,cls:string,value=''){const e=document.createElement(tag);e.className=cls;e.textContent=value;return e;}
function card(item:Item){
 const node=element('section','awb-item'),heading=element('div','awb-item-heading'),images=element('div','awb-images');
 heading.append(element('h1','',item.title));
 if(item.customize_name)heading.append(element('p','awb-customize-name',item.customize_name));
 if(!item.images.length)throw Error('Gambar reference belum tersedia.');
 if(item.images.length>1){images.classList.add('awb-multiple');images.style.setProperty('--image-rows',String(Math.ceil(item.images.length/2)));}
 for(const image of item.images){
  const u=new URL(image.url);
  if(u.protocol!=='https:'||!(u.hostname.endsWith('.clickup-attachments.com')||u.hostname==='attachments.clickup.com'))throw Error('Pautan gambar tidak sah.');
  const img=document.createElement('img');img.src=u.href;const slot=element('div','awb-image-slot');slot.append(img);images.append(slot);
 }
 node.append(heading,images);return node;
}
async function prepare(row:QueueOrder){
 const box=document.createElement('input');box.type='checkbox';box.disabled=true;
 const status=element('span','', 'Memuat…'),label=element('label','');
 label.append(box,document.createTextNode(row.order_reference||'Order ID kosong'),status);root.querySelector('#orders')!.append(label);
 const o:Order={row,box,status,sheets:[],requests:new Map(),done:new Set(),ready:false};orders.push(o);
 box.onchange=update;
 try{
  if(!fullyReady(row)){status.textContent=waiting(row);status.classList.add('awb-waiting');return;}
  const data=await preview(row.order_reference);
  const items:Item[]=data.items.filter((i:Item)=>row.task_ids.includes(i.task_id));
  if(items.length!==row.task_ids.length)throw Error('Reference task belum lengkap.');
  const labels=new Map<string,Item[]>();
  for(const item of items)if(item.awb_url&&!labels.has(item.awb_url))labels.set(item.awb_url,[]);
  if(!labels.size)throw Error('AWB belum tersedia.');
  for(const item of items){
   const group=labels.get(item.awb_url)||(labels.size===1?[...labels.values()][0]:null);
   if(!group)throw Error('Task belum dipadankan dengan AWB.');group.push(item);
  }
  for(const [url,group] of labels){
   const owner=group.find(i=>i.awb_url===url)!;
   const page=await prepareCombined(base,row.order_reference,owner.task_id,group.map(card));
   root.querySelector('#pages')!.append(page);o.sheets.push(page);
  }
  o.ready=true;box.checked=true;status.textContent=o.sheets.length+' muka A4';
 }catch(e){for(const page of o.sheets)page.remove();o.sheets=[];status.textContent=(e as Error).message;}
}
btn('print').onclick=async()=>{
 const selected=orders.filter(o=>o.ready&&o.box.checked);
 if(!selected.length||busy)return;
 busy=true;update();
 try{
  const latest=await queue();
  for(const o of selected){
   const active=latest.find(r=>r.order_reference===o.row.order_reference);
   if(!active||!fullyReady(active)||!sameTasks(active.task_ids,o.row.task_ids)){
    o.ready=false;o.box.checked=false;o.status.classList.add('awb-waiting');
    o.status.textContent=active&&!fullyReady(active)?waiting(active):'Task berubah. Muat semula sebelum print.';
   }
  }
  const valid=selected.filter(o=>o.ready&&o.box.checked);
  update();
  if(!valid.length){message.textContent='Tiada order lengkap untuk dicetak. Muat semula untuk semak status.';return;}
  await officeRpc('awb_office_record_print',{p_batch_id:crypto.randomUUID(),p_orders:valid.map(o=>({order_reference:o.row.order_reference,task_ids:o.row.task_ids,page_count:o.sheets.length}))});
  window.print();batch=new Set(valid);message.textContent='Log Print disimpan. Semak kertas. Untick order yang perlu dicetak semula sebelum Complete.';
 }catch(e){message.textContent='Semakan sebelum print gagal: '+(e as Error).message;}finally{busy=false;update();}
};
btn('complete').onclick=async()=>{
 if(!batch||busy)return;
 busy=true;update();
 try{
  const latest=await queue();
  for(const o of batch){
   if(!o.box.checked||!o.ready)continue;
   try{
    const active=latest.find(r=>r.order_reference===o.row.order_reference);
    const pending=o.row.task_ids.filter(id=>!o.done.has(id));
    if(!active||!fullyReady(active)||!sameTasks(pending,active.task_ids))throw Error(active&&!fullyReady(active)?waiting(active):'Status atau jumlah task sudah berubah. Muat semula dan semak order.');
    const data=await preview(o.row.order_reference);
    if(!data.actions?.token)throw Error('Tindakan ClickUp belum tersedia.');
    for(const id of pending){
     if(!o.requests.has(id))o.requests.set(id,crypto.randomUUID());
     await json(base+'/functions/v1/awb-preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({order_id:o.row.order_reference,buton:3,task_id_clickup:id,request_id:o.requests.get(id),action_token:data.actions.token})});
     o.done.add(id);
    }
    o.status.textContent='Complete ✓';o.ready=false;o.box.checked=false;
   }catch(e){o.status.textContent=o.done.size+'/'+o.row.task_ids.length+' complete · '+(e as Error).message;}
  }
  message.textContent='Semakan batch selesai. Muat semula untuk batch seterusnya.';
 }catch(e){message.textContent=(e as Error).message;}finally{busy=false;update();}
};
btn('refresh').onclick=()=>location.reload();
async function init(){
 try{
  if(!key)throw Error('Buka pautan khas PC pejabat untuk akses kali pertama.');
  const rows=await queue();
  localStorage.setItem('awb-office-key',key);
  if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  message.textContent='Menyediakan preview untuk '+rows.length+' order…';
  let next=0;await Promise.all(Array.from({length:Math.min(3,rows.length)},async()=>{while(next<rows.length)await prepare(rows[next++]);}));
  message.textContent=rows.length?orders.filter(o=>o.ready).length+' daripada '+rows.length+' order sedia. '+rows.filter(r=>!fullyReady(r)).length+' order menunggu task lain. Untick order untuk keluarkan daripada cetakan.':'Belum ada order dalam status Print Alamat.';
 }catch(e){message.textContent=(e as Error).message;}finally{busy=false;update();}
}
void init();
