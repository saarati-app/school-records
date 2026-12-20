'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {normalize,assess}=require('../server-development/project-task-evidence.cjs');
const sha='a'.repeat(40), other='b'.repeat(40);
const row={id:'account-recovery',label:'استعادة الحساب',agent:'ChatGPT',kind:'feature',commit:sha,test:1,release:sha,deployment:2,external:3};
const ok={commit:sha,status:'completed',conclusion:'success'};
const evidence={1:ok,2:{...ok,commit:other},3:{...ok,commit:other}};
test('separate verified GitHub test and exact current hosted release',()=>{
 const items=normalize({version:1,tasks:[row]});
 const result=assess(items,evidence,sha)[0];
 assert.deepEqual([result.github,result.tested,result.server,result.school],['verified','verified','verified','not-applicable']);
 assert.equal(assess(items,evidence,other)[0].server,'recorded');
 assert.equal(assess(items,{...evidence,3:null},sha)[0].server,'recorded');
 assert.equal(assess(items,{...evidence,1:{...ok,commit:other}},sha)[0].tested,'recorded');
});
test('unknown stays unknown, no implicit record completion or fabricated zero',()=>{
 const t=normalize({version:1,tasks:[{id:'records-pending',label:'رفع السجلات',agent:'unassigned',kind:'school-record'}]});
 assert.deepEqual(Object.values(assess(t,{},sha)[0]).slice(-4),['unknown','unknown','unknown','unknown']);
});
test('refuse unknown schema, duplicates, suspicious labels, unmatched release and oversize',()=>{
 for(const v of [{version:0,tasks:[row]},{version:1,tasks:[row,row]},{version:1,tasks:[{...row,label:'password: hidden'}]},{version:1,tasks:[{...row,release:other}]},{version:1,tasks:Array(51).fill(row)}])assert.equal(normalize(v),null);
});
