'use strict';const test=require('node:test'),assert=require('node:assert/strict'),{plan}=require('../server/thresholds.cjs');
function ev(i,day,minutes,decision='rejected'){return {key:String(i).repeat(64),sourceVersion:'a'.repeat(64),teacher:'t1',day,type:'late',from:420,to:420+minutes,minutes,managerDecision:decision}}
test('only rejected time, independently crosses 2–7 once, years separate, later rows preserve earlier fingerprint',()=>{
 const rows=[ev(1,'2027-01-03',30,'accepted'),ev(2,'2027-01-04',120),ev(3,'2027-01-05',120),ev(4,'2027-01-06',180),ev(5,'2028-01-02',180),ev(6,'2027-01-07',60,'documented')];
 const result=plan(rows,'t1','2027');assert.equal(result.minutes,420);assert.deepEqual(result.stages.map(x=>x.hours),[2,3,4,5,6,7]);assert.equal(result.stages.at(-1).day,'2027-01-06');
 const first=plan(rows.slice(0,2),'t1','2027');assert.equal(first.stages[0].digest,result.stages[0].digest);
 assert.equal(plan(rows,'t1','2028').minutes,180);assert.equal(plan(rows,'other','2027').minutes,0);
 assert.match(result.stages.at(-1).label,/مسودة إحالة/);
 const amended=plan(rows.map(x=>x.key===rows[1].key?{...x,managerDecision:'accepted'}:x),'t1','2027');assert.equal(amended.minutes,300);assert.notEqual(amended.stages[0].digest,result.stages[0].digest);
});
