'use strict';
// Explicit disposable, fresh local PostgreSQL acceptance fixture ONLY.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{Pool}=require('pg');
const url=new URL(process.env.HODOOR_TEST_DATABASE_URL||'http://invalid');
if(process.env.HODOOR_TEST_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.pathname!=='/hani_acceptance')throw Error('Fresh local acceptance DB required');
const {read,createDraft,stagePdf}=require('../server/v590.cjs'),{readReceipt,openReceiptImport}=require('../server/receipt-import.cjs');
const policy=require('../../../../server-development/sequential-policy.cjs');
const day='2026-12-31',school='hani-acceptance-synthetic',manager={id:'acceptance-manager'},teacher={id:'acceptance-teacher'},other={id:'acceptance-teacher-2'};
const req=(method,who=teacher.id)=>({method,url:'/api/signing/staff-reconciliation/hodoor/'+(method==='GET'?'report':'draft')+'?financialYear=2026&teacher='+who,headers:{'x-hani-academic-year':'1448','x-hani-semester':'1'}});
const personal={method:'GET',url:'/api/signing/staff-reconciliation/hodoor/report?financialYear=2026',headers:req('GET').headers};
(async()=>{
 const pool=new Pool({connectionString:url.href}),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-central-pg-'));
 let browser;
 try{
  const db=await pool.query("SELECT current_database() AS name,(SELECT count(*) FROM hani_sign_accounts WHERE school<>$1) AS foreign,(SELECT count(*) FROM hani_sign_records) AS docs",( [school]));
  assert.equal(db.rows[0].name,'hani_acceptance');assert.equal(Number(db.rows[0].foreign),0);assert.equal(Number(db.rows[0].docs),0);
  const staff=[{id:'synthetic-1',name:'معلم تجريبي أول',hodoorSyntheticIdentity:'TEST-A'},{id:'synthetic-2',name:'معلم تجريبي ثان',hodoorSyntheticIdentity:'TEST-B'}];
  const approval={effective:'2026-12-01',reference:{schema:'hani-timetable-preparation-v2',periods:[{kind:'assembly',start:'06:45',end:'07:00'},{kind:'lesson',start:'07:00',end:'11:33'}],grades:[{lessons:Array.from({length:5},()=>[null,'S'])}]}};
  await pool.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2,$3)',[school,{staff,v5ApprovedTimetableReference:approval},manager.id]);
  for(const [i,a] of [teacher,other].entries()){await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,staff[i].id,a.id,manager.id])}
  await pool.query('INSERT INTO hani_academic_terms(school,academic_year,semester,from_day,to_day,revision,reviewed_by) VALUES($1,$2,1,$3,$4,1,$5)',[school,'1448','2026-12-01','2027-02-01',manager.id]);
  const dir=path.join(tmp,'.hani-hodoor-acceptance');fs.mkdirSync(dir);execFileSync('python3',[path.join(__dirname,'pair-fixture.py'),tmp,'make']);
  const a=fs.readFileSync(path.join(tmp,'Downloads','attendance.xlsx')).toString('base64'),p=fs.readFileSync(path.join(tmp,'Downloads','permissions.xlsx')).toString('base64');
  let receipt;
  if(process.env.HODOOR_BROWSER_CONFIRM==='DISPOSABLE_SYNTHETIC_ONLY'){
   browser=await require('./central-browser.cjs').open(pool,tmp,manager,teacher,other);
   const {m,origin}=browser;
   await m.goto(origin+'/staff-reconciliation.html');const slot=m.locator('#hodoorReceipt[data-ready=yes]');await slot.waitFor();
   const paths={attendance:path.join(tmp,'Downloads','attendance.xlsx'),permissions:path.join(tmp,'Downloads','permissions.xlsx'),from:day,to:day,action:'import'};
   // Real ticket handoff/HTTP route, but Edge/native transport is represented
   // by the exact drop protocol, not a claim that Edge invoked the host.
   require('../windows/host.cjs').validate(paths,path.join(tmp,'Downloads'));
   const {ticket}=require('../server/drop.cjs').issue(paths);
   await slot.evaluate((node,ticket)=>{node.dataset.ticket=ticket;node.dispatchEvent(new Event('hodoor-pair'))},ticket);
   await m.waitForFunction(t=>document.querySelector('#hodoorReceipt').dataset.done===t,ticket);
   receipt={id:await slot.getAttribute('data-receipt')};assert.match(receipt.id,/^[a-f0-9]{64}$/);
   assert.equal((await pool.query('SELECT count(*) FROM hani_hodoor_v2_current')).rows[0].count,'0');
   await m.locator('#hodoorFile').setInputFiles(paths.attendance);await m.locator('#hodoorPermissions').setInputFiles(paths.permissions);await m.locator('#hodoorReceive').click();
   await m.waitForFunction(()=>document.querySelector('#hodoorReceipt').dataset.duplicate==='true');
   assert.equal(await slot.getAttribute('data-receipt'),receipt.id);
   await m.locator('#hodoorPreview').click();await m.locator('#hodoorCommitBox').waitFor();
   assert.match(await m.locator('#hodoorPreviewResult').textContent(),/السجلات: 3/);
   await m.locator('#hodoorConfirm').check();await m.locator('#hodoorCommit').click();
   await m.waitForFunction(()=>document.querySelector('#hodoorPreviewResult').textContent.includes('تم تحديث'));
   assert.equal((await pool.query('SELECT count(*) FROM hani_hodoor_v2_current')).rows[0].count,'3');
   console.log('ACTUAL HTTP + browser + SQLite receipt + PostgreSQL: simulated native ticket and manual retry, one real committed batch');
  }else receipt=JSON.parse(execFileSync('python3',['-I','-B',path.join(__dirname,'../server/pair.py'),dir],{input:JSON.stringify({attendance:a,permissions:p}),encoding:'utf8'}));
  const importer=openReceiptImport(pool,{read:id=>readReceipt(id,dir),reserve:ids=>require('../server/binding.cjs').reserveCodes(ids,dir)}),preview=await importer.preview(manager,receipt.id);
  assert.equal(preview.count,3);assert.equal((await importer.commit(manager,receipt.id,preview.reviewToken)).changes,browser?0:3);
  assert.equal((await importer.commit(manager,receipt.id,preview.reviewToken)).duplicate,true);
  if(browser){
   const {m,t,o,route,inReport}=browser;
   await inReport(m,'manager');assert.match(await m.locator('.hodoor-cards').textContent(),/ساعات غير مقبولة/);
   await t.goto(route('teacher','teacher-work'));await t.getByText('تقرير حضوري التراكمي',{exact:true}).click();await t.locator('.hodoor-cards').waitFor();assert.match(await t.locator('h1').last().textContent(),/معلم تجريبي أول/);
   assert.equal(await t.getByLabel('اختر المعلم').count(),0);
   await inReport(o,'teacher');assert.match(await o.locator('h1').last().textContent(),/معلم تجريبي ثان/);
   console.log('ACTUAL CLEAN V5 manager and teacher report navigation, own name and no roster picker passed');
  }
  const r=await read(pool,req('GET'),manager,'report');assert.equal(r.label,staff[0].name);
  const prop=r.proposals.find(x=>x.partial&&x.body.includes('تأخر صباحي'));assert(prop);
  let draft;
  if(browser){const {m}=browser;
   const b=m.locator('.hodoor-declaration').filter({hasText:'تأخر صباحي'}).getByRole('button',{name:'مراجعة وإنشاء مسودة المساءلة',exact:true});
   assert.equal(await b.count(),1);
   const response=m.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/hodoor/draft'));await b.click();const res=await response;assert.equal(res.status(),200,await res.text());draft=await res.json();
   await m.locator('canvas.clean-task-ink').waitFor();
  }else draft=await createDraft(pool,req('POST'),manager,{id:prop.id,version:prop.version});
  assert.equal(draft.created,true);
  assert.equal((await createDraft(pool,req('POST'),manager,{id:prop.id,version:prop.version})).created,false);
  // Teacher 2 has an approved permission covering the 15-minute late interval.
  // The late event appears blue but is not accepted until explicit manager action.
  const report2=await read(pool,req('GET',other.id),manager,'report'),ref=report2.proposals.find(x=>x.partial&&x.body.includes('تأخر صباحي'));
  assert(ref?.canAcceptDocumented);assert.equal(report2.counts.acceptedMinutes,0);
  await assert.rejects(createDraft(pool,req('POST',other.id),teacher,{id:ref.id,version:ref.version,action:'accept-documented'}),/Personal scope|Forbidden/);
  assert.equal((await createDraft(pool,req('POST',other.id),manager,{id:ref.id,version:ref.version,action:'accept-documented'})).accepted,true);
  await assert.rejects(createDraft(pool,req('POST',other.id),manager,{id:ref.id,version:ref.version,action:'accept-documented'}),/Current documented incident/);
  assert.equal((await read(pool,req('GET',other.id),manager,'report')).counts.acceptedMinutes,15);
  assert.equal((await pool.query('SELECT count(*) FROM hani_sign_records')).rows[0].count,'1');
  console.log('Actual PostgreSQL: complete approved reference accepted only by explicit manager, no duplicate inquiry.');
  const store=require('../../../../server-development/sequential-store.cjs').open(pool);
  const mine=await store.managerTasks(manager);assert(mine.some(x=>x.id===draft.id&&x.group==='mine'));
  await assert.rejects(store.read(teacher,draft.id),/Not found/);await assert.rejects(store.read(other,draft.id),/Not found/);
  const ink={version:1,strokes:[{width:0.02,points:[[0,0],[0.5,0.5],[1,0.1]]}]};
  const first=browser?await browser.signed(browser.m,'حفظ التوقيع وإرسال','/sign'):await store.change(manager,draft.id,1,'sign',{slot:'manager',ink,method:'remote',size:1});
  assert.equal((await store.read(teacher,draft.id)).version,2);await assert.rejects(store.read(other,draft.id),/Not found/);
  const pending=await store.teacherTasks(teacher);assert(pending.some(x=>x.record===draft.id&&x.state==='pending'));
  let second;
  if(browser){const {t,route,signed}=browser;await t.goto(route('teacher','task','&id='+draft.id));await t.getByPlaceholder('اكتب إفادتك هنا').fill('إفادة اختبار وهمية');second=await signed(t,'حفظ التوقيع وإرسال','/sign')}
  else second=await store.change(teacher,draft.id,first.version,'sign',{slot:'teacher',ink,method:'remote',size:1,reply:'إفادة اختبار وهمية'});
  assert((await store.managerTasks(manager)).some(x=>x.id===draft.id&&x.group==='mine'));assert((await store.teacherTasks(teacher)).some(x=>x.record===draft.id&&x.state==='awaiting'));
  let final;
  if(browser){const {m,route,signed}=browser;await m.goto(route('manager','task','&id='+draft.id));await m.getByPlaceholder('سبب القرار').waitFor().catch(async e=>{console.log('FINAL DECISION VIEW',await m.locator('body').innerText());throw e});await m.locator('select').filter({has:m.locator('option[value=reject]')}).selectOption('reject');await m.getByPlaceholder('سبب القرار').fill('قرار اختبار وهمي');final=await signed(m,'حفظ القرار واعتماد المساءلة','/approve');console.log('ACTUAL CLEAN V5 browser director signature, teacher reply/signature, and final director decision passed')}
  else final=await store.change(manager,draft.id,second.version,'approve',{decision:{accepted:false,reason:'قرار اختبار وهمي',ink}});
  assert(policy.verify(final));const approved=await store.pdf(manager,draft.id,final.version);assert.equal(approved.subarray(0,4).toString(),'%PDF');
  const after=await read(pool,personal,teacher,'report');assert.equal(after.counts.rejectedMinutes,15);
  assert.equal((await pool.query('SELECT count(*) FROM hani_hodoor_v2_review')).rows[0].count,'2');
  assert.equal((await pool.query('SELECT count(*) FROM hani_sign_pdf_archive')).rows[0].count,'1');
  assert.equal((await pool.query('SELECT count(*) FROM hani_staff_ledger')).rows[0].count,'0');
  assert.equal((await pool.query('SELECT count(*) FROM hani_sign_records')).rows[0].count,'1');
  console.log('Actual PostgreSQL + two Excel files + cumulative receipt + central task/role isolation + two personal test signatures + final director test decision + archived PDF + 15 minutes passed.');
  // Extra synthetic dated observations; no official source or real person.
  const more=[['2026-12-27','07:30',true],['2026-12-28','08:45',false],['2026-12-29','08:45',false],['2026-12-30','09:30',false]];
  const raw={from:'2026-12-27',to:'2026-12-30',attendanceDigest:'c'.repeat(64),permissionDigest:'d'.repeat(64),attendance:more.map(([day,arrival])=>({teacher:teacher.id,day,state:'present',arrival,departure:'11:33',exits:[]})),permissions:[]};
  const storage=require('../server/storage.cjs').open(pool),p2=await storage.preview(manager,raw);await storage.commit(manager,raw,p2.reviewToken);
  for(const [date,arrival,accepted] of more){
   const report=await read(pool,req('GET'),manager,'report');const prop=report.proposals.find(x=>x.partial&&x.body.includes(date.replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]))&&x.body.includes('تأخر صباحي'));assert(prop);
   const rec=await createDraft(pool,req('POST'),manager,{id:prop.id,version:prop.version});
   const one=await store.change(manager,rec.id,1,'sign',{slot:'manager',ink,method:'remote',size:1});
   const two=await store.change(teacher,rec.id,one.version,'sign',{slot:'teacher',ink,method:'remote',size:1,reply:'إفادة اختبار وهمية'});
   await store.change(manager,rec.id,two.version,'approve',{decision:{accepted,reason:'قرار اختبار وهمي',ink}});
  }
  const fin=await read(pool,req('GET'),manager,'report');assert.equal(fin.counts.rejectedMinutes,420);assert.equal(fin.counts.acceptedMinutes,45);assert.deepEqual(fin.stageDrafts.map(x=>x.hours),[2,3,4,5,6,7]);assert(fin.stageDrafts.every(x=>x.state==='draft'));assert.equal((await pool.query('SELECT count(*) FROM hani_staff_ledger')).rows[0].count,'0');
  const c=await pool.connect();try{await c.query('BEGIN');await require('../server/thresholds.cjs').refresh(c,school,teacher.id,'2026');await c.query('COMMIT')}finally{c.release()}
  assert.equal((await pool.query('SELECT count(*) FROM hani_hodoor_v2_draft_stage')).rows[0].count,'6');
  console.log('Actual PostgreSQL crossed 2–7 hours once; 45 accepted minutes excluded; six drafts only; no absence/payroll action.');
  const notices=require('../server/notice-contract.cjs'),ids=[2,3,4,5,6].map(hours=>notices.idFor(teacher.id,'2026',hours));
  const docs=(await pool.query("SELECT state FROM hani_sign_records WHERE state?'hodoorNotice' ORDER BY id")).rows;
  assert.equal(docs.length,5);assert(docs.every(x=>x.state.version===1&&x.state.slots.every(s=>s.ink===null)&&!x.state.approval));
  assert.deepEqual(fin.stageDrafts.filter(x=>x.recordId).map(x=>x.hours),[2,3,4,5,6]);assert(!fin.stageDrafts.at(-1).recordId);
  for(const id of ids){assert((await store.managerTasks(manager)).some(x=>x.id===id&&x.group==='mine'));await assert.rejects(store.read(teacher,id),/Not found/)}
  const oral=await store.change(manager,ids[0],1,'sign',{slot:'manager',ink,method:'remote',size:1});
  assert(policy.verify(oral));assert.equal((await store.pdf(manager,ids[0],oral.version)).subarray(0,4).toString(),'%PDF');
  await assert.rejects(store.read(teacher,ids[0]),/Not found/);
  let issued;
  if(browser){const {m,inReport,signed}=browser;await inReport(m,'manager');const row=m.locator('tr').filter({hasText:'٣ ساعات'}).filter({has:m.getByRole('button',{name:'فتح التنبيه',exact:true})});assert.equal(await row.count(),1);await row.getByRole('button',{name:'فتح التنبيه',exact:true}).click();await m.locator('canvas.clean-task-ink').waitFor();issued=await signed(m,'حفظ التوقيع وإرسال','/sign')}
  else issued=await store.change(manager,ids[1],1,'sign',{slot:'manager',ink,method:'remote',size:1});
  assert(!issued.approval);assert((await store.teacherTasks(teacher)).some(x=>x.record===ids[1]&&x.state==='pending'));
  await assert.rejects(store.read(other,ids[1]),/Not found/);
  if(browser){const inbox=require('../../../../server-development/notification-inbox.cjs').open(pool);const seen=await inbox.timeline(teacher);assert(seen.items.some(x=>x.id===ids[1]&&x.documentType==='تنبيه حضوري'))}
  let noticeDone;
  if(browser){const {t,route,signed}=browser;await t.goto(route('teacher','task','&id='+ids[1]));await t.locator('canvas.clean-task-ink').waitFor();assert.equal(await t.getByPlaceholder('اكتب إفادتك هنا').count(),0);noticeDone=await signed(t,'حفظ التوقيع وإرسال','/sign');console.log('ACTUAL V5 notice opens once from the cumulative report; teacher signs acknowledgment without an extra inquiry.')}
  else noticeDone=await store.change(teacher,ids[1],issued.version,'sign',{slot:'teacher',ink,method:'remote',size:1});
  assert(policy.verify(noticeDone));assert.equal((await store.pdf(teacher,ids[1],noticeDone.version)).subarray(0,4).toString(),'%PDF');
  assert((await read(pool,req('GET'),manager,'report')).stageDrafts.filter(x=>x.state==='closed').length===2);
  assert.equal((await pool.query("SELECT count(*) FROM hani_sign_records WHERE state?'hodoorNotice'")).rows[0].count,'5');
  console.log('Actual PostgreSQL: five unsigned tasks for 2–6, personal oral record and written acknowledgment archived; no record issues a deduction at 7.');

  const stageReq={method:'GET',url:'/api/signing/staff-reconciliation/hodoor/stage.pdf?financialYear=2026&teacher='+teacher.id+'&hours=7',headers:req('GET').headers};
  const draftPDF=await stagePdf(pool,stageReq,manager);assert.equal(draftPDF.subarray(0,4).toString(),'%PDF');
  await assert.rejects(stagePdf(pool,stageReq,teacher),/Personal scope/);
  const correction={...raw,attendanceDigest:'e'.repeat(64),attendance:raw.attendance.map(x=>x.day==='2026-12-28'?{...x,arrival:'08:30'}:x)};
  const pc=await storage.preview(manager,correction);await storage.commit(manager,correction,pc.reviewToken,{acknowledgeChanges:true});
  const corrected=await read(pool,req('GET'),manager,'report');assert(corrected.stageDrafts.some(x=>x.hours===7&&x.state==='needs-review'));
  await assert.rejects(stagePdf(pool,stageReq,manager),/Current draft requires review/);await assert.rejects(store.change(manager,ids[2],1,'sign',{slot:'manager',ink,method:'remote',size:1}),/Notice source changed|Notice draft requires review/);
  console.log('Actual threshold PDF only for the manager; altered source blocks stale referral preview.');
  // Store a date-range reference without manufacturing a daily permission duration.
  const range={from:'2027-01-03',to:'2027-01-04',attendanceDigest:'a'.repeat(64),permissionDigest:'f'.repeat(64),attendance:[{teacher:other.id,day:'2027-01-03',state:'absent',arrival:'-',departure:'-'}],permissions:['2027-01-03','2027-01-04'].map(day=>({teacher:other.id,day,requestId:'SYNTHETIC-RANGE',status:'approved',type:'مهمة عمل',from:'-',to:'-',scope:'range-review',originFromDay:'2027-01-03',originToDay:'2027-01-04',originFromClock:'08:00',originToClock:'09:00'}))};
  const rp=await storage.preview(manager,range);assert.equal((await storage.commit(manager,range,rp.reviewToken)).changes,3);
  const rr=await read(pool,{...req('GET',other.id),url:req('GET',other.id).url.replace('financialYear=2026','financialYear=2027')},manager,'report');
  assert.equal(rr.counts.absenceDays,1);assert.equal(rr.counts.unreferencedAbsenceDays,0);
  assert.equal(rr.counts.acceptedMinutes,15);assert.equal(rr.counts.rejectedMinutes,0);
  assert.equal(rr.timeReport.flatMap(x=>x.incidents).filter(x=>x.مدة_الطلب===null).length,2);
  assert.equal(rr.financial.reviewedUnacceptedMinutes,0);
  console.log('Actual PostgreSQL: untimed multi-day source remains visible without invented daily minutes or duplicate absence inquiry.');
  const absenceBatch={from:'2027-01-04',to:'2027-01-04',attendanceDigest:'b'.repeat(64),permissionDigest:'9'.repeat(64),attendance:[{teacher:teacher.id,day:'2027-01-04',state:'absent',arrival:'-',departure:'-'}],permissions:[]};
  const ap=await storage.preview(manager,absenceBatch);await storage.commit(manager,absenceBatch,ap.reviewToken);
  const absenceReport=await read(pool,req('GET'),manager,'report');
  assert(absenceReport.proposals.some(x=>!x.partial&&x.day==='2027-01-04'));
  const reportPdf=require('../server/v590.cjs').reportPdf;
  const pdfM={...req('GET'),url:req('GET').url.replace('/report?','/report.pdf?kind=absence&')};
  const pdfT={...personal,url:personal.url.replace('/report?','/report.pdf?kind=time&')};
  const absPDF=await reportPdf(pool,pdfM,manager),timePDF=await reportPdf(pool,pdfT,teacher);
  assert.equal(absPDF.subarray(0,4).toString(),'%PDF');assert.equal(timePDF.subarray(0,4).toString(),'%PDF');
  if(process.env.HODOOR_REPORT_PROOF_DIR){const proof=process.env.HODOOR_REPORT_PROOF_DIR;if(!/^\/tmp\/hodoor-report-proof-[A-Za-z0-9]+$/.test(proof))throw Error('Test output directory only');fs.writeFileSync(path.join(proof,'absence.pdf'),absPDF);fs.writeFileSync(path.join(proof,'time.pdf'),timePDF);}
  for(const bytes of [absPDF,timePDF]){const info=execFileSync('pdfinfo',['-'],{input:bytes,encoding:'utf8'});assert.match(info,/A4/);assert.match(info,/Pages:\s+1/)}
  await assert.rejects(reportPdf(pool,pdfM,other),/Personal scope/);
  if(browser){
   const {t,inReport}=browser;await inReport(t,'teacher');const response=t.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/hodoor/report.pdf'));await t.getByRole('button',{name:'معاينة تقرير التأخر PDF',exact:true}).click();const pdfRes=await response;assert.equal(pdfRes.status(),200);
   assert.equal((await pdfRes.body()).subarray(0,4).toString(),'%PDF');const dialog=t.locator('dialog.pdf-reader[open]');await dialog.waitFor();await dialog.getByRole('button',{name:'رجوع',exact:true}).click();await dialog.waitFor({state:'detached'});
   console.log('ACTUAL V5 teacher PDF preview for own cumulative report; manager absence report and teacher time report A4, cross-account PDF denied.')
  }

  if(browser){const {m,inReport}=browser;await inReport(m,'manager');const button=m.getByRole('button',{name:'فتح تسجيل الغياب',exact:true});assert.equal(await button.count(),1);await button.click();
   await m.waitForURL(u=>u.searchParams.get('view')==='absence-new'&&u.searchParams.get('teacher')===teacher.id&&u.searchParams.get('from')==='2027-01-04'&&u.searchParams.get('to')==='2027-01-04');
   const selection=m.locator('input[type=checkbox][value="'+teacher.id+'"]');await selection.waitFor();assert(await selection.isChecked());
   assert.equal((await pool.query('SELECT count(*) FROM hani_staff_ledger')).rows[0].count,'0');
   console.log('ACTUAL V5 missing absence opens existing single reviewed workflow, preselects teacher and exact day, no automatic absence or waiting.');
  }
  const binding=require('../server/binding.cjs'),opts={reserve:ids=>binding.reserveCodes(ids,dir)};
  const existing=await pool.query('SELECT code,teacher FROM hani_hodoor_v2_binding ORDER BY code');
  assert.deepEqual(existing.rows,[{code:1,teacher:teacher.id},{code:2,teacher:other.id}]);
  const third='acceptance-teacher-3',fourth='acceptance-teacher-4';
  for(const id of [third,fourth])await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'teacher')",[id,school]);
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'synthetic-3',third,manager.id]);
  const roster3=[{id:'synthetic-3',name:'معلم جديد',hodoorSyntheticIdentity:'TEST-C'},{...staff[1]},{...staff[0],name:'اسم معدل'}];
  await pool.query("UPDATE hani_legacy_stage SET payload=jsonb_set(payload,'{staff}',$2::jsonb) WHERE school=$1",[school,JSON.stringify(roster3)]);
  const next=JSON.parse(execFileSync('python3',['-I','-B',path.join(__dirname,'../server/pair.py'),dir],{input:JSON.stringify({attendance:fs.readFileSync(path.join(tmp,'Downloads','next.xlsx')).toString('base64'),permissions:p}),encoding:'utf8'}));
  const np=await importer.preview(manager,next.id);assert.equal(np.teachers,2);
  // Prepare a strictly coded envelope from genuine local sanitized workbooks.
  const transport=require('../server/coded-pair-transport.cjs'),{registry}=await binding.reserveCodes(['TEST-A','TEST-B','TEST-C'],dir),envelope=transport.envelope(await readReceipt(next.id,dir),registry),receiver=transport.openSyntheticTransport(pool);
  assert.doesNotMatch(JSON.stringify(envelope),/TEST-A|TEST-B|TEST-C|اسم وهمي|UEsDB/);
  await assert.rejects(receiver.preview(teacher,envelope),/Synthetic manager/);
  await assert.rejects(receiver.preview(manager,{...envelope,rawWorkbook:'UEsDB'}),/envelope/);
  const wrong=transport.envelope(await readReceipt(next.id,dir),'d'.repeat(64));
  await assert.rejects(receiver.preview(manager,wrong),/Verified local registry/);
  if(browser){
   const post=(page,role,action,body)=>page.evaluate(async ({role,action,body})=>{const r=await fetch('/api/signing/staff-reconciliation/hodoor/coded-pair/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Hani-Role':role},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}},{role,action,body});
   assert.equal((await post(browser.t,'teacher','preview',{envelope})).status,403);
   assert.equal((await post(browser.m,'manager','preview',{envelope,rawWorkbook:'UEsDB'})).status,400);
   const received=await post(browser.m,'manager','preview',{envelope});assert.equal(received.status,200);assert.equal(received.body.teachers,2);
   const accepted=await post(browser.m,'manager','commit',{envelope,reviewToken:received.body.reviewToken,acknowledgeChanges:false});assert.equal(accepted.status,200);assert.equal(accepted.body.changes,1);
   const replay=await post(browser.m,'manager','commit',{envelope,reviewToken:received.body.reviewToken,acknowledgeChanges:false});assert.equal(replay.status,200);assert.equal(replay.body.duplicate,true);
   console.log('Actual V5 HTTP coded transport: verified synthetic account/registry, names and workbook bytes absent, rejected teacher/raw input, one new source, replay safe.');
  }else{const received=await receiver.preview(manager,envelope);assert.equal((await receiver.commit(manager,envelope,received.reviewToken)).changes,1);assert.equal((await receiver.commit(manager,envelope,received.reviewToken)).duplicate,true)}

  assert.equal((await pool.query('SELECT code FROM hani_hodoor_v2_binding WHERE teacher=$1',[third])).rows[0].code,3);
  await pool.query('UPDATE hani_sign_accounts SET active=false WHERE id=$1',[teacher.id]);
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'synthetic-4',fourth,manager.id]);
  const roster4=[{id:'synthetic-4',name:'معلم جديد رابع',hodoorSyntheticIdentity:'TEST-D'},...roster3];
  await pool.query("UPDATE hani_legacy_stage SET payload=jsonb_set(payload,'{staff}',$2::jsonb) WHERE school=$1",[school,JSON.stringify(roster4)]);
  assert.equal((await binding.sync(pool,manager,opts)).added,1);
  assert.deepEqual((await pool.query('SELECT code,teacher FROM hani_hodoor_v2_binding ORDER BY code')).rows,[{code:1,teacher:teacher.id},{code:2,teacher:other.id},{code:3,teacher:third},{code:4,teacher:fourth}]);
  assert.equal((await binding.sync(pool,manager,opts)).added,0);
  const replacementDir=path.join(tmp,'replacement-registry');fs.mkdirSync(replacementDir);
  await assert.rejects(binding.sync(pool,manager,{reserve:ids=>binding.reserveCodes(ids,replacementDir)}),/Local registry changed/);
  assert.equal((await pool.query('SELECT count(*) FROM hani_hodoor_v2_binding')).rows[0].count,'4');
  await pool.query("UPDATE hani_legacy_stage SET payload=jsonb_set(payload,'{staff}',$2::jsonb) WHERE school=$1",[school,JSON.stringify(roster4.map(x=>x.id==='synthetic-4'?{...x,hodoorSyntheticIdentity:'TEST-B'}:x))]);
  await assert.rejects(binding.sync(pool,manager,opts),/Verified unique/);
  assert.equal((await pool.query('SELECT count(*) FROM hani_hodoor_v2_binding')).rows[0].count,'4');
  const rollbackClient=await pool.connect();try{await assert.rejects(rollbackClient.query(fs.readFileSync(path.join(__dirname,'../server/rollback-empty.sql'),'utf8')),/Refusing to discard records/);await rollbackClient.query('ROLLBACK')}finally{rollbackClient.release()}
  assert.equal((await pool.query('SELECT count(*) FROM hani_hodoor_v2_binding')).rows[0].count,'4');
  console.log('Actual PostgreSQL + SQLite: new verified synthetic teacher auto-bound on import, renamed/reordered roster unchanged, inactive code not reused, duplicate identity and changed registry rejected; rollback protects populated records.');


 }finally{await browser?.close();await pool.end();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
