'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{webkit}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const {openEvidence}=require('./staff-evidence-store.cjs');
const {open:openLedger}=require('../../server-development/staff-ledger.cjs');
const {open:openStudents}=require('../../server-development/student-store.cjs');
const {serve,sessions}=require('../../server-development/sequential-http.cjs');
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
test('approved calendar protects canonical staff records and class waiting by scope; past records remain reviewable',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});
 const school='cal-ui',m={id:'cal-ui-m'},t='cal-ui-t',u='cal-ui-u',learner='cal-ui-student';
 const staffDay='2026-12-14',studentDay='2026-12-15',draftDay='2026-12-16',historic='2026-12-17';
 let browser,server;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$2,'manager'),($3,$2,'teacher'),($4,$2,'teacher'),($5,$2,'student'),('calendar-other-m','calendar-other','manager'),('calendar-other-t','calendar-other','teacher')",[m.id,school,t,u,learner]);
  await pool.query("INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES ($1,$2,'طالب تجريبي',1,'A')",[school,learner]);
  for(let d=0;d<5;d++)await pool.query("INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,1,'A',$2,'2026-01-01',$3::jsonb,$4)",[school,d,JSON.stringify([{period:1,start:420,end:465,subject:'لغتي',teacher:t}]),m.id]);
  const evidence=openEvidence(pool,{enableTransfer:true}),ledger=openLedger(pool,{reviewedCalendar:true}),students=openStudents(pool,{reviewedCalendar:true});
  const create=(day,scope)=>evidence.create(m,{type:'calendar',from:day,to:day,kind:'suspension',scope},image);
  const approve=e=>evidence.decide(m,e.id,{action:'review',revision:e.revision,reviewedDigest:e.fileDigest,confirmed:true,reason:'Synthetic calendar'});
  const entry=(key,day,teacher=t)=>({key,teacher,kind:'absence',from:day,to:day,note:'واقعة اصطناعية'});
  await approve(await create(staffDay,'staff'));await approve(await create(studentDay,'students'));await create(draftDay,'all');
  await assert.rejects(ledger.add(m,entry('must-block',staffDay)),{status:409});
  await assert.rejects(ledger.add(m,{...entry('multi-day','2026-12-13'),to:staffDay}),{status:409});
  await assert.rejects(ledger.batchAbsence(m,{createDrafts:true,events:[entry('first-allowed',draftDay,u),entry('second-closed',staffDay)]}),{status:409});
  assert.equal((await ledger.list(m,u,draftDay,draftDay)).events.length,0);
  await assert.rejects(students.autoWaiting(m,staffDay),err=>err.status===409&&err.message.includes('التقويم'));
  const valid=await ledger.add(m,entry('student-only-staff',studentDay));
  assert.equal(valid.created,true);assert.equal(valid.waiting[0].skipped,'reviewed-calendar');
  assert.equal((await pool.query('SELECT 1 FROM hani_student_days WHERE school=$1 AND day=$2',[school,studentDay])).rowCount,0);
  assert.equal((await ledger.add(m,entry('unapproved-no-block',draftDay))).created,true);
  assert.equal((await ledger.add({id:'calendar-other-m'},entry('school-isolated',staffDay,'calendar-other-t'))).created,true);
  const old=await ledger.add(m,entry('historic',historic));assert.equal(old.waiting[0].jobs.length,1);
  const before=await pool.query("SELECT state,version FROM hani_student_days WHERE school=$1 AND day=$2",[school,historic]);
  const existing=await ledger.list(m,t,historic,historic);const draftId=existing.events[0].draft.id;
  const beforeDoc=(await pool.query('SELECT state FROM hani_sign_records WHERE id=$1',[draftId])).rows[0];
  const reviewed=await approve(await create(historic,'all'));
  const replay=await ledger.add(m,entry('historic',historic));assert.equal(replay.created,false);assert.deepEqual(replay.waiting,[]);
  for(const f of [()=>students.autoWaiting(m,historic),()=>students.waitingCandidates(m,historic,t),()=>students.assignWaiting(m,historic,1,'A',1,t,u,'new-ref'),()=>students.importWaiting(m,[{id:'new-import',date:historic,absent:'x',rows:[{cover:'y',period:1,grades:[{grade:1,section:'A'}]}]}],{x:t,y:u})]){
   await assert.rejects(f,err=>err.status===409&&err.message.includes('التقويم'));
  }
  const after=await ledger.list(m,t,historic,historic);assert.equal(after.events[0].calendarConflict,true);assert.equal(after.waiting[0].calendarConflict,true);
  assert.deepEqual((await pool.query('SELECT state,version FROM hani_student_days WHERE school=$1 AND day=$2',[school,historic])).rows,before.rows);
  assert.deepEqual((await pool.query('SELECT state FROM hani_sign_records WHERE id=$1',[draftId])).rows[0],beforeDoc);

  const auth=sessions(pool),assets={};for(const f of ['hani-staff-ledger.html','hani-staff-ledger.js','hani-visual-status.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.resolve(__dirname,'../..',f))};
  server=serve({},auth,assets,{allowInsecureDevelopment:true,staffLedger:ledger,studentStore:students});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch({headless:true});const ctx=await browser.newContext({viewport:{width:820,height:1180},hasTouch:true});
  await ctx.addCookies([{name:'hani_session',value:await auth.issue(m.id),url,httpOnly:true,sameSite:'Strict'}]);
  const page=await ctx.newPage();await page.goto(url+'/hani-staff-ledger.html?view=ledger');await page.locator('#panel').waitFor();
  await page.waitForFunction(id=>Array.from(document.querySelectorAll('#teacher option')).some(o=>o.value===id),t);
  await page.locator('#teacher').selectOption(t);await page.locator('#from').fill(historic);await page.locator('#to').fill(historic);
  await page.locator('#load').click();await page.locator('.calendar-conflict').waitFor();
  assert.match(await page.locator('#rows').innerText(),/السجل محفوظ للمراجعة/);
  await page.locator('#waiting').click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('قرار التقويم المعتمد'));
  await page.locator('#from').fill(staffDay);await page.locator('#to').fill(staffDay);await page.locator('#save').click();
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('قرار تقويم معتمد للموظفين'));
  assert.equal((await ledger.list(m,t,staffDay,staffDay)).events.length,0);
  await evidence.decide(m,reviewed.id,{action:'revoke',revision:reviewed.revision,confirmed:true,reason:'Synthetic correction'});
  assert.equal((await ledger.list(m,t,historic,historic)).events[0].calendarConflict,false);
  assert.equal((await ledger.add(m,entry('new-after-revoke',historic,u))).created,true);
  console.log('HANI_REVIEWED_CALENDAR_CANONICAL_LEDGER_AND_WAITING_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
