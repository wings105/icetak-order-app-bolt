// Presentation only. The policy still decides which question, product, action,
// price and destination to use. Customer turns and model output are never keys.
import type {Answer,Data} from './policy.ts';
import {asksShopee,usableAnswer} from './questions.ts';
import {materialPrompt,topperType,topperEnglish} from './topper.ts';

export type Wording={kind:'prompt'|'faq';original:string;answer:string;version:number;channels:string[];id?:string};
const promptSources=['Panduan kedai','Pilihan material topper','Ukuran keliling kek','Panduan checkout'];
const cartQuestions=['Lengkapkan order','Pilihan material topper','Pilihan jenis topper'];
export const wordingPath=(channel:string)=>'rpc/icetak_agent_wording?p_channel='+encodeURIComponent(channel);

function standard(r:Answer){
 if(r.link||r.text.length>600||!r.text||!usableAnswer(r.text,false))return false;
 if(r.cart)return r.source==='Semakan order'&&cartQuestions.includes(r.reason)&&!r.cart.suggested;
 return promptSources.includes(r.source)||r.text===topperType||r.text===topperEnglish||/^Panduan (?:Edible|Acrylic|Mirror Gold Artpaper|Wafer|Cake Topper|Burn Away)/.test(r.source);
}

export function validateWording(target:Wording,text:string){
 if(!text||text.length>600||!usableAnswer(text,target.channels.includes('shopee'))||
    /[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]|(?:www\.|:\/\/|#ok\b|#noted\b)|\b(?:qr|pin|tac|duitnow|paypal|password|kata laluan|akaun|account|transfer|payment|paid|bayar(?:an)?|diskaun|harga tetap|free shipping|lulus|approved|sudah sah|telah disahkan|guaranteed|pasti siap|confirm (?:siap|order)|order (?:sah|disahkan|confirmed)|stok ada|ready stock)\b/i.test(text))
   return 'Guna ayat umum tanpa pautan, harga, bayaran, janji, kelulusan atau maklumat peribadi.';
 if(target.kind==='faq'&&asksShopee(target.original)!==asksShopee(text))
   return 'Kekalkan saluran asal FAQ. Untuk ubah destinasi checkout, semak Knowledge.';
 if(/mirror\s*gold/i.test(text.replace(/\b(?:acrylic|akrilik)\s+mirror\s*gold\b|\bmirror\s*gold\s+(?:art\s*paper|acrylic|akrilik)\b/gi,'')))
   return 'Nyatakan Acrylic Mirror Gold atau Mirror Gold Artpaper supaya material jelas.';
 if((target.original===topperType||target.original===topperEnglish||materialPrompt(target.original))&&
    (!/\b(?:acrylic|akrilik)\b/i.test(text)||!/mirror\s*gold\s+art\s*paper/i.test(text)))
   return 'Kekalkan pilihan acrylic dan Mirror Gold Artpaper dalam soalan ini.';
 return '';
}

export function renderReply(r:Answer,channel:string,words:Data[],articles:Data[]):Answer&{wording?:Wording}{
 if(r.action!=='reply'||r.buttons||r.quote||r.reason==='Cadangan dari order siap')return r;
 if(r.faq){
   const published=articles.find(a=>a.id===r.faq?.id&&a.published_version===r.faq?.version)?.published;
   if(!published?.answer||published.answer.length>600||!published.channels?.includes(channel))return r;
   return {...r,wording:{kind:'faq',id:r.faq.id,version:r.faq.version,channels:published.channels,original:published.answer,answer:published.answer}};
 }
 if(!standard(r))return r;
 const row=words.find(w=>w.current&&w.original===r.text);
 const wording:Wording={kind:'prompt',original:r.text,answer:row?.answer||r.text,version:row?.version||0,channels:[channel]};
 if(row&&row.answer!==r.text&&!validateWording(wording,row.answer))return {...r,text:row.answer,wording};
 return {...r,wording:{...wording,answer:r.text}};
}

// Only restore our own sent prompts, never a customer, human reply or FAQ.
// Keep previous versions recognisable while an earlier session is in progress.
export function restorePrompts(messages:Data[],words:Data[]){
 const aliases=new Map(words.filter(w=>w.answer!==w.original).map(w=>[w.answer,w.original]));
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
 const answer=typeof edit.answer==='string'?edit.answer.trim():'';
 const error=validateWording(w,answer);
 if(error||answer===w.answer)return {error:error||'Tiada perubahan ayat.'};
 return {data:{kind:w.kind,id:w.id,version:w.version,original:w.original,channel,answer}};
}
