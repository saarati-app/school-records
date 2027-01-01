'use strict';
// Full start.cjs candidate on a new throwaway DB. Actual restricted application
// role, TLS and assets; no school data, no deployment or live configuration.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),https=require('node:https'),{execFileSync}=require('node:child_process'),{Pool}=require('pg');
const url=new URL(process.env.HODOOR_APPROVED_TEST_DATABASE_URL||'http://invalid');
if(process.env.HODOOR_TEST_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.pathname!=='/hani_scope_rehearsal')throw Error('Fresh disposable startup database required');
const school='hani-scope-fixture',manager='fixture-manager',origin='https://127.0.0.1:55442',role='hani_fixture_runtime';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-approved-startup-')),keyPath=path.join(tmp,'key.pem'),certPath=path.join(tmp,'cert.pem');
Object.assign(process.env,{HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:school,HANI_HODOOR_DATABASE:'hani_scope_rehearsal',HANI_HODOOR_MANAGER:manager,HANI_HODOOR_HTTPS_ORIGIN:origin,HANI_CLEAN_APPLICATION:'1',HANI_ACADEMIC_TERMS:'ENABLE_ACADEMIC_TERMS_V1',HANI_SCHOOL_CALENDAR:'ENABLE_REVIEWED_SCHOOL_CALENDAR_V1',HANI_TLS_KEY:keyPath,HANI_TLS_CERT:certPath,PORT:'55442',HANI_PILOT_RELEASE_SHA:'a'.repeat(40),HANI_CLEAN_GENERATION:'b'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'999',HANI_PILOT_DEPLOYED_AT:'2027-01-01T00:00:00Z'});
const runtimeURL=new URL(url.href);runtimeURL.username=role;process.env.HANI_DATABASE_URL=runtimeURL.href;
(async()=>{
 const owner=new Pool({connectionString:url.href});let running;
 try{
  assert.equal((await owner.query('SELECT count(*) FROM hani_sign_accounts')).rows[0].count,'0');
  await owner.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager')",[manager,school]);
  await owner.query("INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2,$3)",[school,{school:'مدرسة اختبار معزولة'},manager]);
  await owner.query('CREATE ROLE hani_fixture_runtime LOGIN; GRANT USAGE ON SCHEMA public TO hani_fixture_runtime; GRANT SELECT ON ALL TABLES IN SCHEMA public TO hani_fixture_runtime');
  await owner.query('GRANT INSERT,UPDATE ON hani_academic_terms TO hani_fixture_runtime; GRANT INSERT ON hani_academic_object_scope TO hani_fixture_runtime; GRANT INSERT ON hani_school_calendar_events,hani_school_calendar_files,hani_school_calendar_audit,hani_school_calendar_deferrals TO hani_fixture_runtime; GRANT UPDATE(state,revision) ON hani_school_calendar_events TO hani_fixture_runtime; GRANT UPDATE(event_id,effective_due,effective_year,effective_semester,effective_term_revision,rule_digest,snapshot,revoked,history) ON hani_school_calendar_deferrals TO hani_fixture_runtime; GRANT DELETE ON hani_sign_sessions TO hani_fixture_runtime');
  const scope=require('../server/deployment-scope.cjs'),schema=require('../server/approved-schema.cjs');await owner.query(schema.sql());await owner.query(schema.grants(role));
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',keyPath,'-out',certPath,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  const token=await require('../../../../server-development/sequential-http.cjs').sessions(owner).issue(manager),{start}=require('../../../../server-development/start.cjs');
  await assert.rejects(start(),/not enabled/);
  await owner.query(schema.activation(scope.configuration(),true));
  running=await start();
  const get=url=>new Promise((ok,no)=>{https.get(origin+url,{ca:fs.readFileSync(certPath),headers:{Cookie:'hani_session_manager='+token,'X-Hani-Role':'manager'}},res=>{const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>ok({status:res.statusCode,body:Buffer.concat(chunks).toString()}))}).on('error',no)});
  assert.equal((await get('/readyz')).status,200);
  const page=await get('/clean-v5/index.html?role=manager');assert.equal(page.status,200);assert.match(page.body,/data-hodoor-mode="approved-coded"/);
  assert.equal((await get('/staff-reconciliation.html')).status,410);
  const intake=await get('/clean-v5/hodoor-intake.html');assert.equal(intake.status,200);assert.match(intake.body,/hodoorReceipt/);assert(intake.body.includes('data-generation="'+'b'.repeat(40)+'"'));
  const status=await get('/api/signing/staff-reconciliation/hodoor/coded-status');assert.equal(status.status,200,status.body);assert.equal(JSON.parse(status.body).ready,true);
  const stale=await new Promise((ok,no)=>{const body=Buffer.from('{"registry":"'+('e'.repeat(64))+'","codes":[1]}');const q=https.request(origin+'/api/signing/staff-reconciliation/hodoor/coded-status',{method:'POST',ca:fs.readFileSync(certPath),headers:{Cookie:'hani_session_manager='+token,'X-Hani-Role':'manager','X-Hani-Clean-Client':'1','X-Hani-Clean-Generation':'a'.repeat(40),Origin:origin,'Content-Type':'application/json','Content-Length':body.length}},res=>{res.resume();res.on('end',()=>ok(res.statusCode))});q.on('error',no);q.end(body)});assert.equal(stale,409);
  await owner.query(schema.activation(scope.configuration(),false));
  assert.equal((await get('/api/signing/staff-reconciliation/hodoor/coded-status')).status,503);
  assert.equal((await get('/healthz')).status,200);
  console.log('Actual full start.cjs + separate runtime role + trusted local TLS: disabled startup denied, enabled V5/approved intake assets and status, runtime disable denies only coded endpoint, base health stays live PASS');
 }finally{if(running){running.server.closeAllConnections?.();await running.close()}await owner.end();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
