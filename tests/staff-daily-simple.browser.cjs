'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright'),fs=require('node:fs');
(async()=>{const browser=await chromium.launch({headless:true});try{
const page=await browser.newPage({viewport:{width:390,height:844}});let saved=[],signs=[],records=new Map(),reviewed=0,batches=0;
await page.addInitScript(()=>{window.confirm=()=>true;window.addEventListener('message',e=>{if(e.data?.kind==='hani-daily-reviewed')window.reviewed=(window.reviewed||0)+1})});
await page.route('https://staff.test/**',async route=>{const u=new URL(route.request().url()),p=u.pathname,body=route.request().postDataJSON?.()||null;const json=v=>route.fulfill({json:v});
if(p==='/hani-staff-ledger.html')return route.fulfill({contentType:'text/html',body:fs.readFileSync('hani-staff-ledger.html','utf8')});
if(p.endsWith('/hani-staff-ledger.js'))return route.fulfill({contentType:'application/javascript',body:fs.readFileSync('hani-staff-ledger.js','utf8')});
if(p.endsWith('.js'))return route.fulfill({contentType:'application/javascript',body:''});
if(p.endsWith('/me'))return json({id:'manager-fixture',role:'manager'});
if(p.endsWith('/staff-directory'))return json([{id:'manager-fixture',role:'manager'},{id:'t-one',role:'teacher'},{id:'t-two',role:'teacher'}]);
if(p.endsWith('/legacy-stage/bindings'))return json({bindings:[{source:'a',target:'t-one',active:true},{source:'b',target:'t-two',active:true}],staff:[{id:'a',name:'معلم اختبار أ'},{id:'b',name:'معلم اختبار ب'}]});
if(p.endsWith('/staff-ledger/batch-absence')){batches++;saved=body.events;return json({results:saved.map(e=>{const id='test-'+e.teacher;if(!records.has(id))records.set(id,{id,version:1,accountability:{schema:1},slots:[{id:'manager',account:'manager-fixture',role:'manager',ink:null},{id:'teacher',account:e.teacher,role:'teacher',ink:null}]});return {key:e.key,teacher:e.teacher,draft:{id}}}),waiting:[{date:saved[0].from,jobs:[{period:2,original:'t-one',cover:'t-two'}],unassigned:[]}]});}
if(p.endsWith('/staff-ledger'))return json({events:[],waiting:[]});
if(p.includes('/records/')){const id=p.split('/')[4],r=records.get(id);if(!r)return route.fulfill({status:404,json:{error:'not found'}});if(p.endsWith('/sign')){assert.equal(body.slot,'manager');assert.equal(body.version,r.version);assert.ok(body.ink.strokes[0].points.length>1);r.slots[0].ink=body.ink;r.slots[0].signedBy='manager-fixture';r.version++;signs.push(id)}return json(r);}
return route.fulfill({status:404,json:{error:'unknown'}})
});
await page.goto('https://staff.test/hani-staff-ledger.html?daily=1&date=2026-12-22');await page.locator('#batchTeachers').getByText('معلم اختبار أ',{exact:true}).waitFor();
assert.equal(await page.locator('#from').isVisible(),true);assert.equal(await page.locator('#to').isVisible(),true);
await page.locator('#batchTeachers input').nth(0).check();await page.locator('#batchTeachers input').nth(1).check();
await page.locator('#to').fill('2026-12-23');await page.locator('#batchSave').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('توقيعك'));assert.equal(batches,0);
const c=page.locator('#batchInk');await c.scrollIntoViewIfNeeded();const box=await c.boundingBox();await page.mouse.move(box.x+30,box.y+30);await page.mouse.down();await page.mouse.move(box.x+100,box.y+60,{steps:4});await page.mouse.up();await page.locator('#batchSave').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('إرسال 2 إفادات'));
assert.equal(saved.length,2);assert.ok(saved.every(e=>e.from==='2026-12-22'&&e.to==='2026-12-23'));assert.equal(signs.length,2);assert.equal(batches,1);assert.ok((await page.locator('#waitingRows').textContent()).includes('معلم اختبار ب'));assert.equal(await page.evaluate(()=>window.reviewed||0),0);assert.equal(await page.locator('#batchTeachers input:checked').count(),0);
console.log('STAFF_DAILY_MULTI_DATE_SIGN_WAITING_UI_PASS');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
