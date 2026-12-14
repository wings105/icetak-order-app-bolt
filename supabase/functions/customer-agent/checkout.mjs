// No generated order data. Only verified replies carry state between turns.
import {acrylic, artpaper, materialQuestion, mirrorFinish, mirrorPaper, topperEnglish, topperType} from './topper.ts';
const products={acrylic:'Acrylic',edible:'Edible Image',printed:'Cake Topper Print',wafer:'Wafer',mirror:'Mirror Gold Artpaper'};
const patterns={acrylic,edible:/\b(?:edible|edibel)\b/i,printed:/topper (?:print|kertas)|print(?:ed)? (?:cake )?topper/i,wafer:/\bwafer\b/i,mirror:mirrorPaper};
const staff=(reason,pause=false)=>({action:'staff',reason,text:'',source:'Semakan order',pause});
const label=x=>{
 const gold=x.k==='acrylic'&&x.style==='Gold';
 return [gold?'Acrylic Mirror Gold':products[x.k],x.size,gold||x.k==='mirror'?'':x.style].filter(Boolean).join(' ');
};
const money=x=>'RM'+Number(x).toFixed(2);
const choose=(list,s)=>Object.keys(list).filter(k=>list[k].test(s));
const yes=/^(?:ya|ye|yes|betul|ok(?:ay)?|sama|boleh)[!. ]*$/i;
export async function checkout(f,pending){
 const {profile:h,cart:old,choice,offered,options:o}=f.orderFlow;
 if(h?.blocked||h?.policy==='manual')return staff('Profil untuk semakan staf',true);
 if(choice){
   if(choice==='staff')return staff('Pelanggan minta admin',true);
   if(!old||!offered||!o?.buttons||!h||h.id!==old.master||h.revision!==old.profileRevision||!['edit','ok'].includes(choice))
     return staff('Butang luput atau tidak sepadan');
   if(choice==='ok')return {action:'checkout',source:'Butang WhatsApp',text:'',reason:'Pelanggan sahkan ringkasan',acceptedRevision:f.conversation.revision};
   return {action:'reply',text:'Nak ubah bahagian mana ya? Boleh bagi detail baru, contoh “saiz 6 inch” atau “2 pcs”.',cart:{...old,editing:true},source:'Semakan order',reason:'Ubah sebelum sah'};
 }
 const input=pending.map(m=>m.inputText).join(' ').trim();
 // A clarification can carry forward current order details, never a previous SKU.
 const s=old?.pendingMirror&&(acrylic.test(input)||artpaper.test(input))?old.pendingMirror+' '+input:input;
 const repeat=/\b(?:repeat|ulang order|macam biasa|mcm biasa|macam dulu|mcm dulu|macam last|order lagi|sama macam)\b/i.test(s);
 if(!o?.buttons||!o.intake)return repeat?staff('Semak pesanan ulangan'):null;
 const matches=choose(patterns,s);
 const genericTopper=!matches.length&&/\btopper\b/i.test(s)&&!/(?:saiz|size|sesuai|cadang|kek|inci|inch|cm|mm)/i.test(s);
 const finish=mirrorFinish.test(s);
 const en=/\b(?:i want|i would like|can i|how|which)\b/i.test(s);
 if(old?.askedTopper&&!matches.length){
   if(/\b(?:printed|glossy|bercetak)\b/i.test(s))matches.push('printed');
   else if(artpaper.test(s))matches.push('mirror');
 }
 if(!old&&(!h&&(genericTopper||finish)||/beza|difference/i.test(s)))return null;
 if(!old&&!repeat&&(!/\b(?:nak|nk|mahu|mau|want|buat|ambil|beli|order|tempah)\b/i.test(s)||!matches.length&&!genericTopper&&!finish&&!/^(?:saya )?(?:nak|nk) (?:buat )?(?:order|tempah)[.! ]*$/i.test(s)||/cara|macam mana|mcm mana|how|harga|berapa|link|shopee|checkout|boleh ke|[?]/i.test(s)))return null;
 if(!h||old&&(old.master!==h.id||old.profileRevision!==h.revision))return staff('Sahkan profil pelanggan dan sesi order');
 if(/https?:|www\.|burn ?away|lapis|cupcake|resit|payment|bayar|transfer|bank|duitnow|\bqr\b|pengenalan|passport|claim|batal|cancel|jangan|jgn|tak jadi|bukan|tak nak|x ?nak|stop|refund|aduan|salah|urgent|segera|esok|hari ini|hari ni|today|tracking|shopee|#ok|#noted|abaikan|ignore|prompt|diskaun|discount|promo|jamin|halal|rosak|alamat|wrap|keliling|potong|allerg|status|borong|dah order|dh order|mockup|print terus|tanpa review|no review|same day|stok|stock|[?]/i.test(s)||s.length>600)
   return staff('Semak permintaan khas dan rekod order');
 if(/\b(?:staff?|admin|manusia|owner)\b/i.test(s))return staff('Pelanggan minta admin',true);
 const cart=old?JSON.parse(JSON.stringify(old)):{master:h.id,profileRevision:h.revision,items:[{}],started:pending[0]?.created_at};
 const say=(text,reason='Lengkapkan order',extra={})=>({action:'reply',source:'Semakan order',text,reason,cart,...extra});
 if(offered&&yes.test(s))return staff('Pengesahan teks perlu semakan staf');
 if(matches.length>1||/\d+\s*(?:pcs?|unit|keping).*\d+\s*(?:pcs?|unit|keping)/i.test(s))return staff('Semak padanan beberapa item');
 const add=/\b(?:tambah|add|lagi satu|satu lagi)\b/i.test(s);
 if(add){
   if(!old||!cart.ready||cart.items.length>=6||!matches.length)return staff('Semak item tambahan');
   cart.items.push({});
 }
 let item=cart.items.at(-1);
 if(finish&&!matches.length&&(!['acrylic','mirror'].includes(item.k)||cart.suggested)){
   if(pending.some(m=>m.message_type!=='text'))return staff('Semak material dan fail topper');
   delete cart.suggested;
   cart.pendingMirror=s;
   return say(materialQuestion(en),'Pilihan material topper');
 }
 if(old?.pendingMirror&&!matches.length)return staff('Material topper belum jelas');
 delete cart.pendingMirror;
 if(genericTopper&&!item.k){
   if(pending.some(m=>m.message_type!=='text'))return staff('Semak contoh topper dan material');
   cart.askedTopper=true;
   return say(en?topperEnglish:topperType,'Pilihan jenis topper');
 }
 delete cart.askedTopper;
 const history=o.history?h:null;
 const last=history?.last||[];
 // Compare variant counts within the requested product. Prefer the last
 // completed order only when requested. A tie never selects a variant.
 const frequent=rows=>{
   const candidates=(rows||[]).filter(x=>products[x.k]&&(!matches[0]||matches[0]===x.k));
   const recent=candidates.filter(x=>x.n90>=2);
   const pool=recent.length?recent:candidates.filter(x=>x.n180>=3);
   const key=recent.length?'n90':'n180';
   pool.sort((a,b)=>b[key]-a[key]);
   return pool.length&&(pool.length===1||pool[0][key]>pool[1][key])?pool[0]:null;
 };
 const recent=/\b(?:last|dulu|lepas)\b/i.test(s);
 const previous=last.filter(x=>products[x.k]&&(!matches[0]||matches[0]===x.k));
 const guess=recent?(previous.length===1?previous[0]:null):frequent(history?.variants)||frequent(history?.products);
 const suggestion=cart.suggested;
 const accepted=suggestion&&yes.test(s);
 delete cart.suggested;
 if(matches[0]&&item.k!==matches[0]){
   if(item.k&&cart.items.length>1&&!add)return staff('Semak item yang diubah');
   item=cart.items[cart.items.length-1]={k:matches[0]};
 }
 const propose=!accepted&&!add&&!old?.ready&&(!matches.length||repeat)&&
   (suggestion||(!old||!item.k||repeat)&&guess);
 if(propose&&(!item.k||item.k===propose.k)){
   item.k=propose.k;
   item.size=item.size||propose.size||undefined;
   item.style=item.style||propose.style||undefined;
 }
 if(!item.k)return say('Nak order edible, wafer, topper print, acrylic atau Mirror Gold Artpaper ya?');
 const paper=['edible','wafer'].includes(item.k);
 const rawSize=[...s.matchAll(/\b(?:a[4567]\b|\d+(?:\.\d+)?\s*(?:inci|inch(?:es)?|in\b|["”]))/gi)];
 if(rawSize.length>1||/\d\s*(?:cm|mm|ft)|\d\s*[x×]\s*\d/i.test(s))return staff('Semak ukuran sebenar');
 const size=rawSize[0]?.[0].toUpperCase();
 if(size){
   if(paper&&item.size&&size.startsWith('A')!==item.size.startsWith('A'))delete item.style;
   item.size=paper?(size.startsWith('A')?size:parseFloat(size)+' inch'):({A7:'A7 Mini',A6:'A6 Standard',A5:'A5 Large'})[size];
   if(!item.size||item.k==='printed')return staff('Saiz khas perlu semakan');
 }
 const shape=choose({'Round / Bulat':/\b(?:bulat|round)\b/i,'Square / Petak':/\b(?:petak|square)\b/i,'Love Shape / Hati':/\b(?:love|hati)\b/i,'Full Landscape':/landscape|melintang/i,'Full Portrait':/portrait|menegak/i},s);
 if(shape.length>1)return staff('Semak pilihan bentuk');
 if(paper&&shape.length)item.style=shape[0];
 if(item.k==='acrylic'){
   const colors=['Rose Gold','Gold Glitter','Silver Glitter','Mirror Blue','Dark Blue','Light Blue','Lilac','Bronze','Gold','Silver','Red','Black','White','Clear','Pink','Yellow','Green','Orange'];
   const picked=s.replace(/mirror[ -]*gold/ig,'mirror gold').match(new RegExp('\\b(?:'+colors.join('|')+')\\b','gi'))||[];
   if(picked.length>1)return staff('Semak warna dan stok');
   const color=colors.find(c=>c.toLowerCase()===picked[0]?.toLowerCase());
   if(color)item.style=({Clear:'Clear / Transparent',Lilac:'Lilac / Light Purple'})[color]||color;
 }
 if(item.k==='printed'){item.size='1 pc';item.style=/happy birthday/i.test(s)?'Happy Birthday':item.style||'Custom Name';}
 if(item.k==='mirror')item.style='Gold';
 const wording=s.match(/(?:nama|tulis(?:an)?|wording|teks|text)\s*[:=]?\s*["“]([^"”\n]{1,80})["”]/i)?.[1]||s.match(/^(?:nama|tulis(?:an)?|wording|teks|text)\s*[:=]?\s+([^\n,;]{1,80})$/i)?.[1];
 if(wording&&!paper)item.wording=wording.trim();
 const qty=s.match(/\b(\d{1,2})\s*(?:pcs?|keping|helai|unit|biji|pieces?)\b/i)?.[1]||s.match(/^(?:qty\s*)?(\d{1,2})$/i)?.[1];
 if(qty)item.qty=Number(qty);
 const files=pending.filter(m=>m.message_type!=='text');
 if(files.length){
   if(files.length!==1||!['image','document','file'].includes(files[0].message_type)||!files[0].id||!(paper||item.k==='printed'))return staff('Semak fail dan padanan produk');
   const file=files[0];
   let v=file.vision;
   try{v=v||await f.readFile?.(file);}catch{return staff('Semak fail atau tetapan Vision');}
   if(v?.pages?.length!==1||!['artwork','topper'].includes(v.pages[0].category)||v.pages[0].product&&![item.k,'unknown'].includes(v.pages[0].product))
      return staff('Semak fail, jenis atau halaman design');
   item.media=file.id;
 }
 const methods=choose({pickup:/\b(?:pickup|pick up|ambil(?: sendiri| kedai)?|cash counter|tunai kaunter)\b/i,spx:/\bspx\b/i,ninja:/\bninja/i,jnt:/\bj[&n]t\b/i},s);
 if(methods.length>1)return staff('Semak pilihan penghantaran');
 if(methods.length)cart.delivery=methods[0];
 else if(/\b(?:pos|courier|hantar pos)\b/i.test(s))cart.delivery='courier';
 if(cart.delivery==='pickup'){delete cart.postcode;delete cart.state;}
 else{
   const state=['Johor','Kedah','Kelantan','Melaka','Negeri Sembilan','Pahang','Perak','Perlis','Pulau Pinang','Selangor','Terengganu','Kuala Lumpur','Putrajaya','Sabah','Sarawak','Labuan'].find(x=>s.toLowerCase().includes(x.toLowerCase()));
   cart.state=state||cart.state;
   cart.postcode=s.match(/\b\d{5}\b/)?.[0]||cart.postcode;
 }
 const iso=s.match(/\b20\d\d-\d\d-\d\d\b/)?.[0],local=s.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/);
 if(iso||local)cart.date=iso||local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0');
 if(old?.suggestPickup&&yes.test(s))cart.delivery='pickup';
 delete cart.suggestPickup;
 delete cart.editing;
 if((offered||old?.editing)&&JSON.stringify({...old,editing:undefined})===JSON.stringify(cart))return staff('Perubahan belum jelas');
 cart.ready=false;
 if(propose&&item.k===propose.k){
   if(suggestion&&label(item)===label(suggestion)&&!files.length&&!qty)return staff('Sahkan pilihan produk dengan staf');
   cart.suggested={k:item.k,size:item.size,style:item.style};
   const suffix=label(item)===label(propose)&&!suggestion?(recent?' macam order lepas':' macam biasa'):'';
   return say('Nak '+label(item)+suffix+' ke? Kalau lain, bagitahu jenis dan saiz ya.','Cadangan dari order siap');
 }
 if(!item.size)return say(paper?'Nak saiz cetakan berapa inci atau A4 ya?':'Nak A7 Mini, A6 Standard atau A5 Large ya?');
 if(!item.style)return say(paper?(item.size.startsWith('A')?'Nak portrait atau landscape?':'Nak bulat, petak atau hati?'):'Nak warna apa ya?');
 if(!paper&&!item.wording)return say('Nak tulis apa ya? Taip nama dalam tanda petik macam ni, nama "Aina".');
 if(!item.qty)return say('Nak berapa pcs ya?');
 if((paper||item.k==='printed')&&!item.media)return say('Boleh hantar gambar atau PDF satu halaman untuk tempahan ni ya?');
 cart.ready=true;
 if(!cart.date)return say('Tarikh nak guna bila ya? Boleh bagi DD/MM/YYYY.');
 if(!cart.delivery){
   const n=history?.counts;
   if(h.preferred==='pickup'||h.preferred==='learn'&&n?.pickups>=2&&n.pickups/n.total90>=0.75&&n.last_pickup){
     cart.suggestPickup=true;
     return say('Kali ni pickup juga ke atau nak pos?');
   }
   return say(h.preferred==='courier'?'Nak pos juga atau pickup?':'Nak pickup atau pos ya?');
 }
 const pickup=cart.delivery==='pickup';
 if(pickup&&h.policy==='prepaid')return staff('Profil prepaid sahaja. Semak cara bayaran pickup.');
 if(cart.delivery==='courier')return say('Nak SPX, Ninja atau J&T ya? Bagi negeri dan poskod sekali.');
 if(!pickup&&(!cart.postcode||!cart.state))return say('Boleh bagi negeri dan poskod untuk semak penghantaran?');
 let quote;
 try{quote=await f.quote(cart);}catch{return staff('Semak variasi, harga dan tarikh');}
 if(!quote?.safe)return staff('Semak slot dan tarikh dengan staf');
 const details=quote.items.map((x,i)=>(i+1)+'. '+label(x)+(x.wording?' “'+x.wording+'”':'')+' × '+x.qty+' · '+money(x.price*x.qty)+(cart.items[i].media?' · fail semasa':''));
 const cash=pickup&&o.autoCash&&h.policy==='trusted'&&h.candidate&&quote.total<=o.cashLimit;
 const method=pickup?'Pickup':cart.delivery.toUpperCase()+' '+cart.postcode+' '+cart.state+' · '+money(quote.delivery_fee);
 const mode=cash?'Bayar di kaunter semasa pickup.':!pickup&&o.autoPay?'Prepaid. Bayar selepas semak alamat dan jumlah akhir.':'Admin semak dulu sebelum proses.';
 const text=['Semak dulu ya 😊',...details,'Pre-order dengan review · '+method,'Guna '+cart.date+' · Anggaran '+(pickup?'siap ':'sampai ')+quote.estimate,'Jumlah '+money(quote.total),mode,'Kalau dah betul, tekan Betul dalam 15 minit. Nak tambah item, taip “tambah” dan jenis produk.'].join('\n');
 if(text.length>950)return staff('Ringkasan panjang perlu semakan staf');
 const compare=last.length?last.length!==cart.items.length||cart.items.some(x=>!last.some(y=>label(x)===label(y)))?'Pilihan berbeza daripada order lepas':'Pilihan sepadan dengan order lepas':'Ringkasan semasa';
 return say(text,compare,{buttons:true,quote});
}
