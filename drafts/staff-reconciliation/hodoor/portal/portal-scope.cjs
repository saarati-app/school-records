'use strict';
// Candidate integration into the existing school account/session model.
// This build deliberately accepts ONLY synthetic school accounts; production
// integration requires the approved Saudi data location and separate review.
const crypto=require('node:crypto'),core=require('../server/reconcile.cjs'),reports=require('../server/reports.cjs');
const key=(...p)=>crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex');
const deny=(status,msg)=>{throw Object.assign(Error(msg),{status})};
async function storeFor(c,{school,teacher,from,to}){
   const q=await c.query('SELECT r.record_key,r.source_type,r.payload FROM hani_hodoor_v2_current x JOIN hani_hodoor_v2_revision r ON r.school=x.school AND r.record_key=x.record_key AND r.source_version=x.source_version WHERE x.school=$1 AND r.teacher=$2 AND r.day BETWEEN $3 AND $4 ORDER BY r.day,r.source_type',[school,teacher,from,to]);
   const st=core.newStore();
   for(const row of q.rows){
    const p=row.payload;if(p.teacher!==teacher)deny(409,'Source scope mismatch');
    const expected=row.source_type==='attendance'?key('attendance',teacher,p.day):row.source_type==='permission'?key('permission',teacher,p.requestId,p.day):null;
    if(expected!==row.record_key)deny(409,'Source reference mismatch');
    (row.source_type==='attendance'?st.observations:st.permissions).set(row.record_key,p)
   }
   const review=await c.query('SELECT event_key,source_version,decision,evidence_ref FROM hani_hodoor_v2_review WHERE school=$1 AND teacher=$2 AND day BETWEEN $3 AND $4 ORDER BY reviewed_at',[school,teacher,from,to]);
   for(const x of review.rows)st.review.set(x.event_key,{sourceVersion:x.source_version,decision:x.decision,evidence:x.evidence_ref,evidenceRef:x.evidence_ref});
 const manual=await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'hodoorIncident'->>'teacher'=$2 AND state->'hodoorIncident'->>'day' BETWEEN $3 AND $4 AND state->'hodoorIncident'->>'manualObservation'='true' AND NOT(state?'cancelled') ORDER BY id LIMIT 5001",[school,teacher,from,to]);if(manual.rowCount>5000)deny(413,'Narrow observation period');
 for(const {state:r} of manual.rows){const x=require('../server/incident-contract.cjs').shape(r);if(x.teacher!==teacher||x.manager!==require('../server/deployment-scope.cjs').configuration().manager||r.school!==school||r.approval&&!require('../../../../server-development/sequential-policy.cjs').verify(r))deny(409,'Observation scope mismatch');st.manualObservations.push({teacher,day:x.day,from:x.from,to:x.to,manager:x.manager,issued:!!r.slots[0]?.ink});}
 return st;
}
function openSynthetic(pool,{contextFor}){
 if(typeof contextFor!=='function')throw Error('Trusted schedule/calendar provider required');
 async function personal(session,{teacher,scope,transaction,candidateSink,stageSink,managerSelf=false}={}){
  if(!session||typeof session.id!=='string')deny(401,'Unauthorized');
  if(candidateSink&&!transaction)deny(400,'Draft creation requires existing write transaction');
  const c=transaction||await pool.connect();try{
   if(!transaction)await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const res=await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active = true',[session.id]);if(res.rowCount!==1)deny(401,'Unauthorized');
   const actor=res.rows[0],deployment=require('../server/deployment-scope.cjs'),cfg=deployment.configuration();
   if(cfg.mode==='approved-coded'){if(actor.school!==cfg.school||actor.role==='manager'&&actor.id!==cfg.manager)deny(403,'Hodoor school scope mismatch');await deployment.verify(c,actor.school,cfg)}
   else if(actor.school!=='hani-acceptance-synthetic'&&!/^synthetic-[a-z0-9-]+$/.test(actor.school))deny(503,'Synthetic preview only');
   if(!['manager','teacher'].includes(actor.role))deny(403,'Forbidden');
   if(actor.role==='teacher'){if(teacher!==undefined&&teacher!==actor.id)deny(403,'Forbidden');teacher=actor.id}
   if(typeof teacher!=='string')deny(400,'Select a teacher');
   let mapped;if(managerSelf){if(cfg.mode!=='approved-coded'||actor.role!=='manager'||teacher!==actor.id||actor.id!==cfg.manager||candidateSink||stageSink)deny(403,'Manager self monitoring is read-only');mapped=await c.query("SELECT a.id FROM hani_sign_accounts a JOIN hani_hodoor_v2_binding b ON b.school=a.school AND b.teacher=a.id WHERE a.id=$1 AND a.school=$2 AND a.role='manager' AND a.active=true",[teacher,actor.school]);}else mapped=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true",[teacher,actor.school]);if(mapped.rowCount!==1)deny(403,'Staff unavailable');
   // Scope provided by verified server session, never supplied by request body.
   if(!scope||!scope.termFrom||!scope.termTo||!scope.financialYear)deny(409,'Approved term required');
   const from=core.day(scope.termFrom),to=core.day(scope.termTo),year=String(scope.financialYear);if(from>to||!/^20\d{2}$/.test(year))deny(400,'Invalid academic scope');
   const min=from<year+'-01-01'?from:year+'-01-01',max=to>year+'-12-31'?to:year+'-12-31';
   const st=await storeFor(c,{school:actor.school,teacher,from:min,to:max});
   if(actor.role==='teacher')st.manualObservations=st.manualObservations.filter(x=>x.issued);
   if(managerSelf)st.review.clear(); // Never interpret personal monitoring as a self-approved decision.
   const context=await contextFor(c,{school:actor.school,teacher,from:min,to:max});if(!context?.schedule||!context?.calendar)deny(409,'Approved school context unavailable');
   const result=reports.view(st,context,{actor,teacher,termFrom:from,termTo:to,financialYear:year,portalEvidence:context.portalEvidence||[]});
   // No roster, government identifier, internal request keys or raw payload to teachers.
   const redact=({id,...x})=>({...x,مرجع:x.مرجع?.length?['مرجع موجود']:[]});
   const data={...result,absenceReport:result.absenceReport.map(redact),timeReport:result.timeReport.map(d=>({...d,incidents:d.incidents.map(redact)}))};
   delete data.teacher;
   if(managerSelf){
    const observed=core.events(st,context).filter(e=>['late','early','midday'].includes(e.type)&&Number.isInteger(e.minutes)&&e.minutes>0);
    const term=observed.filter(e=>e.day>=from&&e.day<=to),annual=observed.filter(e=>e.day.startsWith(year+'-'));
    const sum=events=>events.reduce((n,e)=>n+e.minutes,0);
    data.monitoringOnly=true;data.counts={...data.counts,observedMinutes:sum(term),unreferencedMinutes:sum(term.filter(e=>e.red))};
    data.financial={year,observedMinutes:sum(annual),unreferencedMinutes:sum(annual.filter(e=>e.red))};
    data.absenceReport=data.absenceReport.map(e=>({...e,learningPortal:e.learningPortalState==='not-reported'?'لا توجد إفادة مسجلة':e.learningPortal,قرار_المدير:'متابعة شخصية فقط'}));
    data.note='متابعة شخصية لمدير المدرسة؛ لا مساءلة أو اعتماد ذاتي أو تنبيه أو حسم.';
   }else if(actor.role==='manager'&&actor.school===cfg.school){
    const ambiguous=[],actual=core.events(st,context),clarifications=cfg.mode==='approved-coded'?require('../server/checkout-clarification.cjs').candidates(st,context,new Date(),ambiguous):[],events=[...actual,...clarifications];
    const candidates=require('../server/proposals.cjs').propose(actor,{id:teacher,school:actor.school,role:'teacher',label:scope.teacherLabel,schoolLabel:scope.schoolLabel},
      [...reports.pendingIncidents(actual,result),...clarifications],result.term);
    if(candidateSink)return candidateSink({actor,teacher,candidates,events,scope});
    const candidateIds=candidates.filter(x=>x.partial).map(x=>x.id),savedDrafts=candidateIds.length?(await c.query("SELECT id,state FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[])",[actor.school,candidateIds])).rows:[],savedById=new Map(savedDrafts.map(x=>[x.id,x.state]));
    data.proposals=candidates.map(x=>{const r=savedById.get(x.id),current=r&&r.hodoorIncident?.sourceVersion===x.version&&!r.cancelled;return {body:x.body,partial:x.partial,...(!x.partial?{day:x.day}:{}),...(x.partial?{id:x.id,version:x.version,canAcceptDocumented:x.canAcceptDocumented,clarification:x.clarification===true,...(r?{recordId:r.id,recordState:current?(r.approval?'معتمدة':r.slots[0]?.ink?'قيد التوقيع':'مسودة تنتظر توقيع المدير'):'تغير المصدر؛ مراجعة مطلوبة',needsReview:!current}:{})}:{})};});
    data.checkoutReview=[...new Map(ambiguous.filter(x=>x.day>=from&&x.day<=to).map(x=>[x.day,{day:x.day,count:x.count,reason:x.reason}])).values()];
    data.stages=result.financial.informationalDraftStages.map(x=>x.hours);
    const current=require('../server/thresholds.cjs').plan(core.events(st,context),teacher,year);
    const saved=(await c.query('SELECT threshold_hours,state,source_digest,crossed_day::text,crossed_minutes FROM hani_hodoor_v2_draft_stage WHERE school=$1 AND teacher=$2 AND financial_year=$3 ORDER BY threshold_hours',[actor.school,teacher,Number(year)])).rows;
    const now=new Map(current.stages.map(x=>[x.hours,x]));
    const notice=require('../server/notice-contract.cjs');
    const ids=saved.filter(x=>x.threshold_hours<7).map(x=>notice.idFor(teacher,year,x.threshold_hours,actor.school));
    const documents=ids.length?(await c.query('SELECT id,state FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[])',[actor.school,ids])).rows:[];
    const records=new Map(documents.map(x=>[x.id,x.state]));
    data.stageDrafts=saved.map(x=>{
     const state=now.get(x.threshold_hours)?.digest!==x.source_digest?'needs-review':x.state;
     const r=records.get(notice.idFor(teacher,year,x.threshold_hours,actor.school));
     const n=r?.hodoorNotice;
     const action=r&&n?.manager===actor.id&&n.digest===x.source_digest&&state!=='needs-review'?{recordId:r.id,progress:r.approval?'مكتمل':r.slots[0]?.ink?'بانتظار اطلاع المعلم':'ينتظر توقيع المدير'}:{};
     return {hours:x.threshold_hours,state,day:x.crossed_day,minutes:x.crossed_minutes,label:require('../server/thresholds.cjs').label(x.threshold_hours),...action};
    });
    if(stageSink){if(!transaction)deny(400,'Stage PDF requires existing read transaction');return stageSink({current,saved,teacherLabel:scope.teacherLabel,year})}
   }
   delete data.financial.informationalDraftStages;
   if(!transaction)await c.query('COMMIT');return data
  }catch(e){if(!transaction)await c.query('ROLLBACK');throw e}finally{if(!transaction)c.release()}
 }
 return {personal}
}
module.exports={openSynthetic,storeFor};
