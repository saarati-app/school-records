'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
test('raw V5 retries transient script startup without faulting verified snapshots, and sync recovers', {timeout:150000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,win,ipad;
 try{
  for(const file of ['schema.sql','sessions.sql','legacy-stage.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('raw-sync-owner','raw-sync-fixture','manager'),('raw-sync-foreign','other-fixture','manager')");
  const owner={id:'raw-sync-owner'},auth=sessions(pool),stage=stageOpen(pool);
  const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',staff:[],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:{...seed,staff:[{id:'teacher-a',name:'معلم اختبار أول'}],v5TimetableReference:{fixture:'central reference'}}});
  const assets=originalV5Assets();
  for(const name of ['hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js'])assets['/'+name]={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',name))};
  assets['/hani-school-notices-runtime.json']={type:'application/json',body:Buffer.from(JSON.stringify({enabled:true}))};
  server=serve(signOpen(pool),auth,assets,{teacherPortfolio:{},legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>x.startsWith('/api/signing/v5-original/'))),legacyOwnerOnly:true,allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/api/signing/v5-original/index.html';
  win=await chromium.launch();ipad=await webkit.launch();
  for(const [browser,options,tag] of [[win,{viewport:{width:1280,height:800}},'chromium'],[ipad,{...devices['iPad Mini']},'webkit']]){
   const ctx=await browser.newContext({...options,serviceWorkers:'block'});
   await ctx.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
   await ctx.addInitScript(({seed})=>{if(!localStorage.getItem('school-idb-492-migrated')&&!localStorage.getItem('school-web-v1'))localStorage.setItem('school-web-v1',JSON.stringify({...seed,staff:[{id:'teacher-a',name:'معلم اختبار أول'}],v5TimetableReference:{fixture:'central reference'}}))},{seed});
   let blocked=true,assetFailures=0,assetSuccesses=0;
   await ctx.route('**/daily4992.js*',async route=>{if(blocked){assetFailures++;await route.abort('failed');return}assetSuccesses++;const original=await route.fetch();const body=(await original.text())+'\n;window.__bootDailyExecutions=(window.__bootDailyExecutions||0)+1;';await route.fulfill({response:original,body})});
   const page=await ctx.newPage();await page.goto(entry,{waitUntil:'domcontentloaded'});
   const waiting=page.locator('#hani-boot-cover[data-hani-boot-state="waiting"]');await waiting.waitFor({timeout:15000});
   assert.ok(assetFailures>=1);assert.equal(await page.locator('#storage492-error').count(),0);
   assert.equal(await page.evaluate(()=>schoolStorage492.failed),false);assert.equal(await page.evaluate(()=>schoolStorage492.state.verified),true);
   assert.deepEqual(await page.evaluate(()=>schoolStorage492.readInitial().staff.map(x=>x.id)),['teacher-a']);
   // No data reset/reload and no app interaction behind the boot gate.
   blocked=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));try{await page.locator('#hani-boot-cover').waitFor({state:'detached',timeout:15000})}catch(e){console.log('BOOT_RECOVERY_DIAGNOSTIC',tag,{assetFailures,assetSuccesses,cover:await page.locator('#hani-boot-cover').textContent()});throw e}
   await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
   assert.equal(await page.evaluate(()=>window.__bootDailyExecutions),1);
   assert.equal(await page.locator('#storage492-error').count(),0);
   assert.equal(await page.evaluate(()=>schoolStorage492.failed),false);
   // Real local commit followed by maintenance failure: red state, no central confirmation.
   let maintenance=true;await ctx.route('**/api/signing/legacy-stage',async route=>{if(maintenance){await route.fulfill({status:503,contentType:'application/json',body:'{"error":"fixture maintenance"}'});return}await route.continue()});
   const id='teacher-boot-'+tag;
   await page.evaluate(async id=>{db.staff.push({id,name:'معلم صيانة '+id,roles:[]});await writeSchool49(db);},id);
   await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.dataset.state==='offline');
   const state=page.locator('#hani-central-sync-state');assert.match(await state.innerText(),/غير متصل بالخادم.*محفوظة على الجهاز/);assert.doesNotMatch(await state.innerText(),/متزامن مع مرفقي/);
   assert.equal(await state.getByRole('button',{name:'حفظ نسخة الجهاز'}).isVisible(),false);
   assert.equal((await stage.read(owner)).payload.staff.some(x=>x.id===id),false);
   assert.equal(await page.evaluate(id=>schoolStorage492.readInitial().staff.some(x=>x.id===id),id),true);
   maintenance=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
   assert.equal((await stage.read(owner)).payload.staff.some(x=>x.id===id),true);
   assert.equal(await page.evaluate(()=>window.__bootDailyExecutions),1);
   console.log('HANI_RAW_BOOT_TRANSIENT_ASSET_RECOVERY_AND_LOCAL_CENTRAL_STATUS_PASS',tag);
   // Confirm a real 401 at the identity endpoint is distinguished from the
   // earlier HTTP 503; never reset storage or redirect on a transient response.
   let expired=true;await ctx.route('**/api/signing/me',async route=>{if(expired){await route.fulfill({status:401,contentType:'application/json',body:'{"error":"fixture expired session"}'});return}await route.continue()});
   await page.evaluate(()=>HaniRawCentralSync.sync());await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('انتهت جلسة المزامنة المركزية'));
   assert.equal(await page.evaluate(()=>schoolStorage492.failed),false);assert.equal(await page.evaluate(id=>schoolStorage492.readInitial().staff.some(x=>x.id===id),id),true);
   expired=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
   console.log('HANI_RAW_TRUE_IDENTITY_401_DISTINGUISHED_FROM_MAINTENANCE_PASS',tag);
   await ctx.close();
   // A genuinely malformed legacy snapshot must remain untouched and show the
   // real storage rescue gate, not retry UI or a success status.
   const corrupt=await browser.newContext({...options,serviceWorkers:'block'});await corrupt.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const raw='{"schema":1,"staff":false,"events":[]}';
   await corrupt.addInitScript(value=>localStorage.setItem('school-web-v1',value),raw);const damaged=await corrupt.newPage();await damaged.goto(entry,{waitUntil:'domcontentloaded'});
   await damaged.locator('#storage492-error').waitFor();assert.match(await damaged.locator('#storage492-error').innerText(),/توقف الحفظ لحماية السجلات/);assert.match(await damaged.locator('#storage492-error').innerText(),/بنية بيانات المدرسة غير صالحة/);
   assert.equal(await damaged.evaluate(()=>localStorage.getItem('school-web-v1')),raw);assert.equal(await damaged.evaluate(()=>schoolStorage492.failed),true);assert.equal(await damaged.locator('#hani-central-sync-state').count(),0);
   console.log('HANI_RAW_BOOT_CORRUPTED_SNAPSHOT_FAIL_CLOSED_PASS',tag);await corrupt.close();
  }
 }finally{if(win)await win.close();if(ipad)await ipad.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
