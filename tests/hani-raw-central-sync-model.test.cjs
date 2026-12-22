'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{merge,partialRosterMerge,equivalent}=require('../v5-original/raw-central-sync-model.js');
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

test('partial roster sync brings four teachers to both devices while preserving unrelated conflicting data',()=>{
 const base={...seed,school:'fixture',staff:[{id:'a',name:'First'},{id:'b',name:'Second'}]},local={...base,school:'Windows copy',staff:[...base.staff,{id:'c',name:'Third'},{id:'d',name:'Fourth'}]},remote={...base,school:'iPad copy'};
 assert.ok(merge(base,local,remote).conflicts.length);
 const p=partialRosterMerge(base,local,remote);
 assert.equal(p.changed,true);assert.equal(p.local.school,'Windows copy');assert.equal(p.remote.school,'iPad copy');assert.equal(p.remote.staff.length,4);assert.equal(remote.staff.length,2);
 const b={...base,staff:p.rosterBase};assert.equal(merge(b,p.local,p.remote).payload,null);
 const deleted={...p.remote,staff:p.remote.staff.filter(x=>x.id!=='d')};
 assert.equal(partialRosterMerge(b,p.local,deleted,p.rosterBase).changed,false);
});
test('duplicate names and civil IDs never propagate, unrelated additions still do',()=>{
 const local={...seed,staff:[{id:'a',name:'Same  Name'},{id:'c',name:'Civil local',civilId:'١٢٣٤'},{id:'safe',name:'Independent'}]};
 const remote={...seed,staff:[{id:'b',name:'Same Name'},{id:'d',name:'Civil remote',civilId:'1234'}]};
 const p=partialRosterMerge(null,local,remote);
 assert.deepEqual(p.remote.staff.map(x=>x.id),['b','d','safe']);assert.equal(p.local.staff.length,3);
 assert.ok(merge(null,p.local,p.remote,p.rosterBase).conflicts.length);
});
test('first-contact partial roster baseline never resurrects a subsequently deleted teacher',()=>{
 const local={...seed,school:'Local',staff:[{id:'a',name:'Teacher A'}]},remote={...seed,school:'Remote'};
 const p=partialRosterMerge(null,local,remote);const removed={...p.remote,staff:[]};
 assert.equal(partialRosterMerge(null,p.local,removed,p.rosterBase).changed,false);
 const recovered=merge(null,{...p.local,school:'Same'}, {...removed,school:'Same'}, p.rosterBase);
 assert.deepEqual(recovered.conflicts,[]);assert.equal(recovered.payload.staff.length,0);
});
