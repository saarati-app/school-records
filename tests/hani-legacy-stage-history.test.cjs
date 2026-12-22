'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg');
const {open}=require('../server-development/legacy-stage.cjs');
test('staging history preserves revisions, rejects stale writes and isolates schools',async()=>{const url=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&url.pathname==='/hani_test'&&url.username==='hani_test');const pool=new Pool({connectionString:url.href});try{await pool.query(fs.readFileSync(path.join(__dirname,'../server-development/legacy-stage.sql'),'utf8'));await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('stage-history-m','stage-history-s','manager'),('stage-history-x','stage-history-other','manager'),('stage-history-t','stage-history-s','teacher') ON CONFLICT DO NOTHING");const store=open(pool),m={id:'stage-history-m'},x={id:'stage-history-x'},t={id:'stage-history-t'},p={schema:1,staff:[{id:'a'}],events:[]};assert.equal((await store.write(m,{revision:0,payload:p,expectedAccount:m.id})).revision,1);assert.equal((await store.write(m,{revision:1,payload:{...p,events:[{id:'e'}]}})).revision,2);await assert.rejects(store.write(m,{revision:1,payload:p}),e=>e.status===409);await assert.rejects(store.preview(t),e=>e.status===403);assert.equal((await store.preview(x)).inventory,null);const preview=await store.preview(m);assert.equal(preview.inventory.groups.events.count,1);assert.equal(preview.inventory.canImport,false);const rows=(await pool.query("SELECT revision,payload,sha256 FROM hani_legacy_stage_history WHERE school='stage-history-s' ORDER BY revision")).rows;assert.equal(rows.length,2);assert.deepEqual(rows[0].payload,p);assert.equal(rows[1].sha256,preview.inventory.sha256)}finally{await pool.end()}});

test('private V5 timetable reference preserves prior data and gives a teacher only their assigned lessons',async()=>{
 const url=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&url.pathname==='/hani_test');const pool=new Pool({connectionString:url.href});
 try{
  await pool.query(fs.readFileSync(path.join(__dirname,'../server-development/legacy-stage.sql'),'utf8'));
  await pool.query(fs.readFileSync(path.join(__dirname,'../server-development/student-schema.sql'),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('reference-m','reference-s','manager'),('reference-t','reference-s','teacher'),('reference-u','reference-s','teacher'),('reference-x','reference-other','teacher') ON CONFLICT DO NOTHING");
  const store=open(pool),m={id:'reference-m'},t={id:'reference-t'},u={id:'reference-u'},x={id:'reference-x'};
  const payload={schema:1,staff:[],events:[{id:'preserved'}]};await store.write(m,{revision:0,payload,expectedAccount:m.id});
  const periods=[{kind:'assembly',period:null,label:'الطابور',start:'06:45',end:'07:00'},...Array.from({length:3},(_,i)=>({kind:'lesson',period:i+1,label:'حصة',start:'07:'+String(i*15).padStart(2,'0'),end:'07:'+String((i+1)*15).padStart(2,'0')})),{kind:'break',period:null,label:'الفسحة',start:'07:45',end:'08:00'},...Array.from({length:4},(_,i)=>({kind:'lesson',period:i+4,label:'حصة',start:'08:'+String(i*10).padStart(2,'0'),end:'08:'+String((i+1)*10).padStart(2,'0')}))].map((p,i)=>({...p,slot:i+1}));
  const d={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects:{A:{name:'لغة',short:'لغة',color:'#fff',ink:'#123456'},M:{name:'رياضيات',short:'رياضيات',color:'#fff',ink:'#123456'}},grades:[{grade:1,label:'الصف الأول',lessons:Array.from({length:5},()=>[null,'A','M',null,null,null,null,null,null])},{grade:2,label:'الصف الثاني',lessons:Array.from({length:5},()=>[null,'M','A',null,null,null,null,null,null])}],assignments:[{account:t.id,grade:1,key:'A'},{account:u.id,grade:1,key:'M'},{account:t.id,grade:2,key:'A'},{account:u.id,grade:2,key:'M'}]};
  const saved=await store.saveTimetableReference(m,{expectedAccount:m.id,revision:1,reference:d});assert.equal(saved.revision,2);
  const owner=await store.timetableReference(m,true);assert.equal(owner.reference.grades.length,2);assert.equal(owner.accounts.length,3);
  assert.equal((await store.timetableReference(t,false)).reference,null);
  const published=await store.publishTimetableReference(m,{expectedAccount:m.id,revision:2,sections:{1:'A',2:'A'},effective:'2035-01-01'});assert.equal(published.days,10);assert.equal(published.revision,3);
  const teacher=await store.timetableReference(t,false);assert.deepEqual(teacher.reference.grades[0].lessons[0],[null,'A',null,null,null,null,null,null,null]);assert.equal(teacher.reference.grades.length,2);assert.deepEqual(teacher.reference.grades[1].lessons[0],[null,null,'A',null,null,null,null,null,null]);assert.deepEqual(teacher.accounts.map(a=>a.id),[t.id]);
  assert.equal((await store.timetableReference(x,false)).reference,null);
  await assert.rejects(store.saveTimetableReference(t,{expectedAccount:t.id,revision:2,reference:d}),e=>e.status===403);
  await assert.rejects(store.saveTimetableReference(m,{expectedAccount:m.id,revision:1,reference:d}),e=>e.status===409);
  await assert.rejects(store.saveTimetableReference(m,{expectedAccount:m.id,revision:3,reference:{...d,assignments:[{account:x.id,grade:1,key:'A'}]}}),e=>e.status===400);
  await assert.rejects(store.saveTimetableReference(m,{expectedAccount:m.id,revision:3,reference:{...d,assignments:d.assignments.map(a=>a.grade===2&&a.key==='M'?{...a,account:t.id}:a)}}),e=>e.status===409);
  assert.deepEqual((await store.read(m)).payload.events,payload.events);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_legacy_stage_history WHERE school='reference-s'")).rows[0].n,3);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_class_timetable WHERE school='reference-s'")).rows[0].n,10);
  console.log('V5_PRIVATE_TIMETABLE_REFERENCE_ROLE_AND_PERSISTENCE_PASS');
 }finally{await pool.end();}
});
