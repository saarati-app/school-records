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
  assert.deepEqual(await notices(manager),[{id:task,kind:'signature-request'}]);
  assert.deepEqual(await notices(teacher),[]);
  const delegated=await s.change(manager,task,1,'delegate',{slot:'manager-slot',account:delegate.id,reason:'تكليف تجريبي'});
  assert.deepEqual(await notices(delegate),[{id:task,kind:'signature-request'}]);
  assert.deepEqual(await notices(other),[]);
  assert.deepEqual(await notices(foreign),[]);
  assert.equal((await n.summary(delegate)).count,1);
  const canceled=await s.change(manager,task,delegated.version,'delegate',{slot:'manager-slot',account:null});
  assert.deepEqual(await notices(delegate),[]);
  const reissued=await s.change(manager,task,canceled.version,'delegate',{slot:'manager-slot',account:delegate.id,reason:'تكليف تجريبي'});
  const first=await s.change(delegate,task,reissued.version,'sign',{slot:'manager-slot',ink,method:'proxy'});
  assert.deepEqual(await notices(delegate),[]);
  assert.deepEqual(await notices(teacher),[{id:task,kind:'signature-request'}]);
  const second=await s.change(teacher,task,first.version,'sign',{slot:'teacher-slot',ink});
  assert.deepEqual(await notices(teacher),[]);
  assert.deepEqual(await notices(manager),[{id:task,kind:'signature-approval'}]);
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
