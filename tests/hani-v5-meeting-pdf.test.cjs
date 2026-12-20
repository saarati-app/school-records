'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),p=require('../server-development/sequential-policy.cjs'),{meetingHtml}=require('../server-development/v5-meeting-pdf.cjs');
test('V5 meeting central signing rejects out-of-order and exports only approved Arabic body and signatures',()=>{
 const manager={id:'manager',school:'synthetic',role:'manager'},teacher={id:'teacher',school:'synthetic',role:'teacher'},other={id:'other',school:'synthetic',role:'teacher'};
 const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};
 let r=p.create(manager,'v5-meeting-'+'a'.repeat(64),'محضر اختبار <script>محتوى</script>',[{id:'one',role:'teacher',account:teacher.id},{id:'two',role:'manager',account:manager.id}]);
 assert.throws(()=>meetingHtml(r));assert.throws(()=>p.sign(manager,r,r.version,'two',ink));assert.throws(()=>p.sign(other,r,r.version,'one',ink));
 r=p.sign(teacher,r,r.version,'one',ink);r=p.sign(manager,r,r.version,'two',ink);r=p.approve(manager,r,r.version);
 const html=meetingHtml(r);assert.match(html,/محضر اختبار/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);assert.equal((html.match(/<svg /g)||[]).length,2);assert.match(html,/بصمة الاعتماد/);assert.throws(()=>meetingHtml({...r,body:'modified'}));
});
