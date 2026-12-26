'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg'),{webkit,devices}=require('playwright');
const {legacyAssets}=require('../server-development/start.cjs');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/legacy-stage.cjs');
test('two device sessions notice a newer V5 snapshot without replacing a local draft',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/hani_test');
 const pool=new Pool({connectionString:db.href}),iPad='legacy-tablet-m',iPhone='legacy-phone-m';let server,browser;
 const seed={schema:1,staff:[],events:[]},bridge=fs.readFileSync(path.resolve(__dirname,'../server-development/legacy-session-preview.js'));
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,'legacy-fixture','manager'),($2,'legacy-fixture','manager'),('legacy-fixture-teacher','legacy-fixture','teacher'),('foreign-fixture-teacher','foreign-fixture','teacher')",[iPad,iPhone]);
  const auth=sessions(pool),stage=open(pool),staffLedger=require('../server-development/staff-ledger.cjs').open(pool);
  const wrapper='<meta charset=utf-8><body><script>window.fixture='+JSON.stringify(seed)+';window.schoolStorage492={idle:async()=>{},verify:async()=>{},readInitial:()=>structuredClone(window.fixture),state:{revision:1}};</script><script src="/legacy-session-preview.js"></script>';
  const legacy=legacyAssets();
  server=serve({},auth,{...legacy,'/preview.html':{type:'text/html; charset=utf-8',body:wrapper},'/legacy-session-preview.js':{type:'text/javascript; charset=utf-8',body:bridge}},{legacyStage:stage,staffLedger,protectedAssets:new Set(['/legacy-v5.html']),allowInsecureDevelopment:true});
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});
  const url='http://127.0.0.1:'+server.address().port;browser=await webkit.launch();
  async function page(id,device){
   const ctx=await browser.newContext({...devices[device]});
   await ctx.addCookies([{name:'hani_session',value:await auth.issue(id),url,httpOnly:true,sameSite:'Strict'}]);
   const p=await ctx.newPage();await p.goto(url+'/preview.html');
   await p.getByRole('button',{name:'تحقق من النسخة المركزية'}).waitFor();return p;
  }
  const a=await page(iPad,'iPad Mini'),b=await page(iPhone,'iPhone 13');
  await b.evaluate(()=>window.fixture.events.push({id:'unsent-iphone'}));
  await a.evaluate(()=>window.fixture.events.push({id:'saved-ipad'}));
  await a.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'}).click();
  await a.getByRole('status').filter({hasText:'تم حفظ النسخة التجريبية المركزية'}).waitFor();
  await b.bringToFront();
  await b.getByRole('button',{name:'تحقق من النسخة المركزية'}).click();
  await b.getByRole('status').filter({hasText:'لم تُستبدل النسخة المحلية'}).waitFor();
  assert.equal(await b.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'}).isDisabled(),true);
  assert.deepEqual(await b.evaluate(()=>window.fixture.events),[{id:'unsent-iphone'}]);
  const result=await stage.read({id:iPhone});
  assert.equal(result.revision,1);assert.deepEqual(result.payload.events,[{id:'saved-ipad'}]);
  console.log('HANI_V5_2_SESSIONS_REMOTE_AWARE_NO_OVERWRITE_OK');
  const view=b.getByRole('button',{name:'عرض الغياب المحفوظ مركزيًا'}),panel=b.getByRole('region',{name:'الغياب المحفوظ مركزيًا'});
  await view.click();
  await panel.locator('select option').first().waitFor({state:'attached'});
  await panel.getByLabel('تاريخ السجل المركزي').fill('2026-12-14');
  await panel.getByRole('button',{name:'تحديث سجلات اليوم'}).click();
  await panel.getByRole('status').filter({hasText:'لا توجد سجلات غياب'}).waitFor();
  const saved=await a.context().request.post(url+'/api/signing/staff-ledger',{data:{
   key:'from-tablet-canonical',teacher:'legacy-fixture-teacher',kind:'absence',from:'2026-12-14',to:'2026-12-14',note:'private synthetic note'
  }});
  assert.equal(saved.status(),200);
  await panel.getByRole('button',{name:'تحديث سجلات اليوم'}).click();
  await panel.getByText('غياب · 2026-12-14',{exact:true}).waitFor();
  assert.doesNotMatch(await panel.innerText(),/private synthetic note/);
  assert.deepEqual(await b.evaluate(()=>window.fixture.events),[{id:'unsent-iphone'}]);
  assert.equal((await staffLedger.list({id:iPhone},'legacy-fixture-teacher','2026-12-14','2026-12-14')).events.length,1);
  console.log('HANI_V5_VIEW_CANONICAL_ABSENCE_2_SESSIONS_OK');
  const central=url+'/api/signing/legacy-stage/staff-absence';
  const payload={expectedAccount:iPad,teacher:'legacy-fixture-teacher',day:'2026-12-15'};
  const teacherToken=await auth.issue('legacy-fixture-teacher');
  const denied=await fetch(central,{method:'POST',headers:{Cookie:'hani_session='+teacherToken,Origin:url,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  assert.equal(denied.status,403);
  assert.equal((await b.context().request.post(central,{data:payload})).status(),409);
  assert.equal((await a.context().request.post(central,{data:{...payload,teacher:'foreign-fixture-teacher'}})).status(),404);
  assert.equal((await staffLedger.list({id:iPhone},'legacy-fixture-teacher','2026-12-15','2026-12-15')).events.length,0);
  // Load the actual V5 HTML and application scripts, not the storage fixture.
  await a.bringToFront();
  await a.goto(url+'/legacy-v5.html');
  const aPanel=a.getByRole('region',{name:'الغياب المحفوظ مركزيًا'});
  async function choose(page,region,date){
   await page.getByRole('button',{name:'عرض الغياب المحفوظ مركزيًا'}).click();
   const input=region.getByLabel('تاريخ السجل المركزي');
   await region.locator('select option').first().waitFor({state:'attached'});
   await input.fill(date);
  }
  await choose(a,aPanel,'2026-12-15');
  const write=aPanel.getByRole('button',{name:'تسجيل غياب في السجل المركزي'});
  await write.click();
  await aPanel.getByRole('status').filter({hasText:'سُجّل الغياب مركزيًا'}).waitFor();
  await aPanel.getByText('غياب · 2026-12-15',{exact:true}).waitFor();
  assert.equal((await staffLedger.list({id:iPad},'legacy-fixture-teacher','2026-12-15','2026-12-15')).events[0].draft.approved,false);
  await b.bringToFront();
  await b.goto(url+'/legacy-v5.html');
  await choose(b,panel,'2026-12-15');
  await panel.getByRole('button',{name:'تحديث سجلات اليوم'}).click();
  await panel.getByText('غياب · 2026-12-15',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'تسجيل غياب في السجل المركزي'}).click();
  await panel.getByRole('status').filter({hasText:'لم يُكرر'}).waitFor();
  await panel.getByLabel('تاريخ السجل المركزي').fill('2026-12-16');
  await panel.getByRole('button',{name:'تسجيل غياب في السجل المركزي'}).click();
  await panel.getByRole('status').filter({hasText:'سُجّل الغياب مركزيًا'}).waitFor();
  await a.bringToFront();
  await a.reload();
  await choose(a,aPanel,'2026-12-16');
  await aPanel.getByRole('button',{name:'تحديث سجلات اليوم'}).click();
  await aPanel.getByText('غياب · 2026-12-16',{exact:true}).waitFor();
  const centralRows=(await staffLedger.list({id:iPad},'legacy-fixture-teacher','2026-12-15','2026-12-16')).events;
  assert.deepEqual(centralRows.map(e=>[e.from,e.created_by]),[['2026-12-15',iPad],['2026-12-16',iPhone]]);
  assert.deepEqual((await stage.read({id:iPhone})).payload.events,[{id:'saved-ipad'}]);
  console.log('HANI_V5_CANONICAL_ABSENCE_WRITES_TWO_WAYS_OK');
  // Start from the original absence route, not the preview dock.
  await aPanel.getByRole('button',{name:'إغلاق السجل المركزي'}).click();
  const attendance=a.locator('#app button[data-go="attendance"]').first();
  await attendance.click();
  // Seed a deliberately different local roster ID; never import school data.
  await a.evaluate(()=>db.staff.push({id:'local-synthetic-teacher',name:'معلم اصطناعي للمعاينة'}));
  // Use an actual school day for the synthetic raw form, regardless of CI wall clock.
  await a.clock.setFixedTime(new Date('2026-12-27T09:00:00+03:00'));
  const openNativeAbsence=a.locator('#operations4991 button').filter({hasText:'تسجيل غياب معلم'}).first();
  await openNativeAbsence.click();
  const entry=a.locator('#app #editor'),start=entry.getByRole('button',{name:'متابعة التسجيل المركزي (تجريبي)'});
  const nativeDay=await entry.locator('[name="date"]').inputValue();
  assert.match(nativeDay,/^\d{4}-\d{2}-\d{2}$/);
  const oldEventCount=await a.evaluate(()=>db.events.length);
  const localTeachers=entry.locator('[name=batch44][value=local-synthetic-teacher]');
  await localTeachers.first().waitFor();
  await start.click();
  await entry.getByRole('status').filter({hasText:'لم يُرسل شيء'}).waitFor();
  assert.equal((await staffLedger.list({id:iPad},'legacy-fixture-teacher',nativeDay,nativeDay)).events.length,0);
  await localTeachers.first().check();
  await start.click();
  const centralTeacher=aPanel.getByLabel('المعلم في السجل المركزي');
  await centralTeacher.locator('option[value="legacy-fixture-teacher"]').waitFor({state:'attached'});
  const centralSave=aPanel.getByRole('button',{name:'تسجيل غياب في السجل المركزي'});
  assert.equal(await centralSave.isDisabled(),true);
  assert.equal(await aPanel.getByLabel('تاريخ السجل المركزي').inputValue(),nativeDay);
  assert.equal(await aPanel.getByLabel('تاريخ السجل المركزي').isDisabled(),true);
  await centralTeacher.selectOption('legacy-fixture-teacher');
  await centralSave.click();
  await aPanel.getByRole('status').filter({hasText:'النموذج المحلي لم يُحفظ'}).waitFor();
  await aPanel.getByText('غياب · '+nativeDay,{exact:true}).waitFor();
  const savedNative=(await staffLedger.list({id:iPad},'legacy-fixture-teacher',nativeDay,nativeDay)).events;
  assert.equal(savedNative.length,1);assert.equal(savedNative[0].note,'');
  await aPanel.getByRole('button',{name:'إغلاق السجل المركزي'}).click();
  assert.equal(await localTeachers.first().isChecked(),true);
  assert.equal(await a.evaluate(()=>db.events.length),oldEventCount);
  console.log('HANI_V5_NATIVE_ABSENCE_FORM_HANDOFF_OK');


 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});


test('hosted owner-only V5 canonical absence preserves the draft and rejects other roles',{timeout:90000},async()=>{
 const {hostedV5Assets}=require('../server-development/start.cjs');
 const db=new URL(process.env.HANI_TEST_DB);assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/hani_test');
 const pool=new Pool({connectionString:db.href});let server,browser;
 const owner='native-owner-fixture',other='native-other-manager',teacher='native-teacher-fixture';
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,'native-fixture','manager'),($2,'native-fixture','manager'),($3,'native-fixture','teacher')",[owner,other,teacher]);
  const auth=sessions(pool),legacyStage=open(pool),staffLedger=require('../server-development/staff-ledger.cjs').open(pool),assets=hostedV5Assets();
  server=serve({},auth,assets,{legacyStage,staffLedger,ownerDashboard:{allowed:async a=>a.id===owner},ownerProtectedAssets:new Set(Object.keys(assets)),legacyOwnerOnly:true,allowInsecureDevelopment:true});
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)}); const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch();const entry=url+'/api/signing/v5/index.html',route=url+'/api/signing/legacy-stage/staff-absence';
  async function session(account,device){const ctx=await browser.newContext({...devices[device]});await ctx.addCookies([{name:'hani_session',value:await auth.issue(account),url,httpOnly:true,sameSite:'Strict'}]);return ctx;}
  const tablet=await session(owner,'iPad Mini'),phone=await session(owner,'iPhone 13'),nonOwner=await session(other,'iPad Mini'),teacherSession=await session(teacher,'iPhone 13');
  const data={expectedAccount:owner,teacher,day:'2026-12-15',note:'synthetic only'};
  for(const ctx of [nonOwner,teacherSession]){assert.equal((await ctx.request.get(entry)).status(),403);assert.equal((await ctx.request.post(route,{data})).status(),403)}
  assert.equal((await tablet.request.post(route,{data:{...data,expectedAccount:other}})).status(),409);
  const a=await tablet.newPage(),b=await phone.newPage();
  await a.goto(entry);await b.goto(entry);for(const page of [a,b]){await page.locator('[data-pilot494] button').waitFor({state:'visible'});await page.getByText('منظومتي المدرسية — جارٍ فتح التخزين والتحقق من البيانات…',{exact:true}).waitFor({state:'hidden'});}await a.bringToFront();
  const btn='عرض الغياب المحفوظ مركزيًا',label='الغياب المحفوظ مركزيًا';
  async function openTechnical(page){await page.getByRole('button',{name:'الإعدادات',exact:true}).first().click();const tech=page.locator('.g87tech');await tech.waitFor();const collapsed=page.locator('.g87tech:not([open]) > summary');if(await collapsed.count())await collapsed.click();await page.getByRole('button',{name:btn}).click();}
  await openTechnical(a);const pa=a.getByRole('region',{name:label});await pa.locator('select option').first().waitFor({state:'attached'});
  await pa.getByLabel('تاريخ السجل المركزي').fill(data.day);await pa.getByRole('button',{name:'تسجيل غياب في السجل المركزي'}).click();await pa.getByRole('status').filter({hasText:'سُجّل الغياب مركزيًا'}).waitFor();
  await b.bringToFront();await openTechnical(b);const pb=b.getByRole('region',{name:label});await pb.locator('select option').first().waitFor({state:'attached'});await pb.getByLabel('تاريخ السجل المركزي').fill(data.day);await pb.getByRole('button',{name:'تحديث سجلات اليوم'}).click();await pb.getByText('غياب · '+data.day,{exact:true}).waitFor();
  const pair=await Promise.all([tablet.request.post(route,{data}),phone.request.post(route,{data})]);for(const r of pair){assert.equal(r.status(),200);assert.equal((await r.json()).created,false)}
  const rows=(await staffLedger.list({id:owner},teacher,data.day,data.day)).events;assert.equal(rows.length,1);assert.equal(rows[0].note,'');assert.ok(rows[0].draft?.id);assert.equal((await legacyStage.read({id:owner})).revision,0);
  console.log('HANI_HOSTED_V5_CANONICAL_ABSENCE_OWNER_ONLY_TWO_DEVICES_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});
