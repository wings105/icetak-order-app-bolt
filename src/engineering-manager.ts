import {developerEnrollment,developerGrants,showActivity,developerQuickStart,prepareDeveloper,copyDeveloperEndpoint} from './engineering-developer';
import {supabase} from './appdeploy-client';
import {planEngineeringBatches,validateResources,type Agent,type PlannedJob} from './engineering-manager-plan';
type Row=Record<string,any>;
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const arr=(v:any):any[]=>Array.isArray(v)?v:[];
const showTime=(v:string)=>new Date(v).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'})+' MYT';
type PermissionProfile = 'custom' | 'read_only' | 'full_developer';
const labels = {custom:'Custom',read_only:'Read Only',full_developer:'Full Developer'};
const profiles = Object.keys(labels) as PermissionProfile[];
const sameKeys = (a:string[],b:string[]) => JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
const developerKey='module:developer-mcp';
const baseKeys=[developerKey,'module:roadmap','module:sop','module:sop-attest'];
const profileLabel = (x:Row) => profiles.includes(x.permission_profile) ? labels[x.permission_profile as PermissionProfile] : 'Custom';
const support = (s:Row|null) => s?.scope_edit_version===2 && s.complete===true && Array.isArray(s.scope_requests);
function scopeEditor(x:Row,available:boolean) {
 if(!available||!x.enabled||x.busy||!Number.isSafeInteger(x.permission_revision))return '';
 const developer=arr(x.resources).includes(developerKey);
 const choices=profiles.filter(p=>developer||p==='custom').map(p=>
   '<option value="'+p+'" '+(p===x.permission_profile?'selected':'')+'>'+labels[p]+'</option>').join('');
 return `<details style="grid-column:1/-1;min-width:0">
  <summary style="cursor:pointer">Edit Permission</summary>
  <form class="eng-manager-form" data-mgr-edit-scope>
    <input type="hidden" name="agent" value="${esc(x.id)}">
    <label>Preset akses<select name="profile">${choices}</select></label>
    ${developer?'<p>Read Only membenarkan bacaan asas dan permintaan skop sahaja. Full Developer membenarkan kerja merentas modul dengan lock automatik semasa check-in. Kelulusan owner dan semakan release kekal berasingan.</p>':''}
    <label>Skop khusus dan kaedah SOP<textarea name="resources" style="min-width:0;width:100%;box-sizing:border-box" ${x.permission_profile==='read_only'?'readonly':''} rows="5" spellcheck="false" required>${esc(arr(x.resources).join('\n'))}</textarea></label>
    <p class="eng-hint">Full Developer tidak memerlukan senarai fail satu per satu. Tukar ke Custom untuk mengehadkan akses. Semak perubahan sebelum simpan. Token dan tarikh luput kekal.</p>
    <button type="submit" class="rm-btn">Semak perubahan</button>
  </form></details>`;
}
function pendingDecisions(data:Row) {
 const requests=arr(data.scope_requests);
 return `<section aria-label="Menunggu Tindakan Owner">
   <h4>Menunggu Tindakan Owner (${requests.length})</h4>
   <p class="eng-hint">Agent boleh guna Request Additional Scope melalui dev_request_scope. Semak sebab dan setiap skop. Keputusan ini hanya untuk akses engineering.</p>
   ${requests.map(r=>{
    const agent=arr(data.agents).find(x=>x.id===r.agent_id);
    if(!agent)return '<p>Rekod tidak lengkap. Muat semula roster.</p>';
    const disabled=!agent.enabled||agent.busy||r.revision!==agent.permission_revision;
    return `<article class="eng-panel" style="overflow-wrap:anywhere">
      <strong>${esc(agent.label)}</strong><small> · ${esc(showTime(r.created_at))}</small>
      <p>ID agent ${esc(agent.id)}${agent.permission_profile==='read_only'?' · Read Only → Custom':''}</p>
      <p>${esc(r.reason)}</p>
      <ul>${arr(r.requested).map(k=>'<li>'+esc(k)+'</li>').join('')}</ul>
      ${disabled?'<p>Kelulusan memerlukan agent aktif dan tiada kerja berjalan.</p>':''}
      <div class="eng-options">${['approve','reject'].map(decision=>`<button type="button"
        data-mgr-decision="${decision}" data-request="${esc(r.request_id)}" data-agent="${esc(agent.id)}"
        class="${decision==='approve'?'rm-btn':'rm-cancel'}" ${disabled&&decision==='approve'?'disabled':''}>
        ${decision==='approve'?'Approve':'Reject'}</button>`).join('')}</div></article>`;
   }).join('')||'<p>Tiada permintaan skop.</p>'}
 </section>`;
}

export function mountEngineeringManager(host:HTMLElement){
 host.innerHTML='<section class="eng-panel"><h3>Roi Engineering Manager</h3><p class="eng-hint">Owner sahaja. Roster, credential dan pelan kerja; tiada auto-dispatch atau kuasa deploy. Buka hanya apabila diperlukan.</p><button type="button" class="rm-cancel" data-mgr-open>Buka Manager</button><div data-mgr-body hidden></div></section>';
 const body=host.querySelector<HTMLElement>('[data-mgr-body]')!;let snapshot:Row|null=null,seq=0,busy=false,oneTime='';let opened=false;
 async function owner(){const r=await supabase.rpc('icetak_roadmap_can_edit');if(r.error||r.data!==true)throw Error('Akses owner diperlukan.');}
 const rpc=async(name:string,args:Row={})=>{await owner();const r=await supabase.rpc(name,args);if(r.error)throw Error('Permintaan ditolak atau tidak dapat disahkan. Semak roster; jangan retry secara buta.');return r.data;};
 function clearSecret(){oneTime='';const field=body.querySelector<HTMLInputElement>('[data-mgr-secret]');if(field)field.value='';const panel=body.querySelector<HTMLElement>('[data-mgr-token]');if(panel)panel.hidden=true;}
 function status(s:string){const e=body.querySelector<HTMLElement>('[data-mgr-status]');if(e)e.textContent=s;}
 function render(){
  const a=arr(snapshot?.agents),tasks=arr(snapshot?.stopped_tasks);
  const scopeEditAvailable=support(snapshot);
  const pending=scopeEditAvailable?pendingDecisions(snapshot!):'';
  body.innerHTML='<p role="status" data-mgr-status></p>'+pending+'<h4>Agent roster</h4><p class="eng-hint">Snapshot '+esc(snapshot?.server_time?showTime(snapshot.server_time):'—')+' · '+esc(snapshot?.complete===true?'Lengkap dalam had':'Tidak lengkap — pelan disekat')+'</p>'+
  (a.length?a.map(x=>'<div class="eng-line"><strong>'+esc(x.label)+'</strong><span>ID agent '+esc(x.id)+'</span><span>'+esc(x.enabled?(x.busy?'Ada kerja berdaftar':'Credential aktif; bukan bukti sesi berjalan'):'Tidak aktif')+' · tamat '+esc(showTime(x.expires_at))+'</span><span>'+esc(profileLabel(x))+' · '+esc(arr(x.resources).join(', '))+'</span>'+scopeEditor(x,scopeEditAvailable)+'<button type="button" class="rm-cancel" data-mgr-revoke="'+esc(x.id)+'" '+(x.revoked_at?'disabled':'')+'>Revoke credential</button></div>').join(''):'<p class="eng-empty">Belum ada agent berdaftar.</p>')+
  (scopeEditAvailable?'':'<p class="eng-hint">Edit Permission memerlukan roster lengkap dan backend yang serasi. Daftar/revoke sedia ada kekal.</p>')+'<h4>Aktiviti Developer MCP</h4><p class="eng-hint">50 rekod terkini. Cadangan perubahan dan semakan release masih memerlukan keputusan pemilik. Tiada deploy automatik.</p><button type="button" data-mgr-activity class="rm-cancel">Semak aktiviti</button><div class="eng-activity" data-mgr-records aria-live="polite"></div>'+
  developerQuickStart()+'<h4>Daftar credential engineering</h4><p class="eng-hint">Token raw dijana dalam browser dan dipaparkan sekali sahaja. Simpan terus dalam secret configuration client; jangan tampal dalam chat, repo atau log.</p><form data-mgr-enroll class="eng-manager-form"><label>Nama agent<input name="label" required maxlength="120" placeholder="Roi / Codex / Work"></label><label>Resource exact (satu setiap baris)<textarea name="resources" required rows="3" placeholder="module:autodraft"></textarea></label><label>Tempoh (hari, 1–30)<input name="days" required type="number" min="1" max="30" value="1"></label>'+developerEnrollment()+'<button type="submit" class="rm-btn">Daftar credential</button></form>'+
  '<div data-mgr-token hidden><strong data-mgr-new-id></strong><p>Salin token sekali ini ke secret configuration agent. Selepas tutup, token tidak boleh dibaca semula.</p><input data-mgr-secret type="password" readonly autocomplete="off" spellcheck="false" aria-label="Credential sekali sahaja"><button type="button" class="rm-cancel" data-mgr-copy>Salin token</button><button type="button" class="rm-cancel" data-mgr-clear>Padam paparan token</button></div>'+
  '<h4>Handoff task tersekat</h4><form data-mgr-assign class="eng-manager-form"><label>Task<select name="task" required><option value="">Pilih task</option>'+tasks.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title||x.id)+' · '+esc(x.status)+'</option>').join('')+'</select></label><label>Agent penerima<select name="agent" required><option value="">Pilih agent</option>'+a.filter(x=>x.enabled&&x.permission_profile!=='read_only').map(x=>'<option value="'+esc(x.id)+'">'+esc(x.label)+'</option>').join('')+'</select></label><button type="submit" class="rm-btn">Assign handoff</button></form>'+
  '<h4>Pelan kerja selari</h4><p class="eng-hint">JSON tugasan: id, title, resources, depends_on. Pelan cadangan sahaja, semak semula SOP dan claim sebelum kerja. Batch seterusnya hanya selepas dependency benar-benar selesai.</p><textarea data-mgr-jobs rows="7" placeholder=\'[{"id":"ui","title":"UI","resources":["module:ui"],"depends_on":[]}]\'></textarea><button type="button" class="rm-btn" data-mgr-plan>Susun pelan</button><pre data-mgr-result></pre><button type="button" class="rm-cancel" data-mgr-refresh>Refresh roster</button>';
 }
 async function load(){const n=++seq;clearSecret();snapshot=null;body.textContent='Memuatkan roster…';
  try{const d=await rpc('icetak_engineering_manager_context');if(n!==seq||!host.isConnected)return;if(!d||!Array.isArray(d.agents))throw Error('Respons roster tidak sah.');snapshot=d;render();return d as Row;}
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
 async function decideScope(id:string,decision:'edit'|'approve'|'reject',request?:string,form?:HTMLFormElement){
  if(!support(snapshot))throw Error('Roster belum lengkap atau backend belum tersedia.');
  if(oneTime)throw Error('Simpan token terdahulu dan padam paparannya dahulu.');
  const old=arr(snapshot?.agents).find(a=>a.id===id);
  if(!old||!Number.isSafeInteger(old.permission_revision)|| (decision!=='reject'&&(!old.enabled||old.busy)))throw Error('Semak status agent dan muat semula roster.');
  const expected=validateResources(arr(old.resources).slice());
  const proposal=arr(snapshot?.scope_requests).find(r=>r.agent_id===id&&r.request_id===request);
  let profile:PermissionProfile=old.permission_profile;
  let resources=expected;
  if(form){
    const f=new FormData(form);
    profile=String(f.get('profile')) as PermissionProfile;
    resources=validateResources(String(f.get('resources')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean));
    if(!profiles.includes(profile)||expected.includes(developerKey)!==resources.includes(developerKey))throw Error('Jenis sambungan mesti kekal.');
    if(resources.includes(developerKey)&&!resources.some(k=>k==='module:sop'||k==='module:sop-attest'))throw Error('Kekalkan sekurang-kurangnya satu kaedah SOP.');
    if(profile==='read_only'&&resources.some(k=>!baseKeys.includes(k)))throw Error('Read Only hanya membenarkan skop asas.');
  }else{
    if(!proposal||proposal.revision!==old.permission_revision)throw Error('Permintaan telah berubah.');
    if(decision==='approve'){profile='custom';resources=validateResources([...expected,...proposal.requested]);}
  }
  const added=resources.filter(k=>!expected.includes(k)),removed=expected.filter(k=>!resources.includes(k));
  if(decision==='edit'&&!added.length&&!removed.length&&profile===old.permission_profile){status('Tiada perubahan permission.');return;}
  const diff=decision==='reject'?'Tolak permintaan '+proposal.requested.join(', '):
    [profileLabel(old)+' → '+labels[profile],profile==='full_developer'?'Akses kerja merentas modul dengan lock automatik.':'',
     'Tambah '+(added.join(', ')||'—'),'Buang '+(removed.join(', ')||'—')].filter(Boolean).join('\n');
  if(!window.confirm(old.label+' · '+id+'\n'+diff+'\nToken kekal. Tiada kelulusan deployment. Teruskan?'))return;
  const fresh=await rpc('icetak_engineering_manager_context');
  const now=arr(fresh?.agents).find(a=>a.id===id);
  if(!support(fresh)||!now||now.permission_revision!==old.permission_revision||!sameKeys(now.resources,expected)||
    now.permission_profile!==old.permission_profile||(decision!=='reject'&&(!now.enabled||now.busy))||
    (request&&!arr(fresh.scope_requests).some(r=>r.agent_id===id&&r.request_id===request&&r.revision===proposal.revision&&sameKeys(r.requested,proposal.requested))))
    throw Error('Roster atau permintaan berubah. Muat semula dan semak lagi.');
  const result=await rpc('icetak_engineering_update_agent_resources',{
    p_agent:id,p_expected_revision:old.permission_revision,p_decision:decision,
    ...(form?{p_profile:profile,p_resources:resources}:{p_request:request})
  });
  const revision=old.permission_revision+(decision==='reject'?0:1);
  if(result?.id!==id||result.decision!==decision||result.permission_revision!==revision||
    result.permission_profile!==profile||!sameKeys(arr(result.resources),resources))
    throw Error('Keputusan tidak dapat disahkan. Semak roster sebelum tindakan lanjut.');
  const updated=await load();
  const saved=arr(updated?.agents).find(a=>a.id===id);
  if(!updated||!support(updated)||!saved||saved.permission_profile!==profile||saved.permission_revision!==revision||
    !sameKeys(saved.resources,resources)||saved.expires_at!==old.expires_at||
    (request&&arr(updated.scope_requests).some(r=>r.agent_id===id&&r.request_id===request)))
    throw Error('Bacaan semula tidak sepadan. Semak rekod sebelum mencuba lagi.');
  status(decision==='reject'?'Permintaan ditolak. Akses kekal.':'Permission dikemas kini. Agent boleh semak melalui dev_bootstrap tanpa sambung semula.');
 }
 host.addEventListener('change',e=>{
  const sel=e.target as HTMLSelectElement;
  if(!sel.matches('[data-mgr-edit-scope] select[name=profile]')||!sel.form)return;
  const field=sel.form.querySelector<HTMLTextAreaElement>('textarea')!;
  const agent=arr(snapshot?.agents).find(a=>a.id===new FormData(sel.form!).get('agent'));
  if(!agent)return;
  const keys=arr(agent.resources);
  field.readOnly=sel.value==='read_only';
  field.value=(field.readOnly?keys.filter(k=>baseKeys.includes(k)):keys).join('\n');
 });
 async function mutate(work:()=>Promise<void>){if(busy)return;busy=true;try{await work();}catch(e){status(String(e));}finally{busy=false;}}
 host.addEventListener('submit',e=>{const form=e.target as HTMLFormElement;if(!form.matches('[data-mgr-enroll],[data-mgr-assign],[data-mgr-edit-scope]'))return;e.preventDefault();void mutate(async()=>{if(form.matches('[data-mgr-edit-scope]'))return decideScope(String(new FormData(form).get('agent')),'edit',undefined,form);if(form.matches('[data-mgr-enroll]'))return enroll(form);
  const f=new FormData(form),task=String(f.get('task')||''),agent=String(f.get('agent')||'');
  if(!task||!agent||!window.confirm('Assign task stopped kepada agent ini? Ini tidak melancarkan agent.'))return;
  await rpc('icetak_engineering_agent_admin',{p_action:'assign',p_agent:agent,p_task:task});await load();status('Handoff direkodkan. Agent mesti resume melalui MCP.');});});
 host.addEventListener('click',e=>{const el=(e.target as HTMLElement).closest<HTMLButtonElement>('button');if(!el)return;
  if(el.hasAttribute('data-mgr-open')){if(busy)return;opened=!opened;body.hidden=!opened;el.textContent=opened?'Tutup Manager':'Buka Manager';if(opened)void load();else{seq++;clearSecret();body.innerHTML='';snapshot=null;}}
  else if(el.dataset.mgrDecision==='approve'||el.dataset.mgrDecision==='reject'){
   const decision=el.dataset.mgrDecision;
   void mutate(()=>decideScope(el.dataset.agent||'',decision,el.dataset.request));
  }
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
