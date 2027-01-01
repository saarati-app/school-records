'use strict';
// Synthetic-only bridge to the established hani_sign_records table.
// Candidate and source version must be re-derived inside the import/school lock.
const contract=require('./incident-contract.cjs');
const {storeFor}=require('../portal/portal-scope.cjs');
const policy=require('../../../../server-development/sequential-policy.cjs');
const core=require('./reconcile.cjs');
const academic=require('../../../../server-development/academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
async function lock(c,school){
 await require('./deployment-scope.cjs').verify(c,school,undefined,{lock:true});
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),194822)',[school]);
}
async function materialize(c,{actor,candidate,events,scope,id,version,automatic=false}){
 if(actor.role!=='manager'||!require('./deployment-scope.cjs').knownSchool(actor.school)||!candidate||!candidate.partial||candidate.id!==id||candidate.version!==version||!hex(version))fail(409,'Current reviewed partial incident required');
 const record=candidate.record,x=contract.shape(record);
 if(record.slots.some(s=>s.ink)||record.approval)fail(409,'Unsigned draft only');
 await academic.tagNewRecord(c,actor,record,scope);
 const prior=await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'hodoorIncident'->>'teacher'=$2 AND state->'hodoorIncident'->>'day'=$3 AND state->'hodoorIncident'->>'type'=$4 FOR UPDATE",[actor.school,x.teacher,x.day,x.type]);
 const matching=prior.rows.map(row=>row.state).find(r=>r.id===id);
 if(matching){
  const old=contract.shape(matching);if(old.sourceVersion!==version||old.manager!==actor.id||matching.cancelled){if(automatic)return {stale:true,id:matching.id};fail(409,'Source changed; review the existing draft');}
  if(matching.approval&&!policy.verify(matching))fail(409,'Approval integrity conflict');
  return {id:matching.id,created:false};
 }
 // A changed interval has a different event key; do not silently spawn a second
 // inquiry while the older record for that same event type is stale.
 if(prior.rows.some(({state:r})=>{const old=contract.shape(r);return !events.some(e=>e.key===old.eventKey&&e.sourceVersion===old.sourceVersion)})){if(automatic)return {stale:true};fail(409,'Earlier incident changed; manager review required');}
 await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[record.id,record.school,record.version,JSON.stringify(record)]);
 await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[record.id,actor.school,actor.id,'create',record.version]);
 return {id:record.id,created:true};
}
// Explicit director acceptance of a verified reference; existing inquiries
// must use the original signing workflow, not this shortcut.
async function acceptDocumented(c,{actor,candidate,events,id,version}){
 if(actor.role!=='manager'||!require('./deployment-scope.cjs').knownSchool(actor.school)||!candidate?.partial||candidate.id!==id||candidate.version!==version||!hex(version))fail(409,'Current documented incident required');
 const x=contract.shape(candidate.record),event=events.find(e=>e.key===x.eventKey&&e.sourceVersion===version);
 if(!require('./proposals.cjs').canAcceptDocumented(event))fail(409,'Complete verified reference required');
 const prior=await c.query("SELECT id FROM hani_sign_records WHERE school=$1 AND state->'hodoorIncident'->>'teacher'=$2 AND state->'hodoorIncident'->>'day'=$3 AND state->'hodoorIncident'->>'type'=$4 FOR UPDATE",[actor.school,x.teacher,x.day,x.type]);
 if(prior.rowCount)fail(409,'Existing inquiry must be reviewed in its signing workflow');
 // Source version fingerprints the exact approved intervals and references;
 // retain a reproducible evidence pointer, with no untrusted text or identity.
 await c.query("INSERT INTO hani_hodoor_v2_review(school,teacher,day,event_key,source_version,decision,evidence_ref,reviewed_by) VALUES($1,$2,$3,$4,$5,'accepted',$6,$7)",[actor.school,x.teacher,x.day,x.eventKey,version,'documented-'+version,actor.id]);
 await require('./thresholds.cjs').refresh(c,actor.school,x.teacher,x.day.slice(0,4),actor);
 return {accepted:true};
}
async function autoMaterialize(c,actor,{teachers,from,to}){
 const deployment=require('./deployment-scope.cjs'),cfg=deployment.configuration(),summary={created:0,existing:0,needsReview:0,absenceReviewNeeded:0},stale=new Set();
 if(cfg.mode!=='approved-coded'||actor.id!==cfg.manager||actor.role!=='manager'||actor.school!==cfg.school)return summary;
 const ready=(await c.query("SELECT to_regclass('public.hani_academic_terms') IS NOT NULL AS ready")).rows[0]?.ready;if(!ready){summary.noReviewedTerm=true;return summary;}
 const terms=(await c.query(`SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to",revision FROM hani_academic_terms WHERE school=$1 AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND from_day<=$3 AND to_day>=$2 ORDER BY from_day`,[actor.school,from,to])).rows;
 if(!terms.length){summary.noReviewedTerm=true;return summary;}
 const projection=require('./v590.cjs'),roster=await projection.roster(c,actor),schoolLabel=await require('./document-context.cjs').schoolFor(c,actor.school),checkout=require('./checkout-clarification.cjs');
 for(const p of roster.filter(p=>teachers.includes(p.id))){
  const st=await storeFor(c,{school:actor.school,teacher:p.id,from,to}),ctx=await projection.contextFor(c,{school:actor.school,teacher:p.id,from,to}),ambiguous=[],events=[...core.events(st,ctx),...checkout.candidates(st,ctx,new Date(),ambiguous)];summary.needsReview+=new Set(ambiguous.map(e=>e.day)).size;
  const pending=(await c.query("SELECT id,state FROM hani_sign_records WHERE school=$1 AND state->'hodoorIncident'->>'teacher'=$2 AND state->'hodoorIncident'->>'day' BETWEEN $3 AND $4 AND jsonb_typeof(state->'approval') IS DISTINCT FROM 'object' AND NOT(state?'cancelled')",[actor.school,p.id,from,to])).rows;for(const {id,state} of pending){const x=contract.shape(state);if(!events.some(e=>e.key===x.eventKey&&e.sourceVersion===x.sourceVersion))stale.add(id);}
  for(const term of terms){const start=from>term.from?from:term.from,end=to<term.to?to:term.to;const current=events.filter(e=>e.day>=start&&e.day<=end&&e.needsReview&&terms.filter(t=>e.day>=t.from&&e.day<=t.to).length===1);
   summary.absenceReviewNeeded+=current.filter(e=>e.type==='absence'&&e.red).length; // Full-day absence/ waiting assignment remains the existing reviewed workflow.
   const eligible=current.filter(e=>e.type==='permission-checkout'||(e.type==='late'||['early','midday'].includes(e.type)&&ctx.schedule[e.day]&&checkout.ended(e.day,core.time(ctx.schedule[e.day].to)))&&!require('./proposals.cjs').canAcceptDocumented(e));
   const drafts=require('./proposals.cjs').propose(actor,{id:p.id,school:actor.school,role:'teacher',label:p.label,schoolLabel},eligible,{from:start,to:end});
   for(const candidate of drafts){const r=await materialize(c,{actor,candidate,events,scope:{...term,semester:Number(term.semester)},id:candidate.id,version:candidate.version,automatic:true});if(r.created)summary.created++;else if(r.stale){if(r.id)stale.add(r.id);else summary.needsReview++;}else summary.existing++;}
  }
 }
 summary.needsReview+=stale.size;return summary;
}
async function currentSource(c,a,r){
 const x=contract.shape(r);
 if(a.school!==r.school||!r.slots.some(s=>s.account===a.id&&s.role===a.role))fail(403,'Assigned signer only');
 const st=await storeFor(c,{school:a.school,teacher:x.teacher,from:x.day,to:x.day});
 const ctx=await require('./v590.cjs').contextFor(c,{school:a.school,teacher:x.teacher,from:x.day,to:x.day});
 const source=x.type==='permission-checkout'?require('./checkout-clarification.cjs').candidates(st,ctx):core.events(st,ctx);const event=source.find(e=>e.key===x.eventKey&&e.sourceVersion===x.sourceVersion);
 if(!event||!event.needsReview)fail(409,'Incident source or decision changed; refresh and review');
 return event;
}
async function assertCurrent(c,a,r){await lock(c,a.school);return currentSource(c,a,r);}
async function recordDecision(c,a,r){
 const x=contract.shape(r);if(!policy.verify(r)||a.role!=='manager'||a.id!==x.manager)fail(403,'Verified director decision required');
 // A closed clarification is archived but is never an excuse or minutes decision.
 if(x.type==='permission-checkout')return;
 // Source was checked before signing/approving under the same transaction lock.
 await c.query('INSERT INTO hani_hodoor_v2_review(school,teacher,day,event_key,source_version,decision,evidence_ref,reviewed_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[a.school,x.teacher,x.day,x.eventKey,x.sourceVersion,x.excuseAccepted?'accepted':'rejected',r.id,a.id]);
 await require('./thresholds.cjs').refresh(c,a.school,x.teacher,x.day.slice(0,4),a);
}
module.exports={lock,materialize,acceptDocumented,autoMaterialize,currentSource,assertCurrent,recordDecision};
