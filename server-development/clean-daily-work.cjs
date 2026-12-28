'use strict';
// Manager daily checklist is a projection of actual approved school-day records;
// an explicit checklist mark is separate from any official absence or signature.
const {dayAt}=require('./clean-reminders.cjs');
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
async function forActor(pool,actor,now=new Date(),scope=null){
 if(!actor||actor.role!=='manager'||typeof actor.id!=='string'||typeof actor.school!=='string')fail(403,'المهام اليومية للمدير فقط.');
 const day=dayAt(now),q=await pool.query("SELECT s.payload #> '{cleanPreferences,dailyChecks}' AS checks FROM hani_sign_accounts a LEFT JOIN hani_legacy_stage s ON s.school=a.school WHERE a.id=$1 AND a.school=$2 AND a.role='manager' AND a.active=true",[actor.id,actor.school]);
 if(q.rowCount!==1)fail(403,'الحساب غير متاح.');
 const found=(await pool.query("SELECT to_regclass('public.hani_academic_terms') IS NOT NULL AS terms,to_regclass('public.hani_staff_ledger') IS NOT NULL AS staff,to_regclass('public.hani_student_day_archive') IS NOT NULL AS pupils")).rows[0];
 const t=scope?.from&&scope?.to?{year:scope.academicYear,semester:Number(scope.semester),from:scope.from,to:scope.to}:found.terms?(await pool.query("SELECT academic_year AS year,semester,from_day::text AS \"from\",to_day::text AS \"to\" FROM hani_academic_terms WHERE school=$1 AND semester=1 ORDER BY academic_year DESC LIMIT 1",[actor.school])).rows[0]:null;
 let schoolDay=!!t&&day>=t.from&&day<=t.to&&new Date(day+'T12:00:00Z').getUTCDay()<5;
 if(schoolDay&&(await pool.query("SELECT to_regclass('hani_staff_evidence') AS relation")).rows[0]?.relation&&require('./reviewed-calendar.cjs').closedOn(await require('./reviewed-calendar.cjs').closures(pool,actor.school,day,day),day,'staff'))schoolDay=false;
 const checks=(Array.isArray(q.rows[0].checks?.[day])?q.rows[0].checks[day]:[]).filter(x=>typeof x==='string'&&x.length<=120).slice(0,120),items=[];
 const publishedMeetings=t&&day>=t.from&&day<=t.to?(await pool.query(`SELECT state->'cleanDocument'->'fields'->>'templateId' AS template,state->'cleanDocument'->'fields'->>'roleName' AS role,state->'cleanDocument'->'fields'->>'committee' AS committee,state->'cleanDocument'->'fields'->>'period' AS period FROM hani_sign_records WHERE school=$1 AND state->'cleanDocument'->>'kind'='meeting' AND state->'cleanDocument'->>'date'=$2 AND state->'academicScope'->>'academicYear'=$3 AND state->'academicScope'->>'semester'=$4 AND NOT(state?'cancelled') AND state->'slots'->0->'ink' IS NOT NULL AND state->'slots'->0->'ink'<>'null'::jsonb`,[actor.school,day,t.year,String(t.semester)])).rows:[];
 if(!schoolDay)return {day,schoolDay,termReady:!!t,checks,items,publishedMeetings};
 const [absences,students]=await Promise.all([found.staff?pool.query("SELECT count(*)::int AS count FROM hani_staff_ledger WHERE school=$1 AND kind='absence' AND from_day<=$2 AND to_day>=$2",[actor.school,day]):null,found.pupils?pool.query("SELECT 1 FROM hani_student_day_archive WHERE school=$1 AND day=$2 AND reopened_at IS NULL LIMIT 1",[actor.school,day]):null]);
 const absCount=absences?.rows[0]?.count??null,reviewed=checks.includes('daily:teacher-absence'),teacherState=absCount===null?'unavailable':absCount>0||reviewed?'completed':'pending';
 items.push({id:'daily:teacher-absence',name:'غياب المعلمين',route:{name:'absence-new',params:{from:day,to:day}},state:teacherState,manual:absCount===0,marked:reviewed,detail:absCount===null?'تعذر قراءة سجل الغياب':absCount>0?'تم تسجيل الغياب':reviewed?'تمت مراجعة الغياب':'راجع غياب المعلمين اليوم'});
 items.push({id:'daily:student-attendance',name:'حضور وغياب الطلاب',route:{name:'student-attendance',params:{date:day}},state:students===null?'unavailable':students.rowCount?'completed':'pending',manual:false,detail:students===null?'تعذر قراءة كشف اليوم':students.rowCount?'الكشف مغلق ومعتمد':'إغلاق كشف اليوم بعد المراجعة'});
 const summary=await require('./school-day-summary.cjs').counts(pool,actor.school,day).catch(()=>null);return {day,schoolDay,termReady:true,checks,items,publishedMeetings,summary};
}
module.exports={forActor,validDate};

