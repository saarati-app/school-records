'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {normalize,assess}=require('../server-development/project-task-evidence.cjs');
const sha='a'.repeat(40), other='b'.repeat(40);
const row={id:'account-recovery',label:'استعادة الحساب',agent:'ChatGPT',kind:'feature',commit:sha,test:1,release:sha,deployment:2,external:3};
const live={intent:'synthetic-staging-release-verified',exact_live_release:sha,deployment_run:2,external_verification_run:3};
const ok={id:1,commit:sha,status:'completed',conclusion:'success'};
const evidence={1:ok,2:{...ok,id:2,commit:other},3:{...ok,id:3,commit:other}};
test('separate verified GitHub test and exact current hosted release',()=>{
 const items=normalize({version:1,tasks:[row]});
 const result=assess(items,evidence,live)[0];
 assert.deepEqual([result.github,result.tested,result.server,result.school],['verified','verified','verified','not-applicable']);
 assert.equal(assess(items,evidence,{...live,exact_live_release:other})[0].server,'recorded');
 assert.equal(assess(items,{...evidence,3:null},live)[0].server,'recorded');
 assert.equal(assess(items,{...evidence,1:{...ok,commit:other}},live)[0].tested,'recorded');
});
test('unknown stays unknown, no implicit record completion or fabricated zero',()=>{
 const t=normalize({version:1,tasks:[{id:'records-pending',label:'رفع السجلات',agent:'unassigned',kind:'school-record'}]});
 assert.deepEqual(Object.values(assess(t,{},live)[0]).slice(-4),['unknown','unknown','unknown','unknown']);
});
test('refuse unknown schema, duplicates, suspicious labels, unmatched release and oversize',()=>{
 for(const v of [{version:0,tasks:[row]},{version:1,tasks:[row,row]},{version:1,tasks:[{...row,label:'password: hidden'}]},{version:1,tasks:[{...row,release:other}]},{version:1,tasks:Array(51).fill(row)}])assert.equal(normalize(v),null);
});

test('unrelated successful runs, duplicate proof, and unknown state cannot verify delivery',()=>{
 const make=(item)=>normalize({version:1,tasks:[item]});
 const runs={...evidence,4:{...ok,id:4},5:{...ok,id:5}};
 for(const item of [{...row,deployment:4,external:5},{...row,deployment:3,external:2},{...row,external:2},{...row,test:3}])
  assert.equal(assess(make(item),runs,live)[0].server,'recorded');
 assert.equal(assess(make(row),runs,{...live,intent:'draft'})[0].server,'recorded');
 assert.equal(assess(make(row),{...runs,2:{...runs[2],id:9}},live)[0].server,'recorded');
 assert.equal(assess(make(row),{...runs,1:{...runs[1],status:'unknown'}},live)[0].tested,'unknown');
});
