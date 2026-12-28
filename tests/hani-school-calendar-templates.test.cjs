'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{draftFor}=require('../server-development/school-calendar.cjs');
test('every calendar type pre-populates a single editable official-style letter, with factual details and optional reference but no invented order',()=>{
 const cases=[['weather','تعليق الدراسة','أمطار غزيرة'],['official','إجازة رسمية','مناسبة رسمية (مثال)'],['extended','إجازة مطولة','يوم مطول تجريبي'],['water','انقطاع المياه','انقطاع المياه التجريبي'],['electricity','انقطاع الكهرباء','انقطاع الكهرباء التجريبي'],['maintenance','صيانة مبنى المدرسة','صيانة تجريبية لدورة المياه'],['other','حالة طارئة','سبب تجريبي آخر']];
 const catalog=[];
 for(const [kind,topic,reason] of cases){
  const event={kind,reason,from:'2027-01-07',to:'2027-01-08',nonworking:kind!=='maintenance',recipient:'جهة تجريبية',decisionReference:''},draft=draftFor(event,'مدرسة اختبار التقويم');
  assert.ok(draft.topic.includes(topic));assert.ok(draft.content.includes(reason)&&draft.content.includes(event.from)&&draft.content.includes(event.to));assert.match(draft.content,/لم يُدوّن رقم قرار/);assert.ok(!draft.content.includes('صدر قرار'));assert.equal(draft.recipient,'جهة تجريبية');
  const withRef=draftFor({...event,decisionReference:'مرجع الاختبار الفعلي'},'مدرسة اختبار التقويم');assert.match(withRef.content,/المرجع المدون: مرجع الاختبار الفعلي/);assert.ok(!withRef.content.includes('لم يُدوّن'));
  const minutes=draftFor(event,'مدرسة اختبار التقويم','minutes');assert.match(minutes.topic,/محضر إثبات حالة/);assert.match(minutes.content,/المعلمون المحددون/);
  catalog.push({kind,topic:draft.topic,example:reason,content:draft.content});
 }
 if(process.env.HANI_CALENDAR_PROOF_DIR)require('node:fs').writeFileSync(require('node:path').join(process.env.HANI_CALENDAR_PROOF_DIR,'template-catalog.json'),JSON.stringify(catalog,null,2));
 console.log('HANI_CALENDAR_READY_EDITABLE_7_TYPE_TEMPLATES_PASS');
});


test('multiple carried daily occurrences present one reminder without losing original dates, term and incident references',()=>{
 const {mergeCarried}=require('../server-development/clean-reminders.cjs'),event='event-fixture',a={id:'moved-1',reminderId:'daily-work',name:'عمل يومي',originalDue:'2027-01-06',originalAcademicYear:'1448',originalSemester:1,calendarEventId:event,route:{name:'meetings',params:{}},requiresReview:true},b={...a,id:'moved-2',originalDue:'2027-01-07'};
 const base=[{id:'daily-work',name:'عمل يومي',day:'2027-01-10',deliveryKey:'current-occurrence',route:{name:'meeting',params:{templateId:'15'}}}];assert.equal(mergeCarried(base,[a,b,a]).length,1);assert.deepEqual(base[0].originalOccurrences.map(x=>x.date),['2027-01-06','2027-01-07']);assert.equal(base[0].deliveryKey,'current-occurrence');assert.equal(base[0].nativeDue,true);assert.equal(base[0].requiresReview,true);assert.equal(base[0].route.name,'meetings');assert.equal(require('../server-development/clean-reminders.cjs').pushTarget(base).view,'reminders');
 const only=[];assert.equal(mergeCarried(only,[a,b]).length,1);assert.equal(only[0].originalOccurrences.length,2);
});

test('completed reminder matches original reviewed term and intra-term period, not unrelated approved document',()=>{
 const {completedOccurrence}=require('../server-development/school-calendar.cjs'),date='2027-01-07',scope={academicYear:'1448',semester:1,revision:2},record={id:'meeting1',academicScope:{academicYear:'1448',semester:1},cleanDocument:{kind:'meeting',date,fields:{templateId:15,period:0,roleName:'',committee:''}}},item={route:{name:'meeting',params:{templateId:'15',meetingPeriod:'1'}}},rule={target:item.route};
 assert.equal(completedOccurrence([record],item,date,scope,rule),true);assert.equal(completedOccurrence([record],item,date,{...scope,semester:2},rule),false);assert.equal(completedOccurrence([record],{route:{name:'meeting',params:{templateId:'15',meetingPeriod:'2'}}},date,scope,rule),false);
 const weekly={...record,id:'weekly1',cleanDocument:{kind:'weekly',date,fields:{teacher:'t1'}}},weeklyItem={route:{name:'weekly',params:{new:true,date}}};assert.equal(completedOccurrence([weekly],weeklyItem,date,scope,{target:{name:'weekly',params:{id:'weekly1'}}}),true);assert.equal(completedOccurrence([weekly],weeklyItem,date,scope,{target:{name:'weekly',params:{}}}),false);
});
