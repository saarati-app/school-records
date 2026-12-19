'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {Pool}=require('pg');
const {validate,initialize}=require('../server-development/acceptance-init.cjs');
const {start}=require('../server-development/start.cjs');
const roles=['manager','teacher','parent','supervisor','student'];
test('acceptance initialization rejects missing confirmation, wrong database and repeated passwords',()=>{
 const env={HANI_ACCEPTANCE_CONFIRM:'INITIALIZE_EMPTY_ACCEPTANCE_ONLY',HANI_DATABASE_URL:'postgresql://localhost/hani_acceptance'};
 for(const role of roles)env['HANI_ACCEPTANCE_'+role.toUpperCase()+'_PASSWORD']=randomBytes(24).toString('hex');
 assert.equal(validate(env).passwords.length,5);
 assert.throws(()=>validate({...env,HANI_ACCEPTANCE_CONFIRM:''}));
 assert.throws(()=>validate({...env,HANI_DATABASE_URL:'postgresql://localhost/hani_test'}));
 assert.throws(()=>validate({...env,HANI_ACCEPTANCE_PARENT_PASSWORD:env.HANI_ACCEPTANCE_MANAGER_PASSWORD}));
});
test('isolated acceptance database provisions five roles and rejects reinitialization',async()=>{
 const url=new URL(process.env.HANI_TEST_DB||'');
 assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
 assert.equal(url.pathname,'/hani_acceptance');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let service;
 const passwords=roles.map(()=>randomBytes(24).toString('hex'));
 try{
  const result=await initialize(pool,passwords);
  assert.equal(result.accounts.length,5);
  await assert.rejects(initialize(pool,passwords),/not empty/);
  const q=await pool.query('SELECT role FROM hani_sign_accounts ORDER BY role');
  assert.deepEqual(q.rows.map(r=>r.role),[...roles].sort());
  const credentials=await pool.query('SELECT secret_hash FROM hani_sign_credentials');
  assert.equal(credentials.rowCount,5);
  for(const row of credentials.rows){assert.match(row.secret_hash,/^[a-f0-9]{128}$/);assert.ok(!passwords.includes(row.secret_hash))}
  service=await start({HANI_DATABASE_URL:url.href,HANI_LOCAL_ACCEPTANCE:'1',PORT:'0'});
  const base='http://127.0.0.1:'+service.server.address().port;
  for(const [i,role] of roles.entries()){
   const login=await fetch(base+'/api/signing/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({account:'acceptance-'+role,password:passwords[i]})});
   assert.equal(login.status,200,role);
   const cookie=login.headers.get('set-cookie').split(';')[0];
   const me=await fetch(base+'/api/signing/me',{headers:{cookie}});
   assert.equal(me.status,200,role);
   assert.equal((await me.json()).role,role);
  }
 }finally{if(service)await service.close();await pool.end()}
});
