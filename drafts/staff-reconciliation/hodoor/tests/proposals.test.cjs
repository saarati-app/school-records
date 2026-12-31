'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../server/reconcile.cjs'),{propose}=require('../server/proposals.cjs');
const policy=require('../../../../server-development/sequential-policy.cjs');
const school='hani-acceptance-synthetic',manager={id:'m1',school,role:'manager'},teacher={id:'t1',role:'teacher',school,label:'معلم تجريبي'};
const term={from:'2027-01-03',to:'2027-01-05'};
const st=core.ingest(core.newStore(),{attendance:[{teacher:'t1',day:term.from,state:'absent'},{teacher:'t1',day:term.to,state:'present',arrival:'07:10',departure:'10:45',exits:[{from:'08:00',to:'09:00'}]}]}).store;
const ev=core.events(st,{schedule:{[term.to]:{from:'06:45',to:'11:33'}}});
test('independent proposals, replay safe, no partial incident classified as absence',()=>{
 const list=propose(manager,teacher,[...ev,...ev],term);
 assert.equal(list.length,4);assert.equal(list.filter(x=>x.partial).length,3);
 assert.equal(list.filter(x=>x.record.hodoorIncident&&!x.record.accountability).length,3);
 assert.throws(()=>propose(teacher,teacher,ev,term));
 assert.throws(()=>propose(manager,{...teacher,school:'other'},ev,term));
});
test('existing V5 policy in memory: manager, personal reply, signed director decision',()=>{
 const draft=propose(manager,teacher,ev,term).find(x=>x.record).record;
 const ink={version:1,strokes:[{width:0.1,points:[[0,0],[1,1]]}]};
 assert(!draft.approval&&draft.slots.every(s=>!s.ink));
 assert.throws(()=>policy.sign(teacher,draft,1,'teacher',ink));
 const first=policy.sign(manager,draft,1,'manager',ink);
 assert.throws(()=>policy.approve(manager,first,2,{}));
 const replied=policy.sign(teacher,first,2,'teacher',ink,'remote',1,'إفادة تجريبية');
 const final=policy.approve(manager,replied,3,{accepted:false,classification:'غياب دون عذر',reason:'سبب تجريبي',ink});
 assert.equal(final.accountability.excuseAccepted,false);
 assert.equal(final.accountability.reply,'إفادة تجريبية');assert(policy.verify(final));
});

test('partial incidents use central personal signature flow without absence classification',()=>{
 const ink={version:1,strokes:[{width:0.1,points:[[0,0],[1,1]]}]};
 for(const {record:r} of propose(manager,teacher,ev,term).filter(x=>x.partial)){
  assert(!r.accountability);assert(r.hodoorIncident.minutes>0);
  assert.throws(()=>policy.sign(teacher,r,1,'teacher',ink));
  assert.throws(()=>policy.delegate(manager,r,1,'manager','other','test'));
  const first=policy.sign(manager,r,1,'manager',ink);
  assert.throws(()=>policy.sign(teacher,first,2,'teacher',ink,'remote',1,''));
  const second=policy.sign(teacher,first,2,'teacher',ink,'remote',1,'إفادة تجريبية');
  assert.throws(()=>policy.approve(manager,second,3,{accepted:false,classification:'غياب دون عذر',ink}));
  const final=policy.approve(manager,second,3,{accepted:false,reason:'تجربة قرار',ink});
  assert.equal(final.hodoorIncident.excuseAccepted,false);assert(policy.verify(final));
  const tampered=structuredClone(final);tampered.hodoorIncident.minutes++;assert(!policy.verify(tampered));
  assert.throws(()=>policy.reopen(manager,final,4,'test'));
 }
});
