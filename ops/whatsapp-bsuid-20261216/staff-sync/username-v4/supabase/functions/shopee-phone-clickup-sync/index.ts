import { WA_FIELD, bsuidValue, normalizedHandle, orderRef, fieldDecision, sameExistingNote, buildNote, handleLink } from '../_shared/wa-order-staff-sync.mjs';
const base=Deno.env.get("SUPABASE_URL")!, key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const dh={apikey:key,authorization:"Bearer "+key,"content-type":"application/json"};
const LIST="18375902",UID="1727468c-fd70-488d-a87f-cc727d5d22ae",ORD="a8996f77-fcf9-4804-84bb-89f97905473d",PHONE="1a42fde0-d52a-4911-827d-d89e7bd3b7bd",LINK="a335212d-dde1-4096-b6c0-4580498f1dee";
const INBOX="https://uujcqcsfghqkukaydruc.supabase.co/functions/v1/shopee-phone-capture-lookup";
function json(x:unknown,status=200){return new Response(JSON.stringify(x),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});}
async function req(url:string,opts:RequestInit={}){const r=await fetch(url,{...opts,signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error("http_"+r.status);const raw=await r.text();return raw?JSON.parse(raw):null;}
function db(path:string,opts:RequestInit={}){return req(base+"/rest/v1/"+path,{...opts,headers:{...dh,...opts.headers}});}
async function setting(k:string){return (await db("private_runtime_settings?select=setting_value&setting_key=eq."+k+"&limit=1"))[0]?.setting_value||"";}
function equal(a:string,b:string){if(!a||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
function field(t:any,id:string){return String(t.custom_fields?.find((f:any)=>f.id===id)?.value??"").trim();}
function open(t:any){return !t.archived&&!["closed","done"].includes(String(t.status?.type).toLowerCase())&&!["complete","completed","cancelled","canceled"].includes(String(t.status?.status).toLowerCase());}
function norm(s:string){const v=s.replace(/[^0-9]/g,"");return v.startsWith("0")?"6"+v:v;}
function normLink(s:string){try{const u=new URL(s);if(u.hostname==="wa.me"&&/^\/\d{8,15}\/?$/.test(u.pathname))return norm(u.pathname);if(u.hostname==="api.whatsapp.com"){const p=u.searchParams.get("phone")||"";if(/^\+?\d{8,15}$/.test(p))return norm(p);}}catch{}return "";}
function decision(t:any,n:string){const phone=field(t,PHONE),link=field(t,LINK);if((phone&&norm(phone)!==n)||(link&&normLink(link)!==n))return "conflict";return phone&&link?"already_synced":"update";}
function chunks<T>(xs:T[],n:number){const a:T[][]=[];for(let i=0;i<xs.length;i+=n)a.push(xs.slice(i,i+n));return a;}
async function log(status:string,summary:unknown){await db("shopee_phone_clickup_sync_runs",{method:"POST",body:JSON.stringify({status,summary})});}
Deno.serve(async req0=>{
 const stats={scanned:0,matched_orders:0,captured_matches:0,updated:0,already_synced:0,conflicts:0,identity_conflicts:0,errors:0,deferred:0, dry_run:false,wa_matches:0,wa_fields:0,wa_links:0,wa_notes:0,wa_conflicts:0,wa_uncertain:0,wa_errors:0,wa_deferred:0};
 try{
 if(req0.method!=="POST")return json({ok:false},405);
 const shared=await setting("admin_window_bridge_token");if(!equal(req0.headers.get("x-admin-window-token")||"",shared))return json({ok:false},401);
 const b=await req0.json().catch(()=>({}));stats.dry_run=b.dry_run===true;
 if(await setting("shopee_phone_capture_enabled")!=="true")return json({ok:true,disabled:true});
 const token=await setting("clickup_designer_api_token");if(!token)throw Error("clickup_not_configured");
 const cu=(path:string,opts:RequestInit={})=>req("https://api.clickup.com/api/v2/"+path,{...opts,headers:{authorization:token,"content-type":"application/json"}});
 const tasks:any[]=[];let ended=false;
 for(let page=0;page<30;page++){const x=await cu("list/"+LIST+"/task?archived=false&include_closed=false&subtasks=true&page="+page);
 if(!Array.isArray(x.tasks))throw Error("invalid_task_response");
 tasks.push(...x.tasks.filter(open));if(x.last_page===true||x.tasks.length<100){ended=true;break;}}
 if(!ended)throw Error("task_pagination_limit");
 stats.scanned=tasks.length;
 const taskRefs=tasks.map(t=>({t,ref:field(t,ORD).toUpperCase()})).filter(x=>/^[0-9]{6}[A-Z0-9]{6,14}$/.test(x.ref));
 const refs=[...new Set(taskRefs.map(x=>x.ref))];
 const orders=new Map<string,any>();
 for(const set of chunks(refs,80)){
 const rows=await db("marketplace_orders?select=order_sn,buyer_user_id,buyer_username,current_status,placed_at&provider=eq.shopee&shop_id=eq.188218638&order_sn=in.("+set.join(",")+")");
 for(const row of rows)orders.set(row.order_sn,row);}
 const matched=taskRefs.flatMap(({t,ref})=>{const o=orders.get(ref);if(!o||["CANCELLED","IN_CANCEL","COMPLETED"].includes(String(o.current_status).toUpperCase()))return [];const id=String(o.buyer_user_id??"");if(!/^\d{1,24}$/.test(id))return [];const f=field(t,UID);if(f&&f!==id&&f.toLowerCase()!==String(o.buyer_username??"").trim().toLowerCase()){stats.identity_conflicts++;return [];}return [{t,ref,id,placed:Date.parse(String(o.placed_at??"")),username:String(o.buyer_username??"").trim().toLowerCase()}];});
 stats.matched_orders=matched.length;
 const captured=new Map<string,string>();
 for(const set of chunks([...new Set(matched.map(x=>x.id))],100)){const result=await req(INBOX,{method:"POST",headers:{"content-type":"application/json","x-admin-window-token":shared},body:JSON.stringify({ids:set})});if(!result.ok||!Array.isArray(result.rows))throw Error("inbox_lookup_failed");for(const row of result.rows){if(/^\d{1,24}$/.test(row.buyer_user_id)&&/^601\d{8,9}$/.test(row.phone))captured.set(row.buyer_user_id,row.phone);}}
 const pending=matched.filter(x=>captured.has(x.id));stats.captured_matches=pending.length;
 for(const {t,ref,id,username} of pending){const n=captured.get(id)!;let state=decision(t,n);try{
 if(state==="update"&&!stats.dry_run){
 if(stats.updated>=30){stats.deferred++;continue;}
 const fresh=await cu("task/"+encodeURIComponent(t.id));if(!open(fresh)||String(fresh.list?.id)!==LIST||field(fresh,ORD).toUpperCase()!==ref||(field(fresh,UID)&&field(fresh,UID)!==id&&field(fresh,UID).toLowerCase()!==username)){stats.identity_conflicts++;continue;}
 state=decision(fresh,n);
 if(state==="update"){
 if(!field(fresh,PHONE))await cu("task/"+encodeURIComponent(t.id)+"/field/"+PHONE,{method:"POST",body:JSON.stringify({value:"+"+n})});
 if(!field(fresh,LINK))await cu("task/"+encodeURIComponent(t.id)+"/field/"+LINK,{method:"POST",body:JSON.stringify({value:"https://wa.me/"+n})});
 state="updated";}
 }
 if(state==="conflict")stats.conflicts++;else if(state==="already_synced")stats.already_synced++;else if(state==="updated")stats.updated++;
 if(!stats.dry_run)await db("shopee_phone_clickup_sync_tasks?on_conflict=task_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({task_id:String(t.id),order_sn:ref,state,updated_at:new Date().toISOString()})});
 }catch{stats.errors++;}
 }

 const cutoff=Date.parse(await setting("shopee_whatsapp_staff_sync_after"));
 if(Number.isFinite(cutoff)&&cutoff<=Date.now()){
   type Candidate={t:any;ref:string;id:string;username:string;placed:number};
   const unique=matched.filter((x)=>taskRefs.filter(z=>z.ref===x.ref).length===1&&x.placed>=cutoff
     && x.placed>=Date.now()-30*86400000
     && ["READY_TO_SHIP","PROCESSED"].includes(String(orders.get(x.ref)?.current_status??"").toUpperCase())
     && x.username!=="scommercetrading" && orderRef(x.ref));
   const freshTask=(x:Candidate,t:any)=>open(t)&&String(t.list?.id)===LIST&&field(t,ORD).toUpperCase()===x.ref
     && (!field(t,UID)||field(t,UID)===x.id||field(t,UID).toLowerCase()===x.username)
     && t.custom_fields?.some((f:any)=>f.id===WA_FIELD&&["short_text","text"].includes(f.type));
   for(const group of chunks(unique,10)){
     try {
       const remote=await req(INBOX,{method:"POST",headers:{"content-type":"application/json","x-admin-window-token":shared},
         body:JSON.stringify({action:"wa_staff_lookup",orders:group.map(x=>({ref:x.ref,buyer:x.id}))})});
       if(!remote.ok||!Array.isArray(remote.rows))throw Error("wa_lookup_failed");
       for(const x of group){
         const proofs=remote.rows.filter((p:any)=>p.ref===x.ref);
         if(proofs.length!==1)continue;
         const id=bsuidValue(proofs[0].bsuid),handle=normalizedHandle(proofs[0].handle);
         if(!id)continue;
         const usernameMode=x.placed>=Date.parse("2026-12-16T00:46:02Z")&&Boolean(handle);
         const link=usernameMode?handleLink(handle):"";
         const fieldValue=usernameMode?handle:id;
         stats.wa_matches++;
         if(stats.dry_run)continue;
         if(stats.wa_notes>=10){stats.wa_deferred++;continue;}
         try {
           const task="task/"+encodeURIComponent(x.t.id);
           const fresh=await cu(task);
           if(!freshTask(x,fresh))continue;
           const existing=field(fresh,WA_FIELD);
           const existingId=bsuidValue(existing);
           const existingLink=field(fresh,LINK);
           if(link&&(!fresh.custom_fields?.some((f:any)=>f.id===LINK&&f.type==="url")||
              (existingLink&&existingLink!==link))){
             stats.wa_conflicts++;continue;
           }
           if(existing&&existingId!==id&&(!handle||normalizedHandle(existing).toLowerCase()!==handle.toLowerCase())){
             stats.wa_conflicts++;continue;
           }
           const orderRows=await db("marketplace_orders?select=order_sn,buyer_user_id,buyer_username,current_status&provider=eq.shopee&shop_id=eq.188218638&order_sn=eq."+x.ref+"&limit=2");
           if(orderRows.length!==1||String(orderRows[0].buyer_user_id)!==x.id||
             !["READY_TO_SHIP","PROCESSED"].includes(String(orderRows[0].current_status??"").toUpperCase())||
             String(orderRows[0].buyer_username??"").trim().toLowerCase()==="scommercetrading")continue;
           // Where there is a verified handle, use the staff-facing username. Keep the BSUID
           // in Inbox; review resolves the exact order independently. Preserve existing CFs.
           if(fieldDecision(existing,id)==="fill"){
             await cu(task+"/field/"+WA_FIELD,{method:"POST",body:JSON.stringify({value:fieldValue})});
             const check=await cu(task);
             if(!freshTask(x,check)||field(check,WA_FIELD)!==fieldValue)throw Error("wa_cf_unverified");
             stats.wa_fields++;
           }
           if(link&&!existingLink){
             const check=await cu(task);
             if(!freshTask(x,check)||!check.custom_fields?.some((f:any)=>f.id===LINK&&f.type==="url")||
                (field(check,LINK)&&field(check,LINK)!==link)||
                (field(check,WA_FIELD)!==id&&normalizedHandle(field(check,WA_FIELD)).toLowerCase()!==handle.toLowerCase()))
               throw Error("wa_link_scope_changed");
             if(!field(check,LINK)){
               await cu(task+"/field/"+LINK,{method:"POST",body:JSON.stringify({value:link})});
               if(field(await cu(task),LINK)!==link)throw Error("wa_link_unverified");
               stats.wa_links++;
             }
           }
           const claimPath="shopee_wa_clickup_note_claims?task_id=eq."+encodeURIComponent(x.t.id)+"&order_sn=eq."+x.ref;
           const claims=await db(claimPath+"&select=state&limit=1");
           if(claims[0]?.state==="sent"||claims[0]?.state==="seen")continue;
           let at="",last="";
           const seen=[];
           for(let page=0;page<12;page++){
             const pageData=await cu(task+"/comment"+(at?"?start="+encodeURIComponent(at)+"&start_id="+encodeURIComponent(last):""));
             if(!Array.isArray(pageData.comments))throw Error("wa_comments_unavailable");
             seen.push(...pageData.comments);
             if(sameExistingNote(seen,x.ref,handle,link)||pageData.comments.length<25)break;
             const tail=pageData.comments.at(-1), next=String(tail?.id??"");
             if(!next||next===last||!tail?.date||page===11)throw Error("wa_comment_pagination_limit");
             at=String(tail.date);last=next;
           }
           if(sameExistingNote(seen,x.ref,handle,link)){
             if(claims.length)await db(claimPath,{method:"PATCH",body:JSON.stringify({state:"seen"})});
             else await db("shopee_wa_clickup_note_claims?on_conflict=task_id,order_sn",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify({task_id:String(x.t.id),order_sn:x.ref,state:"seen"})});
             continue;
           }
           if(claims.length){stats.wa_uncertain++;continue;}
           // Persistent claim is deliberately not re-used if delivery is uncertain.
           const claim=await db("shopee_wa_clickup_note_claims?on_conflict=task_id,order_sn",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify({task_id:String(x.t.id),order_sn:x.ref,state:"claimed"})});
           if(!Array.isArray(claim)||claim.length!==1)continue;
           const post=await cu(task+"/comment",{method:"POST",body:JSON.stringify({comment_text:buildNote(x.ref,handle,link),notify_all:false})});
           if(!post?.id)throw Error("wa_note_unverified");
           const confirm=await cu(task+"/comment");
           if(!Array.isArray(confirm.comments)||!confirm.comments.some((c:any)=>String(c.id)===String(post.id)&&sameExistingNote([c],x.ref,handle,link)))throw Error("wa_note_unverified");
           await db(claimPath,{method:"PATCH",body:JSON.stringify({state:"sent"})});
           stats.wa_notes++;
         }catch{stats.wa_errors++;}
       }
     }catch{stats.wa_errors++;}
   }
 }
 await log(stats.errors||stats.wa_errors?"partial":"ok",stats);return json({ok:true,...stats});
 }catch(e){try{await log("error",{...stats,error:e instanceof Error?e.message:"unknown"});}catch{}return json({ok:false,error:e instanceof Error?e.message:"failed",...stats},500);}
});