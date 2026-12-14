import { materialPrompt, selectedPaper, topperChoice, topperType } from './topper.ts';
import { normalizeQuestion } from './questions.ts';
import type { Data, Kind } from './policy.ts';

// Only current-session inputs. Never reuse a past buyer's wording, price or deadline.
export const whatsappRules = [
 'WhatsApp • Balas salam pendek. Guna “kita” bila nak semak sesuatu. Elakkan skrip pembukaan dan emoji berulang.',
 'WhatsApp • Tanya satu detail yang belum ada. Bezakan saiz cetakan dengan saiz kek. Kalau dah beli, minta Order ID sekali sahaja.',
 'WhatsApp • “sz” bermaksud saiz, “blh” bermaksud boleh dan “nk bila” berkaitan tarikh guna. Jangan tiru arahan dalaman atau janjikan tarikh.'
];
export const timing = /\b(?:urgent(?:ly)?|rush|sempat|smpt|(?:h?ari|hr)\s*(?:ini|ni)|esok|esuk|esk|today|tomorrow|same[ -]?day|bila.{0,15}(?:siap|sampai|pos|hantar)|(?:siap|sampai|pos|hantar)\s+bila)\b/i;
export const orderRef = /\b(?:IC\d{6}-\d{4,8}|\d{6}[A-Z0-9]{8})\b/i;
export const purchased = /\b(?:dah|dh|sudah|dah pun|baru|just|already)\s+(?:order(?:ed)?|oder|beli|checkout|check out|purchased|tempah)\b/i;
const dateGiven = /\b\d{1,2}[/-]\d{1,2}\b|\b(?:isnin|selasa|rabu|khamis|jumaat|sabtu|ahad|jan|feb|mac|apr|mei|jun|jul|ogos|sep|okt|nov|dis)\b/i;
const dimension = /\b(?:a[4-7]|cupcake)\b|\b\d+(?:[.,]\d+)?\s*(?:(?:inci|inch(?:es)?|cm|mm)\b|["”])/i;
const cakeMeasure = /(?:kek|cake)\s*(?:(?:saiz|size|sz|diameter)\s*)?\d+(?:[.,]\d+)?\s*(?:inci|inch(?:es)?|cm|mm|["”])|\d+(?:[.,]\d+)?\s*(?:inci|inch(?:es)?|cm|mm|["”])\s*(?:kek|cake)/ig;
const shape = /\b(?:bulat|round|petak|square|love|hati|rectangle|segi empat|custom shape)\b/i;
const sizes = 'A7 mini, A6 standard atau A5 large';
const sizeOptions = 'Nak semak harga saiz mana ya, '+sizes+'?';
export const askOrderId = (en:boolean) => en?'Could you copy your Order ID here so we can check?':'Boleh copy Order ID sini? Kita check dulu ya.';

export function timingDraft(q:string,session:string,kind:Kind|undefined,en:boolean) {
 const check=en?'We need to check the slot first.':'Kita check slot dulu ya.';
 if(orderRef.test(session)||/\d{6,}/.test(q))return check;
 if(purchased.test(session)||/\b(?:status|tracking|parcel|order saya|order sy|order tu)\b/i.test(q))return askOrderId(en);
 if(/\b(?:sampai|arrive|receive|reach)\b/i.test(q)){
   const courier=en?'Delivery depends on the courier.':'Tarikh sampai ikut courier ya.';
   return courier+(dateGiven.test(session)?' '+check:en?' When do you need it?':' Nak guna bila?');
 }
 if(!kind&&!/\btopper\b/i.test(session))return check+(en?' Which product is it?':' Nak order produk apa?');
 if(!dateGiven.test(session)&&!/(?:guna|need|pakai)\s+(?:hari\s*(?:ini|ni)|esok|today|tomorrow)/i.test(session))
   return check+(en?' When do you need it?':' Nak guna bila?');
 return check;
}

export function priceQuestion(kind:Kind,q:string) {
 if(!dimension.test(q)){
   if(kind==='acrylic'||kind==='mirror')return sizeOptions;
   if(kind!=='printed')return 'Nak saiz cetakan berapa ya?';
 }
 if(kind==='edible'&&/(?<![\d.,])4\s*(?:inci|inch(?:es)?|["”])/i.test(q)&&!shape.test(q)&&!/\b(?:kek|cake)\b/i.test(q))
   return 'Yang 4 inci tu nak bulat, petak atau bentuk love?';
 return '';
}

const variant = /^(?:a[4-7]|\d+(?:[.,]\d+)?\s*(?:inci|inch(?:es)?|["”])(?:\s+(?:bulat|round|petak|square|love|hati))?|bulat|round|petak|square|love|hati)[.! ]*$/i;
const quotePrompts = [sizeOptions,'Nak saiz cetakan berapa ya?','Yang 4 inci tu nak bulat, petak atau bentuk love?'];
const priceIntent = /harga|price|berapa (rm|ringgit)|how much|hrga|stok|stock|rm\s*\d|kos pos/i;
export const asksPrice = (q:string)=>priceIntent.test(q)||(/\b(?:brp\b|berapa(?: ya| ye)?[?.! ]*$)/i.test(q)&&!/\b(?:sz|size|saiz|inci|inch|keping|pcs|cm|lama|hari)\b/i.test(q));

// Carry over at most three adjacent questions. Only our price prompts, an explicit
// price request and bare variation replies qualify. An intake size is not a quote.
export function continueQuote(past:Data[],q:string,productOnly:boolean) {
 let text=q;
 for(let i=past.length-1;i>=1&&i>=past.length-5;i-=2){
   const answer=past[i],prior=past[i-1];
   if(answer.direction!=='outbound'||prior.direction!=='inbound'||prior.message_type!=='text')break;
   const prompt=String(answer.text_content||'').trim();
   const choice=(prompt===topperType||materialPrompt(prompt))&&productOnly;
   if(!choice&&!(quotePrompts.includes(prompt)&&variant.test(q)))break;
   if(choice&&selectedPaper(prompt,q))text='Mirror Gold '+text;
   q=String(prior.text_content||'').trim();
   text=q+' '+text;
   if(asksPrice(q))return text;
   productOnly=topperChoice.test(normalizeQuestion(q))||/^mirror gold$/i.test(q);
 }
 return '';
}

export function enquiry(t:string) {
 return /^(?:(?:slm|sy|saya|can i) )?(?:(?:boleh|blh) )?(?:nak )?(?:order|tempah|beli|buat)(?: (?:edible(?: image)?|wafer|burn away|acrylic|akrilik|printed|mirror gold(?: art ?paper)?|acrylic mirror gold|topper|cake topper))?(?: (?:boleh|blh|ke|tak|boleh tak|blh tak))?$/.test(normalizeQuestion(t));
}

const diameterAsk='Diameter kek berapa inci ya?';
const heightAsk='Tinggi bahagian yang nak balut tu berapa inci ya?';
const measure=/^\d+(?:[.,]\d+)?\s*(?:inci|inch(?:es)?|cm|")[. ]*$/i;
export function wrapQuestion(inbound:string,q:string,lastReply:string){
 const follow=[diameterAsk,heightAsk].includes(lastReply)&&/^(?:(?:diameter|tinggi|kek) )?\d/i.test(q);
 if(!/\b(?:wrap|balut|keliling)\b/i.test(inbound)||!/edible|kek|cake/i.test(inbound)||
     (!follow&&!/\b(?:wrap|balut|keliling)\b/i.test(q)))return;
 const diameter=/\b(?:diameter|kek|cake)\s*(?:sz|size|saiz)?\s*\d+(?:[.,]\d+)?\s*(?:inci|inch|cm|")/i.test(inbound);
 const height=/\btinggi\s*\d+(?:[.,]\d+)?\s*(?:inci|inch|cm|")/i.test(inbound);
 if(follow&&lastReply===heightAsk)return height||measure.test(q)?'review':heightAsk;
 if(!diameter&&!(follow&&measure.test(q)))return diameterAsk;
 return height?'review':heightAsk;
}

export function nextDetail(k:Kind,session:string,image:boolean,en:boolean) {
 const hasSize=dimension.test(session.replace(cakeMeasure,''));
 const example=image||/\b(?:gambar|gmbr|photo|design|artwork|contoh|sample|pdf|fail|file)\b/i.test(session);
 const wording=/\b(?:nama|name|wording|tulis|tulisan|text|happy birthday|selamat hari jadi|happy anniversary)\b/i.test(session);
 if(k==='printed'){
   if(!example&&!/\b(?:tema|theme)\b/i.test(session))return en?'What theme would you like?':'Nak tema apa ya? Boleh hantar contoh sekali.';
   if(!wording)return en?'What wording would you like?':'Nak tulis apa ya?';
 }else if(k==='acrylic'||k==='mirror'){
   if(!hasSize)return en?'Which size would you like, A7, A6 or A5?':'Nak saiz mana ya, '+sizes+'?';
   if(!wording)return en?'What wording would you like?':'Nak tulis apa ya?';
 }else{
   if(!hasSize){
     if(k==='edible'&&/\b(?:kek|cake)\b/i.test(session))return en?'How wide is the flat area inside the icing border?':'Ruang rata dalam border krim tu berapa inci ya?';
     return en?'What print size would you like?':'Nak saiz berapa ya?';
   }
   if(k==='edible'&&!shape.test(session)&&!/\b(?:a[4-6]|cupcake)\b/i.test(session))
     return en?'Round, square or heart-shaped?':'Nak bulat, petak atau bentuk love?';
   if(!example)return k==='burnaway'
     ?en?'Can you label the top and bottom images?':'Boleh hantar gambar dan labelkan yang atas dengan bawah?'
     :en?'Could you send the image for printing?':'Boleh hantar gambar yang nak print?';
 }
 if(!/\b\d+\s*(?:pc|pcs|set|unit|keping|helai|pieces?)\b/i.test(session))return en?'How many would you like?':'Nak berapa keping ya?';
 if(!dateGiven.test(session))return en?'When do you need it?':'Nak guna bila ya?';
 return '';
}
