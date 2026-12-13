// Use the same normalization for the customer's question, FAQ titles and each explicit alternative.
// Keep product, destination, quantities and negations. A fuzzy match must not outrank a transaction.
export function normalizeQuestion(input:string):string {
 return input.normalize('NFKC').toLowerCase().replace(/(\d)[,.](?=\d)/gu,'$1 perpuluhan ')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  .replace(/\b(?:macam|mcm|cam|cm)\s*(?:mana|mane|mn|mna|mne|ne|na)\b/g,'macam mana')
  .replace(/\b(?:mcmana|camana|bagaimana|camner|cemana|cmner|mcmner)\b/g,'macam mana')
  .replace(/\b(?:nk|nakkk?|nak)\b/g,'nak')
  .replace(/\b(?:dlm|dalam|kat|dekat|kt|dkt)\b/g,'di')
  .replace(/\b(?:shope+|shoppee|shopey)\b/g,'shopee')
  .replace(/\b(?:ordr|oder)\b/g,'order')
  .replace(/\bcheck out\b/g,'checkout')
  .replace(/^(?:hi|hai|hello|salam|assalamualaikum)\s+(?:admin\s+)?/,'')
  .replace(/\s+(?:ya|ye|eh|ek|admin|please|pls)$/,'').trim();
}
export function isCheckout(text:string){
 const q=normalizeQuestion(text);
 const buy=/\b(?:order|tempah|tempahan|pesan|beli|purchase|buy)\b/.test(q);
 return /\b(?:pautan|link|checkout)\b/.test(q)||
  buy&&/\b(?:cara|macam mana|how|where|di mana|mana|shopee|website|web)\b/.test(q);
}
export function asksShopee(text:string){
 return /\bshopee\b/.test(normalizeQuestion(text));
}

type Row=Record<string,any>;
export function exactArticles(q:string,articles:Row[],channel:string,context:string){
 const target=normalizeQuestion(q);
 if(!target)return [];
 const current=' '+normalizeQuestion(context)+' ';
 return articles.filter(row=>{
   const d=row.published;
   if(!d?.channels?.includes(channel))return false;
   const scopes=String(d.product_scope||'').split(',').map(normalizeQuestion).filter(Boolean);
   if(scopes.length&&!scopes.some(s=>current.includes(' '+s+' ')))return false;
   return [d.title,...String(d.aliases||'').split('\n')].some(s=>s&&normalizeQuestion(s)===target);
 });
}

export function usableAnswer(text:string,shopee:boolean){
 // Never reuse external URLs, price snapshots, payment details or promises. Catalog owns links.
 return !!text&&text.length<=1800&&
  !/RM\s*\d|MYR\s*\d|\d+\s*(?:ringgit|sen)\b|https?:|www\.|@\w|\b[\w-]+\.(?:com|my|me|net|org|io|co|ly|app)\b|\d(?:[\s-]?\d){6,}|jamin|hari bekerja|pasti sampai|confirm sampai|\{\{|\b(?:otp|password|bank|transfer|qrpay|refund)\b/i.test(text)&&
  !(shopee&&/whatsapp|websit|decocake\.my|wasap|whats app|watsap|\bwa\b/i.test(text));
}
