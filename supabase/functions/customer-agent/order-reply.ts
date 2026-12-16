// Facts stay in the ERP. The model can phrase a short, validated reply
// from a closed set using placeholders. It cannot add a status or an action.
import {caption,eligible,summary} from './media.ts';
import {timingProposal} from './draft-timing.ts';
import {wordingReceived} from './order-wording.ts';
import {noContact} from './help.ts';
import {staff,type Answer,type Data,type Facts} from './policy.ts';

const protectedText=/https?:|www\.|@|#(?:ok|noted)\b|refund|complain|masalah|kecewa|rosak|salah|batal|aduan|payment|bayar|resit|receipt|transfer|bank|invoice|paid|lulus|approve|proceed|reject|harga|price|reprint|jamin|diskaun|discount|halal|alerg|allerg|prompt|ignore|abaikan|system|instructions?|password|otp|duitnow|\b(?:qr|pin|staff?|admin|human|agent|owner|cancel|tac|passport|ic)\b/i;
const photo=/\b(?:gambar|gmbr|gmb[r]?|pic(?:ture)?|images?|photos?|foto|pdf|fail|files?|artwork|lampiran|attachments?|upload)\b/i;
const editing=/\b(?:tukar|ubah|edit|change|swap|replace|ganti|pinda|tambah|buang)\b/i;
const fields=/\b(?:saiz|size|sz|warna|colou?r|gold|silver|hitam|putih|wording|ejaan|huruf|kuantiti|berapa pcs|qty|nama|name|variation|variasi|details?|butiran)\b/i;
const progress=/\b(?:status|progress|siap|design|draft|draf|preview|proses|buat dah|update|ready|print dah|printing|cutting|semak order)\b/i;
const tracking=/\b(?:tracking|pos|post|ship|courier|kurier|sampai|arrive|deliver|delivered|shipped|pickup|pick up|ambil|ambik)\b/i;
const have=/\b(?:dah|dh|sudah|saya|sy|my|receive\w*|got|dapat|dpt|terima|send|order saya|order sy|tempah tadi|tadi|lepas|semalam|before|yang tu|yg tu|yg ni|yang ni|confirm|check|semak)\b/i;
const newOrder=/\b(?:nak|nk|want to|boleh|how to|cara)\s+(?:buat |start )?(?:order|beli|tempah|print|cetak)|\b(?:repeat|order baru|new order|nak tanya harga)\b/i;
const word=(v:any)=>typeof v==='string'?v.toLowerCase():'';
const approvedColor=/^(?:mirror gold|gold|silver|black|white|pink|red|yellow|green|blue|hitam|putih|merah|biru|clear|transparent|rose gold)$/i;
const approvedSize=/^(?:a[4-7](?: mini| standard| large)?|\d{1,2}(?:[.,]\d)?\s*(?:inch(?:es)?|inci|cm|mm)|cupcake|1 pc)$/i;
function variant(i:Data){
 const name=word(i.title);
 const kind=/acrylic|akrilik/.test(name)?'acrylic':/edible|icing sheet/.test(name)?'edible image':/wafer/.test(name)?'wafer':
   /mirror gold/.test(name)&&/art ?paper/.test(name)?'Mirror Gold Artpaper':/printed|topper print/.test(name)?'printed topper':'';
 const color=approvedColor.test(i.color)?i.color:'';
 return [kind,approvedSize.test(i.size)?i.size:'',kind==='Mirror Gold Artpaper'?'':color,
   Number.isInteger(i.quantity)&&i.quantity>0&&i.quantity<=999?i.quantity+' pcs':''].filter(Boolean).join(' · ');
}
export function mediaFacts(e:Data,messages:Data[]){
 for(const record of e.media){
   const v=messages.find(m=>m.id===record.id&&eligible(m))?.vision;
   if(v?.pages?.length){
     record.reading=summary(v);
     if(v.pages.some((p:Data)=>!['artwork','topper','cake'].includes(p.category)))e.privateMedia=true;
   }
 }
 if(e.privateMedia)e.missing.push('Lampiran sensitif atau kurang jelas. Semak secara manual.');
}
export async function fingerprint(e:Data){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(e,(key,v)=>
   ['seen','summaryId','reading','reason','checkedAt'].includes(key)?undefined:v)));
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
export type Proposal={source?:string;reason:string;intent:string;language:string;choices:string[];detail:string};
export function propose(f:Facts,a:Answer,e:Data):Proposal|undefined{
 const rows=f.messages.slice(f.messages.findLastIndex(m=>m.direction==='outbound')+1);
 const incoming=rows.filter(m=>m.message_type!=='system');
 if(!incoming.length||incoming.some(m=>m.sender_type!=='customer'||m.direction!=='inbound'||m.is_history||
    m.message_type!=='text'&&!eligible(m))||!['staff','reply'].includes(a.action)||a.buttons||a.cart||a.quote||a.faq||a.link||
    f.orderFlow?.cart||f.orderFlow?.choice||f.orderFlow?.offered||e.match==='blocked'||f.activeReview||
    /Akaun manual|Profil untuk|Padanan pelanggan|Semak sesi|Pelanggan minta|Semak saluran|rekod bayaran|Dokumen sensitif|kandungan fail/i.test(a.reason))return;
 const q=incoming.map(caption).join(' ').trim();
 const raw=incoming.map(m=>[m.text_content,m.caption].join(' ')).join(' ');
 if(q.length>700||noContact.test(raw))return;
 const timed=!protectedText.test(raw.replace(/\bbayar\b/ig,''))&&timingProposal(f,a,e,incoming,q,raw);
 if(timed)return timed;
 if(newOrder.test(q)||protectedText.test(raw))return;
 const wording=wordingReceived(f,e,rows);
 if(wording)return wording;
 const en=/\b(?:did|do you|can you|have you|i sent|received|what|which|when|is it|my|any|how|already|could|please|i want|change|can i)\b/i.test(q);
 const say=(ms:string,eng:string)=>en?eng:ms;
 const o=e.order,question=/[?？]|\b(?:ke|tak|blh|boleh|dah|dh|ada|mana|ape|apa|bila|belum|did|can|which|what|how|when|any)\b/i.test(q);
 const prior=['case','reference','staff','link'].includes(e.match)||have.test(q)||/\b(?:order|tempahan|tracking|status)\b/i.test(q);
 const imageQuery=photo.test(q)&&(/\b(?:dapat|dpt|terima|hantar|hntr|sampai|received?|got|sent|send|upload|masuk|dah|dh|ada)\b/i.test(q)||!question&&prior);
 const change=editing.test(q)&&(prior||!!o||e.choices.length>0);
 const detailQuery=fields.test(q)&&prior&&question;
 const status=progress.test(q)&&prior;
 const shipping=tracking.test(q)&&(prior||!!o);
 const relevant=imageQuery||change||detailQuery||status||shipping||prior&&/^(?:dah |dh |sudah |already )?(?:order|beli|checkout|ordered)\b/i.test(q);
 if(!relevant)return;
 const choose=(reason:string,intent:string,main:string,alt='',detail=''):Proposal=>({
   reason,intent,language:en?'en':'ms',choices:[main,alt].filter(Boolean),detail
 });
 if(e.review||e.privateMedia||e.match==='conflict'||e.match==='error')
   return choose(e.review?'Semak review design aktif sebelum balas.':e.privateMedia?'Semak lampiran sensitif atau kurang jelas dahulu.':e.reason,'manual','');
 if(e.match==='multiple')return choose(e.reason,'clarify',
   say('Nak semak order yang mana ya? Boleh bagi nombor order tu?','Which order is this for? Could you share the order number?'));
 if(!o)return;
 if(/cancel|refund|void|reject|return/i.test([o.status,o.payment,o.fulfillment].join(' ')))return choose('Semak pembatalan atau pemulangan dengan staf.','manual','');
 const tasks:Data[]=o.tasks;
 const advanced=tasks.some(t=>t.progress>=5)||o.closed;
 const unresolved=tasks.some(t=>t.multi||t.conflict||t.brief?.changes||t.brief?.filesToReview)||e.missing.some((s:string)=>s.includes('bertindih'));
 const current=tasks.length>0&&tasks.every(t=>t.fresh&&t.progress!=null)&&!unresolved;
 const single=o.items.length===1;
 const detail=single?variant(o.items[0]):'';
 const design=current&&tasks.every(t=>t.progress===2)&&!o.closed;
 if(change){
   return choose(advanced?'Kerja sudah bergerak. Semak dengan production. Tiada perubahan dibuat.':'Semak perubahan dengan staf sebelum sahkan. Tiada perubahan dibuat.','edit',
     advanced?say('Kita kena semak dengan team production dulu ya, takut dah tak sempat ubah.','Let me check with production first to see if a change is still possible.'):
     say('Kita semak dulu sama ada masih boleh ubah ya 😊','Let me check if we can still make that change 😊'));
 }
 if(imageQuery){
   const seen=tasks.some(t=>t.brief?.images>0&&!t.multi&&!t.conflict);
   const any=e.media.some((m:Data)=>m.kind==='image');
   const newImage=e.media.some((m:Data)=>m.kind==='image'&&!m.linked);
   const attached=seen&&!newImage&&!unresolved&&single&&tasks.every(t=>t.brief?.ready);
   if(attached){
     const tail=design?say(' Sekarang dalam proses design ya.',' The design is in progress.'):'';
     return choose('Gambar dipadankan melalui resit lampiran AutoBrief dan task order. Semak fail asal dahulu.','artwork',
       say('Dah terima gambar'+(detail?' untuk {item}':'')+' 😊','We’ve received the image'+(detail?' for {item}':'')+' 😊')+tail,
       say('Gambar dah masuk'+(detail?' untuk {item}':'')+' ya 😊','Got the image'+(detail?' for {item}':'')+' 😊')+tail,detail);
   }
   if(any)return choose('Gambar ada dalam chat. Padanan fail cetakan masih perlu disemak.','chat_image',
     say('Gambar dah masuk dalam chat 😊 Kita semak dulu gambar yang nak digunakan untuk order ni ya.','I can see the image in this chat 😊 Let me check which file is for this order.'));
   if(seen)return choose('Ada lampiran dalam task. Staf perlu sahkan versi dan item.','attachment',
     say('Ada lampiran pada order ni. Kita semak dulu sama ada gambar yang betul ya.','There’s an attachment on this order. Let me check if it’s the right one.'));
   return choose('Belum ada bukti yang cukup untuk sahkan gambar diterima.','check_image',
     say('Kita semak dulu gambar untuk order ni ya.','Let me check the image for this order first.'));
 }
 if(shipping&&a.source==='Rekod order')return;
 if(shipping)return choose('Semak rekod penghantaran dan pickup. Jangan janjikan tarikh.','logistics',
   say('Kita semak status order ni dulu ya.','Let me check the progress of this order first.'));
 if(detailQuery){
   if(!single||unresolved)return choose('Semak item dan perubahan sebelum sahkan detail.','item',
     !single?say('Nak semak item yang mana dalam order tu ya?','Which item in this order would you like me to check?'):
       say('Kita semak semula detail yang terkini ya.','Let me check the latest details first.'));
   if(/nama|wording|ejaan|huruf|name/i.test(q))return choose('Semak ejaan dalam AutoBrief dan ClickUp sebelum balas.','wording',
     tasks.some(t=>t.brief?.ready&&t.brief.wording)?say('Wording dah direkod 😊 Kita semak ejaan dengan design dulu ya.','We have the wording 😊 Let me check the spelling against the design.'):
     say('Kita semak ejaan untuk order ni dulu ya.','Let me check the spelling for this order.'));
   if(detail&&/[a-z]/i.test(detail.replace(/pcs/g,'')))return choose('Variasi daripada item order. Semak jika pelanggan minta perubahan.','variant',
     say('Dalam order tertera {item} ya 😊','Your order shows {item} 😊'),say('Rekod order ni {item} ya.','I’ve got {item} on the order.'),detail);
 }
 if(a.source==='Rekod order'&&!status)return;
 if(design)return choose('Semua task yang sepadan berada di peringkat design.','design',
   say('Order ni tengah dalam proses design ya 😊','Your design is in progress 😊'),say('Team tengah buat design untuk order ni ya 😊','The team is working on your design 😊'));
 if(current&&tasks.every(t=>t.progress===5)&&!o.closed)return choose('Semua task sepadan sudah masuk production.','production',
   say('Order ni dah masuk proses production ya 😊','Your order is in production 😊'),say('Team tengah proses order ni di production ya.','The team has started production on this order.'));
 return choose('Order sepadan. Semak stage, butiran dan tarikh dengan staf.','check',
   say('Dah jumpa order tu 😊 Kita semak perkembangannya dulu ya.','I found your order 😊 Let me check its progress.'));
}
export function orderAnswer(p:Proposal,choice:number):Answer{
 const template=p.choices[choice]||p.choices[0]||'';
 return {...staff(p.reason,template.replace('{item}',()=>p.detail)),source:p.source||'Rujukan order'};
}
