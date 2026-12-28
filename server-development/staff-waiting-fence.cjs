'use strict';
// Exact authoritative content fence for manager-only redacted term waiting
// previews. No new DB tables, writes, identities or archive bytes leave SQL.
// Row xmin adds a conservative generation fence for edits even when content
// is changed and then restored. Include actual immutable PDF byte SHA, not
// merely metadata. Optional feature tables add to the fence when installed.
// This deliberately over-invalidates unrelated staff changes, never guesses.
const {createHash}=require('node:crypto');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sourcePredicate="(r.id LIKE 'waiting-%' OR r.id LIKE 'absence-%' OR r.state ? 'waitingDuty' OR r.state ? 'waitingReissue' OR r.state ? 'accountability' OR r.state ? 'formalCancellation')";
const required=['hani_sign_accounts','hani_sign_records','hani_sign_pdf_archive','hani_sign_audit','hani_staff_ledger','hani_student_days','hani_legacy_stage','hani_staff_account_bindings','hani_academic_terms'];
const optional=['hani_staff_evidence','hani_school_calendar_events','hani_school_authority_grants','hani_authority_reviews','hani_academic_object_scope','hani_manager_identity','hani_class_timetable','hani_sign_receipts'];
function aggregate(source,where,expression){return "(SELECT encode(sha256(convert_to(COALESCE(string_agg(rowhash,',' ORDER BY rowhash),''),'UTF8')),'hex') FROM (SELECT encode(sha256(convert_to("+expression+",'UTF8')),'hex') AS rowhash FROM "+source+" WHERE "+where+") x)";}
const rowExpr="jsonb_build_array(r.xmin::text,to_jsonb(r))::text";
async function exactFence(c,a,scope){
 if(a.role!=='manager'||!scope)return null;
 await c.query("SET LOCAL statement_timeout='1800ms'");
 require('./academic-terms.cjs').checkDates(scope,scope.from,scope.to);const term=(await c.query('SELECT revision,from_day::text AS "from",to_day::text AS "to" FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=$3',[a.school,scope.academicYear,scope.semester])).rows[0];if(!term||term.revision!==scope.revision||term.from!==scope.from||term.to!==scope.to)throw Object.assign(Error('تغيرت حدود الفصل الدراسي؛ أعد فتح السجل.'),{status:409});
 const presence=await c.query("SELECT name,to_regclass(name) IS NOT NULL AS ready FROM unnest($1::text[]) AS q(name)",[[...required,...optional]]);
 const present=new Set(presence.rows.filter(x=>x.ready).map(x=>x.name));if(required.some(t=>!present.has(t)))return null;
 const fields=[
  aggregate('hani_sign_accounts r','r.school=$1',rowExpr),
  aggregate('hani_sign_records r','r.school=$1 AND '+sourcePredicate,rowExpr),
  aggregate('hani_sign_pdf_archive p JOIN hani_sign_records r ON r.id=p.record','r.school=$1 AND '+sourcePredicate,"jsonb_build_array(p.xmin::text,p.record,p.version,p.approval_digest,p.byte_digest,encode(sha256(p.pdf),'hex'),p.created_at)::text"),
  aggregate('hani_sign_audit p JOIN hani_sign_records r ON r.id=p.record','r.school=$1 AND p.school=$1 AND '+sourcePredicate,"jsonb_build_array(p.xmin::text,to_jsonb(p))::text"),
  aggregate('hani_staff_ledger r','r.school=$1',rowExpr),
  aggregate('hani_student_days r','r.school=$1 AND r.day BETWEEN $2::date AND $3::date',rowExpr),
  aggregate('hani_legacy_stage r','r.school=$1',rowExpr),
  aggregate('hani_staff_account_bindings r','r.school=$1',rowExpr),
  aggregate('hani_academic_terms r','r.school=$1',rowExpr)
 ];
 for(const name of optional){if(!present.has(name)){fields.push("NULL::text");continue;}if(name==='hani_sign_receipts')fields.push(aggregate('hani_sign_receipts p JOIN hani_sign_records r ON r.id=p.record','r.school=$1 AND '+sourcePredicate,"jsonb_build_array(p.xmin::text,to_jsonb(p))::text"));else fields.push(aggregate(name+' r','r.school=$1',rowExpr));}
 // Recovery can perform legitimate historical transitions on an ordinary
 // archive read. Never bypass it with a cached derivative.
 const rows=(await c.query("SELECT EXISTS(SELECT 1 FROM hani_sign_records r WHERE r.school=$1 AND r.state->'waitingDuty'->>'schema'='1' AND NOT(r.state->'waitingDuty'?'completion') AND NOT(r.state?'cancelled') AND r.state->'waitingDuty'->>'assignedBy'=$4 AND r.state->'waitingDuty'->>'date' BETWEEN $2::text AND $3::text AND r.state->'slots'->0->'ink' IS NOT NULL AND r.state->'slots'->0->'ink'<>'null'::jsonb) AS legacy,COALESCE((SELECT jsonb_agg(jsonb_build_array(r.id,l.event_key)) FROM hani_sign_records r JOIN hani_staff_ledger l ON l.school=r.school AND l.kind='absence' AND l.teacher=r.state->'accountability'->>'teacher' AND l.from_day::text=r.state->'accountability'->>'from' AND l.to_day::text=r.state->'accountability'->>'to' WHERE r.school=$1 AND r.state->>'simpleCancellation'='true' AND r.state->>'withdrawnAccountabilityOnly'='true' AND r.state->'cancelled'->>'source'='staff-absence-withdrawal' AND r.state->'cancelled'->>'by'=$4 AND l.from_day>=$2::date AND l.to_day<=$3::date),'[]'::jsonb) AS unresolved,jsonb_build_array("+fields.join(',')+") AS source",[a.school,scope.from,scope.to,a.id])).rows[0];
 if(!rows||rows.legacy||(rows.unresolved||[]).some(([id,key])=>id==='absence-'+createHash('sha256').update(JSON.stringify([a.school,key])).digest('hex')))return null;
 if((await require('./staff-absence-withdrawal.cjs').orphanCandidates(c,a,scope)).length)return null;
 return digest([scope.academicYear,scope.semester,scope.from,scope.to,scope.revision,rows.source]);
}
module.exports={exactFence};
