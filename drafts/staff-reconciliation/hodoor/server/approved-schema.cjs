'use strict';
// Generate the additive candidate DDL from the one canonical schema. The
// activation row is disabled at creation, and no existing tables are modified.
// Calling this module does not connect to a database or execute SQL.
const fs=require('node:fs'),path=require('node:path'),scope=require('./deployment-scope.cjs');

// V5.90 canonical table inventory, derived from the reviewed source migrations.
// The release operator must independently verify a fresh rollback point and
// compare frozen old schema/rows before switching the live application.
const v590Tables=Object.freeze([
 'hani_absence_replies','hani_absence_reply_files','hani_academic_object_scope','hani_academic_terms',
 'hani_account_recovery_codes','hani_account_recovery_rate','hani_administration_request_files','hani_authority_reviews',
 'hani_class_timetable','hani_curriculum_ink','hani_director_portfolio_evidence','hani_document_numbers',
 'hani_exam_control_schedules','hani_exam_control_setup','hani_exam_question_files','hani_hodoor_import_audit',
 'hani_hodoor_observations','hani_hodoor_provenance','hani_legacy_stage','hani_legacy_stage_history',
 'hani_manager_identity','hani_message_attachments','hani_notification_receipts','hani_official_identity_migration',
 'hani_portfolio_evidence_choice_audit','hani_portfolio_evidence_choices','hani_project_owner_grant','hani_push_devices',
 'hani_push_keys','hani_remedial_evidence','hani_results_analysis_uploads','hani_school_authority_grants',
 'hani_school_calendar_audit','hani_school_calendar_deferrals','hani_school_calendar_events','hani_school_calendar_files',
 'hani_school_notices','hani_sign_accounts','hani_sign_audit','hani_sign_credentials',
 'hani_sign_parent_links','hani_sign_pdf_archive','hani_sign_receipts','hani_sign_records',
 'hani_sign_sessions','hani_sign_supervisor_reviews','hani_staff_account_bindings','hani_staff_evidence',
 'hani_staff_evidence_audit','hani_staff_ledger','hani_student_audit','hani_student_day_archive',
 'hani_student_days','hani_student_events','hani_student_messages','hani_student_official_identity',
 'hani_student_official_identity_audit','hani_student_period_alerts','hani_student_period_replay','hani_student_period_work',
 'hani_student_profiles','hani_teacher_assessment_artifacts','hani_teacher_assessment_events','hani_teacher_official_identity',
 'hani_teacher_official_identity_audit','hani_teacher_portfolio_evidence'
]);
const literal=s=>"'"+s.replace(/'/g,"''")+"'";
function sql(config=scope.configuration()){
 if(config.mode!=='approved-coded')throw Error('Exact coded-only configuration required');
 // Validate even a caller-supplied config through the same strict parser.
 const c=scope.configuration({
  HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:config.school,HANI_HODOOR_DATABASE:config.database,
  HANI_HODOOR_MANAGER:config.manager,HANI_HODOOR_HTTPS_ORIGIN:config.origin,...(config.legacyNamespace?{HANI_HODOOR_CODED_LEGACY_NAMESPACE:'REVIEWED_LEGACY_NAMESPACE_V1'}:{})
 });
 const school=literal(c.school),db=literal(c.database),manager=literal(c.manager),origin=literal(c.origin);
 const source=fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8');
 const guard=/^BEGIN;\s*DO \$\$ BEGIN[\s\S]+?END \$\$;\s*/;
 if(!guard.test(source)||!source.endsWith('COMMIT;\n'))throw Error('Canonical schema changed; review candidate migration');
 return source.replace(guard,()=>`BEGIN;
 DO $$ BEGIN
 IF current_database() <> ${db} OR NOT EXISTS (SELECT 1 FROM hani_sign_accounts WHERE school=${school} AND id=${manager} AND role='manager' AND active)
 THEN RAISE EXCEPTION 'Exact authorized database and manager required'; END IF;
 END $$;
 CREATE TABLE hani_hodoor_v2_deployment (
  school text PRIMARY KEY CHECK(school=${school}),
  manager text NOT NULL REFERENCES hani_sign_accounts(id) CHECK(manager=${manager}),
  origin text NOT NULL CHECK(origin=${origin}),
  enabled boolean NOT NULL DEFAULT false
 );
 INSERT INTO hani_hodoor_v2_deployment(school,manager,origin,enabled) VALUES(${school},${manager},${origin},false);
 REVOKE ALL ON hani_hodoor_v2_deployment FROM PUBLIC;
 `).replace('COMMIT;\n',`
 -- All imported data is restricted at the DB layer to the configured school.
 ${['binding','binding_registry','batch','revision','current','review','portal','draft_stage'].map(t=>'ALTER TABLE hani_hodoor_v2_'+t+' ADD CHECK(school='+school+');').join('\n')}
 COMMIT;\n`);
}
// The live release uses this path, not the reduced fixture SQL. Refuse
// partial installation or an unexpected table set before creating anything.
function deploymentSql(config=scope.configuration()){
 const candidate=sql(config),school=literal(config.school);
 const marker=' CREATE TABLE hani_hodoor_v2_deployment (';
 if(candidate.split(marker).length!==2)throw Error('Canonical activation marker changed');
 const expected=v590Tables.map(literal).join(',');
 return candidate.replace(marker,()=>` SELECT pg_advisory_xact_lock(hashtext(${school}),194823);
 DO $$ DECLARE inventory text[]; BEGIN
 SELECT array_agg(tablename::text ORDER BY tablename::text COLLATE "C") INTO inventory
 FROM pg_tables WHERE schemaname='public';
 IF inventory IS DISTINCT FROM ARRAY[${expected}]::text[] THEN
 RAISE EXCEPTION 'Exact reviewed V5.90 table inventory required before additive Hodoor migration';
 END IF;
 END $$;
`+marker);
}
// Use a distinct migration-owner role; app role never controls activation.
const privileges=Object.freeze({deployment:['SELECT'],binding:['SELECT','INSERT'],binding_registry:['SELECT','INSERT'],batch:['SELECT','INSERT'],revision:['SELECT','INSERT'],current:['SELECT','INSERT','UPDATE'],review:['SELECT','INSERT'],portal:['SELECT','INSERT'],draft_stage:['SELECT','INSERT','UPDATE']});
function grants(role){
 if(typeof role!=='string'||!/^[A-Za-z_][A-Za-z0-9_-]{0,62}$/.test(role)||role==='postgres'||role==='PUBLIC')throw Error('Dedicated service role required');
 const name='"'+role+'"';
 return 'BEGIN;\n'+Object.entries(privileges).map(([table,rights])=>'REVOKE ALL ON hani_hodoor_v2_'+table+' FROM '+name+'; GRANT '+rights.join(',')+' ON hani_hodoor_v2_'+table+' TO '+name+';').join('\n')+'\nCOMMIT;\n';
}
function activation(config,enabled){
 if(typeof enabled!=='boolean'||config.mode!=='approved-coded')throw Error('Explicit reviewed scope and state required');
 const c=scope.configuration({HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:config.school,HANI_HODOOR_DATABASE:config.database,HANI_HODOOR_MANAGER:config.manager,HANI_HODOOR_HTTPS_ORIGIN:config.origin,...(config.legacyNamespace?{HANI_HODOOR_CODED_LEGACY_NAMESPACE:'REVIEWED_LEGACY_NAMESPACE_V1'}:{})});
 const school=literal(c.school),db=literal(c.database),manager=literal(c.manager),origin=literal(c.origin);
 return `BEGIN;
 SELECT pg_advisory_xact_lock(hashtext(${school}),194823);
 DO $$ BEGIN
 IF current_database()<>${db} THEN RAISE EXCEPTION 'Exact database required'; END IF;
 UPDATE hani_hodoor_v2_deployment SET enabled=${enabled?'true':'false'} WHERE school=${school} AND manager=${manager} AND origin=${origin};
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact deployment row required'; END IF;
 END $$;
 COMMIT;`;
}
module.exports={sql,deploymentSql,v590Tables,grants,activation,privileges};
