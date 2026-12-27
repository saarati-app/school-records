'use strict';
// An approved absence document is never reopened/overwritten by cancellation.
// A separately signed, archived decision supersedes it for ACTIVE views only.
const {createHash}=require('node:crypto'),policy=require('./sequential-policy.cjs');
const sha=v=>createHash('sha256').update(v).digest('hex'),fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const prefix='formal-absence-cancel-',waitingPrefix='formal-waiting-cancel-';
const idFor=(school,id,version,kind='absence')=>(kind==='waiting'?waitingPrefix:prefix)+sha(JSON.stringify([school,id,version]));
const duty=require('./staff-waiting-duty.cjs');
const waitingDigest=w=>sha(JSON.stringify([duty.fields(w),w.assignedBy,w.assignedAt,w.recordId]));
const absenceId=(school,key)=>'absence-'+sha(JSON.stringify([school,key]));
const factDigest=e=>sha(JSON.stringify([e.event_key,e.teacher,e.kind,e.from,e.to,e.note,e.created_by,e.created_at]));
const canonical=require('../v5-original/raw-central-sync-model.js').canonical;
const reasonOf=x=>{if(typeof x!=='string'||!x.trim()||x.trim().length>500||/[\p{Cc}\p{Cf}]/u.test(x.trim()))fail(400,'اكتب سبب الإلغاء الرسمي بحد أقصى ٥٠٠ حرف');return x.trim();};
function publicRef(r){const m=r.formalCancellation;return {id:r.id,version:r.version,original:m.originalRecord,originalVersion:m.originalVersion};}
function matching(r,original){
 const m=r?.formalCancellation,s=r?.slots?.[0],a=original?.accountability;
 if(!m||m.schema!==1||!['absence','waiting'].includes(m.kind)||!original||r.school!==original.school||m.originalRecord!==original.id||m.originalVersion!==original.version||r.id!==idFor(original.school,original.id,original.version,m.kind)||m.originalApprovalDigest!==original.approval?.digest||!original.approval||!policy.verify(original)||!policy.verify(r)||r.cancelled||r.history?.length||r.slots.length!==1||s.id!=='manager'||s.role!=='manager'||s.signedBy!==s.account||!policy.validInk(s.ink)||r.approval?.by!==s.account||!(/^[a-f0-9]{64}$/.test(m.originalPdfSha||''))||!(/^[a-f0-9]{64}$/.test(m.factDigest||''))||typeof m.reason!=='string'||!m.reason.trim())fail(409,'تعذر التحقق من قرار الإلغاء الرسمي');
 if(m.kind==='absence'){
  if(a?.schema!==1||absenceId(original.school,m.eventKey)!==original.id||m.teacher!==a.teacher||m.from!==a.from||m.to!==a.to)fail(409,'تعذر مطابقة أصل المساءلة');
 }else{
  const w=duty.row(original.school,original);
  if(!duty.same(w,m.waiting)||m.teacher!==w.cover||m.from!==w.date||m.to!==w.date||m.factDigest!==waitingDigest(w))fail(409,'تعذر مطابقة إسناد حصة الانتظار');
 }
 return m;
}
async function archived(c,school,r){
 const q=(await c.query('SELECT p.approval_digest,p.byte_digest,p.pdf FROM hani_sign_pdf_archive p JOIN hani_sign_records d ON d.id=p.record WHERE d.school=$1 AND p.record=$2 AND p.version=$3',[school,r.id,r.version])).rows[0];
 if(!q||!r.approval||!policy.verify(r)||q.approval_digest!==r.approval.digest||q.byte_digest!==sha(q.pdf))fail(409,'تعذر التحقق من النسخة الرسمية المؤرشفة');
 return q.byte_digest;
}
// A later whole-occurrence withdrawal may tombstone a previously approved
// original. Validate prior formal decisions against their exact immutable
// signed snapshot, not the new unsigned tombstone.
function referencedOriginal(original,decision){if(!original?.cancelled)return original;const v=decision?.formalCancellation?.originalVersion;return (original.history||[]).map(h=>h.snapshot).find(x=>x?.version===v&&x.approval)||original;}
async function lookup(c,school,original,{archive=false}={}){
 if(!original?.id||!original.accountability&&!original.waitingDuty)return null;
 const q=(await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'formalCancellation'->>'originalRecord'=$2",[school,original.id])).rows;
 if(!q.length)return null;if(q.length!==1)fail(409,'توجد قرارات إلغاء متعارضة؛ راجع الأرشيف');
 const cancellation=q[0].state,source=referencedOriginal(original,cancellation),m=matching(cancellation,source);
 if(archive){if(await archived(c,school,source)!==m.originalPdfSha)fail(409,'بصمة أصل المساءلة لا تطابق قرار الإلغاء');await archived(c,school,cancellation);}
 return cancellation;
}
async function links(c,school,records){
 // Batched so manager tasks/archives never need one query per visible record.
 const originals=new Map(records.filter(r=>r.accountability?.schema===1||r.waitingDuty?.schema===1).map(r=>[r.id,r])),out=new Map();
 if(!originals.size)return out;
 const q=(await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'formalCancellation'->>'originalRecord'=ANY($2::text[])",[school,[...originals.keys()]])).rows;
 for(const {state:r} of q){const old=originals.get(r.formalCancellation?.originalRecord);matching(r,referencedOriginal(old,r));if(out.has(old.id))fail(409,'توجد قرارات إلغاء متعارضة');out.set(old.id,r);}
 return out;
}
async function cancel(c,a,b,{numbering=false,scope=null,resolveNames=null,requireApprovalStamp=false}={}){
 if(a.role!=='manager'||b?.expectedAccount!==a.id)fail(403,'Manager only');
 if(typeof b.record!=='string'||!/^absence-[a-f0-9]{64}$/.test(b.record)||!Number.isSafeInteger(b.version)||b.version<1)fail(400,'حدد نسخة المساءلة المعتمدة');
 if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope);
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
 const original=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,b.record])).rows[0]?.state,m=original?.accountability;
 if(!original||m?.schema!==1||original.cancelled||original.version!==b.version||!original.approval||!policy.verify(original))fail(409,'المساءلة ليست نسخة رسمية معتمدة مطابقة؛ أعد فتحها');
 if(scope)require('./academic-terms.cjs').checkDates(scope,m.from,m.to);
 const originalPdfSha=await archived(c,a.school,original),prior=await lookup(c,a.school,original,{archive:true});
 const preflight={original:original.id,originalVersion:original.version,preservesFact:true,preservesWaiting:true,preservesOriginal:true,...(requireApprovalStamp?{approvalStampRequired:true}:{})};
 if(prior){
  if(b.checkOnly===true)return {...preflight,allowed:false,existing:true,formalCancellation:publicRef(prior)};
  if(b.confirmed!==true||reasonOf(b.reason)!==prior.formalCancellation.reason||prior.slots[0].account!==a.id||!policy.validInk(b.ink)||JSON.stringify(canonical(b.ink))!==JSON.stringify(canonical(prior.slots[0].ink)))fail(409,'تم إصدار قرار إلغاء رسمي سابق؛ لم يُعد إصداره');
  return {record:prior,original:original.id,existing:true};
 }
 const facts=(await c.query("SELECT event_key,teacher,kind,from_day::text AS \"from\",to_day::text AS \"to\",note,created_by,created_at FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day=$3 AND to_day=$4 FOR UPDATE",[a.school,m.teacher,m.from,m.to])).rows.filter(e=>absenceId(a.school,e.event_key)===original.id);
 if(facts.length!==1)fail(409,'لم تتطابق الواقعة الأصلية؛ لم يلغ شيء');
 const fact=facts[0];
 if(b.checkOnly===true)return {...preflight,allowed:true,existing:false};
 if(b.confirmed!==true||!policy.validInk(b.ink))fail(400,'أكد الإلغاء الرسمي ووقّع بتوقيع المدير');
 const names=resolveNames?await resolveNames(c,a,m.teacher):{}; const reason=reasonOf(b.reason),id=idFor(a.school,original.id,original.version),body='قرار إلغاء رسمي للمساءلة المعتمدة\nسبب الإلغاء: '+reason+'\nتبقى واقعة الغياب والانتظار والمستندات الموقعة محفوظة. هذا القرار يلغي المساءلة الأصلية فقط.';
 let next=policy.create(a,id,body,[{id:'manager',account:a.id,role:'manager'}]);
 next.formalCancellation={schema:1,schoolName:(await require('./school-profile-pdf.cjs').profile(c,a)).schoolName,kind:'absence',originalRecord:original.id,originalVersion:original.version,originalNumber:original.transactionNumber||null,originalApprovalDigest:original.approval.digest,originalPdfSha,eventKey:fact.event_key,factDigest:factDigest(fact),teacher:m.teacher,teacherName:m.teacherName||null,managerName:names.managerName||null,from:m.from,to:m.to,reason};
 const oversight=require('./supervisor-record-access.cjs');next.supervisorVisibility=oversight.mode(original);if(original.readGrants)next.readGrants=JSON.parse(JSON.stringify(original.readGrants));if(original.supervisorExclusions)next.supervisorExclusions=[...original.supervisorExclusions];
 if(numbering)next.transactionNumber=await require('./document-numbers.cjs').assign(c,a,id);
 const initial=next;next=policy.sign(a,next,next.version,'manager',b.ink,'remote',1);const signed=next;next=policy.approve(a,next,next.version,undefined,requireApprovalStamp?await require('./approval-stamp.cjs').saved(c,a,b):null);
 matching(next,original);
 const pdf=await require('./sequential-pdf.cjs').exportApproved(next);
 await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[id,a.school,next.version,JSON.stringify(next)]);
 await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,next.version,next.approval.digest,sha(pdf),pdf]);
 for(const [action,version] of [['create-formal-cancellation',initial.version],['sign-formal-cancellation',signed.version],['approve-formal-cancellation',next.version]])await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,action,version]);
 return {record:next,original:original.id,existing:false};
}

 // Verify every prepared pupil in this exact class/period still points to the
 // same factual assignment. Canonical classes without pupils retain the typed
 // duty only. No attendance row, timetable, or coverage is modified.
 async function waitingProof(c,a,original){
  const w=duty.row(a.school,original),same=(await duty.read(c,a.school,w.date,w.date)).filter(x=>x.recordId===original.id);
  if(same.length!==1||!duty.same(same[0],w))fail(409,'تعذر مطابقة إسناد الانتظار؛ لم يتغير شيء');
  const days=(await c.query("SELECT state FROM hani_student_days WHERE school=$1 AND day=$2",[a.school,w.date])).rows;
  for(const {state} of days){
   if(state?.profile?.grade!==w.grade||state?.profile?.section!==w.section)continue;
   const slot=(state.slots||[]).find(p=>p.period===w.period);
   if(!slot||slot.teacher!==w.cover||slot.waiting?.cover!==w.cover||slot.waiting?.original!==w.original||slot.waiting?.reference!==w.reference||slot.subject!==w.subject||slot.start!==w.start||slot.end!==w.end)fail(409,'تعارض إسناد الانتظار مع سجل الطالب؛ يلزم تصحيح رسمي مستقل');
  }
  return w;
 }
 async function cancelWaiting(c,a,b,{numbering=false,scope=null,resolveNames=null,requireApprovalStamp=false}={}){
  if(a.role!=='manager'||b?.expectedAccount!==a.id)fail(403,'Manager only');
  if(typeof b.record!=='string'||!/^waiting-[a-f0-9]{64}$/.test(b.record)||!Number.isSafeInteger(b.version)||b.version<1)fail(400,'حدد نسخة مستند الانتظار المعتمد');
  if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope);
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
  const original=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,b.record])).rows[0]?.state;
  if(!original||!original.waitingDuty||original.cancelled||original.version!==b.version||!original.approval||!policy.verify(original))fail(409,'مستند الانتظار ليس نسخة معتمدة مطابقة؛ أعد فتحه');
  const dutyRow=duty.row(a.school,original);if(scope)require('./academic-terms.cjs').checkDates(scope,dutyRow.date,dutyRow.date);
  const originalPdfSha=await archived(c,a.school,original),prior=await lookup(c,a.school,original,{archive:true}),preflight={original:original.id,originalVersion:original.version,preservesFact:true,preservesWaiting:true,preservesOriginal:true,documentOnly:true,...(requireApprovalStamp?{approvalStampRequired:true}:{})};
  if(prior){
   if(b.checkOnly===true)return {...preflight,allowed:false,existing:true,formalCancellation:publicRef(prior)};
   if(b.confirmed!==true||reasonOf(b.reason)!==prior.formalCancellation.reason||prior.slots[0].account!==a.id||!policy.validInk(b.ink)||JSON.stringify(canonical(b.ink))!==JSON.stringify(canonical(prior.slots[0].ink)))fail(409,'تم إصدار قرار إلغاء رسمي سابق');
   return {record:prior,original:original.id,existing:true};
  }
  const w=await waitingProof(c,a,original);
  if(b.checkOnly===true)return {...preflight,allowed:true,existing:false};
  if(b.confirmed!==true||!policy.validInk(b.ink))fail(400,'أكد إلغاء المستند فقط ووقّع بتوقيع المدير');
  const reason=reasonOf(b.reason),id=idFor(a.school,original.id,original.version,'waiting'),body='قرار إلغاء رسمي لمستند حصة انتظار\nسبب الإلغاء: '+reason+'\nيبقى الإسناد الفعلي والحضور وأعمال المتابعة محفوظة؛ لا يعني القرار إلغاء الحصة أو إعادة الإسناد.';
  const names=resolveNames?await resolveNames(c,a,w.cover):{},absent=resolveNames?await resolveNames(c,a,w.original):{};
  let next=policy.create(a,id,body,[{id:'manager',account:a.id,role:'manager'}]);
  next.formalCancellation={schema:1,schoolName:(await require('./school-profile-pdf.cjs').profile(c,a)).schoolName,kind:'waiting',originalRecord:original.id,originalVersion:original.version,originalNumber:original.transactionNumber||null,originalApprovalDigest:original.approval.digest,originalPdfSha,factDigest:waitingDigest(w),waiting:duty.fields(w),teacher:w.cover,teacherName:names.teacherName||names.managerName||null,originalTeacherName:absent.teacherName||null,managerName:names.managerName||null,from:w.date,to:w.date,reason};
  const oversight=require('./supervisor-record-access.cjs');next.supervisorVisibility=oversight.mode(original);if(original.readGrants)next.readGrants=JSON.parse(JSON.stringify(original.readGrants));if(original.supervisorExclusions)next.supervisorExclusions=[...original.supervisorExclusions];
  if(numbering)next.transactionNumber=await require('./document-numbers.cjs').assign(c,a,id);
  const initial=next;next=policy.sign(a,next,next.version,'manager',b.ink,'remote',1);const signed=next;next=policy.approve(a,next,next.version,undefined,requireApprovalStamp?await require('./approval-stamp.cjs').saved(c,a,b):null);matching(next,original);
  const pdf=await require('./sequential-pdf.cjs').exportApproved(next);
  await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[id,a.school,next.version,JSON.stringify(next)]);
  await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,next.version,next.approval.digest,sha(pdf),pdf]);
  for(const [action,version] of [['create-formal-cancellation',initial.version],['sign-formal-cancellation',signed.version],['approve-formal-cancellation',next.version]])await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,action,version]);
  return {record:next,original:original.id,existing:false};
 }
module.exports={prefix,waitingPrefix,idFor,lookup,links,publicRef,factDigest,cancel,cancelWaiting,waitingProof,waitingDigest};
