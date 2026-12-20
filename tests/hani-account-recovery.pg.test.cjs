'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Pool}=require('pg');
const {sessions}=require('../server-development/sequential-http.cjs');
const {open}=require('../server-development/account-recovery.cjs');
test('offline recovery requires prior verified enrollment, consumes once, and revokes only the recovered account', async()=>{
 const url=new URL(process.env.HANI_RECOVERY_DB);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/hani_recovery');
 const p=new Pool({connectionString:url.href});
 try{
  await p.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('recover-manager','school-one','manager'),('recover-teacher','school-two','teacher'),('recover-supervisor','school-one','supervisor')");
  const auth=sessions(p),service=open(p),manager={id:'recover-manager'},teacher={id:'recover-teacher'};
  await auth.provision(manager.id,'78291463');await auth.provision(teacher.id,'lettersOnly');
  const mToken=await auth.issue(manager.id),tToken=await auth.issue(teacher.id);
  await assert.rejects(service.enroll(manager,{expectedAccount:teacher.id,currentPassword:'78291463'}),{status:403});
  await assert.rejects(service.enroll(manager,{expectedAccount:manager.id,currentPassword:'InvalidPass'}),{status:401});
  const data={expectedAccount:manager.id,currentPassword:'78291463'};
  const first=await service.enroll(manager,data),second=await service.enroll(manager,data),other=await service.enroll(teacher,{expectedAccount:teacher.id,currentPassword:'lettersOnly'});
  assert.equal(first.codes.length,5);assert.equal(new Set(second.codes).size,5);
  assert.ok(second.codes.every(c=>/^[A-Za-z0-9_-]{22}$/.test(c)));
  const stored=(await p.query('SELECT digest FROM hani_account_recovery_codes WHERE account=$1',[manager.id])).rows;
  assert.equal(stored.length,5);assert.ok(stored.every(r=>/^[a-f0-9]{64}$/.test(r.digest)&&!second.codes.includes(r.digest)));
  const fail=e=>e.status===400&&e.message.startsWith('تعذر الاسترداد');
  await assert.rejects(service.recover({code:first.codes[0],newPassword:'73182654'}),fail);
  await p.query("UPDATE hani_account_recovery_codes SET expires_at=now()-interval '1 minute' WHERE account=$1",[teacher.id]);
  await assert.rejects(service.recover({code:other.codes[0],newPassword:'newletters'}),fail);
  await assert.rejects(service.recover({code:second.codes[0],newPassword:'12345678'}),{status:400});
  const attempts=await Promise.allSettled([service.recover({code:second.codes[0],newPassword:'73182654'}),service.recover({code:second.codes[0],newPassword:'73182654'})]);
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.deepEqual(attempts.find(r=>r.status==='fulfilled').value,{account:manager.id});
  assert.ok(fail(attempts.find(r=>r.status==='rejected').reason));
  await assert.rejects(service.recover({code:second.codes[1],newPassword:'eightletters'}),fail);
  await assert.rejects(auth.verify(mToken),{status:401});
  assert.equal((await auth.verify(tToken)).id,teacher.id);
  await assert.rejects(auth.login(manager.id,'78291463'),{status:401});
  assert.equal(typeof await auth.login(manager.id,'73182654'),'string');
  assert.equal((await auth.profile(manager)).role,'manager');
  assert.equal((await p.query('SELECT count(*)::int n FROM hani_sign_sessions WHERE account=$1',[teacher.id])).rows[0].n,1);
  console.log('HANI_PRE_ENROLLED_RECOVERY_ATOMIC_SCOPE_OK');
 }finally{await p.end()}
});

test('credential changes and disabling an account revoke its prior recovery codes transactionally',async()=>{
 const url=new URL(process.env.HANI_RECOVERY_DB);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/hani_recovery');
 const p=new Pool({connectionString:url.href}),auth=sessions(p),recovery=open(p);
 const account='guard-teacher',other='guard-other';
 const change=(id,currentPassword)=>recovery.enroll({id},{expectedAccount:id,currentPassword});
 try{
  await p.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('guard-teacher','guard-school','teacher'),('guard-other','guard-second','teacher')");
  await auth.provision(account,'initialWord');
  await auth.provision(other,'anotherWord');
  const first=await change(account,'initialWord'),unrelated=await change(other,'anotherWord');
  await auth.changePassword({id:account},{expectedAccount:account,password:'initialWord',newPassword:'84132596'});
  await assert.rejects(recovery.recover({code:first.codes[0],newPassword:'thirdWord'}),{status:400});
  const second=await change(account,'84132596');
  await auth.provision(account,'thirdWord');
  await assert.rejects(recovery.recover({code:second.codes[0],newPassword:'fourthWord'}),{status:400});
  const third=await change(account,'thirdWord');
  await p.query("UPDATE hani_sign_accounts SET active=false WHERE id=$1",[account]);
  await p.query("UPDATE hani_sign_accounts SET active=true WHERE id=$1",[account]);
  await assert.rejects(recovery.recover({code:third.codes[0],newPassword:'fourthWord'}),{status:400});
  assert.deepEqual(await recovery.recover({code:unrelated.codes[0],newPassword:'fourthWord'}),{account:other});
  console.log('HANI_RECOVERY_CODES_INVALIDATED_BY_CREDENTIAL_LIFECYCLE_OK');
 }finally{await p.end()}
});

test('concurrent login names stay unique and changing one account cannot target another',async()=>{
 const url=new URL(process.env.HANI_RECOVERY_DB);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/hani_recovery');
 const p=new Pool({connectionString:url.href}),auth=sessions(p),change=require('../server-development/account-login-name.cjs').open(p);
 const a='alias-a',b='alias-b',secret='sampleWords';
 try{
  await p.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('alias-a','renaming-a','manager'),('alias-b','renaming-b','teacher')");
  await auth.provision(a,secret);await auth.provision(b,secret);
  await assert.rejects(change({id:a},{expectedAccount:b,currentPassword:secret,loginName:'safe-name'}),{status:403});
  await assert.rejects(change({id:a},{expectedAccount:a,currentPassword:secret,loginName:b}),{status:409});
  await assert.rejects(change({id:a},{expectedAccount:a,currentPassword:'WrongPassword',loginName:'safe-name'}),{status:401});
  const attempts=await Promise.allSettled([a,b].map(id=>change({id},{expectedAccount:id,currentPassword:secret,loginName:'Same-Name'})));
  const winner=attempts.findIndex(x=>x.status==='fulfilled'),loser=1-winner;
  assert.notEqual(winner,-1);
  assert.equal(attempts[loser].status,'rejected');assert.equal(attempts[loser].reason.status,409);
  assert.equal((await auth.verify(await auth.login('SAME-NAME',secret,true))).id,[a,b][winner]);
  assert.equal((await auth.verify(await auth.login([a,b][loser],secret,true))).id,[a,b][loser]);
  console.log('HANI_USERNAME_GLOBAL_UNIQUENESS_CURRENT_PASSWORD_OK');
 }finally{await p.end()}
});

