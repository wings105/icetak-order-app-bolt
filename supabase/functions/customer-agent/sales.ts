import type {Answer,Data,Facts,Kind} from './policy.ts';
import {checkout,label} from './checkout.mjs';
import {caption,eligible} from './media.ts';
import {noContact,privateText} from './help.ts';
import {orderRef,purchased,timing} from './dialogue.ts';
import {isGalleryReply,asksForSamples} from './samples.ts';

// Only the server supplies these fields. A Shopee card has already passed
// attachProduct's shop, source, session, publication and exact URL checks.
export type Sales = {
 shop?:string; product?:Data; draft:boolean;
 listing?:(url:string,item:Data)=>Promise<boolean>;
};

const sku=/\b(?:acr[yie]lic|akrilik|edib[el][el]|wafer|mirror|art ?paper|printed|topper)\b/i;
const buy=/\b(?:nak|nk|mahu|mau|want|beli|order|tempah|buat)\b/i;
const detail=/\b(?:nama|wording|teks|warna|gold|silver|a[4567]|qty|kuantiti|bulat|petak|pickup|inci|inch|pcs?)\b|\d+\s*(?:inci|inch|pcs?)/i;
const stop=/\b(?:review|approved?|lulus|revisi|reprint|tukar alamat|admin|manusia|staff?|aduan|rosak|salah|kecewa|claim|bukan|complain\w*|refund|bayar\w*|payment|paid|status|parcel|invoice|resi[t]|tracking|diskaun|borong|promo|rush|urgent|halal|allerg\w*|jamin|cutoff|repeat|macam biasa|mockup|burn ?away|wrap|keliling|berapa|harga|cara|link|checkout|bila)\b|[?@#]|https?:|www\.|(?:[\w-]+\.)+[a-z]{2,}/i;
const confirm=/^(?:betul|sahkan detail|confirm detail|confirm|betul semua)[!. 😊]*$/i;
const edit=/^(?:ubah|edit|tukar)(?: detail)?[!. ]*$/i;
const editPrompt='Nak ubah yang mana ya? Contoh, “tukar warna ke Silver” atau “nama Mira”.';
const reviewPrompt='Detail ni betul? Kalau nak ubah, beritahu bahagian mana ya.';
const source=(market:boolean)=>market?'Detail Shopee':'Draf WhatsApp';
const answer=(market:boolean,text:string,reason:string,action:'reply'|'staff'='reply'):Answer=>
 ({action,text,reason,source:source(market)});
const isCard=(m:Data)=>m.message_type==='system'&&m.source==='shopee_webhook'&&/^\[Shopee item:/i.test(caption(m));
const isOrder=(m:Data)=>/^\[Shopee order:/i.test(caption(m))||purchased.test(caption(m))||orderRef.test(caption(m));

export function hasReferences(event:Data){
 const items=event?.offer?.cart?.items;
 return Array.isArray(items)&&items.length>0&&items.every((item:Data)=>!item.media||
    Array.isArray(event.media)&&event.media.filter((m:Data)=>m.message_id===item.media&&m.media_url).length===1);
}

function summary(cart:Data,url:string){
 const x=cart.items[0];
 return ['Semak detail Shopee dulu ya 😊',label(x)+' × '+x.qty,x.wording?'Tulisan “'+x.wording+'”':'',
   x.media?'Gambar dalam chat ni · '+(x.reference||'fail cetakan'):'',
   cart.date?'Nak guna '+cart.date+' · semak anggaran sampai di Shopee':'',
   url,'Balas “Betul” atau “Ubah”. Lepas tu baru checkout di Shopee ya.'].filter(Boolean).join('\n');
}

// A listing is never selected by a URL, SKU, name or number typed by a buyer.
async function destination(f:Facts,s:Sales,k:Kind){
 if(!s.shop||!/^[1-9]\d{0,14}$/.test(s.shop))return '';
 const prefix='https://shopee.com.my/product/'+s.shop+'/';
 if(s.product)return s.product.kind===k&&/^[1-9]\d{0,14}$/.test(s.product.id)?prefix+s.product.id:'';
 const url=await f.link(k,true).catch(()=>'');
 return url?.startsWith(prefix)&&/^[1-9]\d{0,14}$/.test(url.slice(prefix.length))?url:'';
}

// Use the local Shopee catalogue as a veto only. Final stock, variation,
// postage, vouchers, total and payment always stay on the platform.
export async function available(db:(path:string)=>Promise<Data[]>,url:string,x:Data){
 const path=url.match(/^https:\/\/shopee\.com\.my\/product\/([1-9]\d{0,14})\/([1-9]\d{0,14})$/);
 if(!path)return false;
 const slug='shopee-'+path[1]+'-'+path[2];
 const rows=await db('products?slug=eq.'+slug+'&is_published=eq.true&source=eq.shopee&status=eq.active&select=shopee_url,product_variants(name,stock,active)&limit=2');
 if(rows.length!==1||rows[0].shopee_url!==url||!Array.isArray(rows[0].product_variants))return false;
 const hits=rows[0].product_variants.filter((v:Data)=>{
   const [a,b]=String(v.name||'').toLowerCase().split(',').map(t=>t.trim());
   if(x.k==='printed')return a==='default'&&!b;
   if(!a||!b)return false;
   if(x.k==='acrylic')return a.replace('lilac (light purple)','lilac / light purple')===x.style.toLowerCase()&&
     b.split(' ')[0]===x.size.split(' ')[0].toLowerCase();
   if(!['edible','wafer'].includes(x.k))return false;
   const size=x.size.split(' ')[0].toLowerCase();
   const shape=x.style.toLowerCase().split(' / ')[0];
   return (size.startsWith('a')?a.split(' ')[0]===size:a===size+' × '+size+' inch')&&
     b.replace(/^[^a-z]+/,'').startsWith(shape);
 });
 return hits.length===1&&hits[0].active===true&&Number(hits[0].stock)>=x.qty;
}

type Turn={rows:Data[];sent?:string};
function turns(messages:Data[]){
 const groups:Turn[]=[];
 let rows:Data[]=[];
 for(const m of messages){
   if(m.direction==='outbound'){
     if(rows.length&&['system','seller','agent','staff'].includes(m.sender_type)&&m.message_type==='text'&&!['failed','cancelled'].includes(m.status))
       groups.push({rows,sent:caption(m)});
     else groups.length=0;
     rows=[];
   }else if(m.direction==='inbound'&&m.sender_type==='customer'&&!m.is_history&&(m.message_type==='text'||eligible(m)))rows.push(m);
   else {groups.length=0;rows=[];}
 }
 if(rows.length)groups.push({rows});
 return groups;
}

// Rebuild an informational preview from this session only. Never replay writes,
// earlier file analysis, old quotes, controls, internal IDs or receipt state.
export async function salesReply(f:Facts,s:Sales):Promise<Answer|undefined>{
 const market=f.conversation.channel==='shopee',flow=f.orderFlow;
 if((!market&&(!s.draft||flow?.options?.intake!==true))||flow?.choice||flow?.cart||flow?.offered||
    f.activeReview||flow?.profile?.blocked||flow?.profile?.policy==='manual'||f.messages.some(m=>m.direction==='inbound'&&isOrder(m)))return;
 const card=f.messages.findLast(isCard);
 const issue=(reason:string,text='')=>answer(market,text,reason,'staff');
 const rows=turns(card?f.messages.slice(f.messages.indexOf(card)+1):f.messages);
 if(!rows.length||rows.at(-1)?.sent!==undefined)return;
 const latest=rows.at(-1)!.rows.map(caption).join(' ');
 if(!market&&f.messages.some(m=>m.direction==='inbound'&&/\b(?:shopee|shope|sopi|shoppy)\b/i.test(caption(m))))return;
 if(timing.test(latest)||noContact.test(latest))return;
 if(card&&(!market||card.id!==s.product?.messageId||!s.product?.kind))return buy.test(latest)||detail.test(latest)?issue('Semak kad produk Shopee'):undefined;
 if(market&&card&&s.product?.kind&&rows.at(-1)!.rows.every(m=>m.message_type==='text')&&
   !privateText.test(latest)&&!sku.test(latest)&&(asksForSamples(latest)||/^(?:nak |nk |ada |boleh bagi )?(?:link|pautan|cara checkout)(?: ni| produk| ke| tak| ya)*[?!. ]*$/i.test(latest))){
   const exact=await destination(f,s,s.product.kind);
   if(!exact)return issue('Semak listing kad Shopee');
   return answer(true,'Boleh tengok gambar dan variasi produk ni di Shopee 😊\n'+exact+
     '\nPilih variasi dan kuantiti. Hantar detail custom di sini untuk kita semak sebelum checkout ya.','Kad produk Shopee');
 }
 if(asksForSamples(latest))return;
 let cart:Data|undefined,prior='',sentSummary=false;
 let url='',lastKind='';
 for(const {rows:batch,sent} of rows){
   const replay=sent!==undefined;
   const input=batch.map(caption).join(' ').trim();
   const start=/^(?:saya |sy )?(?:nak|nk) (?:buat )?(?:order|tempah)[.! ]*$/i.test(input)||
     sku.test(input)&&(buy.test(input)||detail.test(input))||
     s.product&&(buy.test(input)||detail.test(input)||batch.some(eligible));
   if(!cart&&!start)continue;
   if(!cart){sentSummary=false;prior='';}
   if(replay&&cart&&asksForSamples(input)&&(isGalleryReply(sent!)||market&&url&&sent!.endsWith('\n'+url))){
     sentSummary=false;continue;
   }
   if(stop.test(input)||noContact.test(input)||timing.test(input)||market&&(privateText.test(input.replace(/\b20\d\d-\d\d-\d\d\b/g,''))||/\b(?:wa|wasap|whats\s*app|watsap|pickup|spx|jnt|ninja|pos|cod|cash|kaunter|link|website|lain|tambah)\b/i.test(input))){
     if(!replay)return;
     cart=undefined;continue;
   }
   if(!replay&&cart&&sentSummary&&confirm.test(input)&&batch.length===1&&batch[0].message_type==='text'){
     if(!market)return issue('Staf perlu semak dan buat draf order. Tiada bayaran atau order automatik.',
        'Terima kasih 😊 Kita semak detail dan slot dulu ya.');
     const item=cart.items[0];
     if(!url||summary(cart,url)!==prior||!await s.listing?.(url,item).catch(()=>false))
       return issue('Semak semula listing dan variasi Shopee');
     return answer(true,['Baik 😊 Buka produk ni dan pilih '+label(item)+' × '+item.qty+'.',url,
       'Tekan Beli Sekarang, semak alamat, anggaran sampai dan jumlah akhir. Buat bayaran dalam Shopee ya.',
       'Lepas checkout, kongsi kad order di sini supaya kita boleh padankan detail tadi.'].join('\n'),'Detail disemak · checkout Shopee');
   }
   if(cart&&edit.test(input)){
     if(replay&&sent===editPrompt){prior=sent;sentSummary=false;continue;}
     if(!replay)return answer(market,editPrompt,'Pindaan detail');
     cart=undefined;continue;
   }
   if((confirm.test(input)||/^(?:ok(?:ay)?|yes|ya|ye|sah)[.! ]*$/i.test(input))&&!cart?.items.at(-1)?.suggestA6){
     if(!replay)return issue('Belum ada ringkasan terkini untuk disahkan');
     cart=undefined;continue;
   }
   const pending=batch.map(m=>({...m,inputText:caption(m)}));
   const step:Data|null=await checkout({...f,orderFlow:{profile:flow?.profile,cart}},pending,{market,replay,kind:s.product?.kind});
   if(!step?.cart||step.action!=='reply'){
     if(!replay){
       if(step?.reason==='Semak slot dan tarikh dengan staf')return issue(step.reason,
         'Kita semak slot untuk tarikh tu dulu ya. Tarikh siap dan sampai belum disahkan.');
       if(step?.reason==='Semak fail atau tetapan Vision')return issue(step.reason,'Fail dah masuk 😊 Kita semak dulu ya.');
       return step?issue(step.reason):undefined;
     }
     cart=undefined;continue;
   }
   const next:Data=step.cart;
   if(cart&&(sentSummary||prior===editPrompt)&&JSON.stringify(cart)===JSON.stringify(next)&&!replay)return issue('Perubahan belum jelas',editPrompt);
   const item=next.items.at(-1);
   let text=step.text,reason=step.reason;
   if(market&&item.k){
     if(item.k!==lastKind){
       url=await destination(f,s,item.k);
       lastKind=item.k;
     }
     if(!url||next.items.length!==1)return issue('Semak listing Shopee untuk produk ini');
     if(next.ready){
       if(!replay&&!await s.listing?.(url,item).catch(()=>false))return issue('Semak stok dan variasi pada listing Shopee',
          'Kita semak pilihan tu dulu ya. Boleh kongsi variasi yang ada dalam kad produk Shopee?');
       text=summary(next,url);
     }else if(!cart&&!s.product)text=url+'\n'+text;
   }
   if(!replay){
     if(prior===text&&text.endsWith('?'))return issue('Semak detail yang belum jelas');
     if(market&&url&&text.includes(url))reason=next.ready?'Semak detail sebelum checkout Shopee':'Pilihan produk Shopee';
     return answer(market,text,reason);
   }
   const draftSummary=!market&&next.ready&&sent!.startsWith('Semak dulu ya')&&sent!.endsWith(reviewPrompt);
   // Never treat a seller's free text or an unsent candidate as confirmation.
   if(sent!==text&&!draftSummary){
     cart=undefined;continue;
   }
   cart=next;prior=sent!;
   sentSummary=draftSummary||market&&next.ready;
 }
}
