'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg');
const signing=require('../server-development/sequential-store.cjs');
const inbox=require('../server-development/notification-inbox.cjs');
test('current delegated manager receives only actionable central notices and teacher signs in order',async()=>{
 const dsn=new URL(process.env.HANI_NOTICE_DB);
 assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.pathname,'/hani_notice_ci');
 const p=new Pool({connectionString:dsn.href}),s=signing.open(p),n=inbox.open(p);
 const manager={id:'notice-owner'},delegate={id:'notice-delegate'},other={id:'notice-other'},teacher={id:'notice-teacher'},foreign={id:'notice-foreign'};
 const ink={version:1,strokes:[{width:.02,points:[[.1,.2],[.3,.4]]}]};
 const task='notice-ordered';
 try{
  await p.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('notice-owner','notice-school','manager'),('notice-delegate','notice-school','manager'),('notice-other','notice-school','manager'),('notice-teacher','notice-school','teacher'),('notice-foreign','notice-foreign-school','manager')");
  await s.create(manager,task,'سجل اختبار اصطناعي',[{id:'manager-slot',account:manager.id,role:'manager'},{id:'teacher-slot',account:teacher.id,role:'teacher'}]);
  const notices=async a=>(await n.list(a)).items;
  const key=(version,slot,kind='signature-request')=>({id:task,version,slot,kind});
  assert.deepEqual(await notices(manager),[key(1,'manager-slot')]);
  assert.deepEqual(await notices(teacher),[]);
  const delegated=await s.change(manager,task,1,'delegate',{slot:'manager-slot',account:delegate.id,reason:'تكليف تجريبي'});
  assert.deepEqual(await notices(delegate),[key(delegated.version,'manager-slot')]);
  assert.deepEqual(await notices(other),[]);
  assert.deepEqual(await notices(foreign),[]);
  assert.equal((await n.summary(delegate)).count,1);
  const canceled=await s.change(manager,task,delegated.version,'delegate',{slot:'manager-slot',account:null});
  assert.deepEqual(await notices(delegate),[]);
  const reissued=await s.change(manager,task,canceled.version,'delegate',{slot:'manager-slot',account:delegate.id,reason:'تكليف تجريبي'});
  const first=await s.change(delegate,task,reissued.version,'sign',{slot:'manager-slot',ink,method:'proxy'});
  assert.deepEqual(await notices(delegate),[]);
  assert.deepEqual(await notices(teacher),[key(first.version,'teacher-slot')]);
  const second=await s.change(teacher,task,first.version,'sign',{slot:'teacher-slot',ink});
  assert.deepEqual(await notices(teacher),[]);
  assert.deepEqual(await notices(manager),[key(second.version,null,'signature-approval')]);
  // The certificate approval policy is limited to its issuer. Do not create
  // a fake action in another manager's inbox even though both read the record.
  const cert={id:'notice-certificate',school:'notice-school',version:1,slots:[{account:manager.id,role:'manager',ink,signedBy:manager.id}],appreciation:{issuer:manager.id}};
  await p.query("INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)",[cert.id,cert.school,cert.version,JSON.stringify(cert)]);
  assert.deepEqual((await notices(other)).map(x=>x.id),[task]);
  assert.deepEqual((await notices(manager)).map(x=>x.id),[cert.id,task]);
  assert.equal(second.slots[1].signedBy,teacher.id);
  console.log('HANI_CENTRAL_SIGNATURE_NOTICE_MATCHES_ACTUAL_AUTHORITY_OK');
 }finally{await p.end()}
});

test('seen approved messages remain in the inbox but no longer count as unread',async()=>{
 const dsn=new URL(process.env.HANI_NOTICE_DB);
 assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.pathname,'/hani_notice_ci');
 const p=new Pool({connectionString:dsn.href}),n=inbox.open(p);
 const parent={id:'message-parent'},teacher={id:'message-teacher'},manager={id:'message-manager'};
 const id='451dfed2-b4b3-4cac-bffa-4ae8f488e6e8';
 const pending='551dfed2-b4b3-4cac-bffa-4ae8f488e6e8';
 try{
  await p.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('message-manager','message-school','manager'),('message-teacher','message-school','teacher'),('message-parent','message-school','parent'),('message-student','message-school','student')");
  await p.query("INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES ('message-parent','message-student','message-school','message-manager')");
  await p.query("INSERT INTO hani_student_days(school,student,day,state) VALUES ('message-school','message-student','2026-12-20','{}')");
  await p.query("INSERT INTO hani_student_messages(id,school,student,day,period,sender,recipient,body,status) VALUES ($1,'message-school','message-student','2026-12-20',1,'message-teacher','message-parent','synthetic','approved'),($2,'message-school','message-student','2026-12-20',1,'message-teacher','message-parent','synthetic','pending')",[id,pending]);
  assert.equal((await n.summary(parent)).count,1);
  assert.equal((await n.summary(teacher)).count,0);
  assert.equal((await n.summary(manager)).count,1);
  const students=require('../server-development/student-store.cjs').open(p);
  await students.seenMessage(parent,id);
  assert.equal((await n.summary(parent)).count,0);
  const retained=(await n.list(parent)).items;
  assert.equal(retained.length,1);
  assert.equal(retained[0].id,id);
  assert.ok(retained[0].seen_at);
  assert.equal((await n.summary(manager)).count,1);
  console.log('HANI_SEEN_MESSAGE_RETAINS_HISTORY_WITHOUT_UNREAD_BADGE_OK');
 }finally{await p.end()}
});

test('correcting full-day absence removes the pending action but preserves the guardian response',async()=>{
 const dsn=new URL(process.env.HANI_NOTICE_DB);
 assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.pathname,'/hani_notice_ci');
 const p=new Pool({connectionString:dsn.href}),n=inbox.open(p);
 const s=require('../server-development/student-store.cjs').open(p);
 const manager={id:'correction-manager'},parent={id:'correction-parent'},student='correction-student',day='2026-12-20';
 try{
  await p.query("INSERT INTO hani_sign_accounts (id,school,role) VALUES('correction-manager','correction-school','manager'),('correction-parent','correction-school','parent'),('correction-student','correction-school','student')");
  await p.query("INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES('correction-parent','correction-student','correction-school','correction-manager')");
  const initial=await s.create(manager,student,day,[{period:1,start:420,end:465,teacher:manager.id}]);
  await s.change(manager,student,day,initial.version,'day',{status:'absent'});
  await s.absenceSeen(parent,student,day);
  const reply=await s.absenceReply(parent,student,day,{body:'إفادة محفوظة للاختبار'});
  const notices=async a=>(await n.list(a)).items.map(x=>x.kind);
  assert.deepEqual(await notices(manager),['absence-review']);
  await p.query("UPDATE hani_sign_accounts SET active=false WHERE id=$1",[student]);
  assert.deepEqual(await notices(manager),[]);
  await p.query("UPDATE hani_sign_accounts SET active=true WHERE id=$1",[student]);
  const afterReply=await s.read(manager,student,day);
  await s.change(manager,student,day,afterReply.version,'day',{status:'present'});
  assert.deepEqual(await notices(manager),[]);
  assert.deepEqual(await notices(parent),[]);
  assert.deepEqual(await s.absenceReplies(manager,day),[]);
  await assert.rejects(s.absenceDecision(manager,student,day,parent.id,'approved'),e=>e.status===409);
  const saved=(await p.query("SELECT body,status FROM hani_absence_replies WHERE school='correction-school'")).rows;
  assert.deepEqual(saved,[{body:reply.body,status:'pending'}]);
  console.log('HANI_CORRECTED_ABSENCE_CLEARS_ACTION_KEEPS_RESPONSE_OK');
 }finally{await p.end()}
});
