'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {webkit,devices}=require('playwright');
const {start}=require('../server-development/start.cjs');
const {sessions}=require('../server-development/sequential-http.cjs');
test('central ledger uses V5 Hijri picker and shares its saved day across independent session roles',async()=>{
 const db=new URL(process.env.HANI_CALENDAR_DB);
 assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/hani_calendar');
 const app=await start({HANI_DATABASE_URL:db.href,HANI_LOCAL_ACCEPTANCE:'1',PORT:'0'});
 let browser;
 try{
  const url='http://127.0.0.1:'+app.server.address().port,auth=sessions(app.pool);
  await app.pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('hijri-manager','calendar-fixture','manager'),('hijri-teacher','calendar-fixture','teacher'),('outside-teacher','other-fixture','teacher')");
  browser=await webkit.launch();
  let posts=0;
  async function ledger(id,device){
   const context=await browser.newContext({...devices[device]});
   await context.addCookies([{name:'hani_session',value:await auth.issue(id),url,httpOnly:true,sameSite:'Strict'}]);
   const page=await context.newPage();await page.clock.setFixedTime(new Date('2026-12-19T09:00:00Z'));
   page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/signing/staff-ledger')posts++});
   await page.goto(url+'/hani-staff-ledger.html?portal=1&view=ledger');
   await page.getByRole('button',{name:'عرض السجل التراكمي'}).waitFor();
   return page;
  }
  assert.equal((await fetch(url+'/legacy-v5.html')).status,401);
  const tablet=await ledger('hijri-manager','iPad Mini');
  const phone=await ledger('hijri-teacher','iPhone 13');
  assert.equal((await tablet.context().request.get(url+'/legacy-v5.html')).status(),404);
  assert.equal(await phone.getByRole('button',{name:'إضافة واقعة'}).count(),0);
  const chosen='2026-12-20',initial='2026-12-19';
  async function choose(page,start,end=chosen){
   await page.locator('[data-ledger-calendar="'+(start?'from':'to')+'"]').click();
   const dialog=page.getByRole('dialog');
   await dialog.locator('button[data-date="'+end+'"]').click();
   await dialog.waitFor({state:'hidden'});
  }
  await tablet.bringToFront();
  await tablet.locator('[data-ledger-calendar="from"]').click();
  const dialog=tablet.getByRole('dialog');
  const initialMonth=await dialog.locator('#ledgerCalendarMonth').innerText();
  await dialog.getByRole('button',{name:'التالي',exact:true}).click();
  assert.notEqual(await dialog.locator('#ledgerCalendarMonth').innerText(),initialMonth);
  await dialog.getByRole('button',{name:'السابق',exact:true}).click();
  assert.equal(await dialog.locator('#ledgerCalendarMonth').innerText(),initialMonth);
  await dialog.getByRole('button',{name:'إلغاء',exact:true}).click();
  assert.equal(await tablet.locator('#from').inputValue(),initial);
  await choose(tablet,true);await choose(tablet,false);
  for(const id of ['from','to']){
   assert.equal(await tablet.locator('#'+id).inputValue(),chosen);
   assert.match(await tablet.locator('#'+id+'Hijri').innerText(),/٢٠٢٦\/١٢\/٢٠/);const primary=tablet.locator('[data-ledger-calendar="'+id+'"] bdi');assert.match(await primary.innerText(),/١٤٤٨\/٠٧\/١١/);assert.equal(await primary.getAttribute('dir'),'ltr');assert.equal(await tablet.locator('#'+id).evaluate(e=>getComputedStyle(e).opacity),'0');
  }
  assert.equal(posts,0,'calendar choice never writes');
  await tablet.getByLabel('الملاحظات').fill('واقعة اصطناعية لاختبار التقويم');
  await tablet.getByRole('button',{name:'إضافة واقعة'}).click();
  await tablet.getByText('تم حفظ الواقعة',{exact:true}).waitFor();
  const accountability=tablet.getByRole('link',{name:'عرض المساءلة وإفادة المعلم',exact:true});
  await accountability.waitFor();
  const saved=(await (await tablet.context().request.get(url+'/api/signing/staff-ledger?teacher=hijri-teacher&from='+chosen+'&to='+chosen)).json()).events;
  assert.equal(saved.length,1);assert.ok(saved[0].draft?.id);
  assert.equal(new URL(await accountability.getAttribute('href'),url).searchParams.get('record'),saved[0].draft.id);
  await phone.bringToFront();
  await choose(phone,true);await choose(phone,false);
  await phone.getByRole('button',{name:'عرض السجل التراكمي'}).click();
  await phone.getByText(/واقعة اصطناعية لاختبار التقويم/).waitFor();
  assert.equal(posts,1);
  assert.equal((await phone.context().request.get(url+'/api/signing/staff-ledger?teacher=outside-teacher&from='+chosen+'&to='+chosen)).status(),403);
  console.log('HANI_CENTRAL_V5_HIJRI_TWO_ROLE_POSTGRES_OK');
 }finally{if(browser)await browser.close();await app.close()}
});

test('shared date control uses numeric Hijri primary, read-only Gregorian reference and exact ISO on a dynamic field',async()=>{const browser=await webkit.launch();try{const page=await browser.newPage({...devices['iPhone 13']});await page.setContent('<html dir="rtl"><head></head><body><form><label>التاريخ<input type="date" name="date" value="2026-12-23" min="2026-12-22" max="2026-12-24"></label></form></body></html>');await page.addScriptTag({content:require('node:fs').readFileSync(require('node:path').join(__dirname,'../hani-hijri-date.js'),'utf8')});const trigger=page.locator('.hani-hijri-trigger');assert.equal(await trigger.locator('bdi').innerText(),'١٤٤٨/٠٧/١٤');assert.equal(await trigger.locator('bdi').getAttribute('dir'),'ltr');assert.match(await page.locator('.hani-hijri-field small').innerText(),/٢٠٢٦\/١٢\/٢٣/);await trigger.click();const dialog=page.locator('.hani-hijri-popup');assert.equal(await dialog.locator('[data-date="2026-12-21"]').isDisabled(),true);await dialog.locator('[data-date="2026-12-24"]').click();assert.equal(await page.locator('input').inputValue(),'2026-12-24');assert.equal(await page.locator('form').evaluate(f=>new FormData(f).get('date')),'2026-12-24');assert.equal(await trigger.locator('bdi').innerText(),'١٤٤٨/٠٧/١٥');await page.evaluate(()=>{const i=document.createElement('input');i.type='date';i.value='2026-12-23';document.body.append(i)});await page.locator('.hani-hijri-trigger').nth(1).waitFor();assert.equal(await page.locator('.hani-hijri-trigger').nth(1).locator('bdi').innerText(),'١٤٤٨/٠٧/١٤');}finally{await browser.close()}});
