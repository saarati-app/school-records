'use strict';
// Explicit development-only staging area. Never imports or overwrites V6 records.
const {inventory,SNAPSHOT_MAX_BYTES}=require('./legacy-inventory.cjs');
const {plan}=require('./legacy-mapping.cjs'),{provision}=require('./generated-account.cjs');
const retirement=require('../v5-original/raw-central-sync-model.js');
const sha=v=>require('node:crypto').createHash('sha256').update(JSON.stringify(v)).digest('hex');
const pendingAbsences=p=>Array.isArray(p?.ownerPendingAbsences2026)?p.ownerPendingAbsences2026:[];
const isoDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
// Staff identity removals must never orphan an existing central binding or a
// reference in either the accepted revision or the incoming replacement.
const emptyRef=v=>v==null||v===''||typeof v==='object'&&Object.values(v).every(emptyRef);
function staffReference(node,id,root=true){
 if(node===null||typeof node!=='object')return ['string','number'].includes(typeof node)&&String(node)===id;
 if(Array.isArray(node))return node.some(v=>staffReference(v,id,false));
 return Object.entries(node).some(([k,v])=>!(root&&['staff','rawRemovalAudit2026','rawRetiredStaff2026','ownerPendingAbsences2026','rawSyncRecovery2026','lastSync','lastAttempt'].includes(k))&&((k===id&&!emptyRef(v))||staffReference(v,id,false)));
}
async function guardStaffRemovals(c,school,previous,next){
 const current=new Set((next.staff||[]).filter(x=>x?.id!=null).map(x=>String(x.id)));
 const removed=[...new Set((previous?.staff||[]).filter(x=>x?.id!=null).map(x=>String(x.id)))].filter(id=>!current.has(id));
 if(!removed.length)return;
 if(removed.some(id=>staffReference(previous,id)||staffReference(next,id)))fail(409,'Staff removal would orphan a record or schedule reference');
 // The snapshot row is held FOR UPDATE; bindTeacher uses the same row lock
 // and CAS revision. Thus a concurrent binding either wins first and blocks
 // this removal, or sees the new revision and cannot bind the removed ID.
 const exists=(await c.query("SELECT to_regclass('public.hani_staff_account_bindings') IS NOT NULL AS present")).rows[0].present;
 if(exists){const linked=await c.query('SELECT 1 FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=ANY($2::text[]) LIMIT 1',[school,removed]);if(linked.rowCount)fail(409,'Cannot remove a centrally bound staff identity');}
}
const archivedStaff=p=>Array.isArray(p?.rawRetiredStaff2026)?p.rawRetiredStaff2026:[];
function hasCredentialField(node){
 if(!node||typeof node!=='object')return false;
 return Object.entries(node).some(([key,value])=>/(password|passphrase|secret|credential|token|apikey|privatekey|authorization|session|^pass$|^pw$|^pin$|^otp$|كلمة.?المرور|الرقم.?السري|رمز.?الدخول)/iu.test(key.replace(/[_ -]/g,''))||hasCredentialField(value));
}

function preserveRetired(previous,next){
 const archived=archivedStaff(previous);
 for(const x of archived){
  if((next.staff||[]).some(row=>String(row.id)===x.id))fail(409,'Retired staff cannot be restored by an old snapshot');
  if(retirement.retireProjection(next,x.id,x.account).formerAssignments.length)fail(409,'Retired staff cannot be reassigned by an old snapshot');
  const old=retirement.retiredRecordRefs(previous,x.id,x.account),incoming=retirement.retiredRecordRefs(next,x.id,x.account);
  if([...incoming].some(ref=>!old.has(ref)))fail(409,'Retired staff cannot receive new records; review stale device changes');
 }
 if(archived.length)next.rawRetiredStaff2026=archived;
 else delete next.rawRetiredStaff2026;
}
// Read current and future approved timetable editions without modifying them.
// A retirement never deletes historical attendance, signed PDFs, old versions,
// or their immutable account links. Vacancies require a fresh manager assignment.
async function canonicalVacancies(c,school,account,day){
 if(account==null||!(await c.query("SELECT to_regclass('public.hani_class_timetable') IS NOT NULL AS present")).rows[0].present)return [];
 const q=await c.query(`WITH versions AS (SELECT grade,section,weekday,effective,periods,lead(effective) OVER(PARTITION BY grade,section,weekday ORDER BY effective) AS ends FROM hani_class_timetable WHERE school=$1)
 SELECT grade,section,weekday,effective::text,periods FROM versions WHERE (ends IS NULL OR ends>$2::date) AND EXISTS(SELECT 1 FROM jsonb_array_elements(periods) p WHERE p->>'teacher'=$3) ORDER BY grade,section,weekday,effective LIMIT 1001`,[school,day,account]);
 if(q.rowCount>1000)fail(409,'عدد نسخ الجدول كبير جدًا؛ تعذر التأكد من جميع الشواغر.');
 const days=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],out=[];
 for(const row of q.rows)for(const lesson of row.periods||[])if(lesson.teacher===account)out.push({kind:'lesson',scope:'approved-timetable',grade:row.grade,section:row.section,weekday:row.weekday,day:days[row.weekday],period:lesson.period,subject:lesson.subject,effective:row.effective});
 return out;
}
function open(pool,{numbering=false}={}){
 async function actor(c,a){const q=await c.query("SELECT id,school FROM hani_sign_accounts WHERE id=$1 AND active=true AND role='manager' FOR SHARE",[a.id]);if(q.rowCount!==1)fail(403,'Manager only');return q.rows[0]}
 async function transaction(a,fn){const c=await pool.connect();try{await c.query('BEGIN');const who=await actor(c,a);const result=await fn(c,who);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 async function referenceAccounts(c,school){
  const rows=(await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND role IN ('manager','teacher') ORDER BY role,id FOR SHARE",[school])).rows;
  const stored=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[school])).rows[0]?.payload;
  const hasBindings=(await c.query("SELECT to_regclass('public.hani_staff_account_bindings') IS NOT NULL AS present")).rows[0].present;
  const bindings=hasBindings?(await c.query('SELECT source_staff_id,account FROM hani_staff_account_bindings WHERE school=$1',[school])).rows:[];
  const colors=require('./v5-timetable-reference.cjs').teacherColors(rows);
  for(const r of rows){const matches=bindings.filter(b=>b.account===r.id).flatMap(b=>(stored?.staff||[]).filter(p=>String(p.id)===b.source_staff_id));r.name=matches.length===1&&typeof matches[0].name==='string'?matches[0].name:r.id;r.color=colors.get(r.id);}
  return rows;
 }
 async function activePendingTeacher(c,w,payload,source){
  if(archivedStaff(payload).some(x=>x.id===source))return null;
  const profile=(payload.staff||[]).filter(x=>String(x.id)===source);
  if(profile.length!==1)return null;
  const q=await c.query("SELECT b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts a ON a.id=b.account AND a.school=b.school AND a.role='teacher' AND a.active=true WHERE b.school=$1 AND b.source_staff_id=$2 FOR SHARE OF a",[w.school,source]);
  if(q.rowCount!==1)return null;
  return {teacher:q.rows[0].account,name:String(profile[0].name||source).slice(0,150)};
 }
 async function savePending(c,w,stage,items){
  const payload={...stage.payload,ownerPendingAbsences2026:items},manifest=inventory(payload),json=JSON.stringify(payload);
  const q=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,stage.revision]);if(q.rowCount!==1)fail(409,'تغيرت النسخة المركزية');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);return q.rows[0].revision;
 }
 async function pendingView(c,w,stage,item){
  const active=await activePendingTeacher(c,w,stage.payload,item.source);
  return {...item,canReview:item.status==='pending-review'&&active?.teacher===item.teacher};
 }
 return {
 async teacherDisplayName(a){
  // Authenticated teacher's own exact staff binding only; no roster/other names leave server.
  const tables=(await pool.query("SELECT to_regclass('public.hani_staff_account_bindings') IS NOT NULL AS bound")).rows[0];if(!tables?.bound)return null;
  const names=await pool.query("SELECT p->>'name' AS name FROM hani_sign_accounts a JOIN hani_staff_account_bindings b ON b.account=a.id AND b.school=a.school JOIN hani_legacy_stage s ON s.school=a.school CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.payload->'staff')='array' THEN s.payload->'staff' ELSE '[]'::jsonb END) p WHERE a.id=$1 AND a.active=true AND a.role='teacher' AND p->>'id'=b.source_staff_id",[a.id]);
  const value=names.rowCount===1&&typeof names.rows[0].name==='string'?names.rows[0].name.trim():null;
  return value&&value.length<=150&&!/[\p{Cc}\p{Cf}]/u.test(value)?value:null;
 },
 absenceDrafts(a,id=null){return transaction(a,async(c,w)=>{
  if(id!==null&&!uuid(id))fail(400,'معرف مسودة غير صالح');
  const stage=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[w.school])).rows[0];
  if(!stage){if(id)fail(404,'المسودة غير موجودة');return {items:[]};}
  const own=pendingAbsences(stage.payload).filter(x=>x.actor===w.id&&x.school===w.school);
  if(id){const item=own.find(x=>x.id===id);if(!item)fail(404,'المسودة غير موجودة');return pendingView(c,w,stage,item);}
  return {items:await Promise.all(own.filter(x=>x.status==='pending-review').map(x=>pendingView(c,w,stage,x)))};
 })},
 queueAbsenceDraft(a,b){return transaction(a,async(c,w)=>{
  if(!b||b.expectedAccount!==w.id||b.expectedSchool!==w.school||!uuid(b.id)||!['queue','cancel','complete'].includes(b.action))fail(403,'تغيرت هوية حساب المسودة');
  const stage=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];if(!stage)fail(409,'يلزم مزامنة بيانات المدرسة أولاً');
  const items=pendingAbsences(stage.payload),old=items.find(x=>x.id===b.id);
  if(old&&(old.actor!==w.id||old.school!==w.school))fail(403,'هذه المسودة لحساب آخر');
  if(b.action==='queue'){
   const source=b.source,from=b.from,to=b.to,notes=typeof b.notes==='string'?b.notes.trim():null;
   if(typeof source!=='string'||!source||source.length>128||/\p{Cc}/u.test(source)||!isoDay(from)||!isoDay(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000||notes===null||notes.length>1000||b.expectedTeacher!==undefined&&(typeof b.expectedTeacher!=='string'||!b.expectedTeacher||b.expectedTeacher.length>128))fail(400,'بيانات مسودة الغياب غير صحيحة');
   if(old){const fingerprint=sha([w.id,w.school,source,old.teacher,from,to,notes]);if(old.fingerprint!==fingerprint||b.expectedTeacher&&b.expectedTeacher!==old.teacher)fail(409,'تغير محتوى هذه المسودة بعد تسجيلها؛ لم يتم استبدالها');return {item:await pendingView(c,w,stage,old),revision:stage.revision,existing:true};}
   const binding=await activePendingTeacher(c,w,stage.payload,source);if(!binding||b.expectedTeacher&&binding.teacher!==b.expectedTeacher)fail(409,'المعلم مؤرشف أو لا يوجد حساب بوابة مطابق للمعرف؛ المسودة محفوظة بالجهاز');
   if(items.length>=1000)fail(409,'بلغت المسودات المحفوظة الحد المسموح؛ راجع الأرشيف');
   if(items.some(x=>x.status==='pending-review'&&x.teacher===binding.teacher&&x.from<=to&&x.to>=from))fail(409,'توجد مسودة غياب مركزية متداخلة؛ راجعها قبل التكرار');
   if((await c.query("SELECT to_regclass('public.hani_staff_ledger') IS NOT NULL AS present")).rows[0].present){const q=await c.query("SELECT 1 FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day<=$4::date AND to_day>=$3::date LIMIT 1",[w.school,binding.teacher,from,to]);if(q.rowCount)fail(409,'يوجد غياب مسجل لهذه الفترة؛ راجع السجل قبل التكرار');}
   const item={id:b.id,kind:'absence',actor:w.id,school:w.school,source,teacher:binding.teacher,teacherName:binding.name,from,to,notes,fingerprint:sha([w.id,w.school,source,binding.teacher,from,to,notes]),status:'pending-review',receivedAt:new Date().toISOString()};
   const revision=await savePending(c,w,stage,[...items,item]);return {item:{...item,canReview:true},revision,existing:false};
  }
  if(!old)fail(404,'المسودة غير موجودة');
  const expectedKey='ui-absence-'+sha(['staff-absence-ui-v1',w.id,old.teacher,old.from,old.to]);
  if(b.action==='cancel'){
   if(old.status==='cancelled')return {item:old,revision:stage.revision,existing:true};
   if(old.status!=='pending-review')fail(409,'لا يمكن حذف مسودة صدر عنها إجراء رسمي');
   const q=await c.query("SELECT 1 FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day<=$4::date AND to_day>=$3::date LIMIT 1",[w.school,old.teacher,old.from,old.to]);if(q.rowCount)fail(409,'وجد غياب مسجل للفترة؛ راجع السجل أولًا');
   const item={...old,status:'cancelled',cancelledAt:new Date().toISOString()},revision=await savePending(c,w,stage,items.map(x=>x.id===b.id?item:x));return {item,revision};
  }
  if(old.status==='sent-for-teacher')return {item:old,revision:stage.revision,existing:true};
  if(old.status!=='pending-review'||b.eventKey!==expectedKey)fail(409,'لا يطابق الإجراء الرسمي هذه المسودة');
  const ledger=(await c.query("SELECT teacher,from_day::text AS \"from\",to_day::text AS \"to\",note,created_by FROM hani_staff_ledger WHERE school=$1 AND event_key=$2 AND kind='absence' FOR SHARE",[w.school,expectedKey])).rows[0];
  const recordId='absence-'+sha([w.school,expectedKey]),state=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR SHARE',[w.school,recordId])).rows[0]?.state;
  const signed=state?.slots?.some(x=>x.role==='manager'&&x.account===w.id&&x.signedBy===w.id&&x.ink);
  if(!ledger||ledger.teacher!==old.teacher||ledger.created_by!==w.id||ledger.from!==old.from||ledger.to!==old.to||ledger.note!==old.notes||!signed||state.cancelled||state.accountability?.schema!==1||state.accountability.teacher!==old.teacher||state.accountability.from!==old.from||state.accountability.to!==old.to)fail(409,'لم يتأكد تسجيل الغياب وتوقيع المدير لهذه المسودة؛ بقيت للمراجعة');
  const item={...old,status:'sent-for-teacher',eventKey:expectedKey,recordId,sentAt:new Date().toISOString()},revision=await savePending(c,w,stage,items.map(x=>x.id===b.id?item:x));return {item,revision};
 })},
 timetableReference(a,owner,scope=null){const scopedApproved=async(c,w,row)=>{const latest=row?.payload?.v5ApprovedTimetableReference;if(!scope||!latest||latest.effective<=scope.to)return latest;const historic=(await c.query("SELECT payload->'v5ApprovedTimetableReference' AS approved FROM hani_legacy_stage_history WHERE school=$1 AND payload->'v5ApprovedTimetableReference'->>'effective'<=$2 ORDER BY payload->'v5ApprovedTimetableReference'->>'effective' DESC,revision DESC LIMIT 1",[w.school,scope.to])).rows[0];return historic?.approved||null;};const q=async(c,w,teacherOnly)=>{
   const row=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school])).rows[0];
   const selectedApproval=await scopedApproved(c,w,row),historical=!!scope&&!!row?.payload?.v5ApprovedTimetableReference&&row.payload.v5ApprovedTimetableReference.effective>scope.to,reference=historical?(selectedApproval?.reference||null):(row?.payload?.v5TimetableReference||null),accounts=await referenceAccounts(c,w.school);
   if(teacherOnly){
    const {teacherView}=require('./v5-timetable-reference.cjs');
    const approved=teacherView(selectedApproval?.reference,w.id);
    const draft=teacherView(reference,w.id);
    // A teacher may read only their own saved assignments, even before every
    // other class is linked. The approved canonical week remains separate.
    const draftPending=!!draft&&JSON.stringify(draft)!==JSON.stringify(approved);
    return {revision:row?.revision||0,actor:w.id,reference:draftPending?draft:approved,approvedReference:approved,draftPending,approvedEffective:selectedApproval?.effective||null,historical,approvedSections:{},accounts:accounts.filter(x=>x.id===w.id)};
   }
   let legacy={pending:false,items:[],unresolved:0};
   if(reference&&row?.payload?.schedule20){const bindingTable=(await c.query("SELECT to_regclass('public.hani_staff_account_bindings') IS NOT NULL AS present")).rows[0].present;const bindings=bindingTable?(await c.query('SELECT source_staff_id,account FROM hani_staff_account_bindings WHERE school=$1',[w.school])).rows:[];legacy=require('./v5-timetable-reference.cjs').legacyAssignmentSuggestions(row.payload,reference,accounts,bindings);}
   const approved=selectedApproval;const saved=reference&&Object.fromEntries(Object.entries(reference).filter(([k])=>k!=='originalPdf'));const canonical=require('../v5-original/raw-central-sync-model.js').canonical;const sectionChoices=reference?await activationSectionChoices(c,w.school,reference,approved?.sections):null;const draftPending=!historical&&!!saved&&(!approved?.reference||canonical(saved)!==canonical(approved.reference)||sectionChoices?.some(x=>x.requiresExplicit||x.ambiguous));const activationSections=reference&&draftPending?await exactActivationSections(c,w.school,reference,approved?.sections):null;return {revision:row?.revision||0,actor:w.id,reference,approvedReference:approved?.reference||null,historical,approvedEffective:approved?.effective||null,approvedSections:approved?.sections||{},draftPending,activationSections,sectionChoices,accounts,legacyAssignmentSuggestions:legacy.items,legacyAssignmentPending:legacy.pending,legacyAssignmentUnresolved:legacy.unresolved};
  };
  if(owner)return transaction(a,(c,w)=>q(c,w,false));
  return (async()=>{const c=await pool.connect();try{await c.query('BEGIN');const r=await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true AND role IN ('teacher','supervisor') FOR SHARE",[a.id]);if(r.rowCount!==1)fail(403,'Forbidden');const w=r.rows[0];let out;
   if(w.role==='supervisor'){
    // A director-enabled, school-scoped shared QR may see the published table
    // only, never draft assignments, source files, account credentials or the
    // unassigned staff directory. Revoked or unrelated accounts are denied.
    const expected='supervisor-shared-'+require('node:crypto').createHash('sha256').update(w.school).digest('hex').slice(0,24);
    if(w.id!==expected||!(await c.query('SELECT 1 FROM hani_sign_credentials WHERE account=$1 FOR SHARE',[w.id])).rowCount)fail(403,'لا يوجد تصريح مشرف فعّال لهذه المدرسة.');
    const row=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school])).rows[0],approved=await scopedApproved(c,w,row),reference=approved?.reference?Object.fromEntries(Object.entries(approved.reference).filter(([k])=>k!=='originalPdf')):null;
    const assigned=new Set(reference?.assignments?.map(x=>x.account)||[]),accounts=reference?(await referenceAccounts(c,w.school)).filter(x=>assigned.has(x.id)).map(({id,role,name,color})=>({id,role,name,color})):[];
    out={revision:row?.revision||0,actor:w.id,reference,approvedReference:reference,approvedEffective:approved?.effective||null,draftPending:false,accounts};
   }else out=await q(c,w,true);
   await c.query('COMMIT');return out}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}})();
 },
 saveTimetableReference(a,b){return transaction(a,async(c,w)=>{
  if(b?.expectedAccount!==w.id||!Number.isSafeInteger(b.revision)||b.revision<0)fail(409,'تغيرت جلسة الدخول؛ أعد تحميل الجدول');
  if(b.initializeOnly!==undefined&&b.initializeOnly!==true)fail(400,'طلب استعادة أصل الجدول غير صحيح');
  if(b.initializeOnly){
   if(b.scopedAccount!==undefined||b.ackLegacyAccount!==undefined||!b.reference||!Array.isArray(b.reference.assignments)&&b.reference.assignments!==undefined||b.reference.assignments?.length)fail(400,'استعادة أصل الجدول لا تشمل إسنادات المعلمين');
   // Serialize against canonical timetable writes before acquiring the stage lock.
   for(let weekday=0;weekday<5;weekday++)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),18400+$2::integer)',[w.school,weekday]);
  }
  const old=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];
  if((old?.revision||0)!==b.revision)fail(409,'تغيرت النسخة المركزية؛ أعد تحميل الجدول');
  if(b.initializeOnly&&(old?.payload?.v5TimetableReference||old?.payload?.v5ApprovedTimetableReference||(await c.query('SELECT 1 FROM hani_class_timetable WHERE school=$1 LIMIT 1',[w.school])).rowCount))fail(409,'يوجد جدول محفوظ أو معتمد؛ لم يُستبدل.');
  // Same lock order as exact binding/retirement: stage, then active accounts.
  const reference=require('./v5-timetable-reference.cjs').normalize(b.reference,await referenceAccounts(c,w.school));
  let legacyMarker=old?.payload?.v5LegacyAssignmentImport;
  if(b.scopedAccount!==undefined){
   if(typeof b.scopedAccount!=='string'||!old?.payload?.v5TimetableReference)fail(400,'حدد المعلم المرتبط أولًا');
   const target=(await c.query("SELECT a.id,b.source_staff_id FROM hani_staff_account_bindings b JOIN hani_sign_accounts a ON a.school=b.school AND a.id=b.account WHERE b.school=$1 AND b.account=$2 AND a.role='teacher' AND a.active=true",[w.school,b.scopedAccount])).rows;
   if(target.length!==1||(old.payload.staff||[]).filter(x=>String(x.id)===target[0].source_staff_id).length!==1)fail(409,'حساب المعلم غير مرتبط بمنسوب نشط');
   const {assignments:prevAssignments,...prevLayout}=old.payload.v5TimetableReference,{assignments:nextAssignments,...nextLayout}=reference;
   const canonical=require('../v5-original/raw-central-sync-model.js').canonical;
   if(canonical(prevLayout)!==canonical(nextLayout))fail(409,'لا يغير ملف المعلم جدول الحصص الأصلي');
   const before=new Map(prevAssignments.map(a=>[a.grade+':'+a.key,a.account])),after=new Map(nextAssignments.map(a=>[a.grade+':'+a.key,a.account]));
   for(const pair of new Set([...before.keys(),...after.keys()])){const prev=before.get(pair),next=after.get(pair);if(prev===next)continue;if(prev&&prev!==b.scopedAccount||next&&next!==b.scopedAccount)fail(409,'المادة مسندة لمعلم آخر؛ أزل إسنادها من ملفه أولًا');if(next&&!require('./v5-timetable-reference.cjs').assignableSubject(reference.subjects[pair.slice(pair.indexOf(':')+1)]?.name))fail(400,'الإسناد متاح للرياضيات ولغتي والعلوم فقط');}
   if(b.ackLegacyAccount===b.scopedAccount)legacyMarker={accounts:[...new Set([...(Array.isArray(legacyMarker?.accounts)?legacyMarker.accounts:[]),b.scopedAccount])],at:new Date().toISOString(),owner:w.id};
  }
  const payload={...(old?.payload||{schema:1,staff:[],events:[]}),v5TimetableReference:reference,...(legacyMarker?{v5LegacyAssignmentImport:legacyMarker}:{})},manifest=inventory(payload),json=JSON.stringify(payload);
  const result=old?await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]):await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);
  if(result.rowCount!==1)fail(409,'تغيرت النسخة المركزية؛ أعد تحميل الجدول');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,result.rows[0].revision,json,manifest.sha256,w.id]);
  return {revision:result.rows[0].revision,reference};
 })},
 publishTimetableReference(a,b,scope=null){return transaction(a,(c,w)=>publishTimetableReferenceTx(c,w,b,scope));},
 bindings(a){return transaction(a,async(c,w)=>{
  const staged=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[w.school])).rows[0];
  const rows=(await c.query("SELECT b.source_staff_id AS source,b.account AS target,COALESCE(a.active AND a.school=b.school AND a.role='teacher',false) AS active FROM hani_staff_account_bindings b LEFT JOIN hani_sign_accounts a ON a.id=b.account WHERE b.school=$1 ORDER BY b.source_staff_id",[w.school])).rows;
  const staff=(staged?.payload?.staff||[]).map(x=>({id:String(x.id??''),name:String(x.name??'')}));
  const counts=new Map();for(const x of staff)counts.set(x.id,(counts.get(x.id)||0)+1);
  const accounts=(await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND active=true AND role='teacher' ORDER BY id",[w.school])).rows;
  const accountDetails=(await c.query("SELECT a.id,COALESCE(to_jsonb(a)->>'login_name',a.id) AS login,a.active FROM hani_sign_accounts a WHERE a.school=$1 AND a.role='teacher' ORDER BY a.id",[w.school])).rows;
  return {revision:staged?.revision||0,staff:staff.filter(x=>x.id&&counts.get(x.id)===1),accounts,accountDetails:accountDetails.map(x=>({...x,login:require('./generated-account.cjs').displayLoginName(x.login)})),bindings:rows.map(x=>({...x,active:x.active&&counts.get(x.source)===1})),retired:archivedStaff(staged?.payload).map(x=>({id:x.id,account:x.account,name:x.profile?.name,at:x.at}))};
 })},
 bindTeacher(a,b){return transaction(a,async(c,w)=>{
  if(!b||b.expectedAccount!==w.id||!Number.isSafeInteger(b.revision)||typeof b.source!=='string'||!b.source||b.source.length>128||(b.generate!==true&&!(b.action==='retire'&&b.target===null)&&(typeof b.target!=='string'||!b.target||b.target.length>128)))fail(400,'Invalid binding');
  const stage=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];
  if((stage?.revision||0)!==b.revision)fail(409,'Snapshot or staff identity changed');
  const matches=(stage?.payload?.staff||[]).filter(x=>String(x.id??'')===b.source);
  if(b.action==='retire'){
   if(matches.length!==1||!stage||b.generate===true)fail(409,'تعذر تحديد سجل المعلم المركزي بدقة؛ حدّث البيانات.');
   // The stage row above serializes binding creation and retirement. Bindings are
   // append-only: the hosted application has SELECT/INSERT, never UPDATE/DELETE.
   // Locking this immutable table would require forbidden UPDATE privilege.
   const binding=(await c.query('SELECT account FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2',[w.school,b.source])).rows[0];
   if((binding?.account??null)!==b.target)fail(409,'تغير ارتباط حساب المعلم؛ راجع الصفحة.');
   if(b.target!==null){const target=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' FOR UPDATE",[b.target,w.school]);if(target.rowCount!==1)fail(409,'تعذر التأكد من حساب المعلم.');}
   const profile=matches[0],deviceProfile=b.deviceProfile;
   if(!deviceProfile||typeof deviceProfile!=='object'||Array.isArray(deviceProfile)||String(deviceProfile.id)!==b.source||typeof deviceProfile.name!=='string'||typeof b.profileName!=='string'||b.profileName!==deviceProfile.name||deviceProfile.name.length>150||Buffer.byteLength(JSON.stringify(deviceProfile))>128000)fail(400,'احفظ بيانات المعلم أولاً.');
   if(hasCredentialField(profile)||hasCredentialField(deviceProfile))fail(409,'يحتوي سجل المعلم على حقول دخول قديمة؛ راجع بيانات الدخول قبل الأرشفة.');
   const at=new Date().toISOString(),day=require('./document-numbers.cjs').riyadhDay();
   const projection=retirement.retireProjection(stage.payload,b.source,b.target);
   const canonical=await canonicalVacancies(c,w.school,b.target,day);
   const deviceRoles=(Array.isArray(deviceProfile.roles)?deviceProfile.roles:[]).filter(x=>typeof x==='string'&&x.trim()&&x.trim()!=='معلم').map(role=>({kind:'duty',role}));
   const vacancies=[...new Map([...projection.vacancies,...deviceRoles,...canonical].map(x=>[retirement.canonical(x),x])).values()];
   const archive={id:b.source,account:b.target,profile,deviceProfile,actor:w.id,at,day,vacancies,formerAssignments:projection.formerAssignments};
   if(hasCredentialField(archive.formerAssignments))fail(409,'تعذر أرشفة بيانات تكليفات تتضمن حقول دخول.');
   const payload={...projection.payload,rawRetiredStaff2026:[...archivedStaff(stage.payload),archive]},manifest=inventory(payload),json=JSON.stringify(payload);
   if(Buffer.byteLength(json)>SNAPSHOT_MAX_BYTES)fail(413,'Snapshot too large');
   if(b.target!==null){await c.query('UPDATE hani_sign_accounts SET active=false WHERE id=$1',[b.target]);await c.query('DELETE FROM hani_sign_sessions WHERE account=$1',[b.target]);}
   const saved=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]);
   if(saved.rowCount!==1)fail(409,'تغيرت النسخة المركزية؛ حدّث الصفحة.');
   await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,saved.rows[0].revision,json,manifest.sha256,w.id]);
   return {source:b.source,target:b.target,retired:true,archive,revision:saved.rows[0].revision};
  }
  if(archivedStaff(stage?.payload).some(x=>x.id===b.source))fail(409,'Staff identity retired; no automatic reactivation');
  if(matches.length>1)fail(409,'Duplicate staff identity');
  if(!matches.length){
   // Owner-only raw V5 registration (the HTTP boundary enforces owner access).
   // Preserve the existing central timetable and every other snapshot field.
   // Do not upload identity numbers, infer a matching account by name, or
   // overwrite an existing staff identity. Binding and provisioning remain
   // in this same database transaction.
   const name=typeof b.profileName==='string'?b.profileName.trim():'';
   if(!name||name.length>150||/[\p{Cc}\p{Cf}]/u.test(name))fail(409,'Save the teacher profile before linking an account');
   const prior=stage?.payload||{schema:1,staff:[],events:[]},payload={...prior,staff:[...(prior.staff||[]),{id:b.source,name}]};
   const manifest=inventory(payload),json=JSON.stringify(payload);
   if(Buffer.byteLength(json)>SNAPSHOT_MAX_BYTES)fail(413,'Snapshot too large');
   const saved=stage?await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]):await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);
   if(saved.rowCount!==1)fail(409,'Snapshot changed');
   await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,saved.rows[0].revision,json,manifest.sha256,w.id]);
  }
  const chosen=b.loginName!==undefined||b.password!==undefined;if(chosen&&b.generate!==true)fail(400,'يُحدد اسم المستخدم وكلمة المرور عند إنشاء حساب جديد فقط');
  if(b.generate===true){const old=await c.query('SELECT 1 FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2',[w.school,b.source]);if(old.rowCount)fail(409,'Staff account already bound');const created=await provision(c,w.school,'teacher',chosen?{loginName:b.loginName,password:b.password}:null);await c.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[w.school,b.source,created.id,w.id]);return {source:b.source,target:created.id,...(chosen?{loginName:created.loginName}:{password:created.password}),generated:true};}
  const target=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true FOR SHARE",[b.target,w.school]);if(target.rowCount!==1)fail(400,'Active teacher account required');
  const existing=(await c.query('SELECT source_staff_id AS source,account AS target FROM hani_staff_account_bindings WHERE school=$1 AND (source_staff_id=$2 OR account=$3)',[w.school,b.source,b.target])).rows;
  if(existing.length){if(existing.length===1&&existing[0].source===b.source&&existing[0].target===b.target)return {source:b.source,target:b.target,existing:true};fail(409,'Binding already reserved; no overwrite allowed');}
  await c.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[w.school,b.source,b.target,w.id]);return {source:b.source,target:b.target,existing:false};
 })},
 review(a){return transaction(a,async(c,w)=>{const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[w.school]);if(!q.rowCount)return {revision:0,inventory:null,staff:[],accounts:[]};const payload=q.rows[0].payload,summary=inventory(payload);const accounts=await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND role IN ('manager','teacher') ORDER BY id",[w.school]);return {revision:q.rows[0].revision,inventory:summary,staff:payload.staff.map(s=>({id:s.id===undefined||s.id===null?'':String(s.id),name:typeof s.name==='string'?s.name:''})),accounts:accounts.rows}})},
 mapping(a,b){return transaction(a,async(c,w)=>{if(!b||!Number.isSafeInteger(b.revision)||typeof b.sha256!=='string')fail(400,'Revision and fingerprint required');const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[w.school]);if(!q.rowCount||q.rows[0].revision!==b.revision||inventory(q.rows[0].payload).sha256!==b.sha256)fail(409,'Snapshot changed');const accounts=await c.query('SELECT id,role,active FROM hani_sign_accounts WHERE school=$1',[w.school]);const records=await c.query('SELECT id FROM hani_sign_records WHERE school=$1',[w.school]);return plan(q.rows[0].payload,accounts.rows,records.rows,b.mappings);})},
 preview(a){return transaction(a,async(c,w)=>{const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school]);if(!q.rowCount)return {revision:0,inventory:null};return {revision:q.rows[0].revision,inventory:inventory(q.rows[0].payload)}})},
 cancelNativeDraft(a,b,scope=null){return transaction(a,async(c,w)=>{if(!numbering)fail(403,'Central document numbering required');return require('./native-record-cancellation.cjs').cancelDraft(c,w,b,scope)})},
 read(a){return transaction(a,async(c,w)=>{const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school]);return q.rows[0]||{revision:0,payload:null}})},
 appendLetter(a,b){return transaction(a,async(c,w)=>{
  if(!numbering||b?.expectedAccount!==w.id)fail(403,'Central letter unavailable');
  const raw=b.letter;
  const clean=(k,n)=>{const v=raw[k]??'';if(typeof v!=='string'||v.length>n)fail(400,'Invalid letter field');return v};
  if(!raw||typeof raw!=='object'||typeof raw.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(raw.id)||typeof raw.assignment!=='boolean')fail(400,'Invalid letter');
  const input={id:raw.id,assignment:raw.assignment,title:clean('title',300),recipient:clean('recipient',300),body:clean('body',8000)};
  if(raw.tableV1!==undefined){if(raw.assignment)fail(400,'Table editor is for blank official letters');input.tableV1=require('./native-letter-table.cjs').normalize(raw.tableV1);input.letterIdentityVersion=1;await require('./native-letter-table.cjs').validateSigners(c,{...w,role:'manager'},input.tableV1);}
  if(raw.assignment)Object.assign(input,{teacher:clean('teacher',128),reason:clean('reason',160),details:clean('details',3000),from:clean('from',10),to:clean('to',10)});
  if(!input.title.trim()||!input.recipient.trim()||!input.assignment&&!input.body.trim()&&!input.tableV1)fail(400,'Letter title, recipient and body are required');
  if(input.assignment&&(!/^\d{4}-\d{2}-\d{2}$/.test(input.from)||!/^\d{4}-\d{2}-\d{2}$/.test(input.to)||input.from>input.to||!input.teacher))fail(400,'Invalid assignment');
  // Lock a stable per-school append namespace even for the first absent snapshot.
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1),920028)',[w.school]);
  const previous=(await c.query('SELECT revision,payload,updated_by FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];
  const payload=previous?.payload||{schema:1,staff:[],events:[]};if(!Array.isArray(payload.letters))payload.letters=[];
  const hash=require('node:crypto').createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const numbers=require('./document-numbers.cjs'),ref=numbers.nativeRef(w,'letters',input.id),numberRow=(await c.query('SELECT creator,number::text FROM hani_document_numbers WHERE school=$1 AND reference=$2',[w.school,ref])).rows[0];
  const source=require('./raw-semantic-scope.cjs').rawScopeMatches(payload,w.id,ref,['letters'],numberRow?.number),prior=source?.row;
  if(prior?.centralLetterHash){if(prior.centralLetterHash!==hash||!prior.transactionNumber||!numberRow||numberRow.creator!==w.id||prior.centralLetterOwner&&prior.centralLetterOwner!==w.id)fail(409,'Letter already exists');return {id:input.id,number:prior.transactionNumber,date:prior.date,...(input.tableV1?{hash}: {})};}
  if(source&&source.root!==payload)fail(409,'اختر الفصل الأصلي للخطاب قبل تعديله.');
  if(prior&&(!input.tableV1||!prior.tableV1||(prior.centralLetterOwner?prior.centralLetterOwner!==w.id:previous.updated_by!==w.id)||prior.assignment||prior.centralLetterNumberRequired!==true))fail(409,'Letter already exists');
  const date=numbers.riyadhDay();
  const number=await numbers.assign(c,{...w,role:'manager'},ref);
  const canonical={...input,...(raw.letterIdentityVersion===1?{letterIdentityVersion:1}:{}),date,number:null,centralLetterNumberRequired:true,centralLetterHash:hash,transactionNumber:number,...(input.tableV1?{centralLetterOwner:w.id}: {})};
  if(prior)payload.letters[payload.letters.indexOf(prior)]=canonical;else payload.letters.push(canonical);
  const manifest=inventory(payload),json=JSON.stringify(payload);
  const q=previous?await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,previous.revision]):await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);
  if(!q.rowCount)fail(409,'Snapshot changed; retry the same draft');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);
  return {id:input.id,number,date,...(input.tableV1?{hash}: {})};
 })},
  async holdConflict(a,b){return transaction(a,async(c,w)=>{
 if(!b||b.expectedAccount!==w.id||b.expectedSchool!==w.school||!Number.isSafeInteger(b.revision)||!Number.isSafeInteger(b.localRevision)||!uuid(b.id)||!retirement.validHoldFields(b.fields)||b.fields.some(x=>hasCredentialField(x.local.value)||hasCredentialField(Object.fromEntries(x.tokens.filter(k=>typeof k==='string').map(k=>[k,true])))))fail(400,'Invalid preserved conflict');
 const row=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];if(!row||row.revision!==b.revision)fail(409,'Snapshot revision conflict');
 const prior=Array.isArray(row.payload.rawSyncRecovery2026)?row.payload.rawSyncRecovery2026:[];const existing=prior.find(x=>x.choice==='hold'&&x.actor===w.id&&x.localRevision===b.localRevision&&retirement.canonical(x.fields)===retirement.canonical(b.fields));if(existing)return {revision:row.revision,recoveryId:existing.id};
 if(prior.length>=500)fail(413,'Recovery history full; no data changed');
 const entry={id:b.id,actor:w.id,school:w.school,revision:row.revision,localRevision:b.localRevision,choice:'hold',at:new Date().toISOString(),fields:b.fields},next={...row.payload,rawSyncRecovery2026:[...prior,entry]},json=JSON.stringify(next);if(Buffer.byteLength(json)>SNAPSHOT_MAX_BYTES)fail(413,'Recovery would exceed snapshot limit; no data changed');const manifest=inventory(next);
 const u=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,row.revision]);if(u.rowCount!==1)fail(409,'Snapshot revision conflict');await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,u.rows[0].revision,json,manifest.sha256,w.id]);return {revision:u.rows[0].revision,recoveryId:b.id};
 })},
 async resolveConflict(a,b){return transaction(a,async(c,w)=>{
  if(!b||b.expectedAccount!==w.id||b.expectedSchool!==w.school||!Number.isSafeInteger(b.revision)||!uuid(b.id)||!['local','remote'].includes(b.choice)||!Array.isArray(b.items)||!b.items.length||b.items.length>100)fail(400,'Invalid conflict decision');
  const row=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];
  if(!row||row.revision!==b.revision)fail(409,'Snapshot revision conflict');
  const saved=Array.isArray(row.payload.rawSyncRecovery2026)?row.payload.rawSyncRecovery2026:[];
  if(saved.some(x=>x.id===b.id))fail(409,'Duplicate conflict decision');
  if(saved.length>=500)fail(413,'Recovery history full; export recovery before further changes');
  const items=b.items.map(x=>({tokens:x.tokens,local:x.local,remote:x.remote}));
  for(const x of items){if(!retirement.allowedChoice(x.tokens)||x.tokens.length===1&&b.choice!=='remote'||!retirement.choiceValue(x.tokens,x.local)||!retirement.choiceValue(x.tokens,x.remote)||hasCredentialField(x.local.value)||hasCredentialField(x.remote.value)||retirement.canonical(retirement.pathValue(row.payload,x.tokens))!==retirement.canonical(x.remote))fail(409,'Conflict field changed or unsupported');}
  let next;try{next=retirement.applyChoice(row.payload,items,b.choice)}catch{fail(409,'Conflict fields changed');}
  if(retirement.identityIssues(next,next).length>retirement.identityIssues(row.payload,row.payload).length)fail(409,'Staff identity conflict');
  const entry={id:b.id,actor:w.id,school:w.school,revision:row.revision,choice:b.choice,at:new Date().toISOString(),fields:items.map(x=>({tokens:x.tokens,losing:x[b.choice==='local'?'remote':'local'],selected:x[b.choice]}))};
  next.rawSyncRecovery2026=[...saved,entry];preserveRetired(row.payload,next);await guardStaffRemovals(c,w.school,row.payload,next);await require('./v5-editorial-source.cjs').preserve(c,w.school,row.payload,next);
  const json=JSON.stringify(next);if(Buffer.byteLength(json)>SNAPSHOT_MAX_BYTES)fail(413,'Recovery would exceed staged snapshot size; no conflict decision applied');const manifest=inventory(next);
  const updated=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,row.revision]);if(updated.rowCount!==1)fail(409,'Snapshot revision conflict');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,updated.rows[0].revision,json,manifest.sha256,w.id]);
  return {revision:updated.rows[0].revision,recoveryId:b.id};
 })},
 write(a,b){return transaction(a,async(c,w)=>{if(b.expectedAccount!==undefined&&b.expectedAccount!==w.id)fail(409,'Session account changed');if(!Number.isSafeInteger(b.revision)||b.revision<0||!b.payload||typeof b.payload!=='object'||Array.isArray(b.payload))fail(400,'Invalid staged snapshot');const payload=b.payload;let numbered=[];inventory(payload);require('./v5-meeting-extensions.cjs').snapshot(payload);
 // Authority-aware writes may read the roster before taking the calendar lock.
 // Serialize against them first; then calendar before the staged row, matching
 // reviewed factual workflows and preventing a reminder-reconcile lock cycle.
 if(await require('./reviewed-calendar.cjs').ready(c)){
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended('school-authority:'||$1,0))",[w.school]);
  await require('./reviewed-calendar.cjs').lock(c,w.school);
 }const old=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];if((old?.revision||0)!==b.revision)fail(409,'Snapshot revision conflict');require('./clean-reminders.cjs').validateChanges(old?.payload?.cleanPreferences?.reminders,payload.cleanPreferences?.reminders);preserveRetired(old?.payload,payload);const recovery=old?.payload?.rawSyncRecovery2026;if(Array.isArray(recovery)&&recovery.length)payload.rawSyncRecovery2026=recovery;else delete payload.rawSyncRecovery2026;const retainedPending=pendingAbsences(old?.payload);if(retainedPending.length)payload.ownerPendingAbsences2026=retainedPending;else delete payload.ownerPendingAbsences2026;await guardStaffRemovals(c,w.school,old?.payload,payload);await require('./v5-editorial-source.cjs').preserve(c,w.school,old?.payload,payload);if(numbering){
 // A semester switch exchanges root fields with semStore12. Preserve signed /
 // cancelled history in its original semantic semester, not the new root.
 const sem=x=>Number(x?.sem12)===2?2:1;
 const scope=(x,n)=>x&&(sem(x)===n?x:x.semStore12?.[n]);
 const prior=old?.payload;const current=sem(payload);
 for(const n of [1,2]){
  const earlier=scope(prior,n);let incomingScope=scope(payload,n);
  const protectedRows=earlier&&['meetings','letters','duties'].some(k=>(earlier[k]||[]).some(x=>x.cancelled2026?.record||x.reissued2026?.record||k==='letters'&&x.centralLetterNumberRequired===true&&typeof x.centralLetterHash==='string'&&x.transactionNumber));
  if(!incomingScope&&protectedRows){if(n===current)fail(409,'Invalid semester scope');payload.semStore12={...(payload.semStore12||{}),[n]:{}};incomingScope=payload.semStore12[n];}
  if(!incomingScope)continue;
  for(const kind of ['meetings','letters','duties']){
   const history=(earlier?.[kind]||[]).filter(x=>x.cancelled2026?.record||x.reissued2026?.record);
   if(!Array.isArray(incomingScope[kind])&&!history.length)continue;
   const saved=new Map(history.map(x=>[String(x.id),x]));const incoming=Array.isArray(incomingScope[kind])?incomingScope[kind]:[];
   incomingScope[kind]=incoming.filter(x=>!saved.has(String(x.id))).map(x=>{const {cancelled2026:ignored,reissued2026:ignoredRevision,...active}=x;return active}).concat(history);
  }
  const canonical=(earlier?.letters||[]).filter(x=>x.centralLetterNumberRequired===true&&typeof x.centralLetterHash==='string'&&x.transactionNumber);
  if(canonical.length){const saved=new Map(canonical.map(x=>[String(x.id),x]));const incoming=Array.isArray(incomingScope.letters)?incomingScope.letters:[];incomingScope.letters=incoming.filter(x=>!saved.has(String(x.id))).concat(canonical);}
 }
 numbered=await require('./document-numbers.cjs').snapshot(c,w,payload,scope(prior,current))
}const manifest=inventory(payload);const json=JSON.stringify(payload);if(Buffer.byteLength(json)>SNAPSHOT_MAX_BYTES)fail(413,'Snapshot too large');let q;if(b.revision===0)q=await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);else q=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]);if(q.rowCount!==1)fail(409,'Snapshot revision conflict');await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);if(JSON.stringify([old?.payload?.cleanPreferences?.reminders,old?.payload?.cleanPreferences?.termRemindersInitialized])!==JSON.stringify([payload.cleanPreferences?.reminders,payload.cleanPreferences?.termRemindersInitialized]))await require('./school-calendar.cjs').reconcileDeferrals(c,w,'reminder-rule-change');return {...q.rows[0],...(numbering?{numbered}: {})}})}
 }
}
// Reused by the signed clean absence publication; a caller must already
// hold the authenticated manager's school transaction.
async function publishTimetableReferenceTx(c,w,b,scope=null){
  if(b?.expectedAccount!==w.id||!Number.isSafeInteger(b.revision)||b.revision<1)fail(409,'تغيرت جلسة الدخول أو نسخة الجدول');
  if(scope)await require('./academic-terms.cjs').lockCurrent(c,w,scope,b.effective,b.effective);
  const confirmed=b.activation==='confirmed-school-sections',activating=b.activation==='saved-profile-assignments'||confirmed;if(b.activation!==undefined&&!activating)fail(400,'طلب تفعيل غير صالح');
  if(activating){if(typeof b.effective!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(b.effective)||!Number.isFinite(Date.parse(b.effective+'T00:00:00Z'))||new Date(b.effective+'T00:00:00Z').toISOString().slice(0,10)!==b.effective)fail(400,'حدد تاريخ سريان صحيحًا');require('./reviewed-calendar.cjs').assertSchoolDay(b.effective);if(scope)await require('./academic-terms.cjs').lockCurrent(c,w,scope,b.effective,b.effective);await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[w.school]);await c.query('SELECT pg_advisory_xact_lock(hashtext($1),74019)',[w.school]);}
  // Use the same weekday-before-stage sequence as automatic daily preparation.
  for(let weekday=0;weekday<5;weekday++)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),18400+$2::integer)',[w.school,weekday]);
  const old=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];if(!old||old.revision!==b.revision||!old.payload.v5TimetableReference)fail(409,'تغيرت مسودة الجدول؛ أعد تحميلها');
  const svc=require('./v5-timetable-reference.cjs'),reference=svc.normalize(old.payload.v5TimetableReference,(await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND role IN ('manager','teacher') ORDER BY role,id FOR SHARE",[w.school])).rows);
  let retireSections=[];
  if(activating){
   const exact=confirmed?await confirmedActivationSections(c,w.school,reference,old.payload.v5ApprovedTimetableReference?.sections,b.sections):await exactActivationSections(c,w.school,reference,old.payload.v5ApprovedTimetableReference?.sections);
   if(!exact||require('../v5-original/raw-central-sync-model.js').canonical(exact)!==require('../v5-original/raw-central-sync-model.js').canonical(b.sections))fail(409,'حدد الشعب الفعلية المطابقة لبيانات الطلاب والجدول قبل التفعيل.');
   // Section correction is never part of automatic absence activation. It is
   // only the already-authorized explicit timetable publication at a new date.
   if(confirmed){const choices=await activationSectionChoices(c,w.school,reference,old.payload.v5ApprovedTimetableReference?.sections);retireSections=choices.flatMap(x=>(x.retireSections||[]).map(section=>({grade:x.grade,section})));}
   if(!reference.assignments.length)fail(409,'احفظ إسناد المعلمين أولًا.');
   const linked=(await c.query("SELECT b.source_staff_id AS source,b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts a ON a.id=b.account AND a.school=b.school AND a.active=true AND a.role='teacher' WHERE b.school=$1 FOR SHARE OF a",[w.school])).rows;
   const activeRoster=old.payload.staff||[];for(const account of new Set(reference.assignments.map(x=>x.account))){const matches=linked.filter(x=>x.account===account);if(matches.length!==1||activeRoster.filter(x=>String(x.id)===matches[0].source).length!==1||(old.payload.rawRetiredStaff2026||[]).some(x=>String(x.id)===matches[0].source))fail(409,'إسناد مرتبط بمعلم غير متاح؛ راجع ملف المعلم أولًا.');}
   const already=(await c.query("SELECT 1 FROM hani_staff_ledger WHERE school=$1 AND kind='absence' AND to_day >= $2::date LIMIT 1",[w.school,b.effective])).rowCount;
   if(already)fail(409,'توجد مساءلات غياب محفوظة من تاريخ السريان؛ اختر تاريخًا لاحقًا لحماية السجلات السابقة.');
  }
  const {originalPdf,...schedule}=reference,approved=await svc.publishWeek(c,w,schedule,b.sections,b.effective,{allowCoreVacancies:activating,retireSections});
  const payload={...old.payload,v5ApprovedTimetableReference:{reference:schedule,...approved}},manifest=inventory(payload),json=JSON.stringify(payload);
  const q=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]);if(q.rowCount!==1)fail(409,'تغير الجدول');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);
  return {revision:q.rows[0].revision,reference,approvedEffective:approved.effective,days:approved.days};
}
// Resolve exact known sections school-by-school. Missing sections are not
// invented: they may be named explicitly by the director in a confirmed publish.
async function activationSectionChoices(c,school,reference,approved={}){
 const present=(await c.query("SELECT to_regclass('public.hani_class_timetable') IS NOT NULL AND to_regclass('public.hani_student_profiles') IS NOT NULL AS yes")).rows[0]?.yes;
 if(!present)return null;
 // Only actual active roster is authoritative for a currently occupied class.
 // Old effective revisions are evidence, not alternative live roster names.
 const roster=(await c.query("SELECT p.grade,p.section FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.school=p.school AND s.id=p.student AND s.role='student' AND s.active WHERE p.school=$1 FOR SHARE OF p,s",[school])).rows;
 const current=(await c.query("SELECT grade,section FROM (SELECT DISTINCT ON(grade,section,weekday) grade,section,weekday,periods FROM hani_class_timetable WHERE school=$1 ORDER BY grade,section,weekday,effective DESC) x WHERE jsonb_array_length(periods)>0",[school])).rows;
 return reference.grades.map(g=>{
  const active=[...new Set(roster.filter(x=>Number(x.grade)===g.grade).map(x=>x.section))],operational=[...new Set(current.filter(x=>Number(x.grade)===g.grade).map(x=>x.section))],old=approved?.[g.grade]||null;
  if(active.length===1){const section=active[0],extras=operational.filter(x=>x!==section),ambiguous=extras.some(x=>x!==old);
   return {grade:g.grade,label:g.label,section:ambiguous?null:section,ambiguous,requiresExplicit:!ambiguous&&!!old&&old!==section,retireSections:!ambiguous?extras:[]};
  }
  const ambiguous=active.length>1||operational.length>1||operational.length===1&&old&&operational[0]!==old;
  return {grade:g.grade,label:g.label,section:!ambiguous?(operational[0]||old||null):null,ambiguous:!!ambiguous,requiresExplicit:false,retireSections:[]};
 });
}
async function exactActivationSections(c,school,reference,approved={}){
 const choices=await activationSectionChoices(c,school,reference,approved);
 if(!choices||choices.some(x=>x.ambiguous||x.requiresExplicit||typeof x.section!=='string'||!x.section.trim()))return null;
 return Object.fromEntries(choices.map(x=>[x.grade,x.section]));
}
async function confirmedActivationSections(c,school,reference,approved={},provided){
 const choices=await activationSectionChoices(c,school,reference,approved);
 if(!choices||!provided||typeof provided!=='object'||Array.isArray(provided)||Object.keys(provided).length!==choices.length)return null;
 const gradeOnly=require('./school-grade-authority.cjs').enabled(school),result={};for(const x of choices){const value=provided[x.grade];if(x.ambiguous||gradeOnly&&x.requiresExplicit||typeof value!=='string'||!value.trim()||value!==value.trim()||value.length>40||/[\u0000-\u001f\u007f]/.test(value)||x.section&&x.section!==value||gradeOnly&&!x.section&&value!=='1')return null;result[x.grade]=value}return result;
}
module.exports={open,exactActivationSections,activationSectionChoices,confirmedActivationSections,publishTimetableReferenceTx};
