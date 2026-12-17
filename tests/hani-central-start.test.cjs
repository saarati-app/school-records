'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg'),fs=require('node:fs'),path=require('node:path');
const {start}=require('../server-development/start.cjs');
test('central package starts with isolated PostgreSQL and serves all role entry pages',async()=>{
 const connectionString=process.env.HANI_TEST_DB;
 if(!connectionString)throw Error('HANI_TEST_DB required');
 const parsed=new URL(connectionString);
 if(!['localhost','127.0.0.1'].includes(parsed.hostname)||parsed.pathname!=='/hani_test'||parsed.username!=='hani_test')throw Error('Only isolated CI database allowed');
 const pool=new Pool({connectionString});let service;
 try{
  const q=await pool.query("SELECT current_database() AS db,current_user AS role");
  assert.equal(q.rows[0].db,'hani_test');assert.equal(q.rows[0].role,'hani_test');
  // The preceding store test prepares signing tables only. Complete the test schema without resetting any existing tables.
  const c=await pool.connect();try{
   await c.query('BEGIN');
   const existing=await c.query("SELECT to_regclass('public.hani_sign_accounts') AS t");
   if(!existing.rows[0].t)await c.query(fs.readFileSync(path.join(__dirname,'../server-development/schema.sql'),'utf8'));
   const session=await c.query("SELECT to_regclass('public.hani_sign_sessions') AS t");
   if(!session.rows[0].t)await c.query(fs.readFileSync(path.join(__dirname,'../server-development/sessions.sql'),'utf8'));
   await c.query(fs.readFileSync(path.join(__dirname,'../server-development/student-schema.sql'),'utf8'));
   await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
  service=await start({HANI_DATABASE_URL:connectionString,HANI_LOCAL_ACCEPTANCE:'1',PORT:'0'});
  const base='http://127.0.0.1:'+service.server.address().port;
  for(const page of ['/healthz','/readyz','/','/hani-portal.html','/hani-sequential-ui.html','/hani-attendance-ui.html','/hani-teacher-followup.html','/hani-parent-day.html','/hani-messages.html','/hani-student-history.html','/hani-student-statistics.html','/hani-timetable.html']){
   const res=await fetch(base+page);assert.equal(res.status,200,page);assert.equal(res.headers.get('cache-control'),'no-store',page);await res.arrayBuffer();
  }
  const runtime=await fetch(base+'/hani-runtime.json');assert.deepEqual(await runtime.json(),{mode:'central',legacyPreview:false});
  const me=await fetch(base+'/api/signing/me');assert.equal(me.status,401);
  const old=await fetch(base+'/legacy-v5.html');assert.notEqual(old.status,200);
 }finally{if(service)await service.close();await pool.end()}
});

test('managed database configuration verifies TLS and refuses URL overrides',()=>{
 const {databaseOptions}=require('../server-development/start.cjs');
 const env={HANI_DATABASE_URL:'postgresql://test:synthetic@db.example.test/postgres',HANI_MANAGED_DATABASE:'1'};
 const options=databaseOptions(env);
 assert.equal(options.ssl.rejectUnauthorized,true);
 assert.equal(options.max,5);
 for(const q of ['sslmode=disable','sslmode=require','sslrootcert=anything','ssl=false','sslnegotiation=direct','uselibpqcompat=true'])assert.throws(()=>databaseOptions({...env,HANI_DATABASE_URL:env.HANI_DATABASE_URL+'?'+q}),/TLS parameters/);
 assert.throws(()=>databaseOptions({...env,NODE_TLS_REJECT_UNAUTHORIZED:'0'}),/Unsafe TLS/);
 assert.equal(databaseOptions({HANI_DATABASE_URL:'postgresql://localhost/hani_test'}).ssl,undefined);
});

test('idle database socket termination does not crash central service and readiness recovers',async()=>{
 const url=new URL(process.env.HANI_TEST_DB||'');
 assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&url.pathname==='/hani_test'&&url.username==='hani_test');
 const admin=new Pool({connectionString:url.href});let app;
 try{
  app=await start({HANI_DATABASE_URL:url.href,HANI_LOCAL_ACCEPTANCE:'1',PORT:'0'});
  const base='http://127.0.0.1:'+app.server.address().port;
  const client=await app.pool.connect();
  const pid=(await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  client.release();
  const lost=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('No idle pool error observed')),5000);app.pool.once('error',()=>{clearTimeout(timeout);resolve()})});
  assert.equal((await admin.query('SELECT pg_terminate_backend($1) AS ok',[pid])).rows[0].ok,true);
  await lost;
  assert.equal((await fetch(base+'/healthz')).status,200);
  assert.equal((await fetch(base+'/readyz')).status,200);
  assert.equal((await fetch(base+'/api/signing/me')).status,401);
 }finally{if(app)await app.close();await admin.end()}
});
