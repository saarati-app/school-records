'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit}=require('playwright'),{PDFDocument}=require('pdf-lib');
const root=path.join(__dirname,'..'),{serve,sessions}=require('../server-development/sequential-http.cjs');
const {createHash}=require('node:crypto');
const ink={version:1,strokes:[{width:.014,points:[[.12,.15],[.45,.55],[.88,.2]]}]};
test('mobile and desktop navigation: natural back, direct waiting PDF, immediate meeting periods', {timeout:180000},async()=>{
 const dsn=process.env.HANI_CLEAN_DOC_DB;assert.ok(dsn);const u=new URL(dsn);assert.equal(u.pathname,'/hani_clean_docs');assert.ok(['localhost','127.0.0.1'].includes(u.hostname)||(process.env.GITHUB_ACTIONS==='true'&&u.hostname==='postgres'));const pool=new Pool({connectionString:dsn});let server,browsers=[];
 const m={id:'clean-owner'},t={id:'clean-teacher-a'},b={id:'clean-teacher-b'},foreign={id:'clean-foreign'},student='clean-pupil',school='clean-fixture';
 try{
  for(const n of ['schema','sessions','student-schema','legacy-stage','staff-account-binding','daily-device','student-period-workflow','academic-terms','notification-receipts','manager-identity'])await pool.query(fs.readFileSync(path.join(root,'server-development',n+'.sql'),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$5,'manager'),($2,$5,'teacher'),($3,$5,'teacher'),($4,'foreign-fixture','teacher'),($6,$5,'student')",[m.id,t.id,b.id,foreign.id,school,student]);
  const auth=sessions(pool),store=require('../server-development/sequential-store.cjs').open(pool,{numbering:true,requireApprovalStamp:true}),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),academicTerms=require('../server-development/academic-terms.cjs').open(pool),managerIdentity=require('../server-development/manager-identity.cjs').open(pool);
  await auth.provision(t.id,'FixtureTeacher-A123');await auth.provision(b.id,'FixtureTeacher-B123');
  await academicTerms.save(m,{academicYear:'1448',semester:1,from:'2026-08-01',to:'2027-01-31',expectedAccount:m.id,expectedRevision:0,reviewed:true});
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'src-a',name:'معلم تجريبي أ',roles:['معلم','الموجه الطلابي']},{id:'src-b',name:'معلم تجريبي ب',roles:['معلم','وكيل المدرسة']},{id:'src-unbound',name:'معلم غير مرتبط',roles:['معلم']}],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4),($1,$5,$6,$4)',[school,'src-a',t.id,m.id,'src-b',b.id]);
  await pool.query('INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES($1,$2,$3,1,$4)',[school,student,'طالب اختبار','أ']);
  const students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true});await students.timetable(m,1,'أ',1,'2026-08-01',[{period:1,subject:'علوم',teacher:t.id,start:420,end:465}]);

  const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'911',HANI_CLEAN_GENERATION:'2'.repeat(40),HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'});
  const notification=require('../server-development/notification-inbox.cjs').open(pool),staff=require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true});
  server=serve(store,auth,raw,{legacyStage:stage,academicTerms,staffLedger:staff,notificationInbox:notification,managerIdentity,allowInsecureDevelopment:true});
  await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const origin='http://127.0.0.1:'+server.address().port;
  const token=await auth.issue(m.id);
  const call=(p,data)=>fetch(origin+'/api/signing/'+p,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'x-hani-academic-year':'1448','x-hani-semester':'1','Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
  const day='2026-12-28',ev={key:'ui-absence-'+createHash('sha256').update(JSON.stringify(['staff-absence-ui-v1',m.id,t.id,day,day])).digest('hex'),teacher:t.id,kind:'absence',from:day,to:day,note:''};
  // Real persisted absence and waiting: use the current scoped HTTP planning and publication path.
  const planReply=await call('staff-ledger/waiting-plan',{expectedAccount:m.id,events:[ev],createDrafts:true,choices:{}});assert.equal(planReply.status,200,await planReply.clone().text());const plan=await planReply.json();assert.equal(plan.days[0].jobs.length,1,'actual absent lesson must produce a waiting assignment');
  const issued=await call('staff-ledger/batch-absence',{expectedAccount:m.id,events:plan.events,createDrafts:true,waitingPlan:{fingerprint:plan.fingerprint,choices:{}},ink});assert.equal(issued.status,200,await issued.clone().text());
  const expected=await call('staff-ledger/archive.pdf?kind=waiting&expectedAccount='+m.id);assert.equal(expected.status,200);assert.equal((await PDFDocument.load(await expected.arrayBuffer())).getPageCount(),3);
  // Count and delay requests at the real HTTP server. Safari may route
  // service worker requests outside Playwright page.route interception.
  const handlers=server.listeners('request');assert.equal(handlers.length,1);
  server.removeAllListeners('request');let waitingRequests=0,waitingModes=[],catalogRequests=0,holdWaiting=null,blockCatalog=false,dropBatch=false;
  server.on('request',(req,res)=>{const u=new URL(req.url,origin),api=u.pathname.startsWith('/api/signing/'),waiting=req.method==='GET'&&u.pathname==='/api/signing/staff-ledger/archive.pdf'&&u.searchParams.get('kind')==='waiting',catalog=req.method==='GET'&&u.pathname==='/api/signing/clean-documents/catalog';if(waiting){waitingRequests++;waitingModes.push(req.headers['x-hani-pdf-preview']);}if(catalog)catalogRequests++;
   const finish=()=>{if(dropBatch&&req.method==='POST'&&u.pathname==='/api/signing/staff-ledger/batch-absence'){req.socket.destroy();return;}if(catalog&&blockCatalog){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'navigation test intentionally blocks catalog'}));return;}handlers[0].call(server,req,res);};
   const delayed=()=>api?setTimeout(finish,240):finish();if(waiting&&holdWaiting)void holdWaiting.then(delayed);else delayed();
  });
  for(const [engine,opts] of [[chromium,{viewport:{width:1280,height:800}}],[process.env.HANI_BROWSER==='chromium'?chromium:webkit,{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
    const browser=await engine.launch();browsers.push(browser);const ctx=await browser.newContext(opts);await ctx.addCookies([{name:'hani_session_manager',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();
    await page.goto(origin+'/clean-v5/index.html?role=manager');await page.locator('[data-view=home]').waitFor();
    const tap=async locator=>opts.hasTouch?locator.tap():locator.click();
    await tap(page.locator('[data-folder-route=records]'));await page.locator('[data-view=records]').waitFor();
    const dailyStart=Date.now();await tap(page.locator('[data-folder-route=records-daily]'));await page.locator('[data-view=records-daily] [data-folder-route=waiting]').waitFor();const dailyMs=Date.now()-dailyStart;assert.ok(dailyMs<1000,'daily cards are visible before secondary PDF network '+dailyMs+'ms');
    const bg=await page.locator('#section-back').evaluate(e=>getComputedStyle(e).backgroundColor);assert.equal(bg,'rgb(40, 101, 84)');
    await tap(page.locator('#section-back'));await page.locator('[data-view=records]').waitFor();
    assert.equal(await page.locator('#section-back').evaluate(e=>getComputedStyle(e).backgroundColor),bg,'back button restores original green despite touch hover');
    await tap(page.locator('[data-folder-route=records-daily]'));await page.locator('[data-view=records-daily]').waitFor();
    const source=page.url(),beforeWaiting=waitingRequests;let release;
    holdWaiting=new Promise(resolve=>release=resolve);
    await tap(page.locator('[data-folder-route=waiting]'));
    await page.waitForFunction(()=>!!document.querySelector('[data-view=records-daily]'));
    assert.equal(page.url(),source);assert.equal(await page.getByText('عرض سجل الانتظار الكامل PDF',{exact:true}).count(),0);assert.equal(await page.locator('[data-view=waiting]').count(),0);
    await page.locator('dialog.pdf-reader[open]').waitFor({timeout:1000});release();holdWaiting=null;await page.locator('dialog.pdf-reader[open] [data-rendered=true]').first().waitFor({timeout:30000});await page.locator('dialog.pdf-reader[open] [data-pdf-page="2"] .collection-index-link').first().waitFor({state:'attached',timeout:30000});assert.equal(waitingRequests-beforeWaiting,1,'one authenticated first-frame manifest contains exact index destinations; no second PDF fetch');assert.deepEqual(waitingModes.slice(beforeWaiting),['manifest']);assert.equal(page.url(),source);
    await tap(page.locator('dialog.pdf-reader[open]').getByRole('button',{name:'رجوع',exact:true}));await page.locator('dialog.pdf-reader[open]').waitFor({state:'hidden'});assert.equal(page.url(),source);assert.equal(await page.locator('[data-view=records-daily]').count(),1);
    await tap(page.locator('#section-back'));await page.locator('[data-view=records]').waitFor();await tap(page.locator('[data-folder-route=records-annual]'));await page.locator('[data-view=records-annual]').waitFor();
    const beforeCatalog=catalogRequests;blockCatalog=true;
    const start=Date.now();await tap(page.locator('[data-folder-route=meetings]'));await page.locator('[data-meeting-category=general] .doc-record-main').waitFor({timeout:2000});assert.equal(catalogRequests-beforeCatalog,0,'collection chooser must not fetch a catalog');assert.equal(await page.locator('[data-meeting-category]').count(),3);
    console.log('HANI_NAV_REAL_'+engine.name().toUpperCase()+'_PASS back=green waiting=direct artificialRTT=240ms daily='+dailyMs+'ms periodPicker='+ (Date.now()-start)+'ms');
    blockCatalog=false;await tap(page.locator('[data-meeting-category=general] .doc-record-main'));await page.locator('[data-view=meetings] .doc-status').first().waitFor({timeout:20000});
    await page.goto(origin+'/clean-v5/index.html?role=manager&view=waiting');await page.locator('dialog.pdf-reader[open] [data-rendered=true]').first().waitFor({timeout:30000});assert.equal(await page.locator('[data-view=records-daily]').count(),1);assert.equal(new URL(page.url()).searchParams.get('view'),'records-daily','old deep link opens from actual daily view without old page');
    // Real manager task entry: after cancel the current outgoing list is refreshed, no decision page.
    const date=opts.isMobile?'2027-01-11':'2027-01-04',newEvent={key:'ui-absence-'+createHash('sha256').update(JSON.stringify(['staff-absence-ui-v1',m.id,t.id,date,date])).digest('hex'),teacher:t.id,kind:'absence',from:date,to:date,note:''};
    const planned=await call('staff-ledger/waiting-plan',{expectedAccount:m.id,events:[newEvent],createDrafts:true,choices:{}});assert.equal(planned.status,200,await planned.clone().text());const p=await planned.json();
    const posted=await call('staff-ledger/batch-absence',{expectedAccount:m.id,events:p.events,createDrafts:true,waitingPlan:{fingerprint:p.fingerprint,choices:{}},ink});assert.equal(posted.status,200,await posted.clone().text());const target=(await posted.json()).results[0].draft.id;
    await page.goto(origin+'/clean-v5/index.html?role=manager&view=tasks&group=outgoing');const targetCard=page.locator('[data-view=tasks] [data-record-id="'+target+'"]');await targetCard.waitFor({timeout:30000});
    await tap(targetCard.locator('summary'));await tap(targetCard.getByRole('button',{name:'فتح السجل',exact:true}));await page.locator('[data-view=task] .clean-task-menu summary').waitFor({timeout:30000});
    await tap(page.locator('[data-view=task] .clean-task-menu summary'));await tap(page.getByRole('button',{name:'حذف المساءلة',exact:true}));const dialog=page.locator('dialog.clean-task-dialog[open]');await dialog.waitFor();assert.equal(await dialog.locator('canvas').count(),0);
    const actions=[];const observer=req=>{if(req.method()==='POST'&&req.url().includes('staff-ledger/withdraw-absence'))actions.push(req.postDataJSON())};page.on('request',observer);await tap(dialog.getByRole('button',{name:'حذف المساءلة',exact:true}));await page.locator('[data-view=tasks]').waitFor({timeout:30000});await page.locator('[data-view=tasks] .clean-task-tabs button[aria-pressed=true]').waitFor({timeout:30000});page.off('request',observer);
    assert.equal(new URL(page.url()).searchParams.get('view'),'tasks');assert.equal(new URL(page.url()).searchParams.get('group'),'outgoing');assert.equal(actions.length,1);assert.equal(actions[0].simple,true);assert.equal(actions[0].confirmed,true);assert.equal(actions[0].ink,undefined);assert.equal(await targetCard.count(),0);assert.ok(!(await store.managerTasks(m)).some(r=>r.id===target));
    console.log('HANI_NAV_REAL_'+engine.name().toUpperCase()+'_CANCEL_SOURCE_TAB_PASS');
    // Start the real form from a teacher card, not the top-level absence folder.
    await page.goto(origin+'/clean-v5/index.html?role=manager&view=absence');const teacherCard=page.locator('[data-view=absence] .absence-card').filter({hasText:'معلم تجريبي أ'});await teacherCard.waitFor({timeout:30000});await tap(teacherCard);await page.locator('[data-view=absence-teacher]').waitFor();
    const teacherSource=page.url(),unexpectedDialogs=[];const unexpected=d=>{unexpectedDialogs.push(d.message());void d.dismiss()};page.on('dialog',unexpected);
    async function prepareFromTeacher(date){await page.clock.setFixedTime(new Date(date+'T06:00:00Z'));await tap(page.getByRole('button',{name:'تسجيل غياب جديد',exact:true}));await page.locator('.absence-plan-job select').waitFor({timeout:30000});assert.equal(await page.locator('input[value="'+t.id+'"]').isChecked(),true);assert.equal(await page.locator('.absence-date-button').first().getAttribute('data-value'),date);const pad=page.locator('canvas.absence-canvas');await pad.scrollIntoViewIfNeeded();const rect=await pad.boundingBox();await page.mouse.move(rect.x+rect.width*.2,rect.y+rect.height*.3);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.6,rect.y+rect.height*.65,{steps:5});await page.mouse.up();}
    await prepareFromTeacher(date);await tap(page.getByRole('button',{name:'نشر الغياب وإرسال المساءلات',exact:true}));await page.getByText('تم حفظ الغياب وإرسال المساءلات',{exact:true}).waitFor({timeout:45000});await page.locator('[data-view=absence-teacher] .absence-transaction').first().waitFor({timeout:30000});assert.equal(page.url(),teacherSource);assert.equal(unexpectedDialogs.length,0,'successful signed publish must not prompt to abandon dirty form');
    const offlineDate=opts.isMobile?'2027-01-25':'2027-01-18';await prepareFromTeacher(offlineDate);
    try{
     // Abort only the publication HTTP connection (not the local queue module), exercising the actual transport-failure queue; all preceding plan/signature calls were real.
     dropBatch=true;await tap(page.getByRole('button',{name:'نشر الغياب وإرسال المساءلات',exact:true}));await page.getByText('حُفظت المسودة الموقعة محليًا، وسترسل بعد عودة الاتصال.',{exact:true}).waitFor({timeout:30000});await page.locator('[data-view=absence-teacher]').waitFor({timeout:30000});assert.equal(page.url(),teacherSource);assert.equal(unexpectedDialogs.length,0,'queued signed publication returned without a dirty-form guard');assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND from_day=$3",[school,t.id,offlineDate])).rows[0].n,0,'failed transport did not create a server absence');
    }finally{dropBatch=false;page.off('dialog',unexpected)}
    console.log('HANI_NAV_REAL_'+engine.name().toUpperCase()+'_PUBLISH_ONLINE_AND_QUEUED_SOURCE_TEACHER_PASS');
    await ctx.close();
  }
 }finally{for(const b of browsers)await b.close();if(server){server.closeAllConnections?.();await new Promise(r=>server.close(r));}await pool.end();}
});
