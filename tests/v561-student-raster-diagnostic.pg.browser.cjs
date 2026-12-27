'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument,StandardFonts}=require('pdf-lib'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),root=path.join(__dirname,'..');
const date='2026-12-24',elapsed=t=>Math.round(performance.now()-t),sha=b=>createHash('sha256').update(b).digest('hex');
async function fixtureAttachment(label,pages=19){const d=await PDFDocument.create(),font=await d.embedFont(StandardFonts.Helvetica);for(let i=1;i<=pages;i++){const p=d.addPage([595,842]);p.drawText(label+' page '+i,{x:50,y:760,size:24,font});}return {name:label+'.pdf',type:'application/pdf',data:Buffer.from(await d.save()).toString('base64')};}
test('actual student PDFs cold and repeat first paint and last page scrolling, no production data',{timeout:360000},async()=>{
 const db=new URL(process.env.HANI_DAY_SEAL_DB);assert.equal(db.pathname,'/hani_day_seal');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),records=require('../server-development/sequential-store.cjs').open(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true}),terms=require('../server-development/academic-terms.cjs').open(pool),identity=require('../server-development/manager-identity.cjs').open(pool);let server,chrome,safari;
 try{
 for(const f of ['schema.sql','sessions.sql','account-login-name.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql','daily-device.sql','notification-receipts.sql','academic-terms.sql','student-day-closure.sql','manager-identity.sql','student-official-identity.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
 const officialIdentity=require('../server-development/student-official-identity.cjs').open(pool);await officialIdentity.ready();
 const generation='2'.repeat(40),assets=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'955',HANI_CLEAN_GENERATION:generation,HANI_PILOT_DEPLOYED_AT:'2026-12-24T00:00:00Z'});
 server=serve(records,auth,assets,{cleanCutover:true,cleanGeneration:generation,allowInsecureDevelopment:true,academicTerms:terms,legacyStage:stage,managerIdentity:identity,studentStore:students,officialIdentity,staffLedger:require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),accountAdmin:require('../server-development/account-admin.cjs').open(pool),notificationInbox:require('../server-development/notification-inbox.cjs').open(pool)});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 chrome=await chromium.launch({args:['--no-sandbox']});safari=await webkit.launch();
 for(const [engine,opts,key]of[[chrome,{viewport:{width:1280,height:800}},'chromium'],[safari,{...devices['iPad Mini'],viewport:{width:1024,height:768}},'webkit-ipad']].filter(x=>!process.env.ENGINE||x[2]===process.env.ENGINE)){
  const school='student-pdf-perf-'+key,m={id:school+'-manager',role:'manager',school},t={id:school+'-teacher',role:'teacher',school},p={id:school+'-parent',role:'parent',school},p2={id:school+'-other-parent',role:'parent',school},a={id:school+'-a',role:'student',school},b={id:school+'-b',role:'student',school};
  for(const x of [m,t,p,p2,a,b]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[x.id,x.school,x.role]);if(x.role!=='student')await auth.provision(x.id,'SyntheticPerfPass1234');}
  await terms.save(m,{expectedAccount:m.id,reviewed:true,expectedRevision:0,academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'});const scope=await terms.resolve(m,{academicYear:'1448',semester:1});
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار '+key,director:'مدير الاختبار',year:'١٤٤٨',staff:[{id:'raw-teacher',name:'معلم اختبار',roles:['معلم']}],events:[],students:[],letters:[],meetings:[],duties:[]}});
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'raw-teacher',t.id,m.id]);
  await students.profile(m,a.id,'طالب Alpha تجريبي',1,'A');await students.profile(m,b.id,'طالب Beta تجريبي',2,'A');
  for(const [grade,teacher] of [[1,m.id],[2,t.id]])await students.timetable(m,grade,'A',4,'2026-12-17',[{period:1,start:420,end:455,subject:'علوم',teacher}]);
  for(const [pupil,parent]of[[a,p],[b,p2]])await pool.query('INSERT INTO hani_sign_parent_links(school,student,parent,approved_by) VALUES($1,$2,$3,$4)',[school,pupil.id,parent.id,m.id]);
  await officialIdentity.update(m,{expectedAccount:m.id,student:a.id,revision:0,civilId:'1234567891'});await students.prepare(m,date,scope);
  const row=await students.read(m,a.id,date);await students.change(m,a.id,date,row.version,'day',{status:'absent'},scope);
  await students.periodWorkflowAction(m,{action:'absence-evidence',date,student:a.id,body:'Synthetic evidence for attendance report',attachments:[await fixtureAttachment('daily-A-'+key),await fixtureAttachment('daily-B-'+key)]},scope);
  const brow=await students.read(m,b.id,date),follow=await students.periodWorkflowAction(t,{action:'submit',date,student:b.id,grade:2,section:'A',period:1,version:brow.version,expectedWorkflowRevision:null,attendanceStatus:'present',fields:{participation:'completed',note:'Synthetic educational notes'},attachments:[await fixtureAttachment('followup-teacher-'+key)]},scope);
  await students.periodWorkflowAction(m,{action:'notify-parent',noticeId:follow.id,parent:p2.id,requiresSignature:false});
  await students.periodWorkflowAction(p2,{action:'parent-reply',noticeId:follow.id,body:'Synthetic parent reply',attachments:[await fixtureAttachment('followup-parent-'+key)]});
  const tokenMap=new Map();for(const x of [m,t,p,p2])tokenMap.set(x.id,await auth.issue(x.id));
  async function context(actor){const ctx=await engine.newContext(opts);await ctx.addCookies([{name:'hani_session_'+actor.role,value:tokenMap.get(actor.id),url:origin,httpOnly:true,sameSite:'Strict'}]);return ctx;}
  const manager=await context(m),parent=await context(p),other=await context(p2);try{
   const pg=await manager.newPage();pg.on('pageerror',e=>console.log('STUDENT_PERF_PAGE_ERROR',key,e.message));await pg.goto(origin+'/clean-v5/index.html?role=manager&view=student-attendance&date='+date);
   async function bench(page,selector,kind,minPages=1){
    const button=typeof selector==='string'?page.getByRole('button',{name:selector,exact:true}):selector;await button.waitFor({timeout:30000});
    for(let rep=0;rep<2;rep++){
      const requests=[],observer=r=>{if(r.url().includes('/api/signing/')&&(r.url().includes('pdf')||r.url().includes('files/')))requests.push({url:new URL(r.url()).pathname,status:r.status(),headers:r.headers(),page:new URL(r.url()).searchParams.get('page'),last:new URL(r.url()).searchParams.get('to')||new URL(r.url()).searchParams.get('last')})};page.on('response',observer);
      const started=performance.now();await button.click();const reader=page.locator('dialog.pdf-reader');await reader.locator('[data-pdf-page="1"] canvas').waitFor({timeout:30000});
      const firstMs=elapsed(started),count=await reader.locator('[data-pdf-page]').count();assert.ok(count>=minPages,kind+' only '+count+' pages');
      const first=reader.locator('[data-pdf-page="1"] canvas');assert.ok(await first.evaluate(c=>c.width>0&&c.height>0));
      let lastMs=0;if(count>1){const last=reader.locator('[data-pdf-page="'+count+'"]'),scroll=performance.now();const inspect=()=>reader.evaluate((r,n)=>{const c=r.querySelector('.modal-content'),ctrl=r.querySelector('.pdf-controls'),s=r.querySelector('[data-pdf-page="'+n+'"]'),sr=s.getBoundingClientRect(),cr=c.getBoundingClientRect();return {scroll:c.scrollTop,height:c.scrollHeight,client:c.clientHeight,rect:{top:sr.top,bottom:sr.bottom,height:sr.height},viewport:{top:cr.top,bottom:cr.bottom},controls:ctrl.getBoundingClientRect().height,rendered:Array.from(r.querySelectorAll('[data-rendered]')).map(x=>x.dataset.pdfPage),ready:Array.from(r.querySelectorAll('[data-bitmap-ready]')).map(x=>x.dataset.pdfPage),text:s.innerText,html:s.innerHTML.slice(0,240),windowScroll:[scrollX,scrollY],body:getComputedStyle(document.body).position};},count);
      const before=await inspect();await last.scrollIntoViewIfNeeded();const after=await inspect();try{await last.locator('canvas').waitFor({timeout:30000});}catch(e){console.error('HANI_STUDENT_LAST_PAGE_DIAGNOSTIC',JSON.stringify({key,kind,rep,before,after,final:await inspect(),requests:requests.map(x=>({url:x.url,status:x.status,page:x.page,last:x.last,digest:x.headers['x-hani-pdf-digest']||null})),bodyText:(await reader.innerText()).slice(-600)}));throw e;}lastMs=elapsed(scroll);}
      assert.equal(await reader.evaluate(()=>getComputedStyle(document.body).position),'fixed');
      console.log('HANI_STUDENT_PDF_PAINT_MS',JSON.stringify({key,kind,rep,firstMs,lastMs,pages:count,manifest:requests.filter(x=>!x.url.endsWith('/pdf-raster')).map(x=>({path:x.url,status:x.status,digest:x.headers['x-hani-pdf-digest']||null})).slice(0,2),rasterRequests:requests.filter(x=>x.url.endsWith('/pdf-raster')).length}));
      await reader.getByRole('button',{name:'رجوع',exact:true}).click();await reader.waitFor({state:'detached'});page.off('response',observer);
    }
   }
   await bench(pg,'معاينة الكشف','open-daily-aggregate',39);
   const versions=(await students.list(m,date,scope)).map(x=>[x.state.student,x.version]);await students.dayArchiveAction(m,{action:'close',expectedAccount:m.id,expectedRevision:0,date,versions},scope);
   const archived=await students.dayArchivePdf(m,date,1,scope);assert.ok((await PDFDocument.load(archived)).getPageCount()>=39);
   await pg.goto(origin+'/clean-v5/index.html?role=manager&view=student-attendance&date='+date);await bench(pg,'فتح الكشف الرسمي','closed-daily-aggregate',39);
   await students.dayArchiveAction(m,{action:'send',expectedAccount:m.id,expectedRevision:1,date,student:a.id},scope);
   const pp=await parent.newPage();await pp.goto(origin+'/clean-v5/index.html?role=parent&view=parent-records&date='+date);await bench(pp,pp.getByText('معاينة سجل الغياب',{exact:true}),'parent-child-only',1);
   const parentPdf=await students.parentDayPdf(p,date,a.id),parentText=execFileSync('pdftotext',['-','-'],{input:parentPdf,encoding:'utf8'});assert.ok(parentText.includes('Alpha')&&!parentText.includes('Beta')&&!parentText.includes('1234567891'));await assert.rejects(students.parentDayPdf(p2,date,a.id),e=>[403,404,409].includes(e.status));
   await pg.goto(origin+'/clean-v5/index.html?role=manager&view=student-review&date='+date+'&noticeId='+follow.id);await bench(pg,'معاينة الإفادة والمرفقات PDF','manager-followup-aggregate',39);
   const po=await other.newPage();await po.goto(origin+'/clean-v5/index.html?role=parent&view=parent-records&date='+date);await bench(po,po.getByText('عرض المرفق',{exact:true}),'parent-own-attachment',19);
   await students.dayArchiveAction(m,{action:'reopen',expectedAccount:m.id,expectedRevision:1,date},scope);await assert.rejects(students.parentDayPdf(p,date,a.id),{status:404});assert.equal(sha(await students.dayArchivePdf(m,date,1,scope)),sha(archived));
  }finally{await manager.close();await parent.close();await other.close();}
 }
 }finally{await chrome?.close();await safari?.close();if(server){server.closeAllConnections?.();await new Promise(r=>server.close(r));}await pool.end();}
});