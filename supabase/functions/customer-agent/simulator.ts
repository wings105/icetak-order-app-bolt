import { decide, identify, type Data, type Facts } from './policy.ts';
import { asksShopee, exactArticles, usableAnswer } from './questions.ts';

type ReadOnly = Pick<Facts,'price'|'link'>;
export const revision='2026-12-13.2';
export const articleFields='id,published,published_version';
export const publishedPath='reply_knowledge?published=not.is.null&select='+articleFields+'&order=updated_at.desc,id&limit=200';

export async function simulate(message:string,channel:string,articles:Data[],read:ReadOnly) {
 const result=await decide({conversation:{channel},messages:[{direction:'inbound',sender_type:'customer',
   message_type:'text',text_content:message}],context:{},articles,activeReview:false,status:async()=>'',...read});
 return {...result,kind:result.kind||identify(message),engine:'SOP',policy:revision};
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
