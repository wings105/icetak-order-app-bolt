// Acknowledgement of a customer's current message, never a design approval.
// Only the Draft planner supplies order evidence. Do not infer wording from
// earlier orders, task notes, greetings, or the position of items in a list.
import {caption,protectedMedia} from './media.ts';
import {privateText} from './help.ts';
import type {Data,Facts} from './policy.ts';
import type {Proposal} from './order-reply.ts';

const colors:Record<string,string>={
 gold:'Gold',white:'White',putih:'White',silver:'Silver',black:'Black',hitam:'Black',
 'rose gold':'Rose Gold','mirror gold':'Mirror Gold',pink:'Pink',red:'Red',merah:'Red',green:'Green',
 blue:'Blue',biru:'Blue',yellow:'Yellow',transparent:'Transparent',clear:'Clear'
};
const color=(v:string)=>Object.hasOwn(colors,v.toLowerCase())?colors[v.toLowerCase()]:'';
const card=/^\[Shopee order:\s*(\d{6}[A-Z0-9]{8})\]$/i;
const salutation=/^(?:hi|hello|hai|helo|salam|slm|assalamualaikum)(?: kak| sis)?[!. ]*$/i;
const suffix=/(?:^|\s+)(?:(?:nk|nak|guna|use|please)\s+)?(huruf\s+keci[kl]|lower\s*case|small letters|huruf\s+besar|upper\s*case|all caps)(?:\s+(?:ya|ye|please))?[.!]*$/i;
const unsafe=/\b(?:system|whats?app|wasap|wa|watsap|telegram|owner|proceed|confirm\w*|review|guarantee|jamin|siap|hantar|pos|ship\w*|discount|borong|ubah|salah|edit|change|replace|ganti|tambah|buang|bukan|tak|boleh|blh|how|can|what|which|font|tulisan|saiz|size|cm|inci|nk|nak|huruf|warna|colou?r|order|alamat|nombor|harga|price|rm|free|chat|www|link)\b/i;
const clean=(s:string)=>s.trim().replace(/ +/g,' ');

function parse(line:string,items:Data[],tasks:Data[]){
 const style=line.match(suffix)?.[1]||'';
 const body=line.replace(suffix,'').trim();
 // Without a separator, require a unique, exact match in a confirmed brief.
 const m=body.match(/^(?:warna\s+)?([a-z]+(?:\s+[a-z]+)?)\s*(?:\(\s*([^()]+?)\s*\)|[:=–-]\s*(.+))$/i);
 let label=m?color(clean(m[1])):'',value=m?(m[2]||m[3]).trim():body;
 if(m&&!label&&!/^(?:wording|nama|name|text|tulisan)$/i.test(m[1]))return;
 if(!m||!label&&items.length>1){
   const hits=items.flatMap(i=>{
     const c=color(i.color);
     const prefix=value.slice(0,c.length+1);
     const v=c&&prefix.toLowerCase()===c.toLowerCase()+' '?value.slice(prefix.length).trim():value;
     return c&&tasks.some(t=>t.itemId===i.id&&t.brief?.ready&&t.brief.wording===v)?[{label:c,value:v}]:[];
   });
   if(hits.length!==1)return;
   ({label,value}=hits[0]);
 }
 if(!/^[\p{L}][\p{L}\p{M} &'’!-]{0,63}$/u.test(value)||unsafe.test(value)||salutation.test(value))return;
 const lower=!!style&&/keci|lower|small/i.test(style),upper=!!style&&!lower;
 return {label,value,lower,upper};
}

export function wordingReceived(f:Facts,e:Data,rows:Data[]):Proposal|undefined{
 const o=e.order;
 if(!o||!['reference','case','link','staff','single'].includes(e.match)||!o.items.length||o.items.length>6||
   f.activeReview||e.review||e.privateMedia||o.closed||/cancel|refund|void|reject|return/i.test(o.status+' '+o.payment+' '+o.fulfillment)||
   f.context.drafts?.some((d:Data)=>!['confirmed','converted','cancelled','rejected','completed'].includes(d.status))||
   rows.some(m=>m.is_history||m.direction!=='inbound'||m.sender_type!=='customer')||
   rows.some((m,i)=>i>0&&Date.parse(m.created_at)-Date.parse(rows[i-1].created_at)>30*60000))return;
 const messages=rows.slice();
 const first=messages[0];
 if(first?.message_type==='system'&&f.conversation.channel==='shopee'&&first.source==='shopee_webhook'&&
    caption(first).match(card)?.[1]?.toUpperCase()===o.ref)messages.shift();
 if(!messages.length||messages.some(m=>m.message_type!=='text'||!caption(m)||m.caption&&m.text_content&&m.caption!==m.text_content))return;
 const lines=messages.flatMap(m=>caption(m).split(/\r?\n/)).map(v=>v.trim()).filter(Boolean);
 const hello=salutation.test(lines[0]||'')?lines.shift():'';
 const input=lines.join(' ');
 if(!input||/\b(?:urgent|reprint|complaint|revisi|jamin|borong|discount|staff?|review)\b/i.test(input)||privateText.test(input)||protectedMedia(input)||/[?？]/.test(input))return;
 const items:Data[]=o.items,tasks:Data[]=o.tasks;
 const parts=lines.map(line=>parse(line,items,tasks));
 if(!parts.length||parts.some(p=>!p))return;
 const en=/\b(?:lower\s*case|upper\s*case|small letters|all caps|please)\b/i.test(input)&&!/(?:\bnk|\bnak|huruf)\b/i.test(input);
 const say=(ms:string,eng:string)=>en?eng:ms;
 const proposal=(reason:string,text:string):Proposal=>({intent:'wording_received',reason,language:en?'en':'ms',choices:[text],detail:''});
 const review=()=>proposal('Semak wording dengan variasi, AutoBrief dan status kerja. Tiada perubahan dibuat.',
   say('Dah terima wording tu 😊 Kita semak dengan detail order dulu ya.','Got the wording 😊 Let me check it against the order first.'));
 if(items.some(i=>!i.id)||new Set(items.map(i=>i.id)).size!==items.length)return review();
 if(!items.every(i=>/\b(?:acrylic|akrilik|topper)\b/i.test(i.title)&&color(i.color)&&
    i.style.toLowerCase().includes(i.color.toLowerCase())&&
    (i.style.match(/\b(?:rose gold|mirror gold|gold|white|putih|black|hitam|silver|pink|red|merah|green|blue|biru|yellow|transparent|clear)\b/ig)||[]).length===1))return;
 if(e.missing.some((s:string)=>s.includes('bertindih'))||tasks.some(t=>t.conflict||t.multi&&(t.brief||t.custom)||t.reviewOpen||t.preview||
    t.progress>=3||t.brief?.changes||t.brief?.filesToReview))return review();
 const assigned=new Set<string>(),detail:string[]=[];
 for(const p of parts){
   if(!p)return;
   const match=items.filter(i=>!p.label||color(i.color)===p.label);
   if(match.length!==1||match[0].quantity!==1||assigned.has(match[0].id))return review();
   const item=match[0],label=color(item.color);
   assigned.add(item.id);
   // Never silently rewrite a name, including its capitalisation.
   if(p.lower&&p.value!==p.value.toLowerCase()||p.upper&&p.value!==p.value.toUpperCase())return review();
   const linked=tasks.filter(t=>t.itemId===item.id);
   if(linked.some(t=>t.brief?.color&&color(t.brief.color)!==label||
     [t.custom,t.brief?.wording,...(t.brief?.units||[]).map((u:Data)=>u.wording)].some(w=>w&&clean(w)!==clean(p.value)))||
     item.wording&&clean(item.wording)!==clean(p.value))return review();
   const note=p.lower?say(' (semua huruf kecil)',' (all lowercase)'):p.upper?say(' (semua huruf besar)',' (all caps)'):'';
   detail.push(label+' – '+p.value+note);
 }
 const missing=items.filter(i=>!assigned.has(i.id)&&!i.wording&&!tasks.some(t=>t.itemId===i.id&&
   (t.custom||t.brief?.wording||t.brief?.units?.some((u:Data)=>u.wording))));
 if(missing.length===1&&missing[0].quantity===1&&rows.length===f.messages.length&&
    items.filter(i=>color(i.color)===color(missing[0].color)).length===1){
   const label=color(missing[0].color);
   detail.push(say('Untuk '+label+' pula nak tulis apa ya?','What wording would you like for '+label+'?'));
 }
 const intro=hello&&/salam|slm/i.test(hello)?'Waalaikumsalam, noted ya 😊':
   say(hello?'Hi, noted ya 😊':'Noted ya 😊',hello?'Hi, got it 😊':'Got it 😊');
 return proposal('Wording daripada chat dipadankan ikut warna order. Semak ejaan dan huruf sebelum hantar.',[intro,...detail].join('\n'));
}
