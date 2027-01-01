'use strict';
const {createHash}=require('node:crypto'),calendar=require('./reviewed-calendar.cjs'),authority=require('./staff-absence-authority.cjs');
const accountabilityId=(school,key)=>'absence-'+createHash('sha256').update(JSON.stringify([school,key])).digest('hex');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function date(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)fail(400,'Invalid date');return v}
function range(from,to){date(from);date(to);if(to<from||Date.parse(to)-Date.parse(from)>366*86400000)fail(400,'Invalid range')}
function open(pool,{reviewedCalendar=false,numbering=false,boundRoster=false,requireApprovalStamp=false,authorityEnabled=false}={}){
 const student=require('./student-store.cjs').open(pool,{reviewedCalendar,boundRoster});
 async function integrateWaiting(c,a,events,{review=false,choices={},simulate=false}={}){if(review)for(let weekday=0;weekday<5;weekday++)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),18400+$2::integer)',[a.school,weekday]);const extraDuties=[],used=new Set(),dates=new Set();for(const e of events){for(let t=Date.parse(e.from+'T12:00:00Z');t<=Date.parse(e.to+'T12:00:00Z');t+=86400000){const d=new Date(t);if(d.getUTCDay()<5)dates.add(d.toISOString().slice(0,10));}}const results=[];for(const day of [...dates].sort()){if(reviewedCalendar&&calendar.closedOn(await calendar.closures(c,a.school,day,day),day,'waiting')){results.push({date:day,jobs:[],unassigned:[],missing:[],skipped:'reviewed-calendar'});continue;}const prep=await student.prepareTx(c,a,day,'prepare',{partialUnavailable:true});const issues={vacancies:prep.vacancies||[],repairs:prep.repairs||[]};const weekday=new Date(day+'T12:00:00Z').getUTCDay();const existing=await c.query("SELECT 1 FROM hani_class_timetable WHERE school=$1 AND effective<=$2 AND weekday=$3 LIMIT 1",[a.school,day,weekday]);if(!existing.rowCount){results.push({date:day,jobs:[],unassigned:[],missing:prep.missing,...issues,skipped:'no-timetable'});continue;}const result=await student.autoWaitingTx(c,a,day,{includeCanonicalClasses:true,review,choices,simulate,extraDuties,...(review?{targetOriginals:events.filter(e=>e.from<=day&&day<=e.to).map(e=>e.teacher)}:{})});const signatureDrafts=[];for(const job of result.jobs){if(review)used.add(job.planKey);const reference=await require('./staff-waiting-duty.cjs').referenceFor(c,a.school,day,job);for(const cls of job.classes){const duty={date:day,grade:cls.grade,section:cls.section,period:job.period,reference,original:job.original,cover:job.cover,start:job.start,end:job.end,subject:job.subject};if(simulate){extraDuties.push(duty);continue;}const origin=events.find(e=>e.teacher===job.original&&e.from<=day&&day<=e.to),draft=cls.canonicalOnly?await persistWaitingDutyTx(c,a,duty,origin?.key):await draftWaitingTx(c,a,{...duty,expectedAccount:a.id},origin?.key);signatureDrafts.push({...draft,...cls,period:job.period,original:job.original,cover:job.cover});}}const unique=rows=>[...new Map(rows.map(x=>[JSON.stringify(x),x])).values()];results.push({date:day,...result,signatureDrafts,missing:prep.missing,vacancies:unique([...issues.vacancies,...(result.vacancies||[]),...(result.conflicts||[])]),repairs:unique([...issues.repairs,...(result.repairs||[])])});}if(review&&Object.keys(choices).some(k=>!used.has(k)))fail(409,'تغيرت خطة الانتظار؛ أعد عرضها');return results;}

 async function tx(session,fn,{readOnly=false}={}){const c=await pool.connect();try{await c.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');const q=await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true'+(readOnly?'':' FOR SHARE'),[session.id]);if(!q.rowCount)fail(401,'Unauthorized');const a=q.rows[0];if(!['manager','teacher'].includes(a.role))fail(403,'Forbidden');const r=await fn(c,a);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{authority.endBatch(c);c.release()}}
 async function addTx(c,a,b,{review=false}={}){if(a.role!=='manager'){if(!authorityEnabled||!review)fail(403,'Manager only');authority.batchIssue(c,a,b);}if(!b||typeof b.key!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(b.key)||typeof b.teacher!=='string'||!['absence','late','early-leave','accountability'].includes(b.kind)||typeof b.note!=='string'||b.note.length>2000)fail(400,'Invalid event');range(b.from,b.to);calendar.assertSchoolEndpoints(b.from,b.to);if(b.kind!=='absence'&&b.from!==b.to)fail(400,'Single day required');if(b.kind!=='absence')await calendar.assertIncidentWorkingDay(c,a.school,b.from);const staff=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true FOR SHARE",[b.teacher,a.school]);if(!staff.rowCount)fail(404,'Teacher unavailable');if(b.kind==='absence'){
 if(review&&boundRoster){
  const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload,links=(await c.query('SELECT source_staff_id FROM hani_staff_account_bindings WHERE school=$1 AND account=$2',[a.school,b.teacher])).rows,source=links.length===1?links[0].source_staff_id:null;
  if(!source||!stage||stage.staff?.filter(x=>String(x.id??'')===source).length!==1||(stage.rawRetiredStaff2026||[]).some(x=>String(x.id)===source))fail(409,'الاسم غير مرتبط بحساب معلم نشط في سجل المدرسة؛ اربطه أولًا');
 }

 await require('./staff-absence-withdrawal.cjs').rejectWithdrawn(c,a,b.key);
 const previous=(await c.query('SELECT teacher,kind,from_day::text AS "from",to_day::text AS "to",note FROM hani_staff_ledger WHERE school=$1 AND event_key=$2',[a.school,b.key])).rows[0];
 if(previous){if(previous.teacher!==b.teacher||previous.kind!==b.kind||previous.from!==b.from||previous.to!==b.to||previous.note!==b.note.trim())fail(409,'Event key conflict');return {key:b.key,created:false};}
 // All absence writers hold the same school transaction lock before reaching this path.
 const overlapping=await c.query("SELECT 1 FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day<=$4 AND to_day>=$3 LIMIT 1",[a.school,b.teacher,b.from,b.to]);
 if(review||reviewedCalendar||await calendar.ready(c))calendar.assertStaffRange(await calendar.closures(c,a.school,b.from,b.to),b.from,b.to);
 if(review&&b.reissueOf!==undefined){if(!overlapping.rowCount)fail(409,'لم تعد واقعة الغياب الأصلية موجودة');return require('./staff-absence-withdrawal.cjs').reissueLedger(c,a,b);}
 if(overlapping.rowCount)fail(409,'الغياب محفوظ مسبقًا؛ افتح سجله ولا تعد إسناد انتظاره');
 }const q=await c.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING event_key",[a.school,b.key,b.teacher,b.kind,b.from,b.to,b.note.trim(),a.id]);if(!q.rowCount){const r=await c.query("SELECT teacher,kind,from_day::text AS \"from\",to_day::text AS \"to\",note FROM hani_staff_ledger WHERE school=$1 AND event_key=$2",[a.school,b.key]);const old=r.rows[0];if(!old||old.teacher!==b.teacher||old.kind!==b.kind||old.from!==b.from||old.to!==b.to||old.note!==b.note.trim())fail(409,'Event key conflict');}return {key:b.key,created:!!q.rowCount}}
 // Use the original staged roster only through its permanent school-account binding.
 // The director setting is attributable only when that school has one active manager.
 async function accountabilityNames(c,a,teacher,readOnly=false){
  if(!boundRoster)return {};
  const snapshot=(await c.query('SELECT payload,updated_by FROM hani_legacy_stage WHERE school=$1'+(readOnly?'':' FOR SHARE'),[a.school])).rows[0],stage=snapshot?.payload;
  if(!stage)return {};
  const bound=(await c.query('SELECT source_staff_id FROM hani_staff_account_bindings WHERE school=$1 AND account=$2',[a.school,teacher])).rows;
  const candidates=bound.length===1?[...(stage.staff||[]),...(stage.rawRetiredStaff2026||[]).map(x=>x.profile).filter(Boolean)].filter(x=>String(x.id??'')===bound[0].source_staff_id):[];
  const managers=(await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND active=true AND role='manager' ORDER BY id"+(readOnly?"":" FOR SHARE"),[a.school])).rows;
  const valid=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=150&&!/[\p{Cc}\p{Cf}]/u.test(v.trim())?v.trim():null;
  const teacherName=candidates.length===1?valid(candidates[0].name):null;
  const director=managers.length===1&&managers[0].id===a.id&&snapshot.updated_by===a.id?valid(stage.director):null;
  const managerName=director&&director!=='مدير المدرسة'?director:null;
  const schoolName=require('./school-profile-pdf.cjs').human(stage.school);
  return {...(teacherName?{teacherName}:{}),...(managerName?{managerName}:{}),...(schoolName?{schoolName}:{})};
 }
 async function draftTx(c,a,key,reviewed=false,existingOnly=false,reissueOf=null,reissueMeta={}){const principal=a.role==='manager'?a.id:authority.batchPrincipal(c,a);if(a.role!=='manager'&&(!authorityEnabled||!reviewed||reissueOf))fail(403,'Manager only');if(typeof key!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(key))fail(400,'Invalid event key');const q=await c.query("SELECT teacher,from_day::text AS \"from\",to_day::text AS \"to\" FROM hani_staff_ledger WHERE school=$1 AND event_key=$2 AND kind='absence' FOR UPDATE",[a.school,key]);if(!q.rowCount)fail(404,'Absence not found');const e=q.rows[0];const staff=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true FOR SHARE",[e.teacher,a.school]);if(!staff.rowCount)fail(409,'Teacher inactive');const id=accountabilityId(a.school,key);const previous=await c.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2 FOR UPDATE',[id,a.school]);
 if(previous.rowCount){
 const old=previous.rows[0].state;
 if(old.withdrawnAccountabilityOnly===true&&old.cancelled?.source==='staff-absence-withdrawal')fail(409,'الغياب محفوظ والمساءلة ملغاة؛ يلزم تصحيح مستقل قبل إعادة إصدارها');
 if(!reviewed)return {id,created:false};
 const structured=old.accountability?.schema===1 && old.accountability.teacher===e.teacher && old.accountability.from===e.from && old.accountability.to===e.to;
 if(structured)return {id,created:false,structured:true,...(old.accountability.previousCancelledRecord?{reissueOf:old.accountability.previousCancelledRecord}:{})};
 // Generic historic records are never rewritten once signed, approved, edited,
 // delegated or archived. A pristine version-1 draft may gain its typed reply
 // contract atomically, preserving body, original ID, slots and number.
 const pristine=!old.accountability&&!old.approval&&!old.source&&!old.student&&!old.paperAttendance&&!old.appreciation&&old.version===1&&Array.isArray(old.history)&&old.history.length===0&&Array.isArray(old.slots)&&old.slots.length===2&&old.slots.every(s=>s.ink===null&&!s.signedBy&&!s.delegation)&&old.slots[0].id==='manager'&&old.slots[0].role==='manager'&&old.slots[0].account===a.id&&old.slots[1].id==='teacher'&&old.slots[1].role==='teacher'&&old.slots[1].account===e.teacher;
 if(!pristine||a.role!=='manager')return {id,created:false,structured:false,requiresReview:true};
 if(reviewedCalendar)calendar.assertStaffRange(await calendar.closures(c,a.school,e.from,e.to),e.from,e.to);
 const checked=require('./sequential-policy.cjs').create(a,id,old.body,old.slots,null,null,{schema:1,teacher:e.teacher,from:e.from,to:e.to,...await accountabilityNames(c,a,e.teacher)});
 const upgraded={...old,accountability:checked.accountability,version:old.version+1};
 const changed=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[upgraded.version,JSON.stringify(upgraded),id,a.school,old.version]);
 if(changed.rowCount!==1)fail(409,'Revision conflict');
 await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,'structure-absence-draft',upgraded.version]);
 return {id,created:false,structured:true,upgraded:true};
 }if(existingOnly)return null;if(reviewedCalendar)calendar.assertStaffRange(await calendar.closures(c,a.school,e.from,e.to),e.from,e.to);const hijri=d=>{const p=Object.fromEntries(new Intl.DateTimeFormat('ar-SA',{calendar:'islamic-umalqura',numberingSystem:'arab',timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(new Date(d+'T12:00:00Z')).map(x=>[x.type,x.value]));return '\u2066'+p.year+'-'+p.month+'-'+p.day+'\u2069'};const text='مسودة مساءلة عن غياب المعلم — للمراجعة قبل إصدار الخطاب الرسمي\nالمعلم: '+e.teacher+'\nمن: '+hijri(e.from)+' هـ / '+e.from+' م\nإلى: '+hijri(e.to)+' هـ / '+e.to+' م\nيرجى مراجعة واقعة الغياب وتقديم الإفادة وفق الإجراءات المعتمدة.\nهذه المسودة لا تغني عن الخطاب الرسمي.';const policy=require('./sequential-policy.cjs'),slots=[{id:'manager',account:principal,role:'manager'},{id:'teacher',account:e.teacher,role:'teacher'}],meta=reviewed?{schema:1,teacher:e.teacher,from:e.from,to:e.to,...await accountabilityNames(c,a,e.teacher),...(a.role==='teacher'?{managerName:authority.batchPrincipalName(c,a)}:{})}:null;const r=a.role==='manager'?policy.create(a,id,text,slots,null,null,meta):policy.createDelegatedAbsence(c,a,id,text,slots,meta);if(reissueOf)r.accountability.previousCancelledRecord=reissueOf;if(reissueMeta.preservedOccurrence===true){r.accountability.preservedOccurrence=true;r.accountability.previousFormalCancellation=reissueMeta.previousFormalCancellation;}if(numbering)r.transactionNumber=await (a.role==='manager'?require('./document-numbers.cjs').assign(c,a,id):require('./document-numbers.cjs').assign(c,a,id,await authority.authorization(c,a,authority.batchRecord(c,a,id))));await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[id,a.school,r.version,JSON.stringify(r)]);await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,reissueOf?'reissue-accountability':'create',r.version]);return {id,created:true,...(reviewed?{structured:true}:{})}}
 async function transferReviewedAbsencesTx(c,a,events){
  if(a.role!=='manager'||!Array.isArray(events)||!events.length||events.length>30)fail(400,'Invalid reviewed absence transfer');
  for(const e of events)await authority.guardManagerEvent(c,a,null,e);await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
  const results=[];for(const e of events){if(e.kind!=='absence'||e.from!==e.to)fail(400,'Single day absence required');const saved=await addTx(c,a,e),draft=await draftTx(c,a,e.key,true);results.push({...saved,teacher:e.teacher,day:e.from,draft})}
  return {results,waiting:await integrateWaiting(c,a,events)}
 }
 async function finishEventTx(c,a,b){
  const saved=await addTx(c,a,b);if(b.kind!=='absence')return saved;
  const draft=await draftTx(c,a,b.key,false,reviewedCalendar&&!saved.created);
  return {...saved,draft,waiting:reviewedCalendar&&!saved.created?[]:await integrateWaiting(c,a,[b])};
 }
 async function attachWaitingDocs(c,a,rows){
   const ids=rows.map(w=>'waiting-'+createHash('sha256').update(JSON.stringify([a.school,w.date,w.period,w.grade,w.section,w.reference])).digest('hex'));
   const docs=ids.length?(await c.query('SELECT id,state FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[])',[a.school,ids])).rows:[];
   const byId=new Map(docs.map(x=>[x.id,x.state])),formal=require('./formal-absence-cancellation.cjs'),formalLinks=await formal.links(c,a.school,docs.map(x=>x.state));
   for(let i=0;i<rows.length;i++){
    const w=rows[i],r=byId.get(ids[i]),text='سجل توزيع الانتظار اليومي\nالتاريخ: '+w.date+'\nالحصة: '+w.period+'\nالفصل: '+w.grade+' / '+w.section+'\nالمادة: '+w.subject+'\nالغائب: '+w.original+'\nالمنتظر: '+w.cover;
    if(!r)continue;
    if(r.body!==text||r.slots?.[0]?.account!==w.cover){w.documentConflict=true;w.previousDocument=ids[i];continue;}
    if(r.approval&&!require('./sequential-policy.cjs').verify(r)){w.documentConflict=true;continue;}
    const cancelled=formalLinks.get(r.id);let current=r;
    if(cancelled){const replacement=await require('./waiting-document-reissue.cjs').find(c,a.school,r,cancelled);w.formalCancellation=formal.publicRef(cancelled);w.documentCancelled=!replacement;w.canReissueWaitingDocument=!replacement&&r.waitingDuty?.completion===require('./staff-waiting-duty.cjs').COVER_ONLY&&r.source?.positions?.length===1;w.originalDocument={id:r.id,version:r.version};if(replacement){current=replacement;w.replacement=true;}}
    w.draft={id:current.id,shortRef:current.transactionNumber||current.id,approved:!!current.approval,...(require('./staff-waiting-duty.cjs').coverOnly(current)||current.waitingReissue?{signatureOnly:true}:{}),signed:current.slots.filter(s=>s.ink).length,total:current.slots.length,...(cancelled?{formalCancellation:formal.publicRef(cancelled),documentCancelled:w.documentCancelled}:{}),...(w.replacement?{replacement:true}:{})};
   }
 }
 async function listTx(c,a,teacher,from,to,includeWaiting=true,fullHistory=false,delegated=false){if(!fullHistory)range(from,to);else{date(from);date(to);if(to<from)fail(400,'Invalid range');}if(a.role==='teacher'&&teacher!==a.id&&!delegated)fail(403,'Forbidden');const q=await c.query("SELECT event_key,teacher,kind,from_day::text AS \"from\",to_day::text AS \"to\",note,created_by FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND from_day<=$4 AND to_day>=$3 ORDER BY from_day,event_key",[a.school,teacher,from,to]);const days=includeWaiting?await c.query("SELECT day::text AS date,state FROM hani_student_days WHERE school=$1 AND day BETWEEN $2 AND $3 ORDER BY day,student",[a.school,from,to]):{rows:[]};const waiting=new Map(),withdrawn=includeWaiting?await require('./staff-waiting-duty.cjs').withdrawnRefs(c,a.school,from,to):new Set();for(const r of days.rows)for(const p of r.state.slots||[]){if(!p.waiting||p.teacher!==teacher&&p.waiting.original!==teacher||require('./staff-waiting-duty.cjs').withdrawnSlot(withdrawn,a.school,r.date,r.state.profile,p))continue;const k=JSON.stringify([r.date,p.period,p.waiting.reference,r.state.profile?.grade,r.state.profile?.section]);if(!waiting.has(k))waiting.set(k,{date:r.date,period:p.period,grade:r.state.profile?.grade,section:r.state.profile?.section,subject:p.subject,start:p.start,end:p.end,original:p.waiting.original,cover:p.teacher,reference:p.waiting.reference})}if(includeWaiting){const dutyModule=require('./staff-waiting-duty.cjs');for(const duty of await dutyModule.read(c,a.school,from,to)){if(duty.original!==teacher&&duty.cover!==teacher)continue;const w=dutyModule.fields(duty),k=JSON.stringify([w.date,w.period,w.reference,w.grade,w.section]);if([...waiting.values()].some(x=>x.date===w.date&&x.grade===w.grade&&x.section===w.section&&x.period===w.period&&x.reference!==w.reference)||waiting.has(k)&&!dutyModule.same(waiting.get(k),w))fail(409,'تعارض سجل الانتظار المركزي مع السجل الدراسي؛ راجع الإسناد.');waiting.set(k,w);}}if(a.role==='manager'&&includeWaiting)await attachWaitingDocs(c,a,[...waiting.values()]);const ids=q.rows.filter(e=>e.kind==='absence').map(e=>accountabilityId(a.school,e.event_key));const docs=ids.length?(await c.query('SELECT id,state FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[])',[a.school,ids])).rows:[];const byId=new Map(docs.map(d=>[d.id,d.state])),formalLinks=await require('./formal-absence-cancellation.cjs').links(c,a.school,docs.map(d=>d.state));const closed=reviewedCalendar?await calendar.closures(c,a.school,from,to):[];return {events:q.rows.map(e=>{const id=accountabilityId(a.school,e.event_key),r=e.kind==='absence'?byId.get(id):null,formalCancellation=formalLinks.get(id),accountabilityCancelled=!!formalCancellation||r?.withdrawnAccountabilityOnly===true&&r.cancelled?.source==='staff-absence-withdrawal';if(r?.approval&&!require('./sequential-policy.cjs').verify(r))fail(409,'تعارض سلامة اعتماد المساءلة');return {...e,...(reviewedCalendar?{calendarConflict:e.kind==='absence'&&calendar.staffConflict(closed,e.from,e.to)}:{}),draft:r&&!accountabilityCancelled?{id,approved:!!r.approval,signed:r.slots.filter(s=>s.ink).length,total:r.slots.length}:null,...(accountabilityCancelled?{accountabilityCancelled:true,...(r?.simpleCancellation===true?{simpleCancellation:true}:{})}:{}),...(formalCancellation?{formalCancellation:require('./formal-absence-cancellation.cjs').publicRef(formalCancellation)}:{}),...(r?.accountability?.previousFormalCancellation?{previousFormalCancellation:r.accountability.previousFormalCancellation}:{}),...(!accountabilityCancelled&&r?.approval&&r.accountability?.decision?{decision:r.accountability.decision,...(typeof r.accountability.classification==='string'&&typeof r.accountability.excuseAccepted==='boolean'?{classification:r.accountability.classification,excuseAccepted:r.accountability.excuseAccepted}:{})}:{})}}),waiting:[...waiting.values()].map(w=>reviewedCalendar?{...w,calendarConflict:closed.some(x=>calendar.matches(x,'waiting')&&calendar.overlaps(x,w.date,w.date))}:w)}}

 async function draftWaitingTx(c,a,b,absenceKey=null){
  if(a.role!=='manager')authority.batchDate(c,a,b?.date,b?.original);
  if(!b||b.expectedAccount!==a.id||!Number.isInteger(b.period)||b.period<1||b.period>7||!Number.isInteger(b.grade)||typeof b.section!=='string'||!b.section||typeof b.reference!=='string'||!b.reference)fail(400,'Invalid waiting selection');
  date(b.date);if(reviewedCalendar)await calendar.lock(c,a.school);await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[a.school,b.date]);
  if(reviewedCalendar)await calendar.assertWaiting(c,a.school,b.date);
  const rows=(await c.query("SELECT d.state FROM hani_student_days d JOIN hani_sign_accounts s ON s.id=d.student AND s.school=d.school AND s.role='student' AND s.active=true WHERE d.school=$1 AND d.day=$2",[a.school,b.date])).rows;
  const matches=new Map();for(const {state:r} of rows)if(r.profile?.grade===b.grade&&r.profile?.section===b.section)for(const p of r.slots||[])if(p.period===b.period&&p.waiting?.reference===b.reference){const w={date:b.date,period:p.period,grade:b.grade,section:b.section,reference:b.reference,original:p.waiting.original,cover:p.teacher,subject:p.subject,start:p.start,end:p.end};matches.set(JSON.stringify(w),w);}
  if(matches.size!==1){const typed=(await require('./staff-waiting-duty.cjs').read(c,a.school,b.date,b.date)).filter(w=>w.grade===b.grade&&w.section===b.section&&w.period===b.period&&w.reference===b.reference&&w.original===b.original&&w.cover===b.cover);if(typed.length===1)return {id:typed[0].recordId,created:false};fail(409,'حصة الانتظار تغيرت أو لم تعد متاحة');}const w=[...matches.values()][0];
  if(w.original!==b.original||w.cover!==b.cover)fail(409,'تم تغيير إسناد الانتظار');return persistWaitingDutyTx(c,a,w,absenceKey);
 }
 async function persistWaitingDutyTx(c,a,w,absenceKey=null){
  const dutyModule=require('./staff-waiting-duty.cjs');const existing=(await dutyModule.read(c,a.school,w.date,w.date)).find(x=>x.grade===w.grade&&x.section===w.section&&x.period===w.period);if(existing&&!dutyModule.same(existing,w))fail(409,'يوجد تكليف انتظار محفوظ لهذه الحصة؛ راجعه قبل إسناد بديل.');const account=(await c.query("SELECT id,role FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND active=true AND role IN ('teacher','manager') FOR SHARE",[w.cover,a.school])).rows[0];if(!account)fail(409,'حساب المعلم غير متاح');
  const id='waiting-'+createHash('sha256').update(JSON.stringify([a.school,w.date,w.period,w.grade,w.section,w.reference])).digest('hex');
  const text='سجل توزيع الانتظار اليومي\nالتاريخ: '+w.date+'\nالحصة: '+w.period+'\nالفصل: '+w.grade+' / '+w.section+'\nالمادة: '+w.subject+'\nالغائب: '+w.original+'\nالمنتظر: '+w.cover;
  const old=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows[0]?.state;
  if(old){if(old.body!==text||old.slots[0]?.account!==w.cover||old.waitingDuty&&!dutyModule.same(dutyModule.row(a.school,old),w))fail(409,'يوجد أصل انتظار بتكليف سابق؛ راجعه قبل إنشاء مستند آخر');return {id,created:false};}
  const originalNames=await accountabilityNames(c,a,w.original),coverNames=await accountabilityNames(c,a,w.cover),directorName=a.role==='teacher'?authority.batchPrincipalName(c,a):coverNames.managerName;const source=await require('./v5-waiting-identity.cjs').sourceFor({...w,originalName:originalNames.teacherName,coverName:account.role==='manager'?directorName:coverNames.teacherName},directorName||'مدير المدرسة',{coverOnly:true,gradeOnly:require('./school-grade-authority.cjs').enabled(a.school),schoolName:(await require('./school-profile-pdf.cjs').profile(c,a)).schoolName});
  const policy=require('./sequential-policy.cjs'),slots=[{id:'cover',account:w.cover,role:account.role}],r=a.role==='manager'?policy.create(a,id,text,slots,source):policy.createDelegatedWaiting(c,a,id,text,slots,source,w);r.waitingDuty={...dutyModule.meta(w,a.id),...(absenceKey?{absenceEventKey:absenceKey}:{})};dutyModule.shape(a.school,r);
  if(numbering)r.transactionNumber=await (a.role==='manager'?require('./document-numbers.cjs').assign(c,a,id):require('./document-numbers.cjs').assign(c,a,id,await authority.authorization(c,a,authority.batchReceiptForDate(c,a,w.date,w.original))));
  await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[id,a.school,r.version,JSON.stringify(r)]);
  await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,'create',r.version]);
  return {id,created:true};
 }
 async function personalData(c,a){if(a.role!=='teacher')fail(403,'Teacher only');const bounds=(await c.query('SELECT min(from_day)::text AS "from",max(to_day)::text AS "to" FROM hani_staff_ledger WHERE school=$1 AND teacher=$2',[a.school,a.id])).rows[0],today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date()),from=bounds.from||today,to=bounds.to||today,names=Object.create(null);if(boundRoster){const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload,bind=(await c.query('SELECT source_staff_id FROM hani_staff_account_bindings WHERE school=$1 AND account=$2',[a.school,a.id])).rows;if(bind.length===1){const matches=(stage?.staff||[]).filter(x=>String(x.id??'')===bind[0].source_staff_id),name=matches.length===1&&typeof matches[0].name==='string'?matches[0].name.trim():'';if(name&&name.length<=150&&!/[\p{Cc}\p{Cf}]/u.test(name))names[a.id]=name;}}return {schoolName:(await require('./school-profile-pdf.cjs').profile(c,a)).schoolName,teacher:a.id,from,to,fullHistory:true,displayName:names[a.id]||null,names,...await listTx(c,a,a.id,from,to,false,true)};}

 function reviewedBatch(a,b){if(a.role!=='manager'&&(!authorityEnabled||a.role!=='teacher'))fail(403,'Manager only');if(!b||!Array.isArray(b.events)||b.events.length<1||b.events.length>30||new Set(b.events.map(e=>e?.key)).size!==b.events.length||new Set(b.events.map(e=>e?.teacher)).size!==b.events.length||typeof b.createDrafts!=='boolean')fail(400,'Invalid absence batch');return [...b.events].sort((x,y)=>String(x?.key).localeCompare(String(y?.key)));}
 function reviewedChoices(b){const choices=b?.choices??{};if(!choices||typeof choices!=='object'||Array.isArray(choices)||Object.keys(choices).length>2000||Object.entries(choices).some(([k,v])=>!(/^[a-f0-9]{64}$/).test(k)||typeof v!=='string'||!v||v.length>200))fail(400,'Invalid waiting choices');return choices;}
 function planDigest(events,days,activation=null){const data=[events.map(x=>[x.key,x.teacher,x.from,x.to,x.note.trim(),x.reissueOf||null]),days.map(d=>[d.date,d.jobs,d.unassigned,d.vacancies||[],d.conflicts||[],d.skipped||null,(d.preservedWaiting||[]).map(w=>[w.recordId||null,w.date,w.period,w.grade,w.section,w.subject,w.original,w.cover,w.start,w.end,w.reference])])];if(activation)data.push(require('../v5-original/raw-central-sync-model.js').canonical(activation));return createHash('sha256').update(JSON.stringify(data)).digest('hex');}
 // Review and commit use the same cycle. An existing fact whose document was
 // withdrawn gets a fresh accountability only; no student or waiting write.
 async function reviewedCycle(c,a,events,choices,simulate){
  const results=[];
  for(const e of events){
   const saved=await addTx(c,a,e,{review:true});const draft=simulate?null:await draftTx(c,a,e.key,true,reviewedCalendar&&!saved.created,saved.reissueOf||null,saved);
   results.push({...saved,teacher:e.teacher,draft,...(draft?.reissueOf?{reissueOf:draft.reissueOf}:{})});
  }
  const created=events.filter(e=>results.some(r=>r.key===e.key&&r.created)),fresh=created.filter(e=>!results.find(r=>r.key===e.key).reissueOf),reissued=events.filter(e=>results.some(r=>r.key===e.key&&r.reissueOf));
  if(created.length>0&&created.length!==events.length)fail(409,'جزء من الغياب محفوظ مسبقًا؛ راجع السجلات قبل إعادة النشر');
  if(created.length&&!fresh.length&&Object.keys(choices).length)fail(409,'لا توجد حصص انتظار جديدة للتعديل؛ أعد عرض الخطة');
  const waiting=await integrateWaiting(c,a,fresh,{review:fresh.length>0,choices,simulate});
  // Reissue itself creates no new duty. Read actual preserved values, including
  // older student-backed waiting references, and keep them out of editable jobs.
  for(const e of reissued){
   const {waiting:kept}=await listTx(c,a,e.teacher,e.from,e.to,true);
   for(let t=Date.parse(e.from+'T12:00:00Z');t<=Date.parse(e.to+'T12:00:00Z');t+=86400000){
    const date=new Date(t).toISOString().slice(0,10),day=waiting.find(d=>d.date===date)||{date,jobs:[],unassigned:[],signatureDrafts:[],missing:[],vacancies:[]};
    if(!waiting.includes(day))waiting.push(day);
    day.preservedWaiting??=[];
    for(const w of kept.filter(w=>w.date===date&&w.original===e.teacher))day.preservedWaiting.push({...w,recordId:w.draft?.id||null,approved:w.draft?.approved===true,signed:(w.draft?.signed||0)>0});
   }
  }
  for(const d of waiting)if(d.preservedWaiting)d.preservedWaiting.sort((x,y)=>x.period-y.period||x.grade-y.grade||x.section.localeCompare(y.section)||x.reference.localeCompare(y.reference));
  waiting.sort((x,y)=>x.date.localeCompare(y.date));
  return {results,created,fresh,reissued,waiting};
 }
 // The saved weekly timetable is identified by the exact teacher account,
 // grade and period, never the display subject label or unrelated vacancies.
 // This is a read-only review of missing selected teacher lessons.
 async function savedAssignmentActivation(c,a,events,days){
  if(!boundRoster||!days.some(d=>d.skipped==='no-timetable'||d.vacancies?.length))return null;
  const row=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0],ref=row?.payload?.v5TimetableReference;
  if(!ref||!Array.isArray(ref.assignments)||!Array.isArray(ref.grades)||!Array.isArray(ref.periods))return null;
  const missing=new Map();
  for(const day of days){
   if(day.skipped==='reviewed-calendar'||!day.vacancies?.length&&day.skipped!=='no-timetable')continue;
   const weekday=new Date(day.date+'T12:00:00Z').getUTCDay(),absent=new Set(events.filter(e=>e.from<=day.date&&e.to>=day.date).map(e=>e.teacher)),actual=[...(day.jobs||[]),...(day.unassigned||[])];
   if(weekday>4)continue;
   for(const a of ref.assignments){if(!absent.has(a.account))continue;const grade=ref.grades.find(g=>g.grade===a.grade),lessons=grade?.lessons?.[weekday];
    if(!Array.isArray(lessons))continue;
    for(let k=0;k<lessons.length;k++){const p=ref.periods[k];if(lessons[k]!==a.key||p?.kind!=='lesson'||!Number.isInteger(p.period))continue;
     if(actual.some(j=>j.original===a.account&&j.period===p.period&&j.classes?.some(cls=>Number(cls.grade)===a.grade)))continue;
     const key=JSON.stringify([day.date,a.account,p.period]);if(!missing.has(key))missing.set(key,{date:day.date,teacher:a.account,period:p.period,subject:ref.subjects?.[a.key]?.name||'',grades:[]});const item=missing.get(key);if(!item.grades.includes(a.grade))item.grades.push(a.grade);
    }
   }
  }
  const lessons=[...missing.values()].sort((x,y)=>x.date.localeCompare(y.date)||x.period-y.period||x.teacher.localeCompare(y.teacher));
  if(!lessons.length)return null;
  const effective=lessons[0].date,approved=row.payload.v5ApprovedTimetableReference,sectionChoices=await require('./legacy-stage.cjs').activationSectionChoices(c,a.school,ref,approved?.sections),sections=sectionChoices&&!sectionChoices.some(x=>x.ambiguous||!x.section)?Object.fromEntries(sectionChoices.map(x=>[x.grade,x.section])):null;
  return {revision:row.revision,effective,approvedEffective:approved?.effective||null,sections,sectionChoices,lessons,reason:approved?.effective&&effective<approved.effective?'before-effective':!sections?'sections-unverified':null};
 }
 // Simulate using the exact central timetable, then discard all writes.
 async function previewCycle(c,a,events,choices,prepare=null,scope=null){
  await c.query('SAVEPOINT waiting_preview');try{
   if(prepare)await require('./legacy-stage.cjs').publishTimetableReferenceTx(c,a,{expectedAccount:a.id,...prepare},scope);
   const result=await reviewedCycle(c,a,events,choices,true);
   if(result.created.length!==events.length)fail(409,'الغياب محفوظ مسبقًا؛ افتح سجله ولا تعد إسناد انتظاره');
   return {...result,activation:await savedAssignmentActivation(c,a,result.fresh,result.waiting)};
  }finally{await c.query('ROLLBACK TO SAVEPOINT waiting_preview');await c.query('RELEASE SAVEPOINT waiting_preview');}
 }
 function automaticActivation(activation){
  if(!activation)return null;
  if(activation.approvedEffective&&activation.effective<=activation.approvedEffective)fail(409,'تاريخ الغياب أسبق من سريان الجدول المعتمد أو يطابقه؛ راجع تاريخ السريان في إعدادات الجدول. لم يُنشر شيء.');
  const choices=activation.sectionChoices;
  if(!choices?.length||choices.some(x=>x.ambiguous))fail(409,'توجد شعب غير متطابقة في بيانات المدرسة؛ راجع إعدادات الجدول. لم يُنشر شيء.');
  // Director requested no separate confirmation in the single-section school.
  // Existing actual sections are authoritative; only unregistered grades use
  // the default section name أ. Values are returned before the signed publish.
  const sections=Object.fromEntries(choices.map(x=>[x.grade,x.section||'أ']));
  return {revision:activation.revision,effective:activation.effective,sections,activation:'confirmed-school-sections'};
 }
 async function reviewPlanTx(c,a,b,scope=null){
  let events=reviewedBatch(a,b);const choices=reviewedChoices(b);
  if(b.expectedAccount!==a.id)fail(409,'Session account changed');
  for(const e of events){if(e?.kind!=='absence'||typeof e.key!=='string'||!(/^[a-zA-Z0-9_-]{1,128}$/).test(e.key)||typeof e.teacher!=='string'||typeof e.note!=='string'||e.note.length>2000)fail(400,'Invalid absence event');range(e.from,e.to);if(Date.parse(e.to)-Date.parse(e.from)>30*86400000)fail(400,'خطة الانتظار التفاعلية بحد أقصى ٣١ يومًا للدفعة');}
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);if(a.role==='manager')events=await require('./staff-absence-withdrawal.cjs').successorEvents(c,a,events);
  let result,plannedActivation=null;
  if(b.autoActivate===true){
   if(a.role!=='manager')fail(403,'تفعيل الجدول من صلاحية المدير');
   if(!scope)fail(409,'اعتمد الفصل الدراسي الأول قبل إعداد الانتظار.');
   const baseline=await previewCycle(c,a,events,{},null,scope);
   plannedActivation=automaticActivation(baseline.activation);
   result=plannedActivation?await previewCycle(c,a,events,choices,plannedActivation,scope):Object.keys(choices).length?await previewCycle(c,a,events,choices,null,scope):baseline;
   if(plannedActivation&&result.activation)fail(409,'لم تتطابق الحصص المحفوظة بعد التفعيل؛ راجع أصل الجدول.');
  }else result=await previewCycle(c,a,events,choices);
  const days=result.waiting;
  return {events,fingerprint:planDigest(events,days,plannedActivation),activation:result.activation,...(plannedActivation?{plannedActivation}:{}),days:days.map(({date,jobs,unassigned,vacancies,skipped,preservedWaiting})=>({date,jobs,unassigned,vacancies,skipped,...(preservedWaiting?{preservedWaiting}:{})}))};
 }

 async function signReviewedDraft(c,a,draft,teacher,ink){const policy=require('./sequential-policy.cjs');if(!draft?.id||draft.structured!==true||!policy.validInk(ink))fail(409,'تعذر تأكيد التوقيع المبدئي');const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,draft.id])).rows[0]?.state;if(r?.accountability?.teacher!==teacher||r.slots?.[0]?.account!==authority.batchPrincipal(c,a)||r.slots[1]?.account!==teacher||r.cancelled)fail(409,'مسار التوقيع تغير');if(r.slots[0].ink){if(r.slots[0].signedBy!==a.id||require('../v5-original/raw-central-sync-model.js').canonical(r.slots[0].ink)!==require('../v5-original/raw-central-sync-model.js').canonical(ink))fail(409,'يوجد توقيع مبدئي سابق مختلف');return;}const signed=a.role==='manager'?policy.sign(a,r,r.version,'manager',ink,'remote',1):await policy.signDelegatedAbsence(c,a,r,r.version,ink);const q=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[signed.version,JSON.stringify(signed),r.id,a.school,r.version]);if(q.rowCount!==1)fail(409,'Revision conflict');await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[r.id,a.school,a.id,'sign',signed.version]);}
 return {
 withdrawAbsence(session,b,scope=null){return tx(session,async(c,a)=>{await authority.guardManagerRecord(c,a,scope,b?.record,['fill','issue','approve']);const service=require('./staff-absence-withdrawal.cjs');if(b?.simple===true){if(scope){await require('./academic-terms.cjs').lockCurrent(c,a,scope);const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,b.record])).rows[0]?.state;if(!r?.accountability)fail(409,'المساءلة غير متاحة ضمن الفصل الدراسي');require('./academic-terms.cjs').checkDates(scope,r.accountability.from,r.accountability.to);}return service.simpleWithdraw(c,a,b);}return service.withdraw(c,a,b);});},
 formalCancelAbsence(session,b,scope=null){return tx(session,async(c,a)=>{if(!b?.checkOnly)await authority.guardManagerRecord(c,a,scope,b?.record,['fill','issue','approve']);return require('./formal-absence-cancellation.cjs').cancel(c,a,b,{numbering,scope,resolveNames:accountabilityNames,requireApprovalStamp});});},
 formalCancelWaiting(session,b,scope=null){return tx(session,(c,a)=>require('./formal-absence-cancellation.cjs').cancelWaiting(c,a,b,{numbering,scope,resolveNames:accountabilityNames,requireApprovalStamp}));},
 reissueWaitingDocument(session,b,scope=null){return tx(session,(c,a)=>require('./waiting-document-reissue.cjs').issue(c,a,b,{numbering,scope,boundRoster}));},
 waitingPlan(session,b,scope=null,grantId=null,action='issue'){return tx(session,async(c,a)=>{const events=reviewedBatch(a,b);if(a.role==='teacher'){if(!authorityEnabled||!grantId||b.autoActivate===true)fail(403,'التكليف لا يسمح بتفعيل الجدول');await authority.beginBatch(c,a,session,scope,grantId,events,action);}else if(grantId)fail(403,'Invalid authority scope');else for(const e of events){await authority.guardManagerEvent(c,a,scope,e,'issue');await authority.guardManagerEvent(c,a,scope,e,'fill');}if(scope)for(const e of events)await require('./academic-terms.cjs').lockCurrent(c,a,scope,e.from,e.to);return reviewPlanTx(c,a,b,scope);});},
 draftWaiting(session,b,scope=null){return tx(session,async(c,a)=>{if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope,b?.date);return draftWaitingTx(c,a,b);})},
 transferReviewedAbsencesTx,
 replaySignedAbsence(session,b){return tx(session,async(c,a)=>{
  if(a.role!=='manager'||b?.expectedAccount!==a.id||b.expectedSchool!==a.school||typeof b.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(b.id)||b.intent!=='sign-and-send-on-reconnect')fail(403,'هوية أو إذن إرسال المسودة غير صحيح');
  const policy=require('./sequential-policy.cjs');if(!policy.validInk(b.ink))fail(400,'يلزم توقيع المدير الحقيقي المرسوم لهذه المسودة');
  const canonical=require('../v5-original/raw-central-sync-model.js').canonical,digest=v=>createHash('sha256').update(canonical(v)).digest('hex');
  const staged=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload?.ownerPendingAbsences2026?.find(x=>x.id===b.id&&x.actor===a.id&&x.school===a.school);if(!staged)fail(409,'لم يتم تأكيد المسودة المركزية');await authority.guardManagerEvent(c,a,null,{kind:'absence',teacher:staged.teacher,from:staged.from,to:staged.to});await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
  const stage=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[a.school])).rows[0];
  const items=stage?.payload?.ownerPendingAbsences2026||[],old=items.find(x=>x.id===b.id&&x.actor===a.id&&x.school===a.school);
  if(!old||old.kind!=='absence'||old.fingerprint!==b.fingerprint)fail(409,'لم يتم تأكيد المسودة المركزية ذات المعرف المطابق');
  const fingerprint=digest([a.id,a.school,old.id,old.fingerprint,b.ink,b.intent]);
  if(old.status==='sent-for-teacher'){if(old.replayFingerprint!==fingerprint)fail(409,'أُرسلت هذه المسودة مسبقًا بطريقة أخرى؛ لم يستبدل التوقيع');return {item:old,existing:true,revision:stage.revision};}
  if(old.status!=='pending-review')fail(409,'لم تعد المسودة قابلة للإرسال');
  if(Date.parse(old.to)-Date.parse(old.from)>30*86400000)fail(409,'الفترات الأطول من ٣١ يومًا تحتاج مراجعة المدير أثناء الاتصال');
  if((stage.payload.staff||[]).filter(x=>String(x.id)===old.source).length!==1||(stage.payload.rawRetiredStaff2026||[]).some(x=>x.id===old.source))fail(409,'المعلم نُقل أو لم يعد موجودًا؛ بقيت المسودة للمراجعة');
  const bind=await c.query("SELECT b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts t ON t.id=b.account AND t.school=b.school AND t.role='teacher' AND t.active=true WHERE b.school=$1 AND b.source_staff_id=$2 FOR SHARE OF t",[a.school,old.source]);
  if(bind.rowCount!==1||bind.rows[0].account!==old.teacher)fail(409,'تغير ارتباط حساب المعلم؛ لم يُرسل شيء');
  // The same stable key as the explicit online manager publication prevents
  // duplicate official absences even if a second device has the pending draft.
  const key='ui-absence-'+createHash('sha256').update(JSON.stringify(['staff-absence-ui-v1',a.id,old.teacher,old.from,old.to])).digest('hex');
  const event={key,teacher:old.teacher,kind:'absence',from:old.from,to:old.to,note:old.notes};
  const saved=await addTx(c,a,event),draft=await draftTx(c,a,key,true,reviewedCalendar&&!saved.created);
  if(!draft?.id||draft.structured!==true)fail(409,'لا يمكن تأكيد مسار المساءلة الحالي');
  const q=await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,draft.id]);let record=q.rows[0]?.state;
  if(record?.accountability?.schema!==1||record.accountability.teacher!==old.teacher||record.accountability.from!==old.from||record.accountability.to!==old.to||record.cancelled||record.approval||record.slots?.length!==2||record.slots[0].id!=='manager'||record.slots[0].account!==a.id||record.slots[1].id!=='teacher'||record.slots[1].account!==old.teacher)fail(409,'مسار التوقيع تغير؛ بقيت المسودة للمراجعة');
  if(record.slots[0].ink){if(record.slots[0].signedBy!==a.id||digest(record.slots[0].ink)!==digest(b.ink))fail(409,'يوجد توقيع سابق مختلف؛ لم يتم استبداله');}
  else {if(record.slots[1].ink)fail(409,'مرحلة التوقيع تغيرت');const signed=policy.sign(a,record,record.version,'manager',b.ink,'remote',1);
   const updated=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[signed.version,JSON.stringify(signed),signed.id,a.school,record.version]);if(updated.rowCount!==1)fail(409,'تغيرت المساءلة أثناء الإرسال');
   await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[signed.id,a.school,a.id,'sign',signed.version]);record=signed;}
  const waiting=saved.created?await integrateWaiting(c,a,[event]):[];
  const summary={days:waiting.length,assignments:waiting.reduce((n,x)=>n+(x.jobs?.length||0),0),unassigned:waiting.reduce((n,x)=>n+(x.unassigned?.length||0),0),missing:waiting.reduce((n,x)=>n+(x.missing?.length||0),0),skipped:waiting.filter(x=>x.skipped).length};
  const item={...old,status:'sent-for-teacher',eventKey:key,recordId:draft.id,sentAt:new Date().toISOString(),replayFingerprint:fingerprint,waitingSummary:summary};
  const payload={...stage.payload,ownerPendingAbsences2026:items.map(x=>x.id===old.id?item:x)},json=JSON.stringify(payload),manifest=require('./legacy-inventory.cjs').inventory(payload);
  const update=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[a.school,json,a.id,stage.revision]);if(update.rowCount!==1)fail(409,'تغيرت المسودة المركزية');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[a.school,update.rows[0].revision,json,manifest.sha256,a.id]);
 
 return {item,revision:update.rows[0].revision,existing:false};
 })},
 addLegacyAbsence(session,b,scope=null){return tx(session,async(c,a)=>{if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope,b?.day);
  if(a.role!=='manager')fail(403,'Manager only');
  if(b?.expectedAccount!==a.id)fail(409,'Account changed');
  if(typeof b.teacher!=='string'||!b.teacher)fail(400,'Invalid teacher');
  const day=date(b.day),teacher=b.teacher,note=b.note===undefined?'':b.note;
  if(b.sourceStaff!==undefined){if(typeof b.sourceStaff!=='string'||!b.sourceStaff||b.sourceStaff.length>128)fail(400,'Invalid staff identity');const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0];if(!stage||(stage.payload.staff||[]).filter(x=>String(x.id??'')===b.sourceStaff).length!==1)fail(409,'Staff identity not available');const bind=await c.query('SELECT account FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2',[a.school,b.sourceStaff]);if(bind.rowCount!==1||bind.rows[0].account!==teacher)fail(409,'Permanent teacher binding required');}
  if(typeof note!=='string'||note.length>2000)fail(400,'Invalid note');
  await authority.guardManagerEvent(c,a,scope,{kind:'absence',teacher,from:day,to:day});await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
  const target=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true FOR SHARE",[teacher,a.school]);
  if(!target.rowCount)fail(404,'Teacher unavailable');
  const existing=await c.query("SELECT event_key,note FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day<=$3 AND to_day>=$3 ORDER BY from_day,event_key LIMIT 1",[a.school,teacher,day]);
  if(existing.rowCount)return {key:existing.rows[0].event_key,created:false,noteChanged:existing.rows[0].note!==note.trim()};
  const key='central-absence-'+createHash('sha256').update(JSON.stringify([a.school,teacher,day])).digest('hex');
  return finishEventTx(c,a,{key,teacher,kind:'absence',from:day,to:day,note});
 })},
 directory(session){return tx(session,async(c,a)=>(await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND role IN ('manager','teacher') AND ($2='manager' OR id=$3) ORDER BY id",[a.school,a.role,a.id])).rows)},
 add(session,b,scope=null){return tx(session,async(c,a)=>{await authority.guardManagerEvent(c,a,scope,b);if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope,b?.from,b?.to);if(b?.kind==='absence')await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);return finishEventTx(c,a,b);})},
 draftAccountability(session,key){return tx(session,async(c,a)=>{const id=accountabilityId(a.school,key);await authority.guardManagerRecord(c,a,null,id,['fill','issue','approve']);const row=(await c.query("SELECT kind,teacher,from_day::text AS \"from\",to_day::text AS \"to\" FROM hani_staff_ledger WHERE school=$1 AND event_key=$2",[a.school,key])).rows[0];if(row){await authority.guardManagerEvent(c,a,null,row,'fill');await authority.guardManagerEvent(c,a,null,row,'issue');}if(reviewedCalendar&&a.role==='manager')await calendar.lock(c,a.school);return draftTx(c,a,key)})},
 batchAbsence(session,b,scope=null,grantId=null){return tx(session,async(c,a)=>{
  const events=reviewedBatch(a,b);if(a.role==='teacher'){if(!authorityEnabled||!grantId||!b.waitingPlan||b.waitingPlan.plannedActivation!==undefined)fail(403,'التكليف لا يسمح بتفعيل الجدول');await authority.beginBatch(c,a,session,scope,grantId,events);}else if(grantId)fail(403,'Invalid authority scope');else for(const e of events)await authority.guardManagerEvent(c,a,scope,e);if(scope)for(const e of events)await require('./academic-terms.cjs').lockCurrent(c,a,scope,e.from,e.to);
  const review=b.waitingPlan!==undefined;await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);const choices=review?reviewedChoices(b.waitingPlan):{};
  if(review&&(b.expectedAccount!==a.id||!require('./sequential-policy.cjs').validInk(b.ink)||!(/^[a-f0-9]{64}$/).test(b.waitingPlan?.fingerprint||'')))fail(400,'أكد خطة الانتظار والتوقيع قبل النشر');
  for(const e of events){if(e.kind!=='absence')fail(400,'Absence only');if(review&&Date.parse(e.to)-Date.parse(e.from)>30*86400000)fail(400,'خطة الانتظار التفاعلية بحد أقصى ٣١ يومًا للدفعة');}
  if(!review){
   const results=[];for(const e of events){const saved=await addTx(c,a,e),draft=await draftTx(c,a,e.key,true,reviewedCalendar&&!saved.created);results.push({...saved,teacher:e.teacher,draft});}
   return {results,waiting:await integrateWaiting(c,a,events.filter(e=>results.some(r=>r.key===e.key&&r.created)))};
  }
  let plannedActivation=null;
  if(b.waitingPlan.plannedActivation!==undefined){
   if(!scope)fail(409,'اعتمد الفصل الدراسي الأول قبل التفعيل.');
   // Exact retries after a successful atomic commit must not try to activate
   // the same edition again. The ordinary reviewed cycle verifies the signed
   // records and returns the preserved waiting duties on that retry.
   const already=(await c.query('SELECT event_key FROM hani_staff_ledger WHERE school=$1 AND event_key=ANY($2::text[])',[a.school,events.map(e=>e.key)])).rows;
   if(already.length&&already.length!==events.length)fail(409,'جزء من الغياب محفوظ مسبقًا؛ راجع السجلات.');
   if(!already.length){
    const baseline=await previewCycle(c,a,events,{},null,scope),expected=automaticActivation(baseline.activation);
    if(!expected||require('../v5-original/raw-central-sync-model.js').canonical(expected)!==require('../v5-original/raw-central-sync-model.js').canonical(b.waitingPlan.plannedActivation))fail(409,'تغير الجدول قبل الإرسال؛ أعد مراجعة البدلاء.');
    plannedActivation=expected;
    await require('./legacy-stage.cjs').publishTimetableReferenceTx(c,a,{expectedAccount:a.id,...expected},scope);
   }
  }
  const {results,created,fresh,reissued,waiting}=await reviewedCycle(c,a,events,choices,false);
  if(created.length&&planDigest(events,waiting,plannedActivation)!==b.waitingPlan.fingerprint)fail(409,'تغير الجدول أو إتاحة البدلاء؛ أعد مراجعة خطة الانتظار قبل النشر');
  if(created.length&&await savedAssignmentActivation(c,a,fresh,waiting))fail(409,'حصص المعلم المحفوظة لا تطابق جدول الانتظار المعتمد؛ فعّل الإسناد أولًا. لم يُنشر الغياب.');
  for(const item of results)await signReviewedDraft(c,a,item.draft,item.teacher,b.ink);
  if(!created.length){
   const from=events.map(x=>x.from).sort()[0],to=events.map(x=>x.to).sort().at(-1),duties=await require('./staff-waiting-duty.cjs').read(c,a.school,from,to);
   for(const d of duties.filter(x=>events.some(e=>!reissued.includes(e)&&e.teacher===x.original&&e.from<=x.date&&x.date<=e.to))){let day=waiting.find(x=>x.date===d.date);if(!day)waiting.push(day={date:d.date,jobs:[],unassigned:[],signatureDrafts:[]});day.signatureDrafts.push({id:d.recordId,created:false,grade:d.grade,section:d.section,period:d.period,original:d.original,cover:d.cover});}
  }
  return {results,waiting};
 })},
 personal(session){return tx(session,(c,a)=>personalData(c,a));},
 async personalPdf(session,expectedAccount){const data=await tx(session,async(c,a)=>{if(expectedAccount!==a.id)fail(409,'Session account changed');return personalData(c,a)});return require('./v5-staff-rolling-pdf.cjs').renderLedger(data);},
 // This is an internal read-only digest, never an API endpoint.
 async waitingFence(session,scope){try{return await tx(session,async(c,a)=>require('./staff-waiting-fence.cjs').exactFence(c,a,scope),{readOnly:true});}catch(e){if(e.code==='57014'||e.code==='42883'||e.code==='42P01')return null;throw e;}},
 archive(session,scope=null,grantId=null,selectedDay=null,{preparation=false}={}){return tx(session,async(c,a)=>{
  if(preparation&&(a.role!=='manager'||!scope||grantId))fail(403,'Manager preparation only');
  const delegated=a.role==='teacher';if(delegated){if(!authorityEnabled||!grantId)fail(403,'Manager only');await authority.readModule(c,session,scope,grantId);}else if(grantId)fail(403,'Invalid authority scope');
  const term=require('./academic-terms.cjs');if(scope)term.checkDates(scope,scope.from,scope.to);// Internal PDF projection. The true term still controls authorization and full event containment.
  if(selectedDay!==null){date(selectedDay);if(!scope||delegated||grantId)fail(403,'Manager term preview only');term.checkDates(scope,selectedDay);}
  const waitBounds=selectedDay?{from:selectedDay,to:selectedDay}:scope;
  const withdrawalReview=delegated||preparation?null:await require('./staff-absence-withdrawal.cjs').reconcileSimple(c,a,scope);
  if(!delegated&&!preparation)await require('./waiting-signature-recovery.cjs').reconcileWaiting(c,a,null,waitBounds);
  const activeAccountability=require('./staff-active-day.cjs').activeAccountability,datesArgs=[a.school,scope?.from||null,scope?.to||null];
  const events=(await c.query("SELECT a.id AS teacher,a.active,min(l.from_day)::text AS first,max(l.to_day)::text AS last FROM hani_sign_accounts a LEFT JOIN hani_staff_ledger l ON l.school=a.school AND l.teacher=a.id AND ($2::date IS NULL OR l.from_day>=$2 AND l.to_day<=$3) AND ($4::date IS NULL OR (l.from_day<=$4 AND l.to_day>=$4)) WHERE a.school=$1 AND a.role='teacher' GROUP BY a.id,a.active HAVING a.active OR count(l.event_key)>0 ORDER BY a.id",[...datesArgs,selectedDay])).rows;
  const names=Object.create(null),roster=[];
  let canonical=null;
  if(boundRoster){
   const stage=(await c.query("SELECT payload FROM hani_legacy_stage WHERE school=$1"+(preparation?"":" FOR SHARE"),[a.school])).rows[0]?.payload;
   const counts=new Map();for(const s of (stage?.staff||[])){const key=String(s.id??'');if(key)counts.set(key,(counts.get(key)||0)+1);}
   const bindings=(await c.query("SELECT source_staff_id,account FROM hani_staff_account_bindings WHERE school=$1",[a.school])).rows;
   const byAccount=new Map();for(const b of bindings){if(!byAccount.has(b.account))byAccount.set(b.account,[]);byAccount.get(b.account).push(b.source_staff_id);}
   canonical=new Set([...byAccount].filter(([,ids])=>ids.length===1&&counts.get(ids[0])===1).map(([account])=>account));
  }
  for(const {teacher,active,first,last} of events){const current=active===true&&(!canonical||canonical.has(teacher));if(!first&&!current)continue;const profile=await accountabilityNames(c,a,teacher,preparation);const data=first?await listTx(c,a,teacher,first,last,false,true,delegated):{events:[]};const legacyEvents=scope?data.events.filter(e=>term.contained(scope,e.from,e.to)&&(!selectedDay||e.from<=selectedDay&&e.to>=selectedDay)):data.events;const allEvents=scope&&current&&!delegated&&!selectedDay?await require('../drafts/staff-reconciliation/hodoor/server/cumulative-ledger.cjs').project(c,a,teacher,scope.from,scope.to,legacyEvents):legacyEvents;const history=legacyEvents.filter(e=>e.kind==='absence').map(e=>({...e,activeAccountability:activeAccountability(e)}));names[teacher]=profile.teacherName||teacher;roster.push({id:teacher,name:names[teacher],active:current,events:history,allEvents,from:first,to:last});}
  const teachers=roster.filter(t=>t.events.length);
  const q=await c.query("SELECT d.day::text AS date,d.state->'profile' AS profile,p.slot FROM hani_student_days d CROSS JOIN LATERAL jsonb_array_elements(d.state->'slots') p(slot) WHERE d.school=$1 AND ($2::date IS NULL OR d.day BETWEEN $2 AND $3) AND p.slot->'waiting' IS NOT NULL AND p.slot->'waiting' <> 'null'::jsonb ORDER BY d.day",[a.school,waitBounds?.from||null,waitBounds?.to||null]);
  const bounds=waitBounds?{first:waitBounds.from,last:waitBounds.to}:(await c.query("SELECT min(state->'waitingDuty'->>'date') AS first,max(state->'waitingDuty'->>'date') AS last FROM hani_sign_records WHERE school=$1 AND state ? 'waitingDuty'",[a.school])).rows[0];
  const unique=new Map(),dutyModule=require('./staff-waiting-duty.cjs'),withdrawn=await dutyModule.withdrawnRefs(c,a.school,waitBounds?.from||null,waitBounds?.to||null);
  const add=w=>{const key=JSON.stringify([w.date,w.period,w.grade,w.section,w.reference]);const previous=unique.get(key);if(previous&&!dutyModule.same(previous,w)||[...unique.values()].some(x=>x.date===w.date&&x.period===w.period&&x.grade===w.grade&&x.section===w.section&&x.reference!==w.reference))fail(409,'تعارض سجل الانتظار المركزي مع السجل الدراسي؛ راجع الإسناد.');unique.set(key,w)};
  for(const row of q.rows){const p=row.slot;if(dutyModule.withdrawnSlot(withdrawn,a.school,row.date,row.profile,p))continue;const w={date:row.date,period:p.period,grade:row.profile?.grade,section:row.profile?.section,subject:p.subject,start:p.start,end:p.end,original:p.waiting.original,cover:p.teacher,reference:p.waiting.reference};if(!Number.isInteger(w.period)||w.period<1||w.period>7||!Number.isInteger(w.grade)||typeof w.section!=='string'||typeof w.original!=='string'||typeof w.cover!=='string'||typeof w.reference!=='string')fail(409,'توجد حصة انتظار ناقصة الهوية');add(w);}
  if(bounds.first)for(const duty of await dutyModule.read(c,a.school,bounds.first,bounds.last))add(dutyModule.fields(duty));
  const waiting=[...unique.values()];await attachWaitingDocs(c,a,waiting);
  for(const id of new Set(waiting.flatMap(w=>[w.original,w.cover]))){if(names[id])continue;const detail=await accountabilityNames(c,a,id,preparation);names[id]=id===a.id?'مدير المدرسة':detail.teacherName||id;}
  for(const w of waiting){const matches=(teachers.find(t=>t.id===w.original)?.events||[]).filter(e=>e.from<=w.date&&e.to>=w.date);if(matches.length===1)w.eventKey=matches[0].event_key;else if(matches.length>1)w.linkConflict=true;}
  const drafts=[...teachers.flatMap(t=>t.events.map(e=>e.draft)),...waiting.map(w=>w.draft)].filter(Boolean);
  if(drafts.length){
   const ids=[...new Set(drafts.map(d=>d.id))],records=(await c.query("SELECT id,version,state FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[])",[a.school,ids])).rows,byId=new Map(records.map(x=>[x.id,x]));
   const viewed=(await c.query("SELECT p.record,p.actor,p.version,p.viewed_at FROM hani_sign_receipts p JOIN hani_sign_records r ON r.id=p.record AND r.version=p.version WHERE r.school=$1 AND r.id=ANY($2::text[])",[a.school,ids])).rows,opened=new Map(viewed.map(x=>[JSON.stringify([x.record,x.actor,x.version]),x.viewed_at]));
   const reminders=(await c.query("SELECT p.record,p.version,p.action,max(p.at) AS reminded_at FROM hani_sign_audit p JOIN hani_sign_records r ON r.id=p.record AND r.version=p.version WHERE r.school=$1 AND r.id=ANY($2::text[]) AND p.action LIKE 'remind:%' GROUP BY p.record,p.version,p.action",[a.school,ids])).rows,reminded=new Map(reminders.map(x=>[JSON.stringify([x.record,x.version,x.action]),x.reminded_at]));
   const active=new Set(roster.filter(t=>t.active).map(t=>t.id));
   for(const draft of drafts){const row=byId.get(draft.id);if(!row)fail(409,'تغير السجل؛ أعد فتح القائمة.');const r=row.state;if(r.cancelled||r.approval&&!require('./sequential-policy.cjs').verify(r))fail(409,'تعارض سلامة المساءلة أو الانتظار');draft.version=row.version;const next=r.slots.find(s=>!s.ink);draft.signers=r.slots.map(s=>{const viewedAt=opened.get(JSON.stringify([r.id,s.account,row.version])),remindedAt=reminded.get(JSON.stringify([r.id,row.version,'remind:'+s.id]));return {slot:s.id,account:s.account,role:s.role,state:s.ink?'signed':viewedAt?'opened':'new',next:!r.approval&&next?.id===s.id,canRemind:!r.approval&&next?.id===s.id&&s.role==='teacher'&&active.has(s.account),...(s.ink&&s.signedAt?{signedAt:s.signedAt}:{}),...(viewedAt?{openedAt:viewedAt}:{}),...(remindedAt?{remindedAt}:{} )};});}
  }
  const dates=[...new Set(waiting.map(w=>w.date))].sort();if(reviewedCalendar&&dates.length){const closed=await calendar.closures(c,a.school,dates[0],dates.at(-1));for(const w of waiting)w.calendarConflict=closed.some(x=>calendar.matches(x,'waiting')&&calendar.overlaps(x,w.date,w.date));}
  const allDates=new Set(dates);for(const teacher of teachers)for(const e of teacher.events.filter(activeAccountability)){for(let t=Date.parse(e.from+'T12:00:00Z');t<=Date.parse(e.to+'T12:00:00Z');t+=86400000){const d=new Date(t);if(d.getUTCDay()<5||e.calendarConflict)allDates.add(d.toISOString().slice(0,10));}}
  const crossing=scope?(await c.query("SELECT count(*)::int AS n FROM hani_staff_ledger WHERE school=$1 AND from_day<=$3 AND to_day>=$2 AND NOT(from_day>=$2 AND to_day<=$3)",datesArgs)).rows[0].n:0;
  return {schoolName:(await require('./school-profile-pdf.cjs').profile(c,a,{readOnly:preparation})).schoolName,teachers,roster,waiting,names,...(withdrawalReview?.unresolved?{withdrawalReview:withdrawalReview.unresolved}:{}),dates:[...allDates].sort().reverse(),waitingFrom:dates[0]||null,waitingTo:dates.at(-1)||null,...(scope?{academicTerm:scope,unclassifiedCrossing:crossing}:{})};
 },{readOnly:preparation})},
 remind(session,b,scope=null){return tx(session,async(c,a)=>{
  if(a.role!=='manager')fail(403,'Manager only');await authority.guardManagerRecord(c,a,null,b?.record,['issue','approve']);
  if(!b||b.expectedAccount!==a.id||typeof b.record!=='string'||!/^(absence|waiting|waiting-ack-reissue)-[a-f0-9]{64}$/.test(b.record)||!Number.isSafeInteger(b.version)||b.version<1||!['teacher','cover'].includes(b.slot))fail(400,'Invalid reminder');
  const row=(await c.query("SELECT version,state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE",[a.school,b.record])).rows[0];
  if(!row)fail(404,'Record unavailable');const r=row.state,next=r.slots.find(s=>!s.ink);if(scope){await require('./academic-terms.cjs').lockCurrent(c,a,scope);if(!(await require('./academic-terms.cjs').filterRecords(c,a,scope,[r])).length)fail(404,'Record outside selected term');}
  if(r.cancelled||r.approval||row.version!==b.version||next?.id!==b.slot||next.role!=='teacher')fail(409,'تغيرت مرحلة المستند أو اكتمل التوقيع؛ حدّث القائمة.');
  if(b.record.startsWith('absence-')){
   const matches=(await c.query("SELECT event_key,teacher,from_day::text AS \"from\",to_day::text AS \"to\" FROM hani_staff_ledger WHERE school=$1 AND kind='absence' AND teacher=$2",[a.school,next.account])).rows.filter(e=>accountabilityId(a.school,e.event_key)===r.id);
   if(matches.length!==1||r.accountability?.schema!==1||r.accountability.teacher!==next.account||r.accountability.from!==matches[0].from||r.accountability.to!==matches[0].to)fail(409,'تعذر ربط المساءلة بواقعة الغياب المركزية');
  }else if(r.waitingReissue){const waitingReissue=require('./waiting-document-reissue.cjs'),m=waitingReissue.shape(r),original=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,m.originalRecord])).rows[0]?.state,cancelled=original&&await require('./formal-absence-cancellation.cjs').lookup(c,a.school,original);if(!cancelled||!(await waitingReissue.find(c,a.school,original,cancelled))||m.waiting.cover!==next.account)fail(409,'تعارض إقرار الانتظار مع الإسناد');}else{const w=require('./staff-waiting-duty.cjs').row(a.school,r);if(w.cover!==next.account)fail(409,'تعارض المكلف بالانتظار');}
  if(!(await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true FOR SHARE",[next.account,a.school])).rowCount)fail(409,'حساب المعلم غير متاح');
  const action='remind:'+next.id,last=(await c.query("SELECT at FROM hani_sign_audit WHERE record=$1 AND school=$2 AND version=$3 AND action=$4 ORDER BY at DESC LIMIT 1",[r.id,a.school,r.version,action])).rows[0];
  if(last&&Date.now()-new Date(last.at).getTime()<60000)return {remindedAt:last.at,queued:true,duplicate:true};
  const audit=(await c.query("INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5) RETURNING at",[r.id,a.school,a.id,action,r.version])).rows[0];
  // A push is delivered only through the teacher's opted-in device. The inbox
  // always carries the newly persisted reminder; no message is claimed sent.
  const pushReady=(await c.query("SELECT to_regclass('public.hani_push_devices') IS NOT NULL AS ready")).rows[0]?.ready;
  if(pushReady)await c.query("UPDATE hani_push_devices SET next_at=LEAST(next_at,now()) WHERE account=$1 AND school=$2",[next.account,a.school]);
  return {remindedAt:audit.at,queued:true,duplicate:false};
 })},
 list(session,teacher,from,to,view,scope=null){return tx(session,async(c,a)=>{if(scope)require('./academic-terms.cjs').checkDates(scope,from,to);if(view!=='cumulative')await require('./waiting-signature-recovery.cjs').reconcileWaiting(c,a,null,{from,to});const result=await listTx(c,a,teacher,from,to,view!=='cumulative');if(scope)result.events=result.events.filter(e=>require('./academic-terms.cjs').contained(scope,e.from,e.to));if(view==='cumulative')result.events=await require('../drafts/staff-reconciliation/hodoor/server/cumulative-ledger.cjs').project(c,a,teacher,from,to,result.events);return result;})},
 async waitingPdf(session,from,to,expectedAccount,daily){
  const data=await tx(session,async(c,a)=>{
   if(a.role!=='manager')fail(403,'Manager only');
   if(expectedAccount!==a.id)fail(409,'Session account changed');
   range(from,to);if(daily&&from!==to)fail(400,'Daily report requires one date');await require('./waiting-signature-recovery.cjs').reconcileWaiting(c,a,null,{from,to});
   const q=await c.query('SELECT day::text AS date,state FROM hani_student_days WHERE school=$1 AND day BETWEEN $2 AND $3 ORDER BY day,student',[a.school,from,to]);
   const unique=new Map();
   for(const {date:day,state:r} of q.rows)for(const p of r.slots||[]){
    if(!p.waiting)continue;
    if(!Number.isInteger(p.period)||p.period<1||p.period>7)fail(409,'توجد حصة انتظار خارج الحصص السبع؛ راجع السجل قبل تصديره');
    const key=JSON.stringify([day,p.period,r.profile?.grade,r.profile?.section,p.waiting.reference]);
    const row={date:day,period:p.period,grade:r.profile?.grade,section:r.profile?.section,subject:p.subject,start:p.start,end:p.end,original:p.waiting.original,cover:p.teacher,reference:p.waiting.reference};
    if(typeof row.original!=='string'||typeof row.cover!=='string'||typeof row.reference!=='string'||!Number.isInteger(row.grade)||typeof row.section!=='string')fail(409,'توجد حصة انتظار ناقصة الهوية');
    const previous=unique.get(key);if(previous&&JSON.stringify(previous)!==JSON.stringify(row))fail(409,'تعارض في إسناد إحدى حصص الانتظار');
    unique.set(key,row);
   }
   const dutyModule=require('./staff-waiting-duty.cjs');for(const duty of await dutyModule.read(c,a.school,from,to)){const w=dutyModule.fields(duty),key=JSON.stringify([w.date,w.period,w.grade,w.section,w.reference]);if([...unique.values()].some(x=>x.date===w.date&&x.grade===w.grade&&x.section===w.section&&x.period===w.period&&x.reference!==w.reference)||unique.has(key)&&!dutyModule.same(unique.get(key),w))fail(409,'تعارض سجل الانتظار المركزي مع السجل الدراسي؛ راجع الإسناد.');unique.set(key,w);}
   const rows=[...unique.values()];
   await attachWaitingDocs(c,a,rows);
   if(reviewedCalendar){const closed=await calendar.closures(c,a.school,from,to);for(const w of rows)w.calendarConflict=closed.some(x=>calendar.matches(x,'waiting')&&calendar.overlaps(x,w.date,w.date));}
   const names=Object.create(null),teacherIds=[...new Set(rows.flatMap(w=>[w.original,w.cover]))];
   if(boundRoster&&teacherIds.length){
    const stage=(await c.query('SELECT payload,updated_by FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0];
    if(stage){
     const bound=(await c.query('SELECT source_staff_id,account FROM hani_staff_account_bindings WHERE school=$1 AND account=ANY($2::text[])',[a.school,teacherIds])).rows;
     const valid=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=150&&!/[\p{Cc}\p{Cf}]/u.test(v.trim())?v.trim():null;
     for(const b of bound){const matches=[...(stage.payload?.staff||[]),...(stage.payload?.rawRetiredStaff2026||[]).map(x=>x.profile).filter(Boolean)].filter(x=>String(x.id??'')===b.source_staff_id),n=matches.length===1?valid(matches[0].name):null;if(n)names[b.account]=n;}
     const managers=(await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND active=true AND role='manager' ORDER BY id FOR SHARE",[a.school])).rows;
     const director=valid(stage.payload?.director);if(director&&director!=='مدير المدرسة'&&stage.updated_by===a.id&&managers.length===1&&managers[0].id===a.id)names[a.id]=director;
    }
   }
   return {schoolName:(await require('./school-profile-pdf.cjs').profile(c,a)).schoolName,gradeOnly:require('./school-grade-authority.cjs').enabled(a.school),day:from,from,to,rows,names,daily};
  });
  return require('./v5-staff-waiting-report.cjs').renderWaiting(data);
 },
 async cumulativePdf(session,teacher,from,to,expectedAccount,scope=null){
  const data=await tx(session,async(c,a)=>{
   if(expectedAccount!==a.id)fail(409,'Session account changed');
   range(from,to);
   if(a.role==='teacher'&&teacher!==a.id)fail(403,'Forbidden');
   if(typeof teacher!=='string'||!teacher||teacher.length>200)fail(400,'Invalid teacher');
   const target=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' FOR SHARE",[teacher,a.school]);
   if(!target.rowCount)fail(404,'Teacher unavailable');
   if(scope)require('./academic-terms.cjs').checkDates(scope,from,to);
   const result=await listTx(c,a,teacher,from,to,false);if(scope)result.events=result.events.filter(e=>require('./academic-terms.cjs').contained(scope,e.from,e.to));result.events=await require('../drafts/staff-reconciliation/hodoor/server/cumulative-ledger.cjs').project(c,a,teacher,from,to,result.events);
   const names=Object.create(null);
   if(boundRoster){
    const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload;
    const ids=[teacher];
    if(stage){
     const bound=(await c.query('SELECT source_staff_id,account FROM hani_staff_account_bindings WHERE school=$1 AND account=ANY($2::text[])',[a.school,ids])).rows;
     for(const row of bound){const matches=[...(stage.staff||[]),...(stage.rawRetiredStaff2026||[]).map(x=>x.profile).filter(Boolean)].filter(x=>String(x.id??'')===row.source_staff_id),name=matches.length===1&&typeof matches[0].name==='string'?matches[0].name.trim():'';if(name&&name.length<=150&&!/[\p{Cc}\p{Cf}]/u.test(name))names[row.account]=name;}
    }
   }
   return {schoolName:(await require('./school-profile-pdf.cjs').profile(c,a)).schoolName,teacher,from,to,...result,names};
  });
  const renderer=require('./v5-staff-rolling-pdf.cjs');return renderer.renderLedger(scope?renderer.currentLedgerInput(data,scope):data);
 }
 }
}
module.exports={open,range};
