'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument}=require('pdf-lib'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const root=path.join(__dirname,'..'),sha=b=>createHash('sha256').update(b).digest('hex'),elapsed=t=>Math.round(performance.now()-t);
const names={m:'pdf-speed-manager',a:'pdf-speed-absent',b:'pdf-speed-cover',p:'pdf-speed-pupil',other:'pdf-speed-other'},school='synthetic-pdf-speed',date='2026-12-23';
test('full occurrence delete from clean teacher/task lists, linked waiting removed, independent evidence and signed history stay exact',{timeout:180000},async()=>{
 const dsn=process.env.HANI_GROUP_ARCHIVE_DB;assert.ok(dsn);const u=new URL(dsn);assert.equal(u.pathname,'/hani_group_archive');assert.equal(u.username,'hani_test');assert.ok(u.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&u.hostname==='postgres');
 const pool=new Pool({connectionString:dsn});let server,chrome,safari;
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','notification-receipts.sql','academic-terms.sql','manager-identity.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  for(const id of ['m','a','b','p','other'])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[names[id],id==='other'?'other-fixture':school,id==='m'||id==='other'?'manager':id==='p'?'student':'teacher']);
  const m={id:names.m},a={id:names.a},b={id:names.b},auth=sessions(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),staff=require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true}),records=require('../server-development/sequential-store.cjs').open(pool),terms=require('../server-development/academic-terms.cjs').open(pool),managerIdentity=require('../server-development/manager-identity.cjs').open(pool);
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة تجريبية',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'raw-a',name:'معلم تجريبي غائب'},{id:'raw-b',name:'معلم تجريبي منتظر'}],events:[],students:[],letters:[],meetings:[],duties:[]}});
  for(const [src,id]of[['raw-a',a.id],['raw-b',b.id]])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,src,id,m.id]);
  await terms.save(m,{academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07',expectedAccount:m.id,expectedRevision:0,reviewed:true});
  await students.profile(m,names.p,'طالب تجريبي',1,'A');
  const periods=Array.from({length:5},(_,i)=>({period:i+1,start:420+35*i,end:455+35*i,subject:'علوم',teacher:a.id}));await students.timetable(m,1,'A',3,'2026-12-20',periods);
  const ink={version:1,strokes:[{points:[[.1,.1],[.5,.6]],width:.02}]},e={key:'ui-absence-'+sha(JSON.stringify(['staff-absence-ui-v1',m.id,a.id,date,date])),teacher:a.id,kind:'absence',from:date,to:date,note:''},scope=await terms.resolve(m,{academicYear:'1448',semester:1});
  const plan=await staff.waitingPlan(m,{expectedAccount:m.id,events:[e],createDrafts:true,choices:{}},scope);
  const published=await staff.batchAbsence(m,{expectedAccount:m.id,events:plan.events,createDrafts:true,waitingPlan:{fingerprint:plan.fingerprint,choices:{}},ink},scope);
  assert.ok(published.results.length===1);const index=await staff.archive(m,scope);assert.equal(index.waiting.length,5);assert.ok(index.waiting.every(x=>x.date===date&&x.draft));
  const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'910',HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'});
  server=serve(records,auth,raw,{academicTerms:terms,staffLedger:staff,studentStore:students,legacyStage:stage,managerIdentity,notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),allowInsecureDevelopment:true});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
  const token=await auth.issue(m.id),teacherToken=await auth.issue(a.id),otherToken=await auth.issue(names.other);
  const headers={Authorization:'Bearer '+token,'x-hani-academic-year':'1448','x-hani-semester':'1'};
  const api='staff-ledger/archive.pdf?'+new URLSearchParams({kind:'day',date,expectedAccount:m.id,sessionRole:'manager',academicYear:'1448',semester:'1'}),url=origin+'/api/signing/'+api;
  const active=p=>p.events.find(e=>e.activeAccountability&&e.from===date);
  let absence=await records.read(m,published.results[0].draft.id);
  absence=await records.change(a,absence.id,absence.version,'sign',{slot:'teacher',ink,method:'remote',reply:'CANCELLED_REPLY_UNIQUE'});
  absence=await records.change(m,absence.id,absence.version,'approve',{decision:{accepted:true,classification:'إجازة مرضية',ink}});
  let waiting=await records.read(m,index.waiting[0].draft.id);
  // Exact historical auto duty, before source-key metadata was introduced.
  // Reproduce old unsigned row, retain its real create audit transaction.
  await pool.query("UPDATE hani_sign_records SET state=state #- '{waitingDuty,absenceEventKey}' WHERE id=$1",[waiting.id]);waiting=await records.read(m,waiting.id);
  waiting=await records.change({id:waiting.slots[0].account},waiting.id,waiting.version,'sign',{slot:'cover',ink,method:'remote'});
  const signed=Buffer.from(await records.pdf(m,absence.id,absence.version)),waitSigned=Buffer.from(await records.pdf(m,waiting.id,waiting.version));
  const otherDate='2026-12-22',otherEvent={...e,key:'ui-absence-'+sha(JSON.stringify(['staff-absence-ui-v1',m.id,b.id,otherDate,otherDate])),teacher:b.id,from:otherDate,to:otherDate};
  const otherPlan=await staff.waitingPlan(m,{expectedAccount:m.id,events:[otherEvent],createDrafts:true,choices:{}},scope),otherBatch=await staff.batchAbsence(m,{expectedAccount:m.id,events:otherPlan.events,createDrafts:true,waitingPlan:{fingerprint:otherPlan.fingerprint,choices:{}},ink},scope);
  let other=await records.read(m,otherBatch.results[0].draft.id);
  other=await records.change(b,other.id,other.version,'sign',{slot:'teacher',ink,method:'remote',reply:'OTHER_CANCELLED_REPLY_UNIQUE'});
  other=await records.change(m,other.id,other.version,'approve',{decision:{accepted:true,classification:'إجازة مرضية',ink}});
  const otherSigned=await records.pdf(m,other.id,other.version);
  const get=async(kind,fields={})=>{const r=await fetch(origin+'/api/signing/staff-ledger/archive.pdf?'+new URLSearchParams({kind,expectedAccount:m.id,sessionRole:'manager',academicYear:'1448',semester:'1',...fields}),{headers});assert.equal(r.status,200);return Buffer.from(await r.arrayBuffer());},count=async b=>(await PDFDocument.load(b)).getPageCount(),pdfText=b=>require('node:child_process').execFileSync('pdftotext',['-layout','-','-'],{input:b,encoding:'utf8'});
  const old=await get('day',{date});const oldOther=await get('day',{date:otherDate}),oldTeacher=await get('accountability',{teacher:a.id});assert.ok(pdfText(old).includes('CANCELLED_REPLY_UNIQUE'));assert.ok(pdfText(oldTeacher).includes('CANCELLED_REPLY_UNIQUE'));assert.ok(pdfText(oldOther).includes('OTHER_CANCELLED_REPLY_UNIQUE'));
  const engine=process.env.ENGINE==='webkit'?(safari=await webkit.launch()):(chrome=await chromium.launch({args:['--no-sandbox']})),ctx=await engine.newContext(process.env.ENGINE==='webkit'?{...devices['iPad Mini']}:{viewport:{width:1280,height:800}});await ctx.addCookies([{name:'hani_session_manager',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();
  const goto=(view,params={})=>page.goto(origin+'/clean-v5/index.html?'+new URLSearchParams({role:'manager',view,...params}));
  const dayCard=d=>page.locator('[data-archive-date="'+d+'"]');await goto('absence-days');await dayCard(date).waitFor();await dayCard(otherDate).waitFor();
  const remove=async(menu)=>{const response=page.waitForResponse(r=>r.url().endsWith('/staff-ledger/withdraw-absence')&&r.request().method()==='POST');await menu.click();await page.getByRole('button',{name:'حذف المساءلة',exact:true}).last().click();await page.getByRole('dialog').getByRole('button',{name:'حذف المساءلة',exact:true}).click();const r=await response;assert.equal(r.status(),200,await r.text());const result=await r.json();assert.equal(result.accountabilityOnly,false);return result;};
  await goto('absence-teacher',{teacher:a.id});await page.locator('details.panel > summary').waitFor();await page.locator('details.panel > summary').click();await remove(page.locator('details.panel .absence-transaction details.absence-actions summary'));

  await goto('absence-days');await dayCard(otherDate).waitFor();assert.equal(await dayCard(date).count(),0,'deleted source fact and exact generated waiting disappear from the current date grid');
  const after=await get('day',{date}),afterTeacher=await get('accountability',{teacher:a.id}),afterLedger=await get('cumulative',{teacher:a.id}),afterWaiting=await get('waiting',{date});assert.equal(await count(after),1);assert.equal(await count(afterTeacher),1);assert.ok(!pdfText(after).includes('CANCELLED_REPLY_UNIQUE'));assert.ok(!pdfText(afterTeacher).includes('CANCELLED_REPLY_UNIQUE'));assert.ok(!pdfText(afterLedger).includes('CANCELLED_REPLY_UNIQUE'));assert.equal(sha(await get('day',{date:otherDate})),sha(oldOther));
  const current=await staff.archive(m,scope);assert.equal(current.waiting.filter(w=>w.date===date).length,0);assert.equal((await staff.personal(a)).events.length,0);assert.equal((await students.waitingReport(m,date)).length,0);
  assert.ok((await records.read(m,waiting.id)).cancelled);assert.ok(!(await records.teacherTasks({id:waiting.slots[0].account})).some(r=>r.record===waiting.id));
  await goto('tasks',{group:'completed'});const card=page.locator('[data-record-id="'+other.id+'"]');await card.waitFor();await remove(card.locator('details.clean-task-menu summary'));
  await goto('absence-days');await page.locator('[data-absence-view="absence-days"]').waitFor();assert.equal(await dayCard(otherDate).count(),0,'date with only cancelled accountability absent from current daily grid');
  const archive=await staff.archive(m,scope);assert.ok(!archive.dates.includes(otherDate));assert.equal(archive.waiting.filter(w=>w.date===date).length,0);assert.equal((await staff.personal(b)).events.length,0);
  assert.deepEqual(await records.pdf(m,absence.id,absence.version),signed);assert.deepEqual(await records.pdf(m,waiting.id,waiting.version),waitSigned);assert.deepEqual(await records.pdf(m,other.id,other.version),otherSigned);
  const newPlan=await staff.waitingPlan(m,{expectedAccount:m.id,events:[e],createDrafts:true,choices:{}},scope);assert.notEqual(newPlan.events[0].key,e.key);const newBatch=await staff.batchAbsence(m,{expectedAccount:m.id,events:newPlan.events,createDrafts:true,waitingPlan:{fingerprint:newPlan.fingerprint,choices:{}},ink},scope);assert.notEqual(newBatch.results[0].draft.id,absence.id);const reissued=await staff.archive(m,scope);assert.equal(reissued.waiting.filter(w=>w.date===date).length,5);assert.ok(reissued.waiting.every(w=>!index.waiting.some(x=>w.draft.id===x.draft.id)));assert.equal((await staff.personal(a)).events.length,1);
  // An already completed student followup is independent evidence. Cancel the
  // exact new absence but retain that raw recorded slot and its author.
  const rewait=reissued.waiting[0],sr=await students.read(m,names.p,date);
  const written=await students.followup({id:rewait.cover},names.p,date,sr.version,rewait.period,{attendanceStatus:'present',participation:'completed',homework:'unrecorded',recitation:'unrecorded',behavior:'unrecorded',skills:'unrecorded',notes:'independent student evidence',work:'work evidence'},scope);
  const before=(await students.read(m,names.p,date)).state.slots.find(s=>s.period===rewait.period);assert.equal(before.status,'present');
  const activeNew=await records.read(m,newBatch.results[0].draft.id),cancel=await staff.withdrawAbsence(m,{expectedAccount:m.id,record:activeNew.id,version:activeNew.version,simple:true,confirmed:true},scope);assert.equal(cancel.accountabilityOnly,false);assert.ok(cancel.preservedStudentSlots>0);
  assert.deepEqual((await students.read(m,names.p,date)).state.slots.find(s=>s.period===rewait.period),before);assert.equal((await students.waitingReport(m,date)).length,0);assert.equal((await staff.archive(m,scope)).waiting.length,0);assert.ok(!(await students.lessons({id:rewait.cover},date)).some(x=>x.waiting));const freshStudent=await students.read(m,names.p,date);await assert.rejects(()=>students.followup({id:rewait.cover},names.p,date,freshStudent.version,rewait.period,{attendanceStatus:'absent',participation:'unrecorded',homework:'unrecorded',recitation:'unrecorded',behavior:'unrecorded',skills:'unrecorded',notes:'should not edit retired assignment',work:''},scope),{status:409});
  const legacyDate='2026-12-30',legacyEvent={...e,key:'ui-absence-'+sha(JSON.stringify(['staff-absence-ui-v1',m.id,a.id,legacyDate,legacyDate])),from:legacyDate,to:legacyDate},legacyPlan=await staff.waitingPlan(m,{expectedAccount:m.id,events:[legacyEvent],createDrafts:true,choices:{}},scope),legacyBatch=await staff.batchAbsence(m,{expectedAccount:m.id,events:legacyPlan.events,createDrafts:true,waitingPlan:{fingerprint:legacyPlan.fingerprint,choices:{}},ink},scope),legacy=await records.read(m,legacyBatch.results[0].draft.id);
  const oldCancel=await staff.withdrawAbsence(m,{expectedAccount:m.id,record:legacy.id,version:legacy.version,reason:'old V5.58 simple cancellation',formal:true,accountabilityOnly:true},scope);assert.ok(oldCancel.accountabilityOnly);
  await pool.query("UPDATE hani_sign_records SET state=jsonb_set(state,'{simpleCancellation}','true') WHERE id=$1",[legacy.id]);
  // Old confirmed simple document-only tombstones in this scope reconcile,
  // while explicitly document-only formal decisions are not bulk erased.
  const migrated=await staff.archive(m,scope);assert.ok(!migrated.dates.includes(legacyDate));assert.equal(migrated.waiting.length,0);assert.equal((await staff.personal(a)).events.length,0);
  console.log('HANI_FULL_OCCURRENCE_CANCEL_CURRENT_AND_IMMUTABLE_HISTORY_PASS '+process.env.ENGINE);await ctx.close();
 }finally{if(chrome)await chrome.close();if(safari)await safari.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});