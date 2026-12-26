'use strict';
// The current signer, not a teacher's final action status, determines whether
// a transaction awaits a director signature, final approval or other signers.
const clean=require('./clean-documents.cjs'),waiting=require('./staff-waiting-duty.cjs'),meeting=require('./v5-meeting-purpose.cjs');
const labels=Object.freeze({'director-approval':'بانتظار اعتماد المدير','director-signature':'بانتظار توقيع المدير','other-signatures':'بانتظار تواقيع الآخرين','mixed-signatures':'بانتظار توقيع المدير والآخرين','processing':'قيد استكمال الأرشفة'});
function stage(r,a){
 if(r.approval||r.cancelled)return null;
 const next=clean.ownsNext(r,a);
 if(next&&[next.account,next.delegation?.account].includes(a.id))return null;
 const missing=r.slots.filter(s=>!s.ink);
 // A typed final manager signature completes the actual approval of these
 // workflows. A manager's initial signature is an ordinary signature instead.
 const actualManagerApproval=missing.length===1&&missing[0].role==='manager'&&(r.cleanDocument?.completion==='manager-approval'||r.paperAttendance?.schema===1&&r.paperAttendance.arrival&&r.paperAttendance.departure);
 const automatic=!!r.cleanDocument||waiting.coverOnly(r)||waiting.legacyPending(r)||!!r.waitingReissue||meeting.signatureOnly(r);
 let code;
 if(actualManagerApproval)code='director-approval';
 else if(!missing.length)code=automatic?'processing':'director-approval';
 else{
  const simultaneous=r.cleanDocument?.completion==='all-signatures'&&!!r.slots[0]?.ink;
  const current=simultaneous?missing:missing.slice(0,1);
  const hasManager=current.some(s=>s.role==='manager'),hasOther=current.some(s=>s.role!=='manager');
  code=hasManager?(hasOther?'mixed-signatures':'director-signature'):'other-signatures';
 }
 return {code,label:labels[code],noAction:'لا إجراء مطلوب منك الآن'};
}
module.exports={stage};
