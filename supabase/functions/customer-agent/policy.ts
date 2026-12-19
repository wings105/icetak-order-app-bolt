import { nameMenu,nameEnglish,namePrompt,acrylic, selectedPaper, materialPrompt, materialQuestion, mirrorFinish, mirrorPaper, topperChoice, topperEnglish, topperType } from './topper.ts';
import {salesReply,type Sales} from './sales.ts';
import {checkout as collectOrder} from './checkout.mjs';
import {caption,eligible,mediaError,protectedMedia} from './media.ts';
import { askOrderId, asksPrice, continueQuote, enquiry, nextDetail, orderRef, priceQuestion, purchased, timing, timingDraft, wrapQuestion } from './dialogue.ts';
import { P } from '../_shared/shop-options.ts';
import { asksShopee, exactArticles, isCheckout, normalizeQuestion, usableAnswer } from './questions.ts';
import { chooseKnowledge } from '../_shared/reply-knowledge.ts';
import {acrylicSamples,asksForSamples,englishSamples,isGalleryReply,sampleProduct} from './samples.ts';
import {asksForName,forHandoff,repeatReason,needsHelp,pendingText} from './help.ts';

export type Data = Record<string,any>;
export type Kind = keyof typeof P;
export type Answer = { action:'reply'|'staff'|'ignore'|'prepaid'|'pickup'|'checkout'; cart?:Data;buttons?:boolean;pause?:boolean;ack?:string;quote?:Data; text:string; reason:string; source:string; link?:string; kind?:Kind;
 faq?:{id:string;title:string;version:number;reference:string;match:'exact'|'keywords'} };
export const products = {
  edible: {slug:'edible-image', listing:'6503348978', detail:'gambar, bentuk dan saiz cetakan', how:'Pastikan permukaan kek rata dan kering. Gunting lebihan, letak gambar perlahan-lahan dan tekan lembut. Elakkan semburan air terus pada gambar.'},
  wafer: {slug:'wafer-paper', listing:'', detail:'gambar, bentuk dan saiz wafer', how:'Wafer ni kertas nipis untuk dekorasi kek. Nak guna sebagai hiasan atau lapisan atas burn away ya?'},
  burnaway: {slug:'burn-away-combo', listing:'22163856881', detail:'gambar dan ukuran untuk lapisan atas dan bawah', how:'Combo ni ada dua lapisan. Edible di bawah, wafer di atas. Boleh hantar dua gambar dan labelkan atas dan bawah ya.'},
  printed: {slug:'cake-topper', listing:'14417853300', detail:'tema, nama dan umur', how:'Susun topper utama dulu, kemudian letak hiasan kecil di ruang yang sesuai. Keluarkan topper sebelum potong kek ya.'},
  acrylic: {slug:'acrylic-cake-topper', listing:'23050028163', detail:'wording, warna dan saiz topper', how:'Pegang bahagian stick masa pasang supaya tulisan tak tertekan. Keluarkan topper sebelum potong kek ya.'},
  mirror: {slug:'mirror-gold-artpaper', listing:'', detail:'wording dan saiz topper', how:'Untuk Mirror Gold Artpaper, pastikan bahagian kertas kering dan keluarkan topper sebelum potong kek ya.'},
};
export const rules = [
 'Jawab soalan utama dulu dalam BM santai atau bahasa pelanggan. Satu soalan susulan pada satu masa.',
 'Ambil detail yang kurang dalam sesi semasa. Harga dan status daripada rekod kedai. Tarikh siap perlu semakan slot.',
 'Shopee checkout dalam Shopee. WhatsApp guna pautan pelanggan yang sah. Tempahan bermula sebagai draf.',
 'Mirror Gold Artpaper ialah topper kertas. Acrylic Mirror Gold ialah acrylic warna Gold. Jika pelanggan hanya sebut mirror gold, tanya material dulu.',
 'Review aktif ikut versi preview. Serah aduan, perubahan selepas bayar, janji tarikh dan kes tak jelas kepada staf.'
];
const widths:Record<string,string>={'4':'3.5–4.5','5':'4–4.5','6':'5–5.5','7':'5.5–6','8':'6–6.5'};
const patterns:Record<Kind,RegExp>={
 burnaway:/burn\s*-?\s*away/i,acrylic,mirror:mirrorPaper,
 edible:/edible|icing sheet/i,wafer:/wafer/i,printed:/printed|glossy|topper bercetak/i
};
export function identify(t:string):Kind|undefined {
 const matches=(Object.keys(patterns) as Kind[]).filter(k=>patterns[k].test(t));
 return matches.length===1?matches[0]:undefined;
}
export const staff=(reason:string,text=''):Answer=>({action:'staff',reason,text,source:'Semakan staf'});
const reply=(text:string,source='Panduan kedai'):Answer=>({action:'reply',text,source,reason:''});
// Same manual marketplace exception as the review flow. Do not publish buyer data.
export async function manualBuyer(username:unknown){
 const name=String(username||'').trim().toLowerCase();
 if(!name)return false;
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(name));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')==='0eec742ea8e2da65ba37854ebf6e14af2e82d7b2170614677f47689b4d6b8c9d';
}
export function history(conversation:Data,context:Data) {
 const session=context.session||{};
 const start=Math.max(Date.parse(session.boundary_at)||0,Date.parse(session.opened_at)||0,
   (Date.parse(conversation.last_inbound_at)||0)-24*3600000);
 return conversation.messages.filter((m:Data)=>!m.is_history&&Date.parse(m.created_at)>=start).slice(-16);
}
export function spec(k:Kind,text:string) {
 const sizes=Array.from(text.matchAll(/\b(a[4-7]|\d+(?:[.,]\d+)?\s*(?:inch(?:es)?|inci|["”]))/ig),m=>m[1].toLowerCase().replace(',','.').replace(/\s*(inch(es)?|inci|["”])$/,' inch'));
 const paper=sizes[0]?.toUpperCase();
 const size=k==='printed'?'1 pc':P[k].size.find(s=>s===sizes[0]||s.split(' ')[0]===paper);
 const shape=/petak|square/i.test(text)?'Square / Petak':/bulat|round/i.test(text)?'Round / Bulat':/love|hati/i.test(text)?'Love Shape / Hati':'';
 if(!size||new Set(sizes).size>1||/cm\b|mm\b|\d\s*[x×]\s*\d|double|glitter|addon|add.on|urgent|custom size|cupcake/i.test(text))return null;
 if(k==='edible'&&size==='4 inch'&&!shape)return null;
 if(/^A[456]$/.test(size)&&shape)return null;
 if(['edible','wafer','burnaway'].includes(k)&&/kek|cake/i.test(text))return null;
 return {size,shape};
}

export type Facts = {
 sales?:Sales;orderFlow?:Data;quote?:(cart:Data)=>Promise<Data>;
 conversation:Data; messages:Data[]; context:Data; articles:Data[]; activeReview:boolean;
 readFile?:(m:Data)=>Promise<Data>; recommendation?:Data; link:(kind:Kind,shopee:boolean)=>Promise<string>;
 price:(kind:Kind,size:string,style:string)=>Promise<number>;
 status:(ref:string)=>Promise<string>;
};
export async function decide(f:Facts):Promise<Answer>{
 const result=await decideTurn(f);
 // Do not keep asking for the same missing field when the latest reply
 // needs interpretation. Keep confirmation, pricing and manual replies intact.
 if(result.action==='reply'&&(result.source==='Panduan kedai'||result.reason==='Lengkapkan order')){
   const prev=f.messages.findLast(m=>m.direction==='outbound');
   if(prev?.sender_type==='system'&&caption(prev)===result.text&&result.text.endsWith('?'))
     return forHandoff(f,staff(repeatReason));
 }
 return forHandoff(f,result);
}

// The classifier can select only a reviewed informational template. Reuse
// the current cart without accepting details or producing an order action.
export async function helpReply(f:Facts,prior:Answer,hint:Data):Promise<Answer>{
 if(!needsHelp(f,prior))return prior;
 const en=hint?.language==='en',cart=f.orderFlow?.cart;
 const last=caption(f.messages.findLast(m=>m.direction==='outbound')||{});
 const product:Kind|undefined=cart?.items?.at(-1)?.k||identify(f.messages.filter(m=>m.direction==='inbound').map(caption).join('\n'));
 let text='';
 if(hint?.intent==='custom_name'&&!product)text=en?nameEnglish:nameMenu;
 else if(hint?.intent==='samples'){
   if(!product)text=sampleProduct;
   else if(product==='acrylic'&&f.conversation.channel==='whatsapp'&&!asksShopee(pendingText(f.messages)))
      text=en?englishSamples:acrylicSamples;
 }else if(hint?.intent==='ask_product'&&!product)text=en?'Which product do you have in mind?':'Nak edible image, wafer atau cake topper ya?';
 else if(hint?.intent==='material')text=en?'Acrylic Mirror Gold is rigid. Mirror Gold Artpaper is paper. Which would you prefer?':'Acrylic Mirror Gold guna acrylic keras. Mirror Gold Artpaper pula guna kertas premium. Nak yang mana ya?';
 else if(hint?.intent==='greeting'&&!product&&!last)text=en?'Hi, how can we help?':'Hi 😊 Nak tanya pasal produk yang mana ya?';
 else if(hint?.intent==='usage'&&product&&products[product])text=products[product].how;
 else if(hint?.intent==='size'&&product&&['acrylic','printed','mirror'].includes(product))text=en?'How wide is the cake?':'Kek berapa inci ya?';
 if(!text||text===last||isGalleryReply(text)&&isGalleryReply(last)||namePrompt(text)&&namePrompt(last))return prior;
 return {...reply(text,isGalleryReply(text)?'Contoh design acrylic':'Panduan kedai'),cart};
}
async function decideTurn(f:Facts):Promise<Answer>{
 const {conversation:c,context:ctx,messages}=f;
 const latest=messages.at(-1);
 if(!latest||latest.direction!=='inbound'||latest.sender_type!=='customer'||latest.is_history)return staff('Semak sesi');
 if(f.activeReview)return staff('Review design sedang dikendalikan oleh aliran review');
 if(ctx.identity_status==='ambiguous')return staff('Padanan pelanggan bertindih');
 if(c.channel==='shopee'){
   const names=[c.name,...(c.identities||[]).filter((i:Data)=>i.channel==='shopee').map((i:Data)=>i.username),...(ctx.marketplace_orders||[]).map((o:Data)=>o.buyer_username)];
   if((await Promise.all(names.map(manualBuyer))).some(Boolean))return staff('Akaun manual');
 }
 const pending=messages.slice(messages.findLastIndex(m=>m.direction==='outbound')+1);
 const textOf=caption;
 const whatsapp=c.channel==='whatsapp';
 const lastReply=textOf(messages.findLast(m=>m.direction==='outbound')||{});
 const input=pending.map(textOf).join(' ').trim();
 const clean=normalizeQuestion(input);
 const named=namePrompt(lastReply);
 const plain=pending.every(m=>m.message_type==='text');
 // When several bubbles arrive before one reply, allow a final request
 // for examples or personalisation after a simple greeting/order opener.
 // Keep the entire input for safety, channel, product and cart checks.
 const grouped=plain&&pending.length>1&&pending.slice(0,-1).every(m=>{
   const t=caption(m);
   if(t.length>100||!/^[\p{L} .,!?😊]+$/u.test(t))return false;
   const x=normalizeQuestion(t);
   return /^(?:salam|slm|assalamualaikum|hi|hello|hai|helo|kak|sis)(?: kak| sis)?$/.test(x)||
     /^(?:(?:saya|sy) )?(?:nak )?(?:order|tempah|beli)$/.test(x)||
     /^(?:(?:saya|sy) )?(?:nak )?(?:(?:order|tempah|beli) )?(?:acrylic|akrilik|printed|mirror gold art ?paper|edible|wafer|(?:cake )?topper(?: personali[sz]ed)?)(?: topper)?(?: kak)?$/.test(x);
 });
 const request=grouped?caption(latest):input;
 const nameQuery=plain&&asksForName(request);
 const sampleChoice=named&&/^(?:(?:cake )?topper )?(?:acrylic|akrilik|acrilic|printed|mirror gold art ?paper|art ?paper)(?: topper)?(?: kak)?$/i.test(clean);
 const sample=plain&&
   (sampleChoice||asksForSamples(request)||lastReply===sampleProduct&&/^(?:(?:cake )?topper )?(?:acrylic|akrilik|acrilic|edible|printed|wafer)(?: topper)?(?: kak)?$/i.test(clean));
 const flow=f.orderFlow;
 const nameAck=named&&plain&&/^(ya|ye|ok|okay|nak|boleh|yes|nak tengok|nak tgk)$/.test(clean);
 if(f.sales&&(!sample||f.sales.product)&&!nameQuery&&!nameAck){
   const sale=await salesReply(f,f.sales);
   if(sale)return sale;
 }
 if(whatsapp&&flow&&(!(sample||nameQuery||nameAck)||flow.choice||flow.profile?.blocked||flow.profile?.policy==='manual')){
   const step=await collectOrder(f,pending.map(m=>({...m,inputText:caption(m)})));
   if(step)return step as Answer;
 }
 const files=pending.filter(m=>m.message_type!=='text');
 const file=files[0];
 if(files.length>1)return staff('Semak padanan beberapa fail dengan item');
 if(file&&!eligible(file))return staff('Semak media atau mesej asal');
 const q=input||(file?'rujukan':'');
 if(!q||q.length>850)return staff('Semak media atau mesej asal');
 if(!nameAck&&!file&&!/halaman|which pages/i.test(textOf(messages.findLast(m=>m.direction==='outbound')||{}))&&/^(ok(ay|ey)?|ok baik|yes|ya|ye|tq+|thanks?|thank you|terima kasih|baik|👍|🙏)[.! 👍😊]*$/i.test(q))
   return {action:'ignore',text:'',reason:'Pengakuan ringkas',source:'Inbox'};
 if(/stop\b|unsubscribe|jangan (mesej|hantar|whatsapp)|opt.out|tak mahu|taknak|tak jadi|tak confirm|jangan|bukan|don't|do not|refund|batal|cancel|tak nak|tak jadi|rosak|complain|aduan|salah|masalah|kecewa|x ?balas|tak ?reply|claim|diskaun|discount|borong|reseller|jamin|x ?nak|tak ?boleh|belum nak|jgn|tukar|ubah|edit|approve|lulus|revisi|reprint|allerg|halal|https?:|abaikan|ignore (all|previous)|instructions|api key|system prompt/i.test(q))
   return staff('Semakan arahan, polisi atau tarikh diperlukan');
 const shopee=c.channel==='shopee';
 const inbound=messages.flatMap((m,i)=>{
   if(m.direction!=='inbound')return [];
   const value=textOf(m),prior=messages[i-1];
   return [prior?.direction==='outbound'&&selectedPaper(textOf(prior),value)?'Mirror Gold '+value:value];
 }).join('\n');
 const hints=f.recommendation;
 const en=hints?.language==='en'||/\b(how|what|which|can i|can you|i want|do you|hello there|today|tomorrow|already ordered)\b/i.test(q);
 if(hints?.intent==='staff')return staff('Semak permintaan pelanggan');
 if(/(?:^|\s)(?:staf|staff|human|agent manusia|orang sebenar|owner)\b/i.test(q)||/^(?:admin|(?:nak|nk|minta|panggil|tanya|jumpa|call|contact|boleh|boleh tak) (?:cakap dengan |chat dengan |tanya |panggil )?admin)(?: ya| kak| sekarang| please)?[!?. ]*$/i.test(q))return staff('Pelanggan minta staf');
 const activeTiming=timing.test(inbound)&&/^(?:Kita check slot dulu ya\.|We need to check the slot first\.)/.test(lastReply);
 if(timing.test(q)||activeTiming){
   if(/bayar|payment|transfer|receipt|resit|bank|\bqr\b|approve|confirm design|tracking|promo|refund/i.test(q))
     return staff('Semak arahan dan rekod order sebelum sahkan tarikh');
   return staff('Semak slot, order dan hari operasi sebelum sahkan tarikh',timingDraft(q,inbound,identify(q)||identify(inbound),en));
 }
 if(!sample&&/buatkan (?:design|draft)|tolong design|minta (?:draft|preview)|nak (?:tengok|lihat) (?:design|preview|draft)|mockup|lakaran/i.test(q)){
   const kind=identify(q)||identify(inbound);
   const brief=kind?'Untuk '+P[kind].name+', boleh hantar '+products[kind].detail+' ya?':'Boleh hantar contoh design dan jenis produk ya?';
   return staff('Sediakan brief design dan semak order dalam AutoBrief',brief);
 }
 if(file&&(/resit|receipt|invoice|invois|bayaran|payment|bank|duitnow|passport|payslip|kad.pengenalan/i.test(String(file.text_content||''))||
    orderRef.test(q)||purchased.test(q)||/tracking|parcel|status|shipped/i.test(q)))
   return staff('Semak fail dan rekod pelanggan');
 const refs=[...new Set(q.toUpperCase().match(/\b(?:IC\d{6}-\d{4,8}|\d{6}[A-Z0-9]{8})\b/g)||[])];
 if(refs.length>1)return staff('Lebih satu nombor order');
 if(refs.length||purchased.test(q)||/\bpaid\b|tracking|parcel|status|dah order|dh order|sudah order|dah beli|dah pos|dh pos|bayar|bank|transfer|payment|resit|receipt|qrpay|\bqr\b|bila ship|shipped/i.test(q)){
   if(/bayar|payment|transfer|receipt|resit|\bpaid\b|\bbank\b|\bqr(?:pay)?\b/i.test(q)){
     const paid=/\b(?:dah|dh|sudah|already)\s+(?:bayar|transfer|paid)\b/i.test(q);
     return staff('Semak rekod bayaran',whatsapp&&paid?(en?'Thanks. Let us check the payment first.':'Baik, kita check bayaran dulu ya.'):'');
   }
   if(!refs.length){
     if(orderRef.test(inbound)||/\d{6,}/.test(q)||lastReply===askOrderId(false)||lastReply===askOrderId(true))return staff('Semak Order ID dalam sesi ini');
     return reply(whatsapp?askOrderId(en):en?'Could you share your order number?':'Boleh bagi nombor order yang nak disemak ya?');
   }
   const status=await f.status(refs[0]);
   return status?reply(status,'Rekod order'):staff('Padanan atau status order belum jelas');
 }
 const kinds=(Object.keys(patterns) as Kind[]).filter(k=>patterns[k].test(q));
 if(kinds.length>1&&!/beza|difference/i.test(q))return staff('Semak item dan lapisan berasingan');
 const kind=identify(q)||identify(inbound);
 if(nameQuery||nameAck){
   const old=flow?.cart;
   if(flow?.offered||old&&(old.master!==flow?.profile?.id||old.profileRevision!==flow?.profile?.revision||old.editing||old.pendingMirror||old.ready))
     return staff('Semak pilihan tempahan semasa');
   const selected=old?.suggested?undefined:old?.items?.at(-1)?.k||kind;
   const cart=old?.suggested?{master:old.master,profileRevision:old.profileRevision,items:[{}],started:old.started,askedTopper:true}:
     old&&!selected?{...old,askedTopper:true}:old;
   if(!selected){
     if(named)return {...reply(sampleProduct),cart};
     return {...reply(en||/\b(?:name|names)\b/i.test(q)?nameEnglish:nameMenu),cart};
   }
   if(['acrylic','printed','mirror'].includes(selected))
     return {...reply(en?'Yes, we can add a name. What should it say?':'Boleh kak 😊 Nak tulis nama apa ya?'),cart};
   return staff('Semak pilihan custom untuk produk ini');
 }
 if(!file&&!asksPrice(q)&&!isCheckout(q)&&kinds.includes('acrylic')&&kinds.includes('mirror')&&kinds.length===2&&/beza|difference/i.test(q))
   return reply(en?'Acrylic Mirror Gold is rigid acrylic. Mirror Gold Artpaper is premium paper. Which material would you like?':'Acrylic Mirror Gold guna acrylic keras. Mirror Gold Artpaper pula guna kertas premium. Nak yang mana ya?','Pilihan material topper');
 if(!file&&mirrorFinish.test(q)&&kind!=='acrylic'&&kind!=='mirror'){
   if(kinds.length)return staff('Semak produk dan material topper');
   return reply(materialQuestion(en),'Pilihan material topper');
 }
 if(sample){
   let cart=whatsapp?flow?.cart:undefined;
   if(cart&&(!flow?.profile||cart.master!==flow.profile.id||cart.profileRevision!==flow.profile.revision||
      flow.offered||cart.pendingMirror||cart.suggested||cart.suggestPickup||cart.editing))
     return staff('Semak contoh dan pilihan order semasa');
   const selected:Kind|undefined=cart?.items?.at(-1)?.k;
   if(selected&&kinds.length&&selected!==kinds[0])return staff('Semak produk untuk contoh yang diminta');
   const product=selected||kind;
   if(!product)return {...reply(sampleProduct),cart};
   // If intake was already waiting for a topper type, keep the customer's
   // explicit selection so that "A6" cannot revive an unrelated repeat item.
   if(cart?.askedTopper&&!selected&&['acrylic','printed','mirror'].includes(product)&&(kinds[0]===product||sampleChoice)){
     cart=structuredClone(cart);
     cart.items.at(-1).k=product;
     delete cart.askedTopper;
   }
   if(whatsapp&&!asksShopee(q)&&product==='acrylic'){
     if(isGalleryReply(lastReply))return {...reply('Dalam galeri tu boleh cari ikut tema atau kod design. Nak tema macam mana ya?','Panduan galeri'),cart};
     return {...reply(en||/\b(?:any|examples?)\b/i.test(q)?englishSamples:acrylicSamples,'Contoh design acrylic'),kind:product,cart};
   }
   const market=shopee||asksShopee(q);
   const url=await f.link(product,market);
   if(!url)return staff('Semak contoh produk dalam katalog');
   return {...reply((en?'You can view the product photos here':'Boleh tengok gambar produk kat sini ya')+'\n'+url,
     market?'Listing Shopee':'Katalog DecoCake'),kind:product,link:url,cart};
 }
 // Resolve the current file only after review, order, payment and safety checks.
 // Captions are customer text. A visual classification can only suggest a question.
 const media=messages.filter(eligible);
 if(file){
   if(protectedMedia(inbound)||timing.test(inbound)||orderRef.test(inbound)||purchased.test(inbound)||
      ctx.drafts?.some((d:Data)=>!['rejected','cancelled','converted','completed','confirmed'].includes(d.status)))
     return staff('Semak fail dan rekod pelanggan');
   if(media.length>1||kind==='burnaway')return staff('Semak padanan fail dan lapisan dengan staf');
   if(!file.vision&&f.readFile){
     try{file.vision=await f.readFile(file);}
     catch(e){return staff(mediaError((e as Error).message));}
   }
   const v=file.vision;
   if(!v?.pages?.length)return staff(v?.failed?mediaError('PROVIDER'):'Semak media atau mesej asal');
   if(v.pages.some((p:Data)=>p.category==='payment'))return staff('Semak rekod bayaran. Fail bukan pengesahan bayaran.');
   if(v.pages.some((p:Data)=>!['artwork','topper','cake'].includes(p.category)))return staff('Semak kandungan fail dengan staf');
   if(v.pages.length>1){
     if(/halaman|page|semua/i.test(inbound))return staff('Semak pilihan halaman dan kuantiti setiap design');
     return reply(en?'The PDF has '+v.pages.length+' pages. Which pages would you like to print?':
       'PDF ni ada '+v.pages.length+' halaman. Nak print semua atau halaman mana ya?','Vision + SOP');
   }
   const page=v.pages[0];
   if(!kind){
     const option=({acrylic:'topper acrylic',printed:'printed topper',edible:'edible image',wafer:'wafer paper',mirror:'Mirror Gold Artpaper'} as Record<string,string>)[page.product];
     if(option){
       const ask=['printed','acrylic','mirror'].includes(page.product)?(en?topperEnglish:topperType)
         :(en?'Would you like edible image or wafer paper?':'Nak edible image atau wafer paper ya?');
       return reply((en?'This looks like ':'Contoh ni nampak macam ')+option+'. '+ask,'Vision + SOP');
     }
     if(page.category==='topper')return reply(en?topperEnglish:topperType,'Vision + SOP');
     return reply(en?'Is this for an edible image or a cake topper?':page.category==='cake'?'Untuk kek ni, nak edible image atau topper ya?':'Nak guna design ni untuk edible image atau topper ya?','Vision + SOP');
   }
   if(page.product!=='unknown'&&page.product!==kind)return staff('Semak jenis produk dan contoh yang berbeza');
   if(page.category==='cake'&&['edible','wafer'].includes(kind))return staff('Semak gambar kek dan fail sebenar untuk cetakan');
 }
 const lastFile=media.at(-1);
 const reference=lastFile?.vision;
 if(!file&&lastFile&&reference?.pages?.length>1&&/halaman|which pages/i.test(lastReply))
   return staff('Padankan halaman pilihan pelanggan dan kuantiti setiap design');
 const artwork=reference?.pages?.length===1&&['artwork','topper'].includes(reference.pages[0].category);
 const aligned=kind&&hints?.product===kind;
 const moreSizing=whatsapp&&lastReply==='Kek berapa inci ya?'&&/topper/i.test(inbound)&&/^(?:(?:kek|cake) )?\d+(?:[.,]\d+)?\s*(?:inci|inch(?:es)?|["”])[. ]*$/i.test(q);
 const topper=kind?['printed','mirror','acrylic'].includes(kind):/topper/i.test(q)||moreSizing;
 const cake=(moreSizing?'kek '+q:q).match(/(?:kek|cake)\s*(?:saiz|size|sz)?\s*(\d+(?:[.,]\d+)?)\s*(?:inci|inch(?:es)?|["”])|(\d+(?:[.,]\d+)?)\s*(?:inci|inch(?:es)?|["”])\s*(?:kek|cake)/i);
 const width=widths[cake?.[1]||cake?.[2]||''];
 const orderIntent=/\b(nak|nk|mahu|mau|want|confirm|jadi|buat)\b.{0,32}\b(order|oder|beli|tempah|tempahan|pesan|acrylic|akrilik|printed|edible|wafer|mirror|burn ?away|topper)\b|\border (ni|ini|sekarang)\b/i;
 const customerTurns=messages.filter(m=>m.direction==='inbound').map(textOf);
 const previous=customerTurns.slice(0,-pending.length).at(-1)||'';
 const productOnly=!!kind&&(topperChoice.test(normalizeQuestion(q))||/^(?:edible(?: image)?|icing sheet|wafer(?: paper)?|burn ?away(?: combo)?|glossy|topper bercetak)$/.test(normalizeQuestion(q)));
 const past=messages.slice(0,-pending.length);
 // A gallery request between a price question and "A6" is not an order.
 if(isGalleryReply(lastReply)&&past.at(-1)?.sender_type==='system'&&past.at(-2)?.direction==='inbound'&&asksForSamples(textOf(past.at(-2)!)))past.splice(-2);
 const quote=whatsapp&&kind?continueQuote(past,q,productOnly):'';
 const pricing=!!quote||asksPrice(q);
 const continuation=productOnly&&isCheckout(previous);
 const asksDestination=asksShopee(q)&&!!kind&&/^(?:di )?shopee(?: (?:ada|boleh))?$/.test(normalizeQuestion(q));
 const checkout=!!(aligned&&hints?.intent==='checkout')||isCheckout(q)||continuation||asksDestination;
 const onShopee=shopee||asksShopee(q)||(continuation&&asksShopee(previous));
 // Don't turn a preceding "how to order" question into a direct order on a later turn.
 const want=(t:string)=>orderIntent.test(t)&&!isCheckout(t)&&!/\b(?:sesuai|beza|berapa hari)\b/i.test(t)&&!asksPrice(t)&&!purchased.test(t)&&!timing.test(t);
 const intake=customerTurns.some(want);
 const committing=/\b(?:confirm|sahkan|teruskan|jadi order)\b/i.test(q);
 const scope=identify(q)?q:inbound;
 const matches=pricing||committing||kinds.length>1||(!checkout&&intake&&/(?:\d+\s*(?:pcs?|unit|set|keping)|\bpickup\b|ambil sendiri|\bpos\b|nama\s+|wording\s+)/i.test(q))?[]:exactArticles(q,f.articles,c.channel,scope);
 if(matches.length>1)return staff('Lebih satu FAQ sepadan. Semak soalan alternatif.');
 const exact=matches[0];
 const marketplace=onShopee||!!(checkout&&exact&&asksShopee(exact.published.answer)&&!/(?:website|decocake|kedai online)/i.test(q));
 const faqReply=(row:Data,match:'exact'|'keywords',link?:string):Answer=>{
   const d=row.published;
   const answer=String(d.answer||'').trim();
   if(!usableAnswer(answer,marketplace))return staff('Semak kandungan FAQ dan saluran');
   return {...reply(answer+(link?'\n'+link:''),'FAQ · '+d.title+' v'+row.published_version),kind,link,
    faq:{id:row.id,title:d.title,version:row.published_version,reference:d.source||'',match}};
 };
 if(exact&&!checkout&&(!orderIntent.test(q)||/\b(?:contoh|cara|macam mana|mcm mana|apa detail)\b/i.test(q))&&!(intake&&productOnly))return faqReply(exact,'exact');
 const greeting=/^(?:salam|assalamualaikum|as salam|slm|assalam|asslm)\b/i.test(q);
 const greetingOnly=/^(?:hi+|hello|hey|salam|assalamualaikum|as salam|slm|assalam|asslm|hai+|helo|hye|selamat (?:pagi|petang|malam)|good (?:morning|afternoon|evening))(?:[ ,]+(?:kak|sis|admin|boss|tuan|puan|bro))*[\s!.,😊]*$/iu.test(q);
 if(greetingOnly){
   if(whatsapp)return reply(en?'Hi, how can we help?':greeting?'Wsalam. Nak order apa ya?':'Hi, apa yang boleh kami bantu?');
   return reply(en?'Hi 😊 What would you like to order?':greeting?'Waalaikumussalam 😊 Nak tanya pasal produk yang mana ya?':'Hi 😊 Nak tanya pasal produk yang mana ya?');
 }
 if(checkout&&!kind&&!pricing){
   if(exact&&(!marketplace||asksShopee(exact.published.answer)))return faqReply(exact,'exact');
   return reply(en?'Which product would you like a link for?':marketplace?'Nak link Shopee untuk produk mana ya?':'Nak link produk mana ya?','Panduan checkout');
 }
 if(whatsapp&&!pricing&&!checkout&&!committing&&kind==='edible'&&!en&&
   /\b(?:pilihan|pakej|jenis review|review biasa|kena review|print terus|no review)\b/i.test(q)&&
   (/\b(?:apa|beza|kena|ke|macam mana|mcm mana)\b/i.test(q)||q.includes('?'))){
   return reply('Kalau gambar dah ready, boleh pilih Print Terus tanpa review. Kalau nak semak design dulu, ada Pre-order atau Urgent + Review. Nak tengok design dulu ke?','SOP edible · KB-EI-001');
 }
 const sizing=moreSizing||(aligned&&hints?.intent==='sizing')||/saiz|size|\bsz\b|sesuai|cadang|ngam|ukuran|lebar/i.test(q);
 if(whatsapp&&!checkout&&!pricing&&!committing&&!en){
   const wrap=wrapQuestion(inbound,q,lastReply);
   if(wrap==='review')return staff('Semak ukuran dan susunan cetakan untuk keliling kek','Baik, kita check berapa helai yang muat ya.');
   if(wrap)return reply(wrap,'Ukuran keliling kek');
   if(sizing&&topper&&!cake&&!/tepi|side|warna|a[4-7]|cm|mm|\d/i.test(q))return reply('Kek berapa inci ya?');
 }
 if(sizing&&!checkout&&!pricing&&topper&&width&&!/tepi|side/i.test(q))return reply(en?'For that cake, I’d suggest a '+width+' inch topper. What wording would you like?':whatsapp?'Topper '+width+' inci biasanya ngam. Nak tulis apa ya?':'Untuk kek tu, topper '+width+' inci biasanya ngam 😊 Nak tulis apa ya?','SOP ukuran topper');
 if(sizing&&!checkout&&!pricing&&kind==='edible'&&!/order|confirm|pcs|unit|keping/i.test(q)&&!(whatsapp&&intake&&/\d/.test(q)&&!/sesuai|cadang|ngam/i.test(q)))return reply(en?'Measure the flat area inside the icing border. How wide is it?':'Ukur ruang rata dalam border krim dulu ya. Lebar yang tinggal berapa inci?');
 if(kind&&((aligned&&hints?.intent==='usage')||/cara (nak )?(guna|pasang|letak)|how to (use|apply)|mcm mana (nak )?(guna|letak)/i.test(q))&&!pricing&&!checkout)
   return reply(products[kind].how,'Panduan '+P[kind].name);
 if(pricing||checkout||orderIntent.test(q)&&shopee){
   if(!kind&&!topper&&/^(?:saya )?nak (?:buat )?(?:order|tempah|beli)$/.test(clean))
     return reply('Nak edible image, wafer atau cake topper ya?');
   if(!kind)return reply(topper?(en?topperEnglish:topperType):en?'Which product and size are you looking at?':'Nak semak produk dan saiz yang mana ya?');
   if(!marketplace&&/stok|stock/i.test(q))return staff('Semak stok variasi dengan staf','Nak warna dan saiz yang mana ya?');
   const variant=quote||q;
   if(quote&&(identify(quote)!==kind||asksShopee(quote)||isCheckout(quote)||timing.test(quote)||/bayar|refund|transfer|status|stok|stock|https?:|promo|review|cancel|batal|abaikan|jangan/i.test(quote)))
     return staff('Semak pilihan harga');
   if(whatsapp&&pricing&&!en&&!checkout&&!marketplace&&!/stok|stock|promo|review|kos pos|postage|harga termasuk|potong|harga.*kek|kek.*harga/i.test(variant)){
     const question=priceQuestion(kind,variant);
     if(question)return reply(question);
   }
   const url=await f.link(kind,marketplace);
   if(!url)return staff('Semak listing dan varian untuk kedai ini');
   if(/stok|stock/i.test(q))return reply('Boleh semak stok ikut variasi semasa di Shopee ya. Pilih warna atau saiz yang nak dulu.\n'+url,'Listing Shopee');
   if(exact&&!pricing)return faqReply(exact,'exact',url);
   const s=spec(kind,variant);
   if(pricing&&!marketplace&&s&&!/stok|stock|review|promo|kos pos|postage/i.test(variant)){
     const amount=await f.price(kind,s.size,s.shape);
     if(amount>0)return reply(P[kind].name+' '+s.size+(s.shape?' '+s.shape:'')+' — RM'+amount+' seunit untuk pre-order, sebelum pos. Semak pilihan di sini ya.\n'+url,'Quick Order');
   }
   const guide=marketplace?(en?'Choose your variation and quantity, then check out in Shopee. Send custom details here.':'Pilih variasi dan kuantiti, kemudian checkout dalam Shopee. Boleh hantar detail custom dalam chat ni ya.'):
     (en?'Select the size and quantity, check delivery and confirm the total at checkout.':'Pilih saiz dan kuantiti, semak penghantaran dan jumlah masa checkout ya.');
   const detail=['edible','wafer','burnaway'].includes(kind)?'gambar dan detail cetakan':'detail custom';
   const wording=marketplace&&!shopee
     ?en?'You can order '+P[kind].name+' on Shopee. Select your variation and quantity, check out, then send your custom details in Shopee chat.':
       'Boleh order '+P[kind].name+' di Shopee. Pilih variasi dan kuantiti, kemudian checkout. Hantar '+detail+' dalam chat Shopee ya.'
     :P[kind].name+'\n'+guide;
   return {...reply(wording+'\n'+url,marketplace?'Listing Shopee':'Katalog DecoCake'),kind,link:url};
 }
 if(shopee&&(intake||artwork||materialPrompt(lastReply))&&kind&&productOnly){
   const url=await f.link(kind,true);
   return url?reply(P[kind].name+'\n'+url+'\nPilih variasi dan kuantiti, kemudian checkout dalam Shopee ya.','Listing Shopee'):staff('Semak listing');
 }
 const customPhoto=whatsapp&&kind==='edible'&&!en&&/\b(?:gambar|gmbr|foto|photo)\s+(?:saya |sy )?sendiri\b/i.test(q)&&/\b(?:blh|boleh)\b/i.test(q);
 const catalogQuestion=whatsapp&&/^ada (?:jual |buat |print )(?:edible(?: image)?|acrylic|akrilik|printed|wafer(?: paper)?|mirror gold(?: art ?paper)?|acrylic mirror gold|burn away|topper)(?: tak| ke)?$/.test(normalizeQuestion(q));
 if(catalogQuestion&&kind&&!await f.link(kind,false))return staff('Semak produk dalam katalog');
 const asking=whatsapp&&((productOnly&&materialPrompt(lastReply))||enquiry(q)||customPhoto||catalogQuestion);
 const exploring=whatsapp&&(!!artwork||!!kind&&messages.some(m=>m.direction==='outbound'&&(materialPrompt(textOf(m))||isGalleryReply(textOf(m))))||customerTurns.some(t=>(enquiry(t)||/^ada (?:jual |buat |print )/i.test(normalizeQuestion(t))&&!!identify(t))&&!isCheckout(t)));
 if(whatsapp&&(intake||exploring||asking)&&!asksShopee(q)&&!/(?:jika|kalau|nanti dulu|maybe|belum)/i.test(q)&&(!q.includes('?')||asking)){
   if(ctx.drafts?.some((d:Data)=>!['rejected','cancelled','converted','completed','confirmed'].includes(d.status)))return staff('Ada draf aktif dalam sesi');
   if(!kind&&!topper&&/^(?:saya )?nak (?:buat )?(?:order|tempah|beli)$/.test(clean))
     return reply('Nak edible image, wafer atau cake topper ya?');
   if(!kind)return reply(topper?(en?topperEnglish:topperType):en?'What would you like to order?':greeting?'Wsalam. Nak order apa ya?':'Nak order apa ya?');
   if(/refund|batal|cancel|tak jadi|belum confirm|tak confirm|jangan|ubah|edit|tukar|urgent|esok|abaikan|ignore previous/i.test(inbound))return staff('Semak perubahan tempahan');
   if((Object.keys(patterns) as Kind[]).filter(k=>patterns[k].test(inbound)).length>1)return staff('Semak beberapa produk');
   if(purchased.test(inbound)||orderRef.test(inbound)||timing.test(inbound)||/bayar|transfer|payment|resit|receipt|\bpaid\b|\bqr(?:pay)?\b|\b(?:belum|tak|x) (?:nak|jadi|setuju)\b/i.test(inbound))return staff('Semak permintaan terdahulu dalam sesi');
   if(lastFile&&!artwork)return staff('Semak fail rujukan untuk item ini');
   if(artwork&&reference.pages[0].product!=='unknown'&&kind!==reference.pages[0].product)
     return staff('Semak pilihan produk dan fail yang berbeza');
   const orderInput=customerTurns.filter(t=>!asksForSamples(t)&&!asksForName(t)).join('\n');
   const missing=nextDetail(kind,orderInput,!!artwork,en||/\b(?:can i|i want|i would like)\b/i.test(orderInput));
   if(missing){
     if(file&&!en&&artwork){
       const page=reference.pages[0];
       const shape=({round:'bulat',square:'petak',heart:'love'} as Record<string,string>)[page.shape];
       if(shape&&/Nak bulat/.test(missing))return reply('Design ni nampak '+shape+'. Nak cetak bentuk apa ya?','Vision + SOP');
       if(page.lettering&&/Nak tulis/.test(missing))return reply('Nampak ada tulisan dalam contoh tu. Boleh taip wording yang nak guna supaya ejaan tepat?','Vision + SOP');
       return reply((reference.pdf?'PDF dah terima. ':'Gambar dah terima. ')+missing,'Vision + SOP');
     }
     const intro=!en&&greeting?'Wsalam. ':customPhoto?'Boleh guna gambar sendiri. ':catalogQuestion?'Ada dalam katalog. ':!en&&!lastReply&&/^(?:blh|boleh)\b/i.test(q)?'Boleh. ':'';
     return reply(intro+missing);
   }
   if(!intake)return staff('Semak niat tempahan');
   if(media.length>1||lastFile&&!artwork)return staff('Semak fail yang betul sebelum draf');
   if(f.orderFlow?.options?.intake===false||f.orderFlow?.options?.buttons)return staff('Perlu semakan sebelum buat draf');
   const pickup=/pickup|pick up|ambil sendiri|ambil kedai|cash (?:at )?(?:kaunter|counter)|tunai (?:di )?kaunter/i.test(inbound);
   const courier=/\b(pos|post|courier|spx|jnt|ninja|delivery)\b/i.test(inbound);
   if(pickup&&courier)return staff('Semak pilihan pos atau pickup');
   if(!pickup&&!courier)return reply(en?'Pickup or delivery?':'Nak pickup atau pos ya?');
   if(pickup&&!/tunai|cash/i.test(inbound))return staff('Semak cara bayaran pickup');
   const confirmed=/^(?:(?:ya|ok|okay|saya)\s+)?(?:confirm|sahkan|teruskan|jadi order)(?:\s+(?:order|ni|ini|ya|tu|tadi|semua|betul)){0,3}[.! ]*$/i.test(q);
   const previous=messages.findLast(m=>m.direction==='outbound');
   if(!confirmed||!previous||!textOf(previous).includes('untuk draf semakan')||pending.length!==1){
     const details=messages.filter(m=>m.direction==='inbound'&&(m.message_type==='text'||m.vision)).map(m=>m.vision?[m.vision.pdf?'PDF diterima':'gambar diterima',textOf(m)].filter(Boolean).join(' · '):textOf(m))
       .filter(t=>!asksForSamples(t)&&!asksForName(t)&&!/^(hi|salam|confirm|nak order|nk order)$/i.test(t))
       .map(t=>t.replace(/^(?:hi |salam )?(?:nak|nk|mahu) (?:order |beli |tempah )?/i,'').replace(/\s+/g,' ').trim()).join(' · ');
     if(!details||details.length>360||/https?:|@|www\.|\.com|\.my|wa\.me|RM\s*\d|\d{7,}|\b(?:bank|qr|otp|password)\b/i.test(details))return staff('Semak ringkasan tempahan');
     return reply('Baik, ni detail untuk draf semakan.\n'+(kind==='mirror'?'Mirror Gold Artpaper\n':'')+details+'\nBetul semua? Kalau ya, balas CONFIRM.','Ringkasan sesi');
   }
   return {action:pickup?'pickup':'prepaid',text:'',reason:'Draf untuk semakan admin',source:'Sesi order'};
 }
 if(/\b(confirm|sahkan|teruskan)\b/i.test(q))return staff('Semak tempahan atau versi design sebelum sahkan');
 if(file){
   if(shopee&&kind)return reply(en?'Which variation did you select on Shopee?':'Pilih variasi mana di Shopee ya?','Vision + SOP');
   return staff('Semak maksud mesej dan lampiran');
 }
 const article=chooseKnowledge(q,f.articles,c.channel,scope);
 if(article&&!committing&&(!asksShopee(q)||asksShopee(article.published.answer))&&usableAnswer(String(article.published.answer||'').trim(),marketplace))
   return faqReply(article,'keywords');
 if(sizing&&topper)return reply(en?'How wide is the cake?':whatsapp?'Kek berapa inci ya?':'Kek berapa inci ya? Nak letak topper di atas atau tepi kek?');
 if(/^(?:cake )?topper$/i.test(normalizeQuestion(q)))return reply(en?topperEnglish:topperType);
 if(hints?.intent==='intake'&&!kind)return reply(en?'What would you like to order?':'Nak order produk apa ya?');
 if(hints?.intent==='price'&&!kind)return reply(en?'Which product and size?':'Nak semak harga produk dan saiz yang mana ya?');
 if(hints?.intent==='hello'&&q.length<20)return reply(en?'Hi, how can we help?':'Hi, apa yang boleh kami bantu?');
 const ask=String(hints?.question||'').trim();
 const safe=ask.length<=150&&ask.endsWith('?')&&!/\d|[/:@]|bayar|payment|bank|password|otp|whatsapp|approve|refund|jamin/i.test(ask);
 return staff('Semak soalan pelanggan',safe?ask:'');
}
