
type Data=Record<string,any>;
export function briefAction(route:Data|undefined,currentStatus:string,previous:Data={},now=Date.now()):string{
 if(!route)return "NO_CREATION_EVIDENCE";
 if(!["glossy","acrylic","edible","wafer"].includes(route.profile))return "RULE_NOT_CONFIGURED";
 if(route.confirmed_at||previous.confirmed===true)return "OBSERVE_CUSTOMER_ONLY";
 if(now-Date.parse(route.task_created_at)<15*60*1000)return "WAIT_15_MINUTES";
 if(String(currentStatus||"").trim().toLowerCase()!==route.initial_status)return "LEFT_INITIAL_STATUS";
 return "INITIAL_BRIEF";
}
export function newCustomerMessages(messages:Data[],seen:string[],confirmedAt:string):Data[]{
 const known=new Set(seen.map(String)),after=Date.parse(confirmedAt);
 if(!Number.isFinite(after))return [];
 return messages.filter(m=>m.direction==="inbound"&&!m.is_history&&m.id&&!known.has(String(m.id))
  &&Date.parse(m.sent_at||m.created_at)>after)
  .sort((a,b)=>Date.parse(a.sent_at||a.created_at)-Date.parse(b.sent_at||b.created_at));
}



// KB-AB-001: customer approval requirement is separate from internal QC.
export const REVIEW_REQUIRED_ID="1c84a9f1-64fd-4d6d-b2fb-b4677c151015";
export const PRODUCTION_STAGE_ID="01cec4ef-a30b-443d-a43a-9ab09835b78c";
const editAndReview=/\bedit\s*(?:&|and|\+)\s*review\b/i;
const normalizeReviewText=(value:unknown)=>String(value??"").toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();
export function reviewSignal(value:unknown):"yes"|"no"|"unknown"{
 const s=normalizeReviewText(value);
 const neg=/\b(?:no|without|skip|tak perlu|tidak perlu|tanpa|x perlu|tak nak|tak payah)\s+(?:customer\s+)?(?:review|preview|approval|semak(?:an)?|tengok|tgk)\b/g;
 const no=!!s.match(neg)||/\b(?:print|cetak)\s*only\b|\b(?:terus|straight)\s*(?:print|cetak|cut|potong)\b/.test(s);
 const positive=s.replace(neg,"");
 const yes=/\b(?:urgent\s*(?:&|and|\+)\s*review|review\s*\(\s*not\s+urgent\s*\)|edit\s*(?:&|and|\+)\s*review|need(?:s)?\s+review|with\s+review|review\s+required|customer\s+review|review\s+customer|perlu\s+review|wajib\s+review|review\s*\(\s*pre\s*order\s*\))\b/.test(positive)||/^(?:review|preview)$/.test(positive.trim());
 return no&&yes?"unknown":yes?"yes":no?"no":"unknown";
}
export function purchasedReview(value:unknown):boolean{return reviewSignal(value)==="yes";}
export function requestsCustomerPreview(value:unknown):boolean{
 const s=String(value??"").toLowerCase().replace(/\s+/g," ").trim();
 if(!s||reviewSignal(s)==="no")return false;
 return reviewSignal(s)==="yes"||
 /(?:nak|nk|mahu|mau|boleh|blh|minta|request|can i)\s+(?:tgk|tengok|lihat|view|check|review|semak|see)\s+(?:dulu\s+|dlu\s+)?(?:design|desain|preview|hasil|rupa|artwork|yang\s+siap|yg\s+siap|dulu|dlu|sebelum\s+(?:print|cetak|potong|laser))/i.test(s)||
 /(?:dah|sudah|dh)\s+siap.{0,130}(?:send|hantar|bagi|tunjuk).{0,130}(?:saya|sy|aku|nak|tgk|tengok|review|semak)/i.test(s)||
 /(?:hantar|send|bagi|tunjuk|show)\s+(?:design|preview|artwork|gambar\s+(?:design|siap)).{0,90}(?:dulu|dlu|sebelum\s+(?:print|cetak|potong|laser)|for\s+(?:review|approval|checking))/i.test(s)||
 /(?:review|semak|tengok|tgk|approve|confirm)\s+(?:design|preview|artwork)?\s*(?:dulu|dlu|sebelum|before)\b/i.test(s);
}
export function customerReviewDecision(input:{required?:boolean;variation?:unknown;packageSku?:unknown;title?:unknown;note?:unknown;messages?:unknown[];aiRequested?:boolean;existing?:boolean}):{required:boolean;reason:string}{
 if(input.existing===true)return {required:true,reason:"Existing Review Required"};
 if(input.required===true)return {required:true,reason:"Order item requires review"};
 if(requestsCustomerPreview(input.note))return {required:true,reason:"Checkout note requests preview"};
 if((input.messages||[]).some(requestsCustomerPreview))return {required:true,reason:"Customer chat requests preview"};
 if(input.aiRequested===true)return {required:true,reason:"AutoBrief customer review analysis"};
 const title=reviewSignal(input.title);
 // A dedicated Edit & Review listing can reuse a legacy No Review size SKU.
 if(title==="yes"&&editAndReview.test(normalizeReviewText(input.title))){
  return {required:true,reason:"Purchased Edit & Review product requires review"};
 }
 const sku=reviewSignal(input.packageSku);
 const variation=sku!=="unknown"?sku:reviewSignal(input.variation);
 if(variation==="yes")return {required:true,reason:"Purchased variation requires review"};
 if(variation==="no")return {required:false,reason:"Purchased variation does not require review"};
 if(title==="yes")return {required:true,reason:"Product title requires review"};
 if(title==="no")return {required:false,reason:"Product title does not require review"};
 return {required:false,reason:"No explicit customer-review evidence; not printing approval"};
}
export function hasReviewRequired(task:Data):boolean{
 return [true,"true",1,"1"].includes((task.custom_fields||[]).find((f:Data)=>f.id===REVIEW_REQUIRED_ID)?.value);
}
export async function tickReviewRequired(clickup:(token:string,path:string,method?:string,body?:unknown)=>Promise<any>,token:string,id:string,initial:string,commentId:string|null,required:boolean):Promise<void>{
 if(!required)return;
 if(!commentId)throw Error("COMMENT_UNCERTAIN");
 const task=await clickup(token,"task/"+encodeURIComponent(id));
 if(String(task.id)!==id||task.archived||String(task.list?.id)!=="18375902"||String(task.status?.status||"").trim().toLowerCase()!==initial.trim().toLowerCase())throw Error("CLICKUP_REVIEW_TASK_CHANGED");
 const field=(task.custom_fields||[]).find((f:Data)=>f.id===REVIEW_REQUIRED_ID);
 if(!field||field.type!=="checkbox")throw Error("CLICKUP_REVIEW_REQUIRED_FIELD_UNAVAILABLE");
 if([true,"true",1,"1"].includes(field.value))return;
 await clickup(token,"task/"+encodeURIComponent(id)+"/field/"+REVIEW_REQUIRED_ID,"POST",{value:true});
 const fresh=await clickup(token,"task/"+encodeURIComponent(id));
 if(!hasReviewRequired(fresh))throw Error("CLICKUP_REVIEW_REQUIRED_VERIFY_FAILED");
}
