'use strict';
// Exam assignments reference live roster IDs, not copied student or staff names.
// Daily sheets/envelopes are projections of the single approved PDF schedule.
const {createHash}=require('node:crypto');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const hasOnly=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k));
const key=x=>String(x??'').normalize('NFKC').replace(/[\p{M}\p{Cf}\u0640]/gu,'').replace(/[أإآٱ]/g,'ا').replace(/^(ال)/,'').replace(/\s+/g,' ').trim();
const id=(row,sub)=>createHash('sha256').update(JSON.stringify([row.date,row.start,row.end,sub.grade,sub.subject,sub.central])).digest('hex').slice(0,24);
const slotId=row=>row.date+'T'+row.start;
const allModels=sem=>Number(sem)===2?['first','alternate','second']:['first','alternate'];
function prepare(schedule,context,semester){
 const scheduleGrades=new Set(schedule.rows.flatMap(r=>r.subjects.map(s=>s.grade)));
 const students=context.students.filter(s=>scheduleGrades.has(s.grade));
 const entries=schedule.rows.flatMap(r=>r.subjects.map(s=>{
  const candidates=[...new Set(context.assignments.filter(a=>a.grade===s.grade&&key(a.subject)===key(s.subject)).map(a=>a.account))];
  return {id:id(r,s),date:r.date,slot:slotId(r),start:r.start,end:r.end,...s,suggestedQuestionTeacher:!s.central&&candidates.length===1?candidates[0]:null,
   models:s.central?[]:schedule.round==='first'?allModels(semester):[schedule.round]};
 }));
 return {scheduleRevision:schedule.revision,sourceSha256:schedule.sourceSha256,round:schedule.round,students,staff:context.roster.map(({account,name,role})=>({account,name,role})),unavailableStaff:context.unavailableStaff||[],entries,slots:schedule.rows.map(r=>({id:slotId(r),date:r.date,start:r.start,end:r.end,weekday:r.weekday,grades:r.subjects.map(s=>s.grade)})),school:context.school,director:context.director};
}
function validate(input,source){
 if(!hasOnly(input,['head','observer','audit','committees','assignments'])||!Array.isArray(input.committees)||input.committees.length<1||input.committees.length>30||!Array.isArray(input.assignments)||input.assignments.length>source.entries.length)fail(400,'أكمل إعدادات اللجان والتكاليف.');
 const staff=new Map(source.staff.map(x=>[x.account,x])),students=new Map(source.students.map(x=>[x.id,x])),entries=new Map(source.entries.map(e=>[e.id,e])),slots=new Map(source.slots.map(x=>[x.id,x]));
 function teacher(account,what,{allowManager=false,optional=false}={}){if(optional&&(account===null||account===''))return null;const person=staff.get(account);if(!person||person.role!=='teacher'&&!(allowManager&&person.role==='manager'))fail(409,'اختر حسابًا مرتبطًا ونشطًا لـ'+what+'.');return account;}
 const head=teacher(input.head,'رئاسة الكنترول',{allowManager:true}),observer=teacher(input.observer,'ملاحظة اللجان',{optional:true}),audit=teacher(input.audit,'التدقيق والمراجعة',{optional:true});
 const numbers=new Set(),selected=new Set(),monitorSlots=new Map(),committees=[];
 if(!students.size)fail(409,'لا يوجد طلاب مرتبطون في الصفوف الواردة بالجدول. أضفهم إلى سجل الطلاب الأصلي أولًا.');
 for(const raw of input.committees){
  if(!hasOnly(raw,['number','room','students','monitor','overrides'])||typeof raw.number!=='string'||!/^[1-9]\d?$/.test(raw.number)||numbers.has(raw.number)||!Array.isArray(raw.students)||!raw.students.length||raw.students.length>1500||!Array.isArray(raw.overrides)||raw.overrides.length>source.slots.length)fail(400,'أرقام اللجان يجب أن تكون مختلفة، ولكل لجنة طلاب محددون.');
  const room=raw.room===undefined?'':String(raw.room).trim();if(typeof raw.room!=='undefined'&&(typeof raw.room!=='string'||room.length>100||/[\p{Cc}\p{Cf}]/u.test(room)))fail(400,'مقر اللجنة غير صالح.');numbers.add(raw.number);const own=[];
  for(const student of raw.students){if(!students.has(student)||selected.has(student))fail(409,'يوجد طالب مكرر في لجنتين أو خارج الصفوف المقررة للاختبار.');selected.add(student);own.push(student);}
  const monitor=teacher(raw.monitor,'مراقبة اللجنة '+raw.number),ovs=new Map();
  for(const o of raw.overrides){if(!hasOnly(o,['slot','monitor'])||!slots.has(o.slot)||ovs.has(o.slot))fail(400,'تكرار أو فترة غير معتمدة في توزيع المراقبين.');ovs.set(o.slot,teacher(o.monitor,'مراقبة الفترة'));}
  const activeSlots=source.slots.filter(slot=>own.some(student=>slot.grades.includes(students.get(student).grade)));
  for(const k of ovs.keys())if(!activeSlots.some(s=>s.id===k))fail(400,'لا توجد ورقة اختبار في هذه اللجنة خلال الفترة المحددة.');
  for(const slot of activeSlots){const account=ovs.get(slot.id)||monitor,k=slot.id+'\0'+account;if(monitorSlots.has(k))fail(409,'المراقب نفسه موزع على لجنتين في الفترة '+slot.start+' '+slot.date+'. اختر مراقبًا آخر.');monitorSlots.set(k,{account,date:slot.date});}
  committees.push({number:raw.number,room,students:own,monitor,overrides:[...ovs].map(([slot,monitor])=>({slot,monitor}))});
 }
 if(source.round==='first'&&selected.size!==students.size)fail(400,'وزع جميع الطلاب المشمولين بالجدول الأساسي؛ لا يترك طالب خارج اللجان.');
 const selectedGrades=new Set([...selected].map(s=>students.get(s).grade)),activeEntries=source.entries.filter(e=>selectedGrades.has(e.grade)),expected=new Set(activeEntries.map(e=>e.id)),seen=new Set(),assignments=[],questionOwners=new Map();
 for(const a of input.assignments){
  if(!hasOnly(a,['entry','questionTeacher','corrector','reviewer','recorder'])||!expected.has(a.entry)||seen.has(a.entry))fail(400,'تكليف غير مرتبط بمادة معتمدة أو مكرر.');
  seen.add(a.entry);const item=entries.get(a.entry);
  if(item.central&&a.questionTeacher!==null&&a.questionTeacher!=='')fail(400,'لا يُطلب إعداد أسئلة محلية لمادة مركزية.');
  const questionTeacher=item.central?null:teacher(a.questionTeacher,'إعداد أسئلة '+item.subject);if(questionTeacher)for(const model of item.models){const code=JSON.stringify([item.grade,item.subject,model]);if(questionOwners.has(code)&&questionOwners.get(code)!==questionTeacher)fail(409,'تكليف إعداد نموذج الأسئلة نفسه يجب أن يحدد معلمًا واحدًا.');questionOwners.set(code,questionTeacher);}
  const corrector=teacher(a.corrector,'التصحيح'),reviewer=teacher(a.reviewer,'المراجعة'),recorder=teacher(a.recorder,'الرصد');
  if(corrector===reviewer)fail(409,'اختر مصححًا ومراجعًا مختلفين للمادة '+item.subject+'.');
  assignments.push({entry:a.entry,questionTeacher,corrector,reviewer,recorder});
 }
 if(seen.size!==expected.size)fail(400,'أكمل تكاليف جميع المواد المقررة للطلاب الموزعين.');
 return {config:{head,observer,audit,committees,assignments},monitorSlots:[...monitorSlots.values()]};
}
function project(schedule,source,config){
 const {config:valid}=validate(config,source),staff=new Map(source.staff.map(s=>[s.account,s])),students=new Map(source.students.map(s=>[s.id,s])),assignments=new Map(valid.assignments.map(a=>[a.entry,a]));
 const name=account=>account?(staff.get(account)?.name||null):null;
 const daily=schedule.rows.map(r=>{
  const committees=valid.committees.map(c=>{
   const exams=r.subjects.map(s=>({grade:s.grade,subject:s.subject,central:s.central,entry:id(r,s),students:c.students.map(i=>students.get(i)).filter(st=>st.grade===s.grade).map(({id,name,grade,section})=>({id,name,grade,section}))})).filter(e=>e.students.length);
   if(!exams.length)return null;
   const monitor=c.overrides.find(o=>o.slot===slotId(r))?.monitor||c.monitor;
   return {number:c.number,room:c.room,monitor:{account:monitor,name:name(monitor)},count:exams.reduce((n,e)=>n+e.students.length,0),exams:exams.map(e=>({...e,count:e.students.length,assignment:assignments.get(e.entry)}))};
  }).filter(Boolean);
  return {date:r.date,weekday:r.weekday,start:r.start,end:r.end,committees};
 }).filter(r=>r.committees.length);
 const envelopes=daily.flatMap(r=>r.committees.flatMap(c=>c.exams.map(e=>({date:r.date,weekday:r.weekday,start:r.start,end:r.end,committee:c.number,room:c.room,monitor:c.monitor.name,grade:e.grade,subject:e.subject,central:e.central,count:e.count}))));
 const taskAssignments=source.entries.filter(e=>assignments.has(e.id)).map(e=>{const a=assignments.get(e.id);return {...e,questionTeacher:name(a.questionTeacher),corrector:name(a.corrector),reviewer:name(a.reviewer),recorder:name(a.recorder)};});
 const committeeRosters=valid.committees.map(c=>({number:c.number,room:c.room,students:c.students.map((student,i)=>{const st=students.get(student);return {id:st.id,name:st.name,grade:st.grade,section:st.section,seat:i+1};})}));
 return {daily,envelopes,taskAssignments,committeeRosters,head:name(valid.head),observer:name(valid.observer),audit:name(valid.audit)};
}
module.exports={prepare,validate,project};
