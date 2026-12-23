'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg'),{randomUUID}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {webkit,devices}=require('playwright');
const {open:ledgerOpen}=require('../server-development/staff-ledger.cjs');
const {open:stageOpen}=require('../server-development/legacy-stage.cjs');
const {open:studentOpen}=require('../server-development/student-store.cjs');
const {open:recordOpen}=require('../server-development/sequential-store.cjs');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const ink={version:1,strokes:[{width:.02,points:[[.1,.2],[.3,.4]]}]};
const fixtureDay='2027-02-07'; // Sunday
const project=path.resolve(__dirname,'..');

test('daily batch creates per-teacher reply, prevents overlapping absence, covers classes and archives response', {timeout:90000}, async()=>{
 const db=new URL(process.env.HANI_TEST_DB);
 assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),school='dot-staff-'+randomUUID();
 const m=school+'-m', t1=school+'-t1',t2=school+'-t2',cover=school+'-cover',foreign=school+'-foreign',s1=school+'-s1',s2=school+'-s2',s3=school+'-s3';
 let browser,server;
 try{
  for(const [id,role,scope] of [[m,'manager',school],[t1,'teacher',school],[t2,'teacher',school],[cover,'teacher',school],[foreign,'teacher',school+'-other'],[s1,'student',school],[s2,'student',school],[s3,'student',school]])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,scope,role]);
  const fixtureRoster={schema:1,staff:[{id:'source-1',name:'معلم تجريبي أول'},{id:'source-2',name:'معلم تجريبي ثان'},{id:'source-cover',name:'معلم انتظار'}],events:[],director:'مدير تجريبي'};
  await pool.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2,$3)',[school,fixtureRoster,m]);
  for(const [source,account] of [['source-1',t1],['source-2',t2],['source-cover',cover]])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,source,account,m]);
  const staff=ledgerOpen(pool,{boundRoster:true}), student=studentOpen(pool),record=recordOpen(pool),auth=sessions(pool);
  const assets={};for(const f of ['hani-sequential-ui.html','hani-sequential-ui.js','ink496.js','hani-visual-status.js','hani-staff-ledger.html','hani-staff-ledger.js','hani-ledger-calendar.js']){
   assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(project,f))};
  }
  assets['/hani-staff-cover-identity04.png']={type:'image/png',body:fs.readFileSync(path.join(project,'hani-staff-cover-identity04.png'))};
  assets['/api/signing/v5-original/moe-logo4955.png']={type:'image/png',body:fs.readFileSync(path.join(project,'moe-logo4955.png'))};
  server=serve(record,auth,assets,{legacyStage:stageOpen(pool),staffLedger:staff,studentStore:student,allowInsecureDevelopment:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const tokens=new Map();for(const id of [m,t1,t2,cover,foreign])tokens.set(id,await auth.issue(id));
  const req=async(account,route,body)=>fetch(url+'/api/signing/'+route,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+tokens.get(account),'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const batch=(events)=>({createDrafts:true,events});
  const absence=(key,teacher,from=fixtureDay,to=from)=>({kind:'absence',key,teacher,from,to,note:'Synthetic fixture'});
  await student.profile({id:m},s1,'Synthetic student one',1,'أ');
  await student.profile({id:m},s2,'Synthetic student two',2,'أ');
  await student.profile({id:m},s3,'Synthetic student three',5,'أ');
  for(const [grade,teacher] of [[1,t1],[2,t2],[5,t1]])await student.timetable({id:m},grade,'أ',0,'2027-02-01',[{period:1,start:420,end:465,subject:'Synthetic',teacher}]);
  const before=await req(t1,'staff-ledger/batch-absence',batch([absence('denied',t1)]));assert.equal(before.status,403);
  const invalid=await req(m,'staff-ledger/batch-absence',batch([absence('atomic-one',t1),absence('atomic-two',foreign)]));assert.equal(invalid.status,404);
  assert.equal((await staff.list({id:m},t1,fixtureDay,fixtureDay)).events.length,0);
  const input=batch([absence('a',t1),absence('b',t2)]),result=await req(m,'staff-ledger/batch-absence',input);assert.equal(result.status,200);
  const payload=await result.json();
  assert.equal(payload.results.length,2);assert.ok(payload.results.every(e=>e.created&&e.draft.structured));
  const [r1,r2]=[t1,t2].map(id=>payload.results.find(e=>e.teacher===id).draft.id);
  for(const [teacher,id] of [[t1,r1],[t2,r2]]){
   const state=await record.read({id:m},id);assert.deepEqual(state.accountability,{schema:1,teacher,from:fixtureDay,to:fixtureDay,managerName:'مدير تجريبي',teacherName:teacher===t1?'معلم تجريبي أول':'معلم تجريبي ثان'});
   assert.equal((await req(foreign,'records/'+id)).status,404);
   assert.equal((await req(cover,'records/'+id)).status,404);
   assert.equal((await req(teacher===t1?t2:t1,'records/'+id)).status,404);
   const signed=await req(m,'records/'+id+'/sign',{version:state.version,slot:'manager',ink});assert.equal(signed.status,200);
  }
  // A subsequent roster name edit must not rewrite a signed historic snapshot.
  fixtureRoster.staff[0].name='اسم لاحق';
  await pool.query('UPDATE hani_legacy_stage SET revision=2,payload=$2 WHERE school=$1',[school,fixtureRoster]);
  assert.equal((await record.read({id:m},r1)).accountability.teacherName,'معلم تجريبي أول');
  // Replay cannot reassign a lesson or add a new ledger or accountability row.
  const replay=await (await req(m,'staff-ledger/batch-absence',input)).json();
  assert.ok(replay.results.every(e=>!e.created&&!e.draft.created&&e.draft.structured));assert.deepEqual(replay.waiting,[]);
  assert.equal((await req(m,'staff-ledger/batch-absence',batch([absence('overlap',t1,fixtureDay,'2027-02-08')]))).status,409);
  assert.equal((await req(m,'staff-ledger/batch-absence',batch([{...absence('a',t1),note:'changed'}]))).status,409);
  const waiting=await student.waitingReport({id:m},fixtureDay);
  const rows=Array.isArray(waiting)?waiting:waiting.jobs??waiting.rows;
  assert.ok(Array.isArray(rows)&&rows.length===3,'three distinct class storage rows, including one joint lesson');
  const generated=payload.waiting.flatMap(day=>day.signatureDrafts||[]);
  assert.equal(generated.length,3,'one automatic signature draft per stored class, preserving historical documents');
  assert.equal(payload.waiting[0].jobs.length,2,'joint classes count as one actual assignment');
  assert.ok(generated.every(d=>d.created));
  const fallback=generated.find(d=>d.cover===m);assert.ok(fallback,'free manager is fallback');
  const teacherWaiting=generated.find(d=>d.cover===cover);assert.ok(teacherWaiting);
  const managerRecord=await record.read({id:m},fallback.id);
  assert.deepEqual(managerRecord.slots.map(s=>[s.id,s.account,s.role,s.ink]),[['cover',m,'manager',null],['manager',m,'manager',null]]);
  const inbox=require('../server-development/notification-inbox.cjs').open(pool);
  const managerInbox=await inbox.list({id:m}),coverInbox=await inbox.list({id:cover});
  assert.ok(managerInbox.items.some(x=>x.id===fallback.id&&x.slot==='cover'&&x.kind==='signature-request'),'director receives personal waiting request');
  assert.ok(coverInbox.items.some(x=>x.id===teacherWaiting.id&&x.slot==='cover'&&x.kind==='signature-request'),'assigned teacher receives own waiting request');
  assert.ok(!coverInbox.items.some(x=>x.id===fallback.id),'waiting is not misrouted to other teacher');
  const managerFirst=await req(m,'records/'+fallback.id+'/sign',{version:managerRecord.version,slot:'cover',ink});assert.equal(managerFirst.status,200);
  const firstState=await managerFirst.json();assert.equal(firstState.slots[0].signedBy,m);assert.equal(firstState.slots[1].ink,null);
  assert.equal((await req(m,'records/'+fallback.id+'/approve',{version:firstState.version})).status,409,'manager cannot skip second personal signature');
  const managerSecond=await req(m,'records/'+fallback.id+'/sign',{version:firstState.version,slot:'manager',ink});assert.equal(managerSecond.status,200);
  const managerSigned=await managerSecond.json();
  const managerApproval=await req(m,'records/'+fallback.id+'/approve',{version:managerSigned.version});assert.equal(managerApproval.status,200);
  const managerApproved=await managerApproval.json();assert.ok(managerApproved.approval&&managerApproved.slots.every(s=>s.signedBy===m));
  assert.equal((await req(m,'records/'+fallback.id+'/pdf?version='+managerApproved.version)).status,200);
  assert.ok(rows.every(w=>![t1,t2].includes(w.cover)),'no absent teacher is assigned to coverage');
  assert.equal(new Set(rows.map(w=>w.cover)).size,2,'no simultaneous cover conflict');
  for(const teacher of [t1,t2]){
   const log=await staff.list({id:m},teacher,fixtureDay,fixtureDay);
   assert.equal(log.events.length,1);assert.equal(log.waiting.length,teacher===t1?2:1);assert.equal(log.events[0].draft.total,2);assert.ok(log.waiting.every(w=>w.draft?.id));
  }
  assert.equal((await req(t1,'staff-ledger?teacher='+encodeURIComponent(t2)+'&from='+fixtureDay+'&to='+fixtureDay)).status,403);
  // Actual teacher portal, not a mocked renderer or UI: text is required, ink
  // is sent with that actor's session and the manager sees the saved response.
  browser=await webkit.launch();
  const teacher=await browser.newPage({...devices['iPhone 13']});
  await teacher.goto(url+'/hani-sequential-ui.html');
  await teacher.locator('#token').fill(tokens.get(t1));
  await teacher.locator('#record').fill(r1);await teacher.locator('#open').click();
  await teacher.locator('#accountability-reply').waitFor({state:'visible'});
  assert.equal(await teacher.locator('[data-record="'+r2+'"]').count(),0);
  await teacher.locator('#accountability-reply').fill('Synthetic teacher explanation');
  const evidence=Buffer.from('%PDF-1.4\nSynthetic fixture only');await teacher.locator('#accountability-attachments').setInputFiles({name:'synthetic-proof.pdf',mimeType:'application/pdf',buffer:evidence});
  const pad=teacher.locator('#pad');await pad.scrollIntoViewIfNeeded();const b=await pad.boundingBox();assert.ok(b);
  await teacher.mouse.move(b.x+b.width*.2,b.y+b.height*.3);await teacher.mouse.down();
  await teacher.mouse.move(b.x+b.width*.6,b.y+b.height*.6,{steps:8});await teacher.mouse.up();
  await teacher.locator('#sign').click();
  await teacher.waitForFunction(()=>document.querySelector('#status')?.textContent==='تم حفظ التوقيع في الخادم');
  const signed=await record.read({id:m},r1);assert.equal(signed.accountability.reply,'Synthetic teacher explanation');assert.equal(signed.slots[1].signedBy,t1);assert.equal(signed.accountability.attachments[0].data,evidence.toString('base64'));
  const noDecision=await req(m,'records/'+r1+'/approve',{version:signed.version});assert.equal(noDecision.status,400);
  const approved=await req(m,'records/'+r1+'/approve',{version:signed.version,decision:'Synthetic manager decision'});
  assert.equal(approved.status,200);const final=await approved.json();assert.ok(final.approval);
  assert.equal(final.accountability.decision,'Synthetic manager decision');
  const pdf=await req(m,'records/'+r1+'/pdf?version='+final.version);assert.equal(pdf.status,200);const approvedPdf=Buffer.from(await pdf.arrayBuffer());assert.equal(approvedPdf.subarray(0,5).toString(),'%PDF-');
  const {PDFDocument,PDFName}=require('pdf-lib'),doc=await PDFDocument.load(approvedPdf);assert.ok(doc.getPageCount()>=1);
  const modernResources=doc.getPage(0).node.Resources();
  assert.ok(modernResources.lookup(PDFName.of('Font')).keys().length>0,'modern Arabic body is vector text');
  const logoImages=modernResources.lookup(PDFName.of('XObject'));
  assert.ok(logoImages.keys().length>0);
  for(const key of logoImages.keys()){
   const image=logoImages.lookup(key);if(image.dict.get(PDFName.of('Subtype'))===PDFName.of('Image')){
    assert.equal(Number(image.dict.get(PDFName.of('Width')).toString()),588,'only the original Ministry logo, not old full-page image');
    assert.equal(Number(image.dict.get(PDFName.of('Height')).toString()),331);
   }
  }
  const artifactDir=process.env.HANI_STAFF_ARTIFACTS;if(artifactDir){fs.mkdirSync(artifactDir,{recursive:true});fs.writeFileSync(path.join(artifactDir,'synthetic-approved-absence.pdf'),approvedPdf)}
  const row=rows.find(w=>w.cover===cover&&w.grade===teacherWaiting.grade&&w.section===teacherWaiting.section),waitingInput={...row,date:fixtureDay,expectedAccount:m};
  assert.equal((await req(t1,'staff-ledger/waiting-signature',waitingInput)).status,403);
  const wRes=await req(m,'staff-ledger/waiting-signature',waitingInput);assert.equal(wRes.status,200);
  const w=await wRes.json();assert.equal(w.created,false);assert.equal(w.id,teacherWaiting.id,'manual button opens existing automatic draft');
  const again=await (await req(m,'staff-ledger/waiting-signature',waitingInput)).json();assert.equal(again.id,w.id);assert.equal(again.created,false);
  assert.equal((await req(foreign,'records/'+w.id)).status,404);
  const wPage=await browser.newPage({...devices['iPhone 13']});await wPage.goto(url+'/hani-sequential-ui.html');
  await wPage.locator('#token').fill(tokens.get(row.cover));await wPage.locator('#record').fill(w.id);await wPage.locator('#open').click();
  await wPage.locator('#sign-area').waitFor({state:'visible'});
  if(artifactDir)await wPage.screenshot({path:path.join(artifactDir,'synthetic-waiting-cover.png'),fullPage:true});
  await wPage.locator('#pad').scrollIntoViewIfNeeded();const wb=await wPage.locator('#pad').boundingBox();await wPage.mouse.move(wb.x+wb.width*.2,wb.y+wb.height*.25);await wPage.mouse.down();await wPage.mouse.move(wb.x+wb.width*.6,wb.y+wb.height*.6,{steps:5});await wPage.mouse.up();await wPage.locator('#sign').click();await wPage.waitForFunction(()=>document.querySelector('#status')?.textContent==='تم حفظ التوقيع في الخادم');
  const coverSigned=await record.read({id:m},w.id);assert.equal(coverSigned.slots[0].signedBy,row.cover);
  const second=await req(m,'records/'+w.id+'/sign',{version:coverSigned.version,slot:'manager',ink});assert.equal(second.status,200);
  const waitingSigned=await second.json();const wApproved=await req(m,'records/'+w.id+'/approve',{version:waitingSigned.version});assert.equal(wApproved.status,200);
  const wFinal=await wApproved.json();const wPdf=await req(m,'records/'+w.id+'/pdf?version='+wFinal.version);assert.equal(wPdf.status,200);const waitingPdf=Buffer.from(await wPdf.arrayBuffer());assert.ok((await PDFDocument.load(waitingPdf)).getPageCount()>=3);if(artifactDir)fs.writeFileSync(path.join(artifactDir,'synthetic-approved-waiting.pdf'),waitingPdf);
  const waitingReportRoute=(actor,view='daily',from=fixtureDay,to=fixtureDay)=>'staff-ledger/waiting-report.pdf?'+new URLSearchParams({from,to,view,expectedAccount:actor});
  assert.equal((await req(t1,waitingReportRoute(t1))).status,403);
  assert.equal((await req(foreign,waitingReportRoute(foreign))).status,403);
  assert.equal((await req(m,waitingReportRoute(t1))).status,409);
  assert.equal((await req(m,waitingReportRoute(m,'daily',fixtureDay,'2027-02-08'))).status,400);
  assert.equal((await req(m,waitingReportRoute(m,'bad-view'))).status,400);
  for(const view of ['daily','general']){
   const result=await req(m,waitingReportRoute(m,view));assert.equal(result.status,200);assert.match(result.headers.get('content-type'),/^application\/pdf/);
   const bytes=Buffer.from(await result.arrayBuffer()),report=await PDFDocument.load(bytes);
   assert.equal(report.getPageCount(),1,'synthetic assignments fit one grouped/continuous sheet');
   const {PDFName}=require('pdf-lib');assert.ok(report.getPage(0).node.Resources().lookup(PDFName.of('Font')).keys().length>0);
   if(artifactDir)fs.writeFileSync(path.join(artifactDir,'synthetic-waiting-'+view+'-report.pdf'),bytes);
  }
  const archiveAfterReports=await req(m,'records/'+w.id+'/pdf?version='+wFinal.version);assert.equal(archiveAfterReports.status,200);assert.deepEqual(Buffer.from(await archiveAfterReports.arrayBuffer()),waitingPdf,'reports never mutate the individual signed archive');
  const cumulativeRoute=(actor,teacher=t1,from=fixtureDay,to=fixtureDay)=>'staff-ledger/cumulative.pdf?'+new URLSearchParams({teacher,from,to,expectedAccount:actor});
  assert.equal((await req(t2,cumulativeRoute(t2))).status,403);
  assert.equal((await req(foreign,cumulativeRoute(foreign))).status,403);
  assert.equal((await req(m,cumulativeRoute(t1))).status,409);
  assert.equal((await req(m,cumulativeRoute(m,foreign))).status,404);
  assert.equal((await req(m,cumulativeRoute(m,t1,'bad-date'))).status,400);
  const exportResponse=await req(m,cumulativeRoute(m));assert.equal(exportResponse.status,200);
  assert.match(exportResponse.headers.get('content-type'),/^application\/pdf/);
  const exportBytes=Buffer.from(await exportResponse.arrayBuffer()),exportDoc=await PDFDocument.load(exportBytes);
  assert.ok(exportDoc.getPageCount()>=2);
  const approvedTemplate=await PDFDocument.load(fs.readFileSync(path.join(project,'templates4985','identity-04.pdf')));
  const coverOriginal=approvedTemplate.getPage(0),coverActual=exportDoc.getPage(0);
  assert.deepEqual(coverActual.getSize(),coverOriginal.getSize());
  const xobjects=page=>page.node.Resources().lookup(PDFName.of('XObject'));
  const originalObjects=xobjects(coverOriginal),actualObjects=xobjects(coverActual);
  assert.deepEqual(actualObjects.keys().map(String),originalObjects.keys().map(String));
  for(const key of originalObjects.keys())assert.deepEqual(Buffer.from(actualObjects.lookup(key).getContents()),Buffer.from(originalObjects.lookup(key).getContents()),'original cover image streams byte-identical');
  for(const page of exportDoc.getPages().slice(1)){
   assert.ok(page.node.Resources().lookup(PDFName.of('Font')).keys().length>0,'vector text fonts, not screenshots');
   assert.ok(xobjects(page).keys().some(k=>{const image=xobjects(page).lookup(k);return image.dict?.get(PDFName.of('Subtype'))===PDFName.of('Image')&&Number(image.dict.get(PDFName.of('Width')).toString())===588&&Number(image.dict.get(PDFName.of('Height')).toString())===331;}),'Ministry logo on every cumulative body page');
  }
  const selfResponse=await req(t1,cumulativeRoute(t1));assert.equal(selfResponse.status,200);
  assert.ok((await PDFDocument.load(await selfResponse.arrayBuffer())).getPageCount()>=2);
  if(artifactDir)fs.writeFileSync(path.join(artifactDir,'synthetic-cumulative-vector.pdf'),exportBytes);
  if(artifactDir){
   const mp=await browser.newPage({...devices['iPad Mini']});await mp.context().addCookies([{name:'hani_session',value:tokens.get(m),url,httpOnly:true}]);
   for(const mode of ['absence','waiting','ledger']){
    await mp.goto(url+'/hani-staff-ledger.html?portal=1&v5=1&view='+mode+'&date='+fixtureDay);
    await mp.locator('#panel').waitFor({state:'visible'});
    if(mode==='waiting'){await mp.getByText('حصص الانتظار لهذا اليوم',{exact:true}).waitFor();const shared=mp.locator('#rows article').last().locator('p').filter({hasText:'1 / أ + 5 / أ'});await shared.waitFor({state:'visible'});assert.equal(await shared.count(),1);assert.equal(await shared.locator('a').count(),2,'both exact signed documents are linked within one shared waiting row');assert.equal(await mp.locator('#rows article').last().locator('p').count(),2,'two unique waiting jobs displayed');}
    if(mode==='ledger'){await mp.locator('#teacher').selectOption(t1);await mp.locator('#load').click();await mp.locator('#rows article').first().waitFor();}
    await mp.evaluate(()=>{const el=document.createElement('div');el.textContent='معاينة اصطناعية فقط — ليست بيانات المدرسة';el.style.cssText='background:#fff3cd;padding:8px;text-align:center;font-weight:bold';document.querySelector('main').prepend(el)});
    await mp.screenshot({path:path.join(artifactDir,'synthetic-'+mode+'.png'),fullPage:true});
    if(mode==='ledger'){
     const pending=mp.waitForEvent('download');
     await mp.locator('#print').click();
     const download=await pending;
     const file=path.join(artifactDir,'synthetic-cumulative-browser-download.pdf');await download.saveAs(file);
     assert.ok((await PDFDocument.load(fs.readFileSync(file))).getPageCount()>=2);
    }
   }
  }
  console.log('DOT_RAW_STAFF_IDENTITY_ATTACHMENT_WAITING_SIGNATURE_PASS');
  assert.equal((await req(foreign,'records/'+r1+'/pdf?version='+final.version)).status,404);
  // Historical generic drafts: upgrade only pristine unsigned v1 under lock.
  const old=absence('generic-pristine',t1,'2027-02-14');
  const oldDraft=(await staff.add({id:m},old)).draft.id;
  const original=await record.read({id:m},oldDraft);assert.equal(original.accountability,undefined);
  const upgraded=(await staff.batchAbsence({id:m},batch([old]))).results[0].draft;
  assert.ok(upgraded.upgraded&&upgraded.structured&&!upgraded.created);
  const typed=await record.read({id:m},oldDraft);
  assert.equal(typed.body,original.body);assert.equal(typed.version,original.version+1);
  assert.deepEqual(typed.slots,original.slots);
  assert.equal((await pool.query("SELECT count(*)::int n FROM hani_sign_audit WHERE record=$1 AND action='structure-absence-draft'",[oldDraft])).rows[0].n,1);
  const signedOld=absence('generic-signed',t1,'2027-02-21');
  const signedOldDraft=(await staff.add({id:m},signedOld)).draft.id;
  await record.change({id:m},signedOldDraft,1,'sign',{slot:'manager',ink});
  const initialSigned=await record.read({id:m},signedOldDraft);
  const retained=(await staff.batchAbsence({id:m},batch([signedOld]))).results[0].draft;
  assert.equal(retained.requiresReview,true);assert.equal(retained.structured,false);
  assert.deepEqual(await record.read({id:m},signedOldDraft),initialSigned,'historic signature untouched');
  const busyDay='2027-03-07';
  await student.timetable({id:m},1,'أ',0,'2027-03-01',[{period:1,start:420,end:465,subject:'Synthetic',teacher:t1}]);
  await student.timetable({id:m},2,'أ',0,'2027-03-01',[{period:1,start:420,end:465,subject:'Synthetic',teacher:t2}]);
  // Classes 3 and 4 have no student profiles/day rows but their central timetable is authoritative.
  await student.timetable({id:m},3,'أ',0,'2027-03-01',[{period:1,start:420,end:465,subject:'Unprepared teacher occupancy',teacher:cover}]);
  await student.timetable({id:m},4,'أ',0,'2027-03-01',[{period:1,start:420,end:465,subject:'Unprepared manager occupancy',teacher:m}]);
  const busyResponse=await req(m,'staff-ledger/batch-absence',batch([absence('busy-a',t1,busyDay),absence('busy-b',t2,busyDay)]));assert.equal(busyResponse.status,200);
  const busyBatch=await busyResponse.json();assert.equal(busyBatch.waiting[0].jobs.length,0);assert.equal(busyBatch.waiting[0].unassigned.length,2);assert.equal(busyBatch.waiting[0].signatureDrafts.length,0);
  console.log('DOT_REAL_PG_STAFF_BATCH_TEACHER_PORTAL_WAITING_ARCHIVE_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
