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
// A daily parent release is a pointer to an exact immutable closure, not an
// independent approval. A reopened or superseded archive is historical only.
function currentReleaseSql(alias='d'){
 if(alias!=='d')throw Error('Invalid day alias');
 return "EXISTS(SELECT 1 FROM hani_student_day_archive current_release WHERE current_release.school=d.school AND current_release.day=d.day AND current_release.reopened_at IS NULL AND current_release.revision::text=d.state->'dailyParentRelease'->>'revision' AND current_release.revision=(SELECT max(latest.revision) FROM hani_student_day_archive latest WHERE latest.school=d.school AND latest.day=d.day))";
}
async function activeReleaseState(c,a,state,memo=new Map()){
 if(!state?.dailyParentRelease)return state;
 const key=state.date;
 if(!memo.has(key))memo.set(key,await ready(c)?await current(c,a,key):null);
 const latest=memo.get(key);
 return latest&&!latest.reopened_at&&latest.revision===state.dailyParentRelease.revision?state:{...state,dailyParentRelease:null};
}
module.exports={ready,lock,current,ensureOpen,meta,digest,snapshotStudent,attendanceShape,currentReleaseSql,activeReleaseState};
