'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {open}=require('../server-development/project-owner-dashboard.cjs');
test('real PostgreSQL requires independent grant, exact school/account, active manager; revoke is immediate',{skip:!process.env.HANI_OWNER_TEST_DATABASE},async()=>{
 const {Pool}=require('pg'),pool=new Pool({connectionString:process.env.HANI_OWNER_TEST_DATABASE});
 try{
  await pool.query("CREATE TABLE hani_sign_accounts(id text PRIMARY KEY, school text NOT NULL, role text NOT NULL, active boolean NOT NULL DEFAULT true)");
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('exclusive','synthetic','manager'),('shared','synthetic','manager'),('teacher','synthetic','teacher'),('other','different','manager')");
  const env={HANI_PROJECT_OWNER_ACCOUNT:'exclusive',HANI_PROJECT_OWNER_SCHOOL:'synthetic'};
  const d=open({pool,env,fetcher:()=>{throw Error('unauthorized source fetch')}});
  assert.equal(await d.allowed({id:'exclusive'}),false);
  await pool.query(fs.readFileSync(require('node:path').join(__dirname,'../server-development/migrations/project-owner-grant.sql'),'utf8'));
  assert.equal(await d.allowed({id:'exclusive'}),false);
  await pool.query("INSERT INTO hani_project_owner_grant(account,school,enabled) VALUES ('exclusive','synthetic',true)");
  assert.equal(await d.allowed({id:'exclusive'}),true);
  for(const id of ['shared','teacher','other'])assert.equal(await d.allowed({id}),false);
  await assert.rejects(pool.query("INSERT INTO hani_project_owner_grant(account,school,enabled) VALUES ('shared','synthetic',true)"),e=>e.code==='23505');
  await pool.query("UPDATE hani_project_owner_grant SET enabled=false");
  assert.equal(await d.allowed({id:'exclusive'}),false);
  await pool.query("UPDATE hani_project_owner_grant SET enabled=true,school='different'");
  assert.equal(await d.allowed({id:'exclusive'}),false);
  await pool.query("UPDATE hani_project_owner_grant SET school='synthetic'");
  await pool.query("UPDATE hani_sign_accounts SET active=false WHERE id='exclusive'");
  assert.equal(await d.allowed({id:'exclusive'}),false);
  await pool.query("UPDATE hani_sign_accounts SET active=true,role='teacher' WHERE id='exclusive'");
  assert.equal(await d.allowed({id:'exclusive'}),false);
  // Validate actual private provisioning in the same disposable database after resetting fixture rows.
  await pool.query("DELETE FROM hani_project_owner_grant; DELETE FROM hani_sign_accounts");
  await pool.query("CREATE TABLE hani_sign_credentials(account text PRIMARY KEY REFERENCES hani_sign_accounts(id),salt text NOT NULL,secret_hash text NOT NULL)");
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('acceptance-manager','hani-acceptance-synthetic','manager')");
  const {provision}=require('../server-development/project-owner-provision.cjs'),opts={mode:'create',password:'isolated-fixture-only!123',confirm:'EXCLUSIVE_SYNTHETIC_OWNER'};
  await assert.rejects(provision(pool,{...opts,account:'acceptance-manager'}));
  await provision(pool,{...opts,account:'exclusive-fixture'});
  const created=await pool.query("SELECT a.role,k.secret_hash,g.enabled FROM hani_sign_accounts a JOIN hani_sign_credentials k ON k.account=a.id JOIN hani_project_owner_grant g ON g.account=a.id WHERE a.id='exclusive-fixture'");
  assert.equal(created.rows[0].role,'manager');assert.equal(created.rows[0].enabled,true);assert.match(created.rows[0].secret_hash,/^[0-9a-f]{128}$/);
  await assert.rejects(provision(pool,{...opts,account:'second-owner'}),/transfer/);
  await assert.rejects(provision(pool,{...opts,account:'exclusive-fixture'}),/exists/);
  const owner=open({pool,env:{HANI_PROJECT_OWNER_ACCOUNT:'exclusive-fixture',HANI_PROJECT_OWNER_SCHOOL:'hani-acceptance-synthetic'}});
  assert.equal(await owner.allowed({id:'exclusive-fixture'}),true);
  assert.equal(await owner.allowed({id:'acceptance-manager'}),false);
 }finally{await pool.end()}
});
