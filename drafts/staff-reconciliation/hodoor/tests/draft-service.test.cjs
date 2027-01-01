'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),core=require('../server/reconcile.cjs'),{propose}=require('../server/proposals.cjs'),service=require('../server/draft-service.cjs'),policy=require('../../../../server-development/sequential-policy.cjs');
const school='hani-acceptance-synthetic',manager={id:'m1',school,role:'manager'},teacher={id:'t1',role:'teacher',school,label:'معلم تجريبي'},day='2027-01-03';
const schedule={[day]:{from:'06:45',to:'11:33'}};
const approval={effective:day,reference:{schema:'hani-timetable-preparation-v2',periods:[{kind:'assembly',start:'06:45',end:'07:00'},{kind:'lesson',start:'07:00',end:'11:33'}],grades:[{lessons:Array.from({length:5},()=>[null,'S'])}]}};
function fixture(){
 let store=make('07:10'),reviews=[],writes=0;
 function make(arrival){return core.ingest(core.newStore(),{attendance:[{teacher:'t1',day,state:'present',arrival,departure:'11:33'}]}).store}
 const c={async query(sql,args){let rows=[];
  if(sql.startsWith('SELECT current_database'))rows=[{name:'hani_acceptance'}];
  else if(sql.startsWith('SELECT 1 FROM hani_sign_accounts')&&sql.includes("role='teacher'")&&args[0]===school&&args[1]===teacher.id)rows=[{exists:1}];
  else if(sql.startsWith('SELECT r.record_key'))rows=[...store.observations].map(([record_key,payload])=>({record_key,payload,source_type:'attendance'}));
  else if(sql.startsWith('SELECT event_key'))rows=reviews;
  else if(sql.includes('v5ApprovedTimetableReference'))rows=[{approval}];
  else if(sql.startsWith('INSERT INTO hani_hodoor_v2_review')){writes++;reviews.push({event_key:args[3],source_version:args[4],decision:args[5],evidence_ref:args[6]})}
  return {rows,rowCount:rows.length}
 }};
 return{c,store:()=>store,reviews:()=>reviews,writes:()=>writes,change:()=>{store=make('07:20')}};
}
test('current-source check, final decisions exactly once and source change blocks earlier signatures',async()=>{
 const f=fixture(),[candidate]=propose(manager,teacher,core.events(f.store(),{schedule}),{from:day,to:day});
 const r=candidate.record;const event=await service.assertCurrent(f.c,manager,r);assert.equal(event.minutes,25);
 const ink={version:1,strokes:[{width:0.03,points:[[0,0],[0.5,1]]}]},first=policy.sign(manager,r,1,'manager',ink);
 await service.assertCurrent(f.c,teacher,first);const second=policy.sign(teacher,first,2,'teacher',ink,'remote',1,'إفادة وهمية');
 await service.assertCurrent(f.c,manager,second);
 const approved=policy.approve(manager,second,3,{accepted:false,reason:'سبب تجريبي',ink});
 await service.recordDecision(f.c,manager,approved);assert.equal(f.writes(),1);
 await assert.rejects(service.assertCurrent(f.c,manager,approved),/changed/);
 const loaded=await require('../portal/portal-scope.cjs').storeFor(f.c,{school,teacher:'t1',from:day,to:day});
 assert.equal(core.summarize(core.events(loaded,{schedule}),'t1','2027').rejectedMinutes,25);
 f.change();await assert.rejects(service.assertCurrent(f.c,teacher,first),/changed/);
 await assert.rejects(service.recordDecision(f.c,teacher,approved),/Verified director/);
 assert.equal(f.writes(),1);
});
