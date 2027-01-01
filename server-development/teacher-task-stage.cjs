'use strict';
// A teacher's own work is independent of other signers. Only actual final
// director approval is a middle-tab dependency; future blocked slots stay hidden.
const clean=require('./clean-documents.cjs'),waiting=require('./staff-waiting-duty.cjs'),meeting=require('./v5-meeting-purpose.cjs');
function project(r,a){
 if(r.cancelled)return {state:'hidden'};
 if(r.approval)return {state:'completed',globallyApproved:true};
 const own=r.slots.filter(s=>s.account===a.id&&s.role===a.role),next=clean.ownsNext(r,a);
 if(next&&next.account===a.id&&next.role===a.role&&!next.ink)return {state:'pending'};
 if(!own.length||own.some(s=>!s.ink))return {state:'hidden'};
 const missing=r.slots.filter(s=>!s.ink);
 const finalManager=missing.length===1&&missing[0].role==='manager'&&(r.cleanDocument?.completion==='manager-approval'||r.cleanDocument?.kind==='certificate'&&r.cleanDocument.fields.teacherIssuer||r.paperAttendance?.schema===1&&r.paperAttendance.arrival&&r.paperAttendance.departure);
 const automatic=!!r.cleanDocument||waiting.coverOnly(r)||waiting.legacyPending(r)||!!r.waitingReissue||meeting.signatureOnly(r);
 if(finalManager||!missing.length&&!automatic)return {state:'awaiting',teacherTaskStage:{code:'director-approval',label:'بانتظار اعتماد المدير',noAction:'لا إجراء مطلوب منك الآن'}};
 return {state:'completed',personalCompleted:true,globallyApproved:false,teacherTaskStage:{code:'personal-completed',label:'تم المطلوب منك',noAction:'لا إجراء مطلوب منك الآن'}};
}
function stage(r,a){return project(r,a).teacherTaskStage||null}
module.exports={project,stage};
