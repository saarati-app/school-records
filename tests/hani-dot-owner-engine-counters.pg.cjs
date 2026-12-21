'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg');
const dashboard=require('../server-development/project-owner-dashboard.cjs');
const counts=require('../server-development/project-owner-engine-counters.cjs');
test('only the granted owner sees aggregate counts that track school events and never GitHub runs',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);
 assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/hani_test');
 const p=new Pool({connectionString:db.href});
 const env={HANI_PROJECT_OWNER_ACCOUNT:'own-exclusive',HANI_PROJECT_OWNER_SCHOOL:'own-school'};
 const panel=dashboard.open({pool:p,env,fetcher:async()=>{throw Error('offline fixture')}});
 try{
  await p.query(`INSERT INTO hani_sign_accounts(id,school,role)
    VALUES ('own-exclusive','own-school','manager'),('own-manager','own-school','manager'),
    ('own-teacher','own-school','teacher'),('own-parent','own-school','parent'),
    ('own-first','own-school','student'),('own-second','own-school','student'),
    ('foreign-teacher','other-school','teacher'),('foreign-pupil','other-school','student')`);
  await p.query("INSERT INTO hani_project_owner_grant(account,school,enabled) VALUES ('own-exclusive','own-school',true)");
  await assert.rejects(panel.data({id:'own-manager'}),e=>e.status===403);
  const before=(await panel.data({id:'own-exclusive'})).engines;
  assert.equal(before.status,'verified');
  assert.equal(before.roster.activeTeachers,1);
  assert.equal(before.today.attendance.periodsScheduled,0);
  const day=before.schoolDay;
  const cover={period:1,status:'absent',waiting:{reference:'one-cover'}};
  const first={profile:{grade:2,section:'أ'},slots:[cover,{period:2,status:'absent'}],dayDecision:'absent'};
  const second={profile:{grade:2,section:'أ'},slots:[{...cover,status:'present'},{period:2,status:'excused-leave'}],leave:{minute:470}};
  const pds=[['own-school','own-first',first],['own-school','own-second',second],['other-school','foreign-pupil',first]];
  for(const [school,student,state] of pds){
   await p.query('INSERT INTO hani_student_days(school,student,day,state) VALUES($1,$2,$3,$4)',[school,student,day,state]);
  }
  await p.query("INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES ('own-parent','own-first','own-school','own-exclusive')");
  await p.query("INSERT INTO hani_absence_replies(school,student,day,parent,status) VALUES ('own-school','own-first',$1,'own-parent','pending')",[day]);
  await p.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES ('own-school','late','own-teacher','late',$1,$1,'','own-exclusive')",[day]);
  const sign=async(id,school,fields)=>{
   await p.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,1,$3)',[id,school,{id,school,version:1,...fields}]);
  };
  await sign('paper-open','own-school',{slots:[{ink:null}],approval:null,paperAttendance:{date:day,arrival:425}});
  await sign('ready','own-school',{slots:[{ink:{}}],approval:null});
  await sign('approved','own-school',{slots:[{ink:{}}],approval:{by:'own-exclusive'}});
  await sign('foreign','other-school',{slots:[{ink:{}}],approval:{by:'foreign-teacher'}});
  await p.query("INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES('approved',1,'digest','bytes',decode('25','hex'))");
  const after=(await panel.data({id:'own-exclusive'})).engines;
  assert.equal(after.source,'postgresql');assert.equal(after.schoolDay,day);
  assert.ok(Number.isFinite(Date.parse(after.checkedAt)));
  assert.deepEqual(after.today.attendance,{studentDays:2,fullDayAbsence:1,leaveDays:1,periodsScheduled:4,periodsRecorded:4,
   periodsPresent:1,periodsAbsent:2,periodsExcusedLeave:1,periodsPartial:0,periodsUnrecorded:0,coveredClassPeriods:1});
  assert.deepEqual(after.today.guardianReplies,{seenWithoutReply:0,pending:1,approved:0,rejected:0});
  assert.equal(after.today.staffLedger.lateEntries,1);
  assert.deepEqual(after.today.paperAttendance,{records:1,arrivalRecorded:1,departureRecorded:0,approved:0});
  assert.deepEqual(after.centralSigning,{records:3,awaitingSignature:1,awaitingApproval:1,approved:1,approvedWithCurrentPdf:1,unclassified:0});
  assert.doesNotMatch(JSON.stringify(after),/own-exclusive|own-teacher|foreign-pupil|one-cover/);
  await p.query('UPDATE hani_project_owner_grant SET enabled=false');
  await assert.rejects(panel.data({id:'own-exclusive'}),e=>e.status===403);
  assert.deepEqual(await counts.read({query:async()=>{throw Error('offline')}},'own-school'),
   {schema:1,source:'postgresql',status:'unavailable',schoolDay:null,checkedAt:null,roster:null,today:null,centralSigning:null});
  console.log('HANI_OWNER_ENGINE_COUNTERS_DATABASE_ONLY_AND_SCHOOL_SCOPED_OK');
 }finally{await p.end()}
});
