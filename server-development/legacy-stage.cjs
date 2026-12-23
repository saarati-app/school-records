'use strict';
// Explicit development-only staging area. Never imports or overwrites V6 records.
const {inventory}=require('./legacy-inventory.cjs');
const {plan}=require('./legacy-mapping.cjs'),{provision}=require('./generated-account.cjs');
const retirement=require('../v5-original/raw-central-sync-model.js');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
// Staff identity removals must never orphan an existing central binding or a
// reference in either the accepted revision or the incoming replacement.
const emptyRef=v=>v==null||v===''||typeof v==='object'&&Object.values(v).every(emptyRef);
function staffReference(node,id,root=true){
 if(node===null||typeof node!=='object')return ['string','number'].includes(typeof node)&&String(node)===id;
 if(Array.isArray(node))return node.some(v=>staffReference(v,id,false));
 return Object.entries(node).some(([k,v])=>!(root&&['staff','rawRemovalAudit2026','rawRetiredStaff2026','lastSync','lastAttempt'].includes(k))&&((k===id&&!emptyRef(v))||staffReference(v,id,false)));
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
 return {
 timetableReference(a,owner){const q=async(c,w,teacherOnly)=>{
   const row=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school])).rows[0];
   const reference=row?.payload?.v5TimetableReference||null,accounts=await referenceAccounts(c,w.school);
   if(teacherOnly){
    const {teacherView}=require('./v5-timetable-reference.cjs');
    const approved=teacherView(row?.payload?.v5ApprovedTimetableReference?.reference,w.id);
    const draft=teacherView(reference,w.id);
    // A teacher may read only their own saved assignments, even before every
    // other class is linked. The approved canonical week remains separate.
    const draftPending=!!draft&&JSON.stringify(draft)!==JSON.stringify(approved);
    return {revision:row?.revision||0,actor:w.id,reference:draftPending?draft:approved,approvedReference:approved,draftPending,approvedEffective:row?.payload?.v5ApprovedTimetableReference?.effective||null,approvedSections:{},accounts:accounts.filter(x=>x.id===w.id)};
   }
   return {revision:row?.revision||0,actor:w.id,reference,approvedEffective:row?.payload?.v5ApprovedTimetableReference?.effective||null,approvedSections:row?.payload?.v5ApprovedTimetableReference?.sections||{},accounts};
  };
  if(owner)return transaction(a,(c,w)=>q(c,w,false));
  return (async()=>{const c=await pool.connect();try{await c.query('BEGIN');const r=await c.query("SELECT id,school FROM hani_sign_accounts WHERE id=$1 AND active=true AND role='teacher' FOR SHARE",[a.id]);if(r.rowCount!==1)fail(403,'Teacher only');const out=await q(c,r.rows[0],true);await c.query('COMMIT');return out}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}})();
 },
 saveTimetableReference(a,b){return transaction(a,async(c,w)=>{
  if(b?.expectedAccount!==w.id||!Number.isSafeInteger(b.revision)||b.revision<0)fail(409,'تغيرت جلسة الدخول؛ أعد تحميل الجدول');
  const reference=require('./v5-timetable-reference.cjs').normalize(b.reference,await referenceAccounts(c,w.school));
  const old=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];
  if((old?.revision||0)!==b.revision)fail(409,'تغيرت النسخة المركزية؛ أعد تحميل الجدول');
  const payload={...(old?.payload||{schema:1,staff:[],events:[]}),v5TimetableReference:reference},manifest=inventory(payload),json=JSON.stringify(payload);
  const result=old?await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]):await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);
  if(result.rowCount!==1)fail(409,'تغيرت النسخة المركزية؛ أعد تحميل الجدول');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,result.rows[0].revision,json,manifest.sha256,w.id]);
  return {revision:result.rows[0].revision,reference};
 })},
 publishTimetableReference(a,b){return transaction(a,async(c,w)=>{
  if(b?.expectedAccount!==w.id||!Number.isSafeInteger(b.revision)||b.revision<1)fail(409,'تغيرت جلسة الدخول أو نسخة الجدول');
  const old=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];if(!old||old.revision!==b.revision||!old.payload.v5TimetableReference)fail(409,'تغيرت مسودة الجدول؛ أعد تحميلها');
  const svc=require('./v5-timetable-reference.cjs'),reference=svc.normalize(old.payload.v5TimetableReference,await referenceAccounts(c,w.school));
  const {originalPdf,...schedule}=reference,approved=await svc.publishWeek(c,w,schedule,b.sections,b.effective);
  const payload={...old.payload,v5ApprovedTimetableReference:{reference:schedule,...approved}},manifest=inventory(payload),json=JSON.stringify(payload);
  const q=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]);if(q.rowCount!==1)fail(409,'تغير الجدول');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);
  return {revision:q.rows[0].revision,reference,approvedEffective:approved.effective,days:approved.days};
 })},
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
   const binding=(await c.query('SELECT account FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2 FOR UPDATE',[w.school,b.source])).rows[0];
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
   if(Buffer.byteLength(json)>2000000)fail(413,'Snapshot too large');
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
   if(Buffer.byteLength(json)>2000000)fail(413,'Snapshot too large');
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
  const prior=payload.letters.find(x=>String(x.id)===input.id);
  if(prior?.centralLetterHash){if(prior.centralLetterHash!==hash||!prior.transactionNumber)fail(409,'Letter already exists');return {id:input.id,number:prior.transactionNumber,date:prior.date,...(input.tableV1?{hash}: {})};}
  if(prior&&(!input.tableV1||!prior.tableV1||(prior.centralLetterOwner?prior.centralLetterOwner!==w.id:previous.updated_by!==w.id)||prior.assignment||prior.centralLetterNumberRequired!==true))fail(409,'Letter already exists');
  const numbers=require('./document-numbers.cjs'),date=numbers.riyadhDay();
  const number=await numbers.assign(c,{...w,role:'manager'},numbers.nativeRef(w,'letters',input.id));
  const canonical={...input,date,number:null,centralLetterNumberRequired:true,centralLetterHash:hash,transactionNumber:number,...(input.tableV1?{centralLetterOwner:w.id}: {})};
  if(prior)payload.letters[payload.letters.indexOf(prior)]=canonical;else payload.letters.push(canonical);
  const manifest=inventory(payload),json=JSON.stringify(payload);
  const q=previous?await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,previous.revision]):await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);
  if(!q.rowCount)fail(409,'Snapshot changed; retry the same draft');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);
  return {id:input.id,number,date,...(input.tableV1?{hash}: {})};
 })},
 write(a,b){return transaction(a,async(c,w)=>{if(b.expectedAccount!==undefined&&b.expectedAccount!==w.id)fail(409,'Session account changed');if(!Number.isSafeInteger(b.revision)||b.revision<0||!b.payload||typeof b.payload!=='object'||Array.isArray(b.payload))fail(400,'Invalid staged snapshot');const payload=b.payload;let numbered=[];inventory(payload);const old=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];if((old?.revision||0)!==b.revision)fail(409,'Snapshot revision conflict');preserveRetired(old?.payload,payload);await guardStaffRemovals(c,w.school,old?.payload,payload);if(numbering){for(const kind of ['meetings','letters','duties']){const history=(old?.payload?.[kind]||[]).filter(x=>x.cancelled2026?.record);if(!Array.isArray(payload[kind])&&!history.length)continue;const saved=new Map(history.map(x=>[String(x.id),x]));const incoming=Array.isArray(payload[kind])?payload[kind]:[];payload[kind]=incoming.filter(x=>!saved.has(String(x.id))).map(x=>{const {cancelled2026:ignored,...active}=x;return active}).concat(history);}const canonical=(old?.payload?.letters||[]).filter(x=>x.centralLetterNumberRequired===true&&typeof x.centralLetterHash==='string'&&x.transactionNumber);if(canonical.length){const saved=new Map(canonical.map(x=>[String(x.id),x]));const incoming=Array.isArray(payload.letters)?payload.letters:[];payload.letters=incoming.filter(x=>!saved.has(String(x.id))).concat(canonical);}numbered=await require('./document-numbers.cjs').snapshot(c,w,payload,old?.payload)}const manifest=inventory(payload);const json=JSON.stringify(payload);if(Buffer.byteLength(json)>2000000)fail(413,'Snapshot too large');let q;if(b.revision===0)q=await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);else q=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]);if(q.rowCount!==1)fail(409,'Snapshot revision conflict');await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);return {...q.rows[0],...(numbering?{numbered}: {})}})}
 }
}
module.exports={open};
