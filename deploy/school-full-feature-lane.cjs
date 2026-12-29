'use strict';
// Offline-only additive lane. The stock host updater intentionally remains
// unchanged; this verifier will not contact a host or deploy an application.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const AUTHORITY_LIST_HASH='2a29c7a310dc839e4b2d624f6de1dfc1f74f1c7dfcff7b6990ab6849a61fafc3',AUTHORITY_EXPECTED_HASH='ef3630f8b42a8e58dbab730cd8f8bf54a39077e9b903bae865a8dac59db463e2';
const ROOT=path.resolve(__dirname,'..'),BASELINE_HASH='cd82101c8a2deb361a546a2981c2566a415aa96ba98dc3dc523b6533e4f2417b';
const MIGRATIONS=Object.freeze([
 {file:'school-calendar.sql',hash:'02cb628011202410c816f90c4e08678f8cead4de22c58790c44dcfe596284376',flag:'HANI_SCHOOL_CALENDAR=ENABLE_REVIEWED_SCHOOL_CALENDAR_V1',
  tables:['hani_school_calendar_events','hani_school_calendar_files','hani_school_calendar_audit','hani_school_calendar_deferrals'],expected:55,grants:[
   'GRANT SELECT,INSERT ON hani_school_calendar_events,hani_school_calendar_deferrals TO hani',
   'GRANT UPDATE(state,revision) ON hani_school_calendar_events TO hani',
   'GRANT UPDATE(event_id,effective_due,effective_year,effective_semester,effective_term_revision,rule_digest,snapshot,revoked,history) ON hani_school_calendar_deferrals TO hani',
   'GRANT SELECT,INSERT ON hani_school_calendar_files,hani_school_calendar_audit TO hani']},
 {file:'administration-requests.sql',hash:'5dec8123633f26965d9c49b764b5128b0ff5a48665f98445e2c84bba8fa28142',flag:'HANI_ADMINISTRATION_REQUESTS=ENABLE_REVIEWED_ADMINISTRATION_REQUESTS_V1',
  tables:['hani_administration_request_files'],expected:56,grants:[
   'GRANT SELECT,INSERT ON hani_administration_request_files TO hani','GRANT UPDATE(display_name,revision) ON hani_administration_request_files TO hani']},
 {file:'portfolio-evidence-choices.sql',hash:'881797be2bb710506d71e477bf63fa1b962209659aaaf50be18609e88483558c',flag:'HANI_PORTFOLIO_EVIDENCE_SELECTION=ENABLE_REVIEWED_PORTFOLIO_EVIDENCE_SELECTION_V1',
  tables:['hani_portfolio_evidence_choices','hani_portfolio_evidence_choice_audit'],expected:58,grants:[
   'GRANT SELECT,INSERT ON hani_portfolio_evidence_choices TO hani','GRANT UPDATE(action,pages,changed_at) ON hani_portfolio_evidence_choices TO hani',
   'GRANT INSERT ON hani_portfolio_evidence_choice_audit TO hani','GRANT USAGE ON SEQUENCE hani_portfolio_evidence_choice_audit_id_seq TO hani']}
]);
const BASE_TABLES=Object.freeze([
 'hani_absence_replies','hani_absence_reply_files','hani_academic_object_scope','hani_academic_terms',
 'hani_account_recovery_codes','hani_account_recovery_rate','hani_authority_reviews','hani_class_timetable',
 'hani_director_portfolio_evidence','hani_document_numbers','hani_hodoor_import_audit','hani_hodoor_observations','hani_hodoor_provenance',
 'hani_legacy_stage','hani_legacy_stage_history','hani_manager_identity','hani_message_attachments','hani_notification_receipts',
 'hani_official_identity_migration','hani_project_owner_grant','hani_push_devices','hani_push_keys','hani_school_authority_grants',
 'hani_school_notices','hani_sign_accounts','hani_sign_audit','hani_sign_credentials','hani_sign_parent_links','hani_sign_pdf_archive',
 'hani_sign_receipts','hani_sign_records','hani_sign_sessions','hani_sign_supervisor_reviews','hani_staff_account_bindings',
 'hani_staff_evidence','hani_staff_evidence_audit','hani_staff_ledger','hani_student_audit','hani_student_day_archive','hani_student_days',
 'hani_student_events','hani_student_messages','hani_student_official_identity','hani_student_official_identity_audit',
 'hani_student_period_alerts','hani_student_period_replay','hani_student_period_work','hani_student_profiles','hani_teacher_official_identity',
 'hani_teacher_official_identity_audit','hani_teacher_portfolio_evidence'
]);
const sha=b=>createHash('sha256').update(b).digest('hex'),fail=m=>{throw Error(m)},eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),ordered=o=>Object.fromEntries(Object.keys(o).sort().map(k=>[k,o[k]]));
function regular(f){const st=fs.lstatSync(f);if(!st.isFile()||st.isSymbolicLink())fail('Unexpected source path');return fs.readFileSync(f);}
function sqlMap(root){const dir=path.join(root,'server-development'),out={};function walk(d){for(const ent of fs.readdirSync(d,{withFileTypes:true})){const f=path.join(d,ent.name);if(ent.isSymbolicLink())fail('Unexpected SQL directory entry');if(ent.isDirectory())walk(f);else if(ent.name.endsWith('.sql'))out[path.relative(dir,f).split(path.sep).join('/')]=sha(regular(f));}}walk(dir);return ordered(out);}
function baseline(root=ROOT){const b=regular(path.join(root,'deploy/school-full-feature-baseline.json'));if(sha(b)!==BASELINE_HASH)fail('Reviewed baseline digest mismatch');const v=JSON.parse(b);if(Object.keys(v.sql||{}).length!==25||v.baseline!=='ea749bd007acffa096dd53ceadd65cf71933b138')fail('Invalid reviewed baseline');return ordered(v.sql);}
function checkSqlDelta(previous,current,base){const extra=Object.fromEntries(MIGRATIONS.map(m=>[m.file,m.hash]));const expected=ordered({...base,...extra});
 if(!eq(ordered(previous),ordered(base)))fail('Predecessor SQL digest set mismatch; no partial/prior migration allowed');
 if(!eq(ordered(current),expected))fail('Candidate SQL digest set mismatch; no unreviewed additions or changed originals');
 return expected;
}
function authorityMarker(root=ROOT){
 const updater=regular(path.join(root,'deploy/mrfqy-staging-update.sh')).toString('utf8');
 const m=updater.match(/authority_operational_files=\(\n([\s\S]*?)\n  \)/);if(!m)fail('Authority marker procedure not present');
 const files=m[1].trim().split(/\s+/);if(files.length!==37||new Set(files).size!==37||files.some(x=>!/^server-development\/[a-zA-Z0-9-]+\.cjs$/.test(x))||sha(files.join('\n'))!==AUTHORITY_LIST_HASH)fail('Authority marker file set not reviewed');
 const digest=sha(files.map(f=>sha(regular(path.join(root,f)))+'  '+f+'\n').join(''));
 if(digest!==AUTHORITY_EXPECTED_HASH||regular(path.join(root,'deploy/school-authority-operational.txt')).toString('utf8')!=='SYNTHETIC_SCHOOL_AUTHORITY_OPERATIONAL_V1 '+digest+'\n')fail('Authority marker digest mismatch');
 return digest;
}
function plan(predecessorRoot,root=ROOT){const base=baseline(root);checkSqlDelta(sqlMap(predecessorRoot),sqlMap(root),base);if(BASE_TABLES.length!==51||new Set(BASE_TABLES).size!==51)fail('Reviewed table baseline mismatch');
 let n=BASE_TABLES.length;for(const m of MIGRATIONS){n+=m.tables.length;if(n!==m.expected)fail('Unexpected migration table count');}
 return {mode:'OFFLINE_REHEARSAL_ONLY',baseSqlCount:25,candidateSqlCount:28,authorityMarker:authorityMarker(root),tablePhases:[51,...MIGRATIONS.map(x=>x.expected)],migrations:MIGRATIONS.map(({file,hash,tables,expected})=>({file,sha256:hash,tables,expected})),initialFlags:[],reviewedEnableFlags:MIGRATIONS.map(x=>x.flag),stockUpdater:'gated one-shot preparation integration; actual Podman execution not yet verified'};
}
function validateDsn(value,db,role){let u;try{u=new URL(value);}catch{fail('Invalid disposable DSN');}if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||u.pathname!='/'+db||u.username!==role||!/^\d+$/.test(u.port)||Number(u.port)<1024||u.search||u.hash)fail('Offline disposable loopback database only');return u;}
async function names(pool){return (await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(x=>x.tablename);}
async function exactNames(pool,expected){const actual=await names(pool),wanted=[...expected].sort();if(!eq(actual,wanted))fail('Reviewed exact table set mismatch');}
async function fingerprint(pool,tables){const out={};for(const tbl of tables){if(!/^hani_[a-z0-9_]+$/.test(tbl))fail('Unexpected legacy object name');const rows=(await pool.query('SELECT row_to_json(t)::text AS row FROM public.'+tbl+' t ORDER BY row_to_json(t)::text')).rows;out[tbl]={count:rows.length,sha256:sha(rows.map(x=>x.row).join('\n'))};}return out;}
async function disposable(pool,db,role,nonce){const q=(await pool.query("SELECT current_database() AS db,current_user AS actor,shobj_description(oid,'pg_database') AS marker,pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=current_database()")).rows[0];if(q?.db!==db||q.actor!==role||q.marker!=='hani-feature-lane-disposable:'+nonce||q.owner!=='hani_migration_owner')fail('Missing disposable database marker or role separation');}
function pgcli(bin,u,tool,args){const r=spawnSync(path.join(bin,tool),['-h','127.0.0.1','-p',u.port,'-U',u.username,...args],{env:{...process.env,PGPASSWORD:decodeURIComponent(u.password)},encoding:'utf8',timeout:300000,stdio:['ignore','ignore','pipe']});if(r.status!==0)fail(tool+' failed; no raw diagnostic logged');}
async function apply(pool,root,m){const ddl=regular(path.join(root,'server-development',m.file));if(sha(ddl)!==m.hash)fail('Reviewed additive SQL changed');const c=await pool.connect();try{await c.query('BEGIN');await c.query(ddl.toString('utf8'));for(const statement of m.grants)await c.query(statement);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function rehearse({predecessorRoot,sourceDsn,restoreDsn,runtimeDsn,nonce,confirmation,pgBin},root=ROOT){
 const draft=plan(predecessorRoot,root);if(confirmation!=='REHEARSE_DISPOSABLE_LOOPBACK_ONLY'||!/^[-a-f0-9]{32,64}$/.test(nonce||''))fail('Explicit disposable rehearsal confirmation required');
 const su=validateDsn(sourceDsn,'hani_acceptance','hani_migration_owner'),du=validateDsn(restoreDsn,'hani_feature_lane_verify','hani_migration_owner'),ru=validateDsn(runtimeDsn,'hani_feature_lane_verify','hani');
 if(su.port!==du.port||du.port!==ru.port)fail('One disposable cluster required');
 if(!path.isAbsolute(pgBin||'')||!['pg_dump','pg_restore'].every(x=>fs.existsSync(path.join(pgBin,x))))fail('Reviewed local PostgreSQL tools required');
 const {Pool}=require('pg'),source=new Pool({connectionString:su.href}),restore=new Pool({connectionString:du.href}),runtime=new Pool({connectionString:ru.href});
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'hani-feature-lane-fixture-'));fs.chmodSync(work,0o700);
 try{
  await disposable(source,'hani_acceptance','hani_migration_owner',nonce);await disposable(restore,'hani_feature_lane_verify','hani_migration_owner',nonce);await disposable(runtime,'hani_feature_lane_verify','hani',nonce);
  const role=(await runtime.query("SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user")).rows[0];if(!role||role.rolsuper||role.rolcreatedb||role.rolcreaterole)fail('Runtime role exceeds reviewed privilege boundary');
  await exactNames(source,BASE_TABLES);await exactNames(restore,[]);
  const fixtures=(await source.query("SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') AS ok FROM hani_sign_accounts")).rows[0];if(fixtures?.ok!==true)fail('Synthetic-only disposable accounts required');
  const before=await fingerprint(source,BASE_TABLES),dump=path.join(work,'source.dump');pgcli(pgBin,su,'pg_dump',['-Fc','--no-owner','--no-acl','-f',dump,'hani_acceptance']);const bytes=regular(dump);if(bytes.length<1024)fail('Independent backup too small');
  pgcli(pgBin,du,'pg_restore',['--exit-on-error','--no-owner','--no-acl','-d','hani_feature_lane_verify',dump]);await exactNames(restore,BASE_TABLES);if(!eq(await fingerprint(restore,BASE_TABLES),before))fail('Independent restoration mismatch');
  // Restored old ACLs are deliberately omitted. Grant the runtime only schema
  // USAGE and the exact new feature grants; this proves the additive privileges.
  await restore.query('GRANT USAGE ON SCHEMA public TO hani');
  const src=path.join(root,'server-development'),{calendarReadiness}=require(path.join(src,'start.cjs')),{administrationRequestsReadiness,portfolioSelectionReadiness}=require(path.join(src,'feature-readiness.cjs'));
  const readiness=[calendarReadiness,administrationRequestsReadiness,portfolioSelectionReadiness],tables=[...BASE_TABLES],proof=[];
  for(let i=0;i<MIGRATIONS.length;i++){
   const m=MIGRATIONS[i];await apply(restore,root,m);await apply(restore,root,m);tables.push(...m.tables);await exactNames(restore,tables);
   if(tables.length!==m.expected||!eq(await fingerprint(restore,BASE_TABLES),before))fail('Additive phase modified a prior record');
   for(let j=0;j<=i;j++)for(const enabled of [false,true])if(await readiness[j](runtime,enabled,false)!==true)fail('Private feature readiness failed');
   proof.push({file:m.file,expected:m.expected,legacyFingerprintsPreserved:true,reappliedIdempotently:true,restrictedGrantsReady:true});
  }
  await exactNames(source,BASE_TABLES);if(!eq(await fingerprint(source,BASE_TABLES),before))fail('Source database changed during offline rehearsal');
  return {...draft,backupSha256:sha(bytes),priorTables:BASE_TABLES.length,sourceUnchanged:true,restoreProof:proof,featuresEnabledOnHost:false};
 }finally{await Promise.allSettled([source.end(),restore.end(),runtime.end()]);fs.rmSync(work,{recursive:true,force:true});}
}
module.exports={BASE_TABLES,MIGRATIONS,sqlMap,baseline,checkSqlDelta,authorityMarker,plan,rehearse};
if(require.main===module){
 // The CLI deliberately only exposes static preflight. Rehearsal requires the
 // separate disposable fixture driver; no production/laptop target is supported.
 try{if(process.argv.length!==4||process.argv[2]!=='--dry-run')fail('Usage: school-full-feature-lane.cjs --dry-run <reviewed predecessor checkout>');console.log(JSON.stringify(plan(path.resolve(process.argv[3])),null,2));}catch{console.error('Reviewed offline deployment preflight refused; check exact source and manifest.');process.exitCode=1;}
}
