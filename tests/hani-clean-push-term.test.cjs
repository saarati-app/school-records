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
