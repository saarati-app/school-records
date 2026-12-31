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
 const db=await c.query("SELECT current_database() AS name");
 if(school!=='hani-acceptance-synthetic'||db.rows[0]?.name!=='hani_acceptance')fail(403,'Synthetic database required');
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),194822)',[school]);
}
async function materialize(c,{actor,candidate,events,scope,id,version}){
 if(actor.role!=='manager'||actor.school!=='hani-acceptance-synthetic'||!candidate||!candidate.partial||candidate.id!==id||candidate.version!==version||!hex(version))fail(409,'Current reviewed partial incident required');
 const record=candidate.record,x=contract.shape(record);
 if(record.slots.some(s=>s.ink)||record.approval)fail(409,'Unsigned draft only');
 await academic.tagNewRecord(c,actor,record,scope);
 const prior=await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'hodoorIncident'->>'teacher'=$2 AND state->'hodoorIncident'->>'day'=$3 AND state->'hodoorIncident'->>'type'=$4 FOR UPDATE",[actor.school,x.teacher,x.day,x.type]);
 const matching=prior.rows.map(row=>row.state).find(r=>r.id===id);
 if(matching){
  const old=contract.shape(matching);if(old.sourceVersion!==version||old.manager!==actor.id||matching.cancelled)fail(409,'Source changed; review the existing draft');
  if(matching.approval&&!policy.verify(matching))fail(409,'Approval integrity conflict');
  return {id:matching.id,created:false};
 }
 // A changed interval has a different event key; do not silently spawn a second
 // inquiry while the older record for that same event type is stale.
 if(prior.rows.some(({state:r})=>{const old=contract.shape(r);return !events.some(e=>e.key===old.eventKey&&e.sourceVersion===old.sourceVersion)}))fail(409,'Earlier incident changed; manager review required');
 await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[record.id,record.school,record.version,JSON.stringify(record)]);
 await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[record.id,actor.school,actor.id,'create',record.version]);
 return {id:record.id,created:true};
}
// Explicit director acceptance of a verified reference; existing inquiries
// must use the original signing workflow, not this shortcut.
async function acceptDocumented(c,{actor,candidate,events,id,version}){
 if(actor.role!=='manager'||actor.school!=='hani-acceptance-synthetic'||!candidate?.partial||candidate.id!==id||candidate.version!==version||!hex(version))fail(409,'Current documented incident required');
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
async function assertCurrent(c,a,r){
 const x=contract.shape(r);
 if(a.school!==r.school||!r.slots.some(s=>s.account===a.id&&s.role===a.role))fail(403,'Assigned signer only');
 await lock(c,a.school);
 const st=await storeFor(c,{school:a.school,teacher:x.teacher,from:x.day,to:x.day});
 const ctx=await require('./v590.cjs').contextFor(c,{school:a.school,teacher:x.teacher,from:x.day,to:x.day});
 const event=core.events(st,ctx).find(e=>e.key===x.eventKey&&e.sourceVersion===x.sourceVersion);
 if(!event||!event.needsReview)fail(409,'Incident source or decision changed; refresh and review');
 return event;
}
async function recordDecision(c,a,r){
 const x=contract.shape(r);if(!policy.verify(r)||a.role!=='manager'||a.id!==x.manager)fail(403,'Verified director decision required');
 // Source was checked before signing/approving under the same transaction lock.
 await c.query('INSERT INTO hani_hodoor_v2_review(school,teacher,day,event_key,source_version,decision,evidence_ref,reviewed_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[a.school,x.teacher,x.day,x.eventKey,x.sourceVersion,x.excuseAccepted?'accepted':'rejected',r.id,a.id]);
 await require('./thresholds.cjs').refresh(c,a.school,x.teacher,x.day.slice(0,4),a);
}
module.exports={lock,materialize,acceptDocumented,assertCurrent,recordDecision};
