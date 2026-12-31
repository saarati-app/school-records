'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{open}=require('../server/portal-declaration.cjs');
function fixture(){
 const rows=[];
 const accounts={mgr:'manager',t1:'teacher',t2:'teacher',parent:'parent'};
 const pool={connect:async()=>({release(){},async query(sql,args=[]){
  const result=rows=>({rows,rowCount:rows.length});
  if(sql.startsWith('SELECT id,school,role'))return result(accounts[args[0]]?[{id:args[0],role:accounts[args[0]],school:'hani-acceptance-synthetic'}]:[]);
  if(sql.startsWith('SELECT id FROM'))return result(accounts[args[1]]==='teacher'?[{id:args[1]}]:[]);
  if(sql.startsWith('SELECT 1 FROM hani_hodoor'))return result(args[1]==='t1'&&args[2]==='2027-01-03'?[{}]:[]);
  if(sql.startsWith('SELECT revision,'))return result(rows.filter(x=>x.teacher===args[1]&&x.day===args[2]).slice(-1));
  if(sql.startsWith('INSERT INTO hani_hodoor_v2_portal'))rows.push({teacher:args[1],day:args[2],revision:args[3],status:args[4],evidence_ref:args[5],actor:args[6]});
  return result([]);
 }})};
 return{rows,service:open(pool)};
}
test('declaration and manager verification have separate authority, revision and audit',async()=>{
 const {rows,service}=fixture(),b={day:'2027-01-03',status:'reported',evidenceRef:'synthetic teacher statement',revision:0};
 await assert.rejects(service.declare({id:'parent'},b),/Synthetic account/);
 await assert.rejects(service.declare({id:'t2'},{...b,teacher:'t1'}),/Personal scope/);
 await assert.rejects(service.declare({id:'t1'},{...b,status:'verified'}),/Explicit statement/);
 const one=await service.declare({id:'t1'},b);assert.equal(one.revision,1);
 await assert.rejects(service.declare({id:'mgr'},{...b,teacher:'t1',status:'verified'}),/refresh report/);
 const two=await service.declare({id:'mgr'},{...b,teacher:'t1',status:'verified',revision:1,evidenceRef:'verified proof'});
 assert.equal(two.revision,2);assert.deepEqual(rows.map(x=>x.actor),['t1','mgr']);
 await assert.rejects(service.declare({id:'t1'},{...b,revision:2}),/verification already/);
 const reversal=await service.declare({id:'mgr'},{...b,teacher:'t1',status:'not-verified',revision:2,evidenceRef:'reversal proof'});
 assert.equal(reversal.revision,3);assert.equal(rows.length,3);
});
