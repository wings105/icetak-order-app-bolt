
const text=v=>String(v??'').trim().replace(/[\r\n]+/g,' / ');
const cents=v=>{if(v==null||v===''||!Number.isFinite(Number(v))||Number(v)<0)throw Error('invalid_price');return Math.round(Number(v)*100)};
const amount=(n,decimal=false)=>'RM'+(n/100).toFixed(decimal||n%100!==0?2:0);
const range=(a,b,decimal=false)=>{const lo=Math.min(a,b),hi=Math.max(a,b),dp=decimal||lo%100!==0||hi%100!==0;return lo===hi?amount(lo,dp):amount(lo,dp)+'–'+(hi/100).toFixed(dp?2:0)};
const qty=i=>Math.max(1,Number(i.qty)||1);
const fixedPrice=i=>cents(i.seller_deal_price!=null&&i.seller_deal_price!==''?i.seller_deal_price:i.catalog_price??i.price);
const courierLabel=v=>({spx:'SPX',jnt:'J&T',ninja:'Ninja Van'}[String(v).toLowerCase()]||text(v)||'Belum dipilih');
export async function prepaidReviewMessage(d,link,smart,rpc){
 const w=d.working_draft||{},items=Array.isArray(w.items)?w.items:[],fee=w.free_shipping===true?0:cents(w.delivery_fee??0);
 const call=async(name,args)=>{const r=await rpc(name,args);if(r.error||r.data==null)throw Error('price_unavailable');return r.data};
 let prices=null,totals=null,unknown=false;
 if(smart){
  try{
   prices=await Promise.all(items.map(async i=>Promise.all(['Pre-order','Urgent'].map(async process=>cents(await call('icetak_smart_product_unit_price',{p_item:i,p_process:process}))))));
   const calc=async j=>cents((await call('icetak_qrpay_draft_totals',{p_payload:{...w,delivery_fee:fee/100,items:items.map((i,k)=>({...i,price:prices[k][j]/100,catalog_price:prices[k][j]/100,seller_deal_price:null}))}})).draft_total);
   totals=await Promise.all([calc(0),calc(1)]);
  }catch{unknown=true;prices=null;totals=null;}
 }else{
  try{prices=items.map(i=>{const n=fixedPrice(i);return[n,n]});const total=cents(d.draft_total);totals=[total,total];}catch{unknown=true;prices=null;totals=null}
 }
 const lines=items.map((i,k)=>{
   const title=text(i.k==='printed'&&!i.is_custom_item?'Printed Cake Topper':i.title||i.product_type||'Item');
   const detail=[text(i.size),text(i.style)].filter(Boolean).join(' | ');
   const wording=text(i.wording||i.customText||i.custom_text);
   const price=prices?range(prices[k][0]*qty(i),prices[k][1]*qty(i)):'Harga dalam checkout';
   return ['*'+(k+1)+'. '+title+' ×'+qty(i)+'*',detail,wording&&wording!==detail?wording:'',price].filter(Boolean).join('\n');
 }).join('\n\n');
 const adjustment=w.price_adjustments||{};
 const addon=Number(adjustment.custom_addon);
 const detail=Number.isFinite(addon)&&addon>0
   ? [(text(adjustment.custom_addon_reason).startsWith('Caj potong')?'Caj potong':'Caj tambahan')+' '+amount(cents(addon),true)]
   : [];
 const shipping='🚚 Postage '+courierLabel(w.delivery)+': '+(w.free_shipping===true?'PERCUMA':amount(fee,true));
 const total=totals?'💰 *'+(smart?'Anggaran total':'Total')+' ('+courierLabel(w.delivery)+'): '+range(totals[0],totals[1],true)+'*':'💰 *Total: Semak harga dalam checkout*';
 const footer=unknown?'Harga akhir dipaparkan dalam checkout.':smart?'Harga akhir mengikut pilihan proses dan courier.':'Harga akhir mengikut pilihan courier.';
 return ['🧾 *DecoCake.my — Semak Order*','Hi '+(text(d.customer_name)||'Customer')+' 👋','',lines,'',...detail,shipping,total,'','👇 *Semak alamat & buat bayaran QR di sini:*',link,'',footer].join('\n');
}
