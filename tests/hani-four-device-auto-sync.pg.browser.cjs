'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
test('four independent V5 devices automatically converge on latest teacher name, including stale reconnect, without manual sync',{timeout:180000},async()=>{
 const u=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(u.hostname)||(process.env.GITHUB_ACTIONS==='true'&&u.hostname==='postgres'));assert.equal(u.pathname,'/hani_raw_sync');assert.equal(u.username,'hani_test');
 const pool=new Pool({connectionString:u.href}),browsers=[];let server;
 try{
  for(const file of ['schema.sql','sessions.sql','legacy-stage.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
  const owner={id:'four-device-manager'},school='four-device-synthetic';await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager')",[owner.id,school]);
  const auth=sessions(pool),stage=stageOpen(pool),seed={schema:1,school:'مدرستي الاصطناعية',director:'مدير تجريبي',year:'١٤٤٨',staff:[],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
  const assets=originalV5Assets();for(const name of ['hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js'])assets['/'+name]={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',name))};assets['/hani-school-notices-runtime.json']={type:'application/json',body:Buffer.from(JSON.stringify({enabled:true}))};
  server=serve(signOpen(pool),auth,assets,{teacherPortfolio:{},legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>x.startsWith('/api/signing/v5-original/'))),legacyOwnerOnly:true,allowInsecureDevelopment:true});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/api/signing/v5-original/index.html';
  const specs=[[chromium,{viewport:{width:1280,height:850}}],[webkit,devices['iPad Mini']],[webkit,devices['iPhone 13']],[chromium,{viewport:{width:800,height:1024}}]];
  const contexts=[],pages=[];for(const [engine,config] of specs){const browser=await engine.launch();browsers.push(browser);const ctx=await browser.newContext(config);contexts.push(ctx);await ctx.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();pages.push(page);await page.goto(entry);await page.waitForFunction(()=>typeof db!=='undefined'&&document.querySelector('#hani-central-sync-state')?.dataset.state==='ready');}
  for(const page of pages){await page.locator('button[data-hani-destination="settings"]').click();await page.locator('#app [data-go="staff"]').click();assert.equal(await page.locator('[data-act="staffEdit"]').count(),0);}
  const names=['معلم اختبار واحد','معلم اختبار اثنين','معلم اختبار ثلاثة','معلم اختبار أربعة','معلم اختبار خمسة'];
  for(const name of names){await pages[0].locator('[data-act="newStaff"]').click();await pages[0].locator('#editor [name="name"]').fill(name);await pages[0].locator('#editor button[type="submit"]').click();await pages[0].locator('[data-act="staffEdit"]').filter({hasText:name}).waitFor();}
  await Promise.all(pages.slice(1).map(page=>page.waitForFunction(names=>names.every(n=>db.staff.some(x=>x.name===n))&&document.querySelectorAll('[data-act=staffEdit]').length===5,names,{timeout:25000})));
  const first=await stage.read(owner);assert.equal(first.payload.staff.length,5);const target=first.payload.staff.find(x=>x.name===names[2]);assert.ok(target);
  await contexts[3].setOffline(true);const newer='معلم اختبار ثلاثة بعد التعديل';
  await pages[2].locator('[data-act="staffEdit"][data-id="'+target.id+'"]').click();await pages[2].locator('#editor [name="name"]').fill(newer);const started=Date.now();await pages[2].locator('#editor button[type="submit"]').click();
  await Promise.all([pages[0],pages[1],pages[2]].map(page=>page.waitForFunction(({id,newer})=>db.staff.length===5&&db.staff.find(x=>x.id===id)?.name===newer&&document.querySelectorAll('[data-act=staffEdit]').length===5,{id:target.id,newer},{timeout:25000})));
  const elapsed=Date.now()-started;assert.ok(elapsed<25000);const second=await stage.read(owner);assert.ok(second.revision>first.revision);assert.equal(second.payload.staff.find(x=>x.id===target.id).name,newer);
  assert.equal(await pages[3].evaluate(id=>db.staff.find(x=>x.id===id).name,target.id),names[2]);await contexts[3].setOffline(false);
  await pages[3].waitForFunction(({id,newer})=>db.staff.find(x=>x.id===id)?.name===newer&&document.querySelectorAll('[data-act=staffEdit]').length===5,{id:target.id,newer},{timeout:25000});
  await pages[0].reload();await pages[0].waitForFunction(({id,newer})=>typeof db!=='undefined'&&db.staff.find(x=>x.id===id)?.name===newer,{id:target.id,newer},{timeout:25000});
  const final=await stage.read(owner);assert.equal(final.payload.staff.find(x=>x.id===target.id).name,newer);assert.equal(final.payload.staff.length,5);assert.ok(final.revision>=second.revision);
  for(const page of pages)assert.equal(await page.locator('#hani-central-sync-state').getByRole('button',{name:'مزامنة الآن'}).count(),0);
  console.log('HANI_FOUR_DEVICE_AUTO_SYNC_NEWEST_NAME_STALE_RECONNECT_PASS elapsed_ms='+elapsed+' central_revision='+final.revision);
 }finally{for(const browser of browsers)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});