import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clickupCreateBody } from './create-body.ts';
import { taskFields, NOTICE_FIELD_ID, REVIEW_WA_OPTION_ID, REVIEW_REQUIRED_FIELD_ID, RM_FIELD_ID, JOB_FIELD_ID } from './task-fields.ts';
const urgentId='5dbdaf3f-c1f8-4ab2-b582-4f603ed00e98';
const setId='fixture-set-field';
for(const [review,itemReview,urgent] of [[true,false,false],[false,true,false],[undefined,true,false],[false,false,true],[true,true,true],[undefined,false,false]]) {
 test(`component=${review}, item=${itemReview}, express=${urgent}`,async()=>{
  const component={id:'component-1',order_item_id:'item-1',component_type:'edible',review_required:review,order_items:{review_required:itemReview,price:12,qty:1},set_index:1};
  const sibling={id:'component-2',order_item_id:'item-2'};
  const all=[component,sibling];
  const before=structuredClone(all);
  const fields=taskFields(component,all,{field_id:setId,options:{'1':'set1'}},urgent);
  assert.deepEqual(all,before);
  const need=(review??itemReview)===true;
  const c={...component,review_required:need,quantity:1,size:'4 inch',style:'Bulat',webapp_component_id:'component-1',webapp_order_id:'order-1',initial_clickup_status:'design edible image',custom_fields:fields.custom_fields};
  const b=await clickupCreateBody({order:{source:'draft_engine',order_no:'IC-TEST',delivery_method:'pickup',date_needed:'2026-12-15'},components:[c]});
  assert.equal(b.status,'design edible image');
  assert.equal(b.notify_all,false);
  assert.deepEqual(b.custom_fields.filter(x=>x.id===NOTICE_FIELD_ID).map(x=>x.value),[urgent?[REVIEW_WA_OPTION_ID,urgentId]:[REVIEW_WA_OPTION_ID]]);
  assert.deepEqual(b.custom_fields.filter(x=>x.id===REVIEW_REQUIRED_FIELD_ID).map(x=>x.value),need?[true]:[]);
  assert.equal(b.custom_fields.find(f=>f.id===RM_FIELD_ID)?.value,12);
  assert.equal(b.custom_fields.find(f=>f.id===JOB_FIELD_ID)?.value.length,1);
  assert.deepEqual(b.custom_fields.find(f=>f.id===setId)?.value,['set1']);
 });
}
