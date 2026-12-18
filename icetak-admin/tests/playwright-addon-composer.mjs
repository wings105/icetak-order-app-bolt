import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const playwright = process.env.PLAYWRIGHT_MODULE
  ? createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE)
  : await import('playwright');
const browser=await playwright.chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844}});
page.setDefaultTimeout(6000);
page.on('pageerror',e=>console.error(e.message));
const url=(process.env.QA_URL||'http://127.0.0.1:5179')+'/icetak-admin/tests/addon-composer.html';
async function addAcrylic(){
 await page.getByRole('button',{name:/Acrylic/i}).first().click();
 const card=page.locator('.composer-item-card').first();
 await card.waitFor();
 if(await card.count()){
  const size=card.locator('select').nth(2);
  await size.selectOption({label:'A6 Standard'});
  await card.locator('select').first().selectOption({label:'Pre-order'});
 }
}
await page.goto(url);
await page.getByLabel('Order ID asal').waitFor();
await page.getByRole('checkbox',{name:'Pos sekali'}).waitFor();
assert.equal(await page.getByRole('checkbox',{name:'Pos sekali'}).isChecked(),true);
await addAcrylic();
const submit=page.getByRole('button',{name:/Jana link QRPay|Approve.*Customer|Hantar.*Customer/i}).last();
await submit.click();
await page.getByText('Buka link bayaran customer').waitFor();
let payload=await page.evaluate(()=>window.qaCalls.at(-1));
assert.equal(payload.operation,'send_customer');
assert.equal(payload.parent_order_no,'IC260101-0001');
assert.equal(payload.combine_shipment,true);
assert.equal(payload.payload.delivery_fee,0);
await page.goto(url+'?bank=1');
await page.getByLabel('Order ID asal').fill('IC260101-0001');
await page.getByRole('button',{name:'Semak order'}).click();
await page.getByRole('button',{name:'Cari dalam Unmatched'}).click();
await addAcrylic();
const payment=page.getByRole('checkbox',{name:/Saya sahkan Synthetic Payer/});
await payment.waitFor();
const verify=page.getByRole('button',{name:/Padankan.*Sahkan|Confirm.*QRPay|Link QRPay/i}).last();
assert.equal(await verify.isDisabled(),true);
await payment.check();
if(await verify.isDisabled()) { console.error(await page.locator('.composer-summary').innerText());throw Error('Bank submit unexpectedly blocked'); }
await verify.click();
await page.getByText('Order IC260101-0002 berjaya dicipta').waitFor();
payload=await page.evaluate(()=>window.qaCalls.at(-1));
assert.equal(payload.operation,'confirm_qrpay');assert.equal(payload.transaction_id,'test-exact');
assert.equal(payload.bank_evidence_confirmed,true);assert.equal(payload.confirm_mismatch,false);
await browser.close();
console.log('PASS: rendered mobile add-on composer, both entry modes, zero second postage and explicit bank confirmation');
