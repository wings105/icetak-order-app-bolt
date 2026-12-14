import { createRoot } from 'react-dom/client';
import { createElement } from 'react';
import '../src/index.css';
const calls: unknown[]=[];
const env=globalThis as typeof globalThis & { __ICETAK_SUPABASE__?: unknown; qaCalls?:unknown[] };
env.qaCalls=calls;
env.__ICETAK_SUPABASE__={functions:{invoke:async (_route:string,{body}:{body:{action:string;operation:string}})=>{
 calls.push(body);
 if(body.action==='addon_context')return {data:{parent:{order_no:'IC260101-0001',date_need:'2026-12-24',delivery:'spx',can_combine:true,customer:{name:'Synthetic Checkout',phone:'60129999999',addressLine1:'1 Jalan Ujian',postcode:'16000',city:'Test City',state:'Kelantan'}}}};
 if(body.action==='addon_bank_lookup')return {data:{payment:{transaction_id:'test-exact',amount:20,paid_at:'2026-12-14T10:00:00Z',sender_name:'Synthetic Payer'}}};
 return {data:body.operation==='confirm_qrpay'?{success:true,order_no:'IC260101-0002'}:{success:true,draft_id:'synthetic-id',customer_link:'https://shop.decocake.my/order-review?token=synthetic'}};
}}};
const {default:CreateOrder}=await import('../src/pages/CreateOrder');
const fromBank=location.search.includes('bank=1');
createRoot(document.querySelector('#test')!).render(createElement(CreateOrder,{
 permissions:['create_order','verify_payments'],
 addonParent:fromBank?'':'IC260101-0001',
 addonPaymentMode:fromBank,
 linkedPayment:fromBank?{transactionId:'test-exact',amount:20,phone:'',customerName:'',paidAt:''}:null,
}));
