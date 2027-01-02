'use strict';
// Actual PostgreSQL and HTTPS on a throwaway loopback fixture only.
const assert=require('node:assert/strict'),https=require('node:https'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{Pool}=require('pg');
const db=new URL(process.env.HODOOR_APPROVED_TEST_DATABASE_URL||'http://invalid');
if(process.env.HODOOR_TEST_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||db.protocol!=='postgresql:'||db.hostname!=='127.0.0.1'||db.pathname!=='/hani_scope_rehearsal')throw Error('Disposable period rehearsal required');
const root=path.resolve(__dirname,'../../../..'),school='period-fixture',manager='fixture-manager',teacher='fixture-teacher',origin='https://127.0.0.1:55442',base='/api/signing/staff-reconciliation/hodoor/coded-status';
Object.assign(process.env,{HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:school,HANI_HODOOR_DATABASE:'hani_scope_rehearsal',HANI_HODOOR_MANAGER:manager,HANI_HODOOR_HTTPS_ORIGIN:origin});
const scope=require('../server/deployment-scope.cjs'),schema=require('../server/approved-schema.cjs'),{approvedPeriod}=require('../extension/period.js');
(async()=>{
 const pool=new Pool({connectionString:db.href}),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-period-fixture-'));let server;
 try{
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='public'")).rows[0].n,0,'fixture DB must be empty');
  for(const file of ['schema.sql','sessions.sql','academic-terms.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',file),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager'),($3,$2,'teacher')",[manager,school,teacher]);await pool.query(schema.sql());
  const {serve,sessions}=require('../../../../server-development/sequential-http.cjs'),auth=sessions(pool),token=await auth.issue(manager),keyPath=path.join(tmp,'key.pem'),certPath=path.join(tmp,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',keyPath,'-out',certPath,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  const cert=fs.readFileSync(certPath),key=fs.readFileSync(keyPath);
  server=serve({},auth,null,{tls:{key,cert},cleanCutover:true,cleanGeneration:'a'.repeat(40),staffReconciliation:require('../../staff-evidence-http.cjs').openHttp(pool,{approvedCoded:true})});
  await new Promise((ok,no)=>server.once('error',no).listen(55442,'127.0.0.1',ok));
  const get=(who=token,role='manager')=>new Promise((ok,no)=>{https.get(origin+base,{ca:cert,headers:{Cookie:'hani_session_'+role+'='+who,'X-Hani-Role':role}},r=>{let raw='';r.on('data',b=>raw+=b);r.on('end',()=>ok({status:r.statusCode,data:JSON.parse(raw)}));}).on('error',no)});
  assert.equal((await get()).status,503);await pool.query(schema.activation(scope.configuration(),true));
  const today=(await pool.query("SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date::text AS today")).rows[0].today,now=new Date(today+'T12:00:00+03:00');
  const days=d=>new Date(Date.parse(today)+d*86400000).toISOString().slice(0,10),termFrom=days(-3),oldPending=days(-20),shown=days(-30),latest=days(-2);
  await pool.query("INSERT INTO hani_academic_terms(school,academic_year,semester,from_day,to_day,revision,reviewed_by) VALUES($1,'1448',1,$2,$3,1,$4)",[school,termFrom,days(8),manager]);
  let r=await get();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.termFrom,termFrom);assert.deepEqual(r.data.recommendedPeriod,approvedPeriod(null,r.data,now));
  await pool.query("INSERT INTO hani_hodoor_v2_batch(school,batch_key,attendance_digest,permission_digest,from_day,to_day,imported_by) VALUES($1,$2,$3,$4,$5,$6,$7)",[school,'1'.repeat(64),'2'.repeat(64),'3'.repeat(64),shown,latest,manager]);
  await pool.query("INSERT INTO hani_hodoor_v2_revision(school,record_key,source_version,teacher,day,source_type,payload,batch_key) VALUES($1,$2,$3,$4,$5,'attendance',$6,$7)",[school,'4'.repeat(64),'5'.repeat(64),teacher,shown,{state:'present'},'1'.repeat(64)]);
  await pool.query("INSERT INTO hani_hodoor_v2_current(school,record_key,source_version) VALUES($1,$2,$3)",[school,'4'.repeat(64),'5'.repeat(64)]);
  for(const [day,status] of [[shown,'reported'],[oldPending,'verified'],[days(-40),'not-verified'],[today,'reported']])await pool.query("INSERT INTO hani_hodoor_v2_portal(school,teacher,day,revision,status,evidence_ref,actor) VALUES($1,$2,$3,1,$4,'fixture-only',$5)",[school,teacher,day,status,manager]);
  r=await get();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.latestDay,latest);assert.equal(r.data.pendingDay,oldPending);assert.deepEqual(r.data.recommendedPeriod,{from:oldPending,to:days(-1)});
  await pool.query("INSERT INTO hani_hodoor_v2_portal(school,teacher,day,revision,status,evidence_ref,actor) VALUES($1,$2,$3,2,'not-verified','fixture-only',$4)",[school,teacher,oldPending,manager]);
  r=await get();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.pendingDay,null);assert.deepEqual(r.data.recommendedPeriod,approvedPeriod(null,r.data,now));
  const teacherToken=await auth.issue(teacher);assert.equal((await get(teacherToken,'teacher')).status,403);
  await pool.query(schema.activation(scope.configuration(),false));assert.equal((await get()).status,503);
  console.log('ACTUAL_PG_CODED_STATUS_RECOMMENDATION_PENDING_RESOLVED_YESTERDAY_SCOPE_PASS');
 }finally{server?.closeAllConnections?.();if(server?.listening)await new Promise(r=>server.close(r));await pool.end();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
