'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),fs=require('node:fs');
const {parsePrivateTimetable,buildCards}=require('../hani-timetable.js');
const {assets}=require('../server-development/start.cjs');
const {open}=require('../server-development/student-store.cjs');
test('same tested UI on deployed server base with real synthetic PostgreSQL schedule version and role checks',async()=>{
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 const u=new URL(process.env.HANI_TIMETABLE_TEST_DB);
 assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'5432');assert.equal(u.pathname,'/hani_timetable_ci');assert.equal(u.username,'hani_timetable_ci');
 const pool=new Pool({connectionString:u.href});
 const manager={id:'synthetic-manager'},teacher={id:'synthetic-teacher'},other={id:'synthetic-other'},student='synthetic-student';
 const s=open(pool);
 try{
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'hani_timetable_ci');
  // Both exact files are served by the deployed asset allowlist without changing server or routes.
  const files=assets();for(const f of ['hani-timetable.js','hani-timetable.html'])assert.deepEqual(files['/'+f].body,fs.readFileSync(f));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('synthetic-manager','synthetic-school','manager'),('synthetic-teacher','synthetic-school','teacher'),('synthetic-student','synthetic-school','student'),('synthetic-other','synthetic-other-school','manager')");
  await s.profile(manager,student,'Synthetic student',3,'A');
  const dir=await s.timetableDirectory(manager);assert.ok(dir.teachers.some(t=>t.id===teacher.id));assert.deepEqual(dir.classes,[{grade:3,section:'A'}]);
  const draft=parsePrivateTimetable({schema:'hani-timetable-preparation-v2',days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],periods:[{slot:1,kind:'lesson',period:1,start:'07:00',end:'07:35'},{slot:2,kind:'break',period:null,start:'07:35',end:'07:45'},{slot:3,kind:'lesson',period:2,start:'07:45',end:'08:20'}],subjects:{A:{name:'Synthetic math'},B:{name:'Synthetic science'}},grades:[{grade:3,lessons:Array.from({length:5},()=>['A',null,'B'])}]});
  assert.equal(draft.days.get('3:0')[0].teacher,null);
  assert.equal(await s.timetableRead(manager,3,'A',0,'2026-12-21'),null);
  for(let i=0;i<5;i++)await s.timetable(manager,3,'A',i,'2026-12-01',draft.days.get('3:'+i).map(p=>({...p,teacher:teacher.id})));
  const getDays=async(date)=>Promise.all(Array.from({length:5},(_,i)=>s.timetableRead(manager,3,'A',i,date)));
  const prior=await getDays('2026-12-21');assert.equal(prior.length,5);assert.ok(prior.every(r=>r.periods.length===2&&r.periods[0].teacher===teacher.id));
  await s.timetable(manager,3,'A',0,'2027-01-01',draft.days.get('3:0').map(p=>({...p,teacher:teacher.id,subject:'Updated synthetic'})));
  assert.deepEqual(await getDays('2026-12-21'),prior);
  assert.equal((await s.timetableRead(manager,3,'A',0,'2027-01-01')).periods[0].subject,'Updated synthetic');
  assert.equal(await s.timetableRead(other,3,'A',0,'2026-12-21'),null);
  await assert.rejects(s.timetableDirectory(teacher),e=>e.status===403);
  await assert.rejects(s.timetableRead(teacher,3,'A',0,'2026-12-21'),e=>e.status===403);
  const cards=buildCards({classes:[{label:'3 / A',days:prior.map(r=>r.periods)}],teachers:[{id:teacher.id,label:'Synthetic teacher'}]},'teacher',teacher.id);assert.ok(cards[0].rows.every(r=>r.lessons.length===2));
  console.log('DEPLOYED_BASE_TIMETABLE_ASSET_WEEK_VERSION_ROLE_PASS');
 }finally{await pool.end();}
});
