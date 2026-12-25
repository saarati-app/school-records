'use strict';
// Bound central weekly record. Snapshot and record transaction share the stage row lock.
const {createHash}=require('node:crypto');
const prefix='v5-editorial-',grades=['الأول','الثاني','الثالث','الرابع','الخامس','السادس'],fields=['المادة','عدد الواجبات','مناسبة الواجبات','تتابع التصحيح','دقة التصحيح','معالجة الأخطاء','التعزيز','التوصيات والتوجيهات'];
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const sha=v=>createHash('sha256').update(v).digest('hex');
const canonical=v=>v&&typeof v==='object'?(Array.isArray(v)?v.map(canonical):Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]))):v;
const fingerprint=v=>sha(JSON.stringify(canonical(v)));
const recordId=(school,sourceId)=>prefix+sha(school+'\n'+sourceId);
const rows=payload=>Array.isArray(payload?.recordPilot494?.weekly)?payload.recordPilot494.weekly:[];
const clean=(v,max=500)=>typeof v==='string'?v.trim().replace(/\s+/gu,' ').slice(0,max):'';
const gradeNum=g=>grades.indexOf(g)+1;
function body(payload,r){
 const vals=[r.subject,...r.checks.map(x=>x==='yes'?'مناسب':'يحتاج متابعة'),r.notes||'—'];
 return ['سجل متابعة الأعمال التحريرية','المدرسة: '+clean(payload.school),'المعلم: '+clean(r.teacherName),'تاريخ المتابعة: '+r.date,'الطالب: '+clean(r.student.name)+' — الصف '+gradeNum(r.student.grade),...fields.map((name,i)=>name+': '+clean(vals[i]))].join('\n');
}
function valid(r){return !!r&&typeof r.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(r.id)&&typeof r.teacherId==='string'&&!r.signature&&!r.remote496&&!r.request496&&!r.withdrawn4943&&/^\d{4}-\d\d-\d\d$/.test(r.date)&&Number.isFinite(Date.parse(r.date+'T00:00:00Z'))&&new Date(r.date+'T00:00:00Z').toISOString().slice(0,10)===r.date&&Array.isArray(r.checks)&&r.checks.length===6&&r.checks.every(x=>['yes','no'].includes(x))&&typeof r.notes==='string'&&r.notes.length<=500&&clean(r.subject)&&clean(r.teacherName)&&typeof r.student?.id==='string'&&clean(r.student?.name)&&gradeNum(r.student.grade)>0;}
async function verify(c,a,r,scope){
 if(!/^v5-editorial-[a-f0-9]{64}$/.test(r.id))return;
 if(r.source||r.student||r.slots.length!==2||r.slots[0].id!=='teacher-1'||r.slots[0].role!=='teacher'||r.slots[1].id!=='manager'||r.slots[1].role!=='manager'||r.slots[1].account!==a.id)fail(409,'مسار توقيع المتابعة غير مطابق');
 const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload;
 if(!stage)fail(409,'احفظ المتابعة مركزيًا أولاً');
 const found=rows(stage).filter(x=>typeof x.id==='string'&&recordId(a.school,x.id)===r.id);
 if(found.length!==1||!valid(found[0]))fail(409,'المتابعة غير موجودة أو ليست مسودة قابلة للإرسال');
 const x=found[0],staff=(stage.staff||[]).filter(t=>String(t.id)===x.teacherId);
 if(staff.length!==1||clean(staff[0].name)!==clean(x.teacherName))fail(409,'تغيرت بيانات المعلم');
 const linked=(await c.query("SELECT b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts a ON a.id=b.account AND a.school=b.school AND a.role='teacher' AND a.active=true WHERE b.school=$1 AND b.source_staff_id=$2 FOR SHARE OF b,a",[a.school,x.teacherId])).rows;
 if(linked.length!==1||linked[0].account!==r.slots[0].account)fail(409,'حساب المعلم غير مرتبط بالمتابعة');
 const student=(stage.recordPilot494?.students||[]).filter(s=>s.id===x.student.id&&s.active!==false);
 if(student.length!==1||clean(student[0].name)!==clean(x.student.name)||student[0].grade!==x.student.grade||student[0].section!==x.student.section)fail(409,'تغيرت بيانات الطالب');
 if(!scope||String(x.academicYear)!==String(scope.academicYear)||Number(x.semester)!==Number(scope.semester)||x.date<scope.from||x.date>scope.to)fail(409,'المتابعة خارج الفصل المحدد');
 const schedule=stage.schedule20?.[String(x.year||stage.year)+'|'+x.semester]?.assign;
 const assigned=t=>Array.isArray(schedule?.[t]?.[x.subject])?schedule[t][x.subject].map(Number):(stage.plans?.[t]||[]).flat().filter(p=>p&&p.subject===x.subject).flatMap(p=>(p.grades||[]).map(Number));
 if(!assigned(x.teacherId).includes(gradeNum(x.student.grade))||(stage.staff||[]).some(t=>String(t.id)!==x.teacherId&&assigned(String(t.id)).includes(gradeNum(x.student.grade))))fail(409,'الطالب خارج إسناد المعلم المعتمد');
 if(r.body!==body(stage,x))fail(409,'تغير محتوى المتابعة؛ أعد فتح المسودة');
 r.editorial={schema:1,sourceId:x.id,sourceHash:fingerprint(x),teacherName:clean(x.teacherName),managerName:clean(stage.director)||'مدير المدرسة'};
}
async function preserve(c,school,old,next){
 if(!rows(old).length)return;
 const q=await c.query("SELECT state->'editorial' AS source FROM hani_sign_records WHERE school=$1 AND state->'editorial'->>'schema'='1'",[school]);
 if(!q.rowCount)return;
 const before=rows(old),after=rows(next),protectedRows=[];
 for(const {source} of q.rows){
  if(!source?.sourceId||protectedRows.some(x=>x.id===source.sourceId))fail(409,'تعارض مرجع متابعة محفوظة');
  const original=before.filter(x=>x.id===source.sourceId);
  if(original.length!==1||fingerprint(original[0])!==source.sourceHash)fail(409,'أصل المتابعة المرسلة غير مطابق؛ لم تُستبدل البيانات');
  protectedRows.push(original[0]);
 }
 const ids=new Set(protectedRows.map(r=>r.id));
 next.recordPilot494={...(next.recordPilot494||old.recordPilot494||{}),weekly:[...after.filter(x=>!ids.has(x.id)),...protectedRows]};
}
module.exports={verify,preserve,recordId,body};
