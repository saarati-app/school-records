'use strict';
// Validate new private feature migrations before exposing authoring routes. No
// migrations or grants are performed by the application process. A staged
// schema is checked even with its UI option off so partial migration is visible.
const col=(type,required=true,identity='')=>({type,required,identity});
const table=(columns,{read=true,update=[],keys=[]}={})=>({columns,read,update,keys});
const administration={
 hani_administration_request_files:table({
  id:col('uuid'),school:col('text'),academic_year:col('text'),semester:col('smallint'),original_name:col('text'),display_name:col('text'),mime:col('text'),sha256:col('text'),content:col('bytea'),uploaded_by:col('text'),created_at:col('timestamp with time zone'),revision:col('integer')
 },{update:['display_name','revision'],keys:[['p','id'],['u','school','academic_year','semester','sha256']]})
};
const examControl={hani_exam_control_schedules:table({school:col('text'),academic_year:col('text'),semester:col('smallint'),round:col('text'),source_name:col('text'),source_sha256:col('text'),source_pdf:col('bytea'),parsed_rows:col('jsonb'),parser_version:col('integer'),revision:col('integer'),approved_by:col('text'),approved_at:col('timestamp with time zone')},{update:['source_name','source_sha256','source_pdf','parsed_rows','parser_version','revision','approved_by','approved_at'],keys:[['p','school','academic_year','semester','round']]}),hani_exam_control_setup:table({school:col('text'),academic_year:col('text'),semester:col('smallint'),round:col('text'),schedule_revision:col('integer'),configuration:col('jsonb'),revision:col('integer'),approved_by:col('text'),approved_at:col('timestamp with time zone')},{update:['schedule_revision','configuration','revision','approved_by','approved_at'],keys:[['p','school','academic_year','semester','round']]})};
examControl.hani_exam_question_files=table({school:col('text'),academic_year:col('text'),semester:col('smallint'),record:col('text'),task_code:col('text'),revision:col('integer'),original_name:col('text'),sha256:col('text'),content:col('bytea'),uploaded_by:col('text'),uploaded_at:col('timestamp with time zone'),decision:col('text'),reviewed_by:col('text',false),reviewed_at:col('timestamp with time zone',false),review_note:col('text',false)},{update:['decision','reviewed_by','reviewed_at','review_note'],keys:[['p','school','academic_year','semester','record','task_code','revision']]});
const resultsAnalysis={hani_results_analysis_uploads:table({id:col('uuid'),school:col('text'),academic_year:col('text'),semester:col('smallint'),period:col('text'),kind:col('text'),original_name:col('text'),mime:col('text'),sha256:col('text'),content:col('bytea'),reviewed_rows:col('jsonb'),report_meta:col('jsonb',false),reviewed_by:col('text'),reviewed_at:col('timestamp with time zone')},{keys:[['p','id'],['u','school','academic_year','semester','period','kind','sha256']]})};
const teacherAssessment={hani_teacher_assessment_events:table({event_id:col('uuid'),record_id:col('uuid'),revision:col('integer'),school:col('text'),academic_year:col('text'),semester:col('smallint'),teacher:col('text'),grade:col('smallint'),section:col('text'),subject:col('text'),record_kind:col('text'),event_kind:col('text'),actor:col('text'),input_sha256:col('text'),payload:col('jsonb'),created_at:col('timestamp with time zone')},{keys:[['p','event_id'],['u','school','academic_year','semester','record_id','revision']]}),hani_teacher_assessment_artifacts:table({school:col('text'),academic_year:col('text'),semester:col('smallint'),assessment:col('uuid'),variant:col('text'),kind:col('text'),sha256:col('text'),content:col('bytea'),created_at:col('timestamp with time zone')},{keys:[['p','school','academic_year','semester','assessment','variant','kind']]})};
const remedialEvidence={hani_remedial_evidence:table({id:col('uuid'),school:col('text'),academic_year:col('text'),semester:col('smallint'),teacher:col('text'),student:col('text'),plan:col('uuid'),session_revision:col('integer'),input_sha256:col('text'),sha256:col('text'),pages:col('smallint'),content:col('bytea'),created_at:col('timestamp with time zone')},{keys:[['p','id'],['u','school','academic_year','semester','teacher','student','plan','session_revision']]})};
const portfolio={
 hani_portfolio_evidence_choices:table({
  school:col('text'),owner:col('text'),academic_year:col('text'),semester:col('smallint'),source_key:col('text'),action:col('text'),pages:col('smallint[]',false),changed_at:col('timestamp with time zone')
 },{update:['action','pages','changed_at'],keys:[['p','school','owner','academic_year','semester','source_key']]}),
 hani_portfolio_evidence_choice_audit:table({
  id:col('bigint',true,'a'),school:col('text'),owner:col('text'),academic_year:col('text'),semester:col('smallint'),source_key:col('text'),action:col('text'),pages:col('smallint[]',false),changed_at:col('timestamp with time zone')
 },{read:false,keys:[['p','id']]})
};
const identitySequence='public.hani_portfolio_evidence_choice_audit_id_seq';
const seqTable='public.hani_portfolio_evidence_choice_audit';
const sortKeys=keys=>keys.map(x=>JSON.stringify(x)).sort().join('\n');
async function verify(pool,enabled,local,name,spec,{sequence=false}={}){
 const fail=s=>{throw Error(name+' '+s+' not ready');};
 const names=Object.keys(spec);
 const found=(await pool.query("SELECT c.relname AS name,c.relkind::text AS kind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])",[names])).rows;
 if(!found.length&&!enabled)return false;
 if(found.length!==names.length||found.some(x=>x.kind!=='r'))fail('schema');
 const cols=(await pool.query("SELECT c.relname AS name,a.attname AS column_name,a.atttypid::regtype::text AS type,a.attnotnull AS required,a.attidentity::text AS identity FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND a.attnum>0 AND NOT a.attisdropped",[names])).rows;
 if(cols.length!==Object.values(spec).reduce((n,t)=>n+Object.keys(t.columns).length,0)||cols.some(x=>{const e=spec[x.name]?.columns[x.column_name];return !e||e.type!==x.type||e.required!==x.required||e.identity!==x.identity;}))fail('schema columns');
 const keys=(await pool.query("SELECT c.relname AS name,k.contype::text AS kind,ARRAY(SELECT a.attname::text FROM unnest(k.conkey) WITH ORDINALITY u(attnum,ord) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=u.attnum ORDER BY u.ord) AS columns FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND k.contype IN ('p','u')",[names])).rows;
 if(names.some(n=>sortKeys(keys.filter(k=>k.name===n).map(k=>[k.kind,...k.columns]))!==sortKeys(spec[n].keys)))fail('schema keys');
 if(sequence){const q=(await pool.query("SELECT to_regclass($1)=to_regclass(pg_get_serial_sequence($2,'id')) AND EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass($1) AND relkind='S') AS ok",[identitySequence,seqTable])).rows[0];if(q?.ok!==true)fail('audit identity sequence');}
 // The local acceptance owner can administer disposable test schemas. Hosted
 // operation must use the reviewed restricted runtime role (effective grants,
 // including inherited or PUBLIC grants, never only direct ACL entries).
 if(!local){
  const tabPrivs=['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'];
  const cp=['SELECT','INSERT','UPDATE','REFERENCES'];
  const privileges=(await pool.query("SELECT name,priv,has_table_privilege(current_user,'public.'||name,priv) AS granted,has_table_privilege(current_user,'public.'||name,priv||' WITH GRANT OPTION') AS delegable FROM unnest($1::text[]) n(name) CROSS JOIN unnest($2::text[]) p(priv)",[names,tabPrivs])).rows;
  if(privileges.length!==names.length*tabPrivs.length||privileges.some(x=>x.granted!==(x.priv==='INSERT'||x.priv==='SELECT'&&spec[x.name].read)||x.delegable))fail('privileges');
  const columns=(await pool.query("SELECT c.relname AS name,a.attname AS column_name,priv,has_column_privilege(current_user,c.oid,a.attnum,priv) AS granted,has_column_privilege(current_user,c.oid,a.attnum,priv||' WITH GRANT OPTION') AS delegable FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN unnest($2::text[]) p(priv) WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND a.attnum>0 AND NOT a.attisdropped",[names,cp])).rows;
  if(columns.length!==cols.length*cp.length||columns.some(x=>{const t=spec[x.name],want=x.priv==='INSERT'||x.priv==='SELECT'&&t.read||x.priv==='UPDATE'&&t.update.includes(x.column_name);return x.granted!==want||x.delegable;}))fail('privileges');
  if(sequence){const q=(await pool.query("SELECT has_sequence_privilege(current_user,$1,'USAGE') AND NOT has_sequence_privilege(current_user,$1,'USAGE WITH GRANT OPTION') AND NOT has_sequence_privilege(current_user,$1,'SELECT') AND NOT has_sequence_privilege(current_user,$1,'UPDATE') AS ok",[identitySequence])).rows[0];if(q?.ok!==true)fail('audit sequence privileges');}
 }
 return true;
}
const administrationRequestsReadiness=(pool,enabled,local=false)=>verify(pool,enabled,local,'Administration request archive',administration);
const portfolioSelectionReadiness=(pool,enabled,local=false)=>verify(pool,enabled,local,'Portfolio evidence choices',portfolio,{sequence:true});
// The startup grant check uses the same readonly owner boundary required by
// the automatic attendance tick. The runtime may SELECT but not modify it.
const examControlReadiness=(pool,enabled,local=false)=>verify(pool,enabled,local,'Exam control',examControl);
const resultsAnalysisReadiness=(pool,enabled,local=false)=>verify(pool,enabled,local,'Results analysis',resultsAnalysis);
const teacherAssessmentReadiness=(pool,enabled,local=false)=>verify(pool,enabled,local,'Teacher assessment',teacherAssessment);
const remedialEvidenceReadiness=(pool,enabled,local=false)=>verify(pool,enabled,local,'Remedial evidence',remedialEvidence);
module.exports={remedialEvidenceReadiness,teacherAssessmentReadiness,resultsAnalysisReadiness,administrationRequestsReadiness,portfolioSelectionReadiness,examControlReadiness};
