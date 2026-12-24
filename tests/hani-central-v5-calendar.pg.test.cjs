'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {webkit,devices}=require('playwright');
const {start}=require('../server-development/start.cjs');
const {sessions,serve}=require('../server-development/sequential-http.cjs'),fs=require('node:fs'),path=require('node:path');
test('central ledger uses V5 Hijri picker and shares its saved day across independent session roles',async()=>{
 const db=new URL(process.env.HANI_CALENDAR_DB);
 assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/hani_calendar');
 const app=await start({HANI_DATABASE_URL:db.href,HANI_LOCAL_ACCEPTANCE:'1',PORT:'0'});
 let browser,fixtureServer;
 try{
  const legacyUrl='http://127.0.0.1:'+app.server.address().port,auth=sessions(app.pool);
  await app.pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('hijri-manager','calendar-fixture','manager'),('hijri-teacher','calendar-fixture','teacher'),('outside-teacher','other-fixture','teacher')");
  for(const file of ['legacy-stage.sql','staff-account-binding.sql','academic-terms.sql'])await app.pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
  const stage=require('../server-development/legacy-stage.cjs').open(app.pool),staff=require('../server-development/staff-ledger.cjs').open(app.pool,{boundRoster:true}),manager={id:'hijri-manager'},academicTerms=require('../server-development/academic-terms.cjs').open(app.pool);
  const reviewed=await academicTerms.save(manager,{academicYear:'1448',semester:1,from:'2026-08-01',to:'2027-01-31',expectedAccount:manager.id,expectedRevision:0,reviewed:true});assert.deepEqual([reviewed.academicYear,reviewed.semester,reviewed.revision],['1448',1,1]);assert.equal((await academicTerms.list(manager)).terms.length,1);
  await stage.write(manager,{revision:0,expectedAccount:manager.id,payload:{schema:1,school:'مدرسة اختبار التقويم',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'raw-hijri',name:'معلم التقويم'}],events:[],letters:[],meetings:[],duties:[],students:[]}});
  await stage.bindTeacher(manager,{revision:1,expectedAccount:manager.id,source:'raw-hijri',target:'hijri-teacher'});
  const studentStore=require('../server-development/student-store.cjs').open(app.pool,{boundRoster:true});await studentStore.timetable(manager,1,'A',0,'2026-12-20',[{period:1,start:420,end:455,subject:'علوم',teacher:'hijri-teacher'}]);fixtureServer=serve(require('../server-development/sequential-store.cjs').open(app.pool),auth,require('../server-development/start.cjs').assets(),{staffLedger:staff,legacyStage:stage,studentStore,academicTerms,allowInsecureDevelopment:true});
  await new Promise((resolve,reject)=>{fixtureServer.once('error',reject);fixtureServer.listen(0,'127.0.0.1',resolve)});const url='http://127.0.0.1:'+fixtureServer.address().port;
  browser=await webkit.launch();
  let posts=0;const publishedScopes=[];const termQuery='&academicYear=1448&semester=1';
  async function ledger(id,device,role){
   const context=await browser.newContext({...devices[device]});
   await context.addCookies([{name:'hani_session_'+role,value:await auth.issue(id),url,httpOnly:true,sameSite:'Strict'}]);
   const page=await context.newPage();await page.clock.setFixedTime(new Date('2026-12-19T09:00:00Z'));
   page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/signing/staff-ledger/batch-absence'){posts++;const h=r.headers();publishedScopes.push([h['x-hani-academic-year'],h['x-hani-semester']]);}});
   await page.goto(url+'/hani-staff-ledger.html?portal=1&role='+role+(role==='manager'?'&v5=1&daily=1'+termQuery:'&view=ledger'));if(role==='manager')await page.locator('#staffArchiveNew').click();else{await page.locator('#rows section').nth(1).waitFor();assert.equal(await page.locator('#rangeControls').isVisible(),false);assert.equal(await page.locator('#load').isVisible(),false);}
   return page;
  }
  assert.equal((await fetch(legacyUrl+'/legacy-v5.html')).status,401);
  const tablet=await ledger('hijri-manager','iPad Mini','manager');
  const phone=await ledger('hijri-teacher','iPhone 13','teacher');
  assert.equal((await tablet.context().request.get(legacyUrl+'/legacy-v5.html',{headers:{'X-Hani-Role':'manager'}})).status(),404);
  assert.equal(await phone.getByRole('button',{name:'إضافة واقعة'}).count(),0);
  const chosen='2026-12-20',initial='2026-12-19';
  for(const id of ['from','to']){const field=tablet.locator('#'+id);assert.equal(await field.getAttribute('min'),reviewed.from);assert.equal(await field.getAttribute('max'),reviewed.to);const button=tablet.locator('[data-ledger-calendar="'+id+'"]');assert.equal(await button.isDisabled(),await field.isDisabled());assert.equal(await button.isDisabled(),false);}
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
  await tablet.locator('#batchTeachers input[value="hijri-teacher"]').check();assert.equal(await tablet.locator('#batchDetails').isVisible(),false);assert.equal(await tablet.locator('#note').inputValue(),'');await tablet.locator('#waitingPlanRows select').first().waitFor({timeout:25000});assert.equal(await tablet.locator('#waitingPlanRows select').first().inputValue(),'hijri-manager');
  assert.equal(posts,0,'waiting review and date selection do not publish');
  const selected={teacher:'hijri-teacher',kind:'absence',from:await tablet.locator('#from').inputValue(),to:await tablet.locator('#to').inputValue(),note:await tablet.locator('#note').inputValue(),key:'calendar-ui-selected-day'};
  const published=await tablet.evaluate(async event=>{const base='/api/signing/staff-ledger/',post=async(route,body)=>{const r=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const x=await r.json();if(!r.ok)throw Error(JSON.stringify(x));return x};const request={expectedAccount:'hijri-manager',createDrafts:true,events:[event],choices:{}};const plan=await post('waiting-plan',request);return post('batch-absence',{...request,events:plan.events||request.events,waitingPlan:{fingerprint:plan.fingerprint,choices:{}},ink:{version:1,strokes:[{width:.02,points:[[.1,.2],[.6,.7]]}]}})},selected);assert.equal(published.results.length,1);assert.equal(published.results[0].teacher,'hijri-teacher');
  await tablet.goto(url+'/hani-staff-ledger.html?portal=1&role=manager&v5=1&daily=1'+termQuery);await tablet.locator('[data-archive-teacher="hijri-teacher"]').click();const accountability=tablet.locator('#staffArchiveCards [data-record]');await accountability.waitFor();
  const saved=(await (await tablet.context().request.get(url+'/api/signing/staff-ledger?teacher=hijri-teacher&from='+chosen+'&to='+chosen+termQuery,{headers:{'X-Hani-Role':'manager'}})).json()).events;
  assert.equal(saved.length,1);assert.ok(saved[0].draft?.id);
  assert.equal(await accountability.getAttribute('data-record'),saved[0].draft.id);await accountability.click();const link=tablet.getByRole('link',{name:'فتح المساءلة والإفادة والاعتماد'});assert.equal(new URL(await link.getAttribute('href'),url).searchParams.get('record'),saved[0].draft.id);
  await phone.bringToFront();
  await phone.locator('#rows').getByText(/١٤٤٨\/٠٧\/١١/).first().waitFor({timeout:20000});assert.match(await phone.locator('#rows').textContent(),/١٤٤٨\/٠٧\/١١/);assert.equal(await phone.locator('#load').isVisible(),false);
  assert.equal(posts,1);assert.deepEqual(publishedScopes,[['1448','1']]);const scopedArchive=await tablet.context().request.get(url+'/api/signing/staff-ledger/archive?academicYear=1448&semester=1',{headers:{'X-Hani-Role':'manager'}});assert.equal(scopedArchive.status(),200);const archive=await scopedArchive.json();assert.deepEqual([archive.academicTerm.academicYear,archive.academicTerm.semester,archive.academicTerm.from,archive.academicTerm.to],['1448',1,reviewed.from,reviewed.to]);assert.ok(archive.dates.includes(chosen));
  assert.equal((await phone.context().request.get(url+'/api/signing/staff-ledger?teacher=outside-teacher&from='+chosen+'&to='+chosen,{headers:{'X-Hani-Role':'teacher'}})).status(),403);
  console.log('HANI_CENTRAL_V5_HIJRI_TWO_ROLE_POSTGRES_OK');
 }finally{if(browser)await browser.close();if(fixtureServer)await new Promise(r=>fixtureServer.close(r));await app.close()}
});

test('shared date control uses numeric Hijri primary, read-only Gregorian reference and exact ISO on a dynamic field',async()=>{const browser=await webkit.launch();try{const page=await browser.newPage({...devices['iPhone 13']});await page.setContent('<html dir="rtl"><head></head><body><form><label>التاريخ<input type="date" name="date" value="2026-12-23" min="2026-12-22" max="2026-12-24"></label></form></body></html>');await page.addScriptTag({content:require('node:fs').readFileSync(require('node:path').join(__dirname,'../hani-hijri-date.js'),'utf8')});const trigger=page.locator('.hani-hijri-trigger');assert.equal(await trigger.locator('bdi').innerText(),'١٤٤٨/٠٧/١٤');assert.equal(await trigger.locator('bdi').getAttribute('dir'),'ltr');assert.match(await page.locator('.hani-hijri-field small').innerText(),/٢٠٢٦\/١٢\/٢٣/);await trigger.click();const dialog=page.locator('.hani-hijri-popup');assert.equal(await dialog.locator('[data-date="2026-12-21"]').isDisabled(),true);await dialog.locator('[data-date="2026-12-24"]').click();assert.equal(await page.locator('input').inputValue(),'2026-12-24');assert.equal(await page.locator('form').evaluate(f=>new FormData(f).get('date')),'2026-12-24');assert.equal(await trigger.locator('bdi').innerText(),'١٤٤٨/٠٧/١٥');await page.evaluate(()=>{const i=document.createElement('input');i.type='date';i.value='2026-12-23';document.body.append(i)});await page.locator('.hani-hijri-trigger').nth(1).waitFor();assert.equal(await page.locator('.hani-hijri-trigger').nth(1).locator('bdi').innerText(),'١٤٤٨/٠٧/١٤');}finally{await browser.close()}});
