'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg');
const {parsePrivateTimetable}=require('../hani-timetable.js');
const attendance=require('../server-development/student-store.cjs');
const staff=require('../server-development/staff-ledger.cjs');
test('real synthetic timetable assignment, absence ledger, auto waiting, student attendance, duplicate prevention',async()=>{
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 const u=new URL(process.env.HANI_TIMETABLE_TEST_DB);
 assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5432');assert.equal(u.pathname,'/hani_timetable_ci');assert.equal(u.username,'hani_timetable_ci');
 const pool=new Pool({connectionString:u.href});
 const day='2026-12-20',m={id:'synthetic-manager'},t={id:'synthetic-original'},cover={id:'synthetic-cover'},student='synthetic-student',section='synthetic';
 const s=attendance.open(pool),l=staff.open(pool);
 try{
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'hani_timetable_ci');
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('synthetic-manager','synthetic-school','manager'),('synthetic-original','synthetic-school','teacher'),('synthetic-cover','synthetic-school','teacher'),('synthetic-student','synthetic-school','student')");
  await s.profile(m,student,'Synthetic Student',3,section);
  const draft=parsePrivateTimetable({schema:'hani-timetable-preparation-v2',days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],periods:[{slot:1,period:null,kind:'assembly',start:'06:45',end:'07:00'},{slot:2,period:1,kind:'lesson',start:'07:00',end:'07:35'}],subjects:{X:{name:'Synthetic subject'}},grades:[{grade:3,lessons:Array.from({length:5},()=>[null,'X'])}]});
  assert.equal(draft.days.get('3:0')[0].teacher,null);
  const directory=await s.timetableDirectory(m);assert.ok(directory.teachers.some(r=>r.id===t.id));
  const slots=draft.days.get('3:0').map(p=>({...p,teacher:t.id}));
  await s.timetable(m,3,section,0,'2026-12-01',slots);
  assert.equal((await s.timetableRead(m,3,section,0,day)).periods[0].teacher,t.id);
  const first=await l.add(m,{key:'synthetic-absence-1',teacher:t.id,kind:'absence',from:day,to:day,note:'test'});
  assert.equal(first.created,true);assert.equal(first.waiting.length,1);assert.equal(first.waiting[0].jobs.length,1);assert.equal(first.waiting[0].jobs[0].cover,cover.id);
  const state=await s.read(m,student,day);assert.equal(state.state.slots[0].teacher,cover.id);assert.equal(state.state.slots[0].waiting.original,t.id);
  await assert.rejects(s.change(t,student,day,state.version,'period',{period:1,status:'absent'}),e=>e.status===403);
  const marked=await s.change(cover,student,day,state.version,'period',{period:1,status:'absent'});assert.equal(marked.state.slots[0].status,'absent');
  const second=await l.add(m,{key:'synthetic-absence-duplicate',teacher:t.id,kind:'absence',from:day,to:day,note:'test'});
  assert.equal(second.created,false);assert.equal(second.key,first.key);assert.equal(second.waiting.length,0);
  await assert.rejects(l.add(m,{key:'overlapping-absence',teacher:t.id,kind:'absence',from:day,to:'2026-12-21',note:'overlap'}),e=>e.status===409);
  await l.add(m,{key:'synthetic-late',teacher:t.id,kind:'late',from:'2026-12-21',to:'2026-12-21',note:'late'});
  const ledger=await l.list(m,t.id,day,'2026-12-21');
  assert.equal(ledger.events.length,2);assert.equal(ledger.waiting.length,1);
  assert.deepEqual(ledger.summary,{absenceDays:1,lateDays:1,earlyLeaveDays:0,waitingLessons:1,calendarConflicts:0});
  const count=(await pool.query('SELECT count(*)::int AS n FROM hani_staff_ledger WHERE school=$1 AND teacher=$2',['synthetic-school',t.id])).rows[0].n;
  assert.equal(count,2);console.log('HANI_TIMETABLE_ASSIGNMENT_ABSENCE_AUTO_WAITING_CUMULATIVE_PASS');
 }finally{await pool.end();}
});
