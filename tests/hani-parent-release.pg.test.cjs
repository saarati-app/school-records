'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{open}=require('../server-development/student-store.cjs'),{open:inbox}=require('../server-development/notification-inbox.cjs');
test('manager alone releases attendance and notes; parent views and alerts fail closed after correction; bidirectional messages require approval',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_TEST_DB});
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('release-m','release-school','manager'),('release-t','release-school','teacher'),('release-p','release-school','parent'),('release-s','release-school','student'),('release-other','release-other-school','manager')");
  const m={id:'release-m'},t={id:'release-t'},p={id:'release-p'},other={id:'release-other'},student='release-s',date='2026-12-20',s=open(pool),n=inbox(pool);
  await pool.query("INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES ('release-p','release-s','release-school','release-m')");
  await s.profile(m,student,'طالب اصطناعي',1,'أ');
  await s.create(m,student,date,[{period:1,start:420,end:465,subject:'علوم',teacher:t.id}]);
  const marks={participation:'not-applicable',homework:'not-applicable',recitation:'not-applicable',behavior:'not-applicable',skills:'not-applicable',notes:'ملاحظة داخلية',work:'عمل داخلي',attendanceStatus:'absent'};
  let r=await s.followup(t,student,date,1,1,marks);
  const hidden=async()=>{
   const direct=(await s.read(p,student,date)).state.slots[0];assert.equal(direct.status,'unrecorded');assert.equal(direct.followup,null);
   const day=(await s.parentDay(p,date))[0];assert.equal(day.slots[0].status,'unrecorded');assert.equal(day.slots[0].followup,null);assert.deepEqual(day.events,[]);
   const h=await s.history(p,student,date,date);assert.equal(h.totals.absent,0);assert.equal(h.days[0].slots[0].followup,null);
   assert.deepEqual(await s.parentAlerts(p,date,date),[]);assert.deepEqual(await s.events(p,student,date),[]);
   assert.ok(!(await n.list(p)).items.some(x=>x.kind==='period-absence'));
  };
  await hidden();assert.ok((await n.list(m)).items.some(x=>x.kind==='attendance-review'));
  await assert.rejects(s.releaseParent(t,student,date,r.version,1,'approved'),{status:403});
  await assert.rejects(s.releaseParent(p,student,date,r.version,1,'approved'),{status:403});
  await assert.rejects(s.releaseParent(other,student,date,r.version,1,'approved'),{status:404});
  await assert.rejects(s.releaseParent(m,student,date,1,1,'approved'),{status:409});
  r=await s.releaseParent(m,student,date,r.version,1,'internal');await hidden();assert.ok(!(await n.list(m)).items.some(x=>x.kind==='attendance-review'));
  r=await s.releaseParent(m,student,date,r.version,1,'approved');
  assert.equal((await s.read(p,student,date)).state.slots[0].followup.notes,marks.notes);
  assert.equal((await s.parentDay(p,date))[0].slots[0].status,'absent');assert.equal((await s.history(p,student,date,date)).totals.absent,1);
  assert.equal((await s.parentAlerts(p,date,date)).length,1);assert.equal((await s.events(p,student,date)).length,1);assert.ok((await n.list(p)).items.some(x=>x.kind==='period-absence'));
  r=await s.followup(t,student,date,r.version,1,{...marks,notes:'تصحيح داخلي',attendanceStatus:'present'});await hidden();
  r=await s.releaseParent(m,student,date,r.version,1,'approved');assert.equal((await s.parentDay(p,date))[0].slots[0].followup.notes,'تصحيح داخلي');assert.deepEqual(await s.parentAlerts(p,date,date),[]);
  const message=await s.sendMessage(t,{student,date,period:1,recipient:p.id,body:'رسالة المعلم'});
  assert.equal((await s.messages(p)).length,0);await s.decideMessage(m,message.id,'approved');
  const reply=await s.sendMessage(p,{replyTo:message.id,body:'إفادة ولي الأمر'});
  assert.equal((await s.messages(t)).length,1);await s.decideMessage(m,reply.id,'approved');assert.equal((await s.messages(t)).length,2);
 }finally{await pool.end()}
});
