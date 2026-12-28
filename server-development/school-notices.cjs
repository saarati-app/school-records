'use strict';
const {randomUUID}=require('node:crypto'),files=require('./message-attachments.cjs'),academic=require('./academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v.slice(0,4)!=='0000'&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function input(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||typeof b.title!=='string'||typeof b.body!=='string'||!b.title.trim()||b.title.trim().length>160||!b.body.trim()||b.body.trim().length>6000)fail(400,'أدخل عنوانًا ونصًا صالحين للإعلان');
 if(![b.audienceTeacher,b.audienceParent,b.published].every(x=>typeof x==='boolean')||!b.audienceTeacher&&!b.audienceParent)fail(400,'حدد الفئات المصرح لها');
 if(!day(b.from)||!day(b.through)||b.from>b.through)fail(400,'حدد تاريخ بداية ونهاية صالحين');
 if(b.id!==undefined&&(!uuid(b.id)||!Number.isSafeInteger(b.revision)||b.revision<1))fail(400,'إصدار الإعلان غير صالح');
 if(b.attachments!==undefined&&(!Array.isArray(b.attachments)||b.attachments.some(x=>!['image/png','image/jpeg','application/pdf'].includes(x?.type))))fail(400,'المرفقات صور أو PDF فقط');
 const attachments=b.attachments===undefined?null:files.validate(b.attachments).map(f=>({id:randomUUID(),name:f.name,mime:f.type,sha256:f.sha,data:f.bytes.toString('base64')}));
 return [b.title.trim(),b.body.trim(),b.audienceTeacher,b.audienceParent,b.from,b.through,b.published,attachments===null?null:JSON.stringify(attachments)];
}
const fields="id,title,body,audience_teacher AS \"audienceTeacher\",audience_parent AS \"audienceParent\",visible_from::text AS \"from\",visible_through::text AS through,published,revision,COALESCE((SELECT jsonb_agg(jsonb_build_object('id',f->>'id','name',f->>'name','mime',f->>'mime')) FROM jsonb_array_elements(attachments) f),'[]'::jsonb) AS attachments";
function open(pool,{clock=()=>new Date()}={}){
 const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
 const today=()=>{const p=Object.fromEntries(fmt.formatToParts(clock()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
 async function tx(session,fn){const c=await pool.connect();try{
  await c.query('BEGIN');
  const a=(await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE',[session.id])).rows[0];
  if(!a)fail(401,'انتهت الجلسة');
  if(!['manager','teacher','parent'].includes(a.role))fail(403,'غير مصرح');
  if(!(await c.query("SELECT to_regclass('public.hani_school_notices') IS NOT NULL AS ok")).rows[0].ok)fail(503,'الإعلانات غير مفعلة');
  const r=await fn(c,a);await c.query('COMMIT');return r;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 const targeting="published AND visible_from<=$2::date AND visible_through>=$2::date AND (($3='teacher' AND audience_teacher) OR ($3='parent' AND audience_parent))";
 async function termFilter(c,a,scope,params,{recipient=false}={}){
  if(!scope)return '';
  const untagged="NOT EXISTS(SELECT 1 FROM hani_academic_object_scope s WHERE s.school=hani_school_notices.school AND s.object_kind='notice' AND s.object_id=hani_school_notices.id)";
  if(scope.unclassified){if(a.role!=='manager')fail(403,'غير مصرح');return " AND "+untagged+" AND NOT EXISTS(SELECT 1 FROM hani_academic_terms t WHERE t.school=hani_school_notices.school AND visible_from>=t.from_day AND visible_through<=t.to_day)";}
  if(!scope.from||!scope.to)return ' AND false';
  await academic.lockCurrent(c,a,scope);
  const n=params.length+1;params.push(scope.academicYear,scope.semester,scope.from,scope.to);
  const dates="visible_from >= $"+(n+2)+"::date AND visible_through <= $"+(n+3)+"::date";
  const tagged="EXISTS(SELECT 1 FROM hani_academic_object_scope s WHERE s.school=hani_school_notices.school AND s.object_kind='notice' AND s.object_id=hani_school_notices.id AND s.academic_year=$"+n+" AND s.semester=$"+(n+1)+")";
  // Explicit existing tags remain authoritative for the manager archive; a
  // recipient must additionally have an in-term published visibility window.
  return " AND ("+tagged+" OR ("+untagged+" AND "+dates+"))"+(recipient?" AND "+dates:"");
 }
 return {
 file(session,noticeId,fileId,scope=null){return tx(session,async(c,a)=>{
  if(!uuid(noticeId)||!uuid(fileId))fail(404,'المرفق غير موجود');
  const params=[a.school,today(),a.role,noticeId],filter=await termFilter(c,a,scope,params,{recipient:a.role!=='manager'});
  const q=await c.query("SELECT attachments FROM hani_school_notices WHERE school=$1 AND id=$4 AND ($3='manager' OR ("+targeting+"))"+filter,params);
  const f=q.rows[0]?.attachments.find(x=>x.id===fileId);if(!f)fail(404,'المرفق غير موجود');
  const bytes=Buffer.from(f.data,'base64');if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!==f.sha256)fail(409,'تعذر التحقق من المرفق');
  return {name:f.name,mime:f.mime,bytes};
 });},
 list(session,before=null,scope=null,{strictScope=false}={}){return tx(session,async(c,a)=>{
  if(before!==null&&!uuid(before))fail(400,'مؤشر الأرشيف غير صالح');
  const date=today(),visible=targeting;
  if(a.role!=='manager'){
   const params=[a.school,date,a.role],filter=await termFilter(c,a,strictScope?scope:null,params,{recipient:true});
   return {role:a.role,date,items:(await c.query('SELECT '+fields+' FROM hani_school_notices WHERE school=$1 AND '+visible+filter+' ORDER BY visible_from DESC,created_at DESC,id LIMIT 100',params)).rows};
  }
  const params=[a.school,before],scopeSql=await termFilter(c,a,scope,params),tagField=scope?", (SELECT jsonb_build_object('academicYear',s.academic_year,'semester',s.semester) FROM hani_academic_object_scope s WHERE s.school=hani_school_notices.school AND s.object_kind='notice' AND s.object_id=hani_school_notices.id) AS \"academicScope\"":'';
  const q=await c.query('SELECT '+fields+tagField+' FROM hani_school_notices WHERE school=$1 AND ($2::uuid IS NULL OR (created_at,id)<(SELECT created_at,id FROM hani_school_notices WHERE school=$1 AND id=$2))'+scopeSql+' ORDER BY created_at DESC,id DESC LIMIT 51',params);
  const items=q.rows.slice(0,50);return {role:a.role,date,items,next:q.rows.length>50?items.at(-1).id:null};
 });},
 change(session,b,scope=null,{strictScope=false}={}){return tx(session,async(c,a)=>{
  if(a.role!=='manager')fail(403,'للإدارة فقط');const v=input(b);
  if(scope&&strictScope)await academic.lockCurrent(c,a,scope,b.from,b.through);
  if(b.id===undefined){const item=(await c.query('INSERT INTO hani_school_notices(id,school,created_by,changed_by,title,body,audience_teacher,audience_parent,visible_from,visible_through,published,attachments) VALUES($1,$2,$3,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::jsonb,jsonb_build_array())) RETURNING '+fields,[randomUUID(),a.school,a.id,...v])).rows[0];if(scope)item.academicScope=await academic.tagObject(c,a,'notice',item.id,scope);return item;}
  if(scope){const old=(await c.query('SELECT visible_from::text AS "from",visible_through::text AS through FROM hani_school_notices WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,b.id])).rows[0];if(!old)fail(404,'الإعلان غير موجود');const tag=await academic.objectTag(c,a,'notice',b.id);if(tag?!academic.sameTerm(tag,scope):!academic.contained(scope,old.from,old.through)||!academic.contained(scope,b.from,b.through))fail(409,'الإعلان مرتبط بفصل آخر أو خارج حدوده؛ راجع السجل الأصلي.');if(!tag&&!strictScope)await academic.lockCurrent(c,a,scope,b.from,b.through);}
  const updated=await c.query('UPDATE hani_school_notices SET title=$1,body=$2,audience_teacher=$3,audience_parent=$4,visible_from=$5,visible_through=$6,published=$7,attachments=COALESCE($8::jsonb,attachments),changed_by=$9,changed_at=now(),revision=revision+1 WHERE school=$10 AND id=$11 AND revision=$12 RETURNING '+fields,[...v,a.id,a.school,b.id,b.revision]);
  if(!updated.rowCount){if(!(await c.query('SELECT 1 FROM hani_school_notices WHERE school=$1 AND id=$2',[a.school,b.id])).rowCount)fail(404,'الإعلان غير موجود');fail(409,'تغيّر الإعلان؛ أعد تحميله قبل التعديل');}
  if(scope)updated.rows[0].academicScope=await academic.objectTag(c,a,'notice',b.id);return updated.rows[0];
 });}
 };
}
module.exports={open,input};
