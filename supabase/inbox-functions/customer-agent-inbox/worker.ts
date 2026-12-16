type Data=Record<string,any>;
type Ports={
 rpc:(action:string,data:Data)=>Promise<Data>;
 plan:(data:Data)=>Promise<Data>;
 policy:(data:Data)=>Promise<Data>;
 whatsapp:(data:Data)=>Promise<Data>;
 shopee:(data:Data)=>Promise<Data>;
 checkout?:(data:Data)=>Promise<Data>;
 draft:(data:Data)=>Promise<Data>;
};
// Only exact device/platform notifications and known review responses are
// routed away from staff. A customer question in a review chat stays visible.
export function notice(channel:string,last:Data){
 const text=String(last.text_content||last.caption||'').trim();
 if(last.message_type==='system'&&/^(lulus design|ubah design|request edit|approve design)$/i.test(text))return 'REVIEW_FLOW';
 if(channel==='shopee'&&last.source==='shopee_webhook'&&(last.message_type==='system'||
   /^thank you for your shopping and comment\. feel free to visit our shop again\.$/i.test(text)))return 'SYSTEM_NOTICE';
 if(last.sender_type==='system'||['notification','reaction','protocol'].includes(last.message_type))return 'SYSTEM_NOTICE';
 return '';
}
export async function work(job:Data,p:Ports){
 const ticket={id:job.id,lease:job.lease};
 const finish=(state:string,reason='',extra:Data={})=>p.rpc('finish',{...ticket,state,reason,...extra});
 let reserved=false;
 try{
   const read=await p.rpc('read',ticket);
   if(read.error)return;
   const c=read.conversation;
   const last=c?.messages?.at(-1);
   if(!c?.revision||c.id!==job.conversation_id||c.channel!==job.channel||last?.id!==job.message_id||
     !['auto','draft'].includes(read.mode))return await finish('staff','INVALID_CHAT');
   const route=notice(c.channel,last);
   if(route)return await finish('skipped',route,{result:{action:'ignore',source:'Inbox',text:''}});
   // Only current conversation data crosses this internal bridge. Media is fetched separately under the live job lease.
   const conversation={...c,messages:c.messages.slice(-20).map((m:Data)=>({...m,media_url:null}))};
   const {result}=await p.plan({conversation,shop:read.shop,job:ticket,draftOnly:read.mode==='draft',
     flow:{options:read.options,cart:read.cart,offered:read.offered,choice:read.choice}});
   if(!result||!['reply','ignore','staff','pickup','prepaid','checkout'].includes(result.action))throw Error();
   if(result.reason==='Review design sedang dikendalikan oleh aliran review'&&
     /^(?:lulus design|approve design|ubah design|request edit|minta ubah|edit design|approved?|lulus)[!. ]*$/i.test(String(last.text_content||'').trim()))
     return await finish('skipped','REVIEW_FLOW',{result:{action:'ignore',source:'Review design',text:''}});
   if(read.mode==='draft')result.messageRevision=c.revision;
   if(result.action==='ignore')return await finish('skipped',result.reason,{result});
   if(result.action==='staff'){
     await handoff(p,ticket,read,result);
     return;
   }
   const accepting=result.action==='checkout';
   if(accepting&&(!p.checkout||read.choice!=='ok'||!read.offered||c.channel!=='whatsapp'))return await finish('staff','CHECK_OFFER');
   const creating=result.action!=='reply';
   if(!creating&&(!result.text?.trim()||result.text.length>2000))return await finish('staff','CHECK_RESPONSE');
   if(read.mode==='draft')return await finish('draft',result.reason,{result});
   const wa=c.channel==='whatsapp';
   let body:Data;
   if(wa){
     const ids=c.identities.filter((i:Data)=>i.channel==='whatsapp'&&(i.phone||i.external_id));
     if(ids.length!==1)return await finish('staff','CHECK_IDENTITY',{result});
     const {phone,external_id:bsuid}=ids[0];
     const policy=await p.policy({conversation_id:c.id});
     if(policy.ok!==true||policy.can_send!==true)return await finish('staff','CHECK_WA_POLICY',{result});
     if(creating&&!accepting){
       const pickup=result.action==='pickup';
       body={conversation_id:c.id,phone,bsuid,provider_message_id:job.provider_key,trigger_message_id:job.message_id,
        cutoff_at:last.created_at,source_type:pickup?'pickup_trigger':'chat_trigger',
        payment_mode:pickup?'cash_counter':'prepaid',request_key:'wa:'+(pickup?'pickup':'prepaid')+':'+job.provider_key};
     }else{
       body={request_id:'agent:'+job.id,type:'text',phone,bsuid,message:result.text||'Semakan order'};
       if(result.buttons)body={request_id:'agent:'+job.id,phone,bsuid,type:'interactive',
         interactive:{type:'button',body:{text:result.text},action:{buttons:[
           ['ok','Betul'],['edit','Ubah'],['staff','Tanya admin']
         ].map(([cmd,title])=>({type:'reply',reply:{id:'ico:'+job.id+':'+cmd,title}}))}}};
       const dry=await p.whatsapp({...body,dry_run:true});
       if(dry.ok!==true||dry.dry_run!==true||dry.can_send!==true||dry.has_24h_window!==true||dry.conversation_id!==c.id)
         return await finish('staff','CHECK_WA_WINDOW_OR_RECIPIENT',{result});
     }
   }else{
     if(creating||c.channel!=='shopee'||!read.shop||!c.external_customer_id)return await finish('staff','CHECK_SHOP',{result});
     body={action:'send_text',approved:true,actor:'iCetak Customer Agent',conversation_id:c.id,request_id:job.id,revision:c.revision,text:result.text};
   }
   const fresh=await p.rpc('read',ticket);
   if(fresh.error)return;
   if(fresh.mode!=='auto'||fresh.conversation?.revision!==c.revision||fresh.shop!==read.shop||
      JSON.stringify(fresh.conversation.identities)!==JSON.stringify(c.identities))
     return await finish('staff','CHAT_CHANGED');
   const claim=await p.rpc('reserve',{...ticket,state:creating?'creating':'sending',result,revision:c.revision});
   if(!claim.reserved)return;
   reserved=true;
   if(accepting){
     const out=await p.checkout!(ticket);
     const saved=out?.saved;
     if(!out?.ok||!saved?.draft_id)return await finish('uncertain','CHECK_ORDER');
     const info={draft_id:saved.draft_id,result:{...result,route:saved.state,order_no:saved.order_no}};
     if(saved.state==='staff')return await finish('created','Semak draf sebelum lulus',info);
     const message=saved.state==='pickup'&&saved.order_no?'Order '+saved.order_no+' dah direkod. Bayar masa pickup ya. Tunggu makluman siap sebelum datang.':
       saved.state==='prepaid'&&saved.token?'Semak alamat dan jumlah akhir sebelum bayar ya.\nhttps://shop.decocake.my/order-review.html?token='+encodeURIComponent(saved.token):'';
     try{
       const allow=await p.policy({conversation_id:c.id});
       if(message&&allow.ok===true&&allow.can_send===true&&(await p.rpc('receipt',ticket)).allowed===true){
         const res=await p.whatsapp({...body,message});
         if(res.ok===true&&res.provider_message_id&&res.conversation_id===c.id)
           return await finish('created',saved.state==='pickup'?'Order pickup direkod':'Pautan prepaid dihantar',{...info,receipt:String(res.provider_message_id)});
       }
     }catch{/* Already committed. Preserve the draft reference for reconciliation. */}
     return await finish('uncertain','Semak draf dan resit WhatsApp',info);
   }
   const res=await (creating?p.draft(body):wa?p.whatsapp(body):p.shopee(body));
   const id=res.result?.id||res.result?.draft_id;
   if(res.ok===true&&creating&&id)return await finish('created','',{draft_id:id});
   if(res.ok===true&&!creating&&(!result.cart||res.local_message_id)&&res.provider_message_id&&(!wa||res.conversation_id===c.id))
     return await finish('sent','',{receipt:String(res.provider_message_id)});
   return await finish('uncertain','CHECK_RECEIPT');
 }catch{
   // A timeout after a send may mean the provider accepted it. Never retry it automatically.
   return await finish(reserved?'uncertain':'failed',reserved?'CHECK_RECEIPT':'CHECK_CONNECTION');
 }
}

// The customer only receives the fixed acknowledgement. A staff suggestion,
// internal reason or generated text must never be copied into the send body.
async function handoff(p:Ports,ticket:Data,read:Data,result:Data){
 const c=read.conversation,wa=c.channel==='whatsapp';
 const hold=(ready:boolean)=>p.rpc('hold',{...ticket,revision:c.revision,result,ready});
 const ack=result.ack;
 if(read.mode!=='auto'||!ack)return await hold(false);
 let body:Data;
 try{
   if(wa){
     const ids=c.identities.filter((i:Data)=>i.channel==='whatsapp'&&(i.phone||i.external_id));
     if(ids.length!==1)return await hold(false);
     const policy=await p.policy({conversation_id:c.id});
     if(policy.ok!==true||policy.can_send!==true)return await hold(false);
     body={request_id:'agent:'+ticket.id,type:'text',phone:ids[0].phone,bsuid:ids[0].external_id,message:ack};
     const dry=await p.whatsapp({...body,dry_run:true});
     if(dry.ok!==true||dry.dry_run!==true||dry.can_send!==true||dry.has_24h_window!==true||dry.conversation_id!==c.id)return await hold(false);
   }else{
     if(c.channel!=='shopee'||!read.shop||!c.external_customer_id)return await hold(false);
     body={action:'send_text',approved:true,actor:'iCetak Customer Agent',conversation_id:c.id,request_id:ticket.id,revision:c.revision,text:ack};
   }
   const fresh=await p.rpc('read',ticket);
   if(fresh.error)return;
   if(fresh.mode!=='auto'||fresh.conversation?.revision!==c.revision||fresh.conversation.id!==c.id||
      fresh.shop!==read.shop||fresh.conversation.external_customer_id!==c.external_customer_id||
      JSON.stringify(fresh.conversation.identities)!==JSON.stringify(c.identities))return await hold(false);
 }catch{return await hold(false);}
 const claim=await hold(true);
 if(claim.reserved!==true)return;
 let receipt:string|undefined;
 try{
   const res=await (wa?p.whatsapp(body):p.shopee(body));
   if(res.ok===true&&res.provider_message_id&&(!wa||res.conversation_id===c.id))receipt=String(res.provider_message_id);
 }catch{/* Never retry an uncertain send. The staff queue is already open. */}
 await p.rpc('hold_done',{...ticket,receipt}).catch(()=>{});
}
