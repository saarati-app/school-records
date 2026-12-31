const test=require('node:test'),assert=require('node:assert/strict');
const c=require('../server/reconcile.cjs'),r=require('../server/reports.cjs'),l=require('../windows/local-ledger.cjs');
const teacher='t1',day='2027-01-03',ctx={schedule:{[day]:{from:'06:45',to:'11:33'}}};
const args={teacher,termFrom:day,termTo:day,actor:{role:'teacher',id:teacher},financialYear:'2027'};
const absent={teacher,day,state:'absent'};
test('identical punches are review-only, zero timed loss',()=>{
 const st=c.ingest(c.newStore(),{attendance:[{teacher,day,state:'present',arrival:'09:00',departure:'09:00'}]}).store;
 const ev=c.events(st,ctx);assert.equal(ev.length,1);assert.equal(ev[0].state,'incomplete-or-inconsistent-punches');assert.equal(ev[0].minutes,undefined);
});
test('verified portal proof changes counter, personal declaration does not',()=>{
 const st=c.ingest(c.newStore(),{attendance:[absent]}).store;
 for(const status of ['verified','reported','not-verified']){
 const report=r.view(st,ctx,{...args,portalEvidence:[{teacher,day,status,reviewedReference:'sample'}]});
 assert.equal(report.counts.unreferencedAbsenceDays,status==='verified'?0:1);
 assert.equal(report.absenceReport[0].red,status!=='verified');
 }
 assert.equal(c.events(st,ctx)[0].red,true);
});
test('source corrections can be previewed and require a current confirmed review',()=>{
 const batch={attendance:[absent],permissions:[],attendanceDigest:'a'.repeat(64),permissionDigest:'b'.repeat(64)};
 let s=l.empty();s=l.commit(s,batch,l.preview(s,batch)).state;
 const next={...batch,attendance:[{...absent,state:'leave'}],attendanceDigest:'c'.repeat(64)};
 const p=l.preview(s,next);assert.equal(p.differences.length,1);assert.match(p.differences[0].before,/absent/);assert.match(p.differences[0].after,/leave/);
 assert.throws(()=>l.commit(s,next,p));assert.equal(l.commit(s,next,{token:p.token,acknowledgeChanges:true}).state.history.length,1);
});
test('an explicit decision reference closes the displayed incident without overwriting its source',()=>{
 const st=c.ingest(c.newStore(),{attendance:[absent]}).store;
 const e=c.events(st,ctx)[0];
 st.review.set(e.key,{decision:'rejected',sourceVersion:e.sourceVersion,evidenceRef:'ref-1'});
 const result=r.view(st,ctx,args);
 assert.equal(result.absenceReport[0].red,false);assert.equal(result.counts.unreferencedAbsenceDays,0);
 assert.equal(c.events(st,ctx)[0].red,true);
});
