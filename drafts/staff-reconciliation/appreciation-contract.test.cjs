'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{plan}=require('../../server-development/appreciation-contract.cjs');
const manager={id:'sandbox-m',school:'scratch-synthetic',role:'manager',active:true};
const teacher={id:'sandbox-t',school:manager.school,role:'teacher',active:true,displayName:'المعلم التجريبي'};
const student={id:'sandbox-s',school:manager.school,role:'student',active:true,displayName:'الطالب التجريبي'};
const draft=(recipient,template='effort',extras={})=>({recipient,template,date:'2026-12-16',...extras});
test('both recipients use trusted roster names; only the issuing manager may sign',()=>{
 for(const x of [teacher,student]){const r=plan(manager,x,draft(x.id,'effort',{displayName:'لا يستخدم'}));assert.equal(r.name,x.displayName);assert.deepEqual(r.slots,[{id:'issuer',account:manager.id,role:'manager'}]);}
});
test('custom copy and role-specific templates; saved copy not supplied by arbitrary client HTML',()=>{
 assert.match(plan(manager,teacher,draft(teacher.id,'initiative')).text,/المهنية/);
 assert.match(plan(manager,student,draft(student.id,'activity')).text,/الأنشطة/);
 assert.throws(()=>plan(manager,teacher,draft(teacher.id,'activity')),e=>e.status===400);
 assert.equal(plan(manager,student,draft(student.id,'custom',{text:'  على المشاركة  '})).text,'على المشاركة');
 assert.throws(()=>plan(manager,student,draft(student.id,'effort',{text:'غير مسموح'})),e=>e.status===400);
});
test('wrong school, inactive actors/recipients and arbitrary identity changes are rejected',()=>{
 assert.throws(()=>plan({...manager,role:'teacher'},student,draft(student.id)),e=>e.status===403);
 assert.throws(()=>plan(manager,{...student,school:'another-synthetic'},draft(student.id)),e=>e.status===404);
 assert.throws(()=>plan(manager,{...student,active:false},draft(student.id)),e=>e.status===404);
 assert.throws(()=>plan(manager,student,draft(teacher.id)),e=>e.status===400);
});
test('rejects bad date, unexpected template, bidi controls and oversized content',()=>{
 for(const input of [draft(student.id,'effort',{date:'2026-02-29'}),draft(student.id,'constructor'),draft(student.id,'custom',{text:'x\u202E'}),draft(student.id,'custom',{text:'x'.repeat(401)})])assert.throws(()=>plan(manager,student,input),e=>e.status===400);
});
test('shared signing lifecycle locks certificate content, requires issuer, renders only approved vector',()=>{
 const policy=require('../../server-development/sequential-policy.cjs'),renderer=require('../../server-development/appreciation-preview.cjs');
 const id='sandbox-cert',ink={version:1,strokes:[{width:.035,points:[[.1,.2],[.8,.7]]}]};
 const doc=policy.createAppreciation(manager,id,teacher,draft(teacher.id));
 assert.throws(()=>renderer.approvedHtml(doc));
 assert.throws(()=>policy.delegate(manager,doc,doc.version,'issuer','manager-2','request'),e=>e.status===403);
 assert.throws(()=>policy.sign(teacher,doc,doc.version,'issuer',ink),e=>e.status===403);
 assert.throws(()=>policy.edit(manager,doc,doc.version,'another body'),e=>e.status===409);
 const signed=policy.sign(manager,doc,doc.version,'issuer',ink);
 assert.throws(()=>policy.approve({...manager,id:'manager-2'},signed,signed.version),e=>e.status===403);
 const approved=policy.approve(manager,signed,signed.version);
 assert.ok(policy.verify(approved));
 const html=renderer.approvedHtml(approved);
 assert.match(html,/<polyline points/);assert.match(html,/1448-07-07/);assert.match(html,/غير صالحة للإرسال الرسمي/);
 const next=policy.reopen(manager,approved,approved.version,'تجربة الاستعادة');assert.equal(next.approval,null);
 assert.ok(policy.verify(next.history[0].snapshot));
});
