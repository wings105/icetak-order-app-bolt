import {stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const src=stripTypeScriptTypes(readFileSync('supabase/functions/autobrief-wa-link/index.ts','utf8'))
const {format,phoneLink}=Function(src.slice(0,src.indexOf('const base='))+';return {format,phoneLink}')()
for(const profile of ['glossy','edible','wafer','acrylic']){
 const job={profile,order_reference:'ABC',task_id:'abc',comment_id:1}
 const task={id:'abc',list:{id:'18375902'},creator:{id:9},custom_fields:[{name:'phone',value:'012-345 6789'},{name:'ORDER ID / customer name',value:'ABC'}]}
 const prefix=profile==='glossy'?'':profile==='acrylic'?'-Acrylic':'-EdibleWafer'
 const raw='[iCetak-AutoBrief'+prefix+':abc]\nOrder ID: ABC\nchat whatsapp: ❌ (tiada chat)\nchat shopeechat: ✅'
 const c={id:1,user:{id:9},comment:[{text:raw},{text:' more',attributes:{bold:true}}]}
 const r=format(job,task,c)
 assert.equal(r.url,'https://wa.me/60123456789')
 assert.equal(r.comment.map(x=>x.text).join(''),raw.replace('chat)\n','chat) '+r.url+'\n')+' more')
 assert.equal(r.comment.at(-1).attributes.bold,true)
 assert.equal(format(job,task,{...c,comment:r.comment}).state,'existing')
 assert.equal(format({...job,order_reference:'XYZ'},task,c).state,'unverified')
}
for(const val of ['012***123','+600123456789','0','+60','0123456789 / 0123456789',''])assert.equal(phoneLink(val),'')
assert.equal(phoneLink('+60 11-2345 6789'),'https://wa.me/601123456789')
console.log('27 passed')