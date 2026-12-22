'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{readFileSync}=require('node:fs'),path=require('node:path');
const dsn=process.env.HANI_PERIOD_REPLAY_TEST_DB;
test('PostgreSQL replay deduplicates concurrent requests and rolls back stale or rejected claims',{skip:!dsn},async()=>{
 const url=new URL(dsn);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)&&url.pathname==='/hani_period_replay');
 const {Pool}=require('pg'),{open}=require('../server-development/student-store.cjs'),pool=new Pool({connectionString:dsn});
 const m={id:'offline-director'},t={id:'offline-teacher'},student='offline-pupil',s=open(pool);
 const date='2026-12-20',scope={date,grade:1,section:'A',period:1,student};
 const act=b=>s.periodWorkflowAction(t,{...scope,...b});
 const replay=(rev,key=randomUUID())=>({key,actor:t.id,school:'offline-fixture',role:'teacher',expectedWorkflowRevision:rev});
 const count=async()=>Number((await pool.query("SELECT count(*) AS n FROM hani_student_period_replay WHERE school='offline-fixture'")).rows[0].n);
 try{
  for(const f of ['schema.sql','sessions.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql'])await pool.query(readFileSync(path.join(__dirname,'../server-development',f),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('offline-director','offline-fixture','manager'),('offline-teacher','offline-fixture','teacher'),('offline-pupil','offline-fixture','student')");
  await s.profile(m,student,'Synthetic pupil',1,'A');
  await s.timetable(m,1,'A',0,date,[{period:1,start:420,end:460,subject:'لغتي',teacher:t.id}]);await s.prepare(m,date);
  const first={action:'submit',version:1,attendanceStatus:'present',fields:{note:'first'},replay:replay(null)};
  await assert.rejects(act({...first,replay:{...first.replay,school:'wrong-school'}}),{status:403});await assert.rejects(act({...first,replay:{...first.replay,role:'manager'}}),{status:403});assert.equal(await count(),0);
  const results=await Promise.all([act(first),act({...first,fields:{note:'first'}})]);
  assert.equal(results.filter(x=>x.replayed).length,1);assert.equal(await count(),1);
  const current=(await s.periodWorkflowList(t,date)).items[0];
  assert.match(current.revision,/^\d+$/);
  await assert.rejects(act({...first,fields:{note:'changed'}}),{status:409});assert.equal(await count(),1);
  const key=randomUUID();
  await assert.rejects(act({action:'submit',version:1,fields:{note:'stale'},replay:replay(current.revision,key)}),{status:409});assert.equal(await count(),1);
  const updated=await act({action:'submit',version:2,fields:{note:'corrected'},replay:replay(current.revision,key)});
  assert.equal(updated.fields.note,'corrected');assert.equal(await count(),2);
  await assert.rejects(act({action:'submit',version:2,fields:{note:'lost change'},replay:replay(current.revision)}),{status:409});
  await assert.rejects(act({action:'submit',version:2,fields:{note:'stale first'},replay:replay(null)}),{status:409});assert.equal(await count(),2);
  assert.equal((await s.periodWorkflowList(t,date)).items[0].fields.note,'corrected');
 }finally{await pool.end()}
});
