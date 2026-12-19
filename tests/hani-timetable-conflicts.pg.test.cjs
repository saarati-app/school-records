'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg');
const {open}=require('../server-development/student-store.cjs');
test('timetable approval validates concurrent and future overlaps without blocking combined lessons',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);
 assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/hani_test');
 const pool=new Pool({connectionString:db.href}),m={id:'overlap-manager'},other={id:'overlap-manager-other'},teacher='overlap-teacher';
 const lesson=(subject,start=420,end=465,id=teacher)=>[{teacher:id,period:1,start,end,subject}];
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,'overlap-school','manager'),($2,'other-school','manager'),($3,'overlap-school','teacher'),('overlap-teacher-other','other-school','teacher')",[m.id,other.id,teacher]);
  const store=open(pool);
  await store.timetable(m,1,'أ',0,'2026-12-20',lesson('علوم'));
  await assert.rejects(store.timetable(m,2,'أ',0,'2026-12-01',lesson('رياضيات')),x=>x.status===409&&x.message.includes('2026-12-20'));
  await assert.rejects(store.timetable(m,2,'أ',0,'2026-12-20',lesson('علوم',425,470)),x=>x.status===409);
  await store.timetable(m,2,'أ',0,'2026-12-20',lesson('علوم'));
  await store.timetable(m,3,'أ',0,'2026-12-20',lesson('لغة',465,510));
  // A revision ending exactly as the first other-class revision begins does not conflict.
  await store.timetable(m,4,'أ',0,'2026-12-20',lesson('لغة',465,510));
  await store.timetable(m,4,'أ',0,'2026-12-01',lesson('مراجعة'));
  assert.equal((await store.timetableRead(m,4,'أ',0,'2026-12-19')).periods[0].subject,'مراجعة');
  assert.equal((await store.timetableRead(m,4,'أ',0,'2026-12-20')).periods[0].subject,'لغة');
  await store.timetable(other,1,'أ',0,'2026-12-20',lesson('رياضيات',420,465,'overlap-teacher-other'));
  const outcomes=await Promise.allSettled([
   store.timetable(m,5,'أ',1,'2026-12-20',lesson('علوم')),
   store.timetable(m,6,'أ',1,'2026-12-20',lesson('رياضيات')),
  ]);
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
  const refused=outcomes.find(x=>x.status==='rejected');
  assert.equal(refused.reason.status,409);
  console.log('HANI_TIMETABLE_DATE_OVERLAP_AND_COMBINED_OK');
 }finally{await pool.end()}
});
