'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const core=require('../server/reconcile.cjs'), {view}=require('../server/reports.cjs');
const day='2027-01-31', teacher='demo', ctx={schedule:{[day]:{from:'06:45',to:'11:33'}}};
const opts={teacher,actor:{role:'teacher',id:teacher},termFrom:day,termTo:day,financialYear:'2027'};
const absent={teacher,day,state:'absent'};
for(const decision of ['accepted','rejected']) test('review does not replace reference: '+decision,()=>{
 const store=core.ingest(core.newStore(),{attendance:[absent]}).store;
 core.reviewed(store,core.events(store,ctx)[0],decision,'synthetic decision');
 const r=view(store,ctx,opts);
 assert.equal(r.counts.unreferencedAbsenceDays,1);
 assert.equal(r.absenceReport[0].red,true);
 assert.equal(r.counts.acceptedMinutes+r.counts.rejectedMinutes,0);
});
test('one partial permission does not document a full absence or generate hours',()=>{
 const store=core.ingest(core.newStore(),{attendance:[absent],permissions:[{teacher,day,requestId:'DEMO',from:'08:00',to:'08:15',status:'approved',type:'شخصي'}]}).store;
 const r=view(store,ctx,opts);
 assert.equal(r.absenceReport[0].red,true);
 assert.equal(r.timeReport[0].incidents.length,1);
 assert.equal(r.timeReport[0].incidents[0].مدة,null);
 assert.equal(r.counts.absenceDays,1);
 assert.equal(r.counts.acceptedMinutes+r.counts.rejectedMinutes,0);
});
test('reviewed late incident without a linked reference remains red',()=>{
 const store=core.ingest(core.newStore(),{attendance:[{teacher,day,state:'present',arrival:'07:15',departure:'11:33'}]}).store;
 core.reviewed(store,core.events(store,ctx)[0],'rejected','test');
 const r=view(store,ctx,opts);
 assert.equal(r.timeReport[0].incidents[0].red,true);
 assert.equal(r.counts.rejectedMinutes,30);
});
test('documented and missing rows on same date have separate colors',async()=>{
 const {renderSummary}=await import('../portal/hodoor-report.js');
 const nodes=[];
 global.document={createElement(tag){const n={tag,append(){}};nodes.push(n);return n}};
 try {
 const store=core.ingest(core.newStore(),{attendance:[{teacher,day,state:'present',arrival:'07:15',departure:'11:00'}]}).store;
 const r=view(store,{...ctx,schoolReferences:[{teacher,day,type:'late',from:'06:45',to:'07:15',referenceId:'LATE-DEMO'}]},opts);
 renderSummary({append(){},replaceChildren(){}},r);
 assert.deepEqual(nodes.filter(x=>x.tag==='tr'&&x.className).map(x=>x.className),['hodoor-linked','hodoor-missing']);
 } finally {delete global.document}
});
