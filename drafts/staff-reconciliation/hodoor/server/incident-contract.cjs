'use strict';
// Typed partial-duration inquiry: uses the existing central signing engine.
// Only synthetic records can use this contract until authorized deployment.
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const types={late:'تأخر صباحي',early:'خروج قبل نهاية الدوام',midday:'خروج أثناء الدوام','permission-checkout':'مساءلة عدم تسجيل الانصراف في حضوري'};
const deployment=require('./deployment-scope.cjs'),documents=require('./document-context.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const label=(x,manual=false)=>manual?'عدم التواجد أثناء الدوام':types[x];
// Approved coded-only payloads cannot accept free-form private reasons or
// uploaded evidence until an independently scoped evidence flow is reviewed.
const responseOptions=['لدي مرجع موثق','لا يوجد مرجع','أطلب مراجعة الواقعة'];
const decisionOptions=['عذر موثق ومقبول','عذر غير مقبول بعد المراجعة','ثبتت المدة دون عذر مقبول'];
const clarification=require('./checkout-clarification.cjs'),reason=require('./reason-options.cjs');
const restricted=()=>deployment.configuration().mode==='approved-coded';
function shape(r){
 const x=r?.hodoorIncident,s=r?.slots;
 if(!r||!documents.recordScope(r,x)||!/^hodoor-[a-f0-9]{64}$/.test(r.id)||r.accountability||r.student||r.cleanDocument||
 !x||x.schema!==1||!hex(x.eventKey)||!hex(x.sourceVersion)||!Object.hasOwn(types,x.type)||
 require('./reconcile.cjs').day(x.day)!==x.day||!Number.isInteger(x.from)||!Number.isInteger(x.to)||x.from<0||x.to>1440||x.to<=x.from||
 (x.type===clarification.type?x.minutes!==null||!hex(x.requestId)||x.privacyMode!=='approved-coded'||x.subtype!==undefined&&(!['return-expected','end-of-day'].includes(x.subtype)||!Number.isInteger(x.scheduledEnd)||x.scheduledEnd<=x.from||x.scheduledEnd>1440||(x.subtype==='end-of-day')!==(x.to>=x.scheduledEnd)):x.minutes!==x.to-x.from||Object.hasOwn(x,'requestId'))||(x.manualObservation!==undefined&&(x.manualObservation!==true||x.type!=='midday'||x.privacyMode!=='approved-coded'))||typeof x.teacherLabel!=='string'||!x.teacherLabel.trim()||x.teacherLabel.length>150||typeof x.teacher!=='string'||typeof x.manager!=='string'||x.teacher===x.manager||
 s?.length!==(x.type===clarification.type&&x.subtype!=='end-of-day'?3:2)||s[0].id!=='manager'||s[0].role!=='manager'||s[0].account!==x.manager||
 s.at(-1).id!=='teacher'||s.at(-1).role!=='teacher'||s.at(-1).account!==x.teacher||x.type===clarification.type&&x.subtype!=='end-of-day'&&(s[1].id!=='teacher-checkout'||s[1].role!=='teacher'||s[1].account!==x.teacher))fail(409,'Invalid partial incident');
 if(x.type===clarification.type&&x.subtype==='end-of-day'){if(Object.hasOwn(x,'checkoutDeclaration'))fail(409,'Unexpected checkout declaration');if(s[1].ink)clarification.response(x.reply,null,x.subtype,x.reasonSchema);}
 else if(x.type===clarification.type&&s[1].ink){clarification.departure(JSON.stringify(x.checkoutDeclaration));if(s[2].ink)clarification.response(x.reply,x.checkoutDeclaration,x.subtype,x.reasonSchema);}
 const replies=x.reasonSchema===2?reason.choices:x.type===clarification.type?clarification.replies:responseOptions,decisions=x.type===clarification.type?clarification.decisions:decisionOptions;if(x.privacyMode==='approved-coded'&&(JSON.stringify(x.replyChoices)!==JSON.stringify(replies)||JSON.stringify(x.decisionChoices?.accepted)!==JSON.stringify([decisions[0]])||JSON.stringify(x.decisionChoices?.rejected)!==JSON.stringify(decisions.slice(1))))fail(409,'Invalid coded incident choices');
 if(x.reasonSchema===2&&x.type!==clarification.type&&s.at(-1).ink)reason.parse(x.reply);
 return x;
}
function attach(r,event,teacherLabel,schoolLabel){
 const n={...r,hodoorIncident:{schema:1,eventKey:event.key,sourceVersion:event.sourceVersion,type:event.type,day:event.day,from:event.from,to:event.to,minutes:event.minutes,...(event.manualObservation?{manualObservation:true}:{}),...(event.type===clarification.type?{requestId:event.requestId,subtype:event.subtype,scheduledEnd:event.scheduledEnd}:{}),teacher:r.slots[1].account,manager:r.slots[0].account,teacherLabel:String(teacherLabel||'معلم تجريبي').trim().slice(0,150)}};
 if(restricted()){
  if(!documents.validLabel(schoolLabel))fail(409,'Verified school label required');
  const replies=reason.choices,decisions=event.type===clarification.type?clarification.decisions:decisionOptions;Object.assign(n.hodoorIncident,{privacyMode:'approved-coded',reasonSchema:2,schoolLabel,replyChoices:[...replies],decisionChoices:{accepted:[decisions[0]],rejected:decisions.slice(1)}});
 }
 shape(n);return n;
}
function guardSignature(a,r,slot,method){
 const x=shape(r);if((x.type===clarification.type||x.manualObservation)&&method!=='remote')fail(403,'التوقيع الشخصي من حساب صاحبه فقط');if(a.school!==r.school||!deployment.knownSchool(a.school)||!['remote','in-person'].includes(method)||slot.account!==a.id||slot.delegation||a.id!==(slot.role==='teacher'?x.teacher:x.manager))fail(403,'Personal signature required');
 return x;
}
function response(n,reply,attachments,validateText,slot){
 const x=shape(n);
 if(x.type===clarification.type){if(attachments!==undefined&&(!Array.isArray(attachments)||attachments.length))fail(400,'رمز مرجع محلي فقط');if(x.subtype==='end-of-day'){if(slot!=='teacher')fail(409,'إفادة المعلم فقط');x.reply=JSON.stringify(clarification.response(reply,null,x.subtype,x.reasonSchema));return;}if(slot==='teacher-checkout'){x.checkoutDeclaration=clarification.departure(reply);return;}if(slot!=='teacher'||!n.slots[1].ink)fail(409,'وقّع إقرار الانصراف أولًا');x.reply=JSON.stringify(clarification.response(reply,x.checkoutDeclaration,x.subtype,x.reasonSchema));return;}
 if(x.reasonSchema===2){if(attachments!==undefined&&(!Array.isArray(attachments)||attachments.length))fail(400,'لا تُقبل مرفقات أو بيانات شخصية');x.reply=JSON.stringify(reason.parse(reply));return;}
 if(x.privacyMode==='approved-coded'&&(!responseOptions.includes(reply)||attachments!==undefined&&(!Array.isArray(attachments)||attachments.length)))fail(400,'اختر الإفادة المختصرة دون مرفقات أو تفاصيل شخصية');
 x.reply=validateText(reply,'أدخل إفادة المعلم');
 if(attachments!==undefined){
  const items=require('../../../../server-development/message-attachments.cjs').validate(attachments);
  if(items.some(i=>!['application/pdf','image/png','image/jpeg'].includes(i.type))||items.reduce((sum,i)=>sum+i.bytes.length,0)>5*1024*1024)fail(400,'مرفقات الإفادة: PDF أو صورة، إجمالي 5 ميغابايت');
  if(items.length)x.attachments=items.map(i=>({name:i.name,type:i.type,sha:i.sha,data:i.bytes.toString('base64')}));
 }
}
function decision(a,r,n,value,{validInk,validateText,genuine}){
 const x=shape(r);if(a.id!==x.manager||a.school!==r.school||!deployment.knownSchool(a.school)||typeof x.reply!=='string'||!x.reply.trim()||!r.slots.every(s=>genuine(s,r.school)))fail(403,'Personal signatures and teacher response required');
 if(!value||Array.isArray(value)||!(Object.keys(value).sort().join()==='accepted,ink,reason'||x.type===clarification.type&&Object.keys(value).sort().join()==='accepted,ink,note,reason')||typeof value.accepted!=='boolean'||!validInk(value.ink))fail(400,'Explicit accepted or rejected decision and director ink required');
 if(x.type===clarification.type){if(!clarification.decisions.includes(value.reason)||value.accepted!==(value.reason===clarification.decisions[0])||value.note!==undefined&&!clarification.reviewNotes.includes(value.note))fail(400,'قبول أو رفض الإفادة دون احتساب مدة؛ اختر ملاحظة محددة فقط');Object.assign(n.hodoorIncident,{clarificationResolution:value.reason,reason:value.reason,...(value.note?{reviewNote:value.note}:{}),finalInk:JSON.parse(JSON.stringify(value.ink))});return;}
 if(x.privacyMode==='approved-coded'&&(!decisionOptions.includes(value.reason)||value.accepted!==(value.reason===decisionOptions[0])))fail(400,'اختر سبب القرار دون تفاصيل شخصية');
 const reason=validateText(value.reason,'اكتب سبب القرار');if(reason.length>500)fail(400,'سبب القرار لا يتجاوز ٥٠٠ حرف');
 Object.assign(n.hodoorIncident,{excuseAccepted:value.accepted,reason,finalInk:JSON.parse(JSON.stringify(value.ink))});
}
function approved(r,{validInk,genuine}){
 try{const x=shape(r);return r.approval.by===x.manager&&r.slots.every(s=>genuine(s,r.school))&&typeof x.reply==='string'&&!!x.reply.trim()&&(x.type===clarification.type?clarification.decisions.includes(x.clarificationResolution)&&(!x.reviewNote||clarification.reviewNotes.includes(x.reviewNote))&&!!r.directorApproval&&Object.hasOwn(x,'excuseAccepted')===false:typeof x.excuseAccepted==='boolean')&&typeof x.reason==='string'&&!!x.reason.trim()&&validInk(x.finalInk)}catch{return false}
}
module.exports={shape,attach,guardSignature,response,decision,approved,label};
