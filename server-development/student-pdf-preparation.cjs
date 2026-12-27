'use strict';
const {createHash}=require('node:crypto'),cache=require('./private-pdf-cache.cjs'),prep=require('./private-pdf-preparation.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const sameActor=(a,b)=>a&&b&&a.id===b.id&&a.school===b.school&&a.role===b.role;
const sameScope=(a,b)=>a&&b&&a.academicYear===b.academicYear&&Number(a.semester)===Number(b.semester)&&a.revision===b.revision&&a.from===b.from&&a.to===b.to;
const fingerprint=report=>createHash('sha256').update(JSON.stringify(report)).digest('hex');
const input=report=>['student-day-current-prepared-v1',fingerprint(report)];
const selection=date=>({family:'student',route:'attendance/daily.pdf',date});
async function confirmTerm(terms,principal,scope){if(!scope||!terms||!sameScope(scope,await terms.resolve(principal,{academicYear:scope.academicYear,semester:scope.semester},{requireDates:false})))fail(409,'تغير الفصل الدراسي؛ أعد فتح المعاينة.');}
async function currentReport(store,principal,date,scope){
 if(await store.dayArchivePdf(principal,date,null,scope))return null;
 const r=await store.periodWorkflowDailyReport(principal,date,null,null,scope);
 if(!r.students.length)return null;return r;
}
function background({auth,terms,store,principal,scope,date}){
 return async signal=>cache.runStudentPreparation(principal,scope,async()=>{
  const live=async()=>{if(signal.aborted)return false;const a=await auth.profile({id:principal.id});if(!sameActor(a,principal)||!await auth.hasActiveSession(principal.id,principal.school,principal.role))return false;await confirmTerm(terms,principal,scope);return !signal.aborted;};
  if(!await live())return false;
  const r=await currentReport(store,principal,date,scope);if(!r||signal.aborted)return false;
  const k=input(r);if(cache.peek(k))return live();
  const bytes=await require('./v5-student-register-pdf.cjs').renderStudentRegister(r,{priority:'background',signal});
  if(!await live())return false;
  const after=await currentReport(store,principal,date,scope);
  if(!after||fingerprint(after)!==k[1]||signal.aborted||!await live())return false;
  return cache.remember(k,bytes);
 });
}
async function open({req,profile,scope,date,grade,section,auth,terms,store,verifyActor}){
 const principal={id:profile.id,school:profile.school,role:profile.role},request=req.headers['x-hani-pdf-prepare'],whole=grade===null&&section===null;
 if(request!==undefined){
  if(!['1','cancel'].includes(request)||!whole||principal.role!=='manager'||req.headers['x-hani-authority-grant']!==undefined||req.headers['x-hani-official-export']!==undefined||!['same-origin','none',undefined].includes(req.headers['sec-fetch-site']))fail(403,'Forbidden');
  await confirmTerm(terms,principal,scope);require('./academic-terms.cjs').checkDates(scope,date);
  if(!sameActor(principal,await verifyActor()))fail(403,'Account changed');
  if(request==='cancel'){prep.cancelDerived(principal,scope,selection(date));return {prepared:true,accepted:false};}
  if(!auth.hasActiveSession||!await auth.hasActiveSession(principal.id,principal.school,principal.role))fail(403,'Account changed');
  return {prepared:true,accepted:prep.scheduleDerived(principal,{...scope},selection(date),background({auth,terms,store,principal,scope:{...scope},date}))};
 }
 if(!whole||!scope){let bytes=whole?await store.dayArchivePdf(principal,date,null,scope):null;if(!bytes){const report=await store.periodWorkflowDailyReport(principal,date,grade,section,scope);if(!report.students.length)fail(404,'No daily attendance available');bytes=await require('./v5-student-register-pdf.cjs').renderStudentRegister(report);}if(!sameActor(principal,await verifyActor()))fail(403,'Account changed');return {bytes};}
 const release=prep.beginDerivedForeground(principal,scope,selection(date));
 try{
  const archived=await store.dayArchivePdf(principal,date,null,scope);if(archived){
   // Current closed-day preview is not the immutable explicit historical
   // revision. Recheck the actual current approved bytes before delivery.
   const after=await store.dayArchivePdf(principal,date,null,scope);
   if(!after||createHash('sha256').update(after).digest('hex')!==createHash('sha256').update(archived).digest('hex'))fail(409,'تغير كشف الحضور؛ أعد فتح المعاينة.');
   await confirmTerm(terms,principal,scope);if(!sameActor(principal,await verifyActor()))fail(403,'Account changed');return {bytes:archived};}
  const report=await store.periodWorkflowDailyReport(principal,date,null,null,scope);if(!report.students.length)fail(404,'No daily attendance available');
  const k=input(report);
  // Persist only exact read-only bytes that were prepared and verified after an
  // authorized screen request. A miss takes the foreground rendering path.
  let bytes=cache.runStudentPreparation(principal,scope,()=>cache.peek(k));if(!bytes)bytes=await require('./v5-student-register-pdf.cjs').renderStudentRegister(report);
  const after=await currentReport(store,principal,date,scope);if(!after||fingerprint(after)!==k[1])fail(409,'تغير كشف الحضور؛ أعد فتح المعاينة.');
  await confirmTerm(terms,principal,scope);if(!sameActor(principal,await verifyActor()))fail(403,'Account changed');
  return {bytes};
 }finally{release();}
}
module.exports={open};