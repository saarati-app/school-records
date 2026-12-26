'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),p=require('../server-development/sequential-policy.cjs'),{meetingHtml}=require('../server-development/v5-meeting-pdf.cjs');
const body=text=>[require('../hani-v6-catalog.json').find(c=>c.id==='t12').title,'المدرسة: مدرسة اختبار','رئيس الاجتماع: مدير اختبار','التاريخ: 2026-12-20','رقم الاجتماع: 1','الفصل والفترة: الأول / الأولى','المكان: الإدارة','الوقت: 08:00','جدول الأعمال:\n'+text,'التوصيات المقترحة:\nتوصية اختبار','القرارات المعتمدة:\nقرار اختبار','موعد الاجتماع القادم: —','الحاضرون:\nمعلم اختبار — معلم'].join('\n');
test('V5 meeting central signing rejects out-of-order and exports only approved Arabic body and signatures',()=>{
 const manager={id:'manager',school:'synthetic',role:'manager'},teacher={id:'teacher',school:'synthetic',role:'teacher'},other={id:'other',school:'synthetic',role:'teacher'};
 const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};
 let r=p.create(manager,'v5-meeting-'+'a'.repeat(64),body('محضر اختبار <script>محتوى</script>'),[{id:'one',role:'teacher',account:teacher.id},{id:'two',role:'manager',account:manager.id}]);
 assert.throws(()=>meetingHtml(r));assert.throws(()=>p.sign(manager,r,r.version,'two',ink));assert.throws(()=>p.sign(other,r,r.version,'one',ink));
 r=p.sign(teacher,r,r.version,'one',ink);r=p.sign(manager,r,r.version,'two',ink);r=p.approve(manager,r,r.version);
 const html=meetingHtml(r);assert.match(html,/08:00/);assert.doesNotMatch(html,/class="sign-date">[^<]*(?:<[^>]*>[^<]*)*? · /);assert.match(html,/محضر اختبار/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);assert.equal((html.match(/<svg /g)||[]).length,2);assert.doesNotMatch(html,/بصمة الاعتماد|SHA256|نسخة تجريبية/);assert.throws(()=>meetingHtml({...r,body:'modified'}));
});

test('approved meeting exports a real Arabic PDF through existing renderer',{skip:!process.env.HANI_MEETING_REAL_PDF,timeout:15000},async()=>{
 const manager={id:'manager',school:'synthetic',role:'manager'},teacher={id:'teacher',school:'synthetic',role:'teacher'},ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};
 let r=p.create(manager,'v5-meeting-'+'b'.repeat(64),body('محضر اجتماع اصطناعي — قرار مسجل'),[{id:'one',role:'teacher',account:teacher.id},{id:'two',role:'manager',account:manager.id}]);
 r=p.sign(teacher,r,r.version,'one',ink);r=p.sign(manager,r,r.version,'two',ink);r=p.approve(manager,r,r.version);
 const bytes=await require('../server-development/sequential-pdf.cjs').exportApproved(r);assert.equal(bytes.subarray(0,5).toString(),'%PDF-');const doc=await require('pdf-lib').PDFDocument.load(bytes);assert.ok(doc.getPageCount()>=1);assert.ok(bytes.length>1000);
});

test('accountability draft PDF is the actual Ministry form, never a fabricated approval', {timeout:30000}, async()=>{
 const p=require('../server-development/sequential-policy.cjs'),pdf=require('../server-development/accountability-pdf.cjs');
 const m={id:'director',school:'synthetic',role:'manager'},t={id:'teacher',school:'synthetic',role:'teacher'};
 let r=p.create(m,'synthetic-accountability','مساءلة غياب',[{id:'manager',role:'manager',account:m.id},{id:'teacher',role:'teacher',account:t.id}],null,null,{schema:1,teacher:t.id,from:'2026-12-20',to:'2026-12-21',managerName:'مدير اختبار',teacherName:'معلم اختبار'});
 let html=pdf.formHtml(r,{preview:true});assert.match(html,/معلم اختبار/);assert.match(html,/معاينة قبل الاعتماد/);assert.equal((html.match(/class="sign-ink">—<\/div>/g)||[]).length,3);assert.equal((html.match(/<svg/g)||[]).length,0);assert.doesNotMatch(html,/بصمة الاعتماد/);assert.throws(()=>pdf.formHtml(r),/Incomplete approved/);
 const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};r=p.sign(m,r,r.version,'manager',ink);
 html=pdf.formHtml(r,{preview:true});assert.match(html,/<svg/);assert.match(html,/معاينة قبل الاعتماد/);assert.equal((html.match(/class="sign-ink">—<\/div>/g)||[]).length,2);assert.equal((html.match(/<svg/g)||[]).length,1);assert.equal(r.approval,null);assert.equal(r.slots[1].ink,null);
 if(process.env.HANI_MEETING_REAL_PDF){const bytes=await pdf.renderHtml(html);assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.ok(bytes.length>1000);}
});


test('official signature captions show Riyadh date only, without the signature clock',()=>{
 const {htmlTimestamp,htmlDate}=require('../server-development/v5-meeting-date.cjs');
 const source='2026-12-20T22:46:12.000Z';
 assert.equal(htmlTimestamp(source),htmlDate('2026-12-21'));
 assert.match(htmlTimestamp(source),/هـ .* م/);assert.doesNotMatch(htmlTimestamp(source),/[:·]/);
});
