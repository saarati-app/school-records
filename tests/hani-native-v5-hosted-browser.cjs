'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{webkit}=require('playwright'),{hostedV5Assets}=require('../server-development/start.cjs'),{serve}=require('../server-development/sequential-http.cjs');
test('native V5 assets boot in owner-only synthetic route on iPad and iPhone WebKit without cloud configuration',{timeout:90000},async()=>{
 const assets=hostedV5Assets(),owner={id:'synthetic-owner',role:'manager',school:'synthetic'};
 const auth={verify:async t=>{if(t!=='a'.repeat(64))throw Object.assign(Error('Unauthorized'),{status:401});return owner},profile:async a=>a};
 const ownerDashboard={allowed:async a=>a.id===owner.id,summary:async()=>({progress:{status:'fresh',counters:{principal:{done:6,total:25,remaining:19},new_requests:{done:0,total:12,remaining:12}}},records:{saved:2,archived:1},activity:{total:3},release:'a'.repeat(40)})},legacyStage={read:async()=>({revision:0,payload:null}),preview:async()=>({revision:0,inventory:null})};
 const server=serve({},auth,assets,{ownerDashboard,ownerProtectedAssets:new Set(Object.keys(assets)),legacyOwnerOnly:true,legacyStage,allowInsecureDevelopment:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{browser=await webkit.launch();const origin='http://127.0.0.1:'+server.address().port;
 for(const viewport of [{width:1024,height:768},{width:390,height:844}]){
  const context=await browser.newContext({viewport});await context.addCookies([{name:'hani_session',value:'a'.repeat(64),url:origin+'/api/signing',httpOnly:true}]);const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));const response=await page.goto(origin+'/api/signing/v5/index.html');assert.equal(response.status(),200);await page.waitForFunction(()=>window.schoolStorage492?.state?.verified===true&&!!document.getElementById('app'),{timeout:25000});assert.match(await page.title(),/5\.0\.0\.0/);assert.equal(await page.evaluate(()=>Object.keys(window.SCHOOL_CLOUD||{}).length),0);assert.equal(await page.evaluate(()=>localStorage.getItem('school-web-v1')),null);const disclosure=page.locator('aside details');await disclosure.locator('summary').filter({hasText:'القبول'}).click();assert.equal(await disclosure.evaluate(e=>e.open),true);assert.match(await disclosure.textContent(),/البنود المقبولة 6 \/ 25/);assert.equal(await disclosure.getByRole('link',{name:'تفاصيل عدادات التطوير'}).getAttribute('href'),'/api/signing/owner-project.html');await page.getByRole('link',{name:'بوابة مدير المدرسة'}).waitFor();assert.equal(await page.getByRole('link',{name:'استعادة اسم المستخدم أو كلمة المرور'}).getAttribute('href'),'/hani-account-recovery.html');await page.evaluate(()=>go('meetings'));const catalog=page.locator('#meetingCatalog4991');assert.equal(await catalog.locator('button').count(),16);await catalog.locator('button').nth(5).click();assert.equal(await page.locator('[name=meetingPeople]:checked').count(),0);assert.equal(await page.locator('[name=decisions4991]').inputValue(),'');assert.ok((await page.locator('[name=agenda4991]').inputValue()).length>20);assert.equal(await page.locator('[name=time]').count(),1);assert.deepEqual(errors,[]);await context.close();
 }
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});

test('two actual WebKit browser contexts save and restore V5 snapshot through isolated PostgreSQL',{timeout:120000,skip:!process.env.HANI_NATIVE_TEST_DB},async()=>{
 const {Pool}=require('pg'),fs=require('node:fs'),path=require('node:path'),pool=new Pool({connectionString:process.env.HANI_NATIVE_TEST_DB});
 const owner={id:'synthetic-owner',role:'manager',school:'synthetic'};let server,browser;
 try{
  await pool.query("CREATE TABLE hani_sign_accounts(id text PRIMARY KEY,school text,role text,active boolean DEFAULT true)");
  await pool.query("INSERT INTO hani_sign_accounts VALUES ('synthetic-owner','synthetic','manager',true)");
  await pool.query(fs.readFileSync(path.join(__dirname,'../server-development/legacy-stage.sql'),'utf8'));
  const assets=hostedV5Assets(),legacyStage=require('../server-development/legacy-stage.cjs').open(pool),auth={verify:async t=>{if(t!=='a'.repeat(64))throw Object.assign(Error('Unauthorized'),{status:401});return owner},profile:async a=>a},ownerDashboard={allowed:async a=>a.id===owner.id,summary:async()=>({progress:{status:'fresh',counters:{principal:{done:1,total:3}}},records:{saved:0,archived:0},activity:{total:0},release:'0'.repeat(40)})};
  server=serve({},auth,assets,{ownerDashboard,ownerProtectedAssets:new Set(Object.keys(assets)),legacyOwnerOnly:true,legacyStage,allowInsecureDevelopment:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;browser=await webkit.launch();
  async function device(viewport){const c=await browser.newContext({viewport});await c.addCookies([{name:'hani_session',value:'a'.repeat(64),url:origin+'/api/signing',httpOnly:true}]);const page=await c.newPage();await page.goto(origin+'/api/signing/v5/index.html');await page.waitForFunction(()=>window.schoolStorage492?.state?.revision>0);return page}
  const tablet=await device({width:1024,height:768});
  await tablet.evaluate(async()=>{const s=window.schoolStorage492,d=s.readInitial();d.staff.push({...d.staff[0],id:'synthetic-sync-marker',name:'اختبار مزامنة اصطناعي'});await s.write(d)});
  await tablet.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'}).click();
  await tablet.getByText('تم حفظ النسخة التجريبية المركزية — إصدار 1').waitFor();
  const db=await pool.query("SELECT revision,payload FROM hani_legacy_stage WHERE school='synthetic'");assert.equal(db.rows[0].revision,1);assert.ok(db.rows[0].payload.staff.some(s=>s.id==='synthetic-sync-marker'));
  const phone=await device({width:390,height:844});
  await phone.getByRole('button',{name:'استعادة النسخة المركزية محليًا'}).waitFor();
  assert.equal(await phone.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'}).isDisabled(),true);
  phone.on('dialog',dialog=>dialog.accept());await phone.getByRole('button',{name:'استعادة النسخة المركزية محليًا'}).click();
  await phone.waitForFunction(()=>window.schoolStorage492?.readInitial()?.staff?.some(s=>s.id==='synthetic-sync-marker')===true);
  await phone.getByRole('button',{name:'إيقاف الحفظ التلقائي التجريبي'}).waitFor();await tablet.evaluate(async()=>{const s=window.schoolStorage492,d=s.readInitial();d.staff.push({...d.staff[0],id:'synthetic-sync-second',name:'تحديث مزامنة اصطناعي'});await s.write(d)});await tablet.evaluate(()=>window.dispatchEvent(new Event('online')));await tablet.getByText('تم حفظ النسخة التجريبية المركزية — إصدار 2').waitFor();await phone.waitForFunction(()=>window.schoolStorage492?.readInitial()?.staff?.some(s=>s.id==='synthetic-sync-second')===true,{},{timeout:30000});const history=await pool.query("SELECT count(*)::int AS n FROM hani_legacy_stage_history WHERE school='synthetic'");assert.equal(history.rows[0].n,2);
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});

