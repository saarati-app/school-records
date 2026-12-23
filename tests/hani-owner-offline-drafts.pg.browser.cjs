'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
test('owner encrypted editable local drafts survive cold native route and review only with actual raw V5/PG; no official issue',{timeout:180000},async()=>{
 const url=new URL(process.env.HANI_OWNER_DRAFT_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_owner_drafts');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server;const browsers=[];
 try{
 for(const name of ['schema','sessions','student-schema','legacy-stage','migrations/project-owner-grant','account-login-name','account-recovery','account-recovery-rate','staff-account-binding','daily-device','student-period-workflow','student-period-replay','school-notices','teacher-portfolio','supervisor-reviews'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',name+'.sql'),'utf8'));
 for(const name of ['hodoor-schema','staff-evidence-schema'])await pool.query(fs.readFileSync(path.join(__dirname,'../drafts/staff-reconciliation',name+'.sql'),'utf8'));
 const auth=sessions(pool),stage=stageOpen(pool),owner={id:'draft-owner'},school='synthetic-draft-school';
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('draft-owner','synthetic-draft-school','manager'),('other-manager','synthetic-draft-school','manager'),('teacher-account','synthetic-draft-school','teacher')");
 const seed={schema:1,school:'مدرسة اصطناعية',director:'مدير المدرسة',year:'١٤٤٨',staff:[{id:'source-a',name:'معلم بالمعرف الأول',roles:['معلم']},{id:'source-b',name:'معلم بالمعرف الثاني',roles:['معلم']}],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
 await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
 const raw=originalV5Assets(),assets={...raw};const publics=['hani-offline.html','hani-offline-shell.js','hani-offline-queue.js','hani-offline-workspace.js','ink496.js'];
 for(const file of [...publics,'hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js'])assets['/'+file]={type:file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',file)),offlineStatic:publics.includes(file)};
 server=serve(signOpen(pool),auth,assets,{legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(raw)),legacyOwnerOnly:true,allowInsecureDevelopment:true});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const port=server.address().port,origin='http://127.0.0.1:'+port,entry=origin+'/api/signing/v5-original/index.html';
 assert.equal((await fetch(entry)).status,401);
 for(const [label,engine] of [['Chromium',chromium],['WebKit',webkit]]){
  const browser=await engine.launch();browsers.push(browser);const c=await browser.newContext({serviceWorkers:'allow',viewport:{width:1024,height:768}});await c.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
  let p=await c.newPage();await p.goto(entry);await p.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===2);
  await p.waitForFunction(async()=>!!(await schoolStorage492.centralSyncRead())?.owner?.id);
  await p.evaluate(async()=>{if(!window.HaniOfflineQueue)await new Promise((res,rej)=>{let s=document.createElement('script');s.src='/hani-offline-queue.js';s.onload=res;s.onerror=rej;document.head.append(s)});const q=HaniOfflineQueue;await q.prepareDevice();await q.captureOwnerDrafts();const pack=await q.ownerDrafts();if(pack.teachers.length!==2)throw Error('Missing source IDs');q.lock();await navigator.serviceWorker.register('/hani-push-worker.js?offline=9',{scope:'/',updateViaCache:'none'});await navigator.serviceWorker.ready;});
  await p.waitForFunction(async()=>{const c=await caches.open('hani-offline-public-shell-v9');return navigator.serviceWorker.controller&&(await c.keys()).length===5},null,{timeout:30000});
  const cached=await p.evaluate(async()=> (await (await caches.open('hani-offline-public-shell-v9')).keys()).map(x=>new URL(x.url).pathname).sort());assert.deepEqual(cached,publics.map(x=>'/'+x).sort());
  const goOffline=async()=>{if(label==='WebKit'){await new Promise(r=>{server.close(r);server.closeAllConnections()})}else await c.setOffline(true);};
  const goOnline=async()=>{if(label==='WebKit')await new Promise(r=>server.listen(port,'127.0.0.1',r));else await c.setOffline(false);};
  await goOffline();await p.close();p=await c.newPage();await p.goto(entry,{waitUntil:'domcontentloaded'});await p.locator('#offlineNav').waitFor({state:'visible'});
  await p.locator('#dailyTiles [data-offline-tile=drafts]').click();
  const z=p.locator('#offlineOwnerDrafts');await z.locator('#offlineNewLetterDraft').click();await z.locator('[name=recipient]').fill('المستلم الاصطناعي');await z.locator('[name=title]').fill('الموضوع الاصطناعي');await z.locator('[name=body]').fill('النص الاصطناعي الخاص');await z.getByRole('button',{name:'حفظ المسودة على الجهاز'}).click();
  await z.locator('[data-draft-id]').waitFor();const firstId=await z.locator('[data-draft-id]').getAttribute('data-draft-id');
  await z.locator('#offlineNewAbsenceDraft').click();await z.locator('[name=teacher]').selectOption('source-b');await z.locator('[name=from]').fill('2026-12-20');await z.locator('[name=to]').fill('2026-12-21');await z.locator('[name=notes]').fill('غياب تجريبي محلي');await z.getByRole('button',{name:'حفظ المسودة على الجهاز'}).click();
  await p.waitForFunction(()=>document.querySelectorAll('#offlineOwnerDrafts [data-draft-id]').length===2);
  await p.close();p=await c.newPage();await p.goto(entry,{waitUntil:'domcontentloaded'});await p.locator('#offlineNav').waitFor({state:'visible'});await p.locator('#dailyTiles [data-offline-tile=drafts]').click();await p.locator('#offlineOwnerDrafts [data-draft-id]').first().waitFor();
  assert.equal(await p.locator('#offlineOwnerDrafts [data-draft-id]').count(),2);
  const a=p.locator('[data-draft-id="'+firstId+'"]');await a.getByRole('button',{name:'تعديل',exact:true}).click();await p.locator('#offlineOwnerDrafts [name=body]').fill('نص محرر بعد إعادة الفتح');await p.locator('#offlineOwnerDrafts').getByRole('button',{name:'حفظ المسودة على الجهاز'}).click();
  await p.waitForFunction(async id=>(await HaniOfflineQueue.ownerDrafts()).drafts.find(x=>x.id===id)?.body==='نص محرر بعد إعادة الفتح',firstId);
  // Encrypted record structure must not contain sensitive draft or roster values in plaintext.
  assert.equal(await p.evaluate(async()=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('hani-private-offline-v1');r.onsuccess=()=>res(r.result);r.onerror=rej});const row=await new Promise((res,rej)=>{const r=db.transaction('vault','readonly').objectStore('vault').get('only');r.onsuccess=()=>res(r.result);r.onerror=rej});db.close();return !!row.cipher&&!row.key.extractable&&!JSON.stringify(row).includes('نص محرر')&&!JSON.stringify(row).includes('source-b')&&!row.ownerDraftItems;}),true);
  await goOnline();await p.goto(entry);await p.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===2);
  await p.evaluate(async()=>{if(!window.HaniOfflineQueue)await new Promise((res,rej)=>{let s=document.createElement('script');s.src='/hani-offline-queue.js';s.onload=res;s.onerror=rej;document.head.append(s)});await HaniOfflinePrepare.openInlineWorkspace()});
  await p.locator('#hani-inline-offline #offlineOwnerDrafts [data-draft-id]').first().waitFor();
  await p.locator('#hani-inline-offline [data-draft-id="'+firstId+'"]').getByRole('button',{name:'فتح للمراجعة في النموذج الأصلي'}).click();
  await p.locator('#haniResumedLocalDraft').waitFor();assert.equal(await p.locator('#editor [name=recipient]').inputValue(),'المستلم الاصطناعي');assert.equal(await p.locator('#editor [name=title]').inputValue(),'الموضوع الاصطناعي');assert.equal(await p.locator('#editor [name=body]').inputValue(),'نص محرر بعد إعادة الفتح');
  assert.equal((await stage.read(owner)).payload.letters.length,0);assert.equal((await stage.read(owner)).payload.events.length,0);
  await p.evaluate(()=>{draft=null;go('home')});await p.evaluate(()=>HaniOfflinePrepare.openInlineWorkspace());const absent=p.locator('#hani-inline-offline #offlineOwnerDrafts article').filter({hasText:'غياب معلم بالمعرف الثاني'});await absent.getByRole('button',{name:'فتح للمراجعة في النموذج الأصلي'}).click();
  await p.locator('#haniResumedLocalDraft').waitFor();assert.match(await p.locator('#haniResumedLocalDraft').textContent(),/2026-12-20.*2026-12-21/s);assert.equal(await p.locator('#editor [name=batch44][value=source-b]').isChecked(),true);
  assert.equal((await stage.read(owner)).payload.events.length,0);
  await p.evaluate(()=>{draft=null;go('home')});await p.evaluate(()=>HaniOfflinePrepare.openInlineWorkspace());await p.locator('#hani-inline-offline #offlineOwnerDrafts [data-draft-id]').first().waitFor();p.once('dialog',d=>d.accept());await p.locator('#hani-inline-offline [data-draft-id="'+firstId+'"]').getByRole('button',{name:'حذف المسودة'}).click();
  await p.waitForFunction(()=>document.querySelectorAll('#hani-inline-offline #offlineOwnerDrafts [data-draft-id]').length===1);
  // Cross-account invalidates local trust and never exposes projected drafts.
  await c.clearCookies();await c.addCookies([{name:'hani_session',value:await auth.issue('teacher-account'),url:origin,httpOnly:true,sameSite:'Strict'}]);await p.goto(origin+'/hani-offline.html');await p.waitForFunction(()=>document.querySelector('#state')?.textContent.includes('مختلف'));
  assert.equal(await p.locator('#offlineNav').isVisible(),false);assert.equal(await p.locator('[data-draft-id]').count(),0);
  await goOffline();await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>document.querySelector('#state')?.textContent.includes('غير مجهز'));assert.equal(await p.locator('[data-draft-id]').count(),0);
  await goOnline();await c.close();
 }
 console.log('HANI_OWNER_DRAFT_ENCRYPTED_COLD_RELOAD_EDIT_DELETE_NATIVE_REVIEW_NO_ISSUE_CROSS_ACCOUNT_PASS');
 }finally{for(const b of browsers)await b.close();if(server?.listening)await new Promise(r=>server.close(r));await pool.end()}
});
