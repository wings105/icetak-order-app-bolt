type ChatData = Record<string, any>;

// Presence is based on inbound, current-order evidence, never outbound reminders.
export async function chatStatus(context:ChatData,bridge:string,inbox:string):Promise<ChatData>{
 const messages=(context.messages||[]).filter((m:ChatData)=>m.direction==='inbound'&&!m.is_history);
 const known=(channel:string)=>messages.some((m:ChatData)=>m.channel===channel);
 const uncertain=context.ambiguous||context.unavailable||context.truncated;
 const status=(channel:string)=>known(channel)?'present':uncertain?'unverified':'none';
 const result:ChatData={whatsapp:status('whatsapp'),shopee:status('shopee'),whatsapp_url:null};
 const ids=[...new Set(messages.filter((m:ChatData)=>m.channel==='whatsapp').map((m:ChatData)=>String(m.id)))];
 if(ids.length){
  try{
   const r=await fetch(inbox+'/functions/v1/task-brief-media',{method:'POST',headers:{'content-type':'application/json','x-admin-window-token':bridge},
    body:JSON.stringify({action:'chat_links',message_ids:ids.slice(0,150)}),signal:AbortSignal.timeout(10000)});
   const data=await r.json();
   if(r.ok&&data.ok&&/^https:\/\/wa\.me\/[1-9]\d{7,14}$/.test(data.whatsapp_url||''))result.whatsapp_url=data.whatsapp_url;
  }catch{/* Keep verified chat presence even when its phone link is unavailable. */}
 }
 return result;
}

export function chatStatusLines(status:ChatData):string[]{
 const mark=(v:string)=>v==='present'?'✅':v==='none'?'❌ (tiada chat)':'⏳ (belum dapat disahkan)';
 return ['chat whatsapp: '+mark(status.whatsapp)+(status.whatsapp_url?' '+status.whatsapp_url:''),
  'chat shopeechat: '+mark(status.shopee)];
}
