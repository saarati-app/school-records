'use strict';
const {randomUUID,createHash}=require('node:crypto'),{validInk}=require('./sequential-policy.cjs'),rules=require('./student-attendance.cjs'),files=require('./message-attachments.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const text=(v,n=2000)=>{if(v===undefined)return '';if(typeof v!=='string'||v.length>n)fail(400,'Invalid text');return v.trim()};
const closure=require('./student-day-closure.cjs');
const op=x=>Number.isInteger(x)&&x>=1&&x<=7;
function absenceContext(state){
 const absent=new Set(state.slots.filter(p=>p.status==='absent').map(p=>p.period)),fullDay=state.dayDecision==='absent';
 return {absent,official:fullDay||absent.size>0,applies:period=>fullDay||absent.has(period)};
}
const minute=t=>t.getUTCHours()*60+t.getUTCMinutes();
const nowRiyadh=()=>new Date(Date.now()+10800000);
function packed(input){return files.validate(input).map(f=>({id:randomUUID(),name:f.name,mime:f.type,sha256:f.sha,data:f.bytes.toString('base64')}))}
const metadata=attachments=>(attachments||[]).map(({id,name,mime,sha256})=>({id,name,mime,sha256}));
function fields(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Invalid fields');
 const out={};
 for(const key of ['participation','homework','recitation'])if(input[key]!==undefined){if(!['completed','not-completed','unrecorded','not-applicable'].includes(input[key]))fail(400,'Invalid academic mark');out[key]=input[key]}
 if(input.note!==undefined)out.note=text(input.note);
 if(input.lateMinutes!==undefined){if(!Number.isInteger(input.lateMinutes)||input.lateMinutes<0||input.lateMinutes>180)fail(400,'Invalid late minutes');out.lateMinutes=input.lateMinutes}
 return out;
}
// Shared school/term-scoped query. The parent account stays internal to
// deduplicated manager counts; public pending-work projections strip it.
async function pendingEducational(c,school,scope){
 return c.query(`SELECT w.id,w.day::text AS date,w.grade,w.section,w.period,w.student,sp.name AS "studentName",w.status,w.requires_signature AS "requiresSignature",w.parent
   FROM hani_student_period_work w JOIN hani_sign_accounts s ON s.id=w.student AND s.school=w.school AND s.active AND s.role='student'
   JOIN hani_student_profiles sp ON sp.school=w.school AND sp.student=w.student
   JOIN hani_sign_parent_links l ON l.school=w.school AND l.student=w.student AND l.parent=w.parent
   JOIN hani_sign_accounts p ON p.id=l.parent AND p.school=w.school AND p.active AND p.role='parent'
   WHERE w.school=$1 AND w.day BETWEEN $2 AND $3 AND w.kind='educational' AND w.status='parent-notified'
   ORDER BY w.day DESC,w.grade,w.section,w.period,w.student`,[school,scope.from,scope.to]);
}
function build({actor,tx,read,audit,validDate,gradeSection,canonicalDirectory=null,requireApprovalStamp=false,studentAuthority,attendanceAccess}){
 const activeStaff=a=>a.role==='teacher'||a.role==='manager';
 async function permitted(c,a,row,slots){
  const {grade,section}=row.state.profile||{};if(!grade||!section||!slots.length)return [];
  const day=row.state.date;
  const q=await c.query(`SELECT periods FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND weekday=extract(dow from $4::date) AND effective<=$4 ORDER BY effective DESC LIMIT 1`,[a.school,grade,section,day]);
  const directory=canonicalDirectory?await canonicalDirectory(c,a,{lockStage:false}):null;
  const approved=(q.rows[0]?.periods||[]).map(t=>directory?{...t,teacher:directory.resolve(t.teacher)}:t);
  const staff=(await c.query(`SELECT id FROM hani_sign_accounts WHERE school=$1 AND active=true AND role IN ('manager','teacher') AND NOT EXISTS(SELECT 1 FROM hani_staff_ledger l WHERE l.school=$1 AND l.teacher=id AND l.kind='absence' AND $2::date BETWEEN l.from_day AND l.to_day)`,[a.school,day])).rows.map(x=>x.id);
  const duty=require('./staff-waiting-duty.cjs'),withdrawn=await duty.withdrawnRefs(c,a.school,day,day);
  return slots.filter(p=>op(p.period)&&!p.scheduleVacancy&&!duty.withdrawnSlot(withdrawn,a.school,day,row.state.profile,p)&&staff.includes(p.teacher)&&approved.some(t=>t.period===p.period&&t.start===p.start&&t.end===p.end&&(t.teacher===p.teacher||p.waiting?.original===t.teacher&&p.waiting.cover===p.teacher&&p.waiting.reference)));
 }
 async function attendance(c,a,b,proof=null){
  if(!activeStaff(a))fail(403,'Forbidden');await require('./reviewed-calendar.cjs').assertIncidentWorkingDay(c,a.school,b.date);const closureEnabled=await closure.ensureOpen(c,a,b.date);const r=await read(c,a,b.student,b.date,true);
  const response=(state,version)=>{if(a.role!=='teacher'||proof)return {state,version};const {scopedLeave,lastScopedAttendanceOperation,...other}=state;return {state:{...other,leave:null,slots:state.slots.filter(p=>p.teacher===a.id)},version}};
  if(b.operationId!==undefined&&(a.role!=='manager'||b.expectedActor!==a.id||typeof b.operationId!=='string'||! /^[0-9a-f-]{36}$/i.test(b.operationId)))fail(403,'Invalid queued request');
  const fingerprint=b.operationId?createHash('sha256').update(JSON.stringify([b.action,b.version,b.period??null,b.status??null,b.minute??null,b.recipient??null,b.reason??null])).digest('hex'):null;
  const prior=r.state.lastScopedAttendanceOperation;
  if(b.operationId&&prior?.id===b.operationId){if(prior.actor!==a.id||prior.fingerprint!==fingerprint)fail(409,'Operation conflict');return response(r.state,r.version)}
  if(r.version!==b.version)fail(409,'Revision conflict');
  const owned=(await permitted(c,a,r,r.state.slots)).filter(p=>p.teacher===(proof?.principalAccount||a.id)||proof&&p.teacher===a.id);
  let n=r.state;
  try{
   if(b.action==='mark'){
    if(!owned.some(p=>p.period===b.period))fail(403,'Assigned period only');
    if(!['present','absent','excused-leave'].includes(b.status))fail(400,'Invalid period status');
    n=rules.setPeriod(n,b.period,b.status);
   }else if(b.action==='mark-day'){
    if(!owned.length)fail(403,'Assigned period only');
    if(!['present','absent'].includes(b.status))fail(400,'Invalid day status');
    if(owned.length===n.slots.length)n=rules.setDay(n,b.status);
    else for(const p of owned)n=rules.setPeriod(n,p.period,b.status);
   }else{
    if(!Number.isInteger(b.minute)||b.minute<0||b.minute>=1440)fail(400,'Invalid departure time');
    const recipient=text(b.recipient,200),reason=text(b.reason,1000),remaining=owned.filter(p=>p.end>b.minute);
    if(!remaining.length)fail(403,'Assigned remaining periods only');
    if(owned.length===n.slots.length&&recipient&&reason)n=rules.leave(n,b.minute,recipient,reason);
    else{
     if(n.leave||n.dayDecision==='absent')fail(409,'Administrative decision locked');
     for(const p of remaining){
      if(b.minute<=p.start)n=rules.setPeriod(n,p.period,'excused-leave');
      else if(p.status==='present')n=rules.setPeriod(n,p.period,'partial');
     }
     if(owned.length===n.slots.length)n={...n,leave:{minute:b.minute,recipient,reason},dayDecision:null};
     else n={...n,scopedLeave:{...(n.scopedLeave||{}),[a.id]:{periods:remaining.map(p=>p.period),minute:b.minute,recipient,reason}}};
    }
   }
  }catch(e){if(e.status)throw e;fail(409,e.message)}
  n={...n,...(closureEnabled?{dailyApprovalRequired:true,dailyParentRelease:null}:{}),slots:n.slots.map(p=>owned.some(x=>x.period===p.period)&&p!==r.state.slots.find(x=>x.period===p.period)?{...p,parentReleased:false,parentDecision:null}:p)};
  if(b.operationId)n.lastScopedAttendanceOperation={id:b.operationId,actor:a.id,fingerprint};else delete n.lastScopedAttendanceOperation;
  const version=r.version+1;
  await c.query('UPDATE hani_student_days SET state=$1,version=$2 WHERE school=$3 AND student=$4 AND day=$5',[JSON.stringify(n),version,a.school,b.student,b.date]);
  // Period follow-up is never delivered to guardians automatically. A real
  // whole-day absence remains eligible for the established absence inquiry.
  for(const e of (closureEnabled?[]:rules.notifications(r.state,n).filter(x=>x.type==='day-inquiry')))await c.query('INSERT INTO hani_student_events(school,student,day,event_key,kind,payload) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[a.school,b.student,b.date,e.key,e.type,JSON.stringify(e)]);
  await audit(c,a,n,b.action,version,proof);
  return response(n,version);
 }
 async function assignments(c,a,date,grade,section,period){
  const query=await c.query(`SELECT d.state,d.version FROM hani_student_days d JOIN hani_sign_accounts s ON s.id=d.student AND s.school=d.school AND s.active AND s.role='student' WHERE d.school=$1 AND d.day=$2 AND ($3::int IS NULL OR (d.state->'profile'->>'grade')::int=$3) AND ($4::text IS NULL OR d.state->'profile'->>'section'=$4) ORDER BY d.student`,[a.school,date,grade??null,section??null]);
  const out=[];for(const r of query.rows){for(const p of await permitted(c,a,r,r.state.slots.filter(x=>period===undefined||x.period===period))){out.push({r,p,...r.state.profile})}}return out;
 }
 async function alert(c,a,b,mode){
  const [column,first]=mode==='remind'?['reminded_at',true]:mode==='submit'?['submitted_at',false]:['noticed_at',true];
  await c.query(`INSERT INTO hani_student_period_alerts(school,day,grade,section,period,teacher,${column}) VALUES($1,$2,$3,$4,$5,$6,now()) ON CONFLICT(school,day,grade,section,period,teacher) DO UPDATE SET ${column}=${first?'COALESCE(hani_student_period_alerts.'+column+',EXCLUDED.'+column+')':'EXCLUDED.'+column} WHERE hani_student_period_alerts.submitted_at IS NULL`,[a.school,b.date,b.grade,b.section,b.period,b.teacher]);
 }
 const DTO=(r,a)=>({id:r.id,date:r.date,grade:r.grade,section:r.section,period:r.period,student:r.student,teacher:r.teacher,status:r.status,revision:r.workflow_revision||null,kind:r.kind,parent:r.parent,requiresSignature:r.requires_signature,fields:r.fields,waitingNote:a.role==='parent'?null:r.waiting_note,waitingRef:a.role==='parent'?null:r.waiting_ref,attachments:metadata(r.attachments),parentReply:r.parent_reply&&(a.role!=='teacher'||r.status==='forwarded')?{body:r.parent_reply.body,signature:r.parent_reply.signature,attachments:metadata(r.parent_reply.attachments)}:null});
 async function link(c,a,row,requested){
  const q=await c.query(`SELECT l.parent FROM hani_sign_parent_links l JOIN hani_sign_accounts p ON p.id=l.parent AND p.active AND p.role='parent' AND p.school=l.school WHERE l.school=$1 AND l.student=$2 AND ($3::text IS NULL OR l.parent=$3) FOR SHARE OF l,p`,[a.school,row.student,requested??null]);
  if(q.rowCount!==1)fail(409,'Select an active linked guardian');return q.rows[0].parent;
 }
 async function noteRow(c,a,id,lock=false){
  if(typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id))fail(400,'Invalid notice');
  const q=await c.query(`SELECT w.*,w.xmin::text AS workflow_revision,w.day::text AS date FROM hani_student_period_work w JOIN hani_sign_accounts s ON s.id=w.student AND s.school=w.school AND s.active AND s.role='student' WHERE w.school=$1 AND w.id=$2${lock?' FOR UPDATE OF w':''}`,[a.school,id]);
  if(!q.rowCount)fail(404,'Notice not found');
  const r=q.rows[0];if(a.role==='manager'||a.role==='teacher'&&r.kind==='educational'&&r.teacher===a.id)return r;
  if(a.role==='parent'&&r.parent===a.id&&['parent-notified','replied','forwarded'].includes(r.status)){await link(c,a,r,a.id);return r}
  fail(404,'Notice not found');
 }
 async function scan(c,a,date){
  const now=nowRiyadh(),today=now.toISOString().slice(0,10);
  if(date>today||date<new Date(now.getTime()-7*86400000).toISOString().slice(0,10))return;const calendar=require('./reviewed-calendar.cjs');if(await calendar.ready(c)&&calendar.closedOn(await calendar.closures(c,a.school,date,date),date,'students'))return;
  const seen=new Set();
  for(const {p,grade,section} of await assignments(c,a,date)){
   const key=JSON.stringify([grade,section,p.period,p.teacher]);
   if(seen.has(key)||date===today&&p.end>minute(now))continue;
   seen.add(key);await alert(c,a,{date,grade,section,period:p.period,teacher:p.teacher},'notice');
  }
 }
 async function ready(c){const q=await c.query("SELECT to_regclass('public.hani_student_period_work') IS NOT NULL AND to_regclass('public.hani_student_period_alerts') IS NOT NULL AS ready");if(!q.rows[0].ready)fail(404,'Period workflow unavailable')}
 async function replayReady(c){return (await c.query("SELECT to_regclass('public.hani_student_period_replay') IS NOT NULL AS ready")).rows[0].ready;}
 const replayActions=new Set(['mark','mark-day','mark-leave','parent-reply','submit']);
 const sortKeys=v=>Array.isArray(v)?v.map(sortKeys):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sortKeys(v[k])])):v;
 async function applyReplay(c,a,b,run){
  const m=b.replay,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if(!m||typeof m!=='object'||Array.isArray(m)||typeof m.key!=='string'||!uuid.test(m.key)||m.actor!==a.id||m.school!==a.school||m.role!==a.role||!replayActions.has(b.action)||b.operationId!==undefined)fail(403,'Invalid offline replay');
  if(b.action==='parent-reply'){if(a.role!=='parent'||m.expectedStatus!=='parent-notified')fail(403,'Invalid offline reply');await noteRow(c,a,b.noticeId);}
  else if(!activeStaff(a)||!Number.isSafeInteger(b.version)||b.version<1)fail(403,'Invalid offline attendance');
  if(!await replayReady(c))fail(503,'Offline replay unavailable');
  if(b.action==='submit'&&(typeof b.student!=='string'||!b.student||m.expectedWorkflowRevision!==null&&(typeof m.expectedWorkflowRevision!=='string'||!/^\d{1,10}$/.test(m.expectedWorkflowRevision))))fail(400,'Offline submit requires scoped workflow revision');
  const key=m.key.toLowerCase(),requestHash=createHash('sha256').update(JSON.stringify(sortKeys({...b,replay:{...m,key}}))).digest('hex');
  const created=await c.query("INSERT INTO hani_student_period_replay(school,actor,operation_key,request_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING operation_key",[a.school,a.id,key,requestHash]);
  if(!created.rowCount){const q=await c.query("SELECT request_hash FROM hani_student_period_replay WHERE school=$1 AND actor=$2 AND operation_key=$3",[a.school,a.id,key]);if(q.rows[0]?.request_hash!==requestHash)fail(409,'Offline operation conflict');return {replayed:true,operationKey:key};}
  const result=await run();
  return {...result,operationKey:key};
 }
 async function buildDailyReport(c,a,date,grade,section){
  const gradeOnly=require('./school-grade-authority.cjs').enabled(a.school);if(grade!==null||section!==null){if(gradeOnly){if(!Number.isInteger(grade)||grade<1||grade>6)fail(400,'Invalid grade');}else gradeSection(grade,section);}
  const q=await c.query(`SELECT d.student,d.state FROM hani_student_days d JOIN hani_sign_accounts s ON s.id=d.student AND s.active AND s.role='student' AND s.school=d.school WHERE d.school=$1 AND d.day=$2 AND ($3::int IS NULL OR (d.state->'profile'->>'grade')::int=$3 AND ($5::boolean OR d.state->'profile'->>'section'=$4)) ORDER BY (d.state->'profile'->>'grade')::int,d.state->'profile'->>'section',d.state->'profile'->>'name',d.student`,[a.school,date,grade,section,gradeOnly]);
  const pending=q.rows.map(r=>r.student),approved=(await c.query(`SELECT r.student,r.parent,r.body FROM hani_absence_replies r JOIN hani_sign_parent_links l ON l.school=r.school AND l.student=r.student AND l.parent=r.parent JOIN hani_sign_accounts p ON p.id=r.parent AND p.school=r.school AND p.active AND p.role='parent' WHERE r.school=$1 AND r.day=$2 AND r.status='approved' AND r.student=ANY($3::text[]) ORDER BY r.decided_at DESC NULLS LAST,r.parent`,[a.school,date,pending])).rows;
  const direct=(await c.query("SELECT w.id,w.student,w.period,w.fields,w.attachments,actor.role AS actor_role FROM hani_student_period_work w JOIN hani_sign_accounts actor ON actor.id=w.teacher AND actor.school=w.school WHERE w.school=$1 AND w.day=$2 AND w.kind='absence-evidence' AND w.student=ANY($3::text[]) ORDER BY w.changed_at DESC",[a.school,date,pending])).rows;
  const educational=(await c.query("SELECT student,period,teacher,fields,status,parent_reply FROM hani_student_period_work WHERE school=$1 AND day=$2 AND kind='educational' AND student=ANY($3::text[]) ORDER BY changed_at DESC",[a.school,date,pending])).rows;
  const ev=[];let bytes=0;
  function add(studentId,x){const data=x.data||x.content.toString('base64');bytes+=data.length;if(bytes>24000000)fail(413,'Export evidence exceeds safe size');ev.push({studentId,date,id:x.id,name:x.name,type:x.mime,data,sha:x.sha256,status:'approved'})}
  const students=[];
  for(const {student,state:s} of q.rows){
   const {absent,official,applies}=absenceContext(s),replies=official?approved.filter(x=>x.student===student):[],manuals=official?direct.filter(x=>x.student===student&&applies(x.period)):[];
   const periodReplies=educational.filter(x=>x.student===student&&absent.has(x.period)&&x.status==='forwarded'&&x.parent_reply);
   for(const reply of replies){const f=await c.query('SELECT id,name,mime,content,sha256 FROM hani_absence_reply_files WHERE school=$1 AND day=$2 AND student=$3 AND parent=$4 ORDER BY id',[a.school,date,student,reply.parent]);for(const x of f.rows)add(student,x)}
   for(const manual of manuals)for(const x of manual.attachments)add(student,x);
   for(const e of periodReplies)for(const x of e.parent_reply.attachments)add(student,x);
   const bodies=[...replies.map(x=>({body:x.body,source:'ولي الأمر'})),...manuals.map(x=>({body:x.fields.note,source:'إفادة رفعها '+(x.actor_role==='manager'?'المدير':'المكلّف')+' — الحصة '+x.period})),...periodReplies.map(x=>({body:x.parent_reply.body,signature:x.parent_reply.signature,source:'ولي الأمر — الحصة '+x.period}))];
   const parentEvidence=bodies.length?{status:'approved',body:bodies.map(x=>x.source+'： '+(x.body||'مرفق دون نص')).join('\n'),source:'الإفادات المعتمدة',...(bodies.length===1&&bodies[0].signature?{signature:bodies[0].signature}:{})}:null;
   students.push({id:student,name:s.profile?.name||student,grade:s.profile?.grade,section:s.profile?.section,days:[{date,dayDecision:s.dayDecision,leave:s.leave,slots:s.slots.filter(x=>op(x.period)).map(p=>({...p,lateMinutes:educational.find(x=>x.student===student&&x.period===p.period&&x.teacher===p.teacher)?.fields.lateMinutes??null})),parentEvidence}]});
  }
  if(await closure.ready(c)){const existing=new Set(students.map(s=>s.id));const profiles=(await c.query("SELECT p.student,p.name,p.grade,p.section FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.active AND s.school=p.school AND s.role='student' WHERE p.school=$1 AND ($2::int IS NULL OR p.grade=$2 AND ($4::boolean OR p.section=$3)) ORDER BY p.grade,p.section,p.name,p.student",[a.school,grade,section,gradeOnly])).rows;for(const p of profiles)if(!existing.has(p.student))students.push({id:p.student,name:p.name,grade:p.grade,section:p.section,days:[{date,dayDecision:null,leave:null,slots:[],parentEvidence:null,unprepared:true}]});}
  students.sort((x,y)=>Number(x.grade||0)-Number(y.grade||0)||String(x.section||'').localeCompare(String(y.section||''),'ar')||x.name.localeCompare(y.name,'ar')||x.id.localeCompare(y.id));
  const stageAvailable=(await c.query("SELECT to_regclass('public.hani_legacy_stage') IS NOT NULL AS ready")).rows[0].ready,localName=stageAvailable?(await c.query("SELECT payload->>'school' AS name FROM hani_legacy_stage WHERE school=$1",[a.school])).rows[0]?.name:null;
  return {school:localName|| (a.school==='hani-acceptance-synthetic'?'مدرسة الحني الابتدائية':'المدرسة'),...(gradeOnly?{gradeOnly:true}:{}),grade,section,from:date,to:date,students,evidence:ev};
 }
 async function latestArchive(c,a,date,revision=null){return (await c.query("SELECT revision,snapshot,pdf,byte_digest,closed_at,reopened_at,closed_by FROM hani_student_day_archive WHERE school=$1 AND day=$2 AND ($3::int IS NULL OR revision=$3) ORDER BY revision DESC LIMIT 1",[a.school,date,revision])).rows[0]||null;}
 async function dayVersions(c,a,date){const q=await c.query("SELECT s.id AS student,COALESCE(d.version,0) AS version FROM hani_sign_accounts s LEFT JOIN hani_student_days d ON d.school=s.school AND d.student=s.id AND d.day=$2 LEFT JOIN hani_student_profiles p ON p.school=s.school AND p.student=s.id WHERE s.school=$1 AND s.active AND s.role='student' AND (d.student IS NOT NULL OR p.student IS NOT NULL) ORDER BY s.id",[a.school,date]);return q.rows.map(r=>[r.student,r.version]);}
 return {
 history(session,student,from,to){return tx(async c=>{
  const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');validDate(from);validDate(to);await ready(c);
  if(to<from||Date.parse(to)-Date.parse(from)>366*86400000)fail(400,'Invalid history range');
  const studentRow=(await c.query("SELECT s.id,COALESCE(p.name,s.id) AS name FROM hani_sign_accounts s LEFT JOIN hani_student_profiles p ON p.student=s.id AND p.school=s.school WHERE s.id=$1 AND s.school=$2 AND s.active AND s.role='student'",[student,a.school])).rows[0];
  if(!studentRow)fail(404,'Student unavailable');
  const sessions=(await c.query("SELECT state FROM hani_student_days WHERE school=$1 AND student=$2 AND day BETWEEN $3 AND $4 ORDER BY day",[a.school,student,from,to])).rows;
  const work=(await c.query("SELECT *,day::text AS date FROM hani_student_period_work WHERE school=$1 AND student=$2 AND day BETWEEN $3 AND $4 ORDER BY day,changed_at DESC",[a.school,student,from,to])).rows;
  const submitted=(await c.query("SELECT day::text AS date,grade,section,period,teacher FROM hani_student_period_alerts WHERE school=$1 AND day BETWEEN $2 AND $3 AND submitted_at IS NOT NULL",[a.school,from,to])).rows;
  const excuses=(await c.query(`SELECT r.day::text AS date,r.body,r.status,COALESCE(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'sha256',f.sha256)) FILTER (WHERE f.id IS NOT NULL),'[]'::jsonb) AS attachments FROM hani_absence_replies r JOIN hani_sign_parent_links l ON l.school=r.school AND l.student=r.student AND l.parent=r.parent JOIN hani_sign_accounts p ON p.id=r.parent AND p.school=r.school AND p.active AND p.role='parent' LEFT JOIN hani_absence_reply_files f ON f.school=r.school AND f.student=r.student AND f.day=r.day AND f.parent=r.parent WHERE r.school=$1 AND r.student=$2 AND r.day BETWEEN $3 AND $4 AND r.status='approved' GROUP BY r.school,r.student,r.day,r.parent ORDER BY r.day,r.parent`,[a.school,student,from,to])).rows;
  const counters={attendance:{present:0,absent:0,'excused-leave':0,partial:0,unrecorded:0},late:{count:0,minutes:0},academic:Object.fromEntries(['participation','homework','recitation'].map(k=>[k,{completed:0,notCompleted:0}]))};
  const evidenceFiles=(id,attachments)=>metadata(attachments).map(x=>({...x,url:'/api/signing/attendance/period-workflow/files/'+id+'/'+x.id}));
  const days=sessions.map(({state:r})=>{
   const relevant=work.filter(x=>x.date===r.date);
   const slotList=r.slots.filter(p=>op(p.period)).map(p=>{
    const record=relevant.find(x=>x.kind==='educational'&&x.period===p.period&&x.teacher===p.teacher);
    const f=record?.fields||p.followup||{},lateMinutes=f.lateMinutes??null;
    if(Object.hasOwn(counters.attendance,p.status))counters.attendance[p.status]++;
    if(Number.isInteger(lateMinutes)&&lateMinutes>0){counters.late.count++;counters.late.minutes+=lateMinutes}
    for(const k of Object.keys(counters.academic)){if(f[k]==='completed')counters.academic[k].completed++;else if(f[k]==='not-completed')counters.academic[k].notCompleted++}
    const reply=record?.status==='forwarded'?record.parent_reply:null;
    const periodSubmitted=submitted.some(x=>x.date===r.date&&x.grade===r.profile?.grade&&x.section===r.profile?.section&&x.period===p.period&&x.teacher===p.teacher);
    return {period:p.period,status:p.status,teacher:p.teacher,subject:p.subject,lateMinutes,fields:f,workflowStatus:record?.status||null,periodSubmitted,noticeId:record?.id||null,attachments:record?evidenceFiles(record.id,record.attachments):[],parentReply:reply?{body:reply.body,signature:reply.signature,attachments:evidenceFiles(record.id,reply.attachments)}:null};
   });
   const {official,applies}=absenceContext(r);
    const evidence=relevant.filter(x=>x.kind!=='educational'&&(x.kind!=='absence-evidence'||official&&applies(x.period))).map(x=>({kind:x.kind,period:x.period,note:x.fields.note,attachments:evidenceFiles(x.id,x.attachments)}));
   const parentEvidence=excuses.filter(x=>official&&x.date===r.date).map(x=>({...x,attachments:x.attachments.map(f=>({...f,url:'/api/signing/attendance/absence-file/'+f.id}))}));
   return {date:r.date,dayDecision:r.dayDecision,leave:r.leave,scopedLeave:r.scopedLeave||{},slots:slotList,evidence,parentEvidence};
  });
  return {student:studentRow.id,name:studentRow.name,from,to,days,counts:counters};
 })},
 dailyReport(session,date,grade,section,scope=null,authority=null){return tx(async c=>{const a=await actor(c,session);await studentAuthority(c,session,a,scope,authority,date,'read');await ready(c);return buildDailyReport(c,a,date,grade,section);})},
 dayArchiveStatus(session,date,scope=null,authority=null){return tx(async c=>{const a=await actor(c,session),{proof,allowed,issueProof}=await attendanceAccess(c,session,a,scope,authority,date);if(!await closure.ready(c))return {enabled:false};const current=await closure.current(c,a,date),stampMeta=proof&&allowed.issue&&issueProof?await require('./approval-stamp.cjs').authorityStampMeta(c,a,issueProof):null;const history=(await c.query("SELECT day::text AS date,revision,closed_at AS \"closedAt\",reopened_at AS \"reopenedAt\" FROM hani_student_day_archive WHERE school=$1 AND ($2::date IS NULL OR day=$2) ORDER BY day DESC,revision DESC LIMIT 500",[a.school,proof?date:null])).rows;return {enabled:true,...closure.meta(current),history,permissions:allowed,...(requireApprovalStamp||proof?{approvalStampRequired:true}:{}),...(proof?{authority:{mode:proof.mode,actorName:proof.actorName,actorRole:proof.actorRole,principalName:proof.principalName,principalAccount:proof.principalAccount},authoritySealRevision:stampMeta?.available?stampMeta.revision:null}:{})};})},
 dayArchiveAction(session,b,scope=null,authority=null){return tx(async c=>{const a=await actor(c,session);if(!b||b.expectedAccount!==a.id||!['close','reopen','send'].includes(b.action))fail(403,'Manager only');const proof=await studentAuthority(c,session,a,scope,authority,b.date,'issue');if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope,b.date);validDate(b.date);if(b.action!=='reopen')await require('./reviewed-calendar.cjs').assertIncidentWorkingDay(c,a.school,b.date);if(!await closure.ready(c))fail(503,'Daily archive unavailable');await closure.lock(c,a,b.date);const old=await closure.current(c,a,b.date);
  if(b.action==='close'){
   if(old&&!old.reopened_at)return {enabled:true,...closure.meta(old),alreadyClosed:true};
   if((old?.revision||0)!==b.expectedRevision)fail(409,'تغير إصدار الكشف؛ حدّثه أولًا');
   if(!Array.isArray(b.versions)||b.versions.length>1000)fail(400,'Expected complete roster');const expected=b.versions.slice().sort((x,y)=>String(x[0]).localeCompare(String(y[0]))),current=(await dayVersions(c,a,b.date)).sort((x,y)=>String(x[0]).localeCompare(String(y[0])));if(JSON.stringify(expected)!==JSON.stringify(current))fail(409,'تغير رصد الطلاب؛ راجع الكشف قبل إغلاقه');
   const report=await buildDailyReport(c,a,b.date,null,null);if(!report.students.length)fail(400,'لا يوجد طلاب لهذا اليوم');if(report.students.some(s=>s.days.some(d=>d.unprepared)))fail(409,'جهّز كشف جميع الطلاب قبل الإغلاق الرسمي.');
   const revision=(old?.revision||0)+1;let directorProof=null;if(requireApprovalStamp||proof){if(!validInk(b.ink))fail(400,'أضف توقيعك قبل إغلاق الكشف.');const signature=require('./manager-identity.cjs').signature(b.ink);if(proof){const seal=await require('./approval-stamp.cjs').savedForAuthority(c,a,b,proof,{required:true});if(report.school!==proof.schoolName)fail(409,'تعذر التحقق من المدرسة.');directorProof={schema:1,name:proof.principalName,ink:signature,seal,authority:require('./school-authority.cjs').snapshot(proof)};}else{const seal=await require('./approval-stamp.cjs').saved(c,a,b),profile=await require('./school-profile-pdf.cjs').profile(c,a);if(!profile.directorName||!profile.schoolName||report.school!==profile.schoolName)fail(409,'استكمل اسم المدرسة والمدير في الإعدادات قبل إصدار الكشف.');directorProof={schema:1,name:profile.directorName,ink:signature,seal};}}const bytes=await require('./v5-student-register-pdf.cjs').renderStudentRegister({...report,closedRevision:revision,...(directorProof?{directorProof}:{})});
   const snapshot={date:b.date,school:report.school,...(report.gradeOnly?{gradeOnly:true}:{}),students:report.students.map(closure.snapshotStudent),...(directorProof?{directorProof}:{})};
   const q=await c.query("INSERT INTO hani_student_day_archive(school,day,revision,snapshot,pdf,byte_digest,closed_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING revision,closed_at,reopened_at",[a.school,b.date,revision,JSON.stringify(snapshot),bytes,closure.digest(bytes),a.id]);return {enabled:true,...closure.meta(q.rows[0])};
  }
  if(!old||old.reopened_at||old.revision!==b.expectedRevision)fail(409,'الكشف ليس مغلقًا بهذا الإصدار');
  if(b.action==='reopen'){const q=await c.query("UPDATE hani_student_day_archive SET reopened_at=now(),reopened_by=$4 WHERE school=$1 AND day=$2 AND revision=$3 AND reopened_at IS NULL RETURNING revision,closed_at,reopened_at",[a.school,b.date,old.revision,a.id]);return {enabled:true,...closure.meta(q.rows[0])};}
  if(b.action==='send'){
   const row=await read(c,a,b.student,b.date,true);const s=row.state;if(!s.slots.some(p=>p.status==='absent'))fail(409,'لا يوجد غياب مسجل لهذا الطالب');
   const archived=await latestArchive(c,a,b.date,old.revision),prior=archived.snapshot.students.find(x=>x.id===b.student);if(!prior)fail(409,'الطالب ليس في الإصدار المغلق');const now=closure.snapshotStudent({id:b.student,name:s.profile?.name||b.student,grade:s.profile?.grade,section:s.profile?.section,days:[{date:b.date,dayDecision:s.dayDecision,leave:s.leave,slots:s.slots.filter(p=>op(p.period))}]});if(closure.attendanceShape(now)!==closure.attendanceShape(prior))fail(409,'تغيرت بيانات الحضور؛ أعد إغلاق الكشف أولًا');
   const parent=await link(c,a,{student:b.student},b.parent);if(s.dailyParentRelease?.parent===parent&&s.dailyParentRelease.revision===old.revision)return {sent:true,alreadySent:true,revision:old.revision};
   const changed={...s,dailyApprovalRequired:true,dailyParentRelease:{parent,revision:old.revision},slots:s.slots.map(p=>({...p,parentDecision:p.parentDecision==='approved'?'approved':'internal'}))};const next=row.version+1;await c.query('UPDATE hani_student_days SET state=$1,version=$2 WHERE school=$3 AND student=$4 AND day=$5',[JSON.stringify(changed),next,a.school,b.student,b.date]);await c.query("INSERT INTO hani_student_events(school,student,day,event_key,kind,payload) VALUES($1,$2,$3,$4,'daily-absence',$5) ON CONFLICT(school,event_key) DO UPDATE SET payload=EXCLUDED.payload",[a.school,b.student,b.date,b.student+':'+b.date+':daily-absence',JSON.stringify({revision:old.revision})]);await audit(c,a,changed,'daily-absence-release',next,proof);return {sent:true,revision:old.revision};
  }
  fail(400,'Invalid daily archive action');
 })},
 dayArchivePdf(session,date,revision=null,scope=null,authority=null){return tx(async c=>{const a=await actor(c,session);await studentAuthority(c,session,a,scope,authority,date,'read');if(!await closure.ready(c))return null;const r=await latestArchive(c,a,date,revision);if(!r||revision===null&&r.reopened_at)return null;if(closure.digest(r.pdf)!==r.byte_digest)fail(409,'تعذر التحقق من نسخة السجل المحفوظة');return r.pdf;})},
 parentDayPdf(session,date,student){return tx(async c=>{const a=await actor(c,session);if(a.role!=='parent')fail(403,'Parent only');validDate(date);if(!await closure.ready(c))fail(404,'Report not found');await link(c,a,{student},a.id);const r=await read(c,a,student,date),active=await closure.activeReleaseState(c,a,r.state);if(active.dailyParentRelease?.parent!==a.id)fail(404,'Report not found');const archive=await latestArchive(c,a,date,active.dailyParentRelease.revision),pupil=archive?.snapshot.students.find(x=>x.id===student);if(!pupil||archive.reopened_at)fail(404,'Report not found');const proof=archive.snapshot.directorProof;if(proof&&(!validInk(proof.ink)||proof.schema!==1||proof.seal?.schema!==1||!(proof.authority?require('./approval-stamp.cjs').validAuthoritySeal({school:a.school},proof.seal,proof.authority):require('./approval-stamp.cjs').valid({school:a.school},proof.seal,archive.closed_by))||proof.authority&&(proof.authority.actorAccount!==archive.closed_by||!['acting','responsibility'].includes(proof.authority.mode)||proof.authority.target?.key!=='day:'+date)||closure.digest(archive.pdf)!==archive.byte_digest))fail(409,'تعذر التحقق من اعتماد الكشف المحفوظ.');return require('./v5-student-register-pdf.cjs').renderStudentRegister({school:archive.snapshot.school,gradeOnly:archive.snapshot.gradeOnly===true,from:date,to:date,students:[pupil],evidence:[],...(proof?{directorProof:proof,closedRevision:archive.revision,parentExtract:true}:{})});})},
 tick(){return tx(async c=>{
  await ready(c);const date=nowRiyadh().toISOString().slice(0,10);
  const q=await c.query('SELECT DISTINCT school FROM hani_student_days WHERE day=$1 ORDER BY school',[date]);
  for(const {school} of q.rows)await scan(c,{school},date);
 })},
 review(session,id,revision){return tx(async c=>{const a=await actor(c,session);if(!['manager','teacher'].includes(a.role))fail(403,'Forbidden');await ready(c);const r=await noteRow(c,a,id);if(a.role==='teacher'&&(r.kind!=='educational'||r.status!=='forwarded'||!r.parent_reply))fail(403,'Reply not forwarded');if(r.workflow_revision!==revision)fail(409,'Notice changed');const state=(await read(c,a,r.student,r.date)).state;return {...DTO(r,a),studentName:state.profile?.name||r.student};})},
 teacherTasks(session,academicScope=null){return tx(async c=>{const a=await actor(c,session);if(a.role!=='teacher')fail(403,'Teacher only');await ready(c);const q=await c.query("SELECT w.id,w.day::text AS date,w.grade,w.section,w.period,w.status,w.student,p.name FROM hani_student_period_work w JOIN hani_sign_accounts s ON s.id=w.student AND s.school=w.school AND s.active=true AND s.role='student' LEFT JOIN hani_student_profiles p ON p.student=w.student AND p.school=w.school WHERE w.school=$1 AND w.teacher=$2 AND w.kind='educational' ORDER BY w.day DESC,w.grade,w.section,w.period,w.student",[a.school,a.id]);return q.rows.filter(r=>!academicScope||require('./academic-terms.cjs').contained(academicScope,r.date)).map(r=>({id:'period:'+r.id,kind:'period',date:r.date,grade:r.grade,section:r.section,period:r.period,student:r.student,title:'متابعة '+(r.name||'طالب')+' · الحصة '+r.period+' · صف '+r.grade+' / '+r.section,state:['internal','forwarded'].includes(r.status)?'completed':'awaiting',detail:({submitted:'بانتظار اعتماد المدير',internal:'حُفظت المتابعة داخليًا', 'parent-notified':'بانتظار إفادة ولي الأمر',replied:'وصلت الإفادة وتنتظر اعتماد المدير',forwarded:'اعتُمد الرد وأُعيد للمعلم'})[r.status]||'قيد المراجعة'}))});},
 managerPending(session,scope){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'المدير فقط');if(!scope?.from||!scope?.to||![1,2].includes(Number(scope.semester)))return {items:[]};validDate(scope.from);validDate(scope.to);await ready(c);const r=await pendingEducational(c,a.school,scope);let absences=[];if(await closure.ready(c)){const q=await c.query(`SELECT d.student||':'||d.day::text AS id,d.day::text AS date,d.student,sp.name AS "studentName",sp.grade,sp.section,'parent-absence-pending' AS status
   FROM hani_student_days d JOIN hani_student_day_archive x ON x.school=d.school AND x.day=d.day AND x.reopened_at IS NULL AND d.state->'dailyParentRelease'->>'revision'=x.revision::text
   JOIN hani_student_profiles sp ON sp.school=d.school AND sp.student=d.student
   JOIN hani_sign_accounts s ON s.school=d.school AND s.id=d.student AND s.active AND s.role='student'
   JOIN hani_sign_parent_links l ON l.school=d.school AND l.student=d.student AND l.parent=d.state->'dailyParentRelease'->>'parent'
   JOIN hani_sign_accounts p ON p.id=l.parent AND p.school=d.school AND p.active AND p.role='parent'
   WHERE d.school=$1 AND d.day BETWEEN $2 AND $3 AND NOT EXISTS(SELECT 1 FROM hani_absence_replies y WHERE y.school=d.school AND y.student=d.student AND y.day=d.day AND y.parent=l.parent AND y.submitted_at IS NOT NULL)
   ORDER BY d.day DESC,sp.grade,sp.section,d.student`,[a.school,scope.from,scope.to]);absences=q.rows;}return {items:[...r.rows.map(({parent,...row})=>row),...absences.map(x=>({...x,requiresSignature:false}))]};})},
 list(session,date){return tx(async c=>{const a=await actor(c,session);validDate(date);await ready(c);if(!activeStaff(a)&&a.role!=='parent')fail(403,'Forbidden');
   if(activeStaff(a))await scan(c,a,date);
   const q=await c.query(`SELECT w.*,w.xmin::text AS workflow_revision,w.day::text AS date FROM hani_student_period_work w JOIN hani_sign_accounts s ON s.id=w.student AND s.school=w.school AND s.active AND s.role='student' WHERE w.school=$1 AND w.day=$2 AND ($3='manager' OR $3='teacher' AND w.kind='educational' AND w.teacher=$4 OR $3='parent' AND w.parent=$4 AND w.status IN ('parent-notified','replied','forwarded') AND EXISTS(SELECT 1 FROM hani_sign_parent_links l WHERE l.school=w.school AND l.student=w.student AND l.parent=$4)) ORDER BY w.grade,w.section,w.period,w.student`,[a.school,date,a.role,a.id]);
   const alerts=activeStaff(a)?(await c.query(`SELECT day::text AS date,grade,section,period,teacher,'missing-submission' AS kind,'open' AS status,reminded_at AS "remindedAt" FROM hani_student_period_alerts WHERE school=$1 AND day=$2 AND submitted_at IS NULL AND (noticed_at IS NOT NULL OR reminded_at IS NOT NULL) AND ($3='manager' OR teacher=$4) ORDER BY grade,section,period`,[a.school,date,a.role,a.id])).rows:[];
   if(a.role==='manager'&&alerts.length){const directory=canonicalDirectory?await canonicalDirectory(c,a,{lockStage:false}):null;for(const alert of alerts){const name=alert.teacher===a.id?'مدير المدرسة':directory?.displayName?.(alert.teacher);if(name)alert.teacherName=name;}}return {items:q.rows.map(r=>DTO(r,a)),alerts,offlineReplay:await replayReady(c)};
 })},
 action(session,b,scope=null,authority=null){return tx(async c=>{const a=await actor(c,session);if(!b||typeof b!=='object')fail(400,'Invalid input');const attendanceAction=['mark','mark-day','mark-leave','absence-evidence'].includes(b.action),proof=attendanceAction?await studentAuthority(c,session,a,scope,authority,b.date,'fill',{managerOnly:false}):null;if(authority&&(!attendanceAction||!proof||b.replay!==undefined||b.operationId!==undefined))fail(403,'الإجراء غير مصرح في التكليف.');if(!authority&&a.role==='manager'&&b.action==='submit'&&b.attendanceStatus!==undefined)await studentAuthority(c,session,a,scope,null,b.date,'fill');if(scope&&b.date!==undefined)await require('./academic-terms.cjs').lockCurrent(c,a,scope,b.date);await ready(c);const action=b.action;if(b.date!==undefined&&['mark','mark-day','mark-leave','absence-evidence','education-evidence','submit'].includes(action))await require('./reviewed-calendar.cjs').assertIncidentWorkingDay(c,a.school,b.date);
   const run=async()=>{
   if(['absence-evidence','education-evidence'].includes(action)){
    if(a.role!=='manager'&&!proof)fail(403,'Manager only');
    validDate(b.date);await closure.ensureOpen(c,a,b.date);const r=await read(c,a,b.student,b.date,true);
    if(action==='absence-evidence'&&r.state.dayDecision!=='absent'&&!r.state.slots.some(x=>x.status==='absent'))fail(409,'Actual absence required');
    const profile=r.state.profile||{},slots=action==='absence-evidence'?r.state.slots.filter(x=>op(x.period)):await permitted(c,a,r,r.state.slots),p=slots.find(x=>action==='absence-evidence'?(x.status==='absent'||r.state.dayDecision==='absent')&&(b.period===undefined||b.period===x.period):x.period===b.period);
    if(!profile.grade||!profile.section||!p)fail(409,'Prepared daily record required');
    const note=text(b.body,4000),attachments=packed(b.attachments);if(b.append===true&&action==='absence-evidence'){const previous=(await c.query("SELECT fields,attachments FROM hani_student_period_work WHERE school=$1 AND student=$2 AND day=$3 AND period=$4 AND teacher=$5 AND kind='absence-evidence' FOR UPDATE",[a.school,b.student,b.date,p.period,a.id])).rows[0];if(previous){const old=previous.fields?.note||'',notes=old.split('\n\n');const combined=note&&!notes.includes(note)?[old,note].filter(Boolean).join('\n\n'):old;if(combined.length>4000)fail(400,'الإفادة أطول من الحد');const seen=new Set((previous.attachments||[]).map(x=>x.sha256)),merged=[...(previous.attachments||[]),...attachments.filter(x=>!seen.has(x.sha256))];if(merged.length>10||merged.reduce((n,x)=>n+x.data.length,0)>7000000)fail(413,'المرفقات أكثر من الحد');attachments.splice(0,attachments.length,...merged);if(combined!==note){const result=await c.query("UPDATE hani_student_period_work SET fields=$1,attachments=$2,changed_at=now() WHERE school=$3 AND student=$4 AND day=$5 AND period=$6 AND teacher=$7 AND kind='absence-evidence' RETURNING *,day::text AS date",[JSON.stringify({note:combined}),JSON.stringify(attachments),a.school,b.student,b.date,p.period,a.id]);await audit(c,a,r.state,'manager-absence-evidence',r.version,proof);return DTO(result.rows[0],a);}}}
    if(!note&&!attachments.length)fail(400,'Evidence required');
    const q=await c.query(`INSERT INTO hani_student_period_work(id,school,student,day,grade,section,period,teacher,kind,status,fields,attachments) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'internal',$10,$11) ON CONFLICT(school,student,day,period,teacher,kind) DO UPDATE SET fields=EXCLUDED.fields,attachments=EXCLUDED.attachments,changed_at=now() RETURNING *,day::text AS date`,[randomUUID(),a.school,b.student,b.date,profile.grade,profile.section,p.period,a.id,action,JSON.stringify({note}),JSON.stringify(attachments)]);
    await audit(c,a,r.state,'manager-absence-evidence',r.version,proof);
    return DTO(q.rows[0],a);
   }
   if(['mark','mark-day','mark-leave'].includes(action)){validDate(b.date);return attendance(c,a,b,proof)}
   if(action==='submit'||action==='remind'){
    if(!activeStaff(a)||action==='remind'&&a.role!=='manager')fail(403,'Forbidden');
    validDate(b.date);gradeSection(b.grade,b.section);if(!op(b.period))fail(400,'Invalid period');
    if(action==='submit'&&b.attendanceStatus!==undefined)await closure.ensureOpen(c,a,b.date);const teacher=action==='remind'?b.teacher:a.id;
    const roster=(await assignments(c,a,b.date,b.grade,b.section,b.period)).filter(({p})=>p.teacher===teacher);
    if(!roster.length)fail(403,'Assigned period only');
    if(action==='remind'){await alert(c,a,{...b,teacher},'remind');return {status:'reminded'}}
    if(b.student!==undefined){
     const assignment=roster.find(x=>x.r.state.student===b.student);
     if(!assignment)fail(403,'Assigned student only');
     if(b.replay!==undefined||Object.hasOwn(b,'expectedWorkflowRevision')){
      const current=await read(c,a,b.student,b.date,true);
      if(current.version!==b.version)fail(409,'Revision conflict');
      const currentSlot=(await permitted(c,a,current,current.state.slots)).find(p=>p.period===b.period&&p.teacher===a.id);
      if(!currentSlot||current.state.profile?.grade!==b.grade||current.state.profile?.section!==b.section)fail(409,'Assignment changed');
      assignment.r=current;assignment.p=currentSlot;
      const expectedRevision=b.replay!==undefined?b.replay.expectedWorkflowRevision:b.expectedWorkflowRevision;
      if(expectedRevision!==null&&(typeof expectedRevision!=='string'||!/^\d{1,10}$/.test(expectedRevision)))fail(400,'Invalid workflow revision');
      if(expectedRevision!==null||Object.hasOwn(b,'expectedWorkflowRevision')){
       const previous=await c.query("SELECT xmin::text AS revision FROM hani_student_period_work WHERE school=$1 AND student=$2 AND day=$3 AND period=$4 AND teacher=$5 AND kind='educational' FOR UPDATE",[a.school,b.student,b.date,b.period,teacher]);
       if((previous.rows[0]?.revision??null)!==expectedRevision)fail(409,'Workflow revision conflict');
      }
     }
     const waitingNote=text(b.waitingNote);
     if(waitingNote&&!assignment.p.waiting?.reference)fail(409,'Waiting assignment required');
     const f=fields(b.fields),att=packed(b.attachments);
     let recorded=null;if(b.attendanceStatus!==undefined)recorded=await attendance(c,a,{...b,action:'mark',status:b.attendanceStatus});f.attendanceStatus=recorded?.state.slots.find(x=>x.period===b.period)?.status||assignment.p.status;
     const state=recorded?.state.slots.find(p=>p.period===b.period)?.status||assignment.p.status;
     if(!['present','partial'].includes(state)&&['participation','homework','recitation'].some(k=>f[k]&&!['unrecorded','not-applicable'].includes(f[k])))fail(409,'Academic marks require recorded presence');
     const q=await c.query(`INSERT INTO hani_student_period_work(id,school,student,day,grade,section,period,teacher,status,fields,waiting_note,waiting_ref,attachments) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'submitted',$9,$10,$11,$12) ON CONFLICT(school,student,day,period,teacher,kind) DO UPDATE SET fields=EXCLUDED.fields,waiting_note=EXCLUDED.waiting_note,waiting_ref=EXCLUDED.waiting_ref,attachments=CASE WHEN $15::boolean THEN EXCLUDED.attachments ELSE hani_student_period_work.attachments END,changed_at=now() WHERE hani_student_period_work.status='submitted' AND (NOT $13::boolean OR hani_student_period_work.xmin::text=$14) RETURNING *,xmin::text AS workflow_revision,day::text AS date`,[randomUUID(),a.school,b.student,b.date,b.grade,b.section,b.period,teacher,JSON.stringify(f),waitingNote||null,assignment.p.waiting?.reference||null,JSON.stringify(att),b.replay!==undefined||Object.hasOwn(b,'expectedWorkflowRevision'),b.replay?.expectedWorkflowRevision??b.expectedWorkflowRevision??null,b.attachments!==undefined]);
     if(!q.rowCount)fail(409,'Already reviewed');
     return {...DTO(q.rows[0],a),...(recorded||{})};
    }
    if(b.fields!==undefined||b.attachments!==undefined||b.waitingNote)fail(400,'Student required for evidence');
    await alert(c,a,{...b,teacher},'submit');return {status:'submitted'};
   }
   const r=await noteRow(c,a,b.noticeId,true);if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope,r.date);
   if(r.kind!=='educational')fail(403,'Internal evidence');
   let status,parent=r.parent,reply=r.parent_reply,signatureRequired=r.requires_signature;
   if(action==='internal-save'&&a.role==='manager'&&r.status==='submitted')status='internal';
   else if(action==='notify-parent'&&a.role==='manager'&&['submitted','internal'].includes(r.status)){if(b.requiresSignature!==undefined&&typeof b.requiresSignature!=='boolean')fail(400,'Invalid signature setting');signatureRequired=b.requiresSignature===true;parent=await link(c,a,r,b.parent);status='parent-notified'}
   else if(action==='parent-reply'&&a.role==='parent'&&r.status==='parent-notified'){
    const body=text(b.body,4000),attachments=packed(b.attachments),signature=b.signature||null;
    if(signature&&!validInk(signature))fail(400,'Invalid vector signature');
    if(signatureRequired&&!signature)fail(400,'Signature confirmation required');if(signature&&!signatureRequired)fail(400,'Signature was not requested');reply={body,attachments,signature:signature?{version:1,strokes:signature.strokes.map(({width,points})=>({width,points}))}:null};status='replied';
   }else if(action==='forward-reply'&&a.role==='manager'&&r.status==='replied')status='forwarded';
   else fail(403,'Forbidden transition');
   const q=await c.query('UPDATE hani_student_period_work SET status=$1,parent=$2,parent_reply=$3,requires_signature=$4,changed_at=now() WHERE school=$5 AND id=$6 RETURNING *,day::text AS date',[status,parent,reply?JSON.stringify(reply):null,signatureRequired,a.school,r.id]);
   return DTO(q.rows[0],a);
   };
   if(b.replay===undefined)return run();
   return applyReplay(c,a,b,run);
 })},
 file(session,id,fileId,scope=null){return tx(async c=>{const a=await actor(c,session);await ready(c);const r=await noteRow(c,a,id);if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope,r.date);const reply=a.role==='manager'||a.role==='parent'||a.role==='teacher'&&r.status==='forwarded'?r.parent_reply?.attachments:[];const x=[...r.attachments,...reply||[]].find(f=>f.id===fileId);if(!x)fail(404,'Attachment not found');return {name:x.name,mime:x.mime,bytes:Buffer.from(x.data,'base64')}})}
 };
}
module.exports={build,fields,pendingEducational};


