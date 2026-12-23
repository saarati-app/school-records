'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
test('actual raw V5 annual meetings route groups roles committees and preserves saved records', {timeout:90000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,win,ipad;
 try{
  for(const file of ['schema.sql','sessions.sql','legacy-stage.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('raw-sync-owner','raw-sync-fixture','manager'),('raw-sync-foreign','other-fixture','manager')");
  const owner={id:'raw-sync-owner'},auth=sessions(pool),stage=stageOpen(pool);
  const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',staff:[{id:'teacher-a',name:'معلم وكيل تجريبي',roles:['وكيل المدرسة']},{id:'teacher-b',name:'معلم مرشد تجريبي',roles:['الموجه الطلابي']},{id:'teacher-c',name:'معلم صحي تجريبي',roles:['المرشد الصحي']}],events:[],late:[],letters:[],meetings:[{id:'old-duty-meeting',period:0,title:'محضر قديم للوكيل',date:'2026-12-10',readySlot4998:JSON.stringify(['١٤٤٨',0,'duty-meeting','وكيل المدرسة']),people:[{id:'teacher-a',name:'معلم وكيل تجريبي'}],agenda:'محضر سابق'}],duties:[{id:'old-duty',period:0,title:'تكليف قديم للوكيل',date:'2026-12-10',readySlot4998:JSON.stringify(['١٤٤٨',0,'duty','وكيل المدرسة']),people:[{id:'teacher-a',name:'معلم وكيل تجريبي'}],tasks:'مهام سابقة'}],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
  const assets=originalV5Assets();
  for(const name of ['hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js'])assets['/'+name]={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',name))};
  assets['/hani-school-notices-runtime.json']={type:'application/json',body:Buffer.from(JSON.stringify({enabled:true}))};
  server=serve(signOpen(pool),auth,assets,{teacherPortfolio:{},legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>x.startsWith('/api/signing/v5-original/'))),legacyOwnerOnly:true,allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/api/signing/v5-original/index.html';
  win=await chromium.launch();ipad=await webkit.launch();const wc=await win.newContext({viewport:{width:1280,height:800}}),ic=await ipad.newContext({...devices['iPad Mini']});
  for(const c of [wc,ic])await c.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
  

  for(const ctx of [wc,ic]){
   const page=await ctx.newPage();await page.goto(entry);
   await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
   await page.locator('[data-go=records]').first().click();await page.locator('[data-go=cat3]').first().click();await page.locator('[data-go=meetings]').waitFor();
   assert.equal(await page.locator('#app button.tile').count(),1);
   await page.locator('[data-go=meetings]').click();
   await page.getByRole('button',{name:'الفترة الأولى',exact:true}).first().click();
   assert.equal(await page.locator('#app button.tile').count(),3);
   await page.getByRole('button',{name:'الاجتماعات العامة',exact:true}).click();
   assert.match(await page.locator('#app').innerText(),/اجتماع الاختبارات النهائية/);
   assert.match(await page.locator('#app').innerText(),/الاختبارات التحريرية/);
   assert.doesNotMatch(await page.locator('#app').innerText(),/اجتماع تشكيل اللجان المدرسية|اجتماع توزيع المهام الإدارية|اجتماع التعريف بالأوصاف الوظيفية/);
   const preview=page.locator('[data-template-preview="identity-13"]');await preview.waitFor();await preview.scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>document.querySelector('[data-template-preview="identity-13"]')?.naturalWidth>=848);
   await page.evaluate(()=>back());await page.getByRole('button',{name:'اجتماعات التكليف وتوزيع المهام والوصف الوظيفي',exact:true}).click();
   assert.match(await page.locator('#app').innerText(),/معلم وكيل تجريبي/);
   await page.getByRole('button',{name:/وكيل المدرسة — محفوظ/}).click();
   assert.equal(await page.getByRole('button',{name:'محضر قديم للوكيل',exact:true}).count(),1);
   assert.equal(await page.getByRole('button',{name:'تكليف قديم للوكيل',exact:true}).count(),1);
   assert.equal(await page.getByRole('button',{name:'معاينة وتصدير الملف المتكامل',exact:true}).count(),1);
   assert.equal(await page.getByRole('button',{name:'حفظ وفتح الملف المتكامل',exact:true}).count(),0);
   await page.evaluate(()=>back());await page.getByRole('button',{name:/الموجه الطلابي — جاهز للتعبئة/}).click();
   assert.deepEqual(await page.locator('#app input[type=checkbox]:checked').evaluateAll(x=>x.map(y=>y.value)),['teacher-b']);
   assert.equal(await page.getByText('٣. المهام والاختصاصات',{exact:true}).count(),1);
   await page.evaluate(()=>back());await page.getByRole('button',{name:/مدير المدرسة — جاهز للتعبئة/}).click();
   assert.deepEqual(await page.locator('#app input[type=checkbox]:checked').evaluateAll(x=>x.map(y=>y.value)),['principal']);
   await page.evaluate(()=>back());await page.evaluate(()=>back());await page.getByRole('button',{name:'اجتماعات اللجان والفرق وتشكيلها',exact:true}).click();
   const committee=page.locator('[data-group-template-preview="16"]');await committee.waitFor();await committee.scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>document.querySelector('[data-template-preview="identity-16"]')?.naturalWidth>=848);
   assert.match(await committee.innerText(),/ليست المستند الفعلي/);
   const meta=JSON.parse(await committee.getAttribute('data-meeting-group'));assert.deepEqual(meta,{year:'١٤٤٨',p:0,k:'comm',n:'اللجنة الإدارية'});assert.match(await committee.getAttribute('data-record-key'),/^meeting-group:/);
   assert.equal(await page.evaluate(o=>HaniMeetingGroups.open({...o,year:'invalid'}),meta),false);await committee.click();
   assert.match(await page.locator('#app').innerText(),/١\. محضر الاجتماع/);
   assert.match(await page.locator('#app').innerText(),/٢\. قرار التشكيل أو التكليف/);
   assert.match(await page.locator('#app').innerText(),/٣\. المهام والاختصاصات/);
   assert.deepEqual(await page.locator('#app input[type=checkbox]:checked').evaluateAll(x=>x.map(y=>y.value)),[]);
   assert.deepEqual(await page.evaluate(()=>[db.meetings.length,db.duties.length]),[1,1]);
   console.log('HANI_MEETING_INTEGRATED_ROUTE_AND_ROLE_IDS_PASS',ctx===wc?'Chromium':'WebKit');
  }
  const stored=await stage.read(owner);assert.deepEqual(stored.payload.meetings,seed.meetings);assert.deepEqual(stored.payload.duties,seed.duties);
 }finally{if(win)await win.close();if(ipad)await ipad.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
