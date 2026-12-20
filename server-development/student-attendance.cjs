'use strict';
const statuses=['unrecorded','present','absent','excused-leave','partial'];
const fail=(m)=>{throw Error(m)};
function dayRecord(student,date,periods){if(typeof student!=='string'||!student||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)fail('Invalid student or date');if(!Array.isArray(periods)||!periods.length||periods.length>8)fail('Invalid timetable');let previous=-1;const slots=periods.map((p,i)=>{if(!Number.isInteger(p.start)||!Number.isInteger(p.end)||p.start<0||p.end>1440||p.start>=p.end||p.start<previous||p.period!==i+1)fail('Invalid period');previous=p.end;return {period:p.period,start:p.start,end:p.end,subject:p.subject||'',teacher:p.teacher||null,status:'unrecorded'};});return {student,date,slots,leave:null,dayDecision:null};}
function isPeriodLocked(record,slot){
 return !!record.dayDecision||!!record.leave&&(!Number.isInteger(record.leave.minute)||record.leave.minute<=slot.start);
}
function setPeriod(record,period,status){
 if(!statuses.includes(status))fail('Invalid status');
 const slot=record.slots.find(p=>p.period===period);if(!slot)fail('Unknown period');
 if(isPeriodLocked(record,slot))fail('Administrative decision locked');
 let next=status;
 if(record.leave){
   const minute=record.leave.minute;
   // The approved departure locks only the periods starting at or after it.
   // Teacher marks before departure still work, including late submissions.
   if(status==='excused-leave')fail('Administrative decision locked');
   if(minute<slot.end&&status==='present')next='partial';
 }
 return {...record,slots:record.slots.map(p=>p.period===period?{...p,status:next}:p)};
}
function setDay(record,status){if(!['present','absent'].includes(status)||record.leave)fail('Invalid day decision');return {...record,dayDecision:status,slots:record.slots.map(p=>({...p,status}))};}
function leave(record,minute,recipient,reason){if(!Number.isInteger(minute)||minute<0||minute>=1440||typeof recipient!=='string'||!recipient.trim()||typeof reason!=='string'||!reason.trim()||record.leave||record.dayDecision==='absent')fail('Invalid leave');if(minute>=record.slots.at(-1).end)fail('After school');return {...record,leave:{minute,recipient:recipient.trim(),reason:reason.trim()},dayDecision:null,slots:record.slots.map(p=>minute<=p.start?{...p,status:'excused-leave'}:minute<p.end?{...p,status:p.status==='present'?'partial':p.status==='absent'?'absent':'unrecorded',leftDuring:true}:p)};}
function notifications(before,after){if(before.student!==after.student||before.date!==after.date)fail('Different record');const prefix=after.student+':'+after.date;const out=[];if(after.dayDecision==='absent'&&before.dayDecision!=='absent')out.push({key:prefix+':day-inquiry',type:'day-inquiry'});else if(after.dayDecision!=='absent')for(const p of after.slots)if(p.status==='absent'&&before.slots.find(x=>x.period===p.period)?.status!=='absent')out.push({key:prefix+':absent:'+p.period,type:'period-absence',period:p.period});if(after.leave&&!before.leave)out.push({key:prefix+':leave',type:'leave'});return out;}
module.exports={dayRecord,setPeriod,setDay,leave,notifications,isPeriodLocked};
