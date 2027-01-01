'use strict';
// Full 66-table V5.90 rehearsal on disposable PostgreSQL only.
// No school data, no live env, no production connections.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process'),{Pool}=require('pg');
const url=new URL(process.env.HODOOR_MIGRATION_TEST_URL||'http://invalid');
if(process.env.HODOOR_TEST_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.pathname!=='/hani_acceptance'||url.username!=='postgres')throw Error('Fresh local V5.90 migration fixture required');
const root=path.resolve(__dirname,'../../../..'),schema=require('../server/approved-schema.cjs'),scope=require('../server/deployment-scope.cjs');
const school='hani-acceptance-synthetic',manager='fixture-owner',teacher='fixture-teacher',role='hani_fixture_runtime';
const cfg=scope.configuration({HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:school,HANI_HODOOR_DATABASE:'hani_acceptance',HANI_HODOOR_MANAGER:manager,HANI_HODOOR_HTTPS_ORIGIN:'https://fixture.invalid',HANI_HODOOR_CODED_LEGACY_NAMESPACE:'REVIEWED_LEGACY_NAMESPACE_V1'});
const sources=[
 'schema.sql','sessions.sql','student-schema.sql','legacy-stage.sql','academic-terms.sql','account-login-name.sql','account-recovery.sql','account-recovery-rate.sql','supervisor-share-duration.sql','staff-account-binding.sql','daily-device.sql','student-period-workflow.sql','student-period-replay.sql','school-notices.sql','teacher-portfolio.sql','supervisor-reviews.sql','migrations/supervisor-review-title-v2.sql','notification-receipts.sql','student-day-closure.sql','manager-identity.sql','director-portfolio.sql','student-official-identity.sql','school-authority.sql','school-authority-coverage.sql','authority-review.sql','migrations/project-owner-grant.sql','school-calendar.sql','curriculum-library.sql','teacher-assessment.sql','remedial-evidence.sql','results-analysis.sql','exam-control.sql','administration-requests.sql','portfolio-evidence-choices.sql'
].map(x=>'server-development/'+x).concat(['drafts/staff-reconciliation/hodoor-schema.sql','drafts/staff-reconciliation/staff-evidence-schema.sql']);
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
async function tables(c){return (await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename COLLATE \"C\"")).rows.map(x=>x.tablename)}
async function snapshot(c){
 const rows={};
 for(const name of schema.v590Tables){
  // Only checked source names, all test data. Sorting makes digest stable.
  assert.match(name,/^hani_[a-z_]+$/);
  const result=await c.query('SELECT row_to_json(t)::text AS value FROM public.'+name+' t ORDER BY row_to_json(t)::text COLLATE "C"');
  rows[name]=digest(JSON.stringify(result.rows.map(x=>x.value)));
 }
 // Exact old table DDL, including privileges, indexes and constraints.
 const dump=execFileSync('pg_dump',['--schema-only','--no-password','--dbname='+url.href,...schema.v590Tables.flatMap(n=>['--table=public.'+n])],{encoding:'utf8',maxBuffer:16*1024*1024}).replace(/^\\(?:un)?restrict .+$/gm,'');
 return {schema:digest(dump),rows};
}
(async()=>{
 const pool=new Pool({connectionString:url.href}),c=await pool.connect();
 try{
  assert.equal((await tables(c)).length,0);
  for(const src of sources)await c.query(fs.readFileSync(path.join(root,src),'utf8'));
  assert.deepEqual(await tables(c),schema.v590Tables);
  await c.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$3,'manager'),($2,$3,'teacher')",[manager,teacher,school]);
  await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2,$3)',[school,{school:'مدرسة اختبار معزولة',staff:[{id:'fixture-staff',name:'معلم اختبار'}]},manager]);
  await c.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'fixture-staff',teacher,manager]);
  await c.query("INSERT INTO hani_academic_terms(school,academic_year,semester,from_day,to_day,revision,reviewed_by) VALUES($1,'1448',1,'2026-12-01','2027-02-01',1,$2)",[school,manager]);
  await c.query('CREATE ROLE hani_fixture_runtime LOGIN; GRANT USAGE ON SCHEMA public TO hani_fixture_runtime');
  const before=await snapshot(c);
  // A foreign table or partial migration must fail BEFORE any new table exists.
  await c.query('CREATE TABLE hani_fixture_unexpected (id integer)');
  await assert.rejects(c.query(schema.deploymentSql(cfg)),/Exact reviewed V5.90 table inventory/);
  await c.query('ROLLBACK');
  assert.equal((await c.query("SELECT to_regclass('public.hani_hodoor_v2_deployment') IS NULL AS absent")).rows[0].absent,true);
  await c.query('DROP TABLE hani_fixture_unexpected');
  assert.deepEqual(await snapshot(c),before);
  await c.query(schema.deploymentSql(cfg));
  await c.query(schema.grants(role));
  const newNames=Object.keys(schema.privileges).map(k=>'hani_hodoor_v2_'+k);
  assert.deepEqual(await tables(c),[...schema.v590Tables,...newNames].sort());
  assert.equal((await tables(c)).length,75);
  const gate=(await c.query('SELECT enabled FROM hani_hodoor_v2_deployment')).rows;
  assert.deepEqual(gate,[{enabled:false}]);
  const after=await snapshot(c);
  assert.deepEqual(after,before);
  // A replay of DDL is refused. Existing new state is preserved.
  await assert.rejects(c.query(schema.deploymentSql(cfg)),/Exact reviewed V5.90 table inventory/);
  await c.query('ROLLBACK');
  assert.deepEqual(await snapshot(c),before);
  const z=await c.query("SELECT has_table_privilege($1,'hani_hodoor_v2_deployment','SELECT') AS can_read,has_table_privilege($1,'hani_hodoor_v2_deployment','UPDATE') AS can_enable",[role]);assert.deepEqual(z.rows[0],{can_read:true,can_enable:false});
  console.log('PG '+(await c.query('SHOW server_version')).rows[0].server_version+': exact 66→75 tables; all 66 old row and schema digests identical; partial or replay DDL refused; migration disabled by default; service cannot enable it PASS');
 }finally{c.release();await pool.end()}
})().catch(e=>{console.error(e);process.exit(1)});
