
import assert from 'node:assert/strict';
import {prepaidReviewMessage} from '../supabase/functions/qrpay-draft-review/review-message.mjs';
const item=(k,title,price,qty=1)=>({k,title,price,catalog_price:price,qty,size:k==='acrylic'?'A6 Standard':k==='edible'?'5.5 inch':'1 pc',style:k==='acrylic'?'Gold':'Custom',wording:'Sample'});
const d={customer_name:'Test Customer',draft_total:46.50,working_draft:{delivery:'spx',delivery_fee:4.5,items:[item('acrylic','Acrylic Cake Topper',20),item('edible','Edible Image',12),item('printed','Cake Topper',10)]}};
const rpc=async(name,args)=>{if(name==='icetak_smart_product_unit_price'){const i=args.p_item;return {data:i.k==='acrylic'&&args.p_process==='Urgent'?25:i.price}};const w=args.p_payload;return{data:{draft_total:w.items.reduce((s,i)=>s+i.price*i.qty,0)+w.delivery_fee-Number(w.price_adjustments?.discount_value||0)}}};
const link='https://example.com/order-review';
const a=await prepaidReviewMessage(d,link,true,rpc);
assert.match(a,/RM20–25/);assert.match(a,/RM46\.50–51\.50/);assert.match(a,/Printed Cake Topper ×1/);assert.match(a,/Semak alamat & buat bayaran QR di sini:/);
const b=await prepaidReviewMessage({...d,working_draft:{...d.working_draft,items:[{...item('acrylic','Acrylic Cake Topper',20,2),seller_deal_price:17}]},draft_total:38.5},link,false,rpc);
assert.match(b,/RM34/);assert.match(b,/Total \(SPX\): RM38\.50/);assert.doesNotMatch(b,/RM40/);
const c=await prepaidReviewMessage({...d,working_draft:{...d.working_draft,free_shipping:true,price_adjustments:{discount_value:2},items:[item('acrylic','Acrylic Cake Topper',20,2)]}},link,true,rpc);
assert.match(c,/RM40–50/);assert.match(c,/PERCUMA/);assert.match(c,/RM38\.00–48\.00/);
const e=await prepaidReviewMessage(d,link,true,async()=>({error:{message:'bad'}}));assert.match(e,/Semak harga dalam checkout/);assert.doesNotMatch(e,/RM20–25/);
console.log('PASS: mixed, fixed seller deal, quantity, free shipping, discount, unavailable price');
assert.match(a,/Anggaran total \(SPX\): RM46\.50–51\.50/);
assert.match(a,/Harga akhir mengikut pilihan proses dan courier\./);
for(const [delivery,delivery_fee,label,total] of [['jnt',5.9,'J&T','47.90–52.90'],['ninja',6.9,'Ninja Van','48.90–53.90']]){const m=await prepaidReviewMessage({...d,working_draft:{...d.working_draft,delivery,delivery_fee}},link,true,rpc);assert.ok(m.includes('Anggaran total ('+label+'): RM'+total));}
