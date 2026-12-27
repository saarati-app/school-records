'use strict';
const prep=require('./private-pdf-preparation.cjs');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status,statusCode:status});};
function sameActor(a,b){return a&&b&&a.id===b.id&&a.school===b.school&&a.role===b.role;}
function sameScope(a,b){return a&&b&&a.academicYear===b.academicYear&&Number(a.semester)===Number(b.semester)&&a.revision===b.revision&&a.from===b.from&&a.to===b.to;}
async function currentTerm(terms,principal,scope){if(!scope)return;if(!terms||!sameScope(scope,await terms.resolve(principal,{academicYear:scope.academicYear,semester:scope.semester},{requireDates:false})))fail(409,'تغير الفصل الدراسي؛ أعد فتح المعاينة.');}
function background({auth,terms,principal,scope,selection,authorize,render,actorKey}){
 return async signal=>{const live=async()=>{if(signal.aborted)return false;const a=await auth.profile({id:principal.id});if(!sameActor(a,principal)||!await auth.hasActiveSession(a.id,a.school,a.role))return false;await currentTerm(terms,a,scope);await authorize(a);return !signal.aborted;};if(!await live())return false;await render(principal,{priority:'background',signal,actorKey,verifyCurrent:true});return live();};
}
async function open({req,profile,scope,selection,auth,terms,authorize,render,verifyActor,verifyFinalAuthorize=false}){
 const principal={id:profile.id,school:profile.school,role:profile.role},actorKey=JSON.stringify([principal.school,principal.id,principal.role]);
 const requested=req.headers['x-hani-pdf-prepare'],prepare=requested!==undefined;
 if(prepare){
  if(requested!=='1'||req.headers['x-hani-authority-grant']!==undefined||req.headers['x-hani-official-export']!==undefined||!scope||!['manager','teacher','supervisor'].includes(principal.role)||!['same-origin','none',undefined].includes(req.headers['sec-fetch-site']))fail(403,'Forbidden');
  await currentTerm(terms,principal,scope);await authorize(principal);
  if(!sameActor(principal,await verifyActor()))fail(403,'Account changed');
  return {prepared:true,accepted:prep.scheduleDerived(principal,{...scope},{...selection},background({auth,terms,principal,scope:{...scope},selection,authorize,render,actorKey}))};
 }
 const release=prep.beginDerivedForeground(principal,scope,selection);
 try{const bytes=await render(principal,{actorKey,verifyCurrent:!!scope});await currentTerm(terms,principal,scope);if(verifyFinalAuthorize)await authorize(principal);if(!sameActor(principal,await verifyActor()))fail(403,'Account changed');return {bytes};}finally{release();}
}
module.exports={open};
