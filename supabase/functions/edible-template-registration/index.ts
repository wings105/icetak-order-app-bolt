// Only a short-lived, owner-queued operation can register this one template. No messaging endpoint.
const name='icetak_pesanan_maklumat_diperlukan_ms';
const body='Hai, untuk pesanan {{1}}, kami masih perlukan {{2}}. Boleh balas mesej ini dengan maklumat tersebut supaya kami boleh teruskan pesanan anda? Terima kasih.';
const payload={name,language:'ms',category:'UTILITY',parameter_format:'POSITIONAL',components:[
 {type:'BODY',text:body,example:{body_text:[['1234567890','gambar asal untuk dicetak']]}}
]};
const env=(key:string)=>Deno.env.get(key)||'';
const url='https://officialapi.wasapflow.com/bridge/v1/templates';
const headers={'x-partner-key':env('WASAPFLOW_PARTNER_KEY'),'x-waba-id':env('WASAPFLOW_WABA_ID'),'content-type':'application/json'};
const key=env('SUPABASE_SERVICE_ROLE_KEY');
const dbHeaders={apikey:key,Authorization:'Bearer '+key,'content-type':'application/json'};
const options={redirect:'error' as const};
Deno.serve(async req=>{
 const reply=(result:string,info:Record<string,unknown>={})=>Response.json({result,...info});
 try{
  const token=req.headers.get('x-admin-window-token');
  if(req.method!=='POST'||!token)return new Response(null,{status:401});
  const db=env('SUPABASE_URL')+'/rest/v1/';
  const auth=await fetch(db+'private_runtime_settings?setting_key=eq.admin_window_bridge_token&select=setting_value',{headers:dbHeaders,redirect:'error'});
  if(!auth.ok||(await auth.json())[0]?.setting_value!==token)return new Response(null,{status:403});
  const {id}=await req.json();
  if(!/^[a-f0-9-]{36}$/.test(id))return reply('invalid');
  const since=new Date(Date.now()-120000).toISOString();
  const claim=await fetch(db+'edible_template_submission?id=eq.'+id+'&claimed=eq.false&created_at=gte.'+encodeURIComponent(since)+'&select=operation',
   {method:'PATCH',redirect:'error',headers:{...dbHeaders,Prefer:'return=representation'},body:JSON.stringify({claimed:true})});
  if(!claim.ok)return reply('claim_error');
  const row=(await claim.json())[0];
  if(!row)return reply('already_claimed_or_expired');
  if(!headers['x-partner-key']||!headers['x-waba-id'])return reply('missing_config');
  const list=await fetch(url,{...options,headers,signal:AbortSignal.timeout(18000)});
  if(!list.ok)return reply('list_failed',{http:list.status});
  const data=await list.json();
  const items=data.templates??data.data?.templates??data.data;
  if(!Array.isArray(items)||data.success===false)return reply('unverified_list');
  const existing=items.filter(x=>x.name===name);
  if(existing.length){
   const t=existing.find(x=>(x.language??x.language_code)==='ms');
   return reply('existing',{status:t?.status,category:t?.category,language:t?.language??t?.language_code,
    matches:t?.components?.find((c:{type:string})=>c.type==='BODY')?.text===body});
  }
  if(row.operation!=='submit'||data.paging?.next||data.has_more)return reply('not_found',{count:items.length});
  const created=await fetch(url,{...options,method:'POST',headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(25000)});
  const result=await created.json();
  return reply(created.ok&&result.success!==false?'submitted':'provider_error',
    {http:created.status,status:result.status??result.data?.status,code:result.error?.code??result.code});
 }catch{return reply('unconfirmed')}
});