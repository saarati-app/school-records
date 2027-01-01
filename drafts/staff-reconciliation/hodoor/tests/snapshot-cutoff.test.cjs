'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),core=require('../server/reconcile.cjs'),checkout=require('../server/checkout-clarification.cjs'),transport=require('../server/coded-pair-transport.cjs'),{resolvePair}=require('../server/receipt-import.cjs'),{approvedPeriod}=require('../extension/worker.js');
const day='2026-12-31',teacher='fixture',ctx={schedule:{[day]:{from:'06:45',to:'10:57'}}};
const a={teacher,day,state:'present',arrival:'07:10',departure:'-'};
const p={teacher,day,requestId:'b'.repeat(64),from:'10:00',to:'10:57',status:'approved',type:'شخصي'};
function store(asOf){return core.ingest(core.newStore(),{attendance:[{...a,...(asOf?{reportAsOf:asOf}:{})}],permissions:[p]}).store}
test('late verified arrival is separate; early/unknown capture never matures into a checkout inquiry just by waiting',()=>{
 for(const t of [null,'2026-12-31T07:00:00.000Z']){
  const x=store(t),review=[];assert.equal(checkout.candidates(x,ctx,new Date('2027-01-01T12:00:00Z'),review).length,0);
  assert.equal(review[0].reason,'incomplete-report');assert.equal(core.events(x,ctx).find(e=>e.type==='late').minutes,25);
 }
 const ended=store('2026-12-31T08:00:00.000Z');assert.equal(checkout.candidates(ended,ctx,new Date('2027-01-01T12:00:00Z')).length,1);
});
test('coded envelope attests capture and preserves prior day cutoff without raw workbook or identities',()=>{
 const r={id:'a'.repeat(64),from:day,to:day,attendanceDigest:'c'.repeat(64),permissionDigest:'d'.repeat(64),attendance:[{...a,teacher:1}],permissions:[{...p,teacher:1}],observedAt:'2027-01-01T06:00:00.000Z'};
 const en=transport.envelope(r,'e'.repeat(64));assert.equal(en.schema,2);assert.deepEqual(transport.validate(en),en);
 const resolved=resolvePair({...r},new Map([[1,teacher]]));assert.equal(resolved.attendance[0].reportAsOf,'2026-12-31T21:00:00.000Z');
 assert.throws(()=>transport.validate({...en,observedAt:'2027-01-01T07:00:00.000Z'}),/changed/);
 assert.throws(()=>transport.envelope({...r,observedAt:'2099-01-01T00:00:00.000Z'},'e'.repeat(64)),/capture/);
});
test('Sunday, Tuesday, Thursday export ends yesterday and expands to unresolved older date',()=>{
 assert.deepEqual(approvedPeriod(null,{latestDay:'2027-01-04'},new Date('2027-01-05T06:00:00Z')),{from:'2027-01-03',to:'2027-01-04'});
 assert.deepEqual(approvedPeriod(null,{latestDay:'2027-01-06'},new Date('2027-01-07T06:00:00Z')),{from:'2027-01-04',to:'2027-01-06'});
 assert.deepEqual(approvedPeriod(null,{latestDay:'2027-01-06',pendingDay:'2026-12-01'},new Date('2027-01-10T06:00:00Z')),{from:'2026-12-01',to:'2027-01-09'});
 assert.throws(()=>approvedPeriod({from:'2027-01-09',to:'2027-01-10'},null,new Date('2027-01-10T06:00:00Z')));
});
