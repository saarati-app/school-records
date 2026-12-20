'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Pool}=require('pg');
const {open}=require('../server-development/account-recovery-rate.cjs');

test('a fixed database budget persists across workers and pool restart, then refreshes once',async()=>{
 const url=new URL(process.env.HANI_RECOVERY_DB);
 assert.equal(url.hostname,'127.0.0.1');
 assert.equal(url.pathname,'/hani_recovery');
 const opts={connectionString:url.href,max:4};
 let r1=new Pool(opts),r2=new Pool(opts);
 const limits={recover:3,enroll:2,username:2};
 try{
  const remaining=(await r1.query("SELECT extract(second FROM clock_timestamp()) AS s")).rows[0];
  if(Number(remaining.s)>57)await new Promise(resolve=>setTimeout(resolve,3600));
  const create1=open(r1,limits),create2=open(r2,limits);
  const attempts=await Promise.all(Array.from({length:12},(_,i)=>(i%2?create1:create2)('recover')));
  assert.equal(attempts.filter(Boolean).length,3);
  assert.ok(await create2('enroll'));
  await r1.end();r1=new Pool(opts);
  const afterRestart=open(r1,limits);
  assert.equal(await afterRestart('recover'),false);
  await r1.query("UPDATE hani_account_recovery_rate SET started_at=started_at-interval '1 minute' WHERE action='recover'");
  assert.equal(await afterRestart('recover'),true);
  const row=(await r1.query("SELECT * FROM hani_account_recovery_rate WHERE action='recover'")).rows[0];
  assert.deepEqual(Object.keys(row).sort(),['action','attempts','started_at']);
  assert.equal(row.attempts,1);
  await assert.rejects(afterRestart('unknown'));
  await r1.query('TRUNCATE hani_account_recovery_rate'); // same job's isolated browser suite follows
  console.log('HANI_RECOVERY_DURABLE_SHARED_RATE_BOUND_OK');
 }finally{await Promise.all([r1.end(),r2.end()])}
});

