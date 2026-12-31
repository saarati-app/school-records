'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const l=require('../windows/local-ledger.cjs');
const day='2027-01-03',teacher='demo',args={teacher,termFrom:day,termTo:day,financialYear:'2027'};
const batch={attendanceDigest:'a'.repeat(64),permissionDigest:'b'.repeat(64),attendance:[{day,teacher,state:'absent'}],permissions:[],roster:[{id:teacher,name:'معلم وهمي'}],issues:[]};
const s=l.commit(l.empty(),batch,l.preview(l.empty(),batch)).state;
test('verification resolves both pending proposal and missing count, reversal restores both',()=>{
 let state=s;
 for(const [status,count] of [['reported',1],['verified',0],['not-verified',1]]){
  state=l.portal(state,{day,teacher,status,evidence:'test-ref'});
  assert.equal(l.report(state,args).counts.unreferencedAbsenceDays,count);
  assert.equal(l.proposedTasks(state,args).individual.length,count);
 }
});
test('explicit documentary reference differs from bare decision and never leaks its contents',()=>{
 const id=l.report(s,args).absenceReport[0].id,currentVersion=l.eventVersion(s,{teacher,id}).sourceVersion;
 for(const [decision,hasReference,red] of [['documented',false,false],['accepted',true,false],['rejected',false,true]]){
  const state=l.review(s,{teacher,id,currentVersion,decision,hasReference,evidence:'private-sample'});
  const result=l.report(JSON.parse(JSON.stringify(state)),args);
  assert.equal(result.absenceReport[0].red,red);
  assert(!JSON.stringify(result).includes('private-sample'));
 }
});
