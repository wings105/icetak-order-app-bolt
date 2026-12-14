import {normalizeQuestion} from './questions.ts';

export const gallery='https://shop.decocake.my/galeri-initial/';
export const mockup='https://shop.decocake.my/mockup/';
export const sampleLinks=[gallery,mockup];
export const sampleProduct='Nak tengok contoh untuk produk mana ya?';
export const acrylicSamples='Ada kak 😊 Ni contoh design acrylic\n'+gallery+
 '\n\nNak tengok anggaran saiz topper atas kek, boleh cuba kat sini\n'+mockup;
export const englishSamples='Here are some acrylic topper designs\n'+gallery+
 '\n\nYou can preview the topper size on a cake here\n'+mockup;
export const isGalleryReply=(s:string)=>s===acrylicSamples||s===englishSamples;
const vocabulary=new Set((
 'ada tak x ke kah lagi lain yang boleh blh bagi tunjuk tengok tngk tgk lihat nak hantar tolong minta mintak share send '+
 'contoh cth cntoh sample samples example examples design designs gambar gmbr galeri gallery link untuk tu ni dia nya ya kak sis saya sy di mana '+
 'acrylic akrilik acrilic cake topper printed edible image wafer paper artpaper mirror gold initial nama shopee '+
 'any can may i see show me you do have some of for the a an other more'
).split(' '));

// Only a request to SEE a sample can interrupt order collection. A customer
// supplying a reference, a caption, or instructions for a custom draft cannot.
export function asksForSamples(input:string){
 if(!input||input.length>160||/[^\p{L} \n,.!?]/u.test(input))return false;
 const q=normalizeQuestion(input);
 if(!/\b(?:contoh|cth|cntoh|samples?|examples?|galeri|gallery)\b/.test(q)||
    /\b(?:saya|sy|i) (?:ada|have|hantar|send)|\b(?:tak|x) (?:nak|ada)|\b(?:nak|i) (?:hantar|send)\b/.test(q))return false;
 if(/\b(?:hantar|send)\b/.test(q)&&!/\b(?:blh|boleh|tolong|can you)\b/.test(q))return false;
 return q.split(' ').every(w=>vocabulary.has(w));
}

// Use exact, whitespace-delimited public URLs. Never whitelist a host prefix.
// The editor accepts the owner's pasted bare links, then stores canonical HTTPS.
export function sampleText(text:string){
 const used=new Set<string>();
 const safe:string[]=[];
 const canonical=text.split(/(\s+)/).map(token=>{
   const link=sampleLinks.find(url=>[url,url.slice(0,-1),url.slice(8),url.slice(8,-1)].includes(token));
   if(!link||used.has(link)){safe.push(token);return token;}
   used.add(link);
   return link;
 }).join('');
 return {canonical,prose:safe.join('')};
}
