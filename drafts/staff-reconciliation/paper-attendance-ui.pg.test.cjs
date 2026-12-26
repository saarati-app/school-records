'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomBytes}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {Pool}=require('pg'),{webkit,chromium}=require('playwright'),{PDFDocument}=require('pdf-lib');
const {serve,sessions}=require('../../server-development/sequential-http.cjs');
const {open}=require('../../server-development/sequential-store.cjs');
const {openHttp}=require('./staff-evidence-http.cjs');

test('synthetic WebKit paper fallback: distinct attendance signatures, scoped review, and exact archived A4',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let browser,server;
 const school='paper-ui-synthetic',manager='paper-ui-manager',teacher='paper-ui-bound-teacher',other='acceptance-teacher-2',foreign='paper-ui-foreign',date='2026-12-16',arrival='06:46',departure='11:33',recipient='الجهة التجريبية',notes='ملاحظة تجريبية';
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$4,'manager'),($2,$4,'teacher'),($3,$4,'teacher'),($5,'paper-ui-foreign-school','teacher')",[manager,teacher,other,school,foreign]);
  const stage=require('../../server-development/legacy-stage.cjs').open(pool);
  await stage.write({id:manager},{revision:0,expectedAccount:manager,payload:{schema:1,staff:[{id:'local-paper-test',name:'معلم حضور بديل تجريبي'}],events:[]}});
  await stage.bindTeacher({id:manager},{expectedAccount:manager,revision:1,source:'local-paper-test',target:teacher});
  const auth=sessions(pool),signing=open(pool,{paperAttendance:true,paperBoundRoster:true}),assets={},root=path.resolve(__dirname,'../..');
  for(const f of ['hani-portal.html','hani-portal.js','hani-qr.js','hani-visual-status.js','hani-sequential-ui.html','hani-sequential-ui.js','hani-notification-inbox.html','hani-notification-inbox.js','hani-archive.html','hani-archive.js','hani-pdf-preview.js','ink496.js']){
   assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  }
  server=serve(signing,auth,assets,{allowInsecureDevelopment:true,paperAttendance:true,staffReconciliation:openHttp(pool,{enableTransfer:true}),notificationInbox:require('../../server-development/notification-inbox.cjs').open(pool)});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const url='http://127.0.0.1:'+server.address().port,endpoint='/api/signing/paper-attendance',prefix='/api/signing/records/';
  browser=await (process.env.HANI_PAPER_BROWSER==='chromium'?chromium:webkit).launch({headless:true});
  const enter=async(id,viewport)=>{
   const password=randomBytes(18).toString('hex');await auth.provision(id,password);
   const context=await browser.newContext({viewport,hasTouch:true,acceptDownloads:true});
   const p=await context.newPage();await p.goto(url+'/hani-portal.html');
   await p.locator('#account').fill(id);await p.locator('#password').fill(password);await p.locator('#enter').click();await p.locator('#home').waitFor();
   return p;
  };
  const waitText=(p,selector,value)=>p.waitForFunction(({selector,value})=>document.querySelector(selector)?.textContent===value,{selector,value});
  const managerPage=await enter(manager,{width:820,height:1180});
  const roster=await managerPage.request.get(url+endpoint);assert.equal(roster.status(),200);
  const rosterData=await roster.json();
  assert.ok(rosterData.teachers.some(x=>x.id===teacher&&x.name.includes('تجريبي')));
  assert.equal(rosterData.teachers.some(x=>x.id===foreign),false);
  await managerPage.goto(url+'/hani-sequential-ui.html?portal=1&paper=1');
  await managerPage.locator('#paper-attendance-create').waitFor();
  assert.equal(await managerPage.locator('#paper-all').isVisible(),true);
  assert.equal(await managerPage.locator('#create-area').isVisible(),false);
  assert.equal(await managerPage.locator('#family-area').isVisible(),false);
  assert.equal(await managerPage.locator('#inbox').isVisible(),false);
  assert.equal(await managerPage.locator('#paper-fields').isEnabled(),true);
  await managerPage.locator('#paper-teacher').selectOption(teacher);
  await managerPage.locator('#paper-hijri-date').click();await managerPage.locator('#paper-calendar-popup[open]').waitFor();for(let m=0;m<48&&!await managerPage.locator('#paper-calendar-days [data-iso="'+date+'"]').count();m++){const first=await managerPage.locator('#paper-calendar-days [data-iso]').first().getAttribute('data-iso');await managerPage.locator(date<first?'#paper-prev-month':'#paper-next-month').click()}await managerPage.locator('#paper-calendar-days [data-iso="'+date+'"]').click();assert.equal(await managerPage.locator('#paper-date').inputValue(),date);
  await managerPage.locator('#paper-recipient').fill(recipient);
  await managerPage.locator('#paper-notes').fill(notes);
  const [create]=await Promise.all([managerPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===endpoint),managerPage.locator('#paper-create').click()]);
  assert.ok(create.ok(),'manager creates via portal');const created=await create.json();const id=created.id;assert.ok(id);assert.equal(created.paperAttendance.recipient,recipient);assert.equal(created.paperAttendance.notes,notes);
  await waitText(managerPage,'#status','تم إرسال طلب تسجيل الدخول والخروج إلى المعلم، ويعود إليك بعد توقيعه');
  const duplicate=await managerPage.request.post(url+endpoint,{headers:{origin:url},data:{teacher,date}});assert.equal((await duplicate.json()).id,id);
  assert.equal((await managerPage.request.post(url+endpoint,{headers:{origin:url},data:{teacher,date,recipient:'Different'}})).status(),409);
  const summary=async()=>{const res=await managerPage.request.get(url+'/api/signing/staff-reconciliation/summary?from='+date+'&to='+date);assert.equal(res.status(),200);const result=await res.json();const row=result.rows.find(r=>r.teacher===teacher&&r.day===date);assert.ok(row);return row};
  assert.notEqual((await summary()).status,'paper-attendance');
  assert.equal((await managerPage.request.get(url+prefix+id+'/pdf')).status(),409);const draftVersion=created.version;const draftPdf=await managerPage.request.get(url+prefix+id+'/preview-pdf?version='+draftVersion);assert.equal(draftPdf.status(),200);assert.equal((await PDFDocument.load(await draftPdf.body())).getPageCount(),1);assert.equal((await signing.read({id:manager},id)).version,draftVersion);
  const phone={width:390,height:844},teacherPage=await enter(teacher,phone),otherPage=await enter(other,phone),foreignPage=await enter(foreign,phone);
  for(const p of [otherPage,foreignPage]){
   assert.equal((await p.request.get(url+endpoint)).status(),403);
   assert.equal((await p.request.get(url+prefix+id)).status(),404);
   assert.equal((await p.request.get(url+prefix+id+'/pdf')).status(),404);assert.equal((await p.request.get(url+prefix+id+'/preview-pdf?version='+draftVersion)).status(),404);
   const denied=await p.request.post(url+endpoint,{headers:{origin:url},data:{teacher,date}});assert.equal(denied.status(),403);
  }
  await teacherPage.locator('a[href="/hani-notification-inbox.html"]').click();
  const inboxRecord=teacherPage.locator('#items a[href*="'+id+'"]');await inboxRecord.waitFor();
  await inboxRecord.click();await teacherPage.locator('#paper-time').waitFor();
  assert.equal(await teacherPage.locator('#approve').isVisible(),false);
  const sign=async(p,time)=>{
   await p.bringToFront();
   if(time)await p.locator('#paper-time').fill(time);
   const pad=p.locator('#pad');await pad.waitFor();await pad.scrollIntoViewIfNeeded();const b=await pad.boundingBox();assert.ok(b);
   await p.mouse.move(b.x+b.width*.19,b.y+b.height*.25);await p.mouse.down();await p.mouse.move(b.x+b.width*.62,b.y+b.height*.58,{steps:9});await p.mouse.up();
   const [ack]=await Promise.all([
    p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===prefix+id+'/sign'),
    p.locator('#sign').click()
   ]);
   assert.ok(ack.ok(),'current signature HTTP acknowledgement');
   if(time){
    const recorded=await ack.json();
    assert.equal(recorded.paperAttendance[arrival===time?'arrival':'departure'],time);
   }
   await waitText(p,'#status','تم حفظ التوقيع في الخادم');
  };
  await sign(teacherPage,arrival);
  let stored=await signing.read({id:manager},id);
  assert.equal(stored.paperAttendance.arrival,arrival);assert.equal(stored.paperAttendance.departure,undefined);
  assert.equal(stored.slots[0].signedBy,teacher);assert.equal(stored.slots[1].ink,null);
  assert.notEqual((await summary()).status,'paper-attendance');
  const invalid=await teacherPage.request.post(url+prefix+id+'/sign',{headers:{origin:url},data:{version:stored.version,slot:'departure',ink:stored.slots[0].ink,attendanceTime:'06:45'}});
  assert.equal(invalid.status(),400);assert.equal((await signing.read({id:manager},id)).version,stored.version);
  await teacherPage.reload();await teacherPage.locator('#paper-time').waitFor();assert.equal(await teacherPage.locator('#paper-time-label').innerText(),'وقت الانصراف');assert.match(await teacherPage.locator('#paper-guidance').innerText(),/انتهاء الدوام/);assert.equal((await signing.read({id:manager},id)).paperAttendance.arrival,arrival);await sign(teacherPage,departure);
  stored=await signing.read({id:manager},id);
  assert.equal(stored.paperAttendance.departure,departure);
  assert.deepEqual(stored.slots.map(s=>s.signedBy),[teacher,teacher,undefined]);
  assert.notEqual((await summary()).status,'paper-attendance');
  await managerPage.locator('#refresh').click();await managerPage.locator('#sign-area').waitFor();await managerPage.waitForFunction(()=>!document.querySelector('#refresh').disabled&&!document.querySelector('#source-preview').disabled);const [managerPreview]=await Promise.all([managerPage.waitForResponse(r=>r.url().includes('/preview-pdf?version=')),managerPage.locator('#source-preview').click()]);const fullBeforeApproval=await managerPreview.body();assert.equal(managerPreview.status(),200,fullBeforeApproval.subarray(0,200).toString());await managerPage.locator('#source-view').waitFor();assert.equal((await PDFDocument.load(fullBeforeApproval)).getPageCount(),1);const previewText=execFileSync('pdftotext',['-layout','-','-'],{input:fullBeforeApproval,encoding:'utf8'}).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,'').replace(/[ \t]*:[ \t]*/g,':');assert.match(previewText,/06:46/);assert.match(previewText,/11:33/);assert.ok(!previewText.includes(id)&&!previewText.includes(teacher));assert.equal(await managerPage.locator('#source-view').isVisible(),true);await managerPage.locator('#close-source').click();assert.equal((await managerPage.request.get(url+prefix+id+'/preview-pdf?version='+draftVersion)).status(),409);
  await sign(managerPage);
  assert.notEqual((await summary()).status,'paper-attendance');
  await managerPage.locator('#approve').click();await waitText(managerPage,'#state','معتمد ومقفل');
  await waitText(managerPage,'#status','تم الاعتماد النهائي');
  assert.equal(await managerPage.locator('#saved-ink svg').count(),3);
  assert.equal((await summary()).status,'paper-attendance');
  const approved=await signing.read({id:manager},id);
  assert.equal(approved.paperAttendance.date,date);assert.equal(approved.paperAttendance.teacher,teacher);assert.equal(approved.paperAttendance.recipient,recipient);assert.equal(approved.paperAttendance.notes,notes);
  assert.equal(require('../../server-development/sequential-policy.cjs').verify({...approved,paperAttendance:{...approved.paperAttendance,recipient:'Changed'}}),false);
  assert.ok(approved.paperAttendance.displayName.includes('تجريبي'));
  assert.deepEqual(approved.slots.map(s=>[s.id,s.signedBy]),[['arrival',teacher],['departure',teacher],['manager',manager]]);
  assert.ok(approved.slots.every(s=>s.ink&&s.signedAt));
  assert.doesNotMatch(JSON.stringify(approved.paperAttendance),/national|civil|\b\d{10}\b/i);
  await managerPage.goto(url+'/hani-portal.html');
  await managerPage.locator('a[href="/hani-archive.html"]').click();
  const pdfLink=managerPage.locator('#rows button[data-record-id="'+id+'"]');await pdfLink.click();const preview=managerPage.locator('.hani-shared-pdf-dialog[open]');await preview.waitFor();assert.equal(managerPage.context().pages().length,1);const download=preview.getByRole('link',{name:'تنزيل PDF الكامل'});await download.waitFor();
  const [dl]=await Promise.all([managerPage.waitForEvent('download'),download.click()]);await preview.getByRole('button',{name:'إغلاق المعاينة'}).click();
  const downloaded=fs.readFileSync(await dl.path()),parsed=await PDFDocument.load(downloaded),first=parsed.getPage(0).getSize();
  assert.equal(parsed.getPageCount(),1);
  assert.ok(Math.abs(first.width-595.28)<1&&Math.abs(first.height-841.89)<1,'A4 Arabic attendance form');
  const extracted=execFileSync('pdftotext',['-layout','-f','1','-l','1','-','-'],{input:downloaded,encoding:'utf8'}).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,'').replace(/[ \t]*([-:])[ \t]*/g,'$1');
  const formatter=new Intl.DateTimeFormat('en-GB-u-ca-islamic-umalqura',{timeZone:'Asia/Riyadh',numberingSystem:'latn',day:'2-digit',month:'2-digit',year:'numeric'});
  const fields=Object.fromEntries(formatter.formatToParts(new Date(date+'T12:00:00Z')).map(x=>[x.type,x.value]));
  for(const value of [date,fields.year+'-'+fields.month+'-'+fields.day,arrival,departure])assert.ok(extracted.includes(value),'expected in PDF: '+value);
  const archived=await pool.query('SELECT version,pdf FROM hani_sign_pdf_archive WHERE record=$1',[id]);
  assert.equal(archived.rowCount,1);assert.equal(archived.rows[0].version,approved.version);assert.deepEqual(downloaded,archived.rows[0].pdf);
  // Generic re-open must not bypass the authoritative paper-attendance correction.
  await assert.rejects(()=>signing.change({id:manager},id,approved.version,'reopen',{reason:'تصحيح تجريبي'}),e=>e.status===409);
  const reopened=await signing.modifyPaperAttendance({id:manager},id,{expectedAccount:manager,version:approved.version,action:'edit',reason:'تصحيح تجريبي',recipient,notes});
  assert.ok(reopened.slots.every(s=>!s.ink));assert.equal(reopened.paperAttendance.departure,undefined);
  assert.deepEqual((await pool.query('SELECT pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,approved.version])).rows[0].pdf,archived.rows[0].pdf);
  assert.equal(reopened.paperAttendance.arrival,undefined);
  assert.notEqual((await summary()).status,'paper-attendance');
  assert.deepEqual(await signing.pdf({id:manager},id,approved.version),downloaded);
  console.log('HANI_PAPER_ATTENDANCE_THREE_SIGNATURES_ARCHIVE_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
