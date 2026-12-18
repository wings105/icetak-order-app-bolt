import {developerEnrollment,developerGrants,showActivity,developerQuickStart,prepareDeveloper,copyDeveloperEndpoint} from './engineering-developer';
import {supabase} from './appdeploy-client';
import {planEngineeringBatches,validateResources,type Agent,type PlannedJob} from './engineering-manager-plan';
type Row=Record<string,any>;
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const arr=(v:any):any[]=>Array.isArray(v)?v:[];
const showTime=(v:string)=>new Date(v).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'})+' MYT';
export function mountEngineeringManager(host:HTMLElement){
 host.innerHTML='<section class="eng-panel"><h3>Roi Engineering Manager</h3><p class="eng-hint">Owner sahaja. Roster, credential dan pelan kerja; tiada auto-dispatch atau kuasa deploy. Buka hanya apabila diperlukan.</p><button type="button" class="rm-cancel" data-mgr-open>Buka Manager</button><div data-mgr-body hidden></div></section>';
 const body=host.querySelector<HTMLElement>('[data-mgr-body]')!;let snapshot:Row|null=null,seq=0,busy=false,oneTime='';let opened=false;
 async function owner(){const r=await supabase.rpc('icetak_roadmap_can_edit');if(r.error||r.data!==true)throw Error('Akses owner diperlukan.');}
 const rpc=async(name:string,args:Row={})=>{await owner();const r=await supabase.rpc(name,args);if(r.error)throw Error('Permintaan ditolak atau tidak dapat disahkan. Semak roster; jangan retry secara buta.');return r.data;};
 function clearSecret(){oneTime='';const field=body.querySelector<HTMLInputElement>('[data-mgr-secret]');if(field)field.value='';const panel=body.querySelector<HTMLElement>('[data-mgr-token]');if(panel)panel.hidden=true;}
 function status(s:string){const e=body.querySelector<HTMLElement>('[data-mgr-status]');if(e)e.textContent=s;}
 function render(){
  const a=arr(snapshot?.agents),tasks=arr(snapshot?.stopped_tasks);
  // Fail closed until the owner-only backend advertises the versioned CAS scope-edit contract.
  const scopeEditAvailable=snapshot?.scope_edit_version===1;
  const scopeEditor=(x:Row)=>scopeEditAvailable&&x.enabled&&!x.busy?'<details><summary>Edit Permission</summary><form data-mgr-edit-scope class="eng-manager-form"><input type="hidden" name="agent" value="'+esc(x.id)+'"><label>Resource exact (satu setiap baris)<textarea name="resources" required rows="6">'+esc(arr(x.resources).join('\n'))+'</textarea></label><p class="eng-hint">Semak skop yang ditambah dan dibuang sebelum simpan. Tiada wildcard atau auto-deploy. Credential kekal; permintaan ditolak jika grant berubah atau agent tidak idle.</p><button type="submit" class="rm-btn">Review permission change</button></form></details>':'';
  body.innerHTML='<p role="status" data-mgr-status></p><h4>Agent roster</h4><p class="eng-hint">Snapshot '+esc(snapshot?.server_time?showTime(snapshot.server_time):'—')+' · '+esc(snapshot?.complete===true?'Lengkap dalam had':'Tidak lengkap — pelan disekat')+'</p>'+
  (a.length?a.map(x=>'<div class="eng-line"><strong>'+esc(x.label)+'</strong><span>ID agent '+esc(x.id)+'</span><span>'+esc(x.enabled?(x.busy?'Ada kerja berdaftar':'Credential aktif; bukan bukti sesi berjalan'):'Tidak aktif')+' · tamat '+esc(showTime(x.expires_at))+'</span><span>'+esc(arr(x.resources).join(', '))+'</span>'+scopeEditor(x)+'<button type="button" class="rm-cancel" data-mgr-revoke="'+esc(x.id)+'" '+(x.revoked_at?'disabled':'')+'>Revoke credential</button></div>').join(''):'<p class="eng-empty">Belum ada agent berdaftar.</p>')+
  (scopeEditAvailable?'':'<p class="eng-hint">Edit Permission belum tersedia pada backend ini. Daftar/revoke sedia ada kekal.</p>')+'<h4>Aktiviti Developer MCP</h4><p class="eng-hint">50 rekod terkini. Cadangan perubahan dan semakan release masih memerlukan keputusan pemilik. Tiada deploy automatik.</p><button type="button" data-mgr-activity class="rm-cancel">Semak aktiviti</button><div class="eng-activity" data-mgr-records aria-live="polite"></div>'+
  developerQuickStart()+'<h4>Daftar credential engineering</h4><p class="eng-hint">Token raw dijana dalam browser dan dipaparkan sekali sahaja. Simpan terus dalam secret configuration client; jangan tampal dalam chat, repo atau log.</p><form data-mgr-enroll class="eng-manager-form"><label>Nama agent<input name="label" required maxlength="120" placeholder="Roi / Codex / Work"></label><label>Resource exact (satu setiap baris)<textarea name="resources" required rows="3" placeholder="module:autodraft"></textarea></label><label>Tempoh (hari, 1–30)<input name="days" required type="number" min="1" max="30" value="1"></label>'+developerEnrollment()+'<button type="submit" class="rm-btn">Daftar credential</button></form>'+
  '<div data-mgr-token hidden><strong data-mgr-new-id></strong><p>Salin token sekali ini ke secret configuration agent. Selepas tutup, token tidak boleh dibaca semula.</p><input data-mgr-secret type="password" readonly autocomplete="off" spellcheck="false" aria-label="Credential sekali sahaja"><button type="button" class="rm-cancel" data-mgr-copy>Salin token</button><button type="button" class="rm-cancel" data-mgr-clear>Padam paparan token</button></div>'+
  '<h4>Handoff task tersekat</h4><form data-mgr-assign class="eng-manager-form"><label>Task<select name="task" required><option value="">Pilih task</option>'+tasks.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title||x.id)+' · '+esc(x.status)+'</option>').join('')+'</select></label><label>Agent penerima<select name="agent" required><option value="">Pilih agent</option>'+a.filter(x=>x.enabled).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.label)+'</option>').join('')+'</select></label><button type="submit" class="rm-btn">Assign handoff</button></form>'+
  '<h4>Pelan kerja selari</h4><p class="eng-hint">JSON tugasan: id, title, resources, depends_on. Pelan cadangan sahaja, semak semula SOP dan claim sebelum kerja. Batch seterusnya hanya selepas dependency benar-benar selesai.</p><textarea data-mgr-jobs rows="7" placeholder=\'[{"id":"ui","title":"UI","resources":["module:ui"],"depends_on":[]}]\'></textarea><button type="button" class="rm-btn" data-mgr-plan>Susun pelan</button><pre data-mgr-result></pre><button type="button" class="rm-cancel" data-mgr-refresh>Refresh roster</button>';
 }
 async function load(){const n=++seq;clearSecret();snapshot=null;body.textContent='Memuatkan roster…';
  try{const d=await rpc('icetak_engineering_manager_context');if(n!==seq||!host.isConnected)return;if(!d||!Array.isArray(d.agents))throw Error('Respons roster tidak sah.');snapshot=d;render();}
  catch(e){if(n===seq&&host.isConnected)body.textContent=String(e);}
 }
 async function enroll(form:HTMLFormElement){
  const f=new FormData(form),label=String(f.get('label')||'').trim(),days=Number(f.get('days'));
  const resources=validateResources(developerGrants(f,String(f.get('resources')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)));
  if(!label||label.length>120||!Number.isInteger(days)||days<1||days>30)throw Error('Nama atau tempoh tidak sah.');
  if(oneTime)throw Error('Simpan token terdahulu dan padam paparannya dahulu.');
  if(!window.confirm('Benarkan '+label+' selama '+days+' hari menggunakan skop berikut?\n'+resources.join('\n')))return;
  clearSecret();
  const bytes=crypto.getRandomValues(new Uint8Array(32)),token='eng_'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');
  const id=crypto.randomUUID();
  // Slight margin below maximum avoids client/server clock skew.
  const expires=new Date(Date.now()+days*86400000-60000).toISOString();
  const r=await rpc('icetak_engineering_agent_admin',{p_action:'create',p_agent:id,p_label:label,p_hash:hash,p_resources:resources,p_expires:expires});
  if(r?.id!==id)throw Error('Pendaftaran tidak disahkan. Semak roster dahulu.');
  if(!host.isConnected||!opened)return;
  oneTime=token;const field=body.querySelector<HTMLInputElement>('[data-mgr-secret]')!,panel=body.querySelector<HTMLElement>('[data-mgr-token]')!;panel.querySelector<HTMLElement>('[data-mgr-new-id]')!.textContent=label+' · ID agent '+id;field.value=token;panel.hidden=false;form.reset();panel.scrollIntoView({block:'nearest'});status('Credential didaftarkan. Salin token sebelum refresh atau tutup.');
 }
 async function editScope(form:HTMLFormElement){
  if(snapshot?.scope_edit_version!==1)throw Error('Backend Edit Permission belum tersedia.');
  if(oneTime)throw Error('Simpan token terdahulu dan padam paparannya dahulu.');
  const f=new FormData(form),id=String(f.get('agent')||'');
  const old=arr(snapshot?.agents).find(a=>a.id===id);
  if(!old?.enabled||old.busy)throw Error('Agent mesti aktif dan idle.');
  const expected=validateResources(arr(old.resources).slice());
  const resources=validateResources(String(f.get('resources')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean));
  const added=resources.filter(x=>!expected.includes(x)),removed=expected.filter(x=>!resources.includes(x));
  if(!added.length&&!removed.length){status('Tiada perubahan permission.');return;}
  if(!window.confirm('Ubah permission '+old.label+'?\nTambah: '+(added.join(', ')||'—')+'\nBuang: '+(removed.join(', ')||'—')+'\nCredential kekal; tiada release atau deploy automatik.'))return;
  const fresh=await rpc('icetak_engineering_manager_context');
  const current=arr(fresh?.agents).find(a=>a.id===id);
  if(fresh?.scope_edit_version!==1||fresh?.complete!==true||!current?.enabled||current.busy||JSON.stringify(arr(current.resources).slice().sort())!==JSON.stringify(expected.slice().sort()))throw Error('Roster atau grant berubah. Refresh dan semak semula.');
  const changed=await rpc('icetak_engineering_update_agent_resources',{p_agent:id,p_expected_resources:expected,p_resources:resources});
  if(changed?.id!==id||JSON.stringify(arr(changed.resources).slice().sort())!==JSON.stringify(resources.slice().sort()))throw Error('Perubahan tidak dapat disahkan. Semak roster dahulu.');
  await load();status('Permission dikemas kini. Semak scope baharu melalui MCP bootstrap.');
 }
 async function mutate(work:()=>Promise<void>){if(busy)return;busy=true;try{await work();}catch(e){status(String(e));}finally{busy=false;}}
 host.addEventListener('submit',e=>{const form=e.target as HTMLFormElement;if(!form.matches('[data-mgr-enroll],[data-mgr-assign],[data-mgr-edit-scope]'))return;e.preventDefault();void mutate(async()=>{if(form.matches('[data-mgr-edit-scope]'))return editScope(form);if(form.matches('[data-mgr-enroll]'))return enroll(form);
  const f=new FormData(form),task=String(f.get('task')||''),agent=String(f.get('agent')||'');
  if(!task||!agent||!window.confirm('Assign task stopped kepada agent ini? Ini tidak melancarkan agent.'))return;
  await rpc('icetak_engineering_agent_admin',{p_action:'assign',p_agent:agent,p_task:task});await load();status('Handoff direkodkan. Agent mesti resume melalui MCP.');});});
 host.addEventListener('click',e=>{const el=(e.target as HTMLElement).closest<HTMLButtonElement>('button');if(!el)return;
  if(el.hasAttribute('data-mgr-open')){if(busy)return;opened=!opened;body.hidden=!opened;el.textContent=opened?'Tutup Manager':'Buka Manager';if(opened)void load();else{seq++;clearSecret();body.innerHTML='';snapshot=null;}}
  else if(el.dataset.mgrPreset||el.hasAttribute('data-mgr-endpoint')){
   if(busy)return;
   const hint=body.querySelector<HTMLElement>('[data-mgr-setup-status]')!;
   if(oneTime){hint.textContent='Simpan token dan padam paparannya sebelum meneruskan.';return;}
   if(el.dataset.mgrPreset){
    const form=body.querySelector<HTMLFormElement>('[data-mgr-enroll]')!;
    if(prepareDeveloper(form,el.dataset.mgrPreset)){
     hint.textContent='Borang '+el.dataset.mgrPreset+' sedia disemak. Belum didaftarkan.';
     form.scrollIntoView({block:'nearest'});
    }
   }else void copyDeveloperEndpoint().then(()=>hint.textContent='Alamat MCP disalin.').catch(()=>hint.textContent='Salin alamat MCP yang dipaparkan di atas.');
  }
  else if(el.hasAttribute('data-mgr-activity'))void mutate(async()=>{
   const output=body.querySelector<HTMLElement>('[data-mgr-records]')!;
   clearSecret();output.replaceChildren();status('Memuatkan aktiviti…');
   const data=await rpc('icetak_engineering_dev_activity');
   if(!Array.isArray(data?.activity))throw Error('Rekod tidak dapat disahkan.');
   if(output.isConnected&&opened){showActivity(output,data.activity);status('');}
  });
  else if(el.hasAttribute('data-mgr-clear'))clearSecret();
  else if(el.hasAttribute('data-mgr-copy')){if(oneTime)void navigator.clipboard.writeText(oneTime).then(()=>status('Token disalin. Simpan dalam secret configuration.')).catch(()=>status('Clipboard tidak tersedia; gunakan client yang menyokong clipboard selamat.'));}
  else if(el.hasAttribute('data-mgr-refresh')){if(!busy)void load();}
  else if(el.dataset.mgrRevoke)void mutate(async()=>{if(!window.confirm('Revoke credential ini? Panggilan baharu akan ditolak.'))return;await rpc('icetak_engineering_agent_admin',{p_action:'revoke',p_agent:el.dataset.mgrRevoke});await load();status('Credential direvoke. Semak task/lease yang masih berjalan.');});
  else if(el.hasAttribute('data-mgr-plan'))void mutate(async()=>{const out=body.querySelector<HTMLElement>('[data-mgr-result]')!,input=body.querySelector<HTMLTextAreaElement>('[data-mgr-jobs]')!;try{
   const jobs=JSON.parse(input.value) as PlannedJob[];
   const fresh=await rpc('icetak_engineering_manager_context');
   const result=planEngineeringBatches(jobs,fresh.agents as Agent[],fresh.locked_resources,fresh.complete===true);
   if(host.isConnected&&opened)out.textContent=JSON.stringify(result,null,2);
  }catch(e){out.textContent=String(e);}});
 });
 window.addEventListener('pagehide',clearSecret,{once:true});
}
