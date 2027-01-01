'use strict';
const {project}=require('./school-projection.cjs');
const {openSynthetic}=require('../portal/portal-scope.cjs');
const academic=require('../../../../server-development/academic-terms.cjs');
const deployment=require('./deployment-scope.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};

// Read only approved V5 revisions, never the editable preparation draft.
async function contextFor(c,{school,teacher,from,to}) {
 const versions=await c.query(`SELECT DISTINCT payload->'v5ApprovedTimetableReference' AS approval
 FROM (SELECT payload FROM hani_legacy_stage WHERE school=$1
 UNION ALL SELECT payload FROM hani_legacy_stage_history WHERE school=$1) v
 WHERE payload->'v5ApprovedTimetableReference'->>'effective'<=$2`,[school,to]);
 const calendar=await c.query(`SELECT from_day::text,to_day::text,state,day_mode,kind,nonworking
 FROM hani_school_calendar_events WHERE school=$1 AND state='active'
 AND from_day<=$3::date AND to_day>=$2::date`,[school,from,to]);
 const result={schedule:{},calendar:{},issues:[]};
 for(let y=Number(from.slice(0,4));y<=Number(to.slice(0,4));y++){
  const part=project({from:from>y+'-01-01'?from:y+'-01-01',to:to<y+'-12-31'?to:y+'-12-31',
   approvals:versions.rows.map(x=>x.approval),calendarRows:calendar.rows});
  Object.assign(result.schedule,part.schedule);
  Object.assign(result.calendar,part.calendar);
  result.issues.push(...part.issues);
 }
 // Existing official absence ledger and approved substitute attendance are read-only.
 // Referencing a recorded absence prevents duplicate inquiries; it does not decide excuse status.
 const ledger=await c.query(`SELECT event_key,from_day::text,to_day::text
 FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence'
 AND from_day<=$4::date AND to_day>=$3::date ORDER BY event_key LIMIT 5001`,[school,teacher,from,to]);
 if(ledger.rows.length>5000)fail(409,'Narrow ledger period');
 const papers=await c.query(`SELECT state FROM hani_sign_records WHERE school=$1
 AND id LIKE 'paper-attendance-%' AND state->'paperAttendance'->>'teacher'=$2
 AND state->'paperAttendance'->>'date' BETWEEN $3 AND $4 AND NOT(state?'cancelled')
 ORDER BY id LIMIT 5001`,[school,teacher,from,to]);
 if(papers.rows.length>5000)fail(409,'Narrow substitute attendance period');
 const evidence=await c.query(`SELECT id,source_type,from_day::text,to_day::text
 FROM hani_staff_evidence WHERE school=$1 AND teacher=$2 AND state='reviewed'
 AND from_day<=$4::date AND to_day>=$3::date
 AND ((source_type='fares' AND details->>'externalState'='approved') OR source_type IN ('manual','paper'))
 ORDER BY id LIMIT 5001`,[school,teacher,from,to]);
 if(evidence.rows.length>5000)fail(409,'Narrow evidence period');
 result.schoolReferences=[];
 for(const row of ledger.rows){
  const start=row.from_day>from?row.from_day:from,end=row.to_day<to?row.to_day:to;
  for(let d=Date.parse(start);d<=Date.parse(end);d+=86400000)
   result.schoolReferences.push({referenceId:row.event_key,teacher,day:new Date(d).toISOString().slice(0,10),type:'absence'});
 }
 const policy=require('../../../../server-development/sequential-policy.cjs');
 for(const {state:r} of papers.rows){
  const p=r?.paperAttendance;
  if(!r||r.school!==school||r.cancelled||p?.teacher!==teacher||p.schema!==1||!p.arrival||!p.departure||!r.approval||!policy.verify(r))continue;
  for(const type of ['absence','unrecorded'])result.schoolReferences.push({referenceId:r.id,teacher,day:p.date,type});
 }
 for(const e of evidence.rows){
  const start=e.from_day>from?e.from_day:from,end=e.to_day<to?e.to_day:to;
  for(let d=Date.parse(start);d<=Date.parse(end);d+=86400000){
   const day=new Date(d).toISOString().slice(0,10);
   for(const type of (e.source_type==='paper'?['unrecorded','absence']:['absence','leave'])){
    result.schoolReferences.push({referenceId:e.id,teacher,day,type});
   }
  }
 }
 // Latest declaration is separate from the final excuse decision. Only the
 // manager's verified statement changes red to documented.
 const portal=await c.query(`SELECT DISTINCT ON (day) day::text,status,evidence_ref,revision
 FROM hani_hodoor_v2_portal WHERE school=$1 AND teacher=$2
 AND day BETWEEN $3::date AND $4::date ORDER BY day,revision DESC`,[school,teacher,from,to]);
 result.portalEvidence=portal.rows.map(x=>({teacher,day:x.day,status:x.status,reviewedReference:x.evidence_ref,revision:x.revision}));
 return result;
}
async function roster(c,actor){
 const q=await c.query(`SELECT a.id, p->>'name' AS label
 FROM hani_sign_accounts a JOIN hani_staff_account_bindings b ON b.school=a.school AND b.account=a.id
 JOIN hani_legacy_stage s ON s.school=a.school
 CROSS JOIN LATERAL jsonb_array_elements(s.payload->'staff') p
 WHERE a.school=$1 AND a.active=true AND a.role='teacher' AND b.source_staff_id=p->>'id'
 AND ($2::text IS NULL OR a.id=$2) ORDER BY label,a.id`,[actor.school,actor.role==='teacher'?actor.id:null]);
 if(q.rows.some(x=>!x.label?.trim())||new Set(q.rows.map(x=>x.id)).size!==q.rows.length)fail(409,'Ambiguous staff binding');
 return q.rows;
}
async function managerSelf(c,actor){
 const cfg=deployment.configuration();if(cfg.mode!=='approved-coded'||actor.role!=='manager'||actor.id!==cfg.manager||actor.school!==cfg.school)return null;
 const q=await c.query("SELECT s.payload->>'director' AS label,EXISTS(SELECT 1 FROM hani_hodoor_v2_binding b WHERE b.school=a.school AND b.teacher=a.id) AS bound FROM hani_sign_accounts a JOIN hani_legacy_stage s ON s.school=a.school WHERE a.id=$1 AND a.school=$2 AND a.active AND a.role='manager'",[actor.id,actor.school]);
 const row=q.rows[0],label=row?.label?.trim();if(q.rowCount!==1||!require('./document-context.cjs').validLabel(label))return null;
 return {id:actor.id,label,bound:row.bound===true};
}
async function read(pool,req,session,kind,command=null,stageHours=null){
 if(command?req.method!=='POST'||kind!=='report':req.method!=='GET')fail(405,'Invalid method');
 const url=new URL(req.url,'http://localhost'),q=url.searchParams;
 if(q.getAll('teacher').length>1||q.getAll('financialYear').length>1||q.getAll('managerSelf').length>1||q.has('managerSelf')&&q.get('managerSelf')!=='1')fail(400,'Duplicate selector');
 const c=await pool.connect();
 try{
  await c.query(command?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const actor=await deployment.actor(c,session,['manager','teacher']);const school=actor.school;
  const self=q.get('managerSelf')==='1';if(self&&(actor.role!=='manager'||kind!=='report'||q.has('teacher')||command||stageHours!==null))fail(403,'Manager self monitoring is read-only');
  if(actor.role==='teacher'&&(kind!=='report'||q.has('teacher')||command||stageHours!==null))fail(403,'Personal scope only');
  if(command)await require('./draft-service.cjs').lock(c,actor.school);
  const teachers=await roster(c,actor);
  let out;
  if(kind==='roster'){const personal=await managerSelf(c,actor);out={teachers,...(personal?{managerSelf:personal}:{})};}
  else if(kind==='report'){
   const teacher=self||actor.role==='teacher'?actor.id:q.get('teacher');
   const selected=self?await managerSelf(c,actor):teachers.find(x=>x.id===teacher);
   if(self&&!selected?.bound)fail(403,'Explicit manager self binding required');
   if(!selected)fail(403,'Teacher unavailable');
   const term=academic.requestScope(req,url);
   if(!term)fail(409,'Choose an approved term');
   const row=(await c.query(`SELECT from_day::text AS "termFrom",to_day::text AS "termTo",revision
   FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=$3
   AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL`,[school,term.academicYear,term.semester])).rows[0];
   if(!row)fail(409,'Term unavailable');
   const financialYear=q.get('financialYear')||new Intl.DateTimeFormat('en',{timeZone:'Asia/Riyadh',year:'numeric'}).format(new Date());
   if(!/^20\d\d$/.test(financialYear)||Math.abs(Number(financialYear)-Number(row.termFrom.slice(0,4)))>1)fail(400,'Invalid financial year');
   const schoolLabel=await require("./document-context.cjs").schoolFor(c,school);
   const scope={...row,financialYear,teacherLabel:selected.label,schoolLabel};
   if(command?.action==='manual-observation'){out=await require('./manual-observation.cjs').create(c,{actor,teacher:selected,schoolLabel,term:{...term,from:row.termFrom,to:row.termTo,revision:row.revision},body:command});await c.query('COMMIT');return out;}
   const candidateSink=command?({actor,candidates,events})=>require('./draft-service.cjs')[command.action==='accept-documented'?'acceptDocumented':'materialize'](c,{actor,candidate:candidates.find(x=>x.id===command.id),events,scope:{...term,from:row.termFrom,to:row.termTo,revision:row.revision},...command}):undefined;
   const stageSink=stageHours===null?undefined:({current,saved,teacherLabel,year})=>{
    const existing=saved.find(x=>x.threshold_hours===stageHours),stage=current.stages.find(x=>x.hours===stageHours);
    if(!existing||existing.state!=='draft'||!stage||existing.source_digest!==stage.digest)fail(409,'Current draft requires review');
    return {teacherLabel,year,stage,schoolLabel,privacyMode:deployment.configuration().mode};
   };
   out=await openSynthetic(pool,{contextFor}).personal(session,{teacher,scope,transaction:c,candidateSink,stageSink,managerSelf:self});
   if(!command&&stageHours===null){out.label=selected.label;out.schoolLabel=schoolLabel;out.privacyMode=deployment.configuration().mode}
  }else fail(404,'Unknown view');
  await c.query('COMMIT');return out;
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
async function createDraft(pool,req,session,command){
 if(command?.action==='manual-observation')return read(pool,req,session,'report',command);
 if(!command||!(Object.keys(command).sort().join()==='id,version'||Object.keys(command).sort().join()==='action,id,version'&&command.action==='accept-documented')||!/^hodoor-[a-f0-9]{64}$/.test(command.id)||!/^[a-f0-9]{64}$/.test(command.version))fail(400,'Invalid draft selection');
 return read(pool,req,session,'report',command);
}
async function stagePdf(pool,req,session){
 const q=new URL(req.url,'http://localhost').searchParams;
 if(q.getAll('hours').length!==1||!/[2-7]/.test(q.get('hours')||'')||!['2','3','4','5','6','7'].includes(q.get('hours')))fail(400,'Invalid stage');
 const data=await read(pool,req,session,'report',null,Number(q.get('hours')));
 return require('./threshold-pdf.cjs').render(data);
}
async function reportPdf(pool,req,session){
 const q=new URL(req.url,'http://localhost').searchParams;
 if(q.getAll('kind').length!==1||!['absence','time'].includes(q.get('kind')))fail(400,'Invalid report type');
 return require('./report-pdf.cjs').render(await read(pool,req,session,'report'),q.get('kind'));
}
module.exports={read,contextFor,roster,createDraft,stagePdf,reportPdf};
