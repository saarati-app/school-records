'use strict';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const lock=(c,school)=>c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[school]);
const weeklyOff=day=>new Date(day+'T12:00:00Z').getUTCDay()>4;
const overlaps=(item,from,to)=>item.from<=to&&item.to>=from;
function matches(item,audience){return audience==='waiting'||item.scope==='all'||item.scope===audience;}
async function closures(c,school,from,to){
 return (await c.query(`SELECT DISTINCT from_day::text AS "from",to_day::text AS "to",details->>'scope' AS scope
  FROM hani_staff_evidence WHERE school=$1 AND source_type='calendar' AND state='reviewed'
  AND details->>'scope' IN ('staff','students','all') AND from_day<=$3 AND to_day>=$2
  ORDER BY 1,2,3`,[school,from,to])).rows;
}
function closedOn(calendar,day,audience){return weeklyOff(day)||calendar.some(item=>matches(item,audience)&&overlaps(item,day,day));}
function staffConflict(calendar,from,to){return calendar.some(item=>matches(item,'staff')&&overlaps(item,from,to));}
function assertStaffRange(calendar,from,to){
 if(staffConflict(calendar,from,to))fail(409,'الفترة تشمل يومًا مستثنى بقرار تقويم معتمد للموظفين. اختر فترة لا تشمل يوم الاستثناء.');
 for(let t=Date.parse(from+'T12:00:00Z'),end=Date.parse(to+'T12:00:00Z');t<=end;t+=86400000){
  if(new Date(t).getUTCDay()>4)fail(409,'الفترة تشمل عطلة أسبوعية. سجّل أيام الدوام فقط.');
 }
}
async function assertWaiting(c,school,date){
 if(closedOn(await closures(c,school,date,date),date,'waiting'))fail(409,'لا يوجد توزيع انتظار في هذا اليوم وفق قرار التقويم المعتمد.');
}
module.exports={lock,closures,matches,overlaps,closedOn,staffConflict,assertStaffRange,assertWaiting};
