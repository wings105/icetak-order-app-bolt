import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editRequestCopy, decisionCopy } from '../supabase/inbox-functions/customer-review-inbox/decision-copy.ts';
import { askForEdit, beginEdit, editBatch, editIntent, editStep, editSummary, resolveEdit } from '../supabase/functions/customer-design-review/edit-flow.ts';

const item = {orderId:'DEMO-018', item:'Acrylic cake topper A6 Standard · Gold', channel:'whatsapp'};
const start = Date.parse('2030-12-17T06:30:00Z');
const msg = (id, text, ms, extra = {}) => ({ id, text, timestamp:new Date(start+ms).toISOString(), ...extra });
const button = msg('b','Minta ubah',0,{button:'current:revise', reply_to:'preview'});
const name = msg('n','Tolong tukar nama ke Amirah',480000);
const date = msg('d','tarikh 20.12.2026',485000);
const font = msg('f','ikut font gambar ni',494000);
const image = msg('i','',536000,{type:'image'});
const changes = [
  {message_id:'n',kind:'name',quote:'Amirah'},
  {message_id:'d',kind:'date',quote:'20.12.2026'},
  {message_id:'f',kind:'font_reference',quote:'ikut font gambar ni'},
];
const messages = [button,name,date,font,image];
const ids = messages.map(m => m.id);
function session() {
  const state = beginEdit(() => crypto.randomUUID());
  state.examined.push(button.id);
  return state;
}

test('only a matching button or an unambiguous standalone request starts a question', () => {
  const valid = (m,unique=true) => editIntent(m,'current',['preview'],unique);
  assert.ok(valid(button,false));
  assert.ok(!valid({...button,reply_to:'old'}));
  assert.ok(!valid({...button,button:'old:revise'}));
  assert.ok(!valid({...button,reply_to:null}));
  assert.ok(!valid(name));
  assert.ok(valid(msg('r','Boleh edit ke?',0)));
  assert.ok(!valid(msg('r','Boleh edit ke?',0),false));
  assert.ok(!valid({...image,text:'Minta ubah'}));
});

test('no details triggers one immediate question, then one reminder at 15 minutes', async () => {
  const flow = session(), sent = [];
  let now = start;
  const io = { now:()=>now, stillCurrent:async()=>true, persist:async()=>{},
    send:async(kind,key)=>{sent.push([kind,key]); return kind+'-receipt';} };
  assert.equal(editStep(flow,[button],now).action,'prompt');
  await askForEdit(flow,'prompt',io);
  await askForEdit(flow,'prompt',io);
  now += 899999;
  assert.equal(editStep(flow,[button],now).action,'wait');
  await askForEdit(flow,'reminder',io);
  assert.equal(sent.length,1);
  now++;
  assert.equal(editStep(flow,[button],now).action,'reminder');
  await askForEdit(flow,'reminder',io);
  await askForEdit(flow,'reminder',io);
  assert.deepEqual(sent,[['prompt',flow.prompt.key],['reminder',flow.reminder.key]]);
  assert.notEqual(flow.prompt.key,flow.reminder.key);
  assert.equal(editStep(flow,[],start+86400000).action,'wait');
});

test('a reply racing a reminder cancels the send and failed receipts reuse the same key',async()=>{
  const flow=session(), keys=[];
  let current=false, saved;
  const io={now:()=>start,stillCurrent:async()=>current,
    persist:async state=>{saved=structuredClone(state);},
    send:async(_,key)=>{assert.equal(saved.prompt.key,key);keys.push(key);return keys.length===1?'':'receipt';}};
  await askForEdit(flow,'prompt',io);
  assert.equal(keys.length,0);
  current=true;
  await assert.rejects(askForEdit(flow,'prompt',io),/unconfirmed/);
  await askForEdit(saved,'prompt',io);
  assert.deepEqual(keys,[flow.prompt.key,flow.prompt.key]);
  io.now=()=>start+900000;
  current=false;
  await askForEdit(saved,'reminder',io);
  assert.equal(keys.length,2);
});

test('the minute starts at the first correction even if it precedes the button',()=>{
  const flow=session();
  for (const list of [[name,button],[button,name],[name]]) {
    assert.deepEqual(editStep(flow,list,start+539999),{action:'collect',due:start+540000});
    assert.equal(editStep(flow,list,start+540000).action,'classify');
  }
  assert.equal(editStep(flow,messages,start+550999).action,'collect');
  assert.equal(editStep(flow,messages,start+551000).action,'classify');
  assert.equal(editStep(flow,[{...name,timestamp:'bad'}],start).action,'attention');
});

test('a correction suppresses a due reminder and a previous clarification does not shorten a new batch',()=>{
  const flow=session();
  Object.assign(flow.prompt,{sentAt:start,receipt:'prompt'});
  flow.examined.push(name.id);
  const late=msg('late','Tukar nama ke Ana',899000);
  assert.deepEqual(editStep(flow,[name,late],start+900000),{action:'collect',due:start+959000});
});

test('only exact evidence for the current review can be summarized',()=>{
  const summary=editSummary(changes,messages,ids,['i']);
  assert.deepEqual(summary,['Tukar nama kepada Amirah','Tukar tarikh kepada 20.12.2026','Tukar font mengikut gambar rujukan']);
  for (const bad of [{quote:'Aminah'},{message_id:'d'},{message_id:'unknown'},{quote:''},{kind:'unknown'},{quote:'a\nb'}]) {
    assert.equal(editSummary([changes[1],{...changes[0],...bad}],messages,ids,['i']),null);
  }
  assert.equal(editSummary(changes,messages,ids,[]),null);
  assert.equal(editSummary(changes,messages,['n','d','f'],['i']),null);
  assert.equal(editSummary([{message_id:'i',kind:'image_reference',quote:''}],messages,ids,['i']),null);
  assert.deepEqual(editSummary([changes[0],changes[0]],messages,ids,[]),[summary[0]]);
});

for (const channel of ['whatsapp','shopee']) {
  test(channel+' question, reminder and final proof carry the same item and order',()=>{
    const details={...item,channel};
    const id = channel==='whatsapp' ? '`ID: DEMO-018`' : 'ID: DEMO-018';
    assert.equal(editRequestCopy(details),['Okay 😊 Nak ubah bahagian mana ya?','',item.item,id,'',
      'Boleh tulis pembetulan di sini atau hantar gambar rujukan sekali.'].join('\n'));
    assert.equal(editRequestCopy(details,true),['Masih nak ubah design ini? 😊','',item.item,id,'',
      'Kami tunggu butiran perubahan sebelum teruskan ya.'].join('\n'));
    const summary=editSummary(changes,messages,ids,['i']);
    const receipt=decisionCopy({...details,decision:'revision',summary});
    assert.equal(receipt,['Terima kasih 😊','','Permintaan edit diterima.','',
      '• Tukar nama kepada Amirah','• Tukar tarikh kepada 20.12.2026','• Tukar font mengikut gambar rujukan','',
      item.item,id,'','Kami akan hantar semula design untuk semakan selepas siap.'].join('\n'));
    assert.doesNotMatch(decisionCopy({...details,decision:'approved',summary}),/Amirah/);
    assert.equal(decisionCopy({...details,decision:'revision',summary:['bad\nline']}),'');
  });
}

test('a quote on a question can supply changes but never approve this preview',()=>{
  const flow=session();
  flow.prompt.receipt='followup';
  const followup={...name,reply_to:'followup'};
  const approve={...button,button:'current:approve'};
  const batch=[button,{...name,reply_to:'older'},followup,{...approve,reply_to:'followup'}];
  const ids=['preview'];
  assert.deepEqual(editBatch(batch,'current',ids,true,flow).messages,[button,followup]);
  assert.deepEqual(editBatch(batch,'current',ids,false,flow).messages,[followup]);
  assert.deepEqual(ids,['preview']);
  assert.equal(editStep(flow,[button,approve],start).action,'attention');
  assert.equal(editStep(flow,[approve,button],start).action,'wait');
});

test('only a targeted complete change can progress, even if the classifier suggests approval',()=>{
  const base={holding:true,intent:'revision',evidence:ids,messages,verifiedImages:['i'],changes,targetConfirmed:true,status:'complete'};
  for(const args of [{targetConfirmed:false},{intent:'approved'},{changes:[]},{status:'unclear'},{status:undefined}]){
    assert.equal(resolveEdit({...base,...args}).action,'attention');
  }
  assert.equal(resolveEdit({...base,status:'needs_details'}).action,'collect');
  assert.equal(resolveEdit({...base,intent:'waiting'}).action,'collect');
  assert.equal(resolveEdit({...base,intent:'approved',holding:false,verifiedImages:[]}).action,'approve');
  assert.deepEqual(resolveEdit(base),{action:'revision',summary:editSummary(changes,messages,ids,['i'])});
});
