'use strict';
// Term report projection, intentionally read-only. The authenticated owner of
// the data must supply an actor from the existing session, not from browser JSON.
const core=require('./reconcile.cjs');
const typeLabel={absence:'غياب',late:'تأخر صباحي',early:'انصراف قبل نهاية الدوام',midday:'خروج أثناء الدوام',leave:'إجازة',unrecorded:'تحضير غير مكتمل'};
const sourceLabel={approved:'مقبول في حضوري',pending:'تحت الإجراء في حضوري',rejected:'مرفوض في حضوري'};
const decisionLabel={accepted:'عذر مقبول',rejected:'عذر غير مقبول',documented:'موثق'};
const portalLabel={'not-reported':'لم يحدد المعلم','reported':'أفاد المعلم بالرفع؛ ينتظر تحقق المدير','not-raised':'أفاد المعلم بعدم الرفع','verified':'تم التحقق من الرفع في بوابة التعلم','not-verified':'لم يثبت الرفع بعد المراجعة'};
function view(store,context,{actor,teacher,termFrom,termTo,financialYear,portalEvidence=[]}){
 if(!actor||!['manager','teacher'].includes(actor.role)||typeof teacher!=='string'||actor.role==='teacher'&&teacher!==actor.id)throw Object.assign(Error('Forbidden'),{status:403});
 const start=core.day(termFrom),end=core.day(termTo),year=String(financialYear);
 if(start>end||Date.parse(end)-Date.parse(start)>366*864e5||!/^20[0-9]{2}$/.test(year))throw Error('invalid term or financial year');
 const current=core.events(store,context).filter(e=>e.teacher===teacher),term=current.filter(e=>e.day>=start&&e.day<=end);
 const raw=new Map([...store.observations.values()].filter(r=>r.teacher===teacher).map(r=>[r.day,r]));
 const declarations=new Map(),revisions=new Map();
 for(const p of portalEvidence){if(p.teacher!==teacher)continue;const day=core.day(p.day);if(!Object.hasOwn(portalLabel,p.status))throw Error('invalid learning-portal state');
  if(['verified','not-verified'].includes(p.status)&&(typeof p.reviewedReference!=='string'||!p.reviewedReference.trim()))throw Error('verification reference required');
  if(declarations.has(day))throw Error('duplicate learning-portal declaration');declarations.set(day,p.status);revisions.set(day,Number.isSafeInteger(p.revision)?p.revision:0)
 }
 // A verified portal reference counts as evidence, without deciding the excuse.
 // Keep the raw observation and the prior review history untouched.
 for(let i=0;i<term.length;i++){
  const event=term[i];
  if(event.decisionDocumented){
   term[i]={...event,red:false,schoolReferences:[...(event.schoolReferences||[]),'مرجع قرار المدير']};
  }
  if(event.type==='absence'&&declarations.get(event.day)==='verified'){
   term[i]={...term[i],red:false,schoolReferences:[...(term[i].schoolReferences||[]),'بوابة التعلم'],state:'school-reference'};
  }
 }
 const rows=[],timeRows=[],group=new Map();
 const reviewText=e=>decisionLabel[e.managerDecision]||({missing:'لا يوجد مرجع',pending:'استئذان بانتظار الإجراء', 'source-reference':'يوجد مرجع؛ بانتظار مراجعة المدير','school-reference':'مرجع مدرسي','leave-type-review':'تصنيف الإجازة يحتاج مراجعة','unrecorded-review':'تحضير يحتاج مراجعة','calendar-conflict-or-legacy':'التقويم يحتاج مراجعة','remote-reference':'دوام عن بعد موثق','remote-evidence-needed':'الدوام عن بعد يحتاج توثيقًا','missing-schedule':'الجدول المعتمد غير متاح','incomplete-or-inconsistent-punches':'أوقات التحضير ناقصة أو متعارضة'}[e.state]||'بانتظار المراجعة');
 const hours=day=>({scheduled:context.schedule?.[day]||null,arrival:raw.get(day)?.arrival??null,departure:raw.get(day)?.departure??null});
 const project=e=>({id:e.key,...hours(e.day),نوع:e.manualObservation?'عدم التواجد أثناء الدوام (رصد المدير)':typeLabel[e.type]||'حالة للمراجعة',من:e.from??null,إلى:e.to??null,مدة:e.type==='absence'?null:e.minutes??null,مرجع:[...(e.schoolReferences||[]),...(e.sourceStatus||[]).map(x=>x.requestId)],نوع_الاستئذان:(e.sourceStatus||[]).map(x=>x.type),حالة_حضوري:(e.sourceStatus||[]).map(x=>sourceLabel[x.status]),تغطية_الاستئذان:e.permissionCoverage||null,قرار_المدير:decisionLabel[e.managerDecision]||'لم يعتمد',نتيجة:reviewText(e),red:e.red===true});
 for(const e of term){if(['absence','leave'].includes(e.type)||e.state?.startsWith('remote-')||e.state==='calendar-conflict-or-legacy'){
   rows.push({day:e.day,rawStatus:raw.get(e.day)?.sourceLabel||({absent:'غياب',present:'تحضير مكتمل',leave:'إجازة',unrecorded:'تحضير غير مكتمل'}[raw.get(e.day)?.state])||'حسب حضوري',learningPortal:portalLabel[declarations.get(e.day)||'not-reported'],learningPortalState:declarations.get(e.day)||'not-reported',learningPortalRevision:revisions.get(e.day)||0,...project(e)});
  }else{if(!group.has(e.day))group.set(e.day,[]);group.get(e.day).push(project(e));}}
 // A request is a source entry, not evidence of a completed exit. Display all
 // in-range requests in the same daily report without manufacturing a timed
 // incident or counting the requested duration as attendance loss.
 for(const p of store.permissions.values()){
  if(p.teacher!==teacher||p.day<start||p.day>end||[5,6].includes(new Date(p.day+'T12:00:00Z').getUTCDay())||['official','extended'].includes(context.calendar?.[p.day]))continue;
  if(!group.has(p.day))group.set(p.day,[]);
  group.get(p.day).push({ ...hours(p.day),id:'permission-'+p.requestId+'-'+p.day,نوع:'طلب استئذان (حضوري)',من:p.from,إلى:p.to,مدة:null,مدة_الطلب:p.scope?null:p.to-p.from,...(p.scope?{نطاق_الطلب:{from:p.originFromDay,to:p.originToDay,fromClock:p.originFromClock,toClock:p.originToClock}}:{}),مرجع:[p.requestId],نوع_الاستئذان:[p.type],حالة_حضوري:[sourceLabel[p.status]],قرار_المدير:'لا يستنتج من الطلب',نتيجة:p.scope?'طلب بلا مدة يومية مؤكدة؛ نطاق '+p.originFromDay+' إلى '+p.originToDay+'، يلزم توثيق مستقل':'طلب وارد من حضوري؛ المدة الفعلية تعتمد على إثبات مستقل',red:false});
 }
 for(const [day,incidents] of group)timeRows.push({day,red:incidents.some(i=>i.red),incidents});
 const counts={absenceDays:new Set(term.filter(e=>e.type==='absence').map(e=>e.day)).size,unreferencedAbsenceDays:new Set(term.filter(e=>e.type==='absence'&&e.red).map(e=>e.day)).size,acceptedMinutes:term.filter(e=>e.type!=='absence'&&e.managerDecision==='accepted').reduce((n,e)=>n+core.decisionMinutes(e),0),rejectedMinutes:term.filter(e=>e.type!=='absence'&&e.managerDecision==='rejected').reduce((n,e)=>n+core.decisionMinutes(e),0)};
 const finance=core.summarize(current,teacher,year);
 return {teacher,term:{from:start,to:end},counts,absenceReport:rows.sort((a,b)=>a.day.localeCompare(b.day)),timeReport:timeRows.sort((a,b)=>a.day.localeCompare(b.day)),financial:{year,reviewedUnacceptedMinutes:finance.rejectedMinutes,informationalDraftStages:finance.informationalDraftStages},note:'القرار النهائي والاعتماد للجهة المختصة؛ هذه مسودات مراجعة فقط ولا تنفذ حسمًا أو إرسالًا آليًا.'}
}
// Both task lists consume the same evidence projection as the visible report.
function pendingIncidents(events,report){
 const missing=new Set([...report.absenceReport,...report.timeReport.flatMap(row=>row.incidents)]
  .filter(row=>row.red).map(row=>row.id));
 return events.filter(e=>e.needsReview&&e.teacher===report.teacher&&(missing.has(e.key)||['late','early','midday'].includes(e.type)&&e.day>=report.term.from&&e.day<=report.term.to));
}
module.exports={view,pendingIncidents};
