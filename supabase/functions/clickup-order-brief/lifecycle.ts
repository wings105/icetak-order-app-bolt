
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
export function purchasedReview(value:unknown):boolean{
 const s=String(value??"").toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();
 if(/\b(?:no|without|skip|tak perlu|tidak perlu|tanpa)\s+(?:customer\s+)?review\b/.test(s))return false;
 return /\b(?:edit\s*(?:&|and|\+)\s*review|need(?:s)?\s+review|with\s+review|review\s+required|customer\s+review|review\s+customer|perlu\s+review)\b/.test(s)||s==="review";
}
export async function tickReviewRequired(clickup:(token:string,path:string,method?:string,body?:unknown)=>Promise<any>,token:string,id:string,initial:string,commentId:string|null,required:boolean):Promise<void>{
 if(!required)return;
 if(!commentId)throw Error("COMMENT_UNCERTAIN");
 const task=await clickup(token,"task/"+encodeURIComponent(id));
 if(String(task.id)!==id||String(task.list?.id)!=="18375902"||String(task.status?.status||"").trim().toLowerCase()!==initial.trim().toLowerCase())throw Error("CLICKUP_REVIEW_TASK_CHANGED");
 const field=(task.custom_fields||[]).find((f:Data)=>f.id===REVIEW_REQUIRED_ID);
 if(!field||field.type!=="checkbox")throw Error("CLICKUP_REVIEW_REQUIRED_FIELD_UNAVAILABLE");
 if([true,"true",1,"1"].includes(field.value))return;
 await clickup(token,"task/"+encodeURIComponent(id)+"/field/"+REVIEW_REQUIRED_ID,"POST",{value:true});
}
