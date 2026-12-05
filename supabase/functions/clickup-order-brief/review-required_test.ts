import {purchasedReview, tickReviewRequired, REVIEW_REQUIRED_ID} from "./lifecycle.ts";

function assert(condition:unknown,message:string){if(!condition)throw Error(message);}
Deno.test("explicit review variants, not no-review variants",()=>{
 for(const v of ["Edit & Review","Need Review","A6 / Edit & Review","Review","with review"])assert(purchasedReview(v),v);
 for(const v of ["No Review","Edit & No Review","Print only","A6","Without Review","Tak perlu review",""])assert(!purchasedReview(v),v);
});
Deno.test("checkbox write requires successful comment and exact current task",async()=>{
 const writes:unknown[]=[];
 let value:unknown;
 let status="acrylic";
 const api=async(_token:string,path:string,method="GET",body?:unknown)=>{
  if(method==="GET")return {id:"test1",list:{id:"18375902"},status:{status},custom_fields:[{id:REVIEW_REQUIRED_ID,type:"checkbox",value}]};
  writes.push({path,body});value=true;return {};
 };
 await tickReviewRequired(api,"mock","test1","acrylic",null,false);
 assert(writes.length===0,"no review must not write");
 let blocked=false;
 try{await tickReviewRequired(api,"mock","test1","acrylic",null,true);}catch{blocked=true;}
 assert(blocked&&writes.length===0,"missing comment must block");
 await tickReviewRequired(api,"mock","test1","acrylic","comment1",true);
 assert(writes.length===1,"required review must write once");
 assert(JSON.stringify(writes[0])===JSON.stringify({path:"task/test1/field/"+REVIEW_REQUIRED_ID,body:{value:true}}),"exact field/value");
 await tickReviewRequired(api,"mock","test1","acrylic","comment1",true);
 assert(writes.length===1,"retry must not duplicate write");
 status="printing";value=false;blocked=false;
 try{await tickReviewRequired(api,"mock","test1","acrylic","comment1",true);}catch{blocked=true;}
 assert(blocked&&writes.length===1,"changed task must not write");
});
