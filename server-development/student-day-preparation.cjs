'use strict';
const {dayRecord}=require('./student-attendance.cjs');
const key=(grade,section)=>JSON.stringify([grade,section]);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};

// Caller already authenticated the manager and opened a transaction.
// Lock school days in the same order as automatic coverage, including callers
// that prepare and allocate coverage in a single transaction.
async function prepare(c,a,date,weekday,{teacherCheck,audit}){
 for(let i=0;i<5;i++){
   const day=new Date(Date.parse(date+'T12:00:00Z')+(i-weekday)*86400000).toISOString().slice(0,10);
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[a.school,day]);
 }
 const {rows}=await c.query(`
   SELECT p.student,p.name,p.grade,p.section,d.state AS saved,t.periods,t.effective::text
   FROM hani_student_profiles p
   JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.role='student' AND s.active=true
   LEFT JOIN hani_student_days d ON d.school=p.school AND d.student=p.student AND d.day=$2
   LEFT JOIN LATERAL (
     SELECT tt.periods,tt.effective FROM hani_class_timetable tt
     WHERE tt.school=p.school AND tt.grade=p.grade AND tt.section=p.section
       AND tt.weekday=$3 AND tt.effective<=$2 ORDER BY tt.effective DESC LIMIT 1
   ) t ON true
   WHERE p.school=$1 ORDER BY p.grade,p.section,p.student`,[a.school,date,weekday]);
 const classes=new Map(),checked=new Set(),missing=[];
 let created=0,existing=0;
 for(const {saved} of rows){
   if(!saved?.profile||!Array.isArray(saved.slots))continue;
   const k=key(saved.profile.grade,saved.profile.section);
   const periods=saved.slots.map(({period,start,end,subject,teacher,waiting})=>({
      period,start,end,subject,teacher,...(waiting?{waiting:{...waiting}}:{})
   }));
   const fingerprint=JSON.stringify([saved.timetableEffective??null,periods.map(({waiting,...slot})=>[slot,waiting?.original??null,waiting?.reference??null])]);
   const prior=classes.get(k);
   if(!prior)classes.set(k,{periods,fingerprint,effective:saved.timetableEffective??null,conflict:false});
   else if(prior.fingerprint!==fingerprint)prior.conflict=true;
 }
 for(const p of rows){
   if(p.saved){existing++;continue;}
   const cohort=classes.get(key(p.grade,p.section));
   if(cohort?.conflict)fail(409,'تعذّر تجهيز الطالب: حصص زملائه المحفوظة غير متطابقة');
   const periods=cohort?.periods??p.periods;
   if(!periods){missing.push(p.student);continue;}
   const teachers=JSON.stringify([...new Set(periods.map(x=>x.teacher))].sort());
   if(!checked.has(teachers)){await teacherCheck(c,a,periods);checked.add(teachers);}
   const r=dayRecord(p.student,date,periods);
   r.profile={name:p.name,grade:p.grade,section:p.section};
   const effective=cohort?cohort.effective:p.effective;
   if(effective)r.timetableEffective=effective;
   r.slots.forEach((slot,index)=>{
     if(periods[index].waiting)slot.waiting={...periods[index].waiting};
   });
   const inserted=await c.query('INSERT INTO hani_student_days(school,student,day,state) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING',[a.school,p.student,date,JSON.stringify(r)]);
   if(inserted.rowCount){created++;await audit(c,a,r,'prepare',1);}else existing++;
 }
 return {created,existing,missing};
}
module.exports={prepare};
