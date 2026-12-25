'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
test('raw manager app discovers successive releases without signing out and protects open and encrypted drafts', {timeout:160000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,win,ipad;
 try{
  for(const file of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('release-owner','release-fixture','manager'),('release-teacher','release-fixture','teacher')");
  const owner={id:'release-owner'},auth=sessions(pool),stage=stageOpen(pool);await auth.provision(owner.id,'SyntheticRelease_492!');
  const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',staff:[{id:'t1',name:'معلم تجريبي'}],students:[],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
  const assets=Object.assign(require('../server-development/start.cjs').assets(),originalV5Assets(),require('../server-development/offline-shell-assets.cjs').assets(path.join(__dirname,'..')));
  const prefix='/api/signing/v5-original/',raw=require('../server-development/hosted-app-surface.cjs').apply(assets[prefix+'index.html'].body.toString('utf8'));
  let ver=0;
  function publish(number){ver=number;const sha=number.toString(16).padStart(40,'0'),deployedAt='2026-12-25T09:'+String(number).padStart(2,'0')+':00Z';assets[prefix+'index.html'].body=Buffer.from(require('../server-development/raw-release-badge.cjs').apply(raw,sha,deployedAt,String(number)));assets[prefix+'release.json']={type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify({sha,deployedAt,number:String(number)}))};return sha;}
  publish(31);
  const originalRead=stage.read.bind(stage);let delay=0;stage.read=async(...args)=>{if(delay)await new Promise(r=>setTimeout(r,delay));return originalRead(...args)};
  assets['/hani-school-notices-runtime.json']={type:'application/json',body:Buffer.from('{"enabled":true}')};
  server=serve(signOpen(pool),auth,assets,{legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>x.startsWith(prefix))),legacyOwnerOnly:true,protectedAssets:new Set(),allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+prefix+'index.html';
  win=await chromium.launch();ipad=await webkit.launch();
  for(const [browser,options,tag] of [[win,{viewport:{width:1280,height:800}},'chromium'],[ipad,{...devices['iPad Mini']},'webkit']]){
   const first=publish(31),ctx=await browser.newContext({...options});
   await ctx.addInitScript(()=>{try{Object.defineProperty(navigator,'standalone',{get:()=>true,configurable:true})}catch{}});
   const token=await auth.issue(owner.id);await ctx.addCookies([{name:'hani_session_manager',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);
   const p=await ctx.newPage();let navs=0,loginCalls=0;p.on('framenavigated',f=>{if(f===p.mainFrame())navs++});p.on('request',r=>{if(r.method()==='POST'&&/\/api\/signing\/(?:multi-login|role-login|login|logout|role-logout)$/.test(new URL(r.url()).pathname))loginCalls++});
   await p.goto(entry,{waitUntil:'domcontentloaded'});const ready=()=>p.waitForFunction(()=>window.HaniRawCentralSync&&document.getElementById('hani-central-sync-state')?.dataset.state==='ready',{},{timeout:30000});
   await ready();await p.waitForFunction(()=>document.getElementById('hani-release-pending')?.dataset.releaseState==='current');
   assert.equal(await p.locator('#haniPublishedRelease').getAttribute('data-release'),first);
   await p.locator('[data-hani-home-action=refresh]').click();await p.waitForFunction(()=>document.getElementById('hani-release-pending')?.dataset.releaseState==='current');
   const startNavs=navs;
   // Actual editable raw draft and a real encrypted local owner draft.
   await p.evaluate(async()=>{await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/hani-offline-queue.js';s.onload=resolve;s.onerror=reject;document.head.append(s)});await HaniOfflineQueue.prepareDevice();await HaniOfflineQueue.captureOwnerDrafts();window.localReleaseDraft=await HaniOfflineQueue.saveOwnerDraft({kind:'letter',recipient:'تجريبي',title:'مسودة لا تفقد',body:'حفظ محلي'});HaniOfflineQueue.lock();draft={id:'unsaved-release-draft',text:'لا يفقد'};});
   const second=publish(32);await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await p.waitForFunction(()=>document.getElementById('hani-release-pending')?.textContent.includes('V5.32'));
   assert.match(await p.locator('#hani-release-pending').textContent(),/V5\.31.*V5\.32/);await p.waitForTimeout(2300);assert.equal(navs,startNavs);assert.equal(await p.evaluate(()=>draft.text),'لا يفقد');
   await p.evaluate(()=>{draft=null;renderedDraft=null;draw();});await p.evaluate(()=>HaniRawCentralSync.checkRelease(true));
   await p.waitForFunction(()=>document.getElementById('hani-release-pending')?.textContent.includes('مسودات تحتاج مراجعة'),{},{timeout:20000});
   assert.equal(navs,startNavs);assert.equal(await p.evaluate(async()=>{await HaniOfflineQueue.unlockDevice();return (await HaniOfflineQueue.ownerDrafts()).drafts[0].title}),'مسودة لا تفقد');
   await p.evaluate(async()=>{await HaniOfflineQueue.removeOwnerDraft(window.localReleaseDraft);HaniOfflineQueue.lock();});
   // Manual request while a regular poll is in flight, then automatic retry.
   delay=700;await p.evaluate(()=>{void HaniRawCentralSync.sync();});await p.locator('[data-hani-home-action=refresh]').click();await p.locator('[data-hani-home-action=refresh]').click();delay=0;
   await p.waitForFunction(x=>document.getElementById('haniPublishedRelease')?.dataset.release===x,second,{timeout:35000});await ready();await p.waitForFunction(()=>document.getElementById('hani-release-pending')?.dataset.releaseState==='current');
   assert.equal(new URL(p.url()).pathname,prefix+'index.html');assert.equal(await p.evaluate(()=>document.getElementById('haniVisibleVersion').textContent),'V5.32');assert.equal(await p.evaluate(async()=>{const who=await (await fetch('/api/signing/me')).json();return who.id}),owner.id);assert.equal((await ctx.cookies()).find(x=>x.name==='hani_session_manager')?.value,token);assert.equal(loginCalls,0);
   assert.equal(await p.evaluate(async()=>{await HaniOfflineQueue.unlockDevice();const q=await HaniOfflineQueue.ownerDrafts();HaniOfflineQueue.lock();return q.drafts.length}),0);
   assert.equal(await p.evaluate(()=>db.staff[0].name),seed.staff[0].name);
   // Old V5.28-era one-bit attempt marker must not prevent a new automatic update.
   const third=publish(33);await p.evaluate(({second,third})=>{sessionStorage.setItem('hani-release-attempt:'+second+':'+third,'1');window.dispatchEvent(new Event('pageshow'));},{second,third});
   await p.waitForFunction(x=>document.getElementById('haniPublishedRelease')?.dataset.release===x,third,{timeout:30000});await ready();await p.waitForFunction(()=>document.getElementById('hani-release-pending')?.dataset.releaseState==='current');
   const done=navs;await p.evaluate(()=>HaniRawCentralSync.checkRelease(true));await p.waitForTimeout(2400);assert.equal(navs,done,'unchanged version does not reload');assert.equal(loginCalls,0);
   assert.equal((await ctx.cookies()).find(x=>x.name==='hani_session_manager')?.value,token);
   // Fresh app icon reopening retains a still-valid server-issued role cookie;
   // an actually revoked session does not gain access by stale local metadata.
   await p.close();const reopened=await ctx.newPage();await reopened.goto(origin+'/hani-portal.html?role=manager');await reopened.waitForURL(entry,{timeout:30000});await reopened.waitForFunction(()=>window.HaniRawCentralSync&&document.getElementById('hani-central-sync-state')?.dataset.state==='ready');assert.equal(await reopened.locator('#haniVisibleVersion').textContent(),'V5.33');assert.equal((await ctx.cookies()).find(x=>x.name==='hani_session_manager')?.value,token);
   await reopened.close();await auth.revoke(token);const denied=await ctx.newPage();await denied.goto(origin+'/hani-portal.html?role=manager');await denied.locator('#login:not([hidden])').waitFor();assert.equal((await denied.request.get(origin+'/api/signing/me?sessionRole=manager')).status(),401);await ctx.close();
   assert.equal(ver,33);console.log('HANI_RAW_RELEASE_VISIBLE_SAFE_AUTO_MANUAL_REOPEN_AUTH_PASS '+tag);
  }
 }finally{await win?.close();await ipad?.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});