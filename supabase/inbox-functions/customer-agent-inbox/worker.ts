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
   // Only current conversation data crosses this internal bridge. Media is fetched separately under the live job lease.
   const conversation={...c,messages:c.messages.slice(-20).map((m:Data)=>({...m,media_url:null}))};
   const {result}=await p.plan({conversation,shop:read.shop,job:ticket,
     flow:{options:read.options,cart:read.cart,offered:read.offered,choice:read.choice}});
   if(!result||!['reply','ignore','staff','pickup','prepaid','checkout'].includes(result.action))throw Error();
   if(result.action==='ignore')return await finish('skipped',result.reason,{result});
   if(result.action==='staff'){
     await finish('staff',result.reason,{result});
     if(result.pause&&read.mode==='auto')await p.rpc('pause',{conversation_id:c.id,paused:true});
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
