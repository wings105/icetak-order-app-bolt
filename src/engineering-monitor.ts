import { supabase } from './appdeploy-client';
import './engineering-monitor.css';
import {mountEngineeringManager} from './engineering-manager';
type Row=Record<string,any>;
type Snapshot={counts:Row;tasks:Row[];locks:Row[];conflicts:Row[];releases:Row[];server_time:string;limit:number;offset:number};
const escape=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const time=(v:unknown)=>{const n=new Date(String(v??'')).getTime();return Number.isFinite(n)?new Intl.DateTimeFormat('ms-MY',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'}).format(n)+' MYT':'—';};
const text=(v:unknown)=>escape(v||'—');
const states:Record<string,string>={working:'Sedang kerja',testing:'Testing',ready_for_review:'Sedia review',releasing:'Releasing',blocked:'Tersekat',interrupted:'Terhenti',finished:'Selesai',stale:'Heartbeat lapuk'};
const list=(x:any):any[]=>Array.isArray(x)?x:[];
function prLink(v:unknown){const s=String(v??'');return /^https:\/\/github\.com\/wings105\/icetak-order-app-bolt\/pull\/[1-9]\d*$/.test(s)?'<a href="'+escape(s)+'" target="_blank" rel="noopener noreferrer">Buka PR ↗</a>':text(s);}
function panel(title:string,content:string){return '<section class="eng-panel"><h3>'+escape(title)+'</h3>'+content+'</section>';}
function empty(msg:string){return '<p class="eng-empty">'+escape(msg)+'</p>';}
function json(v:unknown){return '<pre>'+escape(JSON.stringify(v??{},null,2))+'</pre>';}
export function renderEngineeringSnapshot(data:Snapshot):string{
 const c=data.counts||{}, tasks=list(data.tasks);
 const metrics=[['Sesi aktif (15 min)',c.active_sessions],['Task aktif',c.active_tasks],['Blocked',c.blocked],['Heartbeat lapuk',c.stale],['Lock aktif',c.active_locks],['Release belum selesai',c.unresolved_releases],['Finished',c.finished]];
 return '<div class="eng-metrics">'+metrics.map(([n,v])=>'<div><small>'+escape(n)+'</small><strong>'+escape(v??0)+'</strong></div>').join('')+'</div>'+
 '<p class="eng-hint">Sesi aktif berdasarkan heartbeat yang dilaporkan, bukan semua tab AI sebenar. Konflik hanya daripada percubaan lock berdaftar. Data '+time(data.server_time)+'.</p>'+
 panel('Tugasan engineering',tasks.length?'<div class="eng-task-grid">'+tasks.map(t=>{const d=t.detail||{}, stopped=['blocked','interrupted'].includes(t.status);return '<article class="eng-task"><div class="eng-task-head"><h4>'+text(d.title)+'</h4><span class="eng-status">'+text(states[t.status]||t.status)+'</span></div><p>'+text(t.agent)+' · '+text(d.module)+' · v'+text(t.version)+'</p><dl><dt>Branch</dt><dd>'+text(d.branch)+'</dd><dt>Checkpoint</dt><dd>'+text(d.summary)+'</dd><dt>Next action</dt><dd>'+text(d.next_action)+'</dd><dt>Blocker</dt><dd>'+text(t.blocker)+'</dd><dt>PR</dt><dd>'+prLink(d.pr_url)+'</dd><dt>Heartbeat</dt><dd>'+time(t.last_heartbeat_at)+'</dd></dl><button type="button" class="rm-cancel" data-eng-detail="'+escape(t.id)+'">Sejarah & handoff</button>'+(stopped?'<span class="eng-hint"> Boleh resume melalui agent</span>':'')+'</article>';}).join('')+'</div>':empty('Tiada task berdaftar untuk filter ini.'))+
 panel('Resource lock aktif',list(data.locks).length?list(data.locks).map(l=>'<div class="eng-line"><strong>'+text(l.resource_key)+'</strong><span>'+text(l.agent)+' · token '+text(l.fence)+' · tamat '+time(l.expires_at)+'</span></div>').join(''):empty('Tiada lock aktif.'))+
 panel('Konflik terkini (maksimum 50)',list(data.conflicts).length?list(data.conflicts).map(r=>'<details><summary>'+text(r.agent)+' · '+time(r.created_at)+'</summary>'+json(r.conflicts)+'</details>').join(''):empty('Tiada konflik direkodkan.'))+
 panel('Release history (maksimum 50)',list(data.releases).length?list(data.releases).map(r=>'<details><summary>'+text(r.state)+' · PR #'+text(r.plan?.pr)+' · '+time(r.updated_at)+'</summary><p>Release '+text(r.id)+'</p>'+json({plan:r.plan,detail:r.detail})+'</details>').join(''):empty('Tiada release berdaftar.'))+
 '<p class="eng-hint">Lock dipaparkan maksimum 100. Gate provider belum diwajibkan; paparan kosong bukan bukti tiada kerja atau deployment di luar Hub.</p>';
}
export function mountEngineeringMonitor(host:HTMLElement, allowed:boolean){
 if(!allowed){host.textContent='Engineering Monitor — owner sahaja.';return;}
 host.innerHTML='<section class="eng-monitor"><div class="eng-head"><div><h2>AI Engineering Monitor</h2><p>Private · Status kerja AI, resource lock, konflik dan release.</p></div><button class="rm-btn" type="button" data-eng-refresh>Refresh</button></div><div class="eng-controls"><label>Carian<input type="search" maxlength="200" data-eng-search placeholder="Agent, modul, branch, task"></label><label>Status<select data-eng-status><option value="">Semua status</option>'+Object.entries(states).map(([v,n])=>'<option value="'+v+'">'+escape(n)+'</option>').join('')+'</select></label><button class="rm-cancel" type="button" data-eng-prev disabled>Sebelum</button><button class="rm-cancel" type="button" data-eng-next disabled>Seterusnya</button></div><div data-eng-manager></div><p role="status" data-eng-message></p><div data-eng-content></div><section data-eng-history></section></section>';
 const manager=host.querySelector<HTMLElement>('[data-eng-manager]');if(manager)mountEngineeringManager(manager);
 let offset=0,seq=0,detailSeq=0, selected=''; const page=40;
 const find=<T extends HTMLElement>(q:string)=>host.querySelector<T>(q)!;
 const content=find<HTMLElement>('[data-eng-content]'),msg=find<HTMLElement>('[data-eng-message]'),hist=find<HTMLElement>('[data-eng-history]'),search=find<HTMLInputElement>('[data-eng-search]'),status=find<HTMLSelectElement>('[data-eng-status]');
 async function load(){const n=++seq;msg.textContent='Memuatkan…';content.innerHTML='';hist.innerHTML='';selected='';detailSeq++;
  try{const check=await supabase.rpc('icetak_roadmap_can_edit');if(check.error||check.data!==true)throw Error('Akses owner diperlukan.');
   const r=await supabase.rpc('icetak_engineering_monitor',{p_status:status.value||null,p_search:search.value.trim()||null,p_offset:offset,p_limit:page});
   if(n!==seq||!host.isConnected)return;if(r.error)throw Error(r.error.message);
   const d=r.data as Snapshot; if(!d||!Array.isArray(d.tasks))throw Error('Respons monitor tidak sah.');
   content.innerHTML=renderEngineeringSnapshot(d);msg.textContent='Task '+(d.tasks.length?offset+1:0)+'–'+(offset+d.tasks.length);
   find<HTMLButtonElement>('[data-eng-prev]').disabled=offset===0;find<HTMLButtonElement>('[data-eng-next]').disabled=d.tasks.length<page;
  }catch(e){if(n===seq&&host.isConnected){content.innerHTML='';hist.innerHTML='';msg.textContent='Monitor tidak dapat dibaca: '+String(e);}}
 }
 async function detail(id:string,after=0){const n=++detailSeq;selected=id;if(after===0)hist.textContent='Memuatkan sejarah…';
  try{const check=await supabase.rpc('icetak_roadmap_can_edit');if(check.error||check.data!==true)throw Error('Akses owner diperlukan.');
   const r=await supabase.rpc('icetak_engineering_read',{p_task_id:id,p_after_version:after,p_limit:50,p_offset:0});
   if(n!==detailSeq||!host.isConnected)return;if(r.error)throw Error(r.error.message);
   const t=r.data?.task,events=list(r.data?.events);if(!t)throw Error('Task tidak ditemui.');
   const d=t.detail||{};const handoff='Task '+t.id+' | '+t.status+' | '+(d.title||'')+'\nBranch: '+(d.branch||'')+'\nCheckpoint: '+(d.summary||'')+'\nNext action: '+(d.next_action||'')+'\nBlocker: '+(t.blocker||'')+'\nBaca SOP terkini, semak production dan lease. Gunakan resume RPC hanya jika task stopped; jangan ambil alih sesi aktif.';
   hist.innerHTML=panel('Sejarah & handoff', '<h4>'+text(d.title)+'</h4><p>Versi '+text(t.version)+' · '+text(t.status)+'</p><label>Brief untuk agent<textarea readonly rows="7" data-eng-handoff>'+escape(handoff)+'</textarea></label><button class="rm-cancel" type="button" data-eng-copy>Salin brief sambung kerja</button><p class="eng-hint">Salin brief tidak melancarkan agent atau menukar status task. Agent perlu sahkan preflight dan resume melalui RPC.</p>'+events.map(e=>'<details><summary>v'+text(e.version)+' · '+text(e.action)+' · '+time(e.created_at)+'</summary>'+json(e.snapshot?.detail||e.request)+'</details>').join('')+(events.length===50?'<button class="rm-cancel" type="button" data-eng-more-history="'+escape(events[49].version)+'">Sejarah seterusnya</button>':''));
   hist.scrollIntoView({block:'nearest'});
  }catch(e){if(n===detailSeq&&host.isConnected)hist.textContent='Sejarah tidak dapat dibaca: '+String(e);}
 }
 host.addEventListener('click',e=>{const el=(e.target as HTMLElement).closest<HTMLElement>('button');if(!el)return;
  if(el.hasAttribute('data-eng-refresh'))void load();
  else if(el.hasAttribute('data-eng-prev')){offset=Math.max(0,offset-page);void load();}
  else if(el.hasAttribute('data-eng-next')){offset+=page;void load();}
  else if(el.dataset.engDetail)void detail(el.dataset.engDetail);
  else if(el.dataset.engMoreHistory&&selected)void detail(selected,Number(el.dataset.engMoreHistory));
  else if(el.hasAttribute('data-eng-copy')){const a=find<HTMLTextAreaElement>('[data-eng-handoff]');a.select();void navigator.clipboard.writeText(a.value).then(()=>{el.textContent='Brief disalin';}).catch(()=>{el.textContent='Salin manual daripada kotak';});}
 });
 status.addEventListener('change',()=>{offset=0;void load();});search.addEventListener('change',()=>{offset=0;void load();});
 void load();
}
