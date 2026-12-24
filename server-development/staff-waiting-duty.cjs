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
function meta(w,manager){if(!valid(w)||!text(manager,200))fail();return {schema:1,...fields(w),assignedBy:manager,assignedAt:new Date().toISOString()};}
const body=w=>'سجل توزيع الانتظار اليومي\nالتاريخ: '+w.date+'\nالحصة: '+w.period+'\nالفصل: '+w.grade+' / '+w.section+'\nالمادة: '+w.subject+'\nالغائب: '+w.original+'\nالمنتظر: '+w.cover;
function row(school,r){const w=r?.waitingDuty;if(!valid(w)||w.schema!==1||!text(w.assignedBy,200)||typeof w.assignedAt!=='string'||!Number.isFinite(Date.parse(w.assignedAt))||r.school!==school||r.id!==id(school,w)||r.body!==body(w)||r.cancelled||r.slots?.length!==2||r.slots[0].id!=='cover'||r.slots[0].account!==w.cover||!['manager','teacher'].includes(r.slots[0].role)||r.slots[1].id!=='manager'||r.slots[1].role!=='manager'||r.slots[1].account!==w.assignedBy||r.approval&&!require('./sequential-policy.cjs').verify(r))fail();return {...w,recordId:r.id};}
async function read(c,school,from,to){const q=await c.query("SELECT id,state FROM hani_sign_records WHERE school=$1 AND state ? 'waitingDuty' AND state->'waitingDuty'->>'date' BETWEEN $2 AND $3 ORDER BY id LIMIT 5001",[school,from,to]);if(q.rows.length>5000)fail();const seen=new Map();for(const x of q.rows){const w=row(school,x.state);if(x.id!==w.recordId)fail();const key=JSON.stringify([w.date,w.grade,w.section,w.period]);if(seen.has(key))fail();seen.set(key,w);}return [...seen.values()];}
const same=(a,b)=>JSON.stringify(fields(a))===JSON.stringify(fields(b));
module.exports={id,fields,meta,body,row,read,same};
