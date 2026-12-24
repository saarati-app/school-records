'use strict';
const {createHash}=require('node:crypto');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
async function ready(c){return (await c.query("SELECT to_regclass('public.hani_student_day_archive') IS NOT NULL AS ready")).rows[0]?.ready===true}
async function lock(c,a,date){await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[a.school,date])}
async function current(c,a,date){return (await c.query("SELECT revision,closed_at,reopened_at FROM hani_student_day_archive WHERE school=$1 AND day=$2 ORDER BY revision DESC LIMIT 1",[a.school,date])).rows[0]||null}
async function ensureOpen(c,a,date,{locked=false}={}){if(!await ready(c))return false;if(!locked)await lock(c,a,date);const r=await current(c,a,date);if(r&&!r.reopened_at)fail(409,'أغلق كشف هذا اليوم؛ أعد فتحه قبل تعديل الحضور');return true}
const meta=r=>({revision:r?.revision||0,closed:!!r&&!r.reopened_at,closedAt:r?.closed_at||null,reopenedAt:r?.reopened_at||null});
const digest=b=>createHash('sha256').update(b).digest('hex');
const snapshotStudent=s=>({id:s.id,name:s.name,grade:s.grade,section:s.section,days:s.days.map(d=>({date:d.date,unprepared:d.unprepared===true,dayDecision:d.dayDecision||null,leave:d.leave?{minute:d.leave.minute}:null,slots:d.slots.map(p=>({period:p.period,subject:p.subject||'',start:p.start,end:p.end,status:p.status,teacher:p.teacher||null,scheduleVacancy:p.scheduleVacancy===true,waiting:p.waiting?{original:p.waiting.original,cover:p.waiting.cover,reference:p.waiting.reference}:null,leftDuring:p.leftDuring===true}))}))});
const attendanceShape=s=>JSON.stringify(snapshotStudent(s));
module.exports={ready,lock,current,ensureOpen,meta,digest,snapshotStudent,attendanceShape};
