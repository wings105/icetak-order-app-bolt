import {needsHelp} from './help.ts';
import {renderReply} from './wording.ts';
import {summary} from './media.ts';
import { decide, identify, type Data, type Facts } from './policy.ts';
import { asksShopee, exactArticles, usableAnswer } from './questions.ts';

type ReadOnly = Pick<Facts,'price'|'link'|'quote'>&{words?:Data[];listing?:(url:string,item:Data)=>Promise<boolean>};
export const revision='2026-12-19.1';
export const articleFields='id,published,published_version';
export const publishedPath='reply_knowledge?published=not.is.null&select='+articleFields+'&order=updated_at.desc,id&limit=200';

export async function simulate(message:string,channel:string,articles:Data[],read:ReadOnly) {
 const facts={conversation:{channel},messages:[{direction:'inbound',sender_type:'customer',
   message_type:'text',text_content:message}],context:{},articles,activeReview:false,status:async()=>'',...read};
 const result=await decide(facts);
 return {mayUseGPT:needsHelp(facts,result),...renderReply(result,channel,read.words||[],articles),kind:result.kind||identify(message),engine:'SOP',policy:revision};
}

// Simulate a proposed snapshot in memory. Never save, send, plan a live job, or call GPT.
export async function previewCorrection(payload:Data,articles:Data[],read:ReadOnly){
 const {message,channel,draft,id}=payload;
 const fail=(error:string)=>({ok:false,error});
 if(!draft||typeof draft.answer!=='string'||typeof draft.title!=='string'||typeof draft.aliases!=='string'||
    typeof draft.product_scope!=='string'||!Array.isArray(draft.channels)||!draft.channels.includes(channel)||
    draft.channels.some((c:string)=>!['whatsapp','shopee'].includes(c)))return fail('Semak soalan dan saluran draf.');
 if(!usableAnswer(draft.answer.trim(),draft.channels.includes('shopee')||asksShopee(message)))
   return fail('Semak jawapan. Guna teks tanpa harga tetap, pautan, maklumat bayaran, janji tarikh atau arahan keluar Shopee.');
 const target=id||'preview';
 const others=articles.filter(a=>a.id!==target);
 const candidate={id:target,published:draft,published_version:0};
 const examples=[message,draft.title,...draft.aliases.split('\n')].map(q=>q.trim()).filter(Boolean);
 for(const text of new Set<string>(examples)){
   if(text.length>800)return fail('Pendekkan soalan alternatif kepada 800 aksara.');
   for(const c of draft.channels){
     if(exactArticles(text,[candidate],c,text).length&&exactArticles(text,others,c,text).length)
       return fail('Soalan bertindih dengan FAQ lain di '+c+' — '+text.slice(0,100)+'. Semak Knowledge dahulu.');
   }
 }
 const result=await simulate(message,channel,[...others,candidate],read);
 if(result.faq?.id!==target||result.faq?.match!=='exact')
   return fail('Jawapan ini tak boleh menggantikan aliran semasa. Semak produk, soalan alternatif dan peraturan order.');
 return {ok:true,result:{...result,source:'Pratonton draf'}};
}

// Find out whether the real decision path would allow a correction. Reuse only the
// already verified link. No second price/catalog read or call to the provider.
export async function canTeach(message:string,channel:string,articles:Data[],result:Awaited<ReturnType<typeof simulate>>){
 if(result.action!=='reply'&&result.reason!=='Semak soalan pelanggan')return false;
 const draft={channels:[channel],title:message,aliases:'',product_scope:'',answer:'Panduan ringkas.'};
 const check=await previewCorrection({message,channel,id:result.faq?.id,draft},articles,{
   link:async()=>result.link||'',price:async()=>0});
 return check.ok;
}

export type ConversationInput = {more?:boolean;role:'customer'|'staff';text:string;ref?:string;choice?:string;sample?:boolean};
const customerText=(t:Data)=>t?.role==='customer'&&t.ref===undefined&&t.choice===undefined&&t.sample===undefined;
export function validConversation(payload:Data):payload is {channel:string;scenario?:string;turns:ConversationInput[]} {
 return !!payload&&(!payload.scenario||payload.channel==='whatsapp'&&['regular','trusted','manual','prepaid'].includes(payload.scenario))&&['whatsapp','shopee'].includes(payload.channel)&&Array.isArray(payload.turns)&&
   payload.turns.length>0&&payload.turns.length<=20&&payload.turns[0]?.role==='customer'&&
   payload.turns.every((t:Data,i:number)=>t&&['customer','staff'].includes(t.role)&&typeof t.text==='string'&&t.text.length<=800&&
     (t.more===undefined||t.more===true&&customerText(t)&&customerText(payload.turns[i+1]))&&
     (t.ref===undefined?t.text.trim().length>0:t.role==='customer'&&typeof t.ref==='string'&&/^[a-f0-9-]{36}$/.test(t.ref)));
}
// Replay customer inputs and explicit operator replies against today's policy and FAQ.
// Computed replies never come from client history. No CRM, job, model or order writes.
export async function simulateConversation(payload:{channel:string;scenario?:string;turns:ConversationInput[]},articles:Data[],read:ReadOnly,refs:Data={}) {
 if(!validConversation(payload))throw Error('INVALID_CONVERSATION');
 const messages:Data[]=[],transcript:Data[]=[];
 let prior:Data|undefined;
 const scenario=payload.scenario;
 const variant={k:'edible',size:'6 inch',style:'Round / Bulat',n90:4,n180:6};
 const profile={id:'simulation',revision:1,preferred:'learn',policy:scenario==='regular'?'normal':scenario,candidate:scenario==='trusted',
   counts:{pickups:4,total90:4,last_pickup:true},variants:[variant],last:[variant]};
 let waitingForStaff=false,complete=false,acknowledged=false;
 for(const [index,turn] of payload.turns.entries()){
   if(complete)throw Error('CONVERSATION_COMPLETE');
   const text=turn.text.trim();
   if(turn.role==='staff'){
     if(!waitingForStaff)throw Error('STAFF_REPLY_NOT_EXPECTED');
     messages.push({direction:'outbound',sender_type:'seller',message_type:'text',text_content:text});
     transcript.push({role:'staff',text,index});
     prior=undefined;waitingForStaff=false;
     continue;
   }
   const vision=turn.ref?refs[turn.ref]:scenario&&turn.sample===true?{pages:[{category:'artwork',product:'unknown'}]}:undefined;
   if(turn.choice&&(!scenario||!prior?.buttons||!['ok','edit','staff'].includes(turn.choice)))throw Error('INVALID_CONVERSATION');
   if(turn.ref&&!vision)throw Error('INVALID_CONVERSATION');
   messages.push({id:'mock-'+index,created_at:new Date().toISOString(),direction:'inbound',sender_type:'customer',message_type:vision?(vision.pdf?'document':'image'):'text',text_content:text,vision});
   transcript.push({role:'customer',text:vision?[text,summary(vision)].filter(Boolean).join('\n'):text,index});
   // Replay a group of text messages without adding a synthetic shop
   // reply in between. Use the same decision path on its last message.
   if(turn.more)continue;
   if(waitingForStaff){
     transcript.push({role:'notice',text:'Menunggu balasan staf. Pilih Balasan staf untuk sambung.',index});
     continue;
   }
   const orderFlow=scenario?{profile,options:{intake:true,history:true,buttons:true,autoCash:true,autoPay:true,cashLimit:100},
     choice:turn.choice,offered:prior?.buttons,cart:prior?.cart}:undefined;
   const sales=payload.channel==='shopee'?{draft:true,shop:'188218638',listing:read.listing}:undefined;
   const facts={orderFlow,sales,conversation:{channel:payload.channel},messages,context:{},articles,activeReview:false,status:async()=>'',...read};
   const result=await decide(facts);
   const answer={mayUseGPT:!messages.some(m=>m.vision)&&needsHelp(facts,result),...renderReply(result,payload.channel,read.words||[],articles),engine:vision?'Vision + SOP':'SOP',policy:revision};
   if(result.action==='checkout'){
     complete=true;
     const path=prior?.cart?.delivery!=='pickup'?'Prepaid · link checkout, tunggu bayaran':profile.candidate&&prior?.quote?.total<=100?'Cash Counter · order dan giliran task, bayar semasa pickup':'Draf pickup · tunggu semakan staf';
     transcript.push({role:'notice',text:'Simulasi sahaja · '+path,result:answer,index});
     continue;
   }
   prior=result;
   if(result.action==='reply'){
     messages.push({direction:'outbound',sender_type:'system',message_type:'text',text_content:result.text});
     transcript.push({role:'assistant',text:answer.text,result:answer,index});
   }else{
     waitingForStaff=result.action==='staff';
     complete=['prepaid','pickup'].includes(result.action);
     if(waitingForStaff&&answer.ack){
       if(acknowledged)delete answer.ack;
       acknowledged=true;
     }
     const label=complete?(result.action==='pickup'?'Simulasi draf pickup tunai. Tiada order sebenar dibuat.':'Simulasi draf prepaid. Tiada order sebenar dibuat.'):
       result.action==='ignore'?'Tiada balasan automatik untuk pengakuan ringkas.':result.reason;
     transcript.push({role:'notice',text:label,result:answer,index});
   }
 }
 return {transcript,waitingForStaff,complete,remaining:20-payload.turns.length,policy:revision,engine:'SOP'};
}
