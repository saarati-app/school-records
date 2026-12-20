'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{sessions}=require('../server-development/sequential-http.cjs'),{issue}=require('../server-development/operator-owner-recovery.cjs'),{open}=require('../server-development/account-recovery.cjs');
test('private recovery credential changes only original verified owner, expires and cannot replay',async()=>{
 const p=new Pool({connectionString:process.env.HANI_PRIVATE_RECOVERY_DB});
 try{
  await p.query("INSERT INTO hani_sign_accounts(id,school,role,login_name) VALUES ('owner-private-ci','hani-acceptance-synthetic','manager','owner-alias-ci'),('teacher-private-ci','hani-acceptance-synthetic','teacher','teacher-alias-ci')");
  const auth=sessions(p);await auth.provision('owner-private-ci','PreviousOwnerPassword');await auth.provision('teacher-private-ci','TeacherPasswordFixture');
  await p.query("INSERT INTO hani_project_owner_grant(singleton,account,school,enabled) VALUES(true,'owner-private-ci','hani-acceptance-synthetic',true)");
  const before=(await p.query("SELECT secret_hash FROM hani_sign_credentials WHERE account='teacher-private-ci'")).rows[0].secret_hash;
  const initial=await auth.issue('owner-private-ci');
  await assert.rejects(issue(p,{}),/Verified owner/);
  const code=await issue(p,{confirm:'OWNER_IDENTITY_VERIFIED_OUT_OF_BAND'});
  assert.match(code,/^[A-Za-z0-9_-]{22}$/);
  const q=await p.query("SELECT digest,expires_at>now() AND expires_at<=now()+interval '15 minutes' AS valid FROM hani_account_recovery_codes WHERE account='owner-private-ci'");
  assert.equal(q.rowCount,1);assert.notEqual(q.rows[0].digest,code);assert.equal(q.rows[0].valid,true);
  const recovery=open(p,{loginNames:true});
  assert.deepEqual(await recovery.recover({code,newPassword:'NewOwnerFixturePassword'}),{account:'owner-alias-ci'});
  await assert.rejects(recovery.recover({code,newPassword:'AnotherFixturePassword'}));
  await assert.rejects(auth.verify(initial),{status:401});
  assert.equal((await auth.verify(await auth.login('owner-alias-ci','NewOwnerFixturePassword',true))).id,'owner-private-ci');
  assert.equal((await p.query("SELECT account FROM hani_project_owner_grant")).rows[0].account,'owner-private-ci');
  assert.equal((await p.query("SELECT secret_hash FROM hani_sign_credentials WHERE account='teacher-private-ci'")).rows[0].secret_hash,before);
  const expired=await issue(p,{confirm:'OWNER_IDENTITY_VERIFIED_OUT_OF_BAND'});
  await p.query("UPDATE hani_account_recovery_codes SET expires_at=now()-interval '1 second'");
  await assert.rejects(recovery.recover({code:expired,newPassword:'AnotherFixturePassword'}));
 }finally{await p.end()}
});
