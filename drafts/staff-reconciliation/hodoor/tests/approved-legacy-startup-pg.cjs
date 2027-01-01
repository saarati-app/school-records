'use strict';
const fs=require('fs'),https=require('https'),assert=require('assert/strict'),{Pool}=require('pg'),{execFileSync}=require('child_process'),path=require('path'),os=require('os');
const base=path.resolve(__dirname,'../../../..'),url=new URL(process.env.HODOOR_LEGACY_TEST_DATABASE_URL||'http://invalid'),dsn=url.href,school='hani-acceptance-synthetic',manager='fixture-owner',role='hani_fixture_runtime';
if(process.env.HODOOR_TEST_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.pathname!=='/hani_acceptance'||url.username!=='postgres')throw Error('Fresh local synthetic V5 database required');
const owner=new Pool({connectionString:dsn});let app;
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-legacy-tls-')),key=path.join(temp,'key.pem'),cert=path.join(temp,'cert.pem');
(async()=>{
// Start entirely from source-schema SQL and fictional accounts, never live data.
assert.equal((await owner.query("SELECT count(*) FROM pg_tables WHERE schemaname='public'")).rows[0].count,'0');
for(const src of require('./v590-fixture-sources.cjs'))await owner.query(fs.readFileSync(path.join(base,src),'utf8'));
const schema=require('../server/approved-schema.cjs'),scope=require('../server/deployment-scope.cjs'),old=schema.v590Tables;
assert.deepEqual((await owner.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename COLLATE \"C\"")).rows.map(x=>x.tablename),old);
await owner.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager'),('fixture-teacher',$2,'teacher')",[manager,school]);
await owner.query("INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2,$3)",[school,{school:'مدرسة اختبار معزولة',staff:[{id:'fixture-staff',name:'معلم اختبار'}]},manager]);
await owner.query("INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,'fixture-staff','fixture-teacher',$2)",[school,manager]);
await owner.query("INSERT INTO hani_academic_terms(school,academic_year,semester,from_day,to_day,revision,reviewed_by) VALUES($1,'1448',1,'2026-12-01','2027-02-01',1,$2)",[school,manager]);
await owner.query('CREATE ROLE hani_fixture_runtime LOGIN; GRANT USAGE ON SCHEMA public TO hani_fixture_runtime');
await owner.query('GRANT SELECT ON '+old.filter(n=>n!=='hani_portfolio_evidence_choice_audit').join(',')+' TO '+role);
const grants=[
 'INSERT,UPDATE ON hani_academic_terms','INSERT ON hani_academic_object_scope',
 'INSERT ON hani_school_calendar_events,hani_school_calendar_files,hani_school_calendar_audit,hani_school_calendar_deferrals','UPDATE(state,revision) ON hani_school_calendar_events','UPDATE(event_id,effective_due,effective_year,effective_semester,effective_term_revision,rule_digest,snapshot,revoked,history) ON hani_school_calendar_deferrals',
 'INSERT ON hani_administration_request_files,hani_portfolio_evidence_choices,hani_portfolio_evidence_choice_audit,hani_teacher_assessment_events,hani_teacher_assessment_artifacts,hani_remedial_evidence,hani_results_analysis_uploads,hani_exam_control_schedules,hani_exam_control_setup,hani_exam_question_files',
 'UPDATE(display_name,revision) ON hani_administration_request_files','UPDATE(action,pages,changed_at) ON hani_portfolio_evidence_choices','USAGE ON SEQUENCE hani_portfolio_evidence_choice_audit_id_seq',
 'UPDATE(source_name,source_sha256,source_pdf,parsed_rows,parser_version,revision,approved_by,approved_at) ON hani_exam_control_schedules',
 'UPDATE(schedule_revision,configuration,revision,approved_by,approved_at) ON hani_exam_control_setup','UPDATE(decision,reviewed_by,reviewed_at,review_note) ON hani_exam_question_files',
 'INSERT ON hani_curriculum_ink,hani_authority_reviews,hani_teacher_portfolio_evidence,hani_director_portfolio_evidence,hani_school_authority_grants','UPDATE(revoked_at,revoked_by,revision) ON hani_school_authority_grants',
 'INSERT,UPDATE ON hani_school_notices','DELETE ON hani_sign_sessions','UPDATE(login_name) ON hani_sign_accounts','INSERT,DELETE ON hani_account_recovery_codes','INSERT,UPDATE ON hani_account_recovery_rate','UPDATE(section) ON hani_student_profiles'
];
for(const s of grants)await owner.query('GRANT '+s+' TO '+role);
await owner.query('INSERT INTO hani_project_owner_grant(account,school,enabled) VALUES($1,$2,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true',[manager,school]);
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',key,'-out',cert,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1,DNS:fixture.invalid'],{stdio:'ignore'});
const env={HANI_DATABASE_URL:(()=>{const r=new URL(dsn);r.username=role;return r.href})(),HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:school,HANI_HODOOR_DATABASE:'hani_acceptance',HANI_HODOOR_MANAGER:manager,HANI_HODOOR_HTTPS_ORIGIN:'https://fixture.invalid',HANI_HODOOR_CODED_LEGACY_NAMESPACE:'REVIEWED_LEGACY_NAMESPACE_V1',HANI_CLEAN_APPLICATION:'1',HANI_TLS_KEY:key,HANI_TLS_CERT:cert,PORT:'55442',HANI_PILOT_RELEASE_SHA:'a'.repeat(40),HANI_CLEAN_GENERATION:'b'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'999',HANI_PILOT_DEPLOYED_AT:'2027-01-01T00:00:00Z',HANI_ACADEMIC_TERMS:'ENABLE_ACADEMIC_TERMS_V1',HANI_SCHOOL_CALENDAR:'ENABLE_REVIEWED_SCHOOL_CALENDAR_V1',HANI_STAFF_RECONCILIATION_SYNTHETIC:'ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW',HANI_V5_HOSTED_SYNTHETIC:'ENABLE_OWNER_V5_SYNTHETIC',HANI_PROJECT_OWNER_ACCOUNT:manager,HANI_PROJECT_OWNER_SCHOOL:school,HANI_GRADE_ONLY_SCHOOL:school,HANI_STAFF_BINDING_SYNTHETIC:'ENABLE_SYNTHETIC_STAFF_BINDING_V1',HANI_SCHOOL_FEATURES:'ENABLE_SCHOOL_NOTICES_PORTFOLIO_V1',HANI_DIRECTOR_PORTFOLIO:'ENABLE_DIRECTOR_PORTFOLIO_V1',HANI_SECOND_TERM_PORTFOLIO:'ENABLE_REVIEWED_SECOND_TERM_PORTFOLIO_V1',HANI_SECOND_TERM_RECORDS:'ENABLE_REVIEWED_SECOND_TERM_RECORDS_V1',HANI_CURRICULUM_LIBRARY:'ENABLE_REVIEWED_CURRICULUM_LIBRARY_V1',HANI_EXAM_CONTROL:'ENABLE_REVIEWED_EXAM_CONTROL_V1',HANI_TEACHER_ASSESSMENT:'ENABLE_REVIEWED_TEACHER_ASSESSMENT_V1',HANI_REMEDIAL_EVIDENCE:'ENABLE_PRIVATE_REMEDIAL_EVIDENCE_V1',HANI_RESULTS_ANALYSIS:'ENABLE_REVIEWED_RESULTS_ANALYSIS_V1',HANI_ADMINISTRATION_REQUESTS:'ENABLE_REVIEWED_ADMINISTRATION_REQUESTS_V1',HANI_PORTFOLIO_EVIDENCE_SELECTION:'ENABLE_REVIEWED_PORTFOLIO_EVIDENCE_SELECTION_V1',HANI_OFFICIAL_IDENTITY:'ENABLE_OFFICIAL_IDENTITY_V1',HANI_MANAGER_IDENTITY:'ENABLE_MANAGER_IDENTITY_V1',HANI_SCHOOL_AUTHORITY_SCHEMA:'ENABLE_SCHOOL_AUTHORITY_SCHEMA_V1',HANI_AUTHORITY_REVIEW_SCHEMA:'ENABLE_AUTHORITY_REVIEW_SCHEMA_V1',HANI_SCHOOL_AUTHORITY_RUNTIME:'ENABLE_VERIFIED_SCHOOL_AUTHORITY_V1',HANI_DAILY_DEVICE_SYNTHETIC:'ENABLE_SYNTHETIC_DAILY_DEVICE_V1',HANI_STUDENT_PERIOD_WORKFLOW_SYNTHETIC:'ENABLE_STUDENT_PERIOD_WORKFLOW_V1',HANI_STUDENT_PERIOD_REPLAY_SYNTHETIC:'ENABLE_STUDENT_PERIOD_REPLAY_V1',HANI_ACCOUNT_RECOVERY_SYNTHETIC:'ENABLE_SYNTHETIC_ACCOUNT_RECOVERY_V1'};
Object.assign(process.env,env);
// The official identity export may lock the mutable account, not the append-only binding.
const runtime=new Pool({connectionString:env.HANI_DATABASE_URL});
try {
 const select="SELECT i.civil_id FROM hani_staff_account_bindings b JOIN hani_sign_accounts x ON x.id=b.account AND x.school=b.school AND x.role='teacher' LEFT JOIN hani_teacher_official_identity i ON i.school_id=b.school AND i.source_staff_id=b.source_staff_id WHERE b.school=$1 AND b.account=$2";
 assert.equal((await runtime.query("SELECT has_table_privilege(current_user,'hani_staff_account_bindings','UPDATE') AS can_update")).rows[0].can_update,false);
 await assert.rejects(runtime.query(select+' FOR SHARE OF b,x',[school,'fixture-teacher']),e=>e.code==='42501');
 assert.equal((await runtime.query(select+' FOR SHARE OF x',[school,'fixture-teacher'])).rowCount,1);
 console.log('OFFICIAL_EXPORT_ACCOUNT_LOCK_WITHOUT_BINDING_UPDATE_PASS');
} finally {await runtime.end();}
await owner.query(schema.deploymentSql(scope.configuration()));
await owner.query(schema.grants(role));
assert.equal((await owner.query("SELECT count(*) FROM pg_tables WHERE schemaname='public'")).rows[0].count,'75');
await owner.query(schema.activation(scope.configuration(),true));
const session=await require(base+'/server-development/sequential-http.cjs').sessions(owner).issue(manager);
app=await require(base+'/server-development/start.cjs').start();
const get=p=>new Promise((yes,no)=>https.get('https://127.0.0.1:55442'+p,{ca:fs.readFileSync(cert),servername:'fixture.invalid',headers:{Host:'fixture.invalid',Cookie:'hani_session_manager='+session,'X-Hani-Role':'manager'}},res=>{const a=[];res.on('data',x=>a.push(x));res.on('end',()=>yes({code:res.statusCode,body:Buffer.concat(a).toString()}))}).on('error',no));
assert.equal((await get('/readyz')).code,200);assert.equal((await get('/clean-v5/index.html?role=manager')).code,200);assert.equal((await get('/clean-v5/hodoor-intake.html')).code,200);
const s=await get('/api/signing/staff-reconciliation/hodoor/coded-status');assert.equal(s.code,200,s.body);assert.equal(JSON.parse(s.body).ready,true);
await owner.query(schema.activation(scope.configuration(),false));
assert.equal((await get('/api/signing/staff-reconciliation/hodoor/coded-status')).code,503);
assert.equal((await get('/readyz')).code,200);
console.log('FULL LEGACY FLAG STARTUP, V5 + HODOOR INTAKE + AUTHENTICATED STATUS AND BASE HEALTH AFTER DISABLE PASS');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(app){app.server.closeAllConnections?.();await app.close()}await owner.end();fs.rmSync(temp,{recursive:true,force:true})});
