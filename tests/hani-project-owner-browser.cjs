'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {webkit,devices}=require('playwright'),{serve}=require('../server-development/sequential-http.cjs');
const {open}=require('../server-development/project-owner-dashboard.cjs');
const NOW=Date.parse('2026-12-19T11:15:00Z'),T='2026-12-19T11:10:00Z',A='a'.repeat(40),B='b'.repeat(40),C='c'.repeat(40);
const work={shared_branch:'hani-v5-6-development',last_verified:'2026-12-19',owner:'Dot',active_scope:'Attendance synthetic',upload_tasks:{version:1,tasks:[{id:'account-recovery',label:'استعادة الحساب',agent:'ChatGPT',kind:'feature',commit:B,test:11,release:B,deployment:13,external:12},{id:'records-pending',label:'رفع السجلات',agent:'unassigned',kind:'school-record'}]},verified_release:{sha:B,full:11,external:12,deployment:13,regression_passed:54,regression_failed:0,verified_at_utc:T},parallel_chatgpt_checkpoint:{branch:'hani-v6-integrated-chatgpt-20261219',commit:C,test_run:14,unit_passed:13,webkit_passed:2,failed:0}};
const progress={as_of:'2026-12-19',historical_general_pct:84.1,counters:{principal:{done:6,total:25},corrections:{done:8,total:8},new_requests:{done:0,total:12},physical_device_acceptance:{done:0,total:36}}};
test('owner-only WebKit dashboard at iPad/iPhone viewport uses real HTTP boundary, protects source and clears stale data',async()=>{
 let active=true;
 const pool={query:async()=>({rowCount:active?1:0})};
 const auth={verify:async(token)=>{if(!token)throw Object.assign(Error('Unauthorized'),{status:401});return {id:token.startsWith('a')?'owner':'other'}}};
 const dashboard=open({pool,env:{HANI_PROJECT_OWNER_ACCOUNT:'owner',HANI_PROJECT_OWNER_SCHOOL:'synthetic',HANI_PILOT_RELEASE_SHA:B,HANI_PILOT_DEPLOYED_AT:T},readiness:async()=>{},clock:()=>NOW,fetcher:async url=>{
  const response=v=>new Response(JSON.stringify(v));
  if(url.includes('/git/ref/heads/'))return response({object:{sha:url.endsWith('hani-v5-6-development')?A:C}});
  if(url.includes('/WORK_STATUS.json'))return response(work);
  if(url.includes('/PROGRESS.json'))return response({...progress,audit_snapshot:{as_of:'2026-12-20',source:'synthetic fixture',total:12,groups:Array.from({length:12},(_,i)=>({id:'إغلاق-'+String(i+1).padStart(2,'0'),label:'مسار '+(i+1),priority:'P0',total:1,counts:{partial:1,review:0,missing:0,automated:0,deferred:0}}))}});
  if(url.includes('/actions/runs?'))return response({total_count:1,workflow_runs:[{id:42,status:'in_progress',created_at:T}]});
  if(url.endsWith('/RELEASE_CHECKPOINT.json'))return response({intent:'synthetic-staging-release-verified',exact_live_release:B,deployment_run:13,external_verification_run:12,application_flow_evidence:[11]});
  if(url.includes('/actions/runs/')){const id=Number(url.split('/').pop());return response({id,head_sha:id===14?C:B,status:'completed',conclusion:'success',updated_at:T})}
  if(url.includes('/commits?'))return response([{sha:A,commit:{committer:{date:T}}}]);
  if(url.includes('/compare/'))return response({files:[]});
  if(url.includes('/commits/'))return response({sha:url.split('/').pop(),commit:{committer:{date:T}}});
  throw Error('Unexpected source');
 }});
 const root=path.join(__dirname,'..'),assets={};
 for(const n of ['owner-project.html','owner-project.js','hani-portal.html','hani-portal.js'])assets[n.startsWith('owner')?'/api/signing/'+n:'/'+n]={type:n.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,n))};
 for(const n of ['hani-qr.js','hani-visual-status.js'])assets['/'+n]={type:'text/javascript; charset=utf-8',body:Buffer.from('')};
 // Actual authentication HTTP route for /me, account already verified by fake authenticated session.
 auth.profile=async actor=>({id:actor.id,role:'manager'});
 const srv=serve({},auth,assets,{ownerDashboard:dashboard,allowInsecureDevelopment:true});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await webkit.launch();
  const base='http://127.0.0.1:'+srv.address().port;
  for(const name of ['iPad Mini','iPhone 13']){
   const {defaultBrowserType,...viewport}=devices[name];const context=await browser.newContext(viewport);
   try{
    await context.addCookies([{name:'hani_session',value:'a'.repeat(64),domain:'127.0.0.1',path:'/api/signing',httpOnly:true,sameSite:'Strict'}]);
    const page=await context.newPage();
    await page.goto(base+'/hani-portal.html');
    const ownerLink=page.locator('a[href="/api/signing/owner-project.html"]');
    await ownerLink.waitFor({state:'visible'});assert.equal(await ownerLink.locator('..').getAttribute('id'),'ownerQuickLink');await ownerLink.click();
    await page.waitForFunction(()=>document.querySelector('#dashboard')?.hidden===false);
    const content=await page.locator('#dashboard').textContent();
    assert.match(content,/عدادات الإنجاز والقبول/);assert.match(content,/نشاط GitHub الفعلي اليوم/);assert.equal(await page.locator('.details-panel').getAttribute('open'),null);assert.match(content,/ChatGPT وDot/);assert.match(content,/جاهز حسب الفحص الحالي/);assert.match(content,/حالة تشغيل الجهة نفسها: غير مؤكدة/);
    assert.match(content,/اكتمال البرمجة/);assert.match(content,/غير موثق/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const groups=page.locator('#dashboard > section').first().locator(':scope > .cards > details');
    assert.equal(await groups.count(),7);
    for(const box of await groups.all())assert.equal(await box.getAttribute('open'),null);
    const taskGroup=page.locator('[data-counter-group=task-upload]');await taskGroup.locator(':scope > summary').click();
    const feature=page.locator('[data-counter-group=task-account-recovery]');await feature.locator(':scope > summary').click();
    assert.match(await feature.innerText(),/مؤكد بالدليل/);assert.match(await feature.innerText(),/منشور/);
    const pending=page.locator('[data-counter-group=task-records-pending]');await pending.locator(':scope > summary').click();assert.match(await pending.innerText(),/غير موثق/);
    const github=page.locator('[data-counter-group=github]');
    await github.locator(':scope > summary').click();
    assert.match(await github.innerText(),/حجم العينة/);
    assert.equal(await github.evaluate(el=>el.open),true);
    const audit=page.locator('[data-counter-group=audit]');await audit.locator(':scope > summary').click();const detail=page.locator('[data-counter-group="audit-إغلاق-01"]');await detail.locator(':scope > summary').click();assert.match(await detail.innerText(),/دليل جزئي مرتبط/);
    const accept=page.locator('[data-counter-group=acceptance]');await accept.locator(':scope > summary').click();const principal=page.locator('[data-counter-group=acceptance-principal]');await principal.locator(':scope > summary').click();assert.match(await principal.innerText(),/المتبقي/);
    await page.locator('#refresh').click();
    await page.waitForFunction(()=>document.querySelector('#refresh')?.disabled===false);
    assert.equal(await github.evaluate(el=>el.open),true);assert.equal(await detail.evaluate(el=>el.open),true);assert.equal(await principal.evaluate(el=>el.open),true);
    assert.match(await page.locator('[data-counter-group=agents]').textContent(),/مهام مسجلة بأدلة مستقلة/);assert.equal(await feature.evaluate(el=>el.open),true);

    await context.setOffline(true);await page.waitForFunction(()=>document.querySelector('#dashboard')?.hidden===true);
    await context.setOffline(false);await page.waitForFunction(()=>document.querySelector('#dashboard')?.hidden===false);
    active=false;await page.locator('#refresh').click();await page.waitForFunction(()=>document.querySelector('#dashboard')?.hidden===true&&document.querySelector('#state')?.textContent.includes('غير مخول'));
    active=true;
   }finally{await context.close()}
  }
  const other=await browser.newContext();try{
   await other.addCookies([{name:'hani_session',value:'b'.repeat(64),domain:'127.0.0.1',path:'/api/signing',httpOnly:true}]);
   const p=await other.newPage();const blocked=await p.goto(base+'/api/signing/owner-project.html');assert.equal(blocked.status(),403);
   await p.goto(base+'/hani-portal.html');await p.waitForFunction(()=>document.querySelector('#home')?.hidden===false);
   assert.equal(await p.locator('a[href="/api/signing/owner-project.html"]').count(),0);
  }finally{await other.close()}
 }finally{await browser?.close();await new Promise(r=>srv.close(r))}
});


