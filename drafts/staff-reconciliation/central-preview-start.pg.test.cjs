'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{start}=require('../../server-development/start.cjs'),{sessions}=require('../../server-development/sequential-http.cjs');
test('real central start: opt-in local only, table readiness, manager access, preview disabled by default',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let on,off;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('start-m','start-school','manager'),('start-t','start-school','teacher')");
  const auth=sessions(pool),tokens={m:await auth.issue('start-m'),t:await auth.issue('start-t')},env={HANI_DATABASE_URL:process.env.HANI_DRAFT_DB,HANI_LOCAL_ACCEPTANCE:'1',PORT:'0'};
  await assert.rejects(start({...env,HANI_LOCAL_ACCEPTANCE:'0',HANI_STAFF_RECONCILIATION_PREVIEW:'1'}),/local synthetic/);
  on=await start({...env,HANI_STAFF_RECONCILIATION_PREVIEW:'1'});off=await start(env);
  const req=(app,p,t)=>fetch('http://127.0.0.1:'+app.server.address().port+p,{headers:t?{Authorization:'Bearer '+tokens[t]}:{}});
  const endpoint='/api/signing/staff-reconciliation/summary?from=2026-12-13&to=2026-12-13';
  assert.equal((await req(on,'/readyz')).status,200);
  assert.equal((await req(on,'/staff-reconciliation.html')).status,200);
  assert.equal((await (await req(on,'/hani-reconciliation-runtime.json')).json()).enabled,true);
  assert.equal((await req(on,endpoint)).status,401);assert.equal((await req(on,endpoint,'t')).status,403);assert.equal((await req(on,endpoint,'m')).status,200);
  assert.equal((await req(off,endpoint,'m')).status,404);assert.equal((await req(off,'/staff-reconciliation.html','m')).status,404);
 }finally{if(on)await on.close();if(off)await off.close();await pool.end()}
});
