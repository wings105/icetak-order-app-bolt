export type PlannedJob={id:string;title:string;resources:string[];depends_on:string[]};
export type Agent={id:string;label:string;resources:string[];enabled:boolean;busy:boolean;permission_profile?:"read_only"|"full_developer"|"custom"};
export type PlannedAssignment={job_id:string;title:string;agent_id:string;agent_label:string;resources:string[]};
const key=(s:unknown):s is string=>typeof s==='string'&&s.length<=240&&/^(module|file|api|db|edge|worker|job):[a-z0-9][a-z0-9._/:-]*$/.test(s)&&!s.includes('//')&&!/(^|\/)\.\.?($|\/)/.test(s);
const unique=(xs:string[])=>new Set(xs).size===xs.length;
export function validateResources(xs:unknown):string[]{
 if(!Array.isArray(xs)||xs.length<1||xs.length>100||!xs.every(key)||!unique(xs))throw Error('Resource mesti canonical, unik, dan bukan release:*');
 return xs;
}
// Keep this advisory preview aligned with the database work_key policy.
function accepts(a:Agent,k:string){
 if(a.permission_profile==='read_only')return false;
 if(a.resources.includes(k))return true;
 if(a.permission_profile!=='full_developer'||['module:developer-mcp','module:sop','module:sop-attest'].includes(k)
    ||/(^|\/)(\.env|\.git|\.ssh|secrets?)(\/|\.|$)/.test(k))return false;
 return ['api:github','file:agents.md','file:changelog.md'].includes(k)
   ||/^file:(src|apps|icetak-admin|supabase|ops|tests|scripts|docs|workers|public)\/[a-z0-9_./-]+$/.test(k)
   ||/^module:[a-z0-9][a-z0-9._/-]*$/.test(k)
   ||/^(job|worker|edge):[a-z0-9][a-z0-9_-]*$/.test(k)
   ||/^db:(table|rpc):[a-z][a-z0-9_]*$/.test(k)||/^db:migration:[0-9]{14}$/.test(k);
}
// A plan is a proposal, not an admission lock, assignment or autonomous dispatch.
export function planEngineeringBatches(jobs:PlannedJob[],agents:Agent[],locks:string[],complete:boolean){
 if(!complete)throw Error('Snapshot roster/lock tidak lengkap; jangan buat pelan');
 if(!Array.isArray(jobs)||jobs.length<1||jobs.length>30)throw Error('Masukkan 1–30 tugasan');
 const ids=new Set<string>();
 for(const j of jobs){
  if(!j||typeof j.id!=='string'||!/^[-a-zA-Z0-9_]{1,40}$/.test(j.id)||ids.has(j.id)||typeof j.title!=='string'||!j.title.trim()||j.title.length>160)throw Error('ID/title task tidak sah atau duplicate');
  ids.add(j.id);validateResources(j.resources);
  if(!Array.isArray(j.depends_on)||!j.depends_on.every(d=>typeof d==='string')||!unique(j.depends_on))throw Error('Dependency tidak sah');
 }
 for(const j of jobs)if(j.depends_on.some(d=>!ids.has(d)||d===j.id))throw Error('Dependency mesti merujuk task lain dalam pelan');
 const seen=new Set<string>(), pending=new Map(jobs.map(j=>[j.id,j]));
 while(seen.size<jobs.length){const ready=[...pending.values()].filter(j=>j.depends_on.every(d=>seen.has(d)));if(!ready.length)throw Error('Dependency cycle');for(const j of ready){seen.add(j.id);pending.delete(j.id);}}
 const pool=agents.filter(a=>a.enabled&&!a.busy&&Array.isArray(a.resources)).sort((a,b)=>a.label.localeCompare(b.label)||a.id.localeCompare(b.id));
 const remaining=new Map(jobs.map(j=>[j.id,j])), assigned=new Set<string>(), held=new Set(locks);
 const batches:PlannedAssignment[][]=[];const blockers:{job_id:string;reason:string}[]=[];
 while(remaining.size){
  const batch:PlannedAssignment[]=[],usedAgents=new Set<string>(),usedKeys=new Set<string>();
  for(const j of remaining.values()){
   if(!j.depends_on.every(d=>assigned.has(d))||j.resources.some(k=>held.has(k)||usedKeys.has(k)))continue;
   const a=pool.find(a=>!usedAgents.has(a.id)&&j.resources.every(k=>accepts(a,k)));
   if(!a)continue;
   batch.push({job_id:j.id,title:j.title,agent_id:a.id,agent_label:a.label,resources:j.resources});
   usedAgents.add(a.id);j.resources.forEach(k=>usedKeys.add(k));
  }
  if(!batch.length)break;
  for(const j of batch){remaining.delete(j.job_id);assigned.add(j.job_id);}
  batches.push(batch);
 }
 for(const j of remaining.values())blockers.push({job_id:j.id,reason:j.depends_on.some(d=>!assigned.has(d))?'dependency blocked':j.resources.some(k=>held.has(k))?'resource currently locked':'no available scoped agent'});
 return {batches,blockers,advisory:true,dispatch_available:false};
}
