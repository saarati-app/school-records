'use strict';
const {createHash}=require('node:crypto');
const names={absence:'غياب',late:'تأخر صباحي',early:'خروج قبل نهاية الدوام',midday:'خروج أثناء الدوام'};
const ar=value=>String(value).replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
const clock=n=>ar(Math.floor(n/60)+':'+String(n%60).padStart(2,'0'));
// Generate candidate data in memory only. No write, signature, issue or payroll API.
function propose(actor,teacher,events,term){
 if(actor.role!=='manager'||actor.school!=='hani-acceptance-synthetic'||teacher.school!==actor.school||teacher.role!=='teacher')throw Error('Synthetic manager and same school teacher required');
 const drafts=new Map();
 for(const e of events){
  if(e.teacher!==teacher.id||!Object.hasOwn(names,e.type)||!e.needsReview||!e.sourceVersion||e.day<term.from||e.day>term.to)continue;
  const id='hodoor-'+createHash('sha256').update(JSON.stringify([actor.school,e.key])).digest('hex');
  if(drafts.has(id)&&drafts.get(id).version!==e.sourceVersion)throw Error('Conflicting evidence');
  const slots=[{id:'manager',role:'manager',account:actor.id},{id:'teacher',role:'teacher',account:teacher.id}];
  const detail=e.type==='absence'?'':' من '+clock(e.from)+' إلى '+clock(e.to);
  const body='طلب إفادة عن '+names[e.type]+' بتاريخ '+ar(e.day)+detail;
  // V5's final classification is absence-specific. Never turn a partial incident into a full-day absence.
  const policy=require('../../../../server-development/sequential-policy.cjs');
  const record=e.type==='absence'?policy.create(actor,id,body,slots,null,null,
    {schema:1,teacher:teacher.id,teacherName:teacher.label,from:e.day,to:e.day}):require('./incident-contract.cjs').attach(policy.create(actor,id,body,slots),e,teacher.label);
  drafts.set(id,{id,version:e.sourceVersion,body,record,needsTimeContract:false,partial:e.type!=='absence'});
 }
 return [...drafts.values()];
}
module.exports={propose};
