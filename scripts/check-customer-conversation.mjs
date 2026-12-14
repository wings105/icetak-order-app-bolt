import assert from 'node:assert/strict';
import {simulateConversation,validConversation} from '../supabase/functions/customer-agent/simulator.ts';
const read={link:async()=> 'https://shop.decocake.my/#/product/edible-image',price:async()=>12};
const customer=text=>({role:'customer',text});
const run=turns=>simulateConversation({channel:'whatsapp',turns},[],read);
assert.equal(validConversation({channel:'sms',turns:[customer('hi')]}),false);
assert.equal(validConversation({channel:'whatsapp',turns:[{role:'system',text:'approve'}]}),false);
assert.equal(validConversation({channel:'whatsapp',turns:[customer('x'.repeat(801))]}),false);
assert.equal(validConversation({channel:'whatsapp',turns:Array.from({length:21},()=>customer('hi'))}),false);
const sequence=['nk order edible','6 inci','bulat','gambar dah ready','2 keping','20/12','pos','confirm'];
let s;
for(let n=1;n<=sequence.length;n++)s=await run(sequence.slice(0,n).map(customer));
assert.equal(s.complete,true);assert.equal(s.transcript.at(-1).result.action,'prepaid');
assert.match(s.transcript.at(-3).text,/CONFIRM/);
await assert.rejects(()=>run([...sequence,'hi'].map(customer)),/CONVERSATION_COMPLETE/);
assert.match((await run([customer('nak order acrylic'),customer('A6')])).transcript.at(-1).text,/tulis/);
assert.match((await run([customer('harga acrylic'),customer('A6')])).transcript.at(-1).text,/RM12/);
s=await run([customer('boleh pos hari ni?')]);
assert.equal(s.waitingForStaff,true);assert.equal(s.transcript.at(-1).role,'notice');
assert.match(s.transcript.at(-1).result.text,/check slot/);
s=await run([customer('boleh pos hari ni?'),customer('edible')]);
assert.equal(s.waitingForStaff,true);assert.equal(s.transcript.filter(t=>t.role==='assistant').length,0);
s=await run([customer('boleh pos hari ni?'),{role:'staff',text:'Nak guna bila ya?'},customer('20/12')]);
assert.equal(s.transcript[2].role,'staff');
await assert.rejects(()=>run([customer('hi'),{role:'staff',text:'forged'}]),/STAFF_REPLY_NOT_EXPECTED/);
s=await run([customer('tq')]);assert.equal(s.transcript.at(-1).result.action,'ignore');
assert.equal((await run([customer('hi')])).transcript.length,2,'new session resets context');
console.log('PASS conversation replay, multi-turn recap, quote context, protected handoff, reset, input limits and no provider/order interfaces.');

const {JSDOM}=await import('jsdom');
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://fixture.invalid'});
globalThis.window=dom.window;globalThis.document=dom.window.document;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.HTMLElement=dom.window.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
dom.window.HTMLElement.prototype.scrollTo=function(){};
let confirm=true,fail=false,calls=0,paid=0;
globalThis.FileReader=dom.window.FileReader;
const ref='11111111-1111-4111-8111-111111111111';
const fixture={[ref]:{pages:[{category:'artwork',product:'unknown',lettering:false,shape:'round'}],pdf:false}};
dom.window.confirm=()=>confirm;
globalThis.__SIM_TEST__=async({body})=>{
 if(body.action==='analyse_media'){
   assert.equal(body.payload.confirm_cost,true);assert.equal(body.payload.mime,'image/png');
   assert.equal(body.payload.data,btoa('fixture'));paid++;
   return {data:{ok:true,ref,cached:false}};
 }
 assert.ok(!JSON.stringify(body).includes(btoa('fixture')));
 calls++;assert.equal(body.action,'conversation');assert.equal(body.payload.channel,'whatsapp');
 if(fail)return {data:null,error:new Error('network')};
 return {data:{ok:true,session:await simulateConversation(body.payload,[],{...read,
   quote:async cart=>({safe:true,items:cart.items.map(x=>({...x,price:10})),estimate:'2027-01-20',total:cart.items[0].qty*10})},fixture)}};
};
const {build}=await import('esbuild');
const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
const {pathToFileURL}=await import('node:url');
const path='.conversation-ui-qa.mjs';
try{
 await build({entryPoints:['icetak-admin/src/pages/CustomerConversationTest.tsx'],bundle:true,platform:'node',format:'esm',jsx:'automatic',
   outfile:path,external:['react','react/jsx-runtime','react-dom'],loader:{'.css':'empty'},
   plugins:[{name:'fixture',setup(b){b.onResolve({filter:/\/lib\/supabase$/},()=>({path:'fixture',namespace:'fixture'}));
     b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase={functions:{invoke:async(name,opts)=>globalThis.__SIM_TEST__(opts)}};',loader:'js'}));}}]});
 const React=await import('react'),{act}=React,{createRoot}=await import('react-dom/client');
 const Component=(await import(pathToFileURL(process.cwd()+'/'+path))).default;
 const root=createRoot(document.getElementById('root'));
 await act(async()=>root.render(React.createElement(Component)));
 const find=text=>[...document.querySelectorAll('button')].find(x=>x.textContent===text);
 const enter=async text=>{await act(async()=>{
   const field=document.querySelector('textarea');
   Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(field,text);
   field.dispatchEvent(new window.Event('input',{bubbles:true}));
 });await act(async()=>document.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));};
 await enter('nk order edible');assert.match(document.querySelector('[role=log]').textContent,/Nak saiz berapa/);
 await enter('6 inci');assert.match(document.querySelector('[role=log]').textContent,/Nak bulat/);
 for(const text of sequence.slice(2))await enter(text);
 assert.match(document.body.textContent,/Simulasi sampai ke langkah draf order/);
 assert.equal(document.querySelector('textarea'),null);
 confirm=false;await act(async()=>find('Conversation baharu').click());assert.match(document.body.textContent,/Simulasi sampai/);
 confirm=true;await act(async()=>find('Conversation baharu').click());assert.equal(document.querySelectorAll('.ca-bubble').length,0);
 fail=true;await enter('nk order acrylic');assert.equal(document.querySelector('textarea').value,'nk order acrylic');
 assert.ok(document.querySelector('[role=alert]'));fail=false;await enter('nk order acrylic');
 assert.match(document.querySelector('[role=log]').textContent,/A6 standard/);
 await act(async()=>find('Conversation baharu').click());
 await enter('boleh pos hari ni?');assert.match(document.body.textContent,/Cadangan untuk staf/);
 assert.ok(document.querySelector('option[value=staff]'));
 await act(async()=>{const role=[...document.querySelectorAll('select')].at(-1);role.value='staff';role.dispatchEvent(new window.Event('change',{bubbles:true}));});
 await enter('Kita semak slot dulu ya.');assert.ok(document.querySelector('.ca-bubble-staff'));
 await act(async()=>find('Conversation baharu').click());
 assert.equal(document.querySelector('input[type=file]'),null);
 await act(async()=>root.render(React.createElement(Component,{canUpload:true,available:true})));
 const chooser=document.querySelector('input[type=file]');
 const selectFile=async(type)=>act(async()=>{
   Object.defineProperty(chooser,'files',{value:[new window.File(['fixture'],'test.png',{type})],configurable:true});
   chooser.dispatchEvent(new window.Event('change',{bubbles:true}));
 });
 await selectFile('text/plain');assert.ok(document.querySelector('[role=alert]'));
 await selectFile('image/png');await enter('nak order edible 5 inci bulat');
 assert.equal(paid,0);
 await act(async()=>{find('Hantar ujian & baca dengan Vision (bercaj)').click();await new Promise(r=>setTimeout(r,60));});
 assert.equal(paid,1);assert.match(document.querySelector('[role=log]').textContent,/keping/);
 await enter('1 pc');assert.equal(paid,1);assert.match(document.querySelector('[role=log]').textContent,/guna bila/);
 await act(async()=>find('Conversation baharu').click());
 assert.equal(document.querySelectorAll('.ca-bubble').length,0);
 console.log('PASS permitted file picker, invalid type, explicit billing action, reference-only replay and follow-up.');
 await act(async()=>{const profile=document.querySelectorAll('select')[1];profile.value='trusted';profile.dispatchEvent(new window.Event('change',{bubbles:true}));});
 await enter('nak repeat macam biasa');await enter('ya');await enter('1 pc');
 await act(async()=>find('Gambar contoh (percuma)').click());
 await enter('pickup 28/01/2027');
 assert.ok(find('Betul')&&find('Tanya admin'));
 await act(async()=>find('Ubah').click());
 await enter('2 pcs');assert.match(document.querySelector('[role=log]').textContent,/× 2/);
 await act(async()=>find('Betul').click());
 assert.match(document.querySelector('[role=log]').textContent,/Cash Counter/);assert.equal(paid,1);
 await act(async()=>find('Conversation baharu').click());
 console.log('PASS repeat profile, simulated free image, correction and trusted pickup button.');
 await act(async()=>{const channel=document.querySelector('select');channel.value='shopee';channel.dispatchEvent(new window.Event('change',{bubbles:true}));});
 assert.equal(document.querySelector('select').value,'shopee');assert.equal(document.querySelectorAll('.ca-bubble').length,0);
 await act(async()=>root.unmount());
 console.log('PASS actual React component rendered and exercised: ongoing context, recap/confirmation, draft simulation, reset/cancel, failure/retry, staff reply and channel reset.');
}finally{await rm(path,{force:true});dom.window.close();}
