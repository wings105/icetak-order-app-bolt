import {test} from "node:test";
import assert from "node:assert/strict";
import {prepaidReviewMessage} from "./review-message.mjs";
const i={k:"edible",qty:20,size:"4 inch",style:"Round / Bulat",title:"Edible Image",price:6};
const w={items:[i],delivery:"spx",free_shipping:true,delivery_fee:0,price_adjustments:{custom_addon:25,custom_addon_reason:"Caj potong (5 helai × RM5.00)"}};
const build=async (draft,total)=>prepaidReviewMessage({working_draft:draft,draft_total:total},"TEST",false);
test("customer sees one cutting charge, no reference or admin notes",async()=>{
 const s=await build({...w,admin_remark:"private"},145);
 assert.match(s,/RM120/);assert.match(s,/Caj potong RM25.00/);assert.match(s,/PERCUMA/);assert.match(s,/RM145.00/);
 assert.equal(s.match(/RM25/g).length,1);assert.doesNotMatch(s,/private|× RM5/);
});
test("ordinary prices do not acquire a charge",async()=>{
 assert.doesNotMatch(await build({...w,price_adjustments:{}},120),/Caj/);
});
test("other add-ons keep a generic label",async()=>{
 const s=await build({...w,price_adjustments:{custom_addon:5,custom_addon_reason:'private'}},125);
 assert.match(s,/Caj tambahan RM5.00/);assert.doesNotMatch(s,/private/);
});
