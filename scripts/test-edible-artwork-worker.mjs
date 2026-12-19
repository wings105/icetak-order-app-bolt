import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
Date.now=()=>Date.parse('2026-12-20T04:00:00Z')
const s=stripTypeScriptTypes(fs.readFileSync('supabase/functions/edible-artwork-followup/index.ts','utf8'))
const code=s.slice(s.indexOf('function assertTask'),s.indexOf('const base=Deno'))
for(const test of ['ok','image','pending','unknown','duplicate','staff','manual','mismatch','disabled','early','wafer','old','note','provider','recheck','incomplete']){
 const scope={recheck:test==='recheck',provider:'shopee',target:{profile:test==='wafer'?'wafer':'edible',quantity:1,purchased_size:'s'},single_item_scope:true,order_no:'N',buyer_user_id:'B',order_id:'id',placed_at:new Date(Date.now()-(test==='early'?1:test==='old'?90000000:999999)).toISOString(),note_unverified:test==='note'}
 const f={id:'01cec4ef-a30b-443d-a43a-9ab09835b78c',value:test==='manual'?'f':null,type_config:{options:[{id:'f',name:'follow up1'}]}}
 const task={id:'t',list:{id:'18375902'},status:{status:'design edible image'},custom_fields:[{name:'confirmed',value:test==='staff'},{name:'ORDER ID / customer name',value:'N'},f]}
 let sends=0,writes=0
 const d={clickup:async(t,p,m)=>{if(m){writes++;f.value='f'}return task},db:async p=>p.startsWith('private')?[{setting_value:String(test!=='disabled')}]:p.startsWith('marketplace_order_items')?[{variation_name:'s',quantity:1,provider_item_id:1}]:p.includes('shop_id=eq')?(test==='duplicate'?[{},{}]:[{id:'id'}]):[{shop_id:'x',buyer_user_id:'B',order_sn:'N',current_status:'READY_TO_SHIP'}]}
 const fetch=async(u,o)=>({ok:true,json:async()=>JSON.parse(o.body).action==='inspect'?{available:test!=='provider',revision:'x',order_sn:test==='mismatch'?'Z':'N',buyer_user_id:'B'}:(sends++,{ok:true,delivery:{state:test==='unknown'?'unknown':'sent',provider_message_id:test==='incomplete'?null:'m',sent_at:new Date().toISOString()}})})
 const ctx=async()=>({channels:{whatsapp:'matched'},messages:[{channel:'whatsapp',message_type:test==='image'?'image':'text',direction:'inbound',text_content:'salam',media_status:test==='pending'?'pending':''}]})
 const fn=Function('printRules','fetch','loadPrintContext','enc','cf','text','norm','checked','aiCheckOption',code+';return requestEdible')(()=>({flags:[],selected:[],missing:['Artwork atau gambar rujukan yang dipadankan']}),fetch,ctx,encodeURIComponent,(t,n)=>t.custom_fields.find(x=>x.name===n),v=>v||'',v=>v.toLowerCase(),Boolean,'ai')
 await fn(scope,task,'','',d)
 assert.equal(sends,Number(['ok','unknown','incomplete'].includes(test)),test);assert.equal(writes,Number(test==='ok'),test)
}
console.log('16 passed')