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
