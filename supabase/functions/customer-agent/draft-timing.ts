// Only used by Draft. A product enquiry and a purchased item have different
// evidence and can never make a dispatch date, payment or approval true.
import {caption,eligible} from './media.ts';
import {identify,type Answer,type Data,type Facts,type Kind} from './policy.ts';
import {privateText} from './help.ts';
import type {Proposal} from './order-reply.ts';
import type {Reader} from './order-context.ts';

const labels:Record<Kind,string>={
 acrylic:'topper acrylic',edible:'edible image',printed:'printed topper',
 mirror:'Mirror Gold Artpaper',wafer:'wafer paper',burnaway:'burn away'
};
const itemPattern=/^\[Shopee item:\s*([1-9]\d{0,14})\]$/i;
const inbound=(m:Data)=>m.direction==='inbound'&&m.sender_type==='customer'&&!m.is_history;
const card=(m:Data)=>inbound(m)&&m.message_type==='system'&&m.source==='shopee_webhook';
export async function attachProduct(e:Data,f:Facts,r:Reader){
 if(f.conversation.channel!=='shopee'||!/^\d{1,15}$/.test(r.shop)||e.review||
    !['none','single','link'].includes(e.match))return;
 // history() already removed old sessions. A staff reply does not erase the
 // customer's product, but a new purchase or ambiguous cards must stop reuse.
 const ms=f.messages;
 const start=ms.findLastIndex(m=>card(m)&&/^\[Shopee order:/i.test(caption(m)));
 const cards=ms.slice(start+1).filter(m=>card(m)&&itemPattern.test(caption(m)));
 const last=cards.at(-1);
 if(!last||!last.id||new Set(cards.map(m=>caption(m))).size!==1)return;
 const age=Date.parse(ms.at(-1)?.created_at)-Date.parse(last.created_at);
 if(!Number.isFinite(age)||age<0||age>86400000||e.order&&Date.parse(e.order.at)>=Date.parse(last.created_at))return;
 const id=caption(last).match(itemPattern)![1],slug='shopee-'+r.shop+'-'+id;
 const rows:Data[]=await r.db('products?source=eq.shopee&status=eq.active&is_published=eq.true&slug=eq.'+slug+
   '&select=slug,source,name,status,is_published,shopee_url,parent_sku&limit=2').catch(()=>[]);
 if(!Array.isArray(rows)||rows.length!==1)return;
 const p=rows[0];
 if(p.source!=='shopee'||p.slug!==slug||p.status!=='active'||p.is_published!==true||
    p.shopee_url!=='https://shopee.com.my/product/'+r.shop+'/'+id)return;
 const kind=identify(String(p.name||'')),sku=identify(String(p.parent_sku||''));
 if(kind&&sku&&kind!==sku)return;
 const k=kind||sku;
 // Only a controlled product label, never the listing's marketing claims.
 e.product={id,messageId:last.id,kind:k,label:k?labels[k]:'produk dalam kad Shopee',at:last.created_at};
 if(!e.order)e.reason='Kad produk pelanggan sepadan dengan katalog Shopee kedai. Belum ada order yang disahkan.';
}

const tomorrow=/\b(?:esok|esuk|esk|tomorrow)\b/i;
const posting=/\b(?:pos|post|ship|shipout|dispatch|hantar)\b/i;
const rush=/\b(?:urgent(?:ly)?|rush|segera)\b/i;
const direct=/\b(?:no[ -]?review|tanpa review|print (?:terus|only)|without review)\b/i;
const slot='Semak slot, order dan hari operasi sebelum sahkan tarikh';
const paymentSlot='Semak arahan dan rekod order sebelum sahkan tarikh';
const confirmedPayment=/\b(?:paid|resit|receipt|transfer|bank|payment|invoice|refund|bayaran)\b|\b(?:dah|dh|sudah|telah|already)\s+(?:bayar|byar|byr|pay)\b/i;
const risky=/\b(?:reject|approve|lulus|change|ganti|tukar|edit|tambah|ubah|salah|rosak|batal|diskaun|discount|cancel|admin|staff?|ignore|abaikan|arahan|tracking|status|agent|aduan|complain|confirm design|stop)\b/i;
const deadline=/\b(?:sebelum|sblm|sblum|seblum|before)\s*(0?[1-9]|[12]\d|3[01])\s*(?:hb|haribulan)(?!\w)/ig;
function itemLabel(i:Data,kind:Kind,en:boolean){
 const name=kind==='acrylic'&&en?'acrylic topper':labels[kind];
 if(!['edible','wafer','burnaway'].includes(kind))return name;
 const v=String(i.style||'');
 const shape=/\b(?:square|petak)\b/i.test(v)?(en?' square':' petak'):/\b(?:bulat|round)\b/i.test(v)?(en?' round':' bulat'):'';
 const dim=v.match(/(?:^|\b)(\d{1,2}(?:\.\d)?)\s*[x×]\s*(\d{1,2}(?:\.\d)?)\s*(inch(?:es)?|inci|cm|mm)\b/i);
 if(!dim)return name+shape;
 const unit=/^in/i.test(dim[3])?(en?'inches':'inci'):dim[3].toLowerCase();
 return name+shape+' '+dim[1]+' × '+dim[2]+' '+unit;
}

export function timingProposal(f:Facts,a:Answer,e:Data,incoming:Data[],q:string,raw:string):Proposal|undefined{
 const o=e.order,p=e.product;
 if((!o&&!p)||a.action!=='staff'||!q||e.privateMedia||e.review||e.match==='conflict'||e.match==='error'||
    incoming.some(m=>m.message_type!=='text'&&m.message_type!=='image')||risky.test(raw)||confirmedPayment.test(raw))return;
 // A hypothetical payment is not a receipt. Allow only a future dispatch
 // question in this form, never relax the normal payment policy globally.
 const future=!!p&&!o&&tomorrow.test(q)&&posting.test(q)&&/\b(?:bayar|byar|byr|pay)\b/i.test(q)&&
   !/\b(?:resit|bukti|lunas|settled|complete|made|just|semalam|tadi)\b/i.test(q);
 if(!future&&/\b(?:bayar|byar|byr|pay)\b/i.test(raw))return;
 if(privateText.test(future?raw.replace(/\b(?:bayar|byar|byr|pay)\b/ig,''):raw))return;
 const en=/\b(?:tomorrow|today|please|when|how|can you|could|before)\b/i.test(q);
 const say=(ms:string,english:string)=>en?english:ms;
 const make=(reason:string,text:string):Proposal=>({reason,intent:'timing',language:en?'en':'ms',choices:[text],detail:'',
   source:o?'Rujukan order':'Rujukan produk'});
 const image=incoming.some(m=>eligible(m)&&m.message_type==='image');
 const afterCard=p?f.messages.slice(f.messages.findLastIndex(m=>m.id===p.messageId)+1).filter(m=>inbound(m)&&m.message_type==='text'):[];
 const deadlines=[...new Set(afterCard.flatMap(m=>[...caption(m).matchAll(deadline)].map(hit=>String(Number(hit[1])))))];
 const day=deadlines.length===1&&!afterCard.some(m=>/\b(?:bukan|tukar|ubah|instead|jangan|tak jadi)\b/i.test(caption(m)))?deadlines[0]:'';
 const dateOnly=day&&/^(?:sebelum|sblm|sblum|seblum|before)\s*\d{1,2}\s*(?:hb|haribulan)[.! ]*$/i.test(q);
 // A card and a photo may arrive before a separate delivery question.
 const arrival=/\b(?:bila+|bile|when)\b.{0,28}\b(?:dpt|dapat|sampai|terima|arrive|receive|get)\b/i.test(q);
 const sample=image&&/\b(?:mcm\s*ni|macam ni|macam dalam gambar|like this)\b/i.test(q);
 const enquiry=p&&!o&&(arrival||sample||dateOnly)&&['Semak soalan pelanggan','Semak media atau mesej asal','Semak padanan beberapa fail dengan item'].includes(a.reason);
 if(a.reason!==slot&&!(future&&a.reason===paymentSlot)&&!enquiry)return;
 const named=identify(q);
 if(o){
   if(/\b(?:repeat|order baru|new order|nak order|nk order)\b/i.test(q)||o.closed||/cancel|refund|void|reject|return/i.test([o.status,o.payment,o.fulfillment].join(' ')))return;
   const item=o.items.length===1?o.items[0]:null;
   const kind=item&&identify(item.title);
   if(p||named&&named!==kind||!kind||item.quantity!==1||o.tasks.some((t:Data)=>t.conflict||t.multi||t.brief?.changes||t.brief?.filesToReview||t.progress>=5)||
     e.missing.some((m:string)=>m.includes('bertindih')))
     return make('Semak variasi dan permintaan semasa sebelum sahkan slot.',say('Kita semak dulu item dalam order dan slot yang ada ya.','Let me check the order items and available slots first.'));
   const label=itemLabel(item,kind,en);
   if(rush.test(q)&&direct.test(q)&&!/[?？]|\b(?:jangan|bukan|tak|with review|need review|nak review|boleh|can|what)\b/i.test(q)&&['edible','wafer','printed'].includes(kind)){
     const linked=image&&incoming.filter(eligible).every(m=>e.media.some((v:Data)=>v.id===m.id&&v.linked));
     const intro=image?say(linked?'Gambar dah diterima 😊 ':'Gambar dah masuk dalam chat 😊 ',linked?'Got the image 😊 ':'I see the photo in the chat 😊 '):'';
     return make('Permintaan pelanggan sahaja. Semak fail, pilihan review dan slot cetak sebelum teruskan.',
       intro+say('Noted ya, '+label+', urgent tanpa review. Kita semak slot cetak dulu ya.',
         'Noted your request for urgent '+label+' without a preview. Let me check the printing slot first.'));
   }
   return make('Semak slot bagi order yang sepadan. Tarikh belum disahkan.',
     say('Untuk order '+label+' ni, kita semak slot dulu ya.','Let me check the available slot for your '+label+' order.'));
 }
 if(!p||named&&named!==p.kind||afterCard.some(m=>{const k=identify(caption(m));return k&&k!==p.kind;}))return;
 const label=en&&p.kind==='acrylic'?'acrylic topper':p.label;
 const work=p.kind==='acrylic'?say('slot design','design slot'):say('slot','available slot');
 const ship=tomorrow.test(q)&&posting.test(q);
 if(sample&&!arrival&&!ship&&!day&&enquiry)
   return make('Gambar contoh dan kad produk. Semak kesesuaian sebelum sahkan.',
     say('Kita semak dulu sama ada contoh ni sesuai untuk '+label+' ya 😊','Let me check if the example works for this '+label+' 😊'));
 const delivery=day?say(' Sampai sebelum '+day+'hb tu bergantung pada kurier juga.',
   ' Delivery before the requested date ('+day+') also depends on the courier.'):
    arrival?say(' Tarikh sampai ikut kurier juga. Nak guna bila ya?',' Delivery also depends on the courier. When do you need it?'):'';
 return make('Kad produk yang pelanggan hantar. Semak slot dan anggaran penghantaran Shopee.',
   say('Untuk '+label+' ni, kita semak '+work+' dulu'+(ship?' kalau nak pos esok':'')+' ya.',
       'Let me check the '+work+' for this '+label+(ship?' before confirming dispatch tomorrow':'')+'.')+delivery);
}
