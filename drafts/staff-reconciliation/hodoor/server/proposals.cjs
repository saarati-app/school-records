'use strict';
const {createHash}=require('node:crypto');
const names={absence:'غياب',late:'تأخر صباحي',early:'خروج قبل نهاية الدوام',midday:'خروج أثناء الدوام','permission-checkout':'استيضاح عن استئذان دون تسجيل الانصراف'};
const ar=value=>String(value).replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
const clock=n=>ar(Math.floor(n/60)+':'+String(n%60).padStart(2,'0'));
// Accept only a documented, precisely bounded incident; never infer an actual exit
// or excuse from an unapproved/partially covering request.
function canAcceptDocumented(e){
 if(!e||!['late','early','midday'].includes(e.type)||!e.needsReview||!Number.isInteger(e.minutes)||e.minutes<=0)return false;
 if(e.schoolReferences?.length)return true;
 const spans=(e.sourceStatus||[]).filter(p=>p.status==='approved'&&!p.scope&&Number.isInteger(p.from)&&Number.isInteger(p.to)).map(p=>[Math.max(e.from,p.from),Math.min(e.to,p.to)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
 let end=e.from;for(const [a,b] of spans){if(a>end)return false;end=Math.max(end,b)}return end>=e.to;
}
// Generate candidate data in memory only. No write, signature, issue or payroll API.
function propose(actor,teacher,events,term){
 if(actor.role!=='manager'||!require('./deployment-scope.cjs').knownSchool(actor.school)||teacher.school!==actor.school||teacher.role!=='teacher')throw Error('Scoped manager and same school teacher required');
 const drafts=new Map();
 for(const e of events){
  if(e.teacher!==teacher.id||!Object.hasOwn(names,e.type)||!e.needsReview||!e.sourceVersion||e.day<term.from||e.day>term.to)continue;
  const id='hodoor-'+createHash('sha256').update(JSON.stringify([actor.school,e.key])).digest('hex');
  if(drafts.has(id)&&drafts.get(id).version!==e.sourceVersion)throw Error('Conflicting evidence');
  const slots=[{id:'manager',role:'manager',account:actor.id},...(e.type==='permission-checkout'&&e.subtype!=='end-of-day'?[{id:'teacher-checkout',role:'teacher',account:teacher.id}]:[]),{id:'teacher',role:'teacher',account:teacher.id}];
  const detail=e.type==='absence'?'':' من '+clock(e.from)+' إلى '+clock(e.to);
  const body=e.manualObservation?'مساءلة عدم التواجد أثناء الدوام: تم رصد عدم تواجدك فعليًا بتاريخ '+ar(e.day)+detail+' وفق ملاحظة المدير. نأمل الإفادة عن الواقعة. '+(e.permissionCoverage.matchedMinutes?'توجد تغطية استئذان جزئية بقدر '+ar(e.permissionCoverage.matchedMinutes)+' دقيقة؛ الباقي يحتاج مراجعة.':'لم يثبت وجود استئذان معتمد يغطي الوقت المرصود.')+' لا يُحتسب أي هدر قبل قرار المدير.':e.type==='permission-checkout'?'قدمت استئذانًا للفترة من '+clock(e.from)+' إلى '+clock(e.to)+' بتاريخ '+ar(e.day)+'، ولوحظ عدم تسجيل الانصراف حتى نهاية الدوام. '+(e.subtype==='end-of-day'?'الاستئذان يمتد إلى نهاية الدوام المعتمد ('+clock(e.scheduledEnd)+'). نأمل الإفادة بسبب عدم تسجيل الانصراف (مشكلة في الجوال/تعطل حضوري/نسيان/أخرى).':'نأمل الإفادة بوقت خروجك وعودتك الفعلي وسبب عدم تسجيل الانصراف (مشكلة في الجوال/تعطل حضوري/نسيان/أخرى).')+' هذا استيضاح ولا يثبت وقوع خروج أو مدة هدر.':'طلب إفادة عن '+names[e.type]+' بتاريخ '+ar(e.day)+detail;
  // V5's final classification is absence-specific. Never turn a partial incident into a full-day absence.
  const policy=require('../../../../server-development/sequential-policy.cjs');
  const record=e.type==='absence'?policy.create(actor,id,body,slots,null,null,
    {schema:1,teacher:teacher.id,teacherName:teacher.label,from:e.day,to:e.day}):require('./incident-contract.cjs').attach(policy.create(actor,id,body,slots),e,teacher.label,teacher.schoolLabel);
  drafts.set(id,{id,version:e.sourceVersion,body,record,day:e.day,needsTimeContract:false,partial:e.type!=='absence',canAcceptDocumented:canAcceptDocumented(e),...(e.type==='permission-checkout'?{clarification:true}:{})});
 }
 return [...drafts.values()];
}
module.exports={propose,canAcceptDocumented};
