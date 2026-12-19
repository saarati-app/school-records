'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{preview,iso}=require('./hodoor-import.cjs');
const base={mapping:{teacher:0,day:1,state:2},teacherMap:{'Synthetic One':'t1'},statusMap:{'غائب':'absent','حاضر':'present'},fileDigest:'a'.repeat(64),worksheetIndex:1,dateFormat:'day-month-year'};
test('explicit mapping and duplicate detection, no unmapped names leak in results',()=>{
 const r=preview({...base,rows:[['Synthetic One','١٣/١٢/٢٠٢٦','غائب'],['Synthetic One','13/12/2026','غائب'],['Unknown Person','13/12/2026','حاضر']]});
 assert.equal(r.events.length,1);assert.equal(r.events[0].day,'2026-12-13');assert.equal(r.absent,1);assert.deepEqual(r.issues.map(x=>x.reason),['duplicate-row','teacher-needs-confirmation']);assert(!JSON.stringify(r).includes('Unknown Person'));
});
test('explicit format, rejects reversed and impossible dates, Excel leap-day bug',()=>{
 assert.equal(iso('12/01/2026','day-month-year'),'2026-01-12');assert.equal(iso(61,'excel-1900'),'1900-03-01');assert.throws(()=>iso(60,'excel-1900'));assert.throws(()=>iso('2026-12-13','day-month-year'));assert.throws(()=>iso('31/02/2026','day-month-year'));
});
test('presence and absence conflict preserved for review, evidence IDs stable across repeated files',()=>{
 const rows=[['Synthetic One','13/12/2026','غائب'],['Synthetic One','13/12/2026','حاضر']];const a=preview({...base,rows}),b=preview({...base,rows,fileDigest:'b'.repeat(64)});assert.equal(a.events.length,2);assert.equal(a.issues.filter(x=>x.reason==='conflicting-attendance-day').length,2);assert(a.requiresReview);assert.deepEqual(a.events,b.events);assert.notDeepEqual(a.provenance,b.provenance);const {reconcile}=require('./staff-reconciliation.cjs');const merged=reconcile({teachers:['t1'],from:'2026-12-13',to:'2026-12-13',hodoor:[...a.events,...b.events]});assert.equal(merged[0].status,'review');assert.equal(merged[0].sources.hodoor.length,2);
});
test('unknown status, invalid dates and blank rows not treated as absence',()=>{
 const a=preview({...base,rows:[['Synthetic One','13/12/2026','unknown'],['Synthetic One','31/02/2026','غائب'],['','','']]});assert.equal(a.absent,0);assert.equal(a.events.length,0);assert.deepEqual(a.issues.map(x=>x.reason),['unknown-attendance-status','invalid-date']);
});
test('same workbook different sheets have separate provenance without duplicate observations',()=>{
 const rows=[['Synthetic One','13/12/2026','غائب']];
 const a=preview({...base,rows}),b=preview({...base,rows,worksheetIndex:2});
 assert.deepEqual(a.events,b.events);assert.notDeepEqual(a.provenance,b.provenance);
 assert.throws(()=>preview({...base,rows,worksheetIndex:0}));
});
