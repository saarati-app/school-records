'use strict';
const policy=require('./sequential-policy.cjs'),{createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x).digest('hex'),fail=(status,message)=>{throw Object.assign(Error(message),{status})};
 // Lazy reconciliation runs only for an authenticated manager's own issued
 // records or the cover teacher's own tasks. No bulk migration or historical
 // approved PDF rewrite; failed archival leaves the original unchanged.
async function reconcileWaiting(c,a,onlyId=null,bounds=null){
  if(!['manager','teacher'].includes(a.role))return;
  const candidates=(await c.query("SELECT id,version,state FROM hani_sign_records WHERE school=$1 AND ($4::text IS NULL OR id=$4) AND ($5::text IS NULL OR state->'waitingDuty'->>'date'>=$5) AND ($6::text IS NULL OR state->'waitingDuty'->>'date'<=$6) AND state->'waitingDuty'->>'schema'='1' AND NOT(state->'waitingDuty'?'completion') AND (state->'approval'='null'::jsonb OR NOT(state?'approval')) AND NOT(state?'cancelled') AND state->'history'='[]'::jsonb AND state->'slots'->0->>'signedBy'=state->'waitingDuty'->>'cover' AND state->'slots'->0->>'method' IN ('remote','in-person') AND EXISTS(SELECT 1 FROM hani_sign_audit a WHERE a.record=hani_sign_records.id AND a.school=hani_sign_records.school AND a.actor=state->'waitingDuty'->>'cover' AND a.action='sign' AND a.version<=hani_sign_records.version) AND NOT EXISTS(SELECT 1 FROM hani_sign_pdf_archive p WHERE p.record=hani_sign_records.id) AND state->'slots'->0->'ink' IS NOT NULL AND state->'slots'->0->'ink'<>'null'::jsonb AND (($2='manager' AND state->'waitingDuty'->>'assignedBy'=$3) OR ($2='teacher' AND state->'waitingDuty'->>'cover'=$3)) ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED",[a.school,a.role,a.id,onlyId,bounds?.from??null,bounds?.to??null])).rows;
  for(const {id,version,state:r} of candidates){
   if(r.version!==version)continue;
   const n=policy.completeLegacyWaiting(r);if(!n)continue;
   // An existing archived version, previous approval history or missing
   // genuine sign audit is ambiguous. Never infer or fabricate a signature.
   const evidence=(await c.query("SELECT actor,version FROM hani_sign_audit WHERE record=$1 AND school=$2 AND action='sign' ORDER BY version",[id,a.school])).rows;
   const signed=r.slots.filter(x=>x.ink);let prior=0,valid=true;for(const slot of signed){const event=evidence.find(e=>e.actor===slot.signedBy&&Number(e.version)>prior&&Number(e.version)<=version);if(!event){valid=false;break}prior=Number(event.version)}
   if(!valid||(await c.query("SELECT 1 FROM hani_sign_pdf_archive WHERE record=$1 LIMIT 1",[id])).rowCount)continue;
   n.version=version+1;
   await c.query('SAVEPOINT waiting_reconcile');
   try{
    const bytes=await require('./sequential-pdf.cjs').exportApproved(n);
    const update=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[n.version,JSON.stringify(n),id,a.school,version]);
    if(update.rowCount!==1)fail(409,'Revision conflict');
    await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,n.version,n.approval.digest,sha(bytes),bytes]);
    await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,'complete-legacy-waiting-signature',n.version]);
    await c.query('RELEASE SAVEPOINT waiting_reconcile');
   }catch(e){await c.query('ROLLBACK TO SAVEPOINT waiting_reconcile');await c.query('RELEASE SAVEPOINT waiting_reconcile');}
  }
 }

module.exports={reconcileWaiting};
