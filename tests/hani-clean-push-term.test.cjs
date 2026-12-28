'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const push=require('../server-development/push-notifications.cjs');
test('background clean push uses only reviewed first term without changing legacy push or missing-term safety',async()=>{
 const first={academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'};
 for(const [clean,ready,term,expected] of [[true,true,first,first],[true,true,null,{academicYear:null,semester:0}],[true,false,null,{academicYear:null,semester:0}],[false,true,first,undefined]]){
 const actor={id:'fixture-teacher',role:'teacher',school:'fixture-school'},device={endpoint_hash:'fake',account:actor.id,school:actor.school,subscription:{},sent:{}};
 const observed=[],queries=[];
 const query=async(sql,args)=>{
 queries.push(sql);
 if(sql.includes('FROM hani_push_devices d JOIN'))return {rows:[device]};
 if(sql.includes('FROM hani_push_devices WHERE endpoint_hash'))return {rows:[device]};
 if(sql.includes('FROM hani_sign_accounts WHERE id='))return {rows:[actor]};
 if(sql.includes('to_regclass'))return {rows:[{ready}]};
 if(sql.includes('FROM hani_academic_terms')){assert.match(sql,/semester=1/);assert.deepEqual(args,[actor.school]);return {rows:term?[term]:[]};}
 return {rows:[]};
 };
 const pool={query,connect:async()=>({query,release(){}})},inbox={timeline:async(a,o)=>{observed.push(o.academicScope);return {items:[]}}};
 await push.open(pool,{inbox,clean,transport:{}}).tick();
 assert.equal(observed.length,1);
 assert.deepEqual(observed[0],expected);
 if(!clean)assert.equal(queries.some(x=>x.includes('hani_academic_terms')),false);
 }
});

test('full-term background push resolves actual Riyadh school date, preserves generic scope and dedupe; gap and overlap fail closed',async()=>{
 const first={academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'},second={academicYear:'1448',semester:2,from:'2027-01-15',to:'2027-06-15'};
 const actor={id:'teacher-fixture',role:'teacher',school:'school-fixture'},device={endpoint_hash:'fixture',account:actor.id,school:actor.school,subscription:{endpoint:'fixture'},sent:{}};
 let now=new Date('2027-01-14T22:30:00Z'),overlap=false;const observed=[],queries=[],delivered=[],items=[{kind:'signature-request',id:'term-one-record',version:1,status:'pending',semester:1},{kind:'signature-request',id:'term-two-record',version:1,status:'pending',semester:2}];
 const query=async(sql,args)=>{queries.push(sql);
  if(sql.includes('FROM hani_push_devices d JOIN')||sql.includes('FROM hani_push_devices WHERE endpoint_hash'))return {rows:[device]};
  if(sql.includes('FROM hani_sign_accounts WHERE id='))return {rows:[actor]};
  if(sql.includes('to_regclass'))return {rows:[{ready:true}]};
  if(sql.includes('FROM hani_academic_terms')){assert.match(sql,/reviewed_at IS NOT NULL/);assert.match(sql,/\$2::date BETWEEN from_day AND to_day/);assert.equal(args[0],actor.school);return {rows:overlap?[first,second]:[first,second].filter(x=>args[1]>=x.from&&args[1]<=x.to)}};
  if(sql.includes('SELECT public_key,private_key'))return {rows:[{public_key:'p',private_key:'k'}]};
  if(sql.includes('UPDATE hani_push_devices SET sent'))device.sent=JSON.parse(args[1]);
  return {rows:[]};
 };
 const pool={query,connect:async()=>({query,release(){}})},inbox={timeline:async(a,o)=>{observed.push(o.academicScope);return {items:items.filter(x=>x.semester===o.academicScope.semester)}}},transport={generateVAPIDKeys:()=>({publicKey:'p',privateKey:'k'}),sendNotification:async(sub,json)=>delivered.push(JSON.parse(json))};
 const service=push.open(pool,{inbox,clean:true,secondTermRecords:true,clock:()=>now,transport});
 await service.tick();assert.deepEqual(observed,[second]);assert.deepEqual(delivered,[{kind:'inbox',role:'teacher'}]);assert.equal(Object.keys(device.sent).length,1);
 await service.tick();assert.equal(delivered.length,1);assert.equal(observed.length,2);
 now=new Date('2027-01-10T10:00:00Z');await service.tick();assert.equal(observed.length,2);assert.equal(delivered.length,1);
 now=new Date('2026-12-20T10:00:00Z');overlap=true;await service.tick();assert.equal(observed.length,2);assert.equal(delivered.length,1);
 overlap=false;await service.tick();assert.deepEqual(observed.at(-1),first);assert.equal(delivered.length,2);assert.equal(Object.keys(device.sent).length,2);
 console.log('HANI_SECOND_TERM_PUSH_RIYADH_DATE_SCOPE_DEDUPE_GAP_PASS');
});
