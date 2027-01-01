'use strict';const test=require('node:test');const assert=require('node:assert/strict');const open=require('../server/storage.cjs').open;
const accounts={mgr1:{id:'mgr1',school:'school1',role:'manager'},t1:{id:'t1',school:'school1',role:'teacher'},t2:{id:'t2',school:'school2',role:'teacher'},parent:{id:'parent',school:'school1',role:'parent'}};
function makePool(){const queries=[],batches=new Set(),current=new Map(),revision=new Map();const c={release(){},async query(sql,param=[]){queries.push({sql,param});if(sql.startsWith('SELECT id,school,role')){const a=accounts[param[0]];return{rowCount:a?1:0,rows:a?[a]:[]}}if(sql.startsWith('SELECT id FROM hani_sign_accounts')){const rows=param[1].filter(x=>accounts[x]?.school===param[0]&&accounts[x]?.role==='teacher');return {rowCount:rows.length,rows:rows.map(id=>({id}))}}if(sql.startsWith('SELECT batch_key FROM')){const exists=batches.has(param[0]+'|'+param[1]);return{rowCount:exists?1:0,rows:exists?[{batch_key:param[1]}]:[]}}if(sql.startsWith('SELECT x.record_key,x.source_version,r.payload')){const rows=param[1].filter(k=>current.has(param[0]+'|'+k)).sort().map(k=>({record_key:k,source_version:current.get(param[0]+'|'+k),payload:revision.get(param[0]+'|'+k+'|'+current.get(param[0]+'|'+k))}));return{rowCount:rows.length,rows}}if(sql.startsWith('INSERT INTO hani_hodoor_v2_batch')){const k=param[0]+'|'+param[1];if(batches.has(k))return{rowCount:0};batches.add(k);return{rowCount:1}}if(sql.startsWith('SELECT r.payload FROM hani_hodoor_v2_current')){const k=param[0]+'|'+param[1],v=current.get(k);return {rows:v?[{payload:revision.get(k+'|'+v)}]:[],rowCount:v?1:0}}if(sql.startsWith('INSERT INTO hani_hodoor_v2_revision')){revision.set(param[0]+'|'+param[1]+'|'+param[2],JSON.parse(param[6]));return {rowCount:1}}if(sql.startsWith('INSERT INTO hani_hodoor_v2_current')){const k=param[0]+'|'+param[1],old=current.get(k);if(old===param[2])return{rowCount:0};current.set(k,param[2]);return{rowCount:1}}return{rowCount:0,rows:[]}}};return{queries,batches,current,connect:async()=>c}}
const b={attendanceDigest:'a'.repeat(64),permissionDigest:'b'.repeat(64),from:'2027-01-31',to:'2027-01-31',attendance:[{teacher:'t1',day:'2027-01-31',state:'present',arrival:'07:00',departure:'11:23'}],permissions:[],issues:[]};
test('authorization and explicit preview token',async()=>{const p=makePool(),s=open(p);
 await assert.rejects(s.preview({id:'t1'},b),e=>e.status===403);await assert.rejects(s.preview({id:'mgr1'},{...b,attendance:[{...b.attendance[0],teacher:'t2'}]}),e=>e.status===400);
 const v=await s.preview({id:'mgr1'},b);assert.equal(v.count,1);
 await assert.rejects(s.commit({id:'mgr1'},b,'bad'),e=>e.status===409);assert.equal(p.batches.size,0);
 const one=await s.commit({id:'mgr1'},b,v.reviewToken);assert.equal(one.changes,1);
 const two=await s.commit({id:'mgr1'},b,v.reviewToken);assert.equal(two.duplicate,true);assert.equal(p.current.size,1);
 await assert.rejects(s.ownCurrent({id:'t1'},'t2',b.from,b.to),e=>e.status===403);
 await assert.rejects(s.ownCurrent({id:'parent'},'t1',b.from,b.to),e=>e.status===403)
});

test('changed source requires current preview and explicit review; replay stale original is harmless',async()=>{const p=makePool(),s=open(p),session={id:'mgr1'};
 const v=await s.preview(session,b);await s.commit(session,b,v.reviewToken);
 const correction={...b,attendanceDigest:'c'.repeat(64),attendance:[{...b.attendance[0],arrival:'07:30'}]};
 const review=await s.preview(session,correction);assert.equal(review.requiresReview,true);assert.equal(review.changedSources.length,1);
 await assert.rejects(s.commit(session,correction,review.reviewToken),e=>e.status===409);
 assert.equal(p.batches.size,1);
 const secondCorrection={...b,attendanceDigest:'d'.repeat(64),attendance:[{...b.attendance[0],arrival:'07:40'}]};
 const valid=await s.preview(session,secondCorrection);await s.commit(session,secondCorrection,valid.reviewToken,{acknowledgeChanges:true});
 await assert.rejects(s.commit(session,correction,review.reviewToken,{acknowledgeChanges:true}),e=>e.status===409);
 const stale=await s.commit(session,b,v.reviewToken);assert.equal(stale.duplicate,true);assert.equal(p.current.size,1);
});
test('pseudonymous import into a bound synthetic school, optimistic review and replay',async()=>{
 const p=makePool(),session={id:'mgr1'},teacher='staff-'+'1'.repeat(64);
 const service=require('../server/storage.cjs').openCoded(p,async s=>{
  assert.equal(s.id,'mgr1');return new Map([[teacher,'t1']])
 });
 const batch={...b,attendance:b.attendance.map(r=>({...r,teacher}))};
 const preview=await service.preview(session,batch);
 assert.equal(preview.requiresReview,false);
 assert.equal((await service.commit(session,batch,preview.reviewToken)).changes,1);
 assert.equal((await service.commit(session,batch,preview.reviewToken)).duplicate,true);
});
