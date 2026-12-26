'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{plan}=require('../server-development/waiting-planner.cjs');
const date='2026-12-16',staff=['abs','abs2','free','full','busy','m'].map(id=>({id,role:id==='m'?'manager':'teacher'}));
const p=(teacher,start=480,end=525,period=1)=>({teacher,start,end,period,subject:'Math'});
const row=(grade,slots)=>({date,state:{profile:{grade,section:'A'},slots}});
const weekly=Array.from({length:4},(_,i)=>({date:'2026-12-'+(13+i),periods:Array.from({length:6},(_,j)=>p('full',j*45,j*45+45,j+1))}));
test('excludes absence and busy staff and 24-period teacher; groups double classes',()=>{const r=plan({staff,absent:['abs','abs2'],states:[row(1,[p('abs')]),row(2,[p('abs')]),row(3,[p('busy')]),row(4,[p('abs2')])],weekly,manager:'m',date});assert.equal(r.jobs.length,2);assert.equal(r.jobs[0].cover,'free');assert.equal(r.jobs[0].classes.length,2);assert.equal(r.jobs[1].cover,'m');assert.equal(r.unassigned.length,0)});
test('never assigns busy manager or absent teacher; reports unresolved',()=>{const r=plan({staff,absent:['abs','abs2'],states:[row(1,[p('abs')]),row(2,[p('busy')]),row(3,[p('free')]),row(4,[p('m')])],weekly,manager:'m',date});assert.equal(r.jobs.length,0);assert.equal(r.unassigned.length,1)});

test('canonical timetable occupies teachers and director even without prepared students',()=>{
 const noStudents=[...weekly,{date,periods:[p('busy'),p('free'),p('m')]}];
 const r=plan({staff,absent:['abs','abs2'],states:[row(1,[p('abs')]),row(2,[p('abs2')])],weekly:noStudents,manager:'m',date});
 assert.equal(r.jobs.length,0);assert.equal(r.unassigned.length,2);
});
test('no eighth period signature draft can be created from unsupported legacy slot',()=>{
 const r=plan({staff,absent:['abs'],states:[row(1,[p('abs',480,525,8)])],weekly,manager:'m',date});assert.equal(r.jobs.length,0);assert.equal(r.unassigned[0].reason,'unsupported-period');
});
test('joint waiting reports combine exact reference and class labels without merging distinct assignments',()=>{
 const {groupAssignments,waitingHtml}=require('../server-development/v5-staff-waiting-report.cjs');
 const base={date,reference:'auto:shared',original:'abs',cover:'free',period:1,start:480,end:525,subject:'Math'};
 const one={...base,grade:1,section:'A',draft:{id:'doc-1',shortRef:'R-001',approved:true,signed:2,total:2}};
 const two={...base,grade:2,section:'B',draft:{id:'doc-2',shortRef:'R-002',approved:false,signed:1,total:2}};
 const groups=groupAssignments([one,two,one]);
 assert.equal(groups.length,1);assert.equal(groups[0].classes.length,2);
 for(const distinct of [{...two,reference:'auto:other'},{...two,subject:'Science'},{...two,cover:'m'},{...two,start:481},{...two,date:'2026-12-17'}])assert.equal(groupAssignments([one,distinct]).length,2);
 for(const daily of [true,false]){const html=waitingHtml({day:date,from:date,to:date,rows:[one,two],daily});assert.match(html,/عدد الحصص المسجلة: 1/);assert.ok(html.includes('1 / A</span> + <span class="class-label">2 / B'));assert.ok(html.includes('1 / A: معتمدة'));assert.ok(html.includes('2 / B: التوقيعات 1/2'));assert.ok(html.includes('R-001'));assert.ok(html.includes('R-002'));}
});

test('long opaque references use collision-safe authentic suffixes; real transaction numbers stay full',()=>{
 const {compactReferences,waitingHtml}=require('../server-development/v5-staff-waiting-report.cjs');
 const sameSuffix='0123456789ab',a='waiting-'+'1'.repeat(50)+'7'+sameSuffix,b='waiting-'+'2'.repeat(50)+'8'+sameSuffix;
 const refs=compactReferences([a,b,'2027-000001']);
 assert.notEqual(refs.get(a),refs.get(b));for(const id of [a,b]){assert.ok(refs.get(id).startsWith('…'));assert.ok(id.endsWith(refs.get(id).slice(1)));}
 assert.equal(refs.get('2027-000001'),'2027-000001');
 const original='dot-staff-'+('a'.repeat(45))+'-t1',cover='dot-staff-'+('b'.repeat(45))+'-cover';
 const rows=[{date,reference:'auto:joint',original,cover,period:1,start:480,end:525,subject:'Math',grade:1,section:'A',draft:{id:a,shortRef:a,approved:true,signed:2,total:2}},{date,reference:'auto:joint',original,cover,period:1,start:480,end:525,subject:'Math',grade:2,section:'B',draft:{id:b,shortRef:b,approved:false,signed:1,total:2}}];
 const html=waitingHtml({day:date,from:date,to:date,rows,daily:true});
 assert.ok(!html.includes(refs.get(a)));assert.ok(!html.includes(refs.get(b)));assert.ok(!html.includes(a));assert.ok(!html.includes(b));assert.ok(!html.includes(original));assert.ok(!html.includes(cover));assert.ok(!html.includes('اختصار فريد للمرجع داخل هذا الكشف'));
});

 test('balance waiting using current weekly load, never overload or use manager when a teacher is free',()=>{const staff=['abs','low','mid','full','m'].map(id=>({id,role:id==='m'?'manager':'teacher'})),week=[];for(const [teacher,n] of [['low',12],['mid',13],['full',24]])for(let i=0;i<n;i++)week.push({date:'2026-12-'+String(13+Math.floor(i/6)).padStart(2,'0'),periods:[p(teacher,60+(i%6)*45,105+(i%6)*45,(i%6)+1)]});const periods=Array.from({length:4},(_,i)=>p('abs',480+i*45,525+i*45,i+1));const result=plan({staff,absent:['abs'],states:[row(1,periods)],weekly:week,manager:'m',date});assert.equal(result.jobs.length,4);assert.equal(result.jobs[0].cover,'low');assert.ok(result.jobs.every(j=>['low','mid'].includes(j.cover)));const a=12+result.jobs.filter(j=>j.cover==='low').length,b=13+result.jobs.filter(j=>j.cover==='mid').length;assert.ok(Math.abs(a-b)<=1);});
