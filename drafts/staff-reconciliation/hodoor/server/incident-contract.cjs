'use strict';
// Typed partial-duration inquiry: uses the existing central signing engine.
// Only synthetic records can use this contract until authorized deployment.
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const types={late:'تأخر صباحي',early:'خروج قبل نهاية الدوام',midday:'خروج أثناء الدوام'};
const deployment=require('./deployment-scope.cjs'),documents=require('./document-context.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const label=x=>types[x];
// Approved coded-only payloads cannot accept free-form private reasons or
// uploaded evidence until an independently scoped evidence flow is reviewed.
const responseOptions=['لدي مرجع موثق','لا يوجد مرجع','أطلب مراجعة الواقعة'];
const decisionOptions=['عذر موثق ومقبول','عذر غير مقبول بعد المراجعة','ثبتت المدة دون عذر مقبول'];
const restricted=()=>deployment.configuration().mode==='approved-coded';
function shape(r){
 const x=r?.hodoorIncident,s=r?.slots;
 if(!r||!documents.recordScope(r,x)||!/^hodoor-[a-f0-9]{64}$/.test(r.id)||r.accountability||r.student||r.cleanDocument||
 !x||x.schema!==1||!hex(x.eventKey)||!hex(x.sourceVersion)||!Object.hasOwn(types,x.type)||
 require('./reconcile.cjs').day(x.day)!==x.day||!Number.isInteger(x.from)||!Number.isInteger(x.to)||x.from<0||x.to>1440||x.to<=x.from||
 x.minutes!==x.to-x.from||typeof x.teacherLabel!=='string'||!x.teacherLabel.trim()||x.teacherLabel.length>150||typeof x.teacher!=='string'||typeof x.manager!=='string'||x.teacher===x.manager||
 s?.length!==2||s[0].id!=='manager'||s[0].role!=='manager'||s[0].account!==x.manager||
 s[1].id!=='teacher'||s[1].role!=='teacher'||s[1].account!==x.teacher)fail(409,'Invalid partial incident');
 if(x.privacyMode==='approved-coded'&&(JSON.stringify(x.replyChoices)!==JSON.stringify(responseOptions)||JSON.stringify(x.decisionChoices?.accepted)!==JSON.stringify([decisionOptions[0]])||JSON.stringify(x.decisionChoices?.rejected)!==JSON.stringify(decisionOptions.slice(1))))fail(409,'Invalid coded incident choices');
 return x;
}
function attach(r,event,teacherLabel,schoolLabel){
 const n={...r,hodoorIncident:{schema:1,eventKey:event.key,sourceVersion:event.sourceVersion,type:event.type,day:event.day,from:event.from,to:event.to,minutes:event.minutes,teacher:r.slots[1].account,manager:r.slots[0].account,teacherLabel:String(teacherLabel||'معلم تجريبي').trim().slice(0,150)}};
 if(restricted()){
  if(!documents.validLabel(schoolLabel))fail(409,'Verified school label required');
  Object.assign(n.hodoorIncident,{privacyMode:'approved-coded',schoolLabel,replyChoices:[...responseOptions],decisionChoices:{accepted:[decisionOptions[0]],rejected:decisionOptions.slice(1)}});
 }
 shape(n);return n;
}
function guardSignature(a,r,slot,method){
 const x=shape(r);if(a.school!==r.school||!deployment.knownSchool(a.school)||!['remote','in-person'].includes(method)||slot.account!==a.id||slot.delegation||a.id!==(slot.role==='teacher'?x.teacher:x.manager))fail(403,'Personal signature required');
 return x;
}
function response(n,reply,attachments,validateText){
 const x=shape(n);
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
 if(!value||Array.isArray(value)||Object.keys(value).sort().join()!=='accepted,ink,reason'||typeof value.accepted!=='boolean'||!validInk(value.ink))fail(400,'Explicit accepted or rejected decision and director ink required');
 if(x.privacyMode==='approved-coded'&&(!decisionOptions.includes(value.reason)||value.accepted!==(value.reason===decisionOptions[0])))fail(400,'اختر سبب القرار دون تفاصيل شخصية');
 const reason=validateText(value.reason,'اكتب سبب القرار');if(reason.length>500)fail(400,'سبب القرار لا يتجاوز ٥٠٠ حرف');
 Object.assign(n.hodoorIncident,{excuseAccepted:value.accepted,reason,finalInk:JSON.parse(JSON.stringify(value.ink))});
}
function approved(r,{validInk,genuine}){
 try{const x=shape(r);return r.approval.by===x.manager&&r.slots.every(s=>genuine(s,r.school))&&typeof x.reply==='string'&&!!x.reply.trim()&&typeof x.excuseAccepted==='boolean'&&typeof x.reason==='string'&&!!x.reason.trim()&&validInk(x.finalInk)}catch{return false}
}
module.exports={shape,attach,guardSignature,response,decision,approved,label};
