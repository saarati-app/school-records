'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/sequential-store.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,studentOpen=require('../server-development/student-store.cjs').open,adminOpen=require('../server-development/account-admin.cjs').open;
test('real manager/teacher/guardian host stays mounted and returns without top document fetch',{timeout:240000},async()=>{
 const url=new URL(process.env.HANI_APP_MODULE_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_app_module');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href}),auth=sessions(pool),stage=stageOpen(pool),students=studentOpen(pool),root=path.join(__dirname,'..');let server,win,apple;
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','daily-device.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  const owner={id:'mobile-owner'},school='mobile-fixture';await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager')",[owner.id,school]);await auth.provision(owner.id,'FixtureOwner123');
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير تجريبي',year:'١٤٤٨',staff:[{id:'source-1',name:'معلم أول',roles:['معلم']},{id:'source-2',name:'معلم ثان',roles:['معلم']}],events:[],meetings:[],duties:[],letters:[],students:[],plans:{},archives:[],late:[],serial:1}});
  const bind=async source=>stage.bindTeacher(owner,{revision:(await stage.read(owner)).revision,expectedAccount:owner.id,source,generate:true}),teacher=await bind('source-1'),other=await bind('source-2'),admin=adminOpen(pool),child=await admin.change(owner,{action:'register-student',expectedManager:owner.id,name:'طالب تجريبي',grade:1,section:'A'}),guardian=await admin.change(owner,{action:'generate-parent',expectedManager:owner.id,student:child.id});
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date()),weekday=new Date(date+'T12:00:00Z').getUTCDay();if(weekday<=4){await students.timetable(owner,1,'A',weekday,date,[{period:1,start:420,end:460,subject:'علوم',teacher:teacher.target}]);await students.prepare(owner,date);}
  const assets=require('../server-development/start.cjs').assets(),raw=require('../server-development/original-v5-assets.cjs').originalV5Assets(),prefix='/api/signing/v5-original/';Object.assign(assets,raw);
  const rawEntry=assets[prefix+'index.html'];rawEntry.body=Buffer.from(require('../server-development/hosted-app-surface.cjs').apply(rawEntry.body.toString('utf8')));
  const candidate=Buffer.from(assets['/hani-view-guard.js'].body),baseline=execFileSync('git',['show','36a38d2d54bf926573255e4468cc878024a16ba5:hani-view-guard.js'],{cwd:root});
  const gate={allowed:async a=>a.id===owner.id};server=serve(open(pool),auth,assets,{legacyStage:stage,studentStore:students,accountAdmin:adminOpen(pool),ownerDashboard:gate,ownerProtectedAssets:new Set(Object.keys(raw)),legacyOwnerOnly:true,allowInsecureDevelopment:true,notificationInbox:{summary:async()=>({count:0}),list:async()=>({items:[]})}});
  // Simulate a repeatable WAN cost in the server, not browser interception (including WebKit).
  const handler=server.listeners('request')[0],counts={html:0,api:0};server.removeListener('request',handler);server.on('request',(req,res)=>{const u=new URL(req.url,'http://fixture'),isHtml=u.pathname.endsWith('.html'),isApi=u.pathname.startsWith('/api/signing/')&&!u.pathname.startsWith(prefix);if(isHtml)counts.html++;if(isApi)counts.api++;setTimeout(()=>void handler(req,res),isHtml?180:isApi?90:0);});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;win=await chromium.launch();apple=await webkit.launch();
  const roles=[{role:'manager',id:owner.id,password:'FixtureOwner123',module:'hani-attendance-ui',open:async p=>{await p.evaluate(()=>go('cat0'));await p.getByRole('button',{name:'كشف حضور وغياب الطلاب',exact:true}).click()},ready:'#attendance:not([hidden])'},{role:'teacher',id:teacher.target,password:teacher.password,module:'hani-messages',open:p=>p.locator('#links a').filter({hasText:'المراسلات'}).click(),ready:'#portal:not([hidden])'},{role:'parent',id:guardian.id,password:guardian.password,module:'hani-parent-day',open:p=>p.locator('#links a').filter({hasText:'متابعة أبنائي والإفادات'}).click(),ready:'#portal:not([hidden])'}];
  for(const [engine,opts,kind] of [[win,{viewport:{width:1200,height:800}},'chromium'],[apple,{...devices['iPad Mini']},'webkit']])for(const mode of ['baseline','candidate']){
   assets['/hani-view-guard.js'].body=mode==='baseline'?baseline:candidate;
   for(const spec of roles){
    const ctx=await engine.newContext(opts);try{const p=await ctx.newPage();let docs=0;p.on('framenavigated',frame=>{if(frame===p.mainFrame())docs++});
     await p.goto(origin+'/hani-portal.html?role='+spec.role);await p.locator('#account').fill(spec.id);await p.locator('#password').fill(spec.password);await p.locator('#enter').click();
     if(spec.role==='manager'){await p.waitForURL('**/api/signing/v5-original/index.html');await p.waitForFunction(()=>window.HaniViewGuard&&typeof route!=='undefined'&&route==='home'&&document.querySelector('#hani-central-sync-state')?.textContent.includes('متزامن'));}
     else{await p.locator('#home:not([hidden])').waitFor();await p.locator('.hani-bottom-nav:not([hidden])').waitFor();}
     await p.evaluate(()=>{window.fixtureHostMarker=crypto.randomUUID()});const marker=await p.evaluate(()=>fixtureHostMarker),beforeDocs=docs,beforeHtml=counts.html,beforeApi=counts.api,opened=Date.now();
     await spec.open(p);
     let frame,activation;
     if(mode==='candidate'){await p.locator('#hani-app-module-panel[open]').waitFor();activation=Date.now()-opened;await p.locator('#hani-app-module-panel.hani-module-ready iframe:not([hidden])').waitFor();frame=p.frameLocator('#hani-app-module-panel iframe');await frame.locator(spec.ready).waitFor();assert.equal(await p.evaluate(()=>fixtureHostMarker),marker);assert.equal(docs,beforeDocs);assert.equal(await p.locator('#hani-app-module-panel iframe').count(),1);}
     else{await p.waitForURL('**/'+spec.module+'.html*');await p.locator(spec.ready).waitFor();activation=Date.now()-opened;frame=p;}
     const visible=Date.now()-opened,openHttp=counts.html-beforeHtml,navStart=Date.now(),returnDocs=docs,returnHtml=counts.html;
     await frame.locator('[data-hani-destination=home]').click();
     if(mode==='candidate'){await p.locator('#hani-app-module-panel').waitFor({state:'detached'});assert.equal(await p.evaluate(()=>fixtureHostMarker),marker);assert.equal(docs,returnDocs);assert.equal(counts.html,returnHtml);}
     else{await p.waitForURL(spec.role==='manager'?'**/api/signing/v5-original/index.html*':'**/hani-portal.html*');if(spec.role==='manager')await p.waitForFunction(()=>typeof route!=='undefined'&&route==='home');else await p.locator('#home:not([hidden])').waitFor();assert.ok(docs>returnDocs);}
     const home=Date.now()-navStart;console.log('HANI_APP_NAV_MEASURE',kind,mode,spec.role,JSON.stringify({activation,visible,home,openHtml:openHttp,returnHtml:counts.html-returnHtml,topDocuments:docs-beforeDocs,apiRequests:counts.api-beforeApi}));
     if(mode==='candidate'){
      await spec.open(p);await p.locator('#hani-app-module-panel.hani-module-ready').waitFor();const f=p.frameLocator('#hani-app-module-panel iframe');await f.locator(spec.ready).waitFor();
      await f.locator('.hani-floating-back').click();await p.locator('#hani-app-module-panel').waitFor({state:'detached'});if(spec.role==='manager')assert.equal(await p.evaluate(()=>route),'cat0');
      if(spec.role==='teacher'){await spec.open(p);await p.locator('#hani-app-module-panel.hani-module-ready').waitFor();const childFrame=p.frameLocator('#hani-app-module-panel iframe');await childFrame.locator('#portal:not([hidden])').waitFor();await childFrame.locator('#body').fill('مسودة لم ترسل');let dialogSeen=false;const cancel=d=>{dialogSeen=true;void d.dismiss()};p.once('dialog',cancel);await childFrame.locator('[data-hani-destination=home]').click();assert.equal(dialogSeen,true);assert.equal(await childFrame.locator('#body').inputValue(),'مسودة لم ترسل');await ctx.addCookies([{name:'hani_session_teacher',value:await auth.issue(other.target),url:origin,httpOnly:true,sameSite:'Strict'}]);p.once('dialog',d=>void d.accept());await childFrame.locator('[data-hani-destination=home]').click();await p.waitForURL('**/hani-portal.html?role=teacher');await p.waitForFunction(id=>window.HaniPortalView?.verifiedActor?.()?.id===id,other.target);assert.equal(await p.locator('#hani-app-module-panel').count(),0);}
     }
    }finally{await ctx.close();}
   }
  }
  console.log('HANI_ROLE_APP_MODULE_HOST_PERSISTENCE_AND_RECHECK_PASS');
 }finally{await win?.close();await apple?.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
