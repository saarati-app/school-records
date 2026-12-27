'use strict';
// Typed staff duty metadata is attached only by the server after a validated
// published timetable plan. No student identity or fictional attendance row.
const {createHash}=require('node:crypto');
const fail=()=>{throw Object.assign(Error('تعذر التحقق من سجل انتظار مركزي؛ راجع الإسناد قبل إنشاء واجب آخر.'),{status:409})};
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\p{Cc}\p{Cf}]/u.test(v);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const id=(school,w)=>'waiting-'+createHash('sha256').update(JSON.stringify([school,w.date,w.period,w.grade,w.section,w.reference])).digest('hex');
function fields(w){return {date:w.date,period:w.period,grade:w.grade,section:w.section,subject:w.subject,start:w.start,end:w.end,original:w.original,cover:w.cover,reference:w.reference};}
function valid(w){return w&&day(w.date)&&Number.isInteger(w.period)&&w.period>=1&&w.period<=7&&Number.isInteger(w.grade)&&w.grade>=1&&w.grade<=6&&text(w.section,40)&&text(w.subject,160)&&Number.isInteger(w.start)&&Number.isInteger(w.end)&&w.start>=0&&w.end<=1440&&w.end>w.start&&text(w.original,200)&&text(w.cover,200)&&w.original!==w.cover&&text(w.reference,128);}
const COVER_ONLY='cover-signature-v1',LEGACY_COMPLETE='legacy-cover-signature-v1';
function meta(w,manager){if(!valid(w)||!text(manager,200))fail();return {schema:1,completion:COVER_ONLY,...fields(w),assignedBy:manager,assignedAt:new Date().toISOString()};}
const coverOnly=r=>r?.waitingDuty?.schema===1&&[COVER_ONLY,LEGACY_COMPLETE].includes(r.waitingDuty.completion);
const body=w=>'سجل توزيع الانتظار اليومي\nالتاريخ: '+w.date+'\nالحصة: '+w.period+'\nالفصل: '+w.grade+' / '+w.section+'\nالمادة: '+w.subject+'\nالغائب: '+w.original+'\nالمنتظر: '+w.cover;
function shape(school,r){const w=r?.waitingDuty,s=r?.slots?.[0],second=r?.slots?.[1];if(!valid(w)||w.schema!==1||!text(w.assignedBy,200)||typeof w.assignedAt!=='string'||!Number.isFinite(Date.parse(w.assignedAt))||r.school!==school||r.id!==id(school,w)||r.body!==body(w)||r.cancelled||!Array.isArray(r.slots)||s?.id!=='cover'||s.account!==w.cover||!['manager','teacher'].includes(s.role))fail();
 if(w.completion===undefined){if(r.slots.length!==2||second?.id!=='manager'||second.role!=='manager'||second.account!==w.assignedBy)fail();}
 else if(!coverOnly(r)||s.delegation||!r.source||r.source.positions?.length!==r.slots.length||r.source.positions[0].slot!=='cover')fail();
 else if(w.completion===COVER_ONLY&&r.slots.length!==1)fail();
 else if(w.completion===LEGACY_COMPLETE&&(r.slots.length<1||r.slots.length>2||r.slots.length===2&&(second?.id!=='manager'||second.role!=='manager'||second.account!==w.assignedBy||second.delegation||r.source.positions[1].slot!=='manager')))fail();
 return w;
}
function row(school,r){const w=shape(school,r);if(r.approval&&!require('./sequential-policy.cjs').verify(r))fail();return {...w,recordId:r.id};}
async function read(c,school,from,to){const q=await c.query("SELECT id,state FROM hani_sign_records WHERE school=$1 AND state ? 'waitingDuty' AND NOT (state ? 'cancelled') AND state->'waitingDuty'->>'date' BETWEEN $2 AND $3 ORDER BY id LIMIT 5001",[school,from,to]);if(q.rows.length>5000)fail();const seen=new Map();for(const x of q.rows){const w=row(school,x.state);if(x.id!==w.recordId)fail();const key=JSON.stringify([w.date,w.grade,w.section,w.period]);if(seen.has(key))fail();seen.set(key,w);}return [...seen.values()];}
const same=(a,b)=>JSON.stringify(fields(a))===JSON.stringify(fields(b));
async function referenceFor(c,school,date,j){const base='auto:'+createHash('sha256').update(JSON.stringify([date,j.original,j.period,j.start,j.end,j.subject])).digest('hex'),old=(await c.query("SELECT id FROM hani_sign_records WHERE school=$1 AND state ? 'waitingDuty' AND state ? 'cancelled' AND state->'waitingDuty'->>'date'=$2 AND state->'waitingDuty'->>'original'=$3 AND state->'waitingDuty'->>'period'=$4 AND state->'waitingDuty'->>'start'=$5 AND state->'waitingDuty'->>'end'=$6 AND state->'waitingDuty'->>'subject'=$7 ORDER BY id LIMIT 5001",[school,date,j.original,String(j.period),String(j.start),String(j.end),j.subject])).rows.map(x=>x.id);if(old.length>5000)fail();return old.length?'auto:'+createHash('sha256').update(JSON.stringify([base,old])).digest('hex'):base;}
// Only server-issued typed unfinished legacy rows are eligible. Generic
// waiting-prefixed documents and records with previously approved history are not.
function legacyPending(r){return r?.waitingDuty?.schema===1&&r.waitingDuty.completion===undefined&&!r.approval&&!r.cancelled&&Array.isArray(r.history)&&r.history.length===0;}
// Canceled typed reference may still be present in a historical closed/submitted
// student slot. Exclude it only from current staff/waiting projections.
async function withdrawnRefs(c,school,from,to){const r=await c.query("SELECT id FROM hani_sign_records WHERE school=$1 AND state ? 'waitingDuty' AND state ? 'cancelled' AND state ? 'withdrawnByAbsence' AND ($2::text IS NULL OR state->'waitingDuty'->>'date'>=$2) AND ($3::text IS NULL OR state->'waitingDuty'->>'date'<=$3)",[school,from,to]);return new Set(r.rows.map(x=>x.id));}
function withdrawnSlot(refs,school,date,profile,slot){return !!slot?.waiting&&refs.has(id(school,{date,period:slot.period,grade:profile?.grade,section:profile?.section,reference:slot.waiting.reference}));}
module.exports={withdrawnRefs,withdrawnSlot,id,fields,meta,body,row,read,same,referenceFor,shape,coverOnly,COVER_ONLY,LEGACY_COMPLETE,legacyPending};
