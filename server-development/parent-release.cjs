'use strict';
// A parent sees only current approved content. Missing approval is deliberately
// treated as internal, including records saved before this policy was introduced.
const visibleStatus=(r,p)=>r.dayDecision||((r.leave&&['excused-leave','partial'].includes(p.status))||p.parentReleased===true?p.status:'unrecorded');
function visibleSlot(r,p){
 const followup=p.parentReleased===true&&p.followup?Object.fromEntries(['participation','homework','recitation','behavior','skills','notes','work'].map(k=>[k,p.followup[k]])):null;
 return {period:p.period,subject:p.subject,start:p.start,end:p.end,status:visibleStatus(r,p),waiting:!!p.waiting,followup};
}
function parentState(r){
 return {student:r.student,date:r.date,profile:r.profile||null,dayDecision:r.dayDecision||null,leave:r.leave?{minute:r.leave.minute}:null,slots:r.slots.map(p=>visibleSlot(r,p))};
}
function parentEvents(r,events){
 return events.filter(e=>e.kind==='day-inquiry'?r.dayDecision==='absent':e.kind==='leave'?!!r.leave:e.kind==='period-absence'&&r.dayDecision!=='absent'&&r.slots.some(p=>p.period===e.payload?.period&&p.status==='absent'&&p.parentReleased===true));
}
module.exports={visibleSlot,parentState,parentEvents};
