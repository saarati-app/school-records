'use strict';const test=require('node:test'),assert=require('node:assert/strict'),core=require('../server/reconcile.cjs'),{view}=require('../server/reports.cjs');
const misses=(day,teacher='demo')=>({teacher,day,state:'absent',sourceLabel:'غياب'});
const punch=(day,arrival,departure='11:33')=>({teacher:'demo',day,state:'present',arrival,departure});
const args={actor:{id:'demo',role:'teacher'},teacher:'demo',termFrom:'2027-01-03',termTo:'2027-02-01',financialYear:'2027'};
test('teacher report separates term and financial year, source decision and missing reference',()=>{
 const st=core.ingest(core.newStore(),{attendance:[misses('2027-01-03'),misses('2027-01-04'),misses('2027-01-05','another'),punch('2027-01-06','07:15','10:50'),punch('2027-02-02','10:45')]}).store;
 const ctx={schedule:{'2027-01-06':{from:'06:45',to:'11:33'},'2027-02-02':{from:'06:45',to:'11:33'}},schoolReferences:[{teacher:'demo',day:'2027-01-04',type:'absence',referenceId:'ABS-4'},{teacher:'demo',day:'2027-01-06',type:'late',from:'06:45',to:'07:15',referenceId:'LATE-6'}]};
 let ev=core.events(st,ctx);for(const e of ev){if(e.type==='late')core.reviewed(st,e,'rejected','review approved');}
 const r=view(st,ctx,{...args,portalEvidence:[{teacher:'demo',day:'2027-01-04',status:'verified',reviewedReference:'REF1'}]});
 assert.equal(r.counts.absenceDays,2);assert.equal(r.counts.unreferencedAbsenceDays,1);assert.equal(r.counts.rejectedMinutes,30);assert.equal(r.financial.reviewedUnacceptedMinutes,270);assert.deepEqual(r.financial.informationalDraftStages.map(x=>x.hours),[2,3,4]);
 assert.equal(r.absenceReport[0].red,true);assert.equal(r.absenceReport[1].red,false);assert.match(r.absenceReport[1].learningPortal,/تم التحقق/);
 assert.equal(r.timeReport.length,1);assert.equal(r.timeReport[0].red,true);assert.equal(r.timeReport[0].incidents[0].red,false);assert.equal(r.timeReport[0].incidents[1].red,true);
 assert.throws(()=>view(st,ctx,{...args,teacher:'another'}),/Forbidden/);
});
test('teacher claim is not verification; source rejection is not manager decision',()=>{
 const st=core.ingest(core.newStore(),{attendance:[misses('2027-01-03'),punch('2027-01-04','07:45')],permissions:[{teacher:'demo',day:'2027-01-04',requestId:'R1',from:'06:45',to:'07:45',status:'rejected',type:'شخصي'}]}).store;
 const ctx={schedule:{'2027-01-04':{from:'06:45',to:'11:33'}}};
 const r=view(st,ctx,{...args,portalEvidence:[{teacher:'demo',day:'2027-01-03',status:'reported'}]});assert.match(r.absenceReport[0].learningPortal,/ينتظر تحقق المدير/);assert.equal(r.timeReport[0].red,false);assert.equal(r.counts.rejectedMinutes,0);
 assert.throws(()=>view(st,ctx,{...args,portalEvidence:[{teacher:'demo',day:'2027-01-03',status:'verified'}]}),/reference/);
});
test('all permissions remain visible; request alone never creates loss minutes or a sanction',()=>{
 const st=core.ingest(core.newStore(),{attendance:[punch('2027-01-03','06:45')],permissions:[{teacher:'demo',day:'2027-01-03',requestId:'P1',from:'08:00',to:'09:00',status:'approved',type:'مهمة عمل'},{teacher:'demo',day:'2027-01-04',requestId:'P2',from:'08:00',to:'08:20',status:'pending',type:'شخصي'}]}).store;
 const ctx={schedule:{'2027-01-03':{from:'06:45',to:'11:33'}}};const r=view(st,ctx,args);
 assert.equal(r.timeReport.length,2);assert.equal(r.timeReport[0].incidents[0].مدة,null);assert.equal(r.timeReport[0].incidents[0].مدة_الطلب,60);assert.deepEqual(r.timeReport[0].incidents[0].نوع_الاستئذان,['مهمة عمل']);assert.equal(r.counts.acceptedMinutes,0);assert.equal(r.counts.rejectedMinutes,0);assert.deepEqual(r.financial.informationalDraftStages,[]);assert.ok(r.timeReport.every(x=>!x.red));
});
test('partial or overlapping requests show actual coverage without double-count or inferred approval',()=>{
 const p=(requestId,from,to)=>({teacher:'demo',day:'2027-01-03',requestId,from,to,status:'approved',type:'شخصي'});
 const st=core.ingest(core.newStore(),{attendance:[punch('2027-01-03','07:45')],permissions:[p('P1','06:45','07:05'),p('P2','07:00','07:15')]}).store;
 const ctx={schedule:{'2027-01-03':{from:'06:45',to:'11:33'}}};const e=core.events(st,ctx)[0];assert.deepEqual(e.permissionCoverage,{matchedMinutes:30,uncoveredMinutes:30});assert.equal(e.managerDecision,null);assert.equal(e.red,false);
 const r=view(st,ctx,args);assert.equal(r.timeReport[0].incidents.length,3);assert.equal(r.counts.acceptedMinutes,0);assert.equal(r.counts.rejectedMinutes,0);
});
test('permissions on weekends and official holidays are not mixed into term work reports',()=>{
 const p=day=>({teacher:'demo',day,requestId:'REQ'+day,from:'08:00',to:'09:00',status:'approved',type:'شخصي'});
 const st=core.ingest(core.newStore(),{permissions:[p('2027-01-08'),p('2027-01-10'),p('2027-01-11')]}).store;
 const r=view(st,{schedule:{},calendar:{'2027-01-10':'official'}},args);assert.deepEqual(r.timeReport.map(x=>x.day),['2027-01-11']);
});

test('referenced partial incidents stay reviewable; only complete approved coverage or exact school reference allows direct acceptance',()=>{
 const {canAcceptDocumented}=require('../server/proposals.cjs'),{pendingIncidents}=require('../server/reports.cjs');
 const date='2027-01-03',context={schedule:{[date]:{from:'06:45',to:'11:33'}}};
 const p=(requestId,from,to,status)=>({teacher:'demo',day:date,requestId,from,to,status,type:'شخصي'});
 const cases=[
  [[p('P1','06:45','07:00','approved'),p('P2','07:00','07:45','approved')],true],
  [[p('P1','06:45','07:00','approved'),p('P2','07:00','07:45','rejected')],false],
  [[p('P1','06:45','07:00','approved'),p('P2','07:05','07:45','approved')],false],
  [[p('P1','06:45','07:45','pending')],false]
 ];
 for(const [permissions,expected] of cases){
  const st=core.ingest(core.newStore(),{attendance:[punch(date,'07:45')],permissions}).store;
  const events=core.events(st,context),r=view(st,context,args);
  assert.equal(r.counts.acceptedMinutes,0);assert.equal(events[0].red,false);
  assert.equal(pendingIncidents(events,r).length,1);assert.equal(canAcceptDocumented(events[0]),expected);
 }
});
