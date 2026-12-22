'use strict';
const {isDeepStrictEqual}=require('node:util');
const {dayRecord}=require('./student-attendance.cjs');
const days=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'];
const allowed=new Set(['لغة','لغة عربية','اللغة العربية','لغتي','لغتي الجميلة','رياضيات','الرياضيات','علوم','العلوم']);
const normalize=v=>typeof v==='string'?v.trim().replace(/\s+/g,' '):'';
function fail(status,message){throw Object.assign(Error(message),{status});}
function date(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)fail(400,'تاريخ غير صالح');
 return value;
}
function scope(v){
 if(!v||!Number.isInteger(v.grade)||v.grade<1||v.grade>6||typeof v.section!=='string'||!v.section.trim()||v.section.length>40||!Number.isInteger(v.weekday)||v.weekday<0||v.weekday>4||!Number.isInteger(v.period)||v.period<1||v.period>8||typeof v.teacher!=='string'||!v.teacher||v.teacher.length>128||!allowed.has(normalize(v.subject)))fail(400,'اختر حصة لغة عربية أو رياضيات أو علوم من الجدول المعتمد');
 return {grade:v.grade,section:v.section.trim(),weekday:v.weekday,period:v.period,expectedEffective:date(v.expectedEffective),teacher:v.teacher,subject:v.subject};
}
function key(x){return JSON.stringify([x.grade,x.section,x.weekday]);}
function validate(input,actor){
 if(actor?.role!=='manager')fail(403,'Manager only');
 if(!input||input.expectedAccount!==actor.id)fail(409,'تغير الحساب؛ أعد فتح الجدول');
 if(input.mode!=='weekly-revision')fail(400,'اختر اعتماد تعديل الجدول الأسبوعي');
 const effective=date(input.effective),first=scope(input.first),second=scope(input.second);
 if(effective<=first.expectedEffective||effective<=second.expectedEffective)fail(409,'تاريخ الاعتماد الجديد يجب أن يلي النسختين الأصليتين');
 if(first.teacher===second.teacher||key(first)===key(second)&&first.period===second.period)fail(400,'اختر حصتين مختلفتين لمعلّمين مختلفين');
 if(key(first)===key(second)&&first.expectedEffective!==second.expectedEffective)fail(409,'نسخة الجدول تغيرت');
 return {effective,first,second};
}
function lesson(periods,selection){
 const p=periods.find(row=>row.period===selection.period);
 if(!p||p.teacher!==selection.teacher||p.subject!==selection.subject)fail(409,'الحصة المعتمدة تغيرت؛ أعد تحميل الجدول');
 if(!allowed.has(normalize(p.subject)))fail(400,'هذه المادة ليست متاحة للتبديل');
 return p;
}
function swapPairs(groups,first,second){
 const a=groups.get(key(first)),b=groups.get(key(second));
 const left=lesson(a.periods,first),right=lesson(b.periods,second);
 // Only the approved lesson (subject + teacher) is exchanged. The coordinates
 // (class/day/period/time) and every unrelated slot remain unchanged.
 a.next=a.periods.map(p=>p.period===first.period?{...p,subject:right.subject,teacher:right.teacher}:p);
 if(a===b){
  a.next=a.next.map(p=>p.period===second.period?{...p,subject:left.subject,teacher:left.teacher}:p);
  a.changed=[first.period,second.period];
 }else{
  b.next=b.periods.map(p=>p.period===second.period?{...p,subject:left.subject,teacher:left.teacher}:p);
  a.changed=[first.period];b.changed=[second.period];
 }
}
function overlap(a,b){return a.teacher===b.teacher&&a.start<b.end&&b.start<a.end;}
function conflict(proposed,other){
 for(const x of proposed.next.filter(p=>proposed.changed.includes(p.period)))for(const y of other.periods){
  if(key(proposed)===key(other)&&x.period===y.period)continue;
  if(overlap(x,y))return {teacher:x.teacher,day:days[other.weekday],grade:other.grade,section:other.section,period:y.period};
 }
 return null;
}
function rejectConflict(x){
 if(x)fail(409,'تعارض للمعلم '+x.teacher+' يوم '+x.day+' مع الصف '+x.grade+' / '+x.section+' الحصة '+x.period+'؛ لم يتم تبديل أي حصة.');
}
async function swapTx(c,a,input){
 const {effective,first,second}=validate(input,a);
 // Use precisely the existing publication locks, ordered to avoid deadlocks.
 for(const weekday of [...new Set([first.weekday,second.weekday])].sort((x,y)=>x-y)){
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1),18400+$2::integer)',[a.school,weekday]);
 }
 const teachers=[first.teacher,second.teacher].sort();
 const authorized=await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND id=ANY($2::text[]) AND active=true AND role='teacher' ORDER BY id FOR SHARE",[a.school,teachers]);
 if(authorized.rowCount!==2)fail(400,'الحصتان تتطلبان حسابي معلمين نشطين من المدرسة نفسها');
 const groups=new Map();
 for(const s of [first,second]){
  if(groups.has(key(s)))continue;
  const scope=[a.school,s.grade,s.section,s.weekday];
  const original=(await c.query('SELECT effective::text,periods FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND weekday=$4 AND effective=$5',[...scope,s.expectedEffective])).rows[0];
  if(!original)fail(404,'الحصة غير موجودة في جدول المدرسة المعتمد');
  const latest=(await c.query('SELECT effective::text,periods,approved_by FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND weekday=$4 AND effective<=$5 ORDER BY effective DESC LIMIT 1',[...scope,effective])).rows[0];
  const end=(await c.query('SELECT min(effective)::text AS next_effective FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND weekday=$4 AND effective>$5',[...scope,effective])).rows[0].next_effective;
  groups.set(key(s),{...s,periods:original.periods,latest,end});
 }
 swapPairs(groups,first,second);
 const proposals=[...groups.values()];
 for(const p of proposals) {
  try{dayRecord('validation',effective,p.next);}catch{fail(409,'نسخة الجدول غير صالحة للتبديل');}
 }
 // Versions are immutable. Exact same input reproduces both already-published
 // rows and changes nothing. Never accept a partial replay or a stale base.
 if(proposals.every(p=>p.latest?.effective===effective&&p.latest.approved_by===a.id&&isDeepStrictEqual(p.latest.periods,p.next))){
  return {ok:true,replayed:true,effective,revisions:proposals.map(p=>({grade:p.grade,section:p.section,weekday:p.weekday,effective,periods:p.next}))};
 }
 if(proposals.some(p=>p.latest?.effective!==p.expectedEffective))fail(409,'نسخة الجدول تغيرت؛ أعد التحميل ولم يتم تبديل أي حصة');
 for(const p of proposals){
  // Existing snapshots must not be edited, even if no attendance has yet
  // been marked. A prepared day already uses the previous assignment.
  const prepared=await c.query(`SELECT 1 FROM hani_student_days
    WHERE school=$1 AND day>=$4::date AND ($5::date IS NULL OR day<$5)
    AND extract(dow FROM day)=$6 AND state->'profile'->>'grade'=$2 AND state->'profile'->>'section'=$3 LIMIT 1`,
    [a.school,String(p.grade),p.section,effective,p.end,p.weekday]);
  if(prepared.rowCount)fail(409,'يوجد كشف حضور محفوظ للصف '+p.grade+' / '+p.section+'؛ اختر تاريخًا لاحقًا قبل التبديل.');
  // Do not invalidate historical official multi-class combined lessons that
  // were untouched. New/changed assignments are strict: even an otherwise
  // matching subject/time in another class is rejected.
  rejectConflict(conflict(p,{...p,periods:p.next}));
  for(const other of proposals.filter(q=>q!==p&&q.weekday===p.weekday)){
   rejectConflict(conflict(p,{...other,periods:other.next}));
  }
  const rows=(await c.query(`WITH versions AS (
    SELECT grade,section,weekday,effective,periods,
      lead(effective) OVER(PARTITION BY grade,section ORDER BY effective) AS ends
    FROM hani_class_timetable
    WHERE school=$1 AND weekday=$2 AND (grade<>$3 OR section<>$4)
   )
   SELECT grade,section,weekday,effective::text,periods FROM versions
   WHERE (ends IS NULL OR ends>$5::date) AND ($6::date IS NULL OR effective<$6)
   ORDER BY effective,grade,section LIMIT 5001`,
   [a.school,p.weekday,p.grade,p.section,effective,p.end])).rows;
  if(rows.length>5000)fail(409,'توجد نسخ كثيرة من الجدول؛ يلزم مراجعة التعارض');
  for(const other of rows){
   // Another selected class current row is superseded atomically. Its later
   // dated revisions still constrain our revision interval.
   if(groups.has(key(other))&&other.effective<=effective)continue;
   rejectConflict(conflict(p,other));
  }
 }
 for(const p of proposals){
  const q=await c.query('INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT DO NOTHING',[a.school,p.grade,p.section,p.weekday,effective,JSON.stringify(p.next),a.id]);
  if(q.rowCount!==1)fail(409,'نسخة الجدول تغيرت؛ لم يتم تبديل أي حصة');
 }
 return {ok:true,replayed:false,effective,revisions:proposals.map(p=>({grade:p.grade,section:p.section,weekday:p.weekday,effective,periods:p.next}))};
}
module.exports={swapTx,validate};
