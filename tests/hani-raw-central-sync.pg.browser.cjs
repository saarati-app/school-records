'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
test('actual raw V5 Windows and iPad same account merge saved teacher registrations and preserve drafts', {timeout:90000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,win,ipad;
 try{
  for(const file of ['schema.sql','sessions.sql','legacy-stage.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('raw-sync-owner','raw-sync-fixture','manager'),('raw-sync-foreign','other-fixture','manager'),('raw-sync-teacher','raw-sync-fixture','teacher')");
  const owner={id:'raw-sync-owner'},auth=sessions(pool),stage=stageOpen(pool);await auth.provision('raw-sync-owner','SyntheticManager_492!');await auth.provision('raw-sync-teacher','SyntheticTeacher_492!');
  const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',staff:[],students:[],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:{...seed,staff:[{id:'teacher-a',name:'معلم اختبار أول'}],v5TimetableReference:{fixture:'central reference'}}});
  const assets=originalV5Assets();
  for(const name of ['hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js','hani-sequential-ui.html','hani-sequential-ui.js','ink496.js','hani-offline-queue.js','hani-portal.js','hani-portal.html','hani-qr.js','hani-password-visibility.js','manzoomati.html'])assets['/'+name]={type:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',name))};
  assets['/']={...assets['/hani-portal.html']};assets['/manzoomati.html'].publicLanding=true;assets['/hani-school-notices-runtime.json']={type:'application/json',body:Buffer.from(JSON.stringify({enabled:true}))};
  server=serve(signOpen(pool),auth,assets,{teacherPortfolio:{},legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>x.startsWith('/api/signing/v5-original/'))),legacyOwnerOnly:true,protectedAssets:new Set(),allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/api/signing/v5-original/index.html';
  win=await chromium.launch();ipad=await webkit.launch();const wc=await win.newContext({viewport:{width:1280,height:800}}),ic=await ipad.newContext({...devices['iPad Mini']});
  for(const c of [wc,ic])await c.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
  // Simulates the local work already entered in the user's previous raw Windows version.
  await wc.addInitScript(({seed})=>{if(!localStorage.getItem('school-idb-492-migrated')&&!localStorage.getItem('school-web-v1'))localStorage.setItem('school-web-v1',JSON.stringify({...seed,staff:[{id:'teacher-a',name:'معلم اختبار أول',subjects:['رياضيات']},{id:'teacher-b',name:'معلم اختبار ثان',subjects:['علوم']}]}))},{seed});
  const a=await wc.newPage(),b=await ic.newPage();await a.goto(entry);await a.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
  const group=a.locator('#hani-other-files');await group.waitFor();assert.equal(await a.locator('[data-pilot494] [data-school-feature]').count(),0);await group.click();await a.locator('#hani-other-files-page').waitFor();assert.equal(await a.evaluate(()=>route),'other-files');await a.locator('[data-school-feature="portfolio"]').waitFor();await a.locator('[data-school-feature="notices"]').waitFor();
  assert.match(await a.locator('[data-school-feature="portfolio"]').getAttribute('href'),/hani-teacher-portfolio.html/);assert.match(await a.locator('[data-school-feature="notices"]').getAttribute('href'),/hani-school-notices.html/);
  await a.evaluate(()=>go('home'));await a.locator('#hani-other-files').waitFor();
  console.log('HANI_RAW_V5_SCHOOL_FEATURE_LINKS_VISIBLE_PASS');console.log('HANI_RAW_V5_OTHER_FILES_GROUP_PASS');
  let remote=await stage.read(owner);assert.deepEqual(remote.payload.staff.map(x=>x.id).sort(),['teacher-a','teacher-b']);assert.equal(remote.payload.v5TimetableReference.fixture,'central reference');
  const own=await a.request.get(origin+'/api/signing/me');assert.equal((await own.json()).school,'raw-sync-fixture');
  await b.goto(entry);await b.waitForFunction(()=>window.schoolStorage492?.readInitial()?.staff?.some(x=>x.id==='teacher-b'));assert.equal(await b.evaluate(()=>db.staff.length),2);
  await b.evaluate(async()=>{db.staff.push({id:'teacher-c',name:'معلم اختبار ثالث'});await writeSchool49(db);await HaniRawCentralSync.sync()});await b.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));await a.evaluate(()=>HaniRawCentralSync.sync());await a.waitForFunction(()=>db.staff.some(x=>x.id==='teacher-c'));
  // A live native draft must not be replaced while another device writes.
  await b.evaluate(()=>{draft={id:'unsaved-local-draft'};});
  await a.evaluate(async()=>{db.staff.push({id:'teacher-d',name:'معلم اختبار رابع'});await writeSchool49(db);await HaniRawCentralSync.sync()});await a.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
  await b.evaluate(()=>HaniRawCentralSync.sync());assert.equal(await b.evaluate(()=>draft.id),'unsaved-local-draft');assert.equal(await b.evaluate(()=>db.staff.some(x=>x.id==='teacher-d')),false);
  await b.evaluate(async()=>{draft=null;await HaniRawCentralSync.sync()});await b.waitForFunction(()=>db.staff.some(x=>x.id==='teacher-d'));
  remote=await stage.read(owner);assert.deepEqual(remote.payload.staff.map(x=>x.id).sort(),['teacher-a','teacher-b','teacher-c','teacher-d']);assert.equal(remote.payload.v5TimetableReference.fixture,'central reference');
  // Native raw record card must load the actual protected template image on the iPad.
  await b.evaluate(()=>go('cat0'));const preview=b.locator('[data-template-preview="identity-03"]').first();
  await preview.waitFor();await preview.scrollIntoViewIfNeeded();await b.waitForFunction(()=>Array.from(document.querySelectorAll('[data-template-preview="identity-03"]')).some(i=>i.complete&&i.naturalWidth>=848));
  await b.evaluate(()=>go('home'));
  console.log('HANI_RAW_V5_PROTECTED_TEMPLATE_PREVIEW_IPAD_PASS');
  // Real raw V5 reminder controls persist the same custom dated record across two browsers.
  const label='نشاط اصطناعي للتذكير';
  await a.getByRole('button',{name:/أعمال اليوم/}).click();
  await a.locator('#scheduleToday').click();await a.locator('#snew').click();
  await a.locator('#sn').fill(label);await a.locator('#sf').selectOption('custom');
  const today=await a.evaluate(()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date()));
  await a.locator('[data-sdate]').first().fill(today);await a.locator('#sh').selectOption('exact');
  await a.locator('#ss').click();await a.locator('dialog').getByText(label,{exact:true}).waitFor();
  await a.evaluate(async()=>{document.querySelector('dialog[open]')?.close();await HaniRawCentralSync.sync()});
  await a.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
  await b.evaluate(()=>HaniRawCentralSync.sync());await b.waitForFunction(name=>db.recordPilot494?.schedules?.some(r=>r.name===name),label);
  await b.getByRole('button',{name:/أعمال اليوم/}).click();
  assert.equal(await b.locator('dialog[open]').getByText(label,{exact:true}).count(),1);
  await b.evaluate(()=>document.querySelector('dialog[open]')?.close());
  console.log('HANI_RAW_V5_DATED_RECORD_REMINDER_WINDOWS_IPAD_PASS');
  const foreign=await auth.issue('raw-sync-foreign');const denied=await fetch(entry,{headers:{Cookie:'hani_session='+foreign}});assert.equal(denied.status,403);assert.equal((await fetch(entry,{headers:{Authorization:'Bearer '+foreign}})).status,401);
  console.log('HANI_RAW_V5_WINDOWS_IPAD_CENTRAL_STAFF_PRESERVED_PASS');
  // The attendance exception has a direct, single entry point in native V5.
  await b.evaluate(()=>{go('other-files');draw()});
  const paper=b.locator('#v5-paper-attendance-entry');
  await paper.waitFor();assert.equal(await paper.count(),1);
  assert.match(await paper.innerText(),/تعطل حضوري للمعلم/);
  const initial=b.url();await paper.click();const dialog=b.locator('#hani-paper-attendance-dialog[open]');await dialog.waitFor();await dialog.frameLocator('iframe').locator('#paper-availability').waitFor();assert.equal(b.url(),initial);assert.equal(ic.pages().length,1);await dialog.getByRole('button',{name:'إغلاق'}).click();await dialog.waitFor({state:'detached'});assert.equal(b.url(),initial);
  console.log('HANI_RAW_V5_HODOOR_DIRECT_ENTRY_IPAD_PASS');
  // Deliberate divergent edits to the same local record, with real central PG
  // and an offline Chromium context. The banner should identify the record
  // without selecting either conflicting value or overwriting either copy.
  await a.evaluate(async()=>{go('home');db.events.push({id:'synthetic-conflict-event',date:'2026-12-23',absent:'teacher-a',status:'غياب',note:'BASELINE_NOTE',rows:[]});await writeSchool49(db);await HaniRawCentralSync.sync()});
  await a.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.dataset.state==='ready');
  const basis=await stage.read(owner);assert.equal(basis.payload.events.find(x=>x.id==='synthetic-conflict-event').note,'BASELINE_NOTE');
  await wc.setOffline(true);await a.evaluate(async()=>{db.events.find(x=>x.id==='synthetic-conflict-event').note='PRIVATE_LOCAL_NOTE';await writeSchool49(db)});
  const centralPayload=structuredClone(basis.payload);centralPayload.events.find(x=>x.id==='synthetic-conflict-event').note='PRIVATE_SERVER_NOTE';await stage.write(owner,{expectedAccount:owner.id,revision:basis.revision,payload:centralPayload});
  await wc.setOffline(false);await a.evaluate(()=>HaniRawCentralSync.sync());await a.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.dataset.state==='attention');
  const review=a.locator('#hani-central-sync-state details');assert.equal(await review.isVisible(),false);const badge=a.locator('.hani-bottom-nav [data-hani-destination=settings] .hani-technical-badge');await badge.waitFor();assert.equal(await badge.textContent(),'1');await a.locator('.hani-bottom-nav [data-hani-destination=settings]').click();if(!await review.evaluate(e=>e.open))await review.locator('summary').click();assert.match(await review.innerText(),/غياب المعلمين والانتظار/);assert.match(await review.innerText(),/2026-12-23/);assert.match(await review.innerText(),/الملاحظات/);assert.doesNotMatch(await review.innerText(),/PRIVATE_LOCAL_NOTE|PRIVATE_SERVER_NOTE/);
  assert.equal((await stage.read(owner)).payload.events.find(x=>x.id==='synthetic-conflict-event').note,'PRIVATE_SERVER_NOTE');assert.equal(await a.evaluate(()=>schoolStorage492.readInitial().events.find(x=>x.id==='synthetic-conflict-event').note),'PRIVATE_LOCAL_NOTE');
  console.log('HANI_RAW_V5_CONFLICT_DETAIL_BOTH_COPIES_PRESERVED_PASS');
  await wc.setOffline(true);await a.getByRole('button',{name:'تسجيل الخروج',exact:true}).click();await a.waitForFunction(()=>document.querySelector('#hani-owner-session [role=status]')?.textContent.includes('اتصل بالإنترنت'));assert.equal(a.url(),entry);await wc.setOffline(false);await a.waitForFunction(()=>navigator.onLine&&document.documentElement.dataset.haniNetwork!=='offline');await a.evaluate(async()=>{db.students??=[];db.students.push({id:'independent-student',name:'طالب اختبار مستقل'});await writeSchool49(db);await HaniRawCentralSync.sync()});await a.waitForFunction(()=>schoolStorage492.readInitial().students.some(x=>x.id==='independent-student'));await a.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='attention');assert.ok((await stage.read(owner)).payload.students.some(x=>x.id==='independent-student'));await a.getByRole('button',{name:'تسجيل الخروج',exact:true}).click();await a.waitForURL(origin+'/manzoomati.html',{timeout:30000});assert.equal((await a.request.get(origin+'/api/signing/me')).status(),401);const held=(await stage.read(owner)).payload;assert.equal(held.events.find(x=>x.id==='synthetic-conflict-event').note,'PRIVATE_SERVER_NOTE');assert.ok(held.rawSyncRecovery2026.some(x=>x.choice==='hold'&&x.fields.some(f=>f.tokens[0]==='events'&&f.local.value.some(e=>e.note==='PRIVATE_LOCAL_NOTE'))));await a.getByRole('link',{name:'دخول المعلمين'}).click();await a.locator('#account').fill('raw-sync-teacher');await a.locator('#password').fill('SyntheticTeacher_492!');await a.locator('#enter').click();await a.locator('#home:not([hidden])').waitFor();assert.equal((await a.request.get(origin+'/api/signing/legacy-stage')).status(),403);await a.locator('#logout').click();await a.locator('#login:not([hidden])').waitFor();await a.locator('#account').fill('raw-sync-owner');await a.locator('#password').fill('SyntheticManager_492!');await a.locator('#enter').click();await a.waitForURL(entry);await a.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='attention');assert.equal(await a.evaluate(()=>schoolStorage492.readInitial().events.find(x=>x.id==='synthetic-conflict-event').note),'PRIVATE_LOCAL_NOTE');console.log('HANI_CONFLICT_HELD_LOGOUT_RELOGIN_INDEPENDENT_STUDENT_PASS');
  await b.evaluate(()=>HaniRawCentralSync.sync());await b.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='ready');await b.locator('.hani-bottom-nav [data-hani-destination=settings]').click();await b.locator('#hani-owner-logout').waitFor();assert.equal(await b.locator('#hani-owner-logout').isVisible(),true);
  const oldToken=(await ic.cookies()).find(c=>c.name==='hani_session').value;const sibling=await ic.newPage();await sibling.goto(entry);await sibling.waitForFunction(()=>window.schoolStorage492?.readInitial()?.staff?.length>0);await b.bringToFront();await b.evaluate(async()=>{if(!window.HaniOfflineQueue)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/hani-offline-queue.js';s.onload=resolve;s.onerror=reject;document.head.append(s)});await HaniOfflineQueue.prepareDevice();HaniOfflineQueue.lock()});await b.locator('#hani-owner-logout').click();await b.waitForURL(origin+'/manzoomati.html',{timeout:25000});await sibling.waitForURL(origin+'/manzoomati.html',{timeout:10000});assert.equal((await b.request.get(origin+'/api/signing/me')).status(),401);await assert.rejects(auth.verify(oldToken),e=>e.status===401);assert.equal((await b.request.get(entry,{maxRedirects:0})).status()!==200,true);
  await b.getByRole('link',{name:'دخول المعلمين'}).click();await b.locator('#account').fill('raw-sync-teacher');await b.locator('#password').fill('SyntheticTeacher_492!');await b.locator('#enter').click();await b.locator('#home:not([hidden])').waitFor();const current=await (await b.request.get(origin+'/api/signing/me')).json();assert.equal(current.role,'teacher');assert.equal(current.id,'raw-sync-teacher');assert.equal((await b.request.get(entry,{maxRedirects:0})).status(),403);assert.equal(await b.evaluate(()=>typeof window.schoolStorage492),'undefined');assert.equal((await b.request.post(origin+'/api/signing/logout',{data:{expectedAccount:owner.id}})).status(),409);assert.equal((await b.request.get(origin+'/api/signing/me')).status(),200);assert.equal(await b.locator('#hani-owner-logout').count(),0);assert.equal(await b.evaluate(async()=>{try{await HaniOfflineQueue.unlockDevice();return false}catch{return true}}),true);console.log('HANI_OWNER_LOGOUT_ACTUAL_TEACHER_LOGIN_SAME_BROWSER_PASS');

 }finally{if(win)await win.close();if(ipad)await ipad.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
