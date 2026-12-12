import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ordinarySpellingPlan,approvedOrdinarySpelling,verifyOrdinarySpelling} from '../supabase/functions/clickup-order-brief/ordinary-spelling.ts';
globalThis.Deno={env:{get:()=> 'synthetic'}};
const digest=async text=>createHash('sha256').update(text).digest('hex');
const input=(before,after)=>({sku:'CN1001',note:before,messages:[],analysis:{wording:after,wording_sources:[{id:'buyer_note',text:before}]}});
const ok={approved:true,confidence:98,ordinary_words_only:true,protected_text_unchanged:true,reason:'Unambiguous ordinary word spelling only'};
const originalFetch=globalThis.fetch;
let calls=0,reply=ok;
globalThis.fetch=async(_url,opts)=>{
 calls++;
 const b=JSON.parse(opts.body);
 assert.equal(JSON.parse(b.input[0].content[0].text).purpose,'ordinary_spelling_verification');
 assert.match(b.instructions,/Never approve correction of a personal name/);
 return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(reply)}]}]});
};
for(const [before,after] of [['HAPPY BIRYHDAY SAMPLE 6','Happy Birthday SAMPLE 6'],['Selmat Bertunang SAMPLE','Selamat Bertunang SAMPLE'],['Happy Aniversarry SAMPLE','Happy Anniversary SAMPLE']]){
 const i=input(before,after),receipt=await verifyOrdinarySpelling(i,{digest});
 assert.equal(receipt.ok,true);
 assert.equal(approvedOrdinarySpelling(receipt,before,after),true);
 assert.equal(approvedOrdinarySpelling(receipt,before,after.replace('SAMPLE','OTHER')),false);
 const n=calls;
 i.analysis.ordinary_spelling=receipt;
 assert.deepEqual(await verifyOrdinarySpelling(i,{digest}),receipt);
 assert.equal(calls,n,'successful checks reuse exact current input');
 i.note+=' Customer now says something else';
 await verifyOrdinarySpelling(i,{digest});
 assert.equal(calls,n+1,'changed context invalidates receipt');
}
for(const [before,after] of [['SAMPLE 6','SAMPLE 7'],['SAMPLE 12.12.2026','SAMPLE 12.12.2027'],['SAMPLE','Happy Birthday SAMPLE'],['SAMPLE & CHILD','SAMPLE + CHILD']])assert.equal(ordinarySpellingPlan(input(before,after).analysis),null);
// Personal-name edits must be independently rejected even for nearby spellings.
reply={...ok,approved:false,protected_text_unchanged:false,reason:'SAFIYA is a personal name; preserve original spelling'};
const names=input('Happy Biryhday SAFIYA 6','Happy Birthday SAFIYAH 6');
const rejected=await verifyOrdinarySpelling(names,{digest});
assert.equal(rejected.ok,false);
assert.equal(approvedOrdinarySpelling(rejected,'Happy Biryhday SAFIYA 6',names.analysis.wording),false);
reply={...ok,confidence:89};
assert.equal((await verifyOrdinarySpelling(input('Hapy SAMPLE','Happy SAMPLE'),{digest})).ok,false);
globalThis.fetch=async()=>{throw Error('offline')};
assert.equal((await verifyOrdinarySpelling(input('Hapy SAMPLE','Happy SAMPLE'),{digest})).ok,false);
globalThis.fetch=originalFetch;
console.log('PASS ordinary spelling in multiple languages, no typo list, cached verification, context invalidation, name rejection, numbers/dates/symbols/additions protected, low confidence and provider failure');
