'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
test('raw V5 automatically propagates four teachers despite unrelated conflict without overwriting duplicates', {timeout:150000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,win,ipad;
 try{
  // The preceding raw browser journey may already have installed the exact
  // synthetic schema in this disposable database. No production database is used.
  const check=(await pool.query("SELECT to_regclass('public.hani_sign_accounts') AS accounts, to_regclass('public.hani_sign_sessions') AS sessions, to_regclass('public.hani_legacy_stage') AS stage")).rows[0];
  if(!check.accounts&&!check.sessions&&!check.stage){for(const file of ['schema.sql','sessions.sql','legacy-stage.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));}
  else assert.ok(check.accounts&&check.sessions&&check.stage,'synthetic schema must be fully initialized');
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('roster-conflict-owner','roster-conflict-fixture','manager'),('roster-conflict-foreign','roster-other-fixture','manager')");
  const owner={id:'roster-conflict-owner'},auth=sessions(pool),stage=stageOpen(pool);
  const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',staff:[],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:{...seed,school:'نسخة الخادم الاصطناعية',staff:[{id:'teacher-a',name:'معلم اختبار أول'},{id:'teacher-b',name:'معلم اختبار ثان'}],v5TimetableReference:{fixture:'central reference'}}});
  const assets=originalV5Assets();for(const [key,value] of Object.entries(assets))if(key.startsWith('/api/signing/v5-original/'))assets[key.replace('/v5-original/','/v5/')]=value;
  for(const name of ['hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js','hani-offline-queue.js','manzoomati.html'])assets['/'+name]={type:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',name))};
  assets['/hani-school-notices-runtime.json']={type:'application/json',body:Buffer.from(JSON.stringify({enabled:true}))};
  server=serve(signOpen(pool),auth,assets,{teacherPortfolio:{},legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>/^\/api\/signing\/v5(?:-original)?\//.test(x))),legacyOwnerOnly:true,allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/api/signing/v5/index.html';
  win=await chromium.launch();ipad=await webkit.launch();const wc=await win.newContext({viewport:{width:1280,height:800}}),ic=await ipad.newContext({...devices['iPad Mini']});
  for(const c of [wc,ic])await c.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
  await wc.addInitScript(({seed})=>{if(!localStorage.getItem('school-idb-492-migrated')&&!localStorage.getItem('school-web-v1'))localStorage.setItem('school-web-v1',JSON.stringify({...seed,school:'نسخة ويندوز الاصطناعية',staff:[{id:'teacher-a',name:'معلم اختبار أول'},{id:'teacher-b',name:'معلم اختبار ثان'},{id:'teacher-c',name:'معلم اختبار ثالث'},{id:'teacher-d',name:'معلم اختبار رابع'}]}))},{seed});
  await ic.addInitScript(({seed})=>{if(!localStorage.getItem('school-idb-492-migrated')&&!localStorage.getItem('school-web-v1'))localStorage.setItem('school-web-v1',JSON.stringify({...seed,staff:[{id:'teacher-ipad-initial',name:'معلم أضيف من الآيباد قبل الربط'}]}))},{seed});
  const a=await wc.newPage(),b=await ic.newPage();
  await b.goto(entry);await b.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===3&&document.querySelector('#hani-central-sync-state')?.dataset.state==='ready');
  await a.goto(entry);
  await b.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===5,undefined,{timeout:25000});
  assert.equal(await a.evaluate(()=>db.school),'نسخة ويندوز الاصطناعية');
  assert.equal(await b.evaluate(()=>db.school),'نسخة الخادم الاصطناعية');
  assert.equal((await stage.read(owner)).payload.staff.length,5);await a.waitForFunction(()=>db.staff.some(x=>x.id==='teacher-ipad-initial'));
  await a.evaluate(async()=>{draft={id:'unsaved-teacher-fixture'};db.staff.push({id:'duplicate',name:'معلم اختبار أول'},{id:'teacher-e',name:'معلم اختبار خامس'});await writeSchool49(db)});
  await b.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===6,undefined,{timeout:25000});
  const saved=await stage.read(owner);
  assert.equal(saved.payload.staff.some(x=>x.id==='duplicate'),false);
  assert.equal(saved.payload.school,'نسخة الخادم الاصطناعية');
  assert.equal(await a.evaluate(()=>db.staff.some(x=>x.id==='duplicate')),true);
  assert.equal(await a.evaluate(()=>db.school),'نسخة ويندوز الاصطناعية');assert.equal(await a.evaluate(()=>draft.id),'unsaved-teacher-fixture');await a.evaluate(()=>{draft=null});
  assert.equal(await a.locator('#hani-central-sync-state').getByRole('button',{name:'مزامنة الآن'}).count(),0);
  // The iPad is now independently edited while Windows retains its duplicate.
  // Both new IDs and an already-confirmed existing row must flow back automatically.
  await b.evaluate(async()=>{db.staff.find(x=>x.id==='teacher-c').subject='iPad editing';db.staff.push({id:'ipad-duplicate',name:'معلم اختبار ثان\u200f',roles:['معلم','وكيل']},{id:'teacher-f',name:'معلم اختبار سادس'});await writeSchool49(db)});
  await a.waitForFunction(()=>typeof db!=='undefined'&&db.staff.some(x=>x.id==='teacher-f')&&db.staff.find(x=>x.id==='teacher-c')?.subject==='iPad editing',undefined,{timeout:25000});
  await b.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='attention');
  assert.equal(await b.evaluate(()=>db.staff.some(x=>x.id==='ipad-duplicate')),true);
  assert.equal(await a.evaluate(()=>db.staff.some(x=>x.id==='ipad-duplicate')),false);
  assert.equal((await stage.read(owner)).payload.staff.some(x=>x.id==='ipad-duplicate'),false);
  assert.equal(await b.locator('#hani-central-sync-state details').isVisible(),false);
  const badge=b.locator('[data-hani-destination=settings] .hani-technical-badge');await badge.waitFor();const count=Number(await badge.textContent());assert.equal(count,1,'one roster identity conflict rather than a duplicate generic count');await b.evaluate(()=>{db.rawRetiredStaff2026=[{id:'retired-synthetic',profile:{name:'منقول تجريبي'},vacancies:[{kind:'duty',role:'خبير تجريبي'},{kind:'duty',role:'خبير تجريبي'}]}];draw()});await b.waitForFunction(n=>Number(document.querySelector('.hani-technical-badge')?.textContent)===n+1,count);assert.equal(await b.locator('#teacherRetirementVacancies').count(),0);await b.locator('.hani-bottom-nav [data-hani-destination=settings]').click();await b.locator('#hani-technical-notifications #teacherRetirementVacancies li').waitFor();assert.equal(await b.locator('#teacherRetirementVacancies li').count(),1);assert.equal(await b.locator('#hani-central-sync-state details').isVisible(),true);
  await b.locator('#hani-central-sync-state details summary').click();
  assert.match(await b.locator('#hani-central-sync-state details').innerText(),/ipad-duplicate/);
  assert.match(await b.locator('#hani-central-sync-state details').innerText(),/teacher-b/);
  // Existing Windows edit and another addition return to iPad, despite the retained conflicts.
  await a.evaluate(async()=>{db.staff.find(x=>x.id==='teacher-d').subject='Windows editing';db.staff.push({id:'teacher-g',name:'معلم اختبار سابع'});await writeSchool49(db)});
  await b.waitForFunction(()=>typeof db!=='undefined'&&db.staff.some(x=>x.id==='teacher-g')&&db.staff.find(x=>x.id==='teacher-d')?.subject==='Windows editing',undefined,{timeout:25000});
  assert.equal(await b.locator('#hani-central-sync-state').getAttribute('data-state'),'attention');
  // The user explicitly removes the extra LOCAL id (native commit equivalent); the
  // canonical central teacher remains. No inference or deletion by name.
  await b.evaluate(async()=>{db.rawRetiredStaff2026=[];db.staff=db.staff.filter(x=>x.id!=='ipad-duplicate');await writeSchool49(db)});
  await b.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='ready',undefined,{timeout:25000});
  await b.waitForFunction(()=>!document.querySelector('.hani-technical-badge'));const end=await stage.read(owner);assert.equal(end.payload.staff.some(x=>x.id==='teacher-b'),true);assert.equal(end.payload.staff.some(x=>x.id==='ipad-duplicate'),false);
  assert.equal(end.payload.staff.find(x=>x.id==='teacher-c').subject,'iPad editing');assert.equal(end.payload.staff.find(x=>x.id==='teacher-d').subject,'Windows editing');
  assert.equal(await a.evaluate(()=>db.staff.some(x=>x.id==='duplicate')),true);
  assert.equal(await a.locator('#hani-central-sync-state').getAttribute('data-state'),'attention');

  // Two fresh real browser views of the same central owner. Select exact
  // schedule and role/subject conflicts independently, never overwrite the other.
  await b.evaluate(async()=>{const t=db.staff.find(x=>x.id==='teacher-c');t.subject='base';t.roles=['معلم'];db.schedule20??={};db.schedule20['fixture-resolution']={assign:{'teacher-c':{لغتي:[1]},'teacher-d':{علوم:[5]}}};await writeSchool49(db);await HaniRawCentralSync.sync()});
  await b.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='ready');const cc=await win.newContext({viewport:{width:1280,height:800}});await cc.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const c=await cc.newPage();await c.goto(origin+'/api/signing/v5-original/index.html');await c.waitForFunction(()=>db.staff.some(x=>x.id==='teacher-c'&&x.subject==='base')&&document.querySelector('#hani-central-sync-state')?.dataset.state==='ready');
  await cc.setOffline(true);await c.evaluate(async()=>{const t=db.staff.find(x=>x.id==='teacher-c');t.subject='لغتي';t.roles=['معلم','وكيل'];db.schedule20['fixture-resolution'].assign['teacher-c'].لغتي=[2];await writeSchool49(db)});
  await b.evaluate(async()=>{const t=db.staff.find(x=>x.id==='teacher-c');t.subject='علوم';t.roles=['معلم','مرشد'];db.schedule20['fixture-resolution'].assign['teacher-c'].لغتي=[6];await writeSchool49(db);await HaniRawCentralSync.sync()});await b.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='ready');
  await cc.setOffline(false);await c.evaluate(()=>HaniRawCentralSync.sync());await c.waitForFunction(()=>Number(document.querySelector('#hani-central-sync-state')?.dataset.issueCount)===2);await c.locator('.hani-bottom-nav [data-hani-destination=settings]').click();await c.locator('#hani-central-sync-state details > summary').first().click();
  const schedule=c.locator('[data-hani-conflict-choice=schedule20]'),roster=c.locator('[data-hani-conflict-choice=staff]');await schedule.getByRole('button',{name:'اعتماد نسخة الخادم',exact:true}).click();await c.waitForFunction(()=>Number(document.querySelector('#hani-central-sync-state')?.dataset.issueCount)===1);
  const interim=await stage.read(owner);assert.deepEqual(interim.payload.schedule20['fixture-resolution'].assign['teacher-c'].لغتي,[6]);assert.equal(interim.payload.staff.find(x=>x.id==='teacher-c').subject,'علوم');assert.deepEqual(interim.payload.rawSyncRecovery2026[0].fields[0].losing.value,[2]);assert.deepEqual(interim.payload.schedule20['fixture-resolution'].assign['teacher-d'].علوم,[5]);
  await roster.getByRole('button',{name:'اعتماد نسخة هذا الجهاز',exact:true}).click();await c.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='ready');const final=await stage.read(owner);assert.equal(final.payload.staff.find(x=>x.id==='teacher-c').subject,'لغتي');assert.deepEqual(final.payload.staff.find(x=>x.id==='teacher-c').roles,['معلم','وكيل']);assert.deepEqual(final.payload.schedule20['fixture-resolution'].assign['teacher-c'].لغتي,[6]);assert.equal(final.payload.rawSyncRecovery2026.length,2);assert.ok(final.payload.rawSyncRecovery2026[1].fields.some(x=>x.losing.value==='علوم'));assert.equal(await c.locator('.hani-technical-badge').count(),0);assert.equal(await c.getByRole('button',{name:'تنزيل نسخ الاختلافات المحفوظة'}).isVisible(),true);
  const stale=await c.request.post(origin+'/api/signing/legacy-stage/resolve-conflict',{data:{id:'00000000-0000-4000-8000-000000000001',revision:interim.revision,expectedAccount:owner.id,expectedSchool:'roster-conflict-fixture',choice:'local',items:[{tokens:['staff',{id:'teacher-c'},'subject'],local:{present:true,value:'stale'},remote:{present:true,value:'علوم'}}]}});assert.equal(stale.status(),409);assert.equal((await stage.read(owner)).payload.staff.find(x=>x.id==='teacher-c').subject,'لغتي');const foreignToken=await auth.issue('roster-conflict-foreign');assert.equal((await c.request.post(origin+'/api/signing/legacy-stage/resolve-conflict',{headers:{Authorization:'Bearer '+foreignToken},data:{}})).status(),403);const history=await pool.query('SELECT payload FROM hani_legacy_stage_history WHERE school=$1 AND revision IN ($2,$3)',['roster-conflict-fixture',interim.revision,final.revision]);assert.equal(history.rowCount,2);const stalePayload=structuredClone(final.payload);stalePayload.rawSyncRecovery2026=[{id:'forged-archive-not-imported'}];await stage.write(owner,{revision:final.revision,expectedAccount:owner.id,payload:stalePayload});assert.equal((await stage.read(owner)).payload.rawSyncRecovery2026.length,2);assert.ok(!(await stage.read(owner)).payload.rawSyncRecovery2026.some(x=>x.id==='forged-archive-not-imported'));await c.evaluate(()=>HaniRawCentralSync.sync());await c.waitForFunction(()=>document.querySelector('#hani-central-sync-state')?.dataset.state==='ready');
  await c.getByRole('button',{name:'تسجيل الخروج',exact:true}).click();await c.waitForURL(origin+'/manzoomati.html',{timeout:25000});assert.equal((await c.request.get(origin+'/api/signing/me')).status(),401);console.log('HANI_SCOPED_CONFLICT_CHOICES_RECOVERY_CAS_LOGOUT_PASS');
  const capOwner={id:'roster-conflict-foreign'},near={...seed,schedule20:{limit:{assign:{a:{علوم:[2]}}}},fixturePadding:''};near.fixturePadding='x'.repeat(1999900-Buffer.byteLength(JSON.stringify(near)));await stage.write(capOwner,{revision:0,expectedAccount:capOwner.id,payload:near});const capBase=await stage.read(capOwner);const beforeBytes=Buffer.byteLength(JSON.stringify(capBase.payload));assert.ok(beforeBytes<2000000&&beforeBytes>1999800);await assert.rejects(stage.resolveConflict(capOwner,{id:'00000000-0000-4000-8000-000000000002',revision:capBase.revision,expectedAccount:capOwner.id,expectedSchool:'roster-other-fixture',choice:'remote',items:[{tokens:['schedule20','limit','assign','a','علوم'],local:{present:true,value:[1]},remote:{present:true,value:[2]}}]}),e=>e.status===413);const capAfter=await stage.read(capOwner);assert.equal(capAfter.revision,capBase.revision);assert.equal(capAfter.payload.rawSyncRecovery2026,undefined);assert.deepEqual(capAfter.payload.schedule20,capBase.payload.schedule20);console.log('HANI_CONFLICT_RECOVERY_SIZE_CAP_ROLLBACK_PASS');
  console.log('HANI_RAW_V5_AUTO_ROSTER_PARTIAL_CONFLICT_WINDOWS_IPAD_PASS');
  console.log('HANI_RAW_V5_BIDIRECTIONAL_EXISTING_EDITS_AND_DUPLICATE_REVIEW_PASS');
 }finally{if(win)await win.close();if(ipad)await ipad.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});