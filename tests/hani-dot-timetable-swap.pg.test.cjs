'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg'),{randomUUID}=require('node:crypto');
const {open:studentOpen}=require('../server-development/student-store.cjs');
const {open:recordOpen}=require('../server-development/sequential-store.cjs');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const initial='2027-02-01',effective='2027-02-08';
test('manager atomic exchange uses exact revisions, protects history and rejects conflicts', {timeout:40000}, async()=>{
 const db=new URL(process.env.HANI_TEST_DB);
 assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),school='swap-'+randomUUID(),m=school+'-m',t1=school+'-t1',t2=school+'-t2',t3=school+'-t3',foreign=school+'-foreign',foreignManager=school+'-foreign-m',stu=school+'-student';
 let server;
 try{
  for(const [id,role,s] of [[m,'manager',school],[t1,'teacher',school],[t2,'teacher',school],[t3,'teacher',school],[stu,'student',school],[foreign,'teacher',school+'-other'],[foreignManager,'manager',school+'-other']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,s,role]);
  const store=studentOpen(pool),auth=sessions(pool),manager={id:m},other={id:foreignManager};
  server=serve(recordOpen(pool),auth,null,{studentStore:store,allowInsecureDevelopment:true});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port+'/api/signing/attendance/',tokens=new Map();
  for(const id of [m,t1,foreign,foreignManager])tokens.set(id,await auth.issue(id));
  const send=async(id,payload)=>fetch(base+'timetable-swap',{method:'POST',headers:{authorization:'Bearer '+tokens.get(id),'content-type':'application/json'},body:JSON.stringify(payload)});
  const slot=(period,subject,teacher,start=420+(period-1)*45)=>({period,subject,teacher,start,end:start+45});
  const select=(grade,weekday,period,teacher,subject,expectedEffective=initial)=>({grade,section:'أ',weekday,period,teacher,subject,expectedEffective});
  const request=(first,second,at=effective,actor=m)=>({expectedAccount:actor,mode:'weekly-revision',effective:at,first,second});
  const read=(grade,weekday,day=effective)=>store.timetableRead(manager,grade,'أ',weekday,day);
  const put=(grade,weekday,periods,at=initial,actor=manager)=>store.timetable(actor,grade,'أ',weekday,at,periods);
  // Distinct days/classes; each selected pair remains indivisible, and
  // destination class, day and period times are retained.
  await put(1,0,[slot(1,'لغتي',t1),slot(2,'رياضيات',t2)]);
  await put(2,1,[slot(1,'علوم',t3),slot(2,'اللغة العربية',t1)]);
  await store.profile(manager,stu,'Synthetic student',1,'أ');
  await store.prepare(manager,'2027-02-07');
  const history=(await store.read(manager,stu,'2027-02-07')).state;
  const a=select(1,0,1,t1,'لغتي'),b=select(2,1,1,t3,'علوم');
  const input=request(a,b);
  assert.equal((await send(t1,{...input,expectedAccount:t1})).status,403);
  assert.equal((await send(m,{...input,expectedAccount:foreignManager})).status,409);
  assert.equal((await send(m,{...input,first:{...a,teacher:foreign}})).status,400);
  assert.equal((await send(m,{...input,first:{...a,subject:'English'}})).status,400);
  assert.equal((await send(foreignManager,{...input,expectedAccount:foreignManager})).status,400);
  const response=await send(m,input);assert.equal(response.status,200);
  const result=await response.json();assert.equal(result.replayed,false);assert.equal(result.revisions.length,2);
  assert.deepEqual((await read(1,0)).periods,[slot(1,'علوم',t3),slot(2,'رياضيات',t2)]);
  assert.deepEqual((await read(2,1)).periods,[slot(1,'لغتي',t1),slot(2,'اللغة العربية',t1)]);
  assert.deepEqual((await read(1,0,'2027-02-07')).periods,[slot(1,'لغتي',t1),slot(2,'رياضيات',t2)]);
  assert.deepEqual((await store.read(manager,stu,'2027-02-07')).state,history);
  const replay=await send(m,input);assert.equal(replay.status,200);assert.equal((await replay.json()).replayed,true);
  assert.equal((await send(m,request(a,b,'2027-02-15'))).status,409,'stale current revisions');
  // A conflicting changed slot is blocked even if it would have inherited
  // an identical official combined lesson. Existing official groups remain.
  await put(3,2,[slot(1,'علوم',t3),slot(2,'رياضيات',t2)]);
  await put(4,2,[slot(1,'لغتي',t1),slot(2,'العلوم',t3)]);
  const c=select(3,2,1,t3,'علوم'),d=select(4,2,1,t1,'لغتي');
  // Future independent revision of another class begins during the proposed
  // schedule; it requires t1 in the same time as the changed target.
  await put(5,2,[slot(1,'لغتي',t1)],'2027-02-15');
  const conflict=await send(m,request(c,d));assert.equal(conflict.status,409);
  const err=(await conflict.json()).error;assert.match(err,/تعارض/);assert.match(err,/الصف 5/);
  assert.equal((await read(3,2)).effective,initial);assert.equal((await read(4,2)).effective,initial);
  // Same class/day two slots: single revision; the other official slots
  // remain unchanged, and two concurrent identical requests publish only once.
  await put(6,3,[slot(1,'رياضيات',t2),slot(2,'علوم',t3),slot(3,'قرآن',t1)]);
  const same=request(select(6,3,1,t2,'رياضيات'),select(6,3,2,t3,'علوم'));
  const concurrent=await Promise.all([send(m,same),send(m,same)]);
  assert.deepEqual(concurrent.map(x=>x.status),[200,200]);
  const receipts=await Promise.all(concurrent.map(x=>x.json()));
  assert.equal(receipts.filter(x=>!x.replayed).length,1);
  assert.deepEqual((await read(6,3)).periods,[slot(1,'علوم',t3),slot(2,'رياضيات',t2),slot(3,'قرآن',t1)]);
  assert.equal((await pool.query('SELECT count(*)::int n FROM hani_class_timetable WHERE school=$1 AND grade=6 AND weekday=3 AND effective=$2',[school,effective])).rows[0].n,1);
  // Existing prepared attendance must not diverge from a changed schedule.
  await store.prepare(manager,'2027-02-14');
  const snapshot=(await store.read(manager,stu,'2027-02-14')).state;
  const blocked=request(select(1,0,1,t3,'علوم',effective),select(1,0,2,t2,'رياضيات',effective),'2027-02-10');
  assert.equal((await send(m,blocked)).status,409);
  assert.deepEqual((await store.read(manager,stu,'2027-02-14')).state,snapshot);
  // New non-conflicting cross-class SAME day swap must be atomic even
  // when the second INSERT raises: simulate storage failure in test only.
  await put(1,4,[slot(1,'رياضيات',t2)]);
  await put(2,4,[slot(1,'علوم',t3)]);
  const trigger='dot_swap_rollback';
  await pool.query("CREATE FUNCTION dot_swap_rollback() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.effective = DATE '2027-02-08' AND NEW.grade=2 AND NEW.weekday=4 THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$");
  await pool.query("CREATE TRIGGER dot_swap_rollback BEFORE INSERT ON hani_class_timetable FOR EACH ROW EXECUTE FUNCTION dot_swap_rollback()");
  const atomic=request(select(1,4,1,t2,'رياضيات'),select(2,4,1,t3,'علوم'));
  assert.equal((await send(m,atomic)).status,500);
  await pool.query('DROP TRIGGER '+trigger+' ON hani_class_timetable');await pool.query('DROP FUNCTION '+trigger+'()');
  assert.equal((await read(1,4)).effective,initial);assert.equal((await read(2,4)).effective,initial);
  assert.equal((await send(m,atomic)).status,200);
  assert.equal((await read(1,4)).periods[0].teacher,t3);
  assert.equal((await read(2,4)).periods[0].teacher,t2);
  console.log('DOT_REAL_PG_TIMETABLE_SWAP_ATOMIC_SCOPE_HISTORY_CONFLICT_PASS');
 }finally{if(server)await new Promise(r=>server.close(r));await pool.end();}
});
