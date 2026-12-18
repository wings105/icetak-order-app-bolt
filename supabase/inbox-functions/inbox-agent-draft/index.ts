import {deskHandler} from './handler.ts';
const base=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const order='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/';
const local=base+'/functions/v1/';
async function request(url:string,headers:Record<string,string>,body?:unknown,timeout=15000){
 const r=await fetch(url,{headers:{...headers,'content-type':'application/json'},method:body===undefined?'GET':'POST',
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(timeout)});
 if(!r.ok)throw Error('UNAVAILABLE');
 return r.json();
}
const db=(path:string,body?:unknown)=>request(base+'/rest/v1/'+path,{apikey:key,authorization:'Bearer '+key},body);
Deno.serve(async req=>{
 let keys:Promise<Record<string,string>>|undefined;
 const token=async(name:string)=>{
   keys??=db('private_runtime_settings?setting_key=in.(admin_window_bridge_token,qrpay_ai_worker_token)&select=setting_key,setting_value')
     .then(rows=>Object.fromEntries(rows.map((r:Record<string,string>)=>[r.setting_key,r.setting_value])));
   const value=(await keys)![name];
   if(!value)throw Error('MISSING_BRIDGE');
   return value;
 };
 const bridge=async()=>({'x-admin-window-token':await token('admin_window_bridge_token')});
 return deskHandler({
   member:async requestIn=>{
     const authorization=requestIn.headers.get('authorization')||'';
     if(!/^Bearer \S+$/i.test(authorization))return null;
     const user=await request(base+'/auth/v1/user',{apikey:key,authorization}).catch(()=>null);
     if(!user?.id)return null;
     const rows=await db('workspace_members?auth_user_id=eq.'+encodeURIComponent(user.id)+'&select=role,active&limit=2');
     return rows.length===1?{id:user.id,...rows[0]}:null;
   },
   rpc:(p_action,p_data,p_actor)=>db('rpc/icetak_agent_desk',{p_action,p_data,p_actor}),
   plan:async body=>request(order+'customer-agent',await bridge(),body,41000),
   policy:async conversation_id=>request(order+'automation-order-policy',{'x-automation-token':await token('qrpay_ai_worker_token')},{conversation_id}),
   whatsapp:async body=>request(local+'external-whatsapp-send',{'x-icetak-key':await token('qrpay_ai_worker_token'),'x-client-id':'icetak-automation'},body,35000),
   shopee:async body=>request(local+'ai-dashboard-bridge',await bridge(),body,44000)
 })(req);
});
