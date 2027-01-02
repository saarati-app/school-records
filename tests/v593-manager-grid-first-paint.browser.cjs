'use strict';
// Regression: actual generated assets, synthetic manager only.
// A deliberately slow dynamic module and delayed preference read reveal whether
// the same grid briefly exposes the default card order before the saved one.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const {assets}=require('../server-development/clean-v5-assets.cjs');
const root=path.resolve(__dirname,'..'),origin='https://manager-grid-fixture.invalid',sha='1'.repeat(40),actor={id:'fixture-manager',role:'manager',school:'fixture-school',displayName:'مدير تجريبي'};
const material=assets(root,{HANI_PILOT_RELEASE_SHA:sha,HANI_PILOT_RELEASE_NUMBER:'593',HANI_PILOT_DEPLOYED_AT:'2027-01-02T02:00:00Z'});
const prefs={organizer:{timetable:{rank:-100,label:'جدول خاص'},records:{rank:100,label:'سجلات مخصصة'},'records-general':{rank:-100,label:'عام أول'},'records-daily':{rank:100,label:'يومي آخر'},'records-weekly':{parent:'other-files'}},favorites:[],termRemindersInitialized:true,reminders:[]};
const defaultHome=['records','absence-folder','letters','timetable','other-files'],savedHome=['timetable','absence-folder','letters','other-files','records'],defaultRecords=['records-daily','records-weekly','records-monthly','records-annual','records-general'],savedRecords=['records-general','records-monthly','records-annual','records-daily'];
const describe=page=>page.locator('[data-view] [data-folder-route]').evaluateAll(items=>items.filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').map(e=>({route:e.dataset.folderRoute,label:e.querySelector('strong').textContent})));
const routes=items=>items.map(x=>x.route);
test('managerGrid: never exposes default cards before saved order; aborted grid stays removed', {timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:1024,height:768},serviceWorkers:'block'});let moduleRequested=false,releaseModule,prefsRequested=false,releasePrefs,delayPrefs=false;
  const slowModule=new Promise(r=>releaseModule=r),slowPrefs=new Promise(r=>releasePrefs=r),page=await ctx.newPage();
  const reads=[];
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/clean-v5/extras.js'){moduleRequested=true;await slowModule;}
   const asset=material[u.pathname];if(asset)return route.fulfill({status:200,contentType:asset.type,body:asset.body});
   const json=(value,code=200)=>route.fulfill({status:code,contentType:'application/json',headers:{'X-Hani-Session-Account':actor.id},body:JSON.stringify(value)});
   if(req.method()!=='GET')return json({error:'diagnostic write denied'},405);
   if(u.pathname==='/api/signing/me')return json(actor);
   if(u.pathname==='/api/signing/academic-terms')return json({terms:[{academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07',revision:1}],secondTermRecords:false});
   if(u.pathname==='/api/signing/legacy-stage'){reads.push(u.pathname);if(delayPrefs){prefsRequested=true;await slowPrefs;}return json({revision:1,payload:{director:'مدير تجريبي',school:'مدرسة وهمية',cleanPreferences:prefs}});}
   if(u.pathname==='/api/signing/authority-grants')return json({enabled:false,grants:[]});
   if(u.pathname==='/api/signing/notification-summary')return json({count:0});
   return json({error:'fixture route unavailable'},404);
  });
  try{
   await page.goto(origin+'/clean-v5/index.html?role=manager');await page.locator('body[data-hani-font=ready]').waitFor();await page.locator('[data-view=home] .folder-grid[aria-busy=true]').waitFor();
   assert.ok(moduleRequested);const before=await describe(page);assert.deepEqual(routes(before),[]);assert.equal(await page.locator('#app').count(),1);assert.equal(await page.locator('#view').count(),1);assert.equal(await page.locator('.view-surface').count(),1);
   releaseModule();await page.waitForFunction(()=>document.querySelector('[data-view=home] [data-folder-route=timetable] strong')?.textContent==='جدول خاص');
   const after=await describe(page);assert.deepEqual(routes(after),savedHome);assert.equal(await page.locator('.view-surface').count(),1);
   console.log('ACTUAL_GRID_COLD_LOADING_THEN_SAVED',JSON.stringify({before:routes(before),after:routes(after),oneView:true}));
   // Expire the short canonical preference cache before navigating into a
   // different page, while preserving the already-loaded extras module.
   await new Promise(r=>setTimeout(r,8500));delayPrefs=true;
   await page.locator('[data-view=home] [data-folder-route=records]').click();await page.locator('[data-view=records] .folder-grid[aria-busy=true]').waitFor();
   const deadline=Date.now()+5000;while(!prefsRequested&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));assert.ok(prefsRequested);
   const nextBefore=await describe(page);assert.deepEqual(routes(nextBefore),[]);assert.equal(await page.locator('.view-surface').count(),1);
   // Navigate away before the pending response; it must not mount on another view.
   const oldGrid=await page.locator('[data-view=records] .folder-grid').elementHandle();
   await page.locator('#section-back').click();await page.locator('[data-view=home] .folder-grid').waitFor();
   assert.equal(await oldGrid.evaluate(e=>e.isConnected),false);
   releasePrefs();await page.locator('[data-view=home] [data-folder-route=records]').waitFor();assert.deepEqual(routes(await describe(page)),savedHome);
   assert.equal(await page.locator('[data-view=records]').count(),0);
   await page.locator('[data-view=home] [data-folder-route=records]').click();
   await page.waitForFunction(()=>document.querySelector('[data-view=records] [data-folder-route=records-general] strong')?.textContent==='عام أول');const nextAfter=await describe(page);assert.deepEqual(routes(nextAfter),savedRecords);assert.equal(await page.locator('.view-surface').count(),1);assert.equal(await page.locator('[data-view=records] [data-folder-route=records-weekly]').count(),0);
   console.log('ACTUAL_GRID_DELAYED_PREFS_LOADING_THEN_SAVED',JSON.stringify({before:routes(nextBefore),after:routes(nextAfter),oneView:true,reads:reads.length}));
   // After the validated cache expires, offline retains the saved same-account order.
   await new Promise(r=>setTimeout(r,8500));await ctx.setOffline(true);
   await page.locator('#section-back').click();await page.locator('[data-view=home] [data-folder-route=records]').waitFor();
   assert.deepEqual(routes(await describe(page)),savedHome);
   assert.equal(await page.locator('.view-surface').count(),1);console.log('ACTUAL_GRID_OFFLINE_VALIDATED_CACHE',JSON.stringify(savedHome));
  }finally{releaseModule();releasePrefs();await ctx.close();}
 }finally{await browser.close();}
});
for(const scenario of ['default','no-cache-failure'])test('managerGrid: '+scenario,{timeout:60000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:1024,height:768},serviceWorkers:'block'}),page=await ctx.newPage();let reads=0;
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
   const asset=material[u.pathname];if(asset)return route.fulfill({status:200,contentType:asset.type,body:asset.body});
   const json=(value,code=200)=>route.fulfill({status:code,contentType:'application/json',headers:{'X-Hani-Session-Account':actor.id},body:JSON.stringify(value)});
   if(req.method()!=='GET')return json({error:'fixture write denied'},405);
   if(u.pathname==='/api/signing/me')return json(actor);
   if(u.pathname==='/api/signing/academic-terms')return json({terms:[{academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07',revision:1}]});
   if(u.pathname==='/api/signing/legacy-stage'){reads++;return scenario==='default'?json({revision:1,payload:{cleanPreferences:{}}}):route.abort('internetdisconnected');}
   if(u.pathname==='/api/signing/authority-grants')return json({enabled:false,grants:[]});
   if(u.pathname==='/api/signing/notification-summary')return json({count:0});
   return json({},404);
  });
  await page.goto(origin+'/clean-v5/index.html?role=manager');await page.locator('[data-view=home] [data-folder-route=records]').waitFor();assert.deepEqual(routes(await describe(page)),defaultHome);
  const note=page.locator('.folder-grid [role=status]');assert.equal(await note.count(),scenario==='default'?0:1);
  if(scenario!=='default'){assert.match(await note.textContent(),/تعذر تحميل ترتيب الأقسام/);assert.ok(reads>=2);}
  await page.locator('[data-view=home] [data-folder-route=records]').click();await page.locator('[data-view=records] [data-folder-route=records-daily]').waitFor();assert.deepEqual(routes(await describe(page)),defaultRecords);
  assert.equal(await page.locator('.view-surface').count(),1);
  console.log('ACTUAL_GRID_DEFAULT_OR_EXPLICIT_OFFLINE',JSON.stringify({scenario,reads,oneView:true}));await ctx.close();
 }finally{await browser.close();}
});
