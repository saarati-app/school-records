'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg'),{randomUUID}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit,devices}=require('playwright');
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
   const state=await record.read({id:m},id);assert.deepEqual(state.accountability,{schema:1,approvalContract:'classified-signature-v2',teacher,from:fixtureDay,to:fixtureDay,managerName:'مدير تجريبي',teacherName:teacher===t1?'معلم تجريبي أول':'معلم تجريبي ثان'});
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
  assert.deepEqual(managerRecord.slots.map(s=>[s.id,s.account,s.role,s.ink]),[['cover',m,'manager',null]]);
  const inbox=require('../server-development/notification-inbox.cjs').open(pool);
  const managerInbox=await inbox.list({id:m}),coverInbox=await inbox.list({id:cover});
  assert.ok(managerInbox.items.some(x=>x.id===fallback.id&&x.slot==='cover'&&x.kind==='signature-request'),'director receives personal waiting request');
  assert.ok(coverInbox.items.some(x=>x.id===teacherWaiting.id&&x.slot==='cover'&&x.kind==='signature-request'),'assigned teacher receives own waiting request');
  assert.ok(!coverInbox.items.some(x=>x.id===fallback.id),'waiting is not misrouted to other teacher');
  const exporter=require('../server-development/sequential-pdf.cjs'),originalExport=exporter.exportApproved;try{exporter.exportApproved=async()=>{throw Error('synthetic archive failure')};assert.equal((await req(m,'records/'+fallback.id+'/sign',{version:managerRecord.version,slot:'cover',ink})).status,500);}finally{exporter.exportApproved=originalExport;}assert.deepEqual(await record.read({id:m},fallback.id),managerRecord,'archive failure rolls back signature and completed state');assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_sign_pdf_archive WHERE record=$1',[fallback.id])).rows[0].n,0);
  const managerFirst=await req(m,'records/'+fallback.id+'/sign',{version:managerRecord.version,slot:'cover',ink});assert.equal(managerFirst.status,200);
  const managerApproved=await managerFirst.json();assert.equal(managerApproved.slots[0].signedBy,m);assert.equal(managerApproved.slots.length,1);assert.equal(managerApproved.approval.method,'cover-signature-v1');assert.equal(managerApproved.approval.by,m);
  assert.equal((await req(m,'records/'+fallback.id+'/approve',{version:managerApproved.version})).status,409,'automatic completion must not expose a second approval');
  assert.equal((await req(m,'records/'+fallback.id+'/sign',{version:managerRecord.version,slot:'cover',ink})).status,409,'duplicate request cannot reissue the archive');
  assert.equal((await req(m,'records/'+fallback.id+'/pdf?version='+managerApproved.version)).status,200);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_sign_pdf_archive WHERE record=$1',[fallback.id])).rows[0].n,1);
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
  const approved=await req(m,'records/'+r1+'/approve',{version:signed.version,decision:{accepted:true,classification:'إجازة مرضية',ink}});
  assert.equal(approved.status,200);const final=await approved.json();assert.ok(final.approval);
  assert.equal(final.accountability.decision,'قبول العذر — إجازة مرضية');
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
  await wPage.locator('#pad').scrollIntoViewIfNeeded();const wb=await wPage.locator('#pad').boundingBox();await wPage.mouse.move(wb.x+wb.width*.2,wb.y+wb.height*.25);await wPage.mouse.down();await wPage.mouse.move(wb.x+wb.width*.6,wb.y+wb.height*.6,{steps:5});await wPage.mouse.up();await wPage.locator('#sign').click();await wPage.waitForFunction(()=>document.querySelector('#status')?.textContent==='تم التوقيع والحفظ — مكتمل');assert.equal(await wPage.locator('#approve').isVisible(),false);
  const wFinal=await record.read({id:m},w.id);assert.equal(wFinal.slots[0].signedBy,row.cover);assert.equal(wFinal.slots.length,1);assert.equal(wFinal.approval.by,row.cover);assert.equal(wFinal.approval.method,'cover-signature-v1');assert.ok(require('../server-development/sequential-policy.cjs').verify(wFinal));
  assert.equal((await req(m,'records/'+w.id+'/approve',{version:wFinal.version})).status,409);
  const wPdf=await req(m,'records/'+w.id+'/pdf?version='+wFinal.version);assert.equal(wPdf.status,200);const waitingPdf=Buffer.from(await wPdf.arrayBuffer());assert.equal((await PDFDocument.load(waitingPdf)).getPageCount(),1,'single signed official waiting page');if(artifactDir)fs.writeFileSync(path.join(artifactDir,'synthetic-approved-waiting.pdf'),waitingPdf);
  assert.ok((await record.teacherTasks({id:row.cover})).some(t=>t.record===w.id&&t.state==='completed'&&!t.detail.includes('اعتمد المدير')));
  const afterTaskInbox=await inbox.list({id:m});assert.ok(!afterTaskInbox.items.some(x=>[w.id,fallback.id].includes(x.id)&&x.kind==='signature-approval'));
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
    if(mode==='ledger'){await mp.locator('#rows section').first().waitFor();await mp.locator('#teacher').selectOption(t1);await mp.locator('#load').click();await mp.locator('#rows article').first().waitFor();}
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

test('generated linked accounts: stale canonical slot does not roll back real absence or valid waiting; browser signatures remain exact',{timeout:120000},async()=>{
 const db=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),school='abs-generated-'+randomUUID(),manager=school+'-m',third=school+'-third',orphan=school+'-orphan',inactive=school+'-inactive',foreign=school+'-foreign',day='2026-12-24',studentIds=[1,2,3,4].map(i=>school+'-student-'+i);
 let server,apple,windows;
 try{
  for(const [id,role,scope] of [[manager,'manager',school],[third,'teacher',school],[orphan,'teacher',school],[inactive,'teacher',school],[foreign,'teacher',school+'-other'],...studentIds.map(id=>[id,'student',school])])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,scope,role]);
  const stage=stageOpen(pool),auth=sessions(pool),record=recordOpen(pool),student=studentOpen(pool,{boundRoster:true}),staff=ledgerOpen(pool,{boundRoster:true});
  const profiles=[{id:'source-a',name:'وهمي 1'},{id:'source-b',name:'وهمي 2'},{id:'source-third',name:'معلم موجود'},{id:'unbound-1',name:'معلم غير مرتبط أ'},{id:'unbound-2',name:'معلم غير مرتبط ب'},{id:'unbound-3',name:'معلم غير مرتبط ج'}];
  const initial=await stage.write({id:manager},{expectedAccount:manager,revision:0,payload:{schema:1,school:'مدرسة اختبار',director:'مدير اختبار',staff:profiles,events:[]}});
  const generate=async(source,login,password)=>{const now=await stage.read({id:manager});return stage.bindTeacher({id:manager},{expectedAccount:manager,revision:now.revision,source,generate:true,loginName:login,password});};
  const a=await generate('source-a','fixture-absence-a','TestPass_2468'),b=await generate('source-b','fixture-absence-b','TestPass_2469');assert.ok(a.generated&&b.generated&&a.target!==b.target&&a.target!=='source-a'&&b.target!=='source-b');
  const linkedRevision=(await stage.read({id:manager})).revision;await stage.bindTeacher({id:manager},{expectedAccount:manager,revision:linkedRevision,source:'source-third',target:third});
  for(const [i,id] of studentIds.entries())await student.profile({id:manager},id,'Synthetic pupil '+(i+1),i+1,'أ');
  let n=0;const fmt=x=>String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0');const periods=Array.from({length:9},(_,i)=>{const kind=i===0?'assembly':i===4?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++n:null,label:kind,start:fmt(390+i*30),end:fmt(390+(i+1)*30)}});
  const rows=keys=>Array.from({length:5},()=>[null,...keys,null,null,null,null,null]);
  const subjects={A:{name:'رياضيات',short:'رياضيات',color:'#123',ink:'#fff'},B:{name:'علوم',short:'علوم',color:'#abc',ink:'#000'},C:{name:'لغتي',short:'لغتي',color:'#faa',ink:'#111'},D:{name:'التربية الفنية',short:'فنية',color:'#eee',ink:'#111'}};
  const ref={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects,grades:[{grade:1,label:'أول',lessons:rows(['B','B','D'])},{grade:2,label:'ثاني',lessons:rows(['D','A','A'])},{grade:3,label:'ثالث',lessons:rows(['C','C','D'])}],assignments:[{account:a.target,grade:1,key:'B'},{account:b.target,grade:2,key:'A'},{account:third,grade:3,key:'C'}]};
  const before=(await stage.read({id:manager})).revision,saved=await stage.saveTimetableReference({id:manager},{expectedAccount:manager,revision:before,reference:ref});await stage.publishTimetableReference({id:manager},{expectedAccount:manager,revision:saved.revision,sections:{1:'أ',2:'أ',3:'أ'},effective:'2026-12-20'});
  // Simulate two historic canonical identities: a disabled account with no
  // valid exact binding, and an older source ID whose unique binding is valid.
  // These are synthetic SQL alterations only; no source timetable is rewritten by the fix.
  await pool.query("UPDATE hani_class_timetable SET periods=jsonb_set(periods,'{2,teacher}',to_jsonb($2::text)) WHERE school=$1 AND grade=1 AND weekday=4",[school,inactive]);
  await pool.query("UPDATE hani_class_timetable SET periods=jsonb_set(periods,'{2,teacher}',to_jsonb($2::text)) WHERE school=$1 AND grade=2 AND weekday=4",[school,'source-b']);
  const historical={student:studentIds[3],date:day,profile:{grade:4,section:'أ',name:'Synthetic historical'},slots:[{period:1,start:420,end:450,subject:'تربية فنية',teacher:inactive,status:'present'}],leave:null,dayDecision:null};
  await pool.query('INSERT INTO hani_student_days(school,student,day,state) VALUES($1,$2,$3,$4)',[school,studentIds[3],day,JSON.stringify(historical)]);
  await pool.query('UPDATE hani_sign_accounts SET active=false WHERE id=$1',[inactive]);
  // This is the exact previous error path (teacherCheck during strict preparation).
  await assert.rejects(studentOpen(pool,{boundRoster:false}).prepare({id:manager},day),e=>e.message==='Invalid teacher'&&e.status===400);
  assert.equal((await pool.query('SELECT count(*)::int n FROM hani_student_days WHERE school=$1 AND day=$2',[school,day])).rows[0].n,1);
  const frozen=(await pool.query('SELECT grade,weekday,periods FROM hani_class_timetable WHERE school=$1 ORDER BY grade,weekday',[school])).rows;
  const assets=require('../server-development/start.cjs').assets(project);
  server=serve(record,auth,assets,{legacyStage:stage,staffLedger:staff,studentStore:student,ownerDashboard:{allowed:async a=>a.id===manager},legacyOwnerOnly:true,allowInsecureDevelopment:true,loginNames:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port,tokens=new Map();for(const id of [manager,a.target,b.target,third,orphan,foreign])tokens.set(id,await auth.issue(id));
  const req=async(id,p,body)=>fetch(url+'/api/signing/'+p,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+tokens.get(id),'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const event=(key,teacher)=>({key,teacher,kind:'absence',from:day,to:day,note:'Synthetic absence'}),batch=events=>({createDrafts:true,events});
  const invalid=await req(manager,'staff-ledger/batch-absence',batch([event('atomic-valid',a.target),event('atomic-wrong','source-a')]));assert.equal(invalid.status,404);assert.equal((await staff.list({id:manager},a.target,day,day)).events.length,0);
  apple=await webkit.launch();const managerContext=await apple.newContext({...devices['iPad Mini']});await managerContext.addCookies([{name:'hani_session',value:tokens.get(manager),url,httpOnly:true}]);const managerPage=await managerContext.newPage();managerPage.on('dialog',d=>d.accept());
  await managerPage.goto(url+'/hani-staff-ledger.html?portal=1&v5=1&daily=1&date='+day+'&role=manager');await managerPage.locator('#staffArchiveNew').click();await managerPage.locator('#batchTeachers input[value="'+a.target+'"]').waitFor();
  assert.equal(await managerPage.locator('#batchTeachers input').count(),3);assert.equal(await managerPage.locator('#pendingRoster a').count(),3);assert.equal(await managerPage.locator('#batchTeachers input[value="'+orphan+'"]').count(),0);assert.equal(await managerPage.locator('#from').inputValue(),day);assert.equal(await managerPage.locator('#to').inputValue(),day);
  await managerPage.locator('#batchTeachers input[value="'+a.target+'"]').check();await managerPage.locator('#waitingPlanRefresh').waitFor();const pad=managerPage.locator('#batchInk');await pad.scrollIntoViewIfNeeded();const box=await pad.boundingBox();assert.ok(box);await managerPage.mouse.move(box.x+box.width*.2,box.y+box.height*.3);await managerPage.mouse.down();await managerPage.mouse.move(box.x+box.width*.6,box.y+box.height*.65,{steps:8});await managerPage.mouse.up();
  const posted=managerPage.waitForResponse(r=>r.url().endsWith('/api/signing/staff-ledger/batch-absence')&&r.request().method()==='POST');await managerPage.locator('#batchSave').click();const response=await posted;assert.equal(response.status(),200,await response.text());const sentInput=response.request().postDataJSON(),out=await response.json();assert.equal(sentInput.events[0].teacher,a.target);assert.equal(sentInput.events[0].from,day);assert.equal(out.results.length,1);assert.equal(out.results[0].draft.structured,true);assert.equal(out.waiting.length,1);const waiting=out.waiting[0];
  assert.deepEqual(waiting.jobs.map(j=>[j.period,j.original,j.cover]).sort((x,y)=>x[0]-y[0]),[[1,a.target,b.target],[2,a.target,manager]]);
  assert.equal(waiting.signatureDrafts.length,2);assert.deepEqual(waiting.vacancies.map(x=>[x.grade,x.period,x.reason]).sort((x,y)=>x[0]-y[0]),[[1,3,'unavailable-canonical-teacher'],[4,1,'existing-day-needs-review']]);assert.deepEqual(waiting.repairs.map(x=>[x.grade,x.period]),[[2,3]]);
  await managerPage.locator('#status').filter({hasText:'إرسال 1 إفادات'}).waitFor();assert.match(await managerPage.locator('#waitingRows').textContent(),/حساب المعلم في الجدول المعتمد غير متاح/);assert.match(await managerPage.locator('#waitingRows').textContent(),/سجل اليوم السابق محفوظ ولم يُعدّل/);assert.match(await managerPage.locator('#status').textContent(),/حصص تحتاج مراجعة الإسناد: 2/);
  const id=out.results[0].draft.id,issued=await record.read({id:manager},id);assert.equal(issued.slots[0].signedBy,manager);assert.equal(issued.slots[1].account,a.target);assert.equal(issued.accountability.teacherName,'وهمي 1');
  for(const x of waiting.signatureDrafts){const doc=await record.read({id:manager},x.id);assert.equal(doc.slots[0].account,x.cover);assert.equal(doc.slots.length,1);assert.equal(doc.waitingDuty.completion,'cover-signature-v1');if(x.cover===b.target){assert.equal((await req(b.target,'records/'+x.id)).status,200);assert.equal((await req(third,'records/'+x.id)).status,404)}}
  const current=(await pool.query('SELECT student,state FROM hani_student_days WHERE school=$1 AND day=$2 ORDER BY student',[school,day])).rows;const gradeOne=current.find(r=>r.student===studentIds[0]).state,gradeTwo=current.find(r=>r.student===studentIds[1]).state;
  assert.deepEqual(gradeOne.slots.map(p=>p.teacher),[b.target,manager,null]);assert.equal(gradeOne.slots[2].scheduleVacancy,true);assert.equal(gradeOne.slots[2].status,'unrecorded');assert.equal(gradeOne.slots[2].waiting,undefined);assert.equal(gradeTwo.slots[2].teacher,b.target);assert.deepEqual(current.find(r=>r.student===studentIds[3]).state,historical);assert.deepEqual((await pool.query('SELECT grade,weekday,periods FROM hani_class_timetable WHERE school=$1 ORDER BY grade,weekday',[school])).rows,frozen);
  // Same idempotency key: no duplicate ledger, waiting, or sequential records.
  const replay=await req(manager,'staff-ledger/batch-absence',sentInput);assert.equal(replay.status,200);assert.equal((await replay.json()).results[0].created,false);assert.equal((await staff.list({id:manager},a.target,day,day)).events.length,1);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_records WHERE school=$1',[school])).rows[0].n,3);
  // Independent Chromium teacher portal session receives exactly the accountability
  // record and signs the teacher response; central manager sees collected reply.
  windows=await chromium.launch();const teacherContext=await windows.newContext({viewport:{width:390,height:844}});await teacherContext.addCookies([{name:'hani_session',value:tokens.get(a.target),url,httpOnly:true}]);const teacherPage=await teacherContext.newPage();
  await teacherPage.goto(url+'/hani-sequential-ui.html?portal=1&role=teacher&record='+encodeURIComponent(id));await teacherPage.locator('#accountability-reply').waitFor();await teacherPage.locator('#source-preview[data-pdf-thumbnail=actual] img').waitFor({timeout:30000});await teacherPage.locator('#accountability-reply').fill('Synthetic explanation from generated teacher');const signature=teacherPage.locator('#pad');await signature.evaluate(c=>c.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));await teacherPage.waitForFunction(()=>{const c=document.querySelector('#pad'),r=c.getBoundingClientRect();return document.elementFromPoint(r.x+r.width*.35,r.y+r.height*.4)===c&&document.elementFromPoint(r.x+r.width*.65,r.y+r.height*.6)===c});const bp=await signature.boundingBox();await teacherPage.mouse.move(bp.x+bp.width*.35,bp.y+bp.height*.4);await teacherPage.mouse.down();await teacherPage.mouse.move(bp.x+bp.width*.65,bp.y+bp.height*.6,{steps:8});await teacherPage.mouse.up();assert.ok(await signature.evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)),'actual visible canvas has ink before submit');const replied=teacherPage.waitForResponse(r=>r.url().endsWith('/records/'+id+'/sign')&&r.request().method()==='POST');await teacherPage.locator('#sign').click();let signedResponse;try{signedResponse=await replied}catch(e){throw Error(e.message+' teacher status '+await teacherPage.locator('#status').textContent()+' canvas '+JSON.stringify(await signature.evaluate(c=>({rect:c.getBoundingClientRect().toJSON(),size:[c.width,c.height],ink:c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)}))))}assert.equal(signedResponse.status(),200,await signedResponse.text());const confirmed=await record.read({id:manager},id);assert.equal(confirmed.slots[1].signedBy,a.target);assert.equal(confirmed.accountability.reply,'Synthetic explanation from generated teacher');
  // With zero active pupils, a real published class timetable still creates
  // exactly the two staff waiting signature duties. No invented student rows.
  const day2='2026-12-23';await pool.query('UPDATE hani_sign_accounts SET active=false WHERE id=ANY($1::text[])',[studentIds]);await managerPage.goto(url+'/hani-staff-ledger.html?portal=1&v5=1&daily=1&date='+day2+'&role=manager');await managerPage.locator('#staffArchiveNew').click();await managerPage.locator('#batchTeachers input[value="'+a.target+'"]').check();await managerPage.locator('#waitingPlanRefresh').waitFor();const pad2=managerPage.locator('#batchInk');await pad2.scrollIntoViewIfNeeded();const b2=await pad2.boundingBox();await managerPage.mouse.move(b2.x+b2.width*.25,b2.y+b2.height*.3);await managerPage.mouse.down();await managerPage.mouse.move(b2.x+b2.width*.65,b2.y+b2.height*.7,{steps:8});await managerPage.mouse.up();
  const posted2=managerPage.waitForResponse(r=>r.url().endsWith('/api/signing/staff-ledger/batch-absence')&&r.request().method()==='POST');await managerPage.locator('#batchSave').click();const response2=await posted2;assert.equal(response2.status(),200,await response2.text());const body2=response2.request().postDataJSON(),out2=await response2.json();await managerPage.locator('#status').filter({hasText:'إرسال 1 إفادات'}).waitFor();
  const duties=out2.waiting[0].signatureDrafts;assert.deepEqual(out2.waiting[0].jobs.map(j=>[j.period,j.original,j.cover]).sort((x,y)=>x[0]-y[0]),[[1,a.target,b.target],[2,a.target,manager]]);assert.ok(out2.waiting[0].jobs.every(j=>j.classes.every(c=>c.canonicalOnly===true)));assert.deepEqual(out2.waiting[0].vacancies,[],'intentional non-core null is not a stale warning');assert.equal(duties.length,2);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_student_days WHERE school=$1 AND day=$2',[school,day2])).rows[0].n,0);for(const duty of duties){const r=await record.read({id:manager},duty.id);assert.equal(r.waitingDuty.date,day2);assert.equal(r.waitingDuty.original,a.target);assert.equal(r.waitingDuty.cover,duty.cover);assert.equal(r.slots[0].account,duty.cover);if(duty.cover===b.target)assert.equal((await req(b.target,'records/'+duty.id)).status,200)}
  const staffReport=await staff.list({id:manager},a.target,day2,day2);assert.equal(staffReport.waiting.length,2);assert.deepEqual(staffReport.waiting.map(w=>w.draft.id).sort(),duties.map(d=>d.id).sort());const waitingPdf=await req(manager,'staff-ledger/waiting-report.pdf?from='+day2+'&to='+day2+'&view=daily&expectedAccount='+encodeURIComponent(manager));assert.equal(waitingPdf.status,200);assert.equal(Buffer.from(await waitingPdf.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
  const pupilFree=await student.waitingReport({id:manager},day2);assert.equal(pupilFree.length,2);assert.ok(pupilFree.every(w=>w.students===0&&w.recorded===0));assert.equal((await req(manager,'staff-ledger/batch-absence',body2)).status,200);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_records WHERE school=$1',[school])).rows[0].n,6);
  // Later a real pupil is prepared for the same class. Reuse the exact
  // saved staff duty and same reference, never create a second signature task.
  await pool.query('UPDATE hani_sign_accounts SET active=true WHERE id=$1',[studentIds[0]]);const prep=await student.prepare({id:manager},day2);assert.equal(prep.created,1);const later=await student.read({id:manager},studentIds[0],day2);assert.deepEqual(later.state.slots.slice(0,2).map(x=>x.teacher),[b.target,manager]);for(const x of later.state.slots.slice(0,2)){const r=await record.read({id:manager},duties.find(d=>d.period===x.period).id);assert.equal(x.waiting.reference,r.waitingDuty.reference);}assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_records WHERE school=$1',[school])).rows[0].n,6);const withPupil=await student.waitingReport({id:manager},day2);assert.equal(withPupil.length,2);assert.ok(withPupil.every(x=>x.students===1));
  // If the previously assigned cover becomes inactive, do not invent a
  // replacement on a newly prepared pupil; keep the prior pupil record intact.
  const laterStudent=school+'-later-pupil';await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'student')",[laterStudent,school]);await student.profile({id:manager},laterStudent,'New pupil',1,'أ');await pool.query('UPDATE hani_sign_accounts SET active=false WHERE id=$1',[b.target]);const review=await student.prepare({id:manager},day2);assert.ok(review.vacancies.some(x=>x.grade===1&&x.period===1&&x.reason==='waiting-duty-needs-review'));const unresolved=await student.read({id:manager},laterStudent,day2);assert.equal(unresolved.state.slots[0].teacher,null);assert.equal(unresolved.state.slots[0].scheduleVacancy,true);assert.equal(unresolved.state.slots[0].waiting,undefined);assert.deepEqual((await student.read({id:manager},studentIds[0],day2)).state,later.state);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_records WHERE school=$1',[school])).rows[0].n,6);await pool.query('UPDATE hani_sign_accounts SET active=true WHERE id=$1',[b.target]);
  console.log('HANI_NO_PUPIL_CANONICAL_WAITING_DUTY_REPORT_AND_LATER_PUPIL_EXACT_REUSE_PASS');
  console.log('HANI_GENERATED_ID_ABSENCE_WEBKIT_CHROMIUM_STALE_SLOT_REPAIR_AND_WAITING_FALLBACK_PASS');
 }finally{if(apple)await apple.close();if(windows)await windows.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});

test('unfinished V5.35 waiting duties close on genuine cover signature; signed historical archives stay immutable',{timeout:120000},async()=>{
 const db=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),school='waiting-upgrade-'+randomUUID(),manager=school+'-m',cover=school+'-c',original=school+'-a',other=school+'-b',foreign=school+'-foreign';
 let server,apple,win;
 const actor=(id,role)=>({id,role,school}),m=actor(manager,'manager'),c=actor(cover,'teacher'),p=require('../server-development/sequential-policy.cjs'),wm=require('../server-development/staff-waiting-duty.cjs'),pdf=require('../server-development/sequential-pdf.cjs'),PDFDocument=require('pdf-lib').PDFDocument,sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
 try{
  for(const [id,role,s] of [[manager,'manager',school],[cover,'teacher',school],[original,'teacher',school],[other,'teacher',school],[foreign,'teacher',school+'-other']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,s,role]);
  const model=recordOpen(pool),auth=sessions(pool),inbox=require('../server-development/notification-inbox.cjs').open(pool),staff=ledgerOpen(pool);
  const make=async(period,who,priorSignatures=0,final=false,auditSign=true)=>{
   const row={date:'2027-02-14',period,grade:2,section:'أ',subject:'رياضيات',start:400+45*period,end:440+45*period,original,cover:who.id,reference:'test-legacy-'+period};
   const id=wm.id(school,row),source=await require('../server-development/v5-waiting-identity.cjs').sourceFor({...row,originalName:'معلم غائب تجريبي',coverName:'منتظر تجريبي'},'مدير تجريبي');
   // Recreate the prior release: no completion marker yet; both original slots.
   let r=p.create(m,id,wm.body(row),[{id:'cover',account:who.id,role:who.role},{id:'manager',account:manager,role:'manager'}],source);
   const audits=[{actor:manager,action:'create',version:r.version}];
   if(priorSignatures){r=p.sign(who,r,r.version,'cover',ink);if(auditSign)audits.push({actor:who.id,action:'sign',version:r.version});}
   if(priorSignatures===2){r=p.sign(m,r,r.version,'manager',ink);audits.push({actor:m.id,action:'sign',version:r.version});}
   r.waitingDuty=wm.meta(row,manager);delete r.waitingDuty.completion;
   if(final){
    // Reproduce the pre-upgrade decision contract/digest before the new
    // policy rejects redundant approvals for unfinished typed waiting.
    const typed=r.waitingDuty;delete r.waitingDuty;r=p.approve(m,r,r.version);r.waitingDuty=typed;
    const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
    r.approval.digest=sha(JSON.stringify(canonical([r.body,r.slots,r.source,r.waitingDuty])));assert.ok(p.verify(r));audits.push({actor:m.id,action:'approve',version:r.version});
   }
   await pool.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4)',[id,school,r.version,r]);
   for(const x of audits)await pool.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,school,x.actor,x.action,x.version]);
   if(final){const bytes=await pdf.exportApproved(r);await pool.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,r.version,r.approval.digest,sha(bytes),bytes]);return {r,bytes};}
   return {r};
  };
  const before=await make(1,c,1),after=await make(2,c),both=await make(3,c,2),old=await make(4,c,2,true),principal=await make(5,m),ambiguous=await make(6,c,1,false,false);
  const stored=async id=>(await pool.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[school,id])).rows[0].state;
  const originalPdf=await model.pdf({id:manager},old.r.id,old.r.version);assert.deepEqual(originalPdf,old.bytes);
  const tokens=new Map();for(const id of [manager,cover,original,other,foreign])tokens.set(id,await auth.issue(id));
  const assets=require('../server-development/start.cjs').assets(project);server=serve(model,auth,assets,{staffLedger:staff,notificationInbox:inbox,allowInsecureDevelopment:true});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
  const req=async(id,path,body)=>fetch(origin+'/api/signing/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+tokens.get(id),'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.equal((await req(other,'records/'+before.r.id)).status,404);assert.equal((await req(foreign,'records/'+before.r.id)).status,404);assert.deepEqual(await stored(before.r.id),before.r);
  // Exact record route opened by cover teacher reconciles a genuinely signed,
  // previously pending record with preserved original ink and source bytes.
  assert.equal((await req(manager,'records/'+both.r.id+'/approve',{version:both.r.version})).status,409);assert.deepEqual(await stored(both.r.id),both.r);
  const direct=await (await req(cover,'records/'+before.r.id)).json();assert.equal(direct.approval.method,wm.LEGACY_COMPLETE);assert.equal(direct.approval.by,cover);
  assert.deepEqual(direct.slots,[before.r.slots[0]]);assert.equal(direct.source.pdf,before.r.source.pdf);assert.deepEqual(direct.waitingDuty.retiredManagerPosition,before.r.source.positions[1]);assert.equal(direct.approval.at,before.r.slots[0].signedAt);
  // Manager inbox resolves the two historically genuine ink slots without
  // deleting either. Unverified state does not receive an archive.
  const feed=await inbox.list({id:manager});assert.ok(!feed.items.some(x=>x.kind==='signature-approval'&&[before.r.id,both.r.id].includes(x.id)));
  const double=await stored(both.r.id);assert.equal(double.approval.method,wm.LEGACY_COMPLETE);assert.deepEqual(double.slots,both.r.slots);assert.equal(double.source.pdf,both.r.source.pdf);assert.deepEqual(await stored(ambiguous.r.id),ambiguous.r);
  const exercise=async (engine,id,role,fixture)=>{
   const ctx=await engine.newContext(role==='teacher'?{...devices['iPhone 13']}:{...devices['iPad Mini']});await ctx.addCookies([{name:'hani_session_'+role,value:tokens.get(id),url:origin,httpOnly:true},{name:'hani_session',value:tokens.get(id),url:origin,httpOnly:true}]);const page=await ctx.newPage();
   await page.goto(origin+'/hani-sequential-ui.html?portal=1&role='+role+'&record='+fixture.id+'&fromTasks=1');
   await page.locator('#sign-area').waitFor({state:'visible',timeout:15000});await page.locator('#pad').scrollIntoViewIfNeeded();const b=await page.locator('#pad').boundingBox();await page.mouse.move(b.x+b.width*.2,b.y+b.height*.25);await page.mouse.down();await page.mouse.move(b.x+b.width*.7,b.y+b.height*.7,{steps:6});await page.mouse.up();
   const post=page.waitForResponse(r=>r.url().endsWith('/records/'+fixture.id+'/sign')&&r.request().method()==='POST');await page.locator('#sign').click();const response=await post;assert.equal(response.status(),200,await response.text());
   const saved=await response.json();assert.equal(saved.approval.method,wm.LEGACY_COMPLETE);assert.equal(saved.approval.by,id);assert.equal(saved.slots.length,1);assert.equal(saved.source.pdf,fixture.source.pdf);assert.equal(saved.slots[0].signedBy,id);await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='تم التوقيع والحفظ — مكتمل');assert.equal(await page.locator('#approve').isVisible(),false);
   await ctx.close();return saved;
  };
  apple=await webkit.launch();win=await chromium.launch();const afterSigned=await exercise(apple,cover,'teacher',after.r),principalSigned=await exercise(win,manager,'manager',principal.r);
  for(const rec of [direct,double,afterSigned,principalSigned]){
   assert.ok(p.verify(rec));let bytes=await model.pdf({id:manager},rec.id,rec.version);assert.equal((await PDFDocument.load(bytes)).getPageCount(),1);
   assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_pdf_archive WHERE record=$1',[rec.id])).rows[0].n,1);
   assert.equal((await pool.query("SELECT count(*)::int n FROM hani_sign_audit WHERE record=$1 AND action='complete-legacy-waiting-signature'",[rec.id])).rows[0].n,1);
   assert.equal((await req(manager,'records/'+rec.id+'/approve',{version:rec.version})).status,409);
  }
  const managerTasks=await model.managerTasks({id:manager});for(const rec of [direct,double,afterSigned,principalSigned])assert.ok(managerTasks.some(x=>x.id===rec.id&&x.group==='completed'&&x.signed===1&&x.participantCount===1));
  const teacherTasks=await model.teacherTasks({id:cover});for(const rec of [direct,double,afterSigned])assert.ok(teacherTasks.some(x=>x.record===rec.id&&x.state==='completed'));
  assert.ok((await model.archiveIndex({id:manager})).some(x=>x.record===direct.id));assert.ok((await model.list({id:cover})).some(x=>x.id===direct.id&&x.approved));assert.deepEqual(await model.pdf({id:cover},direct.id),await model.pdf({id:manager},direct.id,direct.version));
  const dayReport=await req(manager,'staff-ledger/waiting-report.pdf?from=2027-02-14&to=2027-02-14&view=daily&expectedAccount='+encodeURIComponent(manager));assert.equal(dayReport.status,200);
  assert.deepEqual(await stored(old.r.id),old.r);assert.deepEqual(await model.pdf({id:manager},old.r.id,old.r.version),old.bytes);
  await Promise.all([model.managerTasks({id:manager}),model.teacherTasks({id:cover})]);
  for(const rec of [direct,double,afterSigned,principalSigned]){const {documentDate,documentGrade,documentPeriod,documentSection,documentSubject,documentTitle,documentType,...canonical}=rec;assert.deepEqual(await stored(rec.id),canonical);}
  console.log('HANI_LEGACY_WAITING_REAL_UPGRADE_SIGNED_BEFORE_AFTER_PRESERVED_ARCHIVE_PASS');
 }finally{if(apple)await apple.close();if(win)await win.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
