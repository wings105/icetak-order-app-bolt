// Staff-only prompts. Never return a send decision, a quote, a cart or a receipt.
// Read only customer words and caption metadata, never filenames, URLs or pixels.
import {identify,staff,type Answer,type Data,type Facts} from './policy.ts';
import {caption,eligible,mediaError,protectedMedia} from './media.ts';
import {noContact,privateText,repeatReason} from './help.ts';
import {orderRef,purchased,timing} from './dialogue.ts';
import {materialQuestion,topperEnglish,topperType} from './topper.ts';

const reasons=new Set([mediaError('DISABLED'),mediaError('LIMIT'),mediaError('PROVIDER'),
 'Semak padanan beberapa fail dengan item','Semak media atau mesej asal','Semak fail dan rekod pelanggan',
 'Semak soalan pelanggan',repeatReason,'Semak padanan fail dan lapisan dengan staf']);
const risky=/\b(?:confirm\w*|proceed|lulus|approved?|approval|review|revisi|reprint|edit|ubah|ganti|tukar|change|replace|wrong|complain\w*|cancel\w*|salah|rosak|masalah|kecewa|claim|allerg\w*|halal|jamin|diskaun|discount|borong|admin|staf+|owner|agent|manusia|invoice|invois|transaksi|status|slip|resi[t]?|kad pengenalan|bank|abaikan|ignore|instructions?|system|secret)\b|#(?:ok|noted)\b/i;
const delivery=/\b(?:sampai|dapat|dpt|pos(?:t|tage)?|ship\w*|deliver\w*|receive|arrive|reach|courier)\b/i;
const when=/\b(?:ahad|isnin|selasa|rabu|khamis|jumaat|sabtu|esok|lusa|hari ni|hari ini|today|tomorrow|weekend|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b|\d{1,2}[/-]\d{1,2}/i;
const cakeSize=/(?:\b(?:cake|kek)\s*(?:size|saiz|sz|diameter)?\s*([2-9]|1[0-2])\s*-?\s*(?:inch(?:es)?\b|inci\b|["”])|(?:^|[^\w.,])([2-9]|1[0-2])\s*-?\s*(?:inch(?:es)?|inci|["”])\s*(?:cake|kek)\b)/i;
const size=/\b(?:a[4-7]|\d+(?:[.,]\d+)?\s*(?:inch(?:es)?|inci|cm|mm))\b|\d\s*["”]/i;
const card=(m:Data)=>m.message_type==='system'&&m.source==='shopee_webhook'&&/^\[Shopee (item|order):[^\r\n]*\]$/i.test(caption(m));

function prompt(q:string,files:Data[],ordered:boolean,hasItem:boolean,shopee:boolean,clarifyOnly:boolean){
 const en=/\b(?:wanna|like this|how|what|can i|can you|want to|would|do you|this|biggest|which|need|tomorrow|thank you|thanks|please|print for|inch(?:es)? cake|my cake|for my|around|on top|i want)\b/i.test(q)||
   /\d\s*-?\s*inch(?:es)?\s*cake\b/i.test(q);
 const say=(ms:string,english:string)=>en?english:ms;
 const kind=identify(q);
 // With a pending internal order only ask about its image or font.
 if(clarifyOnly&&(!files.length||ordered||timing.test(q)||delivery.test(q)||when.test(q)||
   /\b(?:pickup|pick up|ambil|ambik|stick|biggest|largest|terbesar|harga|berapa|brp|price|how much|order)\b/i.test(q)))return '';
 if(/\b(?:dah|dh|sudah|already)\s+(?:ambil|ambik|picked up)|\b(?:ambil|ambik|picked up)\s+(?:dah|dh|sudah|already)\b/i.test(q))return '';
 if(timing.test(q)||delivery.test(q)||when.test(q)&&/guna|pakai|need/i.test(q)){
   if(delivery.test(q)||shopee)return when.test(q)?
     say('Kita semak tarikh pos dulu ya. Tarikh sampai bergantung pada kurier.','Let me check the shipping date. Delivery depends on the courier.'):
     say('Tarikh sampai bergantung pada kurier. Nak guna bila ya?','Delivery depends on the courier. When do you need it?');
   if(/\b(?:pickup|pick up|ambil|ambik)\b/i.test(q))return say('Kita semak slot pickup dulu ya.','Let me check the pickup slot first.');
   return say('Kita semak slot dulu ya. Nak pickup atau pos?','Let me check the slot first. Is this for pickup or delivery?');
 }
 if(ordered||/\b(?:huruf|font|wording|stick)\b/i.test(q)&&files.length){
   if(/\bstick\b/i.test(q))return say('Kita semak dulu kalau boleh tambah stick untuk order ni ya.','Let me check if we can add a stick to this order.');
   if(ordered&&/\b(?:huruf|wording|ejaan)\b/i.test(q)&&!/[?？]|\b(?:font|boleh|blh|can|what|which|apa|mana)\b/i.test(q))
     return say('Terima kasih 😊 Kita semak wording ikut item dalam order dulu ya.','Thanks 😊 Let me match the wording to the items in your order.');
   if(/\b(?:font|huruf|wording|ejaan)\b/i.test(q))return say('Baik, kita semak font dan ejaan dulu ya 😊','Thanks! Let me check the font and spelling first.');
   if(files.length&&!q)return say('Gambar ni untuk cetak terus atau rujukan design ya?','Is this for printing or just a design reference?');
   return say('Terima kasih 😊 Kita semak detail dengan order dulu ya.','Thanks! Let me check the details against your order.');
 }
 if(/\b(?:pickup|pick up|ambil|ambik)\b/i.test(q))return shopee?'':say('Anggaran sampai pukul berapa ya? Kita semak dulu.','What time are you planning to pick it up? Let me check first.');
 if(/\b(?:biggest|largest|terbesar|paling besar)\b/i.test(q))return say('Nak cetak saiz berapa ya? Kita semak saiz maksimum yang sesuai.','What dimensions do you need? I’ll check the largest size we can print.');
 if(/\b(?:harga|berapa|brp|price|how much)\b/i.test(q))return size.test(q)?
   say('Nak berapa keping ya? Kita semak harga dulu.','How many pieces do you need? I’ll check the price.'):
   say('Nak saiz berapa ya? Kita semak harga untuk saiz tu.','What size do you need? I’ll check the price for you.');
 // A cake diameter is not a print dimension. Ask about an unlabelled
 // measurement instead of assuming the customer wants a full-diameter print.
 if(files.length&&/\d\s*(?:cm|mm)\b/i.test(q.replace(cakeSize,''))&&
   !/(?:height|width|tinggi|lebar)\s*[:=]?\s*\d|\d\s*(?:cm|mm)\s*(?:high|tall|wide|tinggi|lebar)|\d\s*[x×]\s*\d/i.test(q))
   return say('Ukuran tu untuk tinggi atau lebar gambar yang nak dicetak ya?','Just to check, is that the height or the width of the image you want printed?');
 if(kind==='edible'){
   if(/gambar sendiri|own (?:image|photo)|template/i.test(q))return say('Boleh guna gambar sendiri 😊 Kalau nak tulisan, nak tulis apa ya?','You can use your own picture 😊 What wording would you like?');
   const match=q.match(cakeSize);
   const d=match&&(match[1]||match[2]);
   const wrap=/\b(?:keliling|tepi|sisi|wrap|around|sides?)\b/i.test(q);
   if(wrap&&!/tinggi|height|high|tall/i.test(q))return d?
     say('Nak balut setinggi berapa inci ya?','How tall should the edible wrap be?'):
     say('Boleh bagi diameter kek dan tinggi bahagian yang nak dibalut?','What’s the cake diameter and how tall should the wrap be?');
   if(!wrap&&!/\b(?:atas|top|round|bulat|square|petak)\b/i.test(q)){
     if(d&&q.match(/\d+/g)?.length===1)return say('Boleh 😊 Untuk kek '+d+' inci tu, nak edible atas kek, keliling atau dua-dua?',
       'Hi 😊 We do edible prints. For your '+d+'-inch cake, would you like the print on top, around the sides, or both?');
     return say('Nak edible atas kek, keliling atau dua-dua ya?','Would you like the edible print on top, around the sides, or both?');
   }
   if(!wrap&&!size.test(q.replace(cakeSize,'')))return say('Nak saiz cetakan berapa inci ya?','What size would you like the print itself to be?');
   return say('Nak berapa keping untuk design ni ya?','How many copies of this design would you like?');
 }
 if(clarifyOnly&&!/\b(?:print|cetak|gambar|design|image|photo)\b/i.test(q))return '';
 if(clarifyOnly&&(kind||/topper|mirror gold/i.test(q)))return '';
 if(kind==='acrylic')return /\ba[567]\b/i.test(q)?
   say('Nak wording apa pada topper tu ya?','What wording would you like on the topper?'):
   say('Nak acrylic saiz A7 mini, A6 standard atau A5 large ya? Kita semak stok dulu.','Which acrylic size should I check for you, A7 mini, A6 standard or A5 large?');
 if(/mirror gold/i.test(q)&&!kind)return materialQuestion(en);
 if(/topper/i.test(q)&&!kind)return en?topperEnglish:topperType;
 if(kind==='printed')return say('Untuk topper print, nak letak nama dan umur berapa ya?','What name and age would you like on the printed topper?');
 if(kind==='wafer'||kind==='mirror')return say('Nak saiz berapa ya?','What size would you like?');
 if(!files.length&&/custom|gambar|pic\b|photo/i.test(q))return say('Boleh hantar contoh gambar dulu? Kita semak sesuai untuk custom macam mana ya 😊','Could you send the picture so I can check the custom options?');
 if(files.length>1)return say('Nak cetak semua design atau ada yang untuk rujukan sahaja ya?','Should we print all the designs, or are some just for reference?');
 if(files.length&&files[0].message_type!=='image')return say('Nak cetak bahagian mana dalam fail tu ya?','Which part of the file would you like printed?');
 if(files.length||/\bprint\b/i.test(q))return say('Nak cetak gambar tu atas edible image, wafer atau buat cake topper ya?','Would you like this printed on an edible sheet, wafer paper or a cake topper?');
 if(/terima kasih|\b(?:thanks|thank you|tq)\b/i.test(q))return say('Sama-sama 😊','You’re welcome 😊');
 if(/^(?:salam|assalamualaikum|slm)[.! ]*$/i.test(q))return 'Waalaikumsalam 😊 Ada yang boleh kita bantu?';
 if(hasItem)return say('Nak semak saiz atau pilihan design untuk produk ni ya?','Would you like help with the size or design for this item?');
 if(/[?？]|\b(?:nak|nk|boleh|blh|mau|order|want|can|hi|hai|salam)\b/i.test(q))
   return say('Nak tanya pasal edible image, wafer atau cake topper ya?','Is this about an edible image, wafer paper or a cake topper?');
 return '';
}

export function assistDraft(f:Facts,a:Answer):Answer{
 const flow=f.orderFlow;
 if(a.action!=='staff'||a.text||a.buttons||a.quote||a.cart||!reasons.has(a.reason)||f.activeReview||
   f.context.identity_status==='ambiguous'||flow?.choice||flow?.offered||flow?.cart||flow?.profile?.blocked||flow?.profile?.policy==='manual'||
   f.context.drafts?.some((d:Data)=>!['rejected','cancelled','converted','completed','confirmed','pending_admin'].includes(d.status)))return a;
 const pendingOrder=f.context.drafts?.some((d:Data)=>d.status==='pending_admin');
 const last=f.messages.findLastIndex(m=>m.direction==='outbound');
 const rows=f.messages.slice(last+1);
 if(!rows.length||rows.some(m=>m.direction!=='inbound'||m.sender_type!=='customer'||m.is_history))return a;
 // Keep safety checks across the full pending turn, but do not carry over
 // old product cards or instructions after a long gap in customer messages.
 const split=rows.findLastIndex((m,i)=>i>0&&Date.parse(m.created_at)-Date.parse(rows[i-1].created_at)>30*60*1000);
 const recent=rows.slice(Math.max(0,split));
 const shopee=f.conversation.channel==='shopee';
 const cards=shopee?recent.filter(card):[];
 const input=recent.filter(m=>!cards.includes(m));
 if(!input.length||cards.includes(rows.at(-1)!))return a;
 const files=input.filter(eligible);
 if(input.some(m=>m.message_type!=='text'&&!eligible(m))||files.some(m=>m.vision))return a;
 const q=input.map(caption).join(' ').trim();
 const raw=rows.filter(m=>!shopee||!card(m)).map(m=>[m.text_content,m.caption].join(' ')).join(' ');
 const prev=last<0?'':caption(f.messages[last]);
 if(/\b(?:preview|review design|lulus design|approve design|confirm design)\b/i.test(prev)||
   /^(?:ok(?:ay)?\s+)?(?:proceed|cantik|cun|perfect|approved?)[.!\s😊👍]*(?:thank you|thanks)?[.! ]*$/i.test(q))
   return staff('Semak mesej asal dan status review design sebelum balas.');
 if(q.length>850||orderRef.test(raw)||purchased.test(raw)||noContact.test(raw)||privateText.test(raw)||risky.test(raw)||
    protectedMedia(raw.replace(/\burgent\b/ig,''))||/bayar|payment|resit|receipt|bank|payslip|passport/i.test(raw))return a;
 const ordered=cards.some(m=>/^\[Shopee order:/i.test(caption(m)));
 const text=prompt(q,files,ordered,!!cards.length,shopee,!!pendingOrder);
 if(!text||text===prev)return a;
 const reason=pendingOrder?'Semak lampiran dan draf order. Cadangan berdasarkan teks sahaja.':
   ordered?'Semak detail dengan order Shopee sebelum hantar.':
   files.length?'Berdasarkan teks sahaja. Semak lampiran sebelum hantar.':'Semak cadangan dengan mesej pelanggan sebelum hantar.';
 return {...staff(reason,text),source:'Panduan draf'};
}
