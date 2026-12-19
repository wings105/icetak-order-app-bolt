// Offline Chromium fixture. Install playwright-core in the test environment
// and point CHROMIUM_PATH to the local browser if needed.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
const {chromium}=createRequire(import.meta.url)('playwright-core');

const bundle=await build({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import {createRoot} from 'react-dom/client';
    import './icetak-admin/src/index.css';
    import Customers from './icetak-admin/src/pages/Customers';
    createRoot(document.getElementById('root')).render(<Customers permissions={['view_customers','export_data']} onOpenOrder={()=>{}}/>);
  `},
  bundle:true,jsx:'automatic',write:false,outdir:'test-build',loader:{'.woff2':'empty'},
  plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/lib\/supabase$/},()=>({path:'mock',namespace:'fixture'}));
    b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase=window.mock;'}));
  }}]
});
const css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).text;
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1160,height:930}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',d=>d.accept());
 await page.route('**/*',r=>r.request().resourceType()==='document'
   ?r.fulfill({contentType:'text/html',body:'<html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body><div id="root" style="padding:14px"></div></body></html>'})
   :r.abort());
 await page.goto('http://fixture.invalid/?admin=v2&view=customers&crm_group=trusted');
 await page.addStyleTag({content:css.replace(/@import[^;]*;/g,'')});
 await page.evaluate(()=>{
   const sample=[
    ['Kedai Contoh A',6,4,'trusted',false],
    ['Kedai Contoh B',4,3,'normal',false],
    ['Kedai Contoh C',3,3,'normal',true],
    ['Kedai Contoh D',2,0,'normal',false]
   ];
   const records=sample.map(([name,orders90,pickups90,policy,unsettled],i)=>({
     id:String(i),name,stage:'customer',tags:[],channels:[],status:'active',lifetimeSpend:0,orderCount:orders90,
     habits:{orders90,pickups90,policy,unsettled,qualifies:pickups90>=3&&!unsettled}
   }));
   window.events=[];
   window.allow=true;
   window.mock={
     rpc:async(name,args)=>{
       window.events.push([name,args]);
       if(name==='icetak_admin_crm_tag_catalog')return {data:[]};
       if(name==='icetak_admin_crm_customer_detail')return {data:{profile:records[args.p_customer_id],stats:{},duplicates:[],tags:[],orders:[],addresses:[],notes:[],tasks:[]}};
       if(name!=='icetak_admin_crm_pickup_customers')throw Error(name);
       const groups={all:()=>true,trusted:h=>h.policy==='trusted',pickup:h=>h.pickups90,eligible:h=>h.qualifies&&h.policy==='normal',
         repeat:h=>h.orders90>=2,unsettled:h=>h.unsettled};
       const scope=records.filter(r=>r.name.includes(args.p_search));
       const list=k=>scope.filter(r=>groups[k](r.habits));
       const rows=list(args.p_pickup);
       const data={rows,total:rows.length,summary:{active:4,merged:0,withPhone:0,withEmail:0,openTasks:0},
         pickupCounts:Object.fromEntries(Object.keys(groups).map(k=>[k,list(k).length]))};
       if(args.p_search==='Contoh A')await new Promise(resolve=>setTimeout(resolve,650));
       return {data};
     },
     functions:{invoke:async(name,{body:{action,payload}})=>{
       window.events.push([action,payload]);
       if(action==='preferences'&&window.allow){const p=payload.updates[0];records[p.id].habits.policy=p.policy;return {data:{ok:true}};}
       if(action!=='profile')throw Error(action);
       const r=records[payload.id],h=r.habits;
       return {data:{ok:true,manage:window.allow,profile:{...h,id:r.id,revision:1,preferred:'learn',candidate:h.qualifies,blocked:false,
         counts:{total90:h.orders90,total180:h.orders90,pickups:h.pickups90,pickups180:h.pickups90,unsettled:h.unsettled},
         products:[{k:'acrylic',n90:2,n180:3}],variants:[],last:[]}}};
     }}
   };
 });
 await page.addScriptTag({content:js});
 page.setDefaultTimeout(5000);
 const filter=name=>page.locator('.crm-segments button').filter({hasText:name});
 const list=page.locator('.crm-customer-list');
 const row=name=>page.locator('.crm-customer-row').filter({hasText:name});
 const screenshot=async name=>{if(process.env.QA_SHOTS)await page.screenshot({path:process.env.QA_SHOTS+'/'+name+'.png'});};
 await row('Contoh A').waitFor();
 assert.equal(await page.locator('.crm-customer-row').count(),1);
 assert.match(await list.innerText(),/4 pickup/);
 await filter('Semua').click();await row('Contoh D').waitFor();
 await screenshot('customers');
 assert.match(await list.innerText(),/Tunggakan pickup/);
 await filter('Layak').click();await page.waitForFunction(()=>document.querySelectorAll('.crm-customer-row').length===1);
 assert.match(await list.innerText(),/Contoh B/);
 await row('Contoh B').click();
 await page.locator('.crm-habits select').first().waitFor();
 await screenshot('profile');
 await page.locator('.crm-habits select').first().selectOption('trusted');
 await page.locator('.crm-list-panel .empty').waitFor();
 await filter('Pickup dipercayai').click();
 await row('Contoh B').waitFor();
 assert.equal(await filter('Pickup dipercayai').locator('b').innerText(),'2');
 assert.match(page.url(),/crm_group=trusted/);
 await page.getByText('Export CSV').click();
 const log=await page.evaluate(()=>window.events);
 assert.ok(log.some(([k,p])=>k==='icetak_admin_crm_pickup_customers'&&p.p_limit===100&&p.p_pickup==='trusted'));
 assert.equal(log.filter(([k])=>k==='preferences').length,1);
 const search=page.locator('.crm-search input');
 await search.fill('Contoh A');await page.waitForTimeout(300);await search.fill('Contoh B');
 await page.waitForTimeout(800);assert.doesNotMatch(await list.innerText(),/Contoh A/);
 await page.setViewportSize({width:390,height:844});
 await page.locator('.crm-mobile-close').click();
 await search.fill('');await filter('Semua').click();await row('Contoh C').waitFor();
 await screenshot('mobile');
 await row('Contoh D').click();
 const trusted=page.locator('.crm-habits option[value="trusted"]');
 await trusted.waitFor({state:'attached'});
 assert.equal(await trusted.isDisabled(),false);
 await page.locator('.crm-mobile-close').click();
 const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth);
 assert.ok(await fits(),'mobile list overflow');
 await page.evaluate(()=>{window.allow=false});
 await row('Contoh C').click();await page.locator('.crm-habits select').first().waitFor();
 assert.ok(await page.locator('.crm-habits select').first().isDisabled());
 assert.equal(await trusted.getAttribute('disabled')!==null,true);
 await screenshot('mobile-profile');
 assert.ok(await fits(),'mobile profile overflow');
 assert.deepEqual(errors,[]);
 console.log('PASS CRM list, URL, policy update, filter counts, search races, CSV, read-only profile and mobile.');
}finally{await browser.close();}
