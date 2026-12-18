type Data=Record<string,any>;
type Ports={
 member:(req:Request)=>Promise<Data|null>;
 rpc:(action:string,data:Data,actor:string)=>Promise<Data>;
 plan:(body:Data)=>Promise<Data>;
 policy:(id:string)=>Promise<Data>;
 whatsapp:(body:Data)=>Promise<Data>;
 shopee:(body:Data)=>Promise<Data>;
};
const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type,x-client-info',
 'access-control-allow-methods':'POST,OPTIONS','cache-control':'no-store'};
const out=(data:Data,status=200)=>Response.json(data,{status,headers});
const fail=(error:string)=>out({ok:false,error});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const stale='Chat atau cadangan berubah. Semak mesej terkini dahulu.';
const manual='Perlu semakan staf. Balas secara manual selepas semak chat.';
const uncertain='Semak resit dan chat asal sebelum hantar lagi.';
function safeText(text:string,channel:string){
 if(!text||text.length>2000||/[\u0000-\u0009\u000b-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|#(?:ok|noted)\b/i.test(text))return false;
 if(channel==='shopee'){
   const plain=text.replace(/https:\/\/shopee\.com\.my\/product\/\d+\/\d+(?=\s|$)/ig,'');
   if(/https?:|www\.|whats\s*app|wasap|\bwa\b|watsap|(?:[\w-]+\.)+[a-z]{2,}|\d(?:[ -]?\d){8,}/i.test(plain))return false;
 }
 return true;
}
export function deskHandler(p:Ports){
 return async(req:Request)=>{
   if(req.method==='OPTIONS')return out({});
   if(req.method!=='POST')return out({ok:false},405);
   let reserved=false;
   try{
     const member=await p.member(req);
     if(!member?.id)return out({ok:false},401);
     if(member.active!==true||!['owner','admin','staff','agent'].includes(member.role))return out({ok:false},403);
     const actor='inbox:'+member.id,canTeach=member.role==='owner';
     const raw=await req.text();
     if(raw.length>9000)return out({ok:false},413);
     const b=JSON.parse(raw),action=b.action;
     const rpc=(op:string,data:Data)=>p.rpc(op,data,actor);
     if(action==='list')return out({ok:true,...await rpc('list',{})});
     if(!uuid.test(b.conversation_id))return out({ok:false},400);
     // Never forward browser-supplied actor, recipient, job, SQL action or evidence.
     const ref={conversation_id:b.conversation_id,message_id:b.message_id,version:b.version};
     if(action==='view'){
       const card=await rpc('view',{conversation_id:ref.conversation_id});
       return card.error?fail(stale):out({ok:true,card:{...card,canTeach}});
     }
     if(!uuid.test(ref.message_id)||!ref.version)return fail(stale);
     if(['dismiss','takeover','resume'].includes(action)){
       const result=await rpc(action,ref);
       return result.ok?out({ok:true}):fail(result.error==='IN_FLIGHT'?uncertain:stale);
     }
     if(!['approve','edit','generate','teach','references'].includes(action))return out({ok:false},400);
     if(action==='teach'&&!canTeach)return out({ok:false},403);
     if(['approve','edit'].includes(action)&&b.approved!==true)return fail('Kelulusan diperlukan.');
     const card=await rpc('context',ref);
     const c=card.conversation;
     if(!card.active||!c||c.id!==ref.conversation_id||c.channel!==card.channel||
       c.messages?.at(-1)?.id!==ref.message_id||!c.revision)return fail(stale);
     const conversation={...c,messages:c.messages.slice(-20).map((m:Data)=>({...m,media_url:null}))};
     const pick=action==='generate'&&b.pick!==undefined?b.pick:card.original?.pick;
     if(pick!==undefined&&(typeof pick!=='string'||!/^(?:IC\d{6}-\d{4,8}|\d{6}[A-Z0-9]{8})$/.test(pick)))return fail(stale);
     const body={action:'desk',conversation,shop:card.shop,flow:card.flow,
       ...(pick?{pick}:{}),...(action!=='generate'&&card.original?.phrasing===1?{phrasing:1}:{})};
     if(action==='references'){
       const plan=await p.plan({...body,references:true});
       if(!plan.ok||!plan.evidence)return fail('Rujukan belum tersedia. Cuba semula.');
       const current=await rpc('view',{conversation_id:ref.conversation_id});
       if(!current.active||current.version!==ref.version||current.message_id!==ref.message_id)return fail(stale);
       return out({ok:true,evidence:plan.evidence,changed:!!card.text&&plan.result.contextKey!==card.original?.contextKey});
     }
     const edited=typeof b.text==='string'?b.text.trim():'';
     if(action==='teach'){
       if(!card.teachable||!card.text||!edited||b.publish!==true)return fail('Hanya ayat panduan dan FAQ boleh diajar.');
       const saved=await p.plan({...body,actor,lesson:{version:card.wordingVersion,before:card.text,answer:edited}});
       if(!saved.ok||!saved.saved)return fail(saved.error||'Semak versi dan ayat.');
       // A later customer message must not be replaced by the edited wording.
       const update=await rpc('replace',{...ref,result:{...card.original,text:saved.answer,wordingVersion:saved.saved}});
       return out({ok:true,saved:saved.saved,changed:!update.ok});
     }
     if(action==='generate'){
       const answer=await p.plan(body);
       if(pick&&answer.result?.pick!==pick)return fail('Pilihan order tidak lagi sepadan. Muat semula rujukan.');
       if(!answer.ok||!['reply','staff','ignore'].includes(answer.result?.action)||answer.result.buttons||answer.result.quote)return fail(manual);
       const updated=await rpc('replace',{...ref,result:answer.result});
       return updated.ok?out({ok:true,same:answer.result.text===card.text}):fail(stale);
     }
     if(!card.text||b.before!==card.text)return fail(stale);
     const text=action==='edit'?edited:card.text.trim(),wa=c.channel==='whatsapp';
     if(!safeText(text,c.channel))return fail('Semak teks, pautan dan saluran sebelum hantar.');
     // Recheck order, review and identity restrictions even if no message has arrived.
     const current=await p.plan(body);
     const fresh=current.result;
     if(fresh?.contextKey!==card.original?.contextKey)return fail('Rujukan order berubah. Jana semula dan semak dahulu.');
     if(!current.ok||!fresh?.text||!['staff','reply'].includes(fresh.action)||fresh.buttons||fresh.quote)return fail(manual);
     if(fresh.text!==card.text&&card.original.engine!=='GPT + SOP'&&card.original.engine!=='Vision + SOP')return fail('Panduan berubah. Jana semula dahulu.');
     let send:Data;
     if(wa){
       const ids=c.identities.filter((v:Data)=>v.channel==='whatsapp'&&(v.phone||v.external_id));
       if(ids.length!==1)return fail('Semak identiti WhatsApp dahulu.');
       const allow=await p.policy(c.id);
       if(allow.ok!==true||allow.can_send!==true)return fail('Polisi WhatsApp menyekat penghantaran.');
       const {phone,external_id:bsuid}=ids[0];
       send={request_id:'desk:'+card.job_id,type:'text',message:text,...(phone?{phone}:{recipient_bsuid:bsuid,expected_conversation_id:c.id})};
       const check=await p.whatsapp({...send,dry_run:true});
       if(check.ok!==true||check.dry_run!==true||check.can_send!==true||check.has_24h_window!==true||check.conversation_id!==c.id)
         return fail('Semak penerima dan tempoh 24 jam WhatsApp.');
     }else{
       if(c.channel!=='shopee'||!card.shop||!c.external_customer_id)return fail('Semak akaun Shopee.');
       send={action:'send_text',approved:true,actor,conversation_id:c.id,request_id:card.job_id,revision:c.revision,text};
     }
     const claim=await rpc('reserve',{...ref,text});
     if(!claim.lease||claim.job_id!==card.job_id)return fail(stale);
     reserved=true;
     let receipt:string|undefined;
     try{
       const result=await (wa?p.whatsapp(send):p.shopee(send));
       if(result.ok===true&&result.provider_message_id&&(!wa||result.conversation_id===c.id))receipt=String(result.provider_message_id);
     }catch{/* No automatic retry after a provider attempt. */}
     const done=await rpc('settle',{...claim,receipt});
     return receipt&&done.state==='sent'?out({ok:true,sent:true}):fail(uncertain);
   }catch{return fail(reserved?uncertain:'Tak dapat sahkan tindakan. Muat semula dan semak chat.');}
 };
}
