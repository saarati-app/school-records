'use strict';
// This foundation is intentionally NOT wired to operational stores or PDF rendering.
// Tests use synthetic accounts only. Caller must use same transaction for grant validation and write.
const {randomUUID,createHash}=require('node:crypto');
const term=require('./academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const MODULES=Object.freeze({
 'teacher-absence':['read','fill','issue','approve'],
 'student-attendance':['read','fill','issue'],
 'paper-attendance':['read','fill','approve'],
 'weekly-editorial':['read','fill','issue','approve'],
 'meetings':['read','fill','issue'],
 'letters':['read','fill','issue'],
 'waiting':['read'] // No second approval/signature; wait cover remains personal.
});
const moduleList=Object.freeze(Object.keys(MODULES));
const allowed=(module,action)=>Object.hasOwn(MODULES,module)&&MODULES[module].includes(action);
const day=term.day;
const brandedProofs=new WeakMap();
function string(v,max=150){if(typeof v!=='string'||!v.trim()||v.trim()!==v||v.length>max||/[\p{Cc}\p{Cf}]/u.test(v))fail(400,'بيانات الصلاحية غير صحيحة.');return v;}
function exactKeys(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!keys.includes(k)))fail(400,'بيانات التكليف غير معروفة.');}
function normalizeScopes(mode,input){
 if(!['acting','responsibility'].includes(mode)||!Array.isArray(input)||!input.length||input.length>20)fail(400,'حدّد نطاق التكليف.');
 const scopes=input.map(s=>{
  exactKeys(s,['kind','module','key','actions']);
  if(!Object.hasOwn(MODULES,s.module)||!['module','team','template','record'].includes(s.kind)||mode==='acting'&&s.kind!=='module'||s.kind==='team'&&s.module!=='meetings')fail(400,'نطاق غير مدعوم.');
  const key=string(s.key,128);
  if(s.kind==='module'?key!==s.module:!/^[a-zA-Z0-9_.:-]{1,128}$/.test(key))fail(400,'معرّف نطاق غير صالح.');
  if(!Array.isArray(s.actions)||!s.actions.length||new Set(s.actions).size!==s.actions.length||!s.actions.includes('read')||s.actions.some(a=>!allowed(s.module,a)))fail(400,'الإجراء غير مسموح به في هذا النطاق.');
  return {kind:s.kind,module:s.module,key,actions:[...s.actions].sort()};
 });
 const unique=new Set(scopes.map(s=>JSON.stringify([s.kind,s.module,s.key])));if(unique.size!==scopes.length)fail(400,'النطاق مكرر.');
 return scopes;
}
function overlaps(a,b){return a.module===b.module&&(a.kind==='module'||b.kind==='module'||a.kind!==b.kind||a.key===b.key);}
function permits(scopes,target,action){return allowed(target.module,action)&&scopes.some(s=>s.module===target.module&&s.actions.includes(action)&&(s.kind==='module'||s.kind===target.kind&&s.key===target.key));}
function dto(r){return {id:r.id,mode:r.mode,teacherAccount:r.grantee,roleLabel:r.role_label,academicYear:r.academic_year,semester:r.semester,termRevision:r.term_revision,from:r.from_day,to:r.to_day,scopes:r.scopes,reason:r.reason,revision:r.revision,revokedAt:r.revoked_at,replacementFor:r.replacement_for||null};}
const uuid=v=>{if(typeof v!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v))fail(400,'معرّف تكليف غير صالح.');return v;};
const cols='id,school,issuer,grantee,role_label,mode,academic_year,semester,term_revision,from_day::text,to_day::text,scopes,reason,revision,revoked_at,(to_jsonb(hani_school_authority_grants)->>\'replacement_for\') AS replacement_for,(to_jsonb(hani_school_authority_grants)->\'replacement_absence_fingerprints\') AS replacement_absence_fingerprints';
async function actor(c,session,role){const a=(await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active FOR SHARE',[session?.id||''])).rows[0];if(!a||a.role!==role)fail(403,'غير مصرح.');return a;}
async function schoolLock(c,school){await c.query("SELECT pg_advisory_xact_lock(hashtextextended('school-authority:'||$1,0))",[school]);}
async function localDay(c){return (await c.query("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date::text AS day")).rows[0].day;}
async function verifiedTeacher(c,a,id){const t=(await c.query("SELECT a.id,a.school,a.role,b.source_staff_id FROM hani_sign_accounts a JOIN hani_staff_account_bindings b ON b.school=a.school AND b.account=a.id JOIN hani_sign_credentials k ON k.account=a.id WHERE a.school=$1 AND a.id=$2 AND a.active AND a.role='teacher' FOR SHARE OF a,k",[a.school,id])).rows[0];if(!t)fail(403,'المعلم غير مرتبط بهذه المدرسة أو غير نشط.');const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload;const matches=(stage?.staff||[]).filter(p=>String(p.id??'')===t.source_staff_id);if(matches.length!==1)fail(409,'تعذر التحقق من هوية المعلم في سجل المدرسة.');return {...t,name:string(matches[0].name),principalName:string(stage?.director),schoolName:string(stage?.school),roles:['معلم',...(Array.isArray(matches[0].roles)?matches[0].roles.filter(x=>typeof x==='string'&&x.trim()&&x.length<=150):[])]};}
// Factual absence is the same central ledger used by timetable waiting. A rejected
// excuse is still absence; cancellation which removes the factual event restores authority.
async function absenceRanges(c,school,teacher,from,to){
 const ready=(await c.query("SELECT to_regclass('public.hani_staff_ledger') IS NOT NULL AS ready")).rows[0]?.ready;if(!ready)return [];
 const rows=(await c.query("SELECT event_key,extract(epoch FROM created_at)::text AS created_at,from_day::text AS \"from\",to_day::text AS \"to\" FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day<=$4 AND to_day>=$3 ORDER BY from_day,event_key",[school,teacher,from,to])).rows;
 const ids=rows.map(r=>'absence-'+createHash('sha256').update(JSON.stringify([school,r.event_key])).digest('hex'));
 const docs=ids.length?(await c.query('SELECT id,state FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[])',[school,ids])).rows:[];
 const approved=new Set(docs.filter(d=>!d.state.cancelled&&d.state.approval&&require('./sequential-policy.cjs').verify(d.state)).map(d=>d.id));
 return rows.map((r,i)=>({from:r.from,to:r.to,status:approved.has(ids[i])?'approved':'pending',fingerprint:createHash('sha256').update(JSON.stringify([school,teacher,r.event_key,r.created_at,r.from,r.to])).digest('hex')}));
}
function covered(ranges,from,to){
 for(let d=Date.parse(from+'T12:00:00Z'),last=Date.parse(to+'T12:00:00Z');d<=last;d+=86400000){const day=new Date(d).toISOString().slice(0,10);if(!ranges.some(r=>r.from<=day&&r.to>=day))return false;}return true;
}
async function available(c,g,now){
 if((await absenceRanges(c,g.school,g.grantee,now,now)).length)return false;
 if(!g.replacement_for)return true;
 const old=(await c.query('SELECT '+cols+' FROM hani_school_authority_grants WHERE id=$1 AND school=$2 AND issuer=$3 AND academic_year=$4 AND semester=$5 AND term_revision=$6 AND revoked_at IS NULL AND from_day<=$7 AND to_day>=$7 FOR SHARE',[g.replacement_for,g.school,g.issuer,g.academic_year,g.semester,g.term_revision,now])).rows[0];
 return !!old&&!old.replacement_for&&old.grantee!==g.grantee&&old.mode===g.mode&&g.scopes.every(s=>old.scopes.some(o=>o.kind===s.kind&&o.module===s.module&&o.key===s.key&&s.actions.every(x=>o.actions.includes(x))))&&Array.isArray(g.replacement_absence_fingerprints)&&(await absenceRanges(c,old.school,old.grantee,now,now)).some(r=>g.replacement_absence_fingerprints.includes(r.fingerprint));
}
async function create(c,session,scope,b,{validateScope,validateAllScopes=false}={}){
 const a=await actor(c,session,'manager');
 exactKeys(b,['expectedAccount','mode','teacherAccount','roleLabel','from','to','scopes','reason','academicYear','semester','termRevision','replacementFor']);
 if(b.expectedAccount!==a.id||!scope||scope.academicYear!==b.academicYear||scope.semester!==b.semester||scope.revision!==b.termRevision)fail(409,'تغير الحساب أو الفصل.');
 await schoolLock(c,a.school);
 await term.lockCurrent(c,a,scope,b.from,b.to);
 if(!day(b.from)||!day(b.to)||b.from>b.to||b.from<await localDay(c))fail(400,'لا يجوز إصدار تكليف بأثر رجعي.');
 if(b.mode==='acting'&&(Date.parse(b.to)-Date.parse(b.from))/86400000>90)fail(400,'فترة الإنابة تتجاوز 91 يومًا.');
 const scopes=normalizeScopes(b.mode,b.scopes);
 const grantee=await verifiedTeacher(c,a,string(b.teacherAccount,128)),reason=string(b.reason,500),roleLabel=string(b.roleLabel||'معلم');if(!grantee.roles.includes(roleLabel))fail(400,'المسمى غير مسند للمعلم في السجل.');
 for(const s of scopes)if((validateAllScopes||s.kind!=='module')&&(typeof validateScope!=='function'||await validateScope(c,a,scope,s,b.mode)!==true))fail(409,'تعذر التحقق من السجل أو الفريق المطلوب.');
 const conflicts=(await c.query('SELECT '+cols+' FROM hani_school_authority_grants WHERE school=$1 AND academic_year=$2 AND semester=$3 AND revoked_at IS NULL AND from_day<=$4 AND to_day>=$5 FOR UPDATE',[a.school,scope.academicYear,scope.semester,b.to,b.from])).rows;
 const absences=await absenceRanges(c,a.school,grantee.id,b.from,b.to);
 if((b.mode==='acting'||b.replacementFor)&&absences.length)fail(409,'المعلم المختار مسجل غائبًا خلال المدة المحددة؛ اختر معلمًا متاحًا أو غيّر الفترة.');
 let original=null,sourceAbsences=[];
 if(b.replacementFor!==undefined){
  original=conflicts.find(g=>g.id===uuid(b.replacementFor)&&g.issuer===a.id&&!g.replacement_for&&g.grantee!==grantee.id&&g.mode===b.mode&&g.term_revision===scope.revision&&g.from_day<=b.from&&g.to_day>=b.to);
  if(!original||!scopes.every(s=>original.scopes.some(o=>o.kind===s.kind&&o.module===s.module&&o.key===s.key&&s.actions.every(x=>o.actions.includes(x)))) )fail(409,'البديل متاح فقط لنطاق التكليف الأصلي خلال أيام الغياب الفعلية.');
  sourceAbsences=await absenceRanges(c,a.school,original.grantee,b.from,b.to);if(sourceAbsences.length>366||!covered(sourceAbsences,b.from,b.to))fail(409,'البديل متاح فقط خلال أيام الغياب الفعلية.');
 }
 // Acting director is exclusive. Explicit overlapping responsibilities are rejected, not silently overridden.
 if(conflicts.some(g=>g.id!==original?.id&&(g.mode==='acting'&&b.mode==='acting'||g.scopes.some(x=>scopes.some(y=>overlaps(x,y))))))fail(409,'يوجد تكليف متداخل؛ ألغِه أو حدّد نطاقًا أو فترة أخرى.');
 const params=[randomUUID(),a.school,a.id,grantee.id,roleLabel,b.mode,scope.academicYear,scope.semester,scope.revision,b.from,b.to,JSON.stringify(scopes),reason];
 const row=(await c.query('INSERT INTO hani_school_authority_grants(id,school,issuer,grantee,role_label,mode,academic_year,semester,term_revision,from_day,to_day,scopes,reason'+(original?',replacement_for,replacement_absence_fingerprints':'')+') VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13'+(original?',$14,$15':'')+') RETURNING '+cols,original?[...params,original.id,sourceAbsences.map(r=>r.fingerprint)]:params)).rows[0];return dto(row);
}
async function revoke(c,session,scope,id,b){
 const a=await actor(c,session,'manager');exactKeys(b,['expectedAccount','revision']);if(b.expectedAccount!==a.id||!scope)fail(403,'غير مصرح.');
 await schoolLock(c,a.school);
 const row=(await c.query('UPDATE hani_school_authority_grants SET revoked_at=clock_timestamp(),revoked_by=$2,revision=2 WHERE id=$1 AND issuer=$2 AND school=$3 AND academic_year=$4 AND semester=$5 AND revision=$6 AND revoked_at IS NULL RETURNING '+cols,[uuid(id),a.id,a.school,scope.academicYear,scope.semester,b.revision])).rows[0];
 if(!row)fail(409,'التكليف غير صالح أو تغيّر.');return dto(row);
}
// Edits are a single transaction: retain immutable old receipt, replace live
// scope atomically, never alter signed originals or the principal/teacher identity.
async function replace(c,session,scope,id,b,opts){
 const a=await actor(c,session,'manager');exactKeys(b,['expectedAccount','revision','scopes']);if(b.expectedAccount!==a.id||!scope)fail(403,'غير مصرح.');
 await schoolLock(c,a.school);
 const old=(await c.query('SELECT '+cols+' FROM hani_school_authority_grants WHERE id=$1 AND school=$2 AND issuer=$3 AND academic_year=$4 AND semester=$5 AND term_revision=$6 AND revision=$7 AND revoked_at IS NULL FOR UPDATE',[uuid(id),a.school,a.id,scope.academicYear,scope.semester,scope.revision,b.revision])).rows[0];
 const now=await localDay(c);if(!old||old.to_day<now||old.replacement_for)fail(409,'لا يمكن تعديل نطاق هذا التكليف.');
 const activeCover=(await c.query("SELECT id FROM hani_school_authority_grants WHERE school=$1 AND to_day>=$2 AND revoked_at IS NULL AND to_jsonb(hani_school_authority_grants)->>'replacement_for'=$3 LIMIT 1",[a.school,now,old.id])).rowCount;
 if(activeCover)fail(409,'ألغِ البديل المؤقت أولًا قبل تعديل نطاق التكليف الأصلي.');
 const scopes=normalizeScopes(old.mode,b.scopes);
 await revoke(c,a,scope,id,{expectedAccount:a.id,revision:b.revision});
 return create(c,a,scope,{expectedAccount:a.id,mode:old.mode,teacherAccount:old.grantee,roleLabel:old.role_label,from:old.from_day<now?now:old.from_day,to:old.to_day,scopes,reason:old.reason,academicYear:scope.academicYear,semester:scope.semester,termRevision:scope.revision},opts);
}
// target must be produced by a trusted adapter after checking its existing record/module/term binding.
// Do not use HTTP parameters as trusted targets; an adapter must lock the actual object in this transaction.
async function authorize(c,session,scope,grantId,target,action,{validateTarget}={}){
 const a=await actor(c,session,'teacher');if(!scope||typeof validateTarget!=='function'||!target||Object.keys(target).length!==3||!['module','record','team','template'].includes(target.kind)||typeof target.key!=='string'||!/^[a-zA-Z0-9_.:-]{1,128}$/.test(target.key)||target.kind==='module'&&target.key!==target.module||!allowed(target.module,action))fail(403,'الإجراء غير مصرح.');
 await schoolLock(c,a.school);
 const now=await localDay(c);
 const g=(await c.query('SELECT '+cols+' FROM hani_school_authority_grants WHERE id=$1 AND school=$2 AND grantee=$3 AND academic_year=$4 AND semester=$5 AND term_revision=$6 AND revoked_at IS NULL AND from_day<=$7 AND to_day>=$7 FOR SHARE',[uuid(grantId),a.school,a.id,scope.academicYear,scope.semester,scope.revision,now])).rows[0];
 if(!g||!permits(g.scopes,target,action)||!await available(c,g,now))fail(403,'الصلاحية منتهية أو خارج نطاق التكليف.');
 await term.lockCurrent(c,a,scope,scope.from,scope.to);
 if(await validateTarget(c,a,scope,target,action)!==true)fail(403,'الصلاحية منتهية أو خارج نطاق التكليف.');
 const owner=(await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND active AND role='manager' FOR SHARE",[g.issuer,a.school])).rows[0];if(!owner)fail(403,'انتهت صلاحية المدير المفوّض.');
 const teacher=await verifiedTeacher(c,a,a.id);if(!teacher.roles.includes(g.role_label))fail(403,'تغير المسمى الوظيفي للمكلّف.');
 const proof=Object.freeze({grantId:g.id,grantRevision:g.revision,mode:g.mode,school:a.school,principalAccount:owner.id,principalName:teacher.principalName,schoolName:teacher.schoolName,actorAccount:a.id,actorName:teacher.name,actorRole:g.role_label,academicYear:scope.academicYear,semester:scope.semester,action,target:Object.freeze({...target}),effectiveDay:now});
 brandedProofs.set(proof,{client:c,tx:(await c.query('SELECT txid_current()::text AS tx')).rows[0].tx});
 return proof;
}
// A persisted plain proof snapshot is audit metadata, never a usable capability.
async function isAuthorized(ctx,c,a,actions){
 const b=ctx&&brandedProofs.get(ctx);if(!b||b.client!==c||a?.role!=='teacher'||a.id!==ctx.actorAccount||a.school!==ctx.school||!(Array.isArray(actions)?actions:[actions]).includes(ctx.action))return false;
 return (await c.query('SELECT txid_current()::text AS tx')).rows[0].tx===b.tx;
}
function snapshot(ctx){
 if(!ctx||!brandedProofs.has(ctx)||!validReceipt(ctx))fail(403,'لا توجد صلاحية مؤكدة.');
 return Object.freeze({...ctx,target:Object.freeze({...ctx.target})});
}
function validReceipt(p){
 const keys=['grantId','grantRevision','mode','school','principalAccount','principalName','schoolName','actorAccount','actorName','actorRole','academicYear','semester','action','target','effectiveDay'];
 if(!p||typeof p!=='object'||Object.keys(p).length!==keys.length||keys.some(k=>!Object.hasOwn(p,k)))return false;
 const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=150&&!/[\p{Cc}\p{Cf}]/u.test(v);
 return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(p.grantId)&&p.grantRevision===1&&['acting','responsibility'].includes(p.mode)&&['school','principalAccount','principalName','schoolName','actorAccount','actorName','actorRole'].every(k=>text(p[k]))&&p.actorAccount!==p.principalAccount&&/^\d{4}$/.test(p.academicYear)&&[1,2].includes(p.semester)&&day(p.effectiveDay)&&p.target&&Object.keys(p.target).length===3&&['module','record','team','template'].includes(p.target.kind)&&typeof p.target.key==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(p.target.key)&&allowed(p.target.module,p.action)&&(p.target.kind!=='module'||p.target.key===p.target.module);
}
async function list(c,session,scope,role){
 const a=await actor(c,session,role);if(!scope||!['manager','teacher'].includes(role))fail(403,'غير مصرح.');
 await term.lockCurrent(c,a,scope,scope.from,scope.to);
 const rows=(await c.query('SELECT '+cols+' FROM hani_school_authority_grants WHERE school=$1 AND academic_year=$2 AND semester=$3 AND '+(role==='manager'?'issuer=$4':"grantee=$4 AND revoked_at IS NULL AND term_revision=$5 AND EXISTS(SELECT 1 FROM hani_sign_accounts mgr WHERE mgr.id=hani_school_authority_grants.issuer AND mgr.school=hani_school_authority_grants.school AND mgr.role='manager' AND mgr.active) AND from_day<=(clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date AND to_day>=(clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date")+' ORDER BY created_at DESC',role==='manager'?[a.school,scope.academicYear,scope.semester,a.id]:[a.school,scope.academicYear,scope.semester,a.id,scope.revision])).rows;
 if(role==='teacher'){if(!rows.length)return [];let t;try{t=await verifiedTeacher(c,a,a.id);}catch(e){if([403,409,400].includes(e.status))return [];throw e;}const eligible=[];for(const g of rows)if(t.roles.includes(g.role_label)&&await available(c,g,await localDay(c)))eligible.push(dto(g));return eligible;}
 const now=await localDay(c),out=[];for(const g of rows){const active=!g.revoked_at&&g.from_day<=now&&g.to_day>=now;const absences=!g.revoked_at&&g.to_day>=now?await absenceRanges(c,g.school,g.grantee,g.from_day<now?now:g.from_day,g.to_day):[];let teacherName='المعلم المكلّف';try{teacherName=(await verifiedTeacher(c,a,g.grantee)).name}catch(e){if(![403,409,400].includes(e.status))throw e}out.push({...dto(g),teacherName,absences:absences.map(({fingerprint,...r})=>r),available:active?await available(c,g,now):false});}return out;
}
// Manager keeps read/review/revoke. A delegated operational write is exclusive while an applicable grant is active.
// The adapter must derive and lock a complete canonical target chain (record + owning team/template where applicable).
// Separate later review/acknowledgement is not a mutation of the original and is intentionally outside this helper.
async function managerWrite(c,session,scope,targets,action,{validateTargets}={}){
 const a=await actor(c,session,'manager');
 if(!scope||typeof validateTargets!=='function'||!Array.isArray(targets)||!targets.length||targets.length>5||!['fill','issue','approve'].includes(action)||targets.some(x=>!x||!allowed(x.module,action)))fail(403,'إجراء المدير غير صالح.');
 await schoolLock(c,a.school);await term.lockCurrent(c,a,scope,scope.from,scope.to);
 if(await validateTargets(c,a,scope,targets,action)!==true)fail(403,'تعذر التحقق من نطاق المعاملة.');
 const now=await localDay(c);
 const grants=(await c.query('SELECT '+cols+' FROM hani_school_authority_grants WHERE school=$1 AND academic_year=$2 AND semester=$3 AND term_revision=$4 AND revoked_at IS NULL AND from_day<=$5 AND to_day>=$5 FOR SHARE',[a.school,scope.academicYear,scope.semester,scope.revision,now])).rows;
 for(const g of grants){if(!targets.some(target=>permits(g.scopes,target,action))||!await available(c,g,now))continue;
  // A disabled/unlinked teacher or revoked role is not an operative authority. Fail closed until manager formally revokes.
  fail(409,'هذا الإجراء مسند حاليًا إلى مكلّف؛ يمكنك الاطلاع أو إلغاء التكليف قبل تنفيذ الإجراء.');
 }
 return true;
}
async function directory(c,session,scope=null){const a=await actor(c,session,'manager');const rows=(await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND role='teacher' AND active ORDER BY id",[a.school])).rows;const out=[];for(const r of rows){try{const x=await verifiedTeacher(c,a,r.id);out.push({account:x.id,name:x.name,roles:x.roles,...(scope?{absences:(await absenceRanges(c,a.school,x.id,scope.from,scope.to)).map(({fingerprint,...r})=>r)}:{})});}catch(e){if(![403,409,400].includes(e.status))throw e;}}return out;}
module.exports={snapshot,validReceipt,profile:actor,isAuthorized,directory,MODULES,moduleList,normalizeScopes,permits,create,revoke,replace,authorize,list,managerWrite,absenceRanges};
