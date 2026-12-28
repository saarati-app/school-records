'use strict';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const lock=(c,school)=>c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[school]);
const weeklyOff=day=>new Date(day+'T12:00:00Z').getUTCDay()>4;
const overlaps=(item,from,to)=>item.from<=to&&item.to>=from;
function matches(item,audience){return audience==='waiting'||item.scope==='all'||item.scope===audience;}
async function sources(c){return (await c.query("SELECT to_regclass('hani_staff_evidence') IS NOT NULL AS evidence,to_regclass('hani_school_calendar_events') IS NOT NULL AS incidents")).rows[0]||{};}
async function ready(c){const rows=await sources(c);return !!(rows.evidence||rows.incidents);}
async function closures(c,school,from,to){
 const available=await sources(c),result=[];
 if(available.evidence)result.push(...(await c.query(`SELECT DISTINCT from_day::text AS "from",to_day::text AS "to",details->>'scope' AS scope
  FROM hani_staff_evidence WHERE school=$1 AND source_type='calendar' AND state='reviewed'
  AND details->>'scope' IN ('staff','students','all') AND from_day<=$3 AND to_day>=$2 ORDER BY 1,2,3`,[school,from,to])).rows);
 if(available.incidents)result.push(...(await c.query(`SELECT from_day::text AS "from",to_day::text AS "to",'all' AS scope FROM hani_school_calendar_events WHERE school=$1 AND state='active' AND nonworking=true AND from_day<=$3 AND to_day>=$2 ORDER BY from_day,to_day`,[school,from,to])).rows);
 return result;
}
async function assertIncidentWorkingDay(c,school,day){if(!validDay(day))fail(400,'تاريخ غير صالح.');const active=(await sources(c)).incidents;if(!active)return;await lock(c,school);if((await c.query("SELECT 1 FROM hani_school_calendar_events WHERE school=$1 AND state='active' AND nonworking=true AND $2::date BETWEEN from_day AND to_day LIMIT 1",[school,day])).rowCount)fail(409,'اليوم غير دوام وفق التقويم المعتمد؛ لا يمكن رصد الحضور أو الغياب.');}
function closedOn(calendar,day,audience){return weeklyOff(day)||calendar.some(item=>matches(item,audience)&&overlaps(item,day,day));}
function staffConflict(calendar,from,to){return calendar.some(item=>matches(item,'staff')&&overlaps(item,from,to));}
function validDay(day){return typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day+'T12:00:00Z').toISOString().slice(0,10)===day}
function assertSchoolDay(day){if(!validDay(day)||weeklyOff(day))fail(409,'الجمعة والسبت عطلة أسبوعية؛ اختر يوم دوام صحيحًا.');}
function assertSchoolEndpoints(from,to=from){assertSchoolDay(from);assertSchoolDay(to);if(to<from)fail(400,'تاريخ النهاية قبل البداية.');}
async function assertActualSchoolDay(c,school,day,audience='staff'){assertSchoolDay(day);if((await sources(c)).incidents)await lock(c,school);if(closedOn(await closures(c,school,day,day),day,audience))fail(409,'اليوم مستثنى من الدوام وفق التقويم المعتمد.');}
function assertStaffRange(calendar,from,to){
 assertSchoolEndpoints(from,to);
 if(staffConflict(calendar,from,to))fail(409,'الفترة تشمل يومًا مستثنى بقرار تقويم معتمد للموظفين. اختر فترة لا تشمل يوم الاستثناء.');
}
async function assertWaiting(c,school,date){
 if((await sources(c)).incidents)await lock(c,school);if(closedOn(await closures(c,school,date,date),date,'waiting'))fail(409,'لا يوجد توزيع انتظار في هذا اليوم وفق قرار التقويم المعتمد.');
}
module.exports={lock,ready,assertIncidentWorkingDay,closures,matches,overlaps,closedOn,staffConflict,assertStaffRange,assertWaiting,weeklyOff,validDay,assertSchoolDay,assertSchoolEndpoints,assertActualSchoolDay};
