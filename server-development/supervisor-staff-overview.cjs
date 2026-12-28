'use strict';
// Read-only projection of the school-approved staff facts; no student joins,
// raw HR notes or attachment bytes, no account identifiers in the directory.
const {createHash,createHmac,randomBytes}=require('node:crypto'),policy=require('./sequential-policy.cjs'),oversight=require('./supervisor-record-access.cjs'),terms=require('./academic-terms.cjs'),formal=require('./formal-absence-cancellation.cjs'),waiting=require('./staff-waiting-duty.cjs'),calendar=require('./reviewed-calendar.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const clean=v=>typeof v==='string'&&!/[\p{Cc}\p{Cf}]/u.test(v)&&!/(?:[\p{Nd}][\s-]*){10,}/u.test(v)?v.trim().slice(0,160):'';
const projectionSecret=randomBytes(32),opaque=(school,kind,id)=>createHmac('sha256',projectionSecret).update(JSON.stringify([school,kind,id])).digest('hex').slice(0,24);
const eventRecord=(school,key)=>'absence-'+createHash('sha256').update(JSON.stringify([school,key])).digest('hex');
const safeRead=(a,r)=>r?.school===a.school&&!r.cancelled&&!r.formalCancellation&&!r.student&&!r.paperAttendance&&!r.appreciation&&!r.cleanDocument&&Array.isArray(r.slots)&&r.slots.length>0&&r.slots.every(x=>['teacher','manager'].includes(x.role))&&r.approval&&policy.verify(r)&&oversight.canRead(a,r);
const isStaffRecord=r=>!!(r?.accountability||r?.waitingDuty||r?.waitingReissue||r?.formalCancellation&&['absence','waiting'].includes(r.formalCancellation.kind)||/^(?:absence-|waiting-|formal-(?:absence|waiting)-cancel-)/.test(r?.id||''));
function datesFor(from,to,closures){const dates=[];for(let time=Date.parse(from+'T12:00:00Z'),last=Date.parse(to+'T12:00:00Z');time<=last;time+=86400000){const day=new Date(time).toISOString().slice(0,10);if(!calendar.closedOn(closures,day,'staff'))dates.push(day);}return dates;}
function safeAbsencePdf(r){const a=r.accountability;return !r.source&&!a.attachments?.length&&!a.correctionNote&&!a.rejectionReason&&!a.issuerAuthority&&!a.decisionAuthority&&['','لا يوجد','لا توجد إفادة إضافية','تم الاطلاع'].includes((a.reply||'').trim())&&(!a.decision||/^(?:قبول العذر|عدم قبول العذر) — (?:غياب بعذر|غياب دون عذر|إجازة اضطرارية|إجازة رياضية)$/.test(a.decision))&&[a.teacherName,a.managerName,a.schoolName,a.jobCadre,a.rankLevel].every(x=>!x||!!clean(x));}
async function load(pool,session,scope){
 if(!scope||![1,2].includes(Number(scope.semester))||!scope.from||!scope.to||!Number.isSafeInteger(scope.revision))fail(403,'العرض متاح للفصل الدراسي المعتمد فقط.');
 const c=await pool.connect();try{
 await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true AND role='supervisor'",[session.id])).rows[0];if(!a||session.role!=='supervisor'||session.school!==a.school)fail(403,'العرض للمشرف في مدرسته فقط.');
 const term=(await c.query('SELECT revision,from_day::text AS "from",to_day::text AS "to" FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=$3',[a.school,scope.academicYear,scope.semester])).rows[0];if(!term||term.revision!==scope.revision||term.from!==scope.from||term.to!==scope.to)fail(409,'تغير الفصل المعتمد؛ أعد فتح الشاشة.');
 const raw=(await c.query("SELECT id,version,state FROM hani_sign_records WHERE school=$1 AND (state?'accountability' OR state?'waitingDuty' OR state?'waitingReissue') AND jsonb_typeof(state->'approval')='object' AND NOT(state?'cancelled') ORDER BY id LIMIT 1001",[a.school])).rows;if(raw.length>1000)fail(413,'عدد السجلات كبير؛ يلزم مراجعة النطاق.');
 const candidates=raw.filter(x=>x.id===x.state.id&&x.version===x.state.version&&safeRead(a,x.state)).map(x=>x.state),visible=await terms.filterRecords(c,a,scope,candidates),links=await formal.links(c,a.school,visible);
 // Match attendance records to the exact existing central ledger fact, not any
 // unsigned report, and use canonical waitingDuty only (no pupil/day rows).
 const ledger=(await c.query("SELECT event_key,teacher,from_day::text AS first,to_day::text AS last FROM hani_staff_ledger WHERE school=$1 AND kind='absence' AND from_day>=$2 AND to_day<=$3",[a.school,term.from,term.to])).rows,byEvent=new Map(ledger.map(x=>[eventRecord(a.school,x.event_key),x]));
 const names=await require('./notification-document-details.cjs').staffNames(c,a.school);
 const accounts=(await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND role IN ('teacher','manager')",[a.school])).rows,roles=new Map(accounts.map(x=>[x.id,x.role]));
 const teacherMap=new Map();function teacher(id){if(!roles.has(id))return null;if(!teacherMap.has(id))teacherMap.set(id,{key:'t-'+opaque(a.school,'teacher',id),name:roles.get(id)==='manager'?'مدير المدرسة':names.get(id)||'معلم غير مرتبط'});return teacherMap.get(id);}
 const calendarReady=(await c.query("SELECT to_regclass('public.hani_staff_evidence') IS NOT NULL AS ready")).rows[0]?.ready,closures=calendarReady?await calendar.closures(c,a.school,term.from,term.to):[];
 const records=[],seen=new Set(),archive=(await c.query("SELECT record,version,approval_digest,byte_digest FROM hani_sign_pdf_archive WHERE record=ANY($1::text[])",[visible.map(r=>r.id)])).rows,archives=new Map(archive.map(x=>[x.record+'@'+x.version,x]));
 function pdfRef(r,safe){const p=archives.get(r.id+'@'+r.version);return safe&&p?.approval_digest===r.approval.digest&&/^[a-f0-9]{64}$/.test(p.byte_digest)?{id:r.id,version:r.version}:null;}
 for(const r of visible){
  if(links.has(r.id))continue;
  if(r.accountability?.schema===1){
   const x=r.accountability,e=byEvent.get(r.id);
   if(!e||e.teacher!==x.teacher||e.first!==x.from||e.last!==x.to||!terms.contained(scope,x.from,x.to)||roles.get(x.teacher)!=='teacher')continue;
   const member=teacher(x.teacher);if(!member)continue;const days=datesFor(x.from,x.to,closures);if(!days.length)continue;
   const key=JSON.stringify(['absence',x.teacher,x.from,x.to]);if(seen.has(key))continue;seen.add(key);
   records.push({key:'r-'+opaque(a.school,'record',r.id),kind:'absence',teacher:member.key,from:x.from,to:x.to,days,response:x.reply?'إفادة المعلم محفوظة ومعتمدة':'اعتمدت المساءلة',decision:x.excuseAccepted===true?'قبول العذر':x.excuseAccepted===false?'عدم قبول العذر':'قرار معتمد',pdf:pdfRef(r,safeAbsencePdf(r))});
  }else{
   let w,fact=r.id;
   try{if(r.waitingDuty?.schema===1)w=waiting.row(a.school,r);else if(r.waitingReissue?.schema===1){const re=require('./waiting-document-reissue.cjs'),m=re.shape(r);const original=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,m.originalRecord])).rows[0]?.state;if(!safeRead(a,original))continue;const cancelled=await formal.lookup(c,a.school,original);if(!cancelled||!(await re.find(c,a.school,original,cancelled))?.approval)continue;w=m.waiting;fact=original.id;}else continue;}catch(e){if(e.status===409)continue;throw e;}
   if(!terms.contained(scope,w.date,w.date)||roles.get(w.original)!=='teacher'||!roles.has(w.cover))continue;
   const original=teacher(w.original),cover=teacher(w.cover);if(!original||!cover)continue;
   const key='waiting:'+fact;if(seen.has(key))continue;seen.add(key);
   records.push({key:'r-'+opaque(a.school,'record',fact),kind:'waiting',teacher:original.key,cover:cover.key,from:w.date,to:w.date,days:[w.date],period:w.period,grade:w.grade,section:clean(w.section)||'—',subject:clean(w.subject)||'—',response:'إقرار الانتظار معتمد',pdf:pdfRef(r,!!clean(w.subject)&&!!clean(w.section)&&!!r.source&&names.has(w.original)&&(roles.get(w.cover)==='manager'||names.has(w.cover)))});
  }
 }
 const dates=[...new Set(records.flatMap(r=>r.days))].sort().reverse(),teacherKeys=new Set(records.flatMap(r=>[r.teacher,r.cover]).filter(Boolean));
 const result={enabled:true,term:{academicYear:scope.academicYear,semester:scope.semester},dates,teachers:[...teacherMap.values()].filter(x=>teacherKeys.has(x.key)).sort((x,y)=>x.name.localeCompare(y.name,'ar')),records};
 await c.query('COMMIT');return result;
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
module.exports={load,isStaffRecord};
