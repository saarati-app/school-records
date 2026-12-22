'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{merge,equivalent}=require('../v5-original/raw-central-sync-model.js');
const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',staff:[],events:[],serial:1};
test('fresh raw V5 hydrates server-only timetable and awarded teacher data without replacing central payload',()=>{
 const server={...seed,school:'مدرسة اختبار',staff:[{id:'a',name:'معلم اصطناعي',subjects:['رياضيات']}],v5TimetableReference:{version:1}};
 const result=merge(null,seed,server);assert.deepEqual(result.conflicts,[]);assert.equal(result.payload.school,server.school);assert.ok(equivalent(result.payload,server));
});
test('Windows teacher roster enriches minimal linked ID and adds new IDs; existing server timetable preserved',()=>{
 const server={...seed,staff:[{id:'a',name:'معلم اصطناعي'}],v5TimetableReference:{version:1}};
 const local={...seed,staff:[{id:'a',name:'معلم اصطناعي',subjects:['رياضيات']},{id:'b',name:'معلم اختبار ثان',subjects:['علوم']}]};
 const r=merge(null,local,server);assert.deepEqual(r.conflicts,[]);assert.deepEqual(r.payload.staff.map(x=>[x.id,x.subjects]),[['a',['رياضيات']],['b',['علوم']]]);assert.equal(r.payload.v5TimetableReference.version,1);
 assert.equal(local.staff.length,2);assert.equal(server.staff.length,1);
});
test('three way merges disjoint changes while refusing conflicting updates and duplicate identities',()=>{
 const base={...seed,staff:[{id:'a',name:'معلم اختبار',subjects:['علوم'],phone:'1'}]};
 const local={...base,staff:[{...base.staff[0],subjects:['رياضيات']}]};
 const remote={...base,staff:[{...base.staff[0],phone:'2'}],v5ApprovedTimetableReference:{version:2}};
 const merged=merge(base,local,remote);assert.deepEqual(merged.conflicts,[]);assert.equal(merged.payload.staff[0].phone,'2');assert.deepEqual(merged.payload.staff[0].subjects,['رياضيات']);
 const conflicting=merge(base,local,{...base,staff:[{...base.staff[0],subjects:['لغتي']}]});assert.equal(conflicting.payload,null);assert.ok(conflicting.conflicts.length);
 const dup=merge(null,{...seed,staff:[{id:'x',name:'نفس المعلم'}]},{...seed,staff:[{id:'y',name:'نفس المعلم'}]});assert.equal(dup.payload,null);assert.ok(dup.conflicts.includes('staff.identity'));
});
test('deletion propagates only if other copy untouched; concurrent same record update is preserved for review',()=>{
 const base={...seed,events:[{id:'event',note:'one'}]},local={...base,events:[]},remote=structuredClone(base);
 assert.deepEqual(merge(base,local,remote).payload.events,[]);
 const r=merge(base,local,{...base,events:[{id:'event',note:'two'}]});assert.equal(r.payload,null);
});
