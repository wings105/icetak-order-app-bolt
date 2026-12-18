// Presentation only. The policy still decides which question, product, action,
// price and destination to use. Customer turns and model output are never keys.
import type {Answer,Data} from './policy.ts';
import {asksShopee,usableAnswer} from './questions.ts';
import {namePrompt,materialPrompt,topperType,topperEnglish} from './topper.ts';
import {isGalleryReply,sampleLinks,sampleText} from './samples.ts';

export type Wording={kind:'prompt'|'faq';original:string;answer:string;version:number;channels:string[];id?:string;sampleLinks?:string[]};
const promptSources=['Panduan draf','Panduan kedai','Pilihan material topper','Ukuran keliling kek','Panduan checkout'];
const cartQuestions=['Lengkapkan order','Pilihan material topper','Pilihan jenis topper'];
const draftKey='[Draf staf] ';
export const wordingPath=(channel:string)=>'rpc/icetak_agent_wording?p_channel='+encodeURIComponent(channel);

function standard(r:Answer){
 if(r.link||r.text.length>600||!r.text||!usableAnswer(r.text,false))return false;
 if(namePrompt(r.text)&&r.source==='Panduan kedai')return true;
 if(r.cart)return r.source==='Semakan order'&&cartQuestions.includes(r.reason)&&!r.cart.suggested;
 return promptSources.includes(r.source)||r.text===topperType||r.text===topperEnglish||/^Panduan (?:Edible|Acrylic|Mirror Gold Artpaper|Wafer|Cake Topper|Burn Away)/.test(r.source);
}

const galleryTarget=(w:Wording)=>w.kind==='prompt'&&w.channels.length===1&&w.channels[0]==='whatsapp'&&isGalleryReply(w.original);
export function validateWording(target:Wording,text:string){
 const original=target.original.startsWith(draftKey)?target.original.slice(draftKey.length):target.original;
 const cake=target.original.startsWith(draftKey)&&original.match(/\b(?:kek ([2-9]|1[0-2]) inci|([2-9]|1[0-2])-inch cake)\b/i);
 if(cake&&(!text.toLowerCase().includes(cake[0].toLowerCase())||text.match(/\d+/g)?.length!==1))
   return 'Kekalkan ukuran kek asal. Saiz cetakan belum disahkan.';
 const gallery=galleryTarget(target);
 const {canonical,prose}=gallery?sampleText(text):{canonical:text,prose:text};
 if(canonical.length>600)return 'Pendekkan ayat kepada 600 aksara termasuk pautan penuh.';
 if(/(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,}|:\/\/|https?:|www\.|(?:^|\s)\/\/|[\u200b-\u200f\ufeff]/iu.test(prose))
   return gallery?'Guna pautan Galeri atau Mockup yang disediakan sahaja. Letak setiap pautan sekali, dengan ruang atau baris baharu.':
     'Pautan tak dibenarkan pada ayat ini. Untuk contoh acrylic, edit balasan contoh di WhatsApp.';
 if(!prose.trim()||!usableAnswer(prose,target.channels.includes('shopee'))||
    /[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]|(?:#ok\b|#noted\b)|\b(?:qr|pin|tac|duitnow|paypal|password|kata laluan|akaun|account|transfer|payment|paid|bayar(?:an)?|diskaun|harga tetap|free shipping|lulus|approved|sudah sah|telah disahkan|guaranteed|pasti siap|confirm (?:siap|order)|order (?:sah|disahkan|confirmed)|stok ada|ready stock)\b/i.test(prose))
   return 'Guna ayat umum tanpa harga, bayaran, janji, kelulusan atau maklumat peribadi.';
 if(target.kind==='faq'&&asksShopee(target.original)!==asksShopee(text))
   return 'Kekalkan saluran asal FAQ. Untuk ubah destinasi checkout, semak Knowledge.';
 if(/mirror\s*gold/i.test(text.replace(/\b(?:acrylic|akrilik)\s+mirror\s*gold\b|\bmirror\s*gold\s+(?:art\s*paper|acrylic|akrilik)\b/gi,'')))
   return 'Nyatakan Acrylic Mirror Gold atau Mirror Gold Artpaper supaya material jelas.';
 if((namePrompt(original)||original===topperType||original===topperEnglish||materialPrompt(original))&&
    (!/\b(?:acrylic|akrilik)\b/i.test(text)||!/mirror\s*gold\s+art\s*paper/i.test(text)))
   return 'Kekalkan pilihan acrylic dan Mirror Gold Artpaper dalam soalan ini.';
 return '';
}

export function renderReply(r:Answer,channel:string,words:Data[],articles:Data[]):Answer&{wording?:Wording}{
 const staffPrompt=r.action==='staff'&&r.source==='Panduan draf';
 if((r.action!=='reply'&&!staffPrompt)||r.buttons||r.quote||r.reason==='Cadangan dari order siap')return r;
 if(r.faq){
   const published=articles.find(a=>a.id===r.faq?.id&&a.published_version===r.faq?.version)?.published;
   if(!published?.answer||published.answer.length>600||!published.channels?.includes(channel))return r;
   return {...r,wording:{kind:'faq',id:r.faq.id,version:r.faq.version,channels:published.channels,original:published.answer,answer:published.answer}};
 }
 const gallery=channel==='whatsapp'&&r.source==='Contoh design acrylic'&&isGalleryReply(r.text);
 if(!gallery&&!standard(r))return r;
 // A staff edit must not change an identical phrase in Auto.
 const original=staffPrompt?draftKey+r.text:r.text;
 const row=words.find(w=>w.current&&w.original===original);
 const wording:Wording={kind:'prompt',original,answer:row?.answer||r.text,version:row?.version||0,channels:[channel],...(gallery?{sampleLinks}:{})};
 if(row&&row.answer!==r.text&&!validateWording(wording,row.answer))return {...r,text:row.answer,wording};
 return {...r,wording:{...wording,answer:r.text}};
}

// Only restore our own sent prompts, never a customer, human reply or FAQ.
// Keep previous versions recognisable while an earlier session is in progress.
export function restorePrompts(messages:Data[],words:Data[]){
 const aliases=new Map(words.filter(w=>w.answer!==w.original&&!w.original.startsWith(draftKey)).map(w=>[w.answer,w.original]));
 return messages.map(m=>m.direction==='outbound'&&m.sender_type==='system'&&
   m.source==='external_webhook:icetak-automation'&&aliases.has(m.text_content)
   ?{...m,text_content:aliases.get(m.text_content)}:m);
}

// The server selects the target by replay. Do not accept a prompt key, FAQ ID,
// actor, channel list or earlier answer as authority from a browser.
export function correction(session:Data,edit:Data,channel:string){
 const r=session.transcript.find((t:Data)=>t.role==='assistant'&&t.index===edit?.index)?.result;
 const w:Wording|undefined=r?.wording;
 if(!w||!w.channels.includes(channel)||w.version!==edit.version||w.original!==edit.original||
    w.kind!==edit.kind||w.id!==edit.id||w.answer!==edit.before)return {error:'Jawapan dah berubah. Muat semula sesi sebelum simpan.'};
 const value=typeof edit.answer==='string'?edit.answer.trim():'';
 const answer=galleryTarget(w)?sampleText(value).canonical:value;
 const error=validateWording(w,answer);
 if(error||answer===w.answer)return {error:error||'Tiada perubahan ayat.'};
 return {data:{kind:w.kind,id:w.id,version:w.version,original:w.original,channel,answer}};
}
