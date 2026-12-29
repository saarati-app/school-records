'use strict';
// Withdraw the source occurrence and every exact unapproved derivative in one
// transaction. The cancelled accountability retains the complete source event
// and the original signed state; only the active ledger index is removed.
const {createHash}=require('node:crypto'),dutyModule=require('./staff-waiting-duty.cjs'),formal=require('./formal-absence-cancellation.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const idFor=(school,key)=>'absence-'+createHash('sha256').update(JSON.stringify([school,key])).digest('hex');
const validReason=v=>typeof v==='string'&&v.trim()&&v.trim().length<=500&&!/[\u0000-\u001f\u007f]/u.test(v.trim());
async function rejectWithdrawn(c,a,key){const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,idFor(a.school,key)])).rows[0]?.state;if(r?.cancelled||r?.approval&&await formal.lookup(c,a.school,r))fail(409,'هذا الغياب ألغي سابقًا؛ أنشئ واقعة جديدة من شاشة التسجيل');}
const nextKey=(key,id,version)=>'ui-absence-'+createHash('sha256').update(JSON.stringify([key,id,version])).digest('hex');
const sameFact=(e,r)=>r?.accountability?.schema===1&&r.accountability.teacher===e.teacher&&r.accountability.from===e.from&&r.accountability.to===e.to;
const eligible=r=>r?.withdrawnAccountabilityOnly===true&&r.cancelled?.source==='staff-absence-withdrawal'&&!r.approval&&(r.simpleCancellation===true||!r.history?.some(x=>x.snapshot?.approval));
async function currentExact(c,a,e){return (await c.query("SELECT event_key,teacher,kind,from_day::text AS \"from\",to_day::text AS \"to\",note,created_by,created_at FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day=$3 AND to_day=$4 FOR UPDATE",[a.school,e.teacher,e.from,e.to])).rows;}
async function successorEvents(c,a,events){
 const out=[];
 for(const supplied of events){
  // Never interpret a client-supplied predecessor as authoritative.
  const {reissueOf:_ignored,...e}=supplied,rows=await currentExact(c,a,e);
  if(rows.length>1)fail(409,'تعارض أكثر من واقعة غياب؛ راجع الأرشيف');
  if(rows.length===1){
   const fact=rows[0],oldId=idFor(a.school,fact.event_key),old=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,oldId])).rows[0]?.state;
   const official=old?.approval?await formal.lookup(c,a.school,old,{archive:true}):null;
   if(eligible(old)||official){
    if(!sameFact(e,old)||e.note.trim()&&fact.note!==e.note.trim()||official&&official.formalCancellation.factDigest!==formal.factDigest(fact))fail(409,'بيانات الغياب المحفوظ مختلفة؛ افتح الواقعة الأصلية');
    const defining=official||old;
    out.push({...e,note:fact.note,key:nextKey(fact.event_key,defining.id,defining.version),reissueOf:oldId});continue;
   }
  }
  let key=e.key;
  for(let i=0;i<50;i++){
   const id=idFor(a.school,key),r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,id])).rows[0]?.state;
   if(!r?.cancelled){out.push({...e,key});break;}
   if(!sameFact(e,r)||(!eligible(r)&&r.withdrawnAbsence?.event_key!==key))fail(409,'تعارض هوية واقعة ملغاة؛ راجع الأرشيف');
   key=nextKey(key,id,r.version);
   if(i===49)fail(409,'عدد كبير من الإلغاءات؛ راجع الأرشيف');
  }
 }
 return out.sort((a,b)=>a.key.localeCompare(b.key));
}
// A document-only cancellation retained the event and all other derivatives.
// Reissue moves ONLY the active ledger's key, preserving its original timestamp,
// author, teacher, dates and note. The old record is never changed or reopened.
async function reissueLedger(c,a,e){
 const rows=await currentExact(c,a,e);if(rows.length!==1)fail(409,'لم تعد واقعة الغياب الأصلية موجودة؛ أعد مراجعة خطة الغياب');
 const fact=rows[0],id=idFor(a.school,fact.event_key),r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows[0]?.state;
 const official=r?.approval?await formal.lookup(c,a.school,r,{archive:true}):null,defining=official||r;
 if(e.reissueOf!==id||!defining||!eligible(r)&&!official||!sameFact(e,r)||fact.note!==e.note.trim()||nextKey(fact.event_key,defining.id,defining.version)!==e.key||official&&official.formalCancellation.factDigest!==formal.factDigest(fact))fail(409,'تغيرت المساءلة الملغاة؛ أعد مراجعة خطة الغياب');
 if(!official&&r.simpleCancellation!==true&&(await c.query('SELECT 1 FROM hani_sign_pdf_archive WHERE record=$1 LIMIT 1',[id])).rowCount)fail(409,'المساءلة الأصلية لها أصل معتمد؛ يلزم تصحيح رسمي');
 const q=await c.query("UPDATE hani_staff_ledger SET event_key=$3 WHERE school=$1 AND event_key=$2 AND kind='absence' RETURNING event_key",[a.school,fact.event_key,e.key]);if(q.rowCount!==1)fail(409,'تغيرت واقعة الغياب؛ أعد مراجعتها');
 return {key:e.key,created:true,reissueOf:id,...(official||r.accountability.preservedOccurrence===true||r.simpleCancellation===true&&r.history?.some(h=>h.snapshot?.approval)?{preservedOccurrence:true,previousFormalCancellation:official?.id||r.accountability.previousFormalCancellation}: {})};
}
async function mark(c,a,r,reason,stamp,extra,action){const n={...r,...extra,version:r.version+1,cancelled:((action==='reconcile-withdrawn-waiting-occurrence'||action==='reconcile-confirmed-legacy-absence')&&r.cancelled)?r.cancelled:{by:a.id,at:stamp,reason,source:'staff-absence-withdrawal'}};const q=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[n.version,JSON.stringify(n),r.id,a.school,r.version]);if(q.rowCount!==1)fail(409,'تغير المستند أثناء الإلغاء');await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[r.id,a.school,a.id,action,n.version]);return n;}
// Active pending alerts are signaled by the nullable notice/reminder timestamps.
// The deployed role may UPDATE but may not DELETE this table. Retire only the
// exact canceled duty's open alert, preserving submitted evidence and the key
// for a later legitimately re-assigned period.
async function retirePendingAlert(c,a,d){await c.query('UPDATE hani_student_period_alerts SET noticed_at=NULL,reminded_at=NULL WHERE school=$1 AND day=$2 AND grade=$3 AND section=$4 AND period=$5 AND teacher=$6 AND submitted_at IS NULL AND (noticed_at IS NOT NULL OR reminded_at IS NOT NULL)',[a.school,d.date,d.grade,d.section,d.period,d.cover]);}
async function withdraw(c,a,b,{simple=false}={}){
 if(a.role!=='manager'||b?.expectedAccount!==a.id)fail(403,'Manager only');
 if(typeof b.record!=='string'||!/^absence-[a-f0-9]{64}$/.test(b.record)||!Number.isInteger(b.version)||b.version<1||!validReason(b.reason))fail(400,'حدد المساءلة وسبب الإلغاء');
 const reason=b.reason.trim(),accountabilityOnly=b.accountabilityOnly===true;if(b.accountabilityOnly!==undefined&&typeof b.accountabilityOnly!=='boolean')fail(400,'حدد نوع الإلغاء');await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
 const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,b.record])).rows[0]?.state;if(!r)fail(404,'Record not found');
 if(r.cancelled){if(r.cancelled.source==='staff-absence-withdrawal'&&r.cancelled.by===a.id&&r.cancelled.reason===reason&&[r.version,r.version-1].includes(b.version)&&r.withdrawnAbsence&&!accountabilityOnly&&!r.withdrawnAccountabilityOnly)return {record:r,waiting:r.withdrawnWaiting||[],restoredSlots:r.withdrawnSlots||0,existing:true};if(r.cancelled.source==='staff-absence-withdrawal'&&r.cancelled.by===a.id&&r.cancelled.reason===reason&&accountabilityOnly&&r.withdrawnAccountabilityOnly===true&&[r.version,r.version-1].includes(b.version))return {record:r,waiting:[],restoredSlots:0,accountabilityOnly:true,existing:true};fail(409,'المساءلة ملغاة بالفعل');}
 if(r.version!==b.version)fail(409,'تغيرت المساءلة؛ أعد فتحها');
 if(r.approval||r.history?.some(x=>x.snapshot?.approval))fail(409,'المساءلة معتمدة أو لها أصل معتمد؛ يلزم تصحيح رسمي منفصل');
 const m=r.accountability;if(m?.preservedOccurrence===true&&!accountabilityOnly)fail(409,'هذه الواقعة لها أصل معتمد ألغي رسميًا؛ ألغ المساءلة فقط للحفاظ على الواقعة');if(m?.schema!==1||r.slots?.length!==2||r.slots[1].account!==m.teacher||r.slots[1].role!=='teacher')fail(409,'لا يمكن تأكيد ارتباط المساءلة بواقعة الغياب الأصلية');
 const rows=(await c.query("SELECT event_key,teacher,kind,from_day::text AS \"from\",to_day::text AS \"to\",note,created_by,created_at FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day=$3 AND to_day=$4 FOR UPDATE",[a.school,m.teacher,m.from,m.to])).rows.filter(e=>idFor(a.school,e.event_key)===r.id);
 if(rows.length!==1)fail(409,'لم تتطابق واقعة الغياب الأصلية؛ لم يلغ شيء');const event=rows[0];
 // Explicit document-only withdrawal: preserve the actual absence occurrence,
 // all waiting assignments, student records and signed archives without rewrites.
 if(accountabilityOnly){
  if((await c.query('SELECT 1 FROM hani_sign_pdf_archive WHERE record=$1 LIMIT 1',[r.id])).rowCount)fail(409,'المساءلة لها أصل مؤرشف؛ يلزم تصحيح رسمي منفصل');
  const requiresFormal=!!r.slots[1].ink;
  if(b.checkOnly===true)return {requiresFormal,accountabilityOnly:true,waitingCount:0,restoredSlots:0};
  if(requiresFormal&&b.formal!==true)fail(409,'أكد إلغاء المساءلة مع حفظ التوقيع السابق');
  const record=await mark(c,a,r,reason,new Date().toISOString(),{withdrawnAccountabilityOnly:true,...(simple?{simpleCancellation:true}:{})},'withdraw-accountability-only');
  return {record,waiting:[],restoredSlots:0,accountabilityOnly:true,existing:false};
 }
 for(let i=0;i<5;i++)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),18400+$2::integer)',[a.school,i]);
 for(let t=Date.parse(event.from+'T12:00:00Z');t<=Date.parse(event.to+'T12:00:00Z');t+=86400000)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[a.school,new Date(t).toISOString().slice(0,10)]);
 const duties=(await dutyModule.read(c,a.school,event.from,event.to)).filter(d=>d.original===event.teacher),dutyRows=duties.length?(await c.query('SELECT id,state FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[]) ORDER BY id FOR UPDATE',[a.school,duties.map(x=>x.recordId)])).rows:[];
 if(dutyRows.length!==duties.length)fail(409,'تغيرت وثائق الانتظار');for(const d of dutyRows){if(d.state.approval||d.state.history?.some(x=>x.snapshot?.approval)||d.state.cancelled||!dutyModule.same(dutyModule.row(a.school,d.state),duties.find(x=>x.recordId===d.id)))fail(409,'يوجد انتظار معتمد أو تغير أصل تكليفه؛ يلزم تصحيح رسمي منفصل');}
 const requiresFormal=!!r.slots[1].ink||dutyRows.some(x=>x.state.slots.some(s=>s.ink));
 const records=(await c.query('SELECT day::text AS date,student,state,version FROM hani_student_days WHERE school=$1 AND day BETWEEN $2 AND $3 ORDER BY day,student FOR UPDATE',[a.school,event.from,event.to])).rows,changes=[];
 const hasWork=(await c.query("SELECT to_regclass('public.hani_student_period_work') IS NOT NULL AS work,to_regclass('public.hani_student_period_alerts') IS NOT NULL AS alerts,to_regclass('public.hani_staff_account_bindings') IS NOT NULL AS bindings")).rows[0],original=(await c.query("SELECT 1 FROM hani_sign_accounts WHERE school=$1 AND id=$2 AND role='teacher' AND active=true FOR SHARE",[a.school,event.teacher])).rowCount;
 if(duties.length&&!original)fail(409,'حساب المعلم الأصلي غير متاح؛ راجع الإسناد قبل الإلغاء');
 const bySlot=(day,grade,section,period)=>duties.find(d=>d.date===day&&d.grade===grade&&d.section===section&&d.period===period);
 for(const row of records){const grade=row.state.profile?.grade,section=row.state.profile?.section,targets=[];
  for(const p of row.state.slots||[]){const d=bySlot(row.date,grade,section,p.period),related=p.waiting?.original===event.teacher;if(!d&&!related)continue;
   if(!d||!related||p.teacher!==d.cover||p.waiting?.reference!==d.reference||p.waiting?.cover!==d.cover||p.start!==d.start||p.end!==d.end||p.subject!==d.subject)fail(409,'تعارض انتظار سابق مع سجل الطالب؛ يلزم مراجعة مستقلة');
   if(p.status!=='unrecorded'||p.followup||p.leftDuring||row.state.dayDecision||row.state.leave)fail(409,'بدأ توثيق الحضور لهذه الحصة؛ لا يجوز إلغاء أثره تلقائياً');
   if(hasWork.work&&(await c.query('SELECT 1 FROM hani_student_period_work WHERE school=$1 AND student=$2 AND day=$3 AND period=$4 AND teacher=$5 LIMIT 1',[a.school,row.student,row.date,p.period,d.cover])).rowCount)fail(409,'وردت متابعة للحصة؛ يلزم تصحيح رسمي');
   if((await c.query('SELECT 1 FROM hani_student_messages WHERE school=$1 AND student=$2 AND day=$3 AND period=$4 AND sender=$5 LIMIT 1',[a.school,row.student,row.date,p.period,d.cover])).rowCount)fail(409,'وردت مراسلة مرتبطة بالحصة؛ يلزم تصحيح رسمي');
   if(hasWork.alerts&&(await c.query('SELECT 1 FROM hani_student_period_alerts WHERE school=$1 AND day=$2 AND grade=$3 AND section=$4 AND period=$5 AND teacher=$6 AND submitted_at IS NOT NULL',[a.school,row.date,grade,section,p.period,d.cover])).rowCount)fail(409,'تم تسليم متابعة الحصة؛ يلزم تصحيح رسمي');
   const weekday=new Date(row.date+'T12:00:00Z').getUTCDay(),periods=(await c.query('SELECT periods FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND weekday=$4 AND effective<=$5 ORDER BY effective DESC LIMIT 1',[a.school,grade,section,weekday,row.date])).rows[0]?.periods,canonical=periods?.find(x=>x.period===p.period);
   let canonicalTeacher=canonical?.teacher;if(canonicalTeacher&&canonicalTeacher!==event.teacher&&hasWork.bindings){const link=(await c.query('SELECT account FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2',[a.school,canonicalTeacher])).rows;if(link.length===1)canonicalTeacher=link[0].account;}
   if(canonicalTeacher!==event.teacher||canonical.start!==p.start||canonical.end!==p.end||canonical.subject!==p.subject)fail(409,'تغير الجدول المعتمد لهذه الحصة؛ راجع الإسناد قبل الإلغاء');targets.push(p.period);
  }if(targets.length)changes.push({row,targets});
 }
 for(const date of new Set(changes.map(x=>x.row.date)))await require('./student-day-closure.cjs').ensureOpen(c,a,date,{locked:true});if(b.checkOnly===true)return {requiresFormal,waitingCount:duties.length,restoredSlots:changes.reduce((n,x)=>n+x.targets.length,0)};
 if(requiresFormal&&b.formal!==true)fail(409,'يوجد توقيع معلم أو منتظر؛ أكد الإلغاء الرسمي مع حفظ التوقيعات السابقة');
 const stamp=new Date().toISOString();let restored=0;for(const {row,targets} of changes){const n={...row.state,slots:row.state.slots.map(p=>{if(!targets.includes(p.period))return p;const {waiting,...slot}=p;return {...slot,teacher:event.teacher};})};const q=await c.query('UPDATE hani_student_days SET state=$1::jsonb,version=$2 WHERE school=$3 AND student=$4 AND day=$5 AND version=$6',[JSON.stringify(n),row.version+1,a.school,row.student,row.date,row.version]);if(q.rowCount!==1)fail(409,'تغير سجل الطالب أثناء الإلغاء');await c.query('INSERT INTO hani_student_audit(school,student,day,actor,action,version) VALUES($1,$2,$3,$4,$5,$6)',[a.school,row.student,row.date,a.id,'waiting-withdrawn',row.version+1]);restored+=targets.length;}
 if(hasWork.alerts)for(const d of duties)await retirePendingAlert(c,a,d);
 for(const {state} of dutyRows)await mark(c,a,state,reason,stamp,{withdrawnByAbsence:r.id},'withdraw-waiting');
 const ids=duties.map(x=>x.recordId),record=await mark(c,a,r,reason,stamp,{withdrawnAbsence:event,withdrawnWaiting:ids,withdrawnSlots:restored,...(simple?{simpleCancellation:true}:{})},'withdraw-absence');
 const removed=await c.query('DELETE FROM hani_staff_ledger WHERE school=$1 AND event_key=$2',[a.school,event.event_key]);if(removed.rowCount!==1)fail(409,'تغيرت واقعة الغياب أثناء الإلغاء');
 return {record,waiting:ids,restoredSlots:restored,existing:false};
}

// The principal's single confirmation cancels the accountability workflow.
// This deliberately does not produce another signed document: an approved
// snapshot and its original archive bytes remain immutable. Factual attendance
// and signed waiting are kept whenever deleting them would rewrite history.
// Destructive *current* projection removal is one transaction, explicitly
// confirmed by the manager. Historical approved bytes and student evidence
// never disappear. A student slot can be restored only when still untouched,
// open and in agreement with the authoritative timetable.
async function preserveAndCancel(c,a,r,reason,stamp,extra,action){
 const policy=require('./sequential-policy.cjs'),history=[...(r.history||[])],snapshots=[...(r.approval?[r]:[]),...history.map(h=>h.snapshot).filter(x=>x?.approval)];
 for(const snapshot of snapshots){const p=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,snapshot.version])).rows[0];if(!p||!policy.verify(snapshot)||p.approval_digest!==snapshot.approval.digest||p.byte_digest!==createHash('sha256').update(p.pdf).digest('hex'))fail(409,'تعذر التحقق من الأصل الرسمي؛ لم يلغ شيء');}
 if(r.approval){const {history:_old,...snapshot}=r;history.push({reason,by:a.id,at:stamp,snapshot});}
 return mark(c,a,r,reason,stamp,{...extra,history,approval:null,directorApproval:undefined},action);
}
async function sourceAncestors(c,a,r,event){
 const ids=new Set([r.id]);let parent=r.accountability.previousCancelledRecord;
 for(let i=0;parent&&i<50;i++){if(ids.has(parent))fail(409,'تعارض سلسلة إعادة الإصدار');const old=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,parent])).rows[0]?.state;if(!old||!sameFact(event,old))fail(409,'تعذر مطابقة مرجع الغياب السابق');ids.add(parent);parent=old.accountability.previousCancelledRecord;}
 if(parent)fail(409,'تجاوز سلسلة إعادة الإصدار المسموح');
 return ids;
}
async function fullOccurrence(c,a,r,event,{alreadyRemoved=false,confirmedLegacy=null}={}){
 const reason='إلغاء واقعة الغياب وما نشأ عنها بطلب مدير المدرسة',stamp=new Date().toISOString();
 for(let i=0;i<5;i++)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),18400+$2::integer)',[a.school,i]);
 for(let t=Date.parse(event.from+'T12:00:00Z');t<=Date.parse(event.to+'T12:00:00Z');t+=86400000)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[a.school,new Date(t).toISOString().slice(0,10)]);
 // New central duties record the exact source key. For old releases, only
 // automatic waiting created in the SAME database transaction as this exact
 // fact is inferred. A manually assigned/independent duty is never removed.
 const ancestorIds=await sourceAncestors(c,a,r,event);
 const raw=(await c.query("SELECT d.id,d.state,EXISTS(SELECT 1 FROM hani_sign_audit au JOIN hani_staff_ledger l ON l.school=au.school AND l.event_key=$5 WHERE au.school=d.school AND au.record=d.id AND au.action='create' AND au.at=l.created_at AND au.actor=l.created_by) OR EXISTS(SELECT 1 FROM hani_sign_audit au JOIN hani_sign_audit ar ON ar.school=au.school AND ar.at=au.at AND ar.actor=au.actor AND ar.record=ANY($6::text[]) AND ar.action IN ('create','reissue-accountability') WHERE au.school=d.school AND au.record=d.id AND au.action='create') AS legacy_generated FROM hani_sign_records d WHERE d.school=$1 AND d.state ? 'waitingDuty' AND NOT(d.state?'cancelled') AND d.state->'waitingDuty'->>'original'=$2 AND d.state->'waitingDuty'->>'date' BETWEEN $3 AND $4 AND (NOT $7::boolean OR NOT EXISTS(SELECT 1 FROM hani_staff_ledger l WHERE l.school=d.school AND l.kind='absence' AND l.teacher=$2 AND l.from_day<= (d.state->'waitingDuty'->>'date')::date AND l.to_day>= (d.state->'waitingDuty'->>'date')::date)) ORDER BY d.id FOR UPDATE",[a.school,event.teacher,event.from,event.to,event.event_key||null,[...ancestorIds],alreadyRemoved])).rows;
 const originals=raw.filter(x=>linkedDuty(a.school,ancestorIds,x.state.waitingDuty,x.legacy_generated)),duties=originals.map(x=>dutyModule.row(a.school,x.state)),all=[...originals.map(x=>x.state)];
 if(alreadyRemoved&&!all.length)return {waiting:[],restoredSlots:0,preservedStudentSlots:0,existing:true};
 for(const {state} of originals){const decision=state.approval?await formal.lookup(c,a.school,state,{archive:true}):null;if(decision){const replacement=await require('./waiting-document-reissue.cjs').find(c,a.school,state,decision);if(replacement){const locked=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,replacement.id])).rows[0]?.state;if(!locked||locked.version!==replacement.version||JSON.stringify(locked)!==JSON.stringify(replacement))fail(409,'تغير مستند الانتظار البديل');all.push(locked);}}}
 const records=duties.length?(await c.query('SELECT day::text AS date,student,state,version FROM hani_student_days WHERE school=$1 AND day BETWEEN $2 AND $3 ORDER BY day,student FOR UPDATE',[a.school,event.from,event.to])).rows:[];
 const hasWork=(await c.query("SELECT to_regclass('public.hani_student_period_work') IS NOT NULL AS work,to_regclass('public.hani_student_period_alerts') IS NOT NULL AS alerts,to_regclass('public.hani_staff_account_bindings') IS NOT NULL AS bindings")).rows[0];
 const closure=require('./student-day-closure.cjs'),closureReady=await closure.ready(c),closed=new Map(),originalActive=(await c.query("SELECT 1 FROM hani_sign_accounts WHERE school=$1 AND id=$2 AND role='teacher' AND active=true FOR SHARE",[a.school,event.teacher])).rowCount>0;let restored=0,preserved=0;
 for(const row of records){const grade=row.state.profile?.grade,section=row.state.profile?.section,targets=[];
  for(const p of row.state.slots||[]){
   const d=duties.find(x=>x.date===row.date&&x.grade===grade&&x.section===section&&x.period===p.period&&x.reference===p.waiting?.reference);if(!d)continue;
   if(!closed.has(row.date)){const cday=closureReady?await closure.current(c,a,row.date):null;closed.set(row.date,!!cday&&!cday.reopened_at);}
   let safe=originalActive&&!closed.get(row.date)&&p.waiting.original===event.teacher&&p.teacher===d.cover&&p.waiting.cover===d.cover&&p.start===d.start&&p.end===d.end&&p.subject===d.subject&&p.status==='unrecorded'&&!p.followup&&!p.leftDuring&&!row.state.dayDecision&&!row.state.leave;
   if(safe&&hasWork.work&&(await c.query('SELECT 1 FROM hani_student_period_work WHERE school=$1 AND student=$2 AND day=$3 AND period=$4 LIMIT 1',[a.school,row.student,row.date,p.period])).rowCount)safe=false;
   if(safe&&(await c.query('SELECT 1 FROM hani_student_messages WHERE school=$1 AND student=$2 AND day=$3 AND period=$4 LIMIT 1',[a.school,row.student,row.date,p.period])).rowCount)safe=false;
   if(safe&&hasWork.alerts&&(await c.query('SELECT 1 FROM hani_student_period_alerts WHERE school=$1 AND day=$2 AND grade=$3 AND section=$4 AND period=$5 AND submitted_at IS NOT NULL',[a.school,row.date,grade,section,p.period])).rowCount)safe=false;
   if(safe){const weekday=new Date(row.date+'T12:00:00Z').getUTCDay(),periods=(await c.query('SELECT periods FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND weekday=$4 AND effective<=$5 ORDER BY effective DESC LIMIT 1',[a.school,grade,section,weekday,row.date])).rows[0]?.periods,canonical=periods?.find(x=>x.period===p.period);let teacher=canonical?.teacher;if(teacher&&teacher!==event.teacher&&hasWork.bindings){const links=(await c.query('SELECT account FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2',[a.school,teacher])).rows;if(links.length===1)teacher=links[0].account;}
    safe=teacher===event.teacher&&canonical.start===p.start&&canonical.end===p.end&&canonical.subject===p.subject;}
   if(safe)targets.push(p.period);else preserved++;
  }
  if(targets.length){const n={...row.state,slots:row.state.slots.map(p=>{if(!targets.includes(p.period))return p;const {waiting,...slot}=p;return {...slot,teacher:event.teacher};})};const q=await c.query('UPDATE hani_student_days SET state=$1::jsonb,version=$2 WHERE school=$3 AND student=$4 AND day=$5 AND version=$6',[JSON.stringify(n),row.version+1,a.school,row.student,row.date,row.version]);if(q.rowCount!==1)fail(409,'تغير سجل الطالب أثناء الإلغاء');await c.query('INSERT INTO hani_student_audit(school,student,day,actor,action,version) VALUES($1,$2,$3,$4,$5,$6)',[a.school,row.student,row.date,a.id,'waiting-withdrawn',row.version+1]);restored+=targets.length;}
 }
 for(const d of duties)if(hasWork.alerts)await retirePendingAlert(c,a,d);
 for(const state of all)await preserveAndCancel(c,a,state,reason,stamp,{withdrawnByAbsence:r.id},'withdraw-waiting-occurrence');
 const ids=all.map(x=>x.id),extra={...(!alreadyRemoved?{withdrawnAbsence:event}:{}),withdrawnWaiting:[...new Set([...(r.withdrawnWaiting||[]),...ids])],withdrawnSlots:(alreadyRemoved?r.withdrawnSlots||0:0)+restored,withdrawnPreservedStudentSlots:(alreadyRemoved?r.withdrawnPreservedStudentSlots||0:0)+preserved,withdrawnAccountabilityOnly:false,simpleCancellation:true,...(alreadyRemoved?{withdrawnOrphanWaiting:true}:{}),...(confirmedLegacy?.formal?{withdrawnFormalCancellation:confirmedLegacy.formal}:{})},record=await preserveAndCancel(c,a,r,reason,stamp,extra,alreadyRemoved?'reconcile-withdrawn-waiting-occurrence':confirmedLegacy?'reconcile-confirmed-legacy-absence':'withdraw-absence-occurrence');
 if(!alreadyRemoved){const removed=await c.query('DELETE FROM hani_staff_ledger WHERE school=$1 AND event_key=$2',[a.school,event.event_key]);if(removed.rowCount!==1)fail(409,'تغيرت واقعة الغياب أثناء الإلغاء');}
 return {record:{id:record.id,version:record.version,cancelled:true},waiting:ids,restoredSlots:restored,preservedStudentSlots:preserved,accountabilityOnly:false,existing:false};
}
async function simpleWithdraw(c,a,b){
 if(a.role!=='manager'||b?.expectedAccount!==a.id)fail(403,'Manager only');
 if(b.confirmed!==true||typeof b.record!=='string'||!/^absence-[a-f0-9]{64}$/.test(b.record)||!Number.isSafeInteger(b.version)||b.version<1)fail(400,'أكد إلغاء المساءلة');
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
 const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,b.record])).rows[0]?.state;if(!r)fail(404,'Record not found');
 const oldSimple=r.cancelled?.source==='staff-absence-withdrawal'&&r.cancelled.by===a.id&&r.simpleCancellation===true;
 if(r.cancelled&&!oldSimple)fail(409,'المساءلة ملغاة سابقاً');
 if(r.version!==b.version&&!(oldSimple&&r.version-1===b.version))fail(409,'تغيرت المساءلة؛ أعد فتحها');
 if(oldSimple&&(r.withdrawnAbsence||r.withdrawnOrphanWaiting)&&!r.withdrawnAccountabilityOnly)return {record:{id:r.id,version:r.version,cancelled:true},waiting:r.withdrawnWaiting||[],restoredSlots:r.withdrawnSlots||0,preservedStudentSlots:r.withdrawnPreservedStudentSlots||0,accountabilityOnly:false,existing:true};
 const m=r.accountability;if(m?.schema!==1||r.slots?.length!==2||r.slots[1].account!==m.teacher||r.slots[1].role!=='teacher')fail(409,'لا يمكن تأكيد ارتباط المساءلة بواقعة الغياب الأصلية');
 const rows=(await currentExact(c,a,m)).filter(e=>idFor(a.school,e.event_key)===r.id);if(rows.length!==1)fail(409,'لم تتطابق واقعة الغياب الأصلية؛ لم يلغ شيء');
 return fullOccurrence(c,a,r,rows[0]);
}
// Exact typed waiting source, or independently auditable same-transaction
// automatic creation. An arbitrary/manual reference is never inferred.
function linkedDuty(school,sourceIds,w,legacyGenerated){return !!w&&(w.absenceEventKey?sourceIds.has(idFor(school,w.absenceEventKey)):legacyGenerated&&/^auto:[a-f0-9]{64}$/.test(w.reference||''));}
// Existing releases could delete the fact before all generated waiting was
// identified, or retain only a document-only tombstone whose fact was removed
// by a subsequent correction. Recover ONLY exact confirmed simple tombstones
// with signed/unsigned waiting still linked and no current covering occurrence
// (a legitimate successor must never be removed by an old tombstone).
async function orphanCandidates(c,a,scope,{diagnostic=false}={}){
 if(a.role!=='manager'||!scope)return diagnostic?{sources:[],automaticWaiting:0}:[];
 const rows=(await c.query("SELECT r.id,r.version,r.state->'accountability'->>'previousCancelledRecord' AS previous,d.id AS duty_id,d.state->'waitingDuty' AS duty,EXISTS(SELECT 1 FROM hani_sign_audit au JOIN hani_sign_audit ar ON ar.school=au.school AND ar.at=au.at AND ar.actor=au.actor AND ar.record=r.id AND ar.action IN ('create','reissue-accountability') WHERE au.school=d.school AND au.record=d.id AND au.action='create') AS legacy_generated FROM hani_sign_records r JOIN hani_sign_records d ON d.school=r.school AND d.state ? 'waitingDuty' AND NOT(d.state?'cancelled') AND d.state->'waitingDuty'->>'original'=r.state->'accountability'->>'teacher' AND d.state->'waitingDuty'->>'date' BETWEEN r.state->'accountability'->>'from' AND r.state->'accountability'->>'to' WHERE r.school=$1 AND r.state->>'simpleCancellation'='true' AND r.state->'cancelled'->>'source'='staff-absence-withdrawal' AND r.state->'cancelled'->>'by'=$2 AND r.state->'accountability'->>'schema'='1' AND r.state->'accountability'->>'from'>=$3 AND r.state->'accountability'->>'to'<=$4 AND NOT EXISTS(SELECT 1 FROM hani_staff_ledger l WHERE l.school=r.school AND l.kind='absence' AND l.teacher=d.state->'waitingDuty'->>'original' AND l.from_day<= (d.state->'waitingDuty'->>'date')::date AND l.to_day>= (d.state->'waitingDuty'->>'date')::date) ORDER BY r.id,d.id LIMIT 5001",[a.school,a.id,scope.from,scope.to])).rows;
 if(rows.length>5000)fail(409,'تجاوز حجم مراجعة الانتظار السابق؛ راجع الفصل.');
 const found=new Map(),groups=new Map(),automatic=new Set(),accept=x=>{found.set(x.id,{id:x.id,version:x.version});if(/^auto:[a-f0-9]{64}$/.test(x.duty?.reference||''))automatic.add(x.duty_id);};
 for(const x of rows){if(linkedDuty(a.school,new Set([x.id]),x.duty,x.legacy_generated))accept(x);else if(x.previous){if(!groups.has(x.id))groups.set(x.id,[]);groups.get(x.id).push(x);}}
 for(const [id,items] of groups){if(found.has(id)&&!diagnostic)continue;
  const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,id])).rows[0]?.state;
  if(!r?.accountability)continue;
  const ids=await sourceAncestors(c,a,r,r.accountability),legacy=new Set((await c.query("SELECT DISTINCT au.record FROM hani_sign_audit au JOIN hani_sign_audit ar ON ar.school=au.school AND ar.at=au.at AND ar.actor=au.actor AND ar.record=ANY($2::text[]) AND ar.action IN ('create','reissue-accountability') WHERE au.school=$1 AND au.record=ANY($3::text[]) AND au.action='create'",[a.school,[...ids],items.map(x=>x.duty_id)])).rows.map(x=>x.record));
  for(const x of items)if(linkedDuty(a.school,ids,x.duty,legacy.has(x.duty_id)))accept(x);
 }
 const sources=[...found.values()];return diagnostic?{sources,automaticWaiting:automatic.size}:sources;
}
async function repairOrphan(c,a,item,scope){
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
 const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,item.id])).rows[0]?.state,m=r?.accountability;
 if(!r||r.version!==item.version||m?.schema!==1||r.simpleCancellation!==true||r.cancelled?.source!=='staff-absence-withdrawal'||r.cancelled.by!==a.id||r.approval||r.slots?.length!==2||r.slots[1].account!==m.teacher||r.slots[1].role!=='teacher')fail(409,'تغير مرجع الإلغاء السابق');
 require('./academic-terms.cjs').checkDates(scope,m.from,m.to);
 const stored=r.withdrawnAbsence;
 if(stored&&(!sameFact(stored,r)||stored.kind!=='absence'||idFor(a.school,stored.event_key)!==r.id))fail(409,'تعارض أصل الغياب الملغى');
 // Existing fact is handled by simpleWithdraw, not a second repair path.
 if((await currentExact(c,a,m)).some(e=>idFor(a.school,e.event_key)===r.id))return {waiting:[],existing:true};
 const event=stored||{teacher:m.teacher,from:m.from,to:m.to,kind:'absence'};
 return fullOccurrence(c,a,r,event,{alreadyRemoved:true});
}
// Only already-confirmed V5.58 simple document-only tombstones, exact facts
// in this authorized term. Formal/document-only legacy decisions are excluded.
async function simpleCandidates(c,a,scope){
 const pending=(await c.query("SELECT r.id,r.version,l.event_key FROM hani_sign_records r JOIN hani_staff_ledger l ON l.school=r.school AND l.kind='absence' AND l.teacher=r.state->'accountability'->>'teacher' AND l.from_day::text=r.state->'accountability'->>'from' AND l.to_day::text=r.state->'accountability'->>'to' WHERE r.school=$1 AND r.state->>'simpleCancellation'='true' AND r.state->>'withdrawnAccountabilityOnly'='true' AND r.state->'cancelled'->>'source'='staff-absence-withdrawal' AND r.state->'cancelled'->>'by'=$2 AND l.from_day>=$3 AND l.to_day<=$4 ORDER BY r.id LIMIT 5001",[a.school,a.id,scope.from,scope.to])).rows;
 return pending.filter(x=>idFor(a.school,x.event_key)===x.id);
}
async function reconcileSimple(c,a,scope){
 if(a.role!=='manager'||!scope)return {reconciled:0,unresolved:0};
 const exact=(await simpleCandidates(c,a,scope)).slice(0,20),orphans=await orphanCandidates(c,a,scope);if(!exact.length&&!orphans.length)return {reconciled:0,unresolved:0};
 await require('./academic-terms.cjs').lockCurrent(c,a,scope);
 let reconciled=0,unresolved=0,waitingRemoved=0;
 for(const r of exact){await c.query('SAVEPOINT hani_reconcile_confirmed_absence');try{
   // Recheck after the occurrence lock; if a concurrent reissue won, do not
   // affect its successor. The savepoint also contains a corrupt legacy fact.
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
   if(!(await c.query("SELECT 1 FROM hani_staff_ledger WHERE school=$1 AND event_key=$2 AND kind='absence'",[a.school,r.event_key])).rowCount){await c.query('RELEASE SAVEPOINT hani_reconcile_confirmed_absence');continue;}
   const out=await simpleWithdraw(c,a,{expectedAccount:a.id,record:r.id,version:r.version,simple:true,confirmed:true});waitingRemoved+=out.waiting?.length||0;reconciled++;await c.query('RELEASE SAVEPOINT hani_reconcile_confirmed_absence');
  }catch(e){await c.query('ROLLBACK TO SAVEPOINT hani_reconcile_confirmed_absence');await c.query('RELEASE SAVEPOINT hani_reconcile_confirmed_absence');if(e.status===409||e.status===404){unresolved++;continue;}throw e;}}
 let orphanWaiting=0;
 for(const r of orphans.slice(0,Math.max(0,20-reconciled))){await c.query('SAVEPOINT hani_reconcile_orphan_waiting');try{const out=await repairOrphan(c,a,r,scope);orphanWaiting+=out.waiting.length;if(out.waiting.length)reconciled++;await c.query('RELEASE SAVEPOINT hani_reconcile_orphan_waiting');}catch(e){await c.query('ROLLBACK TO SAVEPOINT hani_reconcile_orphan_waiting');await c.query('RELEASE SAVEPOINT hani_reconcile_orphan_waiting');if(e.status===409||e.status===404){unresolved++;continue;}throw e;}}
 return {reconciled,unresolved,orphanWaiting,waitingRemoved:waitingRemoved+orphanWaiting};
}

// Aggregate-only diagnostics: deduplicate central typed records and
// historical student-slot references exactly as current staff waiting does.
// Count auto refs without a factual covering ledger row; exclude exact
// retired typed references from preserved historical student evidence.
async function automaticOrphanCounts(c,a,scope){
 const raw=(await c.query("WITH current_auto AS (SELECT r.state->'waitingDuty'->>'date' AS day,r.state->'waitingDuty'->>'grade' AS grade,r.state->'waitingDuty'->>'section' AS section,r.state->'waitingDuty'->>'period' AS period,r.state->'waitingDuty'->>'reference' AS ref,r.state->'waitingDuty'->>'original' AS original FROM hani_sign_records r WHERE r.school=$1 AND r.state ? 'waitingDuty' AND NOT(r.state?'cancelled') AND r.state->'waitingDuty'->>'date' BETWEEN $2 AND $3 AND r.state->'waitingDuty'->>'reference' ~ '^auto:[a-f0-9]{64}$' UNION SELECT d.day::text,d.state->'profile'->>'grade',d.state->'profile'->>'section',p.slot->>'period',p.slot->'waiting'->>'reference',p.slot->'waiting'->>'original' FROM hani_student_days d CROSS JOIN LATERAL jsonb_array_elements(d.state->'slots') p(slot) WHERE d.school=$1 AND d.day BETWEEN $2::date AND $3::date AND p.slot->'waiting'->>'reference' ~ '^auto:[a-f0-9]{64}$' AND NOT EXISTS(SELECT 1 FROM hani_sign_records r WHERE r.school=d.school AND r.state ? 'waitingDuty' AND r.state ? 'cancelled' AND r.state ? 'withdrawnByAbsence' AND r.state->'waitingDuty'->>'date'=d.day::text AND r.state->'waitingDuty'->>'grade'=d.state->'profile'->>'grade' AND r.state->'waitingDuty'->>'section'=d.state->'profile'->>'section' AND r.state->'waitingDuty'->>'period'=p.slot->>'period' AND r.state->'waitingDuty'->>'reference'=p.slot->'waiting'->>'reference')) SELECT count(*)::int AS active,count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM hani_staff_ledger l WHERE l.school=$1 AND l.kind='absence' AND l.teacher=w.original AND l.from_day<=w.day::date AND l.to_day>=w.day::date))::int AS orphan FROM current_auto w",[a.school,scope.from,scope.to])).rows[0],proven=(await orphanCandidates(c,a,scope,{diagnostic:true})).automaticWaiting;
 return {active:raw.active,orphan:raw.orphan,proven,unproven:Math.max(0,raw.orphan-proven)};
}
// Historical releases offered document-only cancellation. The school owner
// has now opted to retire the *exact* confirmed experimental occurrence too.
// This is an explicit owner startup repair, not a new meaning for the old
// formal API outside this migration. Current reissues are different fact keys.
async function ownerCurrentCancellationPlan(c,a,scope){
 const facts=(await c.query("SELECT event_key,teacher,kind,from_day::text AS \"from\",to_day::text AS \"to\",note,created_by,created_at FROM hani_staff_ledger WHERE school=$1 AND kind='absence' AND from_day>=$2 AND to_day<=$3 ORDER BY event_key LIMIT 5001",[a.school,scope.from,scope.to])).rows;
 if(facts.length>5000)fail(409,'تجاوز حد مراجعة الوقائع السابقة');
 const ids=facts.map(f=>idFor(a.school,f.event_key)),rows=ids.length?(await c.query("SELECT id,state FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[])",[a.school,ids])).rows:[],byId=new Map(rows.map(x=>[x.id,x.state])),sidecars=ids.length?(await c.query("SELECT state->'formalCancellation'->>'originalRecord' AS original FROM hani_sign_records WHERE school=$1 AND state->'formalCancellation'->>'kind'='absence' AND state->'formalCancellation'->>'originalRecord'=ANY($2::text[])",[a.school,ids])).rows:[],formalIds=new Set(sidecars.map(x=>x.original));
 const counts={ledgerOccurrences:facts.length,activeAccountability:0,missingAccountability:0,mismatchedAccountability:0,documentCancelled:0,simpleConfirmed:0,legacyDocumentConfirmed:0,legacyFormalConfirmed:0,formalMismatchOrOtherActor:0,unverifiedCancelled:0,waitingActive:0,waitingCoveringActive:0,waitingCoveringMissing:0,waitingCoveringCancelled:0,waitingCoveringFormal:0,waitingCoveringAmbiguous:0,waitingNoCover:0,waitingProvenTyped:0,waitingProvenAudit:0,waitingUnprovenOnConfirmed:0};
 const plan=[],byTeacher=new Map(),sources=new Map();
 for(const fact of facts){
  const id=idFor(a.school,fact.event_key),r=byId.get(id);let category='active',confirmed=null;
  if(!r){counts.missingAccountability++;category='missing';}
  else if(!sameFact(fact,r)||r.id!==id||r.school!==a.school||r.slots?.length!==2||r.slots[1].role!=='teacher'||r.slots[1].account!==fact.teacher){counts.mismatchedAccountability++;category='ambiguous';}
  else if(r.cancelled){counts.documentCancelled++;category='cancelled';
   if(r.cancelled.source==='staff-absence-withdrawal'&&r.cancelled.by===a.id&&r.withdrawnAccountabilityOnly===true&&!r.approval){
    confirmed=r.simpleCancellation===true?'simple':'legacyDocument';counts[confirmed==='simple'?'simpleConfirmed':'legacyDocumentConfirmed']++;
   }else counts.unverifiedCancelled++;
  }else if(formalIds.has(id)){
   category='formal';
   try{const decision=await formal.lookup(c,a.school,r,{archive:true}),meta=decision?.formalCancellation;
    if(meta?.kind==='absence'&&decision.slots[0].account===a.id&&decision.approval.by===a.id&&meta.eventKey===fact.event_key&&meta.factDigest===formal.factDigest(fact)){counts.legacyFormalConfirmed++;confirmed='legacyFormal';}
    else counts.formalMismatchOrOtherActor++;
   }catch(e){if(e.status!==409&&e.status!==404)throw e;counts.formalMismatchOrOtherActor++;}
  }else counts.activeAccountability++;
  const item={id,version:r?.version,fact,category,confirmed};if(confirmed){const ancestors=await sourceAncestors(c,a,r,fact);sources.set(id,ancestors);plan.push(item);}
  if(!byTeacher.has(fact.teacher))byTeacher.set(fact.teacher,[]);byTeacher.get(fact.teacher).push(item);
 }
 const all=(await c.query("SELECT d.id,d.state->'waitingDuty' AS duty FROM hani_sign_records d WHERE d.school=$1 AND d.state ? 'waitingDuty' AND NOT(d.state?'cancelled') AND d.state->'waitingDuty'->>'date' BETWEEN $2 AND $3 ORDER BY d.id LIMIT 5001",[a.school,scope.from,scope.to])).rows;
 if(all.length>5000)fail(409,'تجاوز حد مراجعة انتظار الوقائع السابقة');
 counts.waitingActive=all.length;
 for(const row of all){const w=row.duty,matched=(byTeacher.get(w.original)||[]).filter(x=>x.fact.from<=w.date&&x.fact.to>=w.date);
  if(matched.length!==1){counts[matched.length?'waitingCoveringAmbiguous':'waitingNoCover']++;continue;}
  const item=matched[0];counts[{active:'waitingCoveringActive',missing:'waitingCoveringMissing',cancelled:'waitingCoveringCancelled',formal:'waitingCoveringFormal',ambiguous:'waitingCoveringAmbiguous'}[item.category]]++;
  if(!item.confirmed)continue;
  const source=sources.get(item.id);
  if(w.absenceEventKey&&source.has(idFor(a.school,w.absenceEventKey))){counts.waitingProvenTyped++;continue;}
  if(!w.absenceEventKey&&/^auto:[a-f0-9]{64}$/.test(w.reference||'')){
   const proof=(await c.query("SELECT 1 FROM hani_sign_audit au WHERE au.school=$1 AND au.record=$2 AND au.action='create' AND ((au.at=(SELECT l.created_at FROM hani_staff_ledger l WHERE l.school=$1 AND l.event_key=$3) AND au.actor=$4) OR EXISTS(SELECT 1 FROM hani_sign_audit ar WHERE ar.school=au.school AND ar.at=au.at AND ar.actor=au.actor AND ar.record=ANY($5::text[]) AND ar.action IN ('create','reissue-accountability'))) LIMIT 1",[a.school,row.id,item.fact.event_key,item.fact.created_by,[...source]])).rowCount;
   if(proof){counts.waitingProvenAudit++;continue;}
  }
  counts.waitingUnprovenOnConfirmed++;
 }
 return {plan,counts};
}
async function repairLegacyCurrent(c,a,scope,item){
 await require('./academic-terms.cjs').lockCurrent(c,a,scope);
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
 const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,item.id])).rows[0]?.state,m=r?.accountability;
 if(!r||r.version!==item.version||!sameFact(item.fact,r)||m.schema!==1||r.slots?.length!==2||r.slots[1].role!=='teacher'||r.slots[1].account!==m.teacher)fail(409,'تغير مرجع الإلغاء التاريخي');
 const fact=(await currentExact(c,a,m)).filter(x=>idFor(a.school,x.event_key)===r.id);
 if(fact.length!==1||formal.factDigest(fact[0])!==formal.factDigest(item.fact))fail(409,'تغيرت واقعة الغياب التاريخية؛ لم يلغ شيء');
 let formalRef=null;
 if(item.confirmed==='legacyFormal'){
  const decision=await formal.lookup(c,a.school,r,{archive:true}),meta=decision?.formalCancellation;
  if(!r.approval||r.cancelled||meta?.kind!=='absence'||decision.slots[0].account!==a.id||decision.approval.by!==a.id||meta.eventKey!==fact[0].event_key||meta.factDigest!==formal.factDigest(fact[0]))fail(409,'تعذر توثيق قرار الإلغاء التاريخي');
  formalRef=formal.publicRef(decision);
 }else if(item.confirmed==='legacyDocument'){
  if(r.approval||r.cancelled?.source!=='staff-absence-withdrawal'||r.cancelled.by!==a.id||r.withdrawnAccountabilityOnly!==true)fail(409,'تعذر توثيق حذف المساءلة التاريخي');
 }else fail(409,'الإلغاء التاريخي غير مطابق');
 return fullOccurrence(c,a,r,fact[0],{confirmedLegacy:{formal:formalRef}});
}
// Startup is only for the explicitly configured and active project-owner
// manager of the exclusive synthetic school. No request token is fabricated,
// no other school is scanned, and no unreviewed academic scope is touched.
// Existing confirmed cancellation is the authority; no new cancellation is
// inferred from missing data. The caller logs only these aggregate counts.
async function repairOwnerBeforeServe(pool,env,{verifyOnly=false}={}){
 const account=env.HANI_PROJECT_OWNER_ACCOUNT,school=env.HANI_PROJECT_OWNER_SCHOOL;
 if(typeof account!=='string'||!account||account==='acceptance-manager'||typeof school!=='string'||!school)return {authorized:false,scopes:0,reconciled:0,waitingRemoved:0,remaining:0};
 const c=await pool.connect();let phase='begin';try{
  await c.query('BEGIN');phase='owner-authorization';
  const grant=await c.query("SELECT a.id,a.school,a.role FROM hani_sign_accounts a JOIN hani_project_owner_grant g ON g.account=a.id AND g.school=a.school WHERE a.id=$1 AND a.school=$2 AND a.role='manager' AND a.active=true AND g.enabled=true AND g.singleton=true FOR SHARE OF a",[account,school]);
  if(grant.rowCount!==1){await c.query('ROLLBACK');return {authorized:false,scopes:0,reconciled:0,waitingRemoved:0,remaining:0};}
  phase='reviewed-scopes';const a=grant.rows[0],scopes=(await c.query('SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to",revision FROM hani_academic_terms WHERE school=$1 AND reviewed_at IS NOT NULL AND from_day IS NOT NULL AND to_day IS NOT NULL ORDER BY academic_year,semester',[school])).rows,summary={authorized:true,scopes:scopes.length,before:0,reconciled:0,waitingRemoved:0,remaining:0,automaticBefore:{active:0,orphan:0,proven:0,unproven:0},automaticAfter:{active:0,orphan:0,proven:0,unproven:0},coverageBefore:{},coverageAfter:{},legacyFormalReconciled:0,legacyDocumentReconciled:0,legacyBlocked409:0,legacyBlocked404:0,committed:false};
  for(const scope of scopes){
   const coverage=async()=>ownerCurrentCancellationPlan(c,a,scope),pending=async()=>new Set([...(await simpleCandidates(c,a,scope)),...(await orphanCandidates(c,a,scope))].map(x=>x.id)).size;
   phase='coverage-before';const start=await coverage();for(const [k,v] of Object.entries(start.counts))summary.coverageBefore[k]=(summary.coverageBefore[k]||0)+v;
   summary.before+=await pending()+start.plan.filter(x=>x.confirmed!=='simple').length;const before=await automaticOrphanCounts(c,a,scope);for(const k of Object.keys(before))summary.automaticBefore[k]+=before[k];
   // Additive staging preparation may inspect existing cancellations but must
   // never modify their linked records. Fail closed if any repair is pending.
   if(verifyOnly){summary.remaining+=await pending()+start.plan.filter(x=>x.confirmed!=='simple').length;for(const [k,v] of Object.entries(start.counts))summary.coverageAfter[k]=(summary.coverageAfter[k]||0)+v;for(const k of Object.keys(before))summary.automaticAfter[k]+=before[k];continue;}
   phase='simple-repair';for(let i=0;i<25;i++){if(!await pending())break;const result=await reconcileSimple(c,a,scope);summary.reconciled+=result.reconciled;summary.waitingRemoved+=result.waitingRemoved||0;if(!result.reconciled)break;}
   phase='legacy-repair';for(const item of (await coverage()).plan.filter(x=>x.confirmed!=='simple').slice(0,500)){await c.query('SAVEPOINT hani_reconcile_confirmed_legacy');try{const result=await repairLegacyCurrent(c,a,scope,item);summary.reconciled++;summary.waitingRemoved+=result.waiting?.length||0;summary[item.confirmed==='legacyFormal'?'legacyFormalReconciled':'legacyDocumentReconciled']++;await c.query('RELEASE SAVEPOINT hani_reconcile_confirmed_legacy');}catch(e){await c.query('ROLLBACK TO SAVEPOINT hani_reconcile_confirmed_legacy');await c.query('RELEASE SAVEPOINT hani_reconcile_confirmed_legacy');if(e.status!==409&&e.status!==404)throw e;summary[e.status===409?'legacyBlocked409':'legacyBlocked404']++;}}
   phase='coverage-after';const finish=await coverage();for(const [k,v] of Object.entries(finish.counts))summary.coverageAfter[k]=(summary.coverageAfter[k]||0)+v;summary.remaining+=await pending()+finish.plan.filter(x=>x.confirmed!=='simple').length;const after=await automaticOrphanCounts(c,a,scope);for(const k of Object.keys(after))summary.automaticAfter[k]+=after[k];
  }
  phase='final-owner-authorization';if(!(await c.query("SELECT 1 FROM hani_project_owner_grant WHERE account=$1 AND school=$2 AND enabled=true AND singleton=true",[account,school])).rowCount)fail(403,'Owner authorization changed');
  if(verifyOnly){await c.query('ROLLBACK');summary.verifiedOnly=true;return summary;}
  // Startup must not partially commit a batch that prevents this release from
  // serving. The prior live app can safely restart against its intact state.
  if(summary.remaining){phase='unresolved';await c.query('ROLLBACK');return summary;}
  phase='commit';await c.query('COMMIT');summary.committed=true;return summary;
 }catch(e){await c.query('ROLLBACK').catch(()=>{});const code=['42501','42P01','42703','23505','23503','23514','40001','40P01','57014'].includes(e.code)?e.code:null,status=[400,403,404,409,503].includes(e.status)?e.status:null;console.error('HANI_CONFIRMED_ABSENCE_REPAIR_FAILURE '+JSON.stringify({phase,code,status}));throw e;}finally{c.release();}
}

module.exports={rejectWithdrawn,successorEvents,reissueLedger,withdraw,simpleWithdraw,reconcileSimple,orphanCandidates,repairOwnerBeforeServe};
