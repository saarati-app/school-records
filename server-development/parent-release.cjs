'use strict';
// New daily attendance states remain internal until their exact linked parent
// is explicitly released by the manager after closure. Historical explicitly
// released lesson content retains its existing scoped visibility.
const approvedDaily=(r,parent)=>r.dailyApprovalRequired===true&&typeof parent==='string'&&r.dailyParentRelease?.parent===parent&&Number.isInteger(r.dailyParentRelease.revision);
const legacy=r=>r.dailyApprovalRequired!==true;
// Publication flag reveals only whether an attendance value is authorized, never its unpublished value.
const attendancePublished=(r,p,parent)=>p.parentReleased===true||approvedDaily(r,parent)||legacy(r)&&(!!r.dayDecision||!!r.leave&&['excused-leave','partial'].includes(p.status));
const visibleStatus=(r,p,parent)=>(legacy(r)||approvedDaily(r,parent))?(r.dayDecision||((r.leave&&['excused-leave','partial'].includes(p.status))||p.parentReleased===true||approvedDaily(r,parent)?p.status:'unrecorded')):(p.parentReleased===true?p.status:'unrecorded');
function visibleSlot(r,p,parent){
 const followup=p.parentReleased===true&&p.followup?Object.fromEntries(['participation','homework','recitation','behavior','skills','notes','work'].map(k=>[k,p.followup[k]])):null;
 return {period:p.period,subject:p.subject,start:p.start,end:p.end,status:visibleStatus(r,p,parent),waiting:!!p.waiting,followup};
}
function parentState(r,parent){
 const released=approvedDaily(r,parent),showDay=legacy(r)||released;
 return {student:r.student,date:r.date,profile:r.profile||null,dayDecision:showDay?r.dayDecision||null:null,leave:showDay&&r.leave?{minute:r.leave.minute}:null,...(released?{dailyRelease:{revision:r.dailyParentRelease.revision}}:{}),slots:r.slots.map(p=>visibleSlot(r,p,parent))};
}
function parentEvents(r,events,parent){
 const released=approvedDaily(r,parent);
 return events.filter(e=>e.kind==='daily-absence'?released:e.kind==='day-inquiry'?legacy(r)&&r.dayDecision==='absent':e.kind==='leave'?legacy(r)&&!!r.leave:e.kind==='period-absence'&&r.dayDecision!=='absent'&&r.slots.some(p=>p.period===e.payload?.period&&p.status==='absent'&&p.parentReleased===true)&&!released);
}
module.exports={visibleSlot,parentState,parentEvents,approvedDaily,attendancePublished};
