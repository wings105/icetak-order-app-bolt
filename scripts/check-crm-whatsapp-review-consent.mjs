import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crmDesignReviewConsent } from '../supabase/inbox-functions/customer-review-inbox/crm-review-consent.ts';

const now=Date.parse('2026-12-19T08:20:00Z');
const verified={id:'identity',customer_id:'buyer',is_verified:true};
const chat={id:'wa-chat',customer_id:'buyer'};
const consent={evidence_message_id:'inbound-consent',confirmed_at:'2026-10-01T12:00:00Z',revoked_at:null};
const valid={id:'shop-chat',channel:'shopee',source:'shopee_session',usable:true};
function mock({ids=[verified],record=consent,bindings=[valid],owner='buyer',ambiguous=false,error=false}={}) {
  const filters=[];
  return { filters,
    from(table) {
      return {select(){return this},eq(key,value){filters.push([table,key,value]);return this},
        limit(){return {data:ids}},maybeSingle(){return table==='conversations'
          ? {data:{customer_id:owner}} : {data:record,error}}};
    },
    rpc(name,args) { filters.push([name,args.p_orders[0].reference]);return {data:{crm_review:{bindings,ambiguous}}}; },
  };
}
const query=(db,order='NEW-SHOPEE-ORDER',contact={phone:'60123456789'})=>crmDesignReviewConsent(db,chat,contact,order,now);

test('One verified CRM consent covers separately matched orders', async()=>{
  const db=mock();
  assert.equal(await query(db,'ORDER-ONE'),'granted');
  assert.equal(await query(db,'ORDER-TWO'),'granted');
  assert.ok(db.filters.some(i=>i[0]==='crm_whatsapp_design_review_consent'&&i[1]==='identity_id'&&i[2]==='identity'));
});
test('Exact WhatsApp order ID works without guessing by phone',async()=>{
  assert.equal(await query(mock({bindings:[{...valid,id:'wa-chat',source:'exact_order_id',channel:'whatsapp'}]}),'ORDER-WA',{bsuid:'VERIFIED'}),'granted');
});
test('Revoke overrides opt-in before order matching',async()=>{
  assert.equal(await query(mock({record:{...consent,revoked_at:'2026-11-01T12:00:00Z'},ambiguous:true})),'revoked');
});
test('Number only, missing evidence, future consent, wrong buyer or expired binding never grant',async()=>{
  for(const options of [{record:null},{record:{...consent,evidence_message_id:null}},{record:{...consent,confirmed_at:'2027-01-01'}},{ids:[{...verified,is_verified:false}]},{ids:[verified,{...verified,id:'other'}]},{owner:'other'},{ambiguous:true},{bindings:[{...valid,end_at:'2026-12-18'}]},{bindings:[{...valid,source:'phone_fallback',channel:'whatsapp',id:'wa-chat'}]}]) {
    assert.equal(await query(mock(options)),'none');
  }
});
test('CRM read failure stops processing rather than granting',async()=>{
  await assert.rejects(query(mock({error:true})),/REVIEW_CRM_PERMISSION_UNAVAILABLE/);
});
