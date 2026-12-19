type Obj = Record<string,any>;
const norm=(s:unknown)=>String(s??'').trim().toLowerCase();
function phoneLink(raw:unknown){
 const input=String(raw??'').trim();
 if(!/^\+?[\d ()-]+$/.test(input))return '';
 let n=input.replace(/\D/g,'');
 if(/^01\d{8,9}$/.test(n))n='6'+n;
 else if(n.startsWith('00'))n=n.slice(2);
 else if(!input.startsWith('+')&&!n.startsWith('60'))return '';
 if(!/^[1-9]\d{7,14}$/.test(n)||n.startsWith('60')&&!/^601(?:1\d{8}|[02-9]\d{7})$/.test(n))return '';
 return 'https://wa.me/'+n;
}
function format(job:Obj,task:Obj,c:Obj){
 const fields=(name:string)=>(task.custom_fields||[]).filter((f:Obj)=>norm(f.name)===name);
 const phones=fields('phone'),orders=fields('order id / customer name');
 if(task.archived||task.id!==job.task_id||String(task.list?.id)!=='18375902'||
    orders.length!==1||String(orders[0].value||'').trim()!==job.order_reference||
    String(c?.id)!==String(job.comment_id)||!c.user?.id||!task.creator?.id||
    !Array.isArray(c.comment)||!c.comment.length)return {state:'unverified'};
 const url=phones.length===1?phoneLink(phones[0].value):'';
 if(!url)return {state:'no_number'};
 const raw=c.comment.map((v:Obj)=>v.text??'').join('');
 const prefix=job.profile==='glossy'?'':job.profile==='acrylic'?'-Acrylic':'-EdibleWafer';
 const marker='[iCetak-AutoBrief'+prefix+':'+job.task_id+']';
 if(!raw.startsWith(marker+'\nOrder ID: '+job.order_reference+'\n'))return {state:'marker_mismatch'};
 const line=raw.split('\n')[2]||'';
 if(!line.startsWith('chat whatsapp: '))return {state:'unverified'};
 if(line.includes('https://wa.me/'))return {state:'existing'};
 if(!/^chat whatsapp: (?:✅|❌ \(tiada chat\)|⏳ \(belum dapat disahkan\))$/.test(line))return {state:'unverified'};
 const offset=raw.indexOf('\nchat whatsapp: ')+1+line.length;
 let pos=0,added=false;
 const comment=c.comment.flatMap((op:Obj)=>{
  const start=pos;
  pos+=op.text?.length||0;
  if(added||pos<offset||!op.text)return [op];
  added=true;
  return [{...op,text:op.text.slice(0,offset-start)},{text:' ',attributes:{}},{text:url,attributes:{link:url}},
   ...(pos>offset?[{...op,text:op.text.slice(offset-start)}]:[])];
 });
 return added?{state:'ready',comment,url,expected:raw.slice(0,offset)+' '+url+raw.slice(offset)}:{state:'unverified'};
}
const base=Deno.env.get('SUPABASE_URL')+'/rest/v1/', key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
async function db(path:string,body?:Obj){
 const r=await fetch(base+path,{method:body?'POST':'GET',redirect:'error',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('db');
 return r.status===204?null:r.json();
}
async function setting(k:string){return (await db('private_runtime_settings?setting_key=eq.'+k+'&select=setting_value'))[0]?.setting_value;}
async function run(job:Obj,token:string){
 const path='task/'+encodeURIComponent(job.task_id);
 async function click(p:string,body?:Obj){
  const r=await fetch('https://api.clickup.com/api/v2/'+p,{method:body?'PUT':'GET',redirect:'error',
   headers:{Authorization:token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('click_'+r.status);
  return r.json();
 }
 const read=async()=>((await click(path+'/comment')).comments||[]).find((v:Obj)=>String(v.id)===String(job.comment_id));
 const task=await click(path),c=await read();
 if(!c)return 'missing_comment';
 const result=format(job,task,c);
 if(result.state!=='ready')return result.state;
 if(!/^\d+$/.test(String(c.id)))return 'unverified';
 await click('comment/'+c.id,{comment:result.comment,notify_all:false});
 const saved=await read();
 return saved?.comment?.map((x:Obj)=>x.text??'').join('')===result.expected&&saved.comment.some((x:Obj)=>x.attributes?.link===result.url)?'linked':'check_write';
}
Deno.serve(async req=>{
 try{
  const t=req.headers.get('x-order-brief-token');
  if(req.method!=='POST'||!t||t!==await setting('order_brief_worker_token'))return new Response(null,{status:401});
  const token=await setting('clickup_designer_api_token');
  if(!token)return new Response(null,{status:503});
  const jobs=await db('rpc/icetak_wa_link_claim',{});
  const results=[];
  for(const job of jobs){
   let state='unconfirmed';
   try{state=await run(job,token)}catch(e){if(/^click_\d+$/.test((e as Error).message))state=(e as Error).message}
   await db('rpc/icetak_wa_link_finish',{p_task:job.task_id,p_revision:job.revision,p_state:state});
   results.push(state);
  }
  return Response.json({results});
 }catch{return new Response(null,{status:503})}
});