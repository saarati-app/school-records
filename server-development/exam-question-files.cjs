'use strict';
// Confidential submissions reference a personally signed local-question assignment.
const {createHash}=require('node:crypto'),{spawn}=require('node:child_process'),academic=require('./academic-terms.cjs'),policy=require('./sequential-policy.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const digest=b=>createHash('sha256').update(b).digest('hex');
const MAX=10*1024*1024,KEY=/^question:[a-f0-9]{64}$/,ID=/^exam-control-[a-f0-9]{64}$/;
const cols='task_code AS "code",revision,original_name AS "name",sha256,octet_length(content) AS size,uploaded_at AS "uploadedAt",decision,reviewed_at AS "reviewedAt",review_note AS "reviewNote"';
const only=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k));
let processing=0;
async function validate(file){
 if(!only(file,['name','type','data'])||file.type!=='application/pdf'||typeof file.name!=='string'||file.name.trim().length<5||file.name.trim().length>180||!/\.pdf$/i.test(file.name)||/[\p{Cc}\p{Cf}\\/]/u.test(file.name)||typeof file.data!=='string'||file.data.length>Math.ceil(MAX/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(file.data))fail(400,'أرفق ملف PDF للأسئلة ونموذج الإجابة حتى عشرة ميغابايت.');
 const bytes=Buffer.from(file.data,'base64');if(bytes.length<8||bytes.length>MAX||bytes.toString('base64')!==file.data||bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-2048).includes(Buffer.from('%%EOF')))fail(400,'ملف PDF غير صالح.');
 if(processing>=2)fail(503,'خدمة التحقق من الملفات مشغولة؛ أعد المحاولة.');
 processing++;try{await new Promise((resolve,reject)=>{
  const child=spawn('pdfinfo',['-'],{stdio:['pipe','pipe','ignore']});let done=false,out=Buffer.alloc(0),timer;
  function end(e){if(done)return;done=true;clearTimeout(timer);child.kill('SIGKILL');e?reject(e):resolve();}
  const bad=()=>Object.assign(Error('ملف PDF غير صالح أو يحتوي على إجراءات نشطة أو صفحات غير مدعومة.'),{status:422});
  timer=setTimeout(()=>end(Object.assign(Error('انتهت مهلة التحقق من ملف الأسئلة.'),{status:422})),8000);
  child.on('error',()=>end(Object.assign(Error('خدمة التحقق من PDF غير متاحة.'),{status:503})));
  child.stdin.on('error',()=>{});child.stdout.on('data',b=>{if(out.length+b.length>128*1024)end(bad());else out=Buffer.concat([out,b]);});
  child.on('close',code=>{const text=out.toString();if(code||!/Pages:\s+[1-9]\d{0,2}\b/i.test(text)||/Encrypted:\s+yes|JavaScript:\s+yes/i.test(text)||/\bJavaScript\s+(?:code|name)/i.test(text))end(bad());else end();});child.stdin.end(bytes);
 });}finally{processing--;}
 if(/\/(?:JavaScript|JS|Launch|OpenAction|AA|EmbeddedFile|RichMedia|XFA)\b/.test(bytes.toString('latin1')))fail(422,'ملف الأسئلة يحتوي على مكونات نشطة أو مضمنة غير مدعومة.');
 return {bytes,name:file.name.trim(),sha:digest(bytes)};
}
function open(pool){
 async function tx(session,scope,record,fn){
  if(!ID.test(record||''))fail(404,'تكليف إعداد الأسئلة غير متاح.');
  const c=await pool.connect();try{await c.query('BEGIN');
   const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true AND role IN ('manager','teacher') FOR SHARE",[session.id])).rows[0];
   if(!a||a.school!==session.school)fail(403,'ملفات الأسئلة سرية للمعلم المكلف ومدير المدرسة فقط.');
   if(!scope)fail(409,'اختر الفصل الدراسي المعتمد.');await academic.lockCurrent(c,a,scope,scope.from,scope.to);
   const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR SHARE',[a.school,record])).rows[0]?.state;
   if(!r||r.cancelled||r.cleanDocument?.fields?.examKind!=='assignment'||!academic.sameTerm(r.academicScope,scope))fail(404,'تكليف إعداد الأسئلة غير متاح في الفصل المختار.');
   require('./exam-control-records.cjs').shape(r);const f=r.cleanDocument.fields,teacher=f.teacher;
   if(a.role==='teacher'&&teacher!==a.id||a.role==='manager'&&r.cleanDocument.issuer!==a.id)fail(403,'هذا الملف ليس ضمن صلاحيتك.');
   if(!r.approval||!policy.verify(r)||r.slots[0]?.signedBy!==r.cleanDocument.issuer||r.slots[1]?.signedBy!==teacher||!r.slots[0]?.ink||!r.slots[1]?.ink)fail(409,'وقّع المدير والمعلم على التكليف أولًا.');
   const ref=f.examRef,source=(await c.query('SELECT s.revision,s.source_sha256,s.parsed_rows AS rows,u.configuration,u.revision AS setup_revision,u.schedule_revision FROM hani_exam_control_schedules s JOIN hani_exam_control_setup u USING(school,academic_year,semester,round) WHERE s.school=$1 AND s.academic_year=$2 AND s.semester=$3 AND s.round=$4 FOR SHARE OF s,u',[a.school,ref.academicYear,ref.semester,ref.round])).rows[0];
   if(!source||source.revision!==ref.scheduleRevision||source.source_sha256!==ref.sourceSha256||source.setup_revision!==ref.setupRevision||source.schedule_revision!==source.revision)fail(409,'تغير مصدر التكليف.');
   const prepared=require('./exam-control-setup.cjs').prepare({rows:source.rows,round:ref.round,revision:source.revision,sourceSha256:source.source_sha256},{students:[],assignments:[],roster:[]},ref.semester);
   const entries=new Map(prepared.entries.map(e=>[e.id,e])),models=new Map();
   for(const assignment of source.configuration.assignments){
    if(assignment.questionTeacher!==teacher)continue;
    const entry=entries.get(assignment.entry);if(!entry||entry.central)fail(409,'تعذر مطابقة نموذج الأسئلة المحلي مع مصدر تكليفه.');
    for(const model of entry.models){const code=require('./exam-control-records.cjs').questionCode(entry.grade,entry.subject,model);models.set(code,{grade:entry.grade,subject:entry.subject,model});}
   }
   const tasks=f.tasks.filter(t=>KEY.test(t.code)).map(t=>({...t,metadata:models.get(t.code)}));if(!tasks.length)fail(404,'لا توجد نماذج أسئلة محلية لهذا التكليف.');
   if(tasks.some(t=>!t.metadata))fail(409,'تعذر مطابقة نموذج الأسئلة المحلي مع مصدر تكليفه.');
   const args=[a.school,ref.academicYear,ref.semester,record];
   const value=await fn(c,a,r,tasks,args);await c.query('COMMIT');return value;
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }
 function validCode(tasks,code){if(!KEY.test(code||'')||!tasks.some(t=>t.code===code))fail(404,'نموذج الأسئلة ليس ضمن التكليف.');}
 async function current(c,args,code,lock=false,withContent=false){return (await c.query('SELECT '+cols+(withContent?',content':'')+' FROM hani_exam_question_files WHERE school=$1 AND academic_year=$2 AND semester=$3 AND record=$4 AND task_code=$5 ORDER BY revision DESC LIMIT 1'+(lock?' FOR UPDATE':''),[...args,code])).rows[0]||null;}
 async function printSnapshot(session,scope,record,code,revision=null){
  return tx(session,scope,record,async(c,a,r,tasks,args)=>{
   validCode(tasks,code);const task=tasks.find(t=>t.code===code),d=r.cleanDocument;
   const teacher=d.participants.find(p=>p.account===d.fields.teacher&&p.role==='teacher')?.name;
   const director=d.participants.find(p=>p.account===d.issuer&&p.role==='manager')?.name;
   if(!teacher||!director)fail(409,'تعذر التحقق من أطراف التكليف.');
   const metadata={...task.metadata,record,recordVersion:r.version,school:d.school,teacher,director,academicYear:scope.academicYear,semester:Number(scope.semester),sourceRevision:d.fields.examRef.scheduleRevision,setupRevision:d.fields.examRef.setupRevision};
   if(revision===null)return {metadata};
   const file=(await c.query('SELECT '+cols+',content,uploaded_by AS "uploadedBy",reviewed_by AS "reviewedBy" FROM hani_exam_question_files WHERE school=$1 AND academic_year=$2 AND semester=$3 AND record=$4 AND task_code=$5 ORDER BY revision DESC LIMIT 1',[...args,code])).rows[0];
   if(!file||!Number.isSafeInteger(revision)||file.revision!==revision||digest(file.content)!==file.sha256||file.uploadedBy!==d.fields.teacher||file.reviewedBy!==(file.decision==='pending'?null:d.issuer))fail(409,'تعذر التحقق من بيان تسليم هذه النسخة.');
   const {content,uploadedBy,reviewedBy,...receipt}=file;return {metadata,receipt};
  });
 }
 async function renderChecked(session,scope,record,code,revision=null){
  const snapshot=await printSnapshot(session,scope,record,code,revision),pdf=require('./exam-question-pdf.cjs');
  const bytes=revision===null?await pdf.renderTemplate(snapshot.metadata):await pdf.renderReceipt(snapshot.metadata,snapshot.receipt);
  const current=await printSnapshot(session,scope,record,code,revision);
  if(JSON.stringify(current)!==JSON.stringify(snapshot))fail(409,'تغير التكليف أو حالة الملف أثناء إنشاء البيان؛ أعد فتحه.');
  return bytes;
 }
 async function serialize(c,args){await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['exam-question-files',...args.slice(0,3)])]);}
 return {
  list:(session,scope,record)=>tx(session,scope,record,async(c,a,r,tasks,args)=>({record,recordVersion:r.version,tasks:await Promise.all(tasks.map(async t=>({...t,file:await current(c,args,t.code)})))})),
  upload:async(session,scope,record,b)=>{
   if(!only(b,['expectedAccount','recordVersion','code','expectedRevision','file'])||b.expectedAccount!==session.id||!Number.isSafeInteger(b.recordVersion)||!Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0)fail(400,'طلب تسليم الأسئلة غير صالح.');
   await tx(session,scope,record,async(c,a,r,tasks)=>{if(a.role!=='teacher')fail(403,'المعلم المكلف فقط يرفع ملف الأسئلة.');validCode(tasks,b.code);if(r.version!==b.recordVersion)fail(409,'تغير التكليف.');});
   const file=await validate(b.file);
   return tx(session,scope,record,async(c,a,r,tasks,args)=>{
    if(a.role!=='teacher')fail(403,'المعلم المكلف فقط يرفع ملف الأسئلة.');validCode(tasks,b.code);if(r.version!==b.recordVersion)fail(409,'تغير التكليف.');await serialize(c,args);const prior=await current(c,args,b.code,true);
    if(prior?.sha256===file.sha){const stored=await current(c,args,b.code,false,true);if(!stored||digest(stored.content)!==file.sha)fail(409,'تعذر التحقق من نسخة الملف المخزنة.');return prior;}
    if((prior?.revision||0)!==b.expectedRevision||prior&&prior.decision!=='rejected')fail(409,'سبق تسليم هذا النموذج. التعديل فقط بعد أن يعيده المدير للمراجعة.');
    const usage=(await c.query('SELECT count(*)::int AS n,COALESCE(sum(octet_length(content)),0)::bigint AS bytes FROM hani_exam_question_files WHERE school=$1 AND academic_year=$2 AND semester=$3',args.slice(0,3))).rows[0];
    if(usage.n>=1000||Number(usage.bytes)+file.bytes.length>500*1024*1024||b.expectedRevision>=20)fail(413,'بلغ أرشيف تسليم الأسئلة حد التخزين أو النسخ.');
    return (await c.query('INSERT INTO hani_exam_question_files(school,academic_year,semester,record,task_code,revision,original_name,sha256,content,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING '+cols,[...args,b.code,b.expectedRevision+1,file.name,file.sha,file.bytes,a.id])).rows[0];
   });
  },
  review:(session,scope,record,b)=>tx(session,scope,record,async(c,a,r,tasks,args)=>{
   if(a.role!=='manager')fail(403,'اعتماد تسليم الأسئلة للمدير فقط.');
   if(!only(b,['expectedAccount','recordVersion','code','revision','sha256','decision','note'])||b.expectedAccount!==a.id||r.version!==b.recordVersion||!Number.isSafeInteger(b.revision)||!['accepted','rejected'].includes(b.decision)||typeof b.note!=='string'||b.note.trim().length>500||/[\p{Cc}\p{Cf}]/u.test(b.note)||b.decision==='rejected'&&!b.note.trim())fail(400,'راجع الملف وحدد قرار التسليم والسبب عند الإعادة.');
   validCode(tasks,b.code);await serialize(c,args);const saved=await current(c,args,b.code,true,true);const {content,...prior}=saved||{};
   if(!saved||prior.revision!==b.revision||prior.sha256!==b.sha256||digest(content)!==prior.sha256)fail(409,'تغير الملف؛ راجعه من جديد.');
   if(prior.decision===b.decision&&prior.reviewNote===b.note.trim())return prior;
   if(prior.decision!=='pending')fail(409,'تم البت في هذه النسخة سابقًا.');
   return (await c.query('UPDATE hani_exam_question_files SET decision=$7,review_note=$8,reviewed_by=$9,reviewed_at=now() WHERE school=$1 AND academic_year=$2 AND semester=$3 AND record=$4 AND task_code=$5 AND revision=$6 AND decision=\'pending\' RETURNING '+cols,[...args,b.code,b.revision,b.decision,b.note.trim(),a.id])).rows[0];
  }),
  template:(session,scope,record,code)=>renderChecked(session,scope,record,code),
  receipt:(session,scope,record,code,revision)=>renderChecked(session,scope,record,code,revision),
  file:(session,scope,record,code,revision)=>tx(session,scope,record,async(c,a,r,tasks,args)=>{validCode(tasks,code);const f=await current(c,args,code,false,true);if(!f||f.revision!==revision||digest(f.content)!==f.sha256)fail(404,'نسخة الملف غير متاحة.');return f;})
 };
}
module.exports={open,validate};
