'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{open}=require('../server-development/account-admin.cjs');
function fixture(){
 const writes=[];
 const c={release(){},async query(q,args){
  if(q.startsWith('SELECT id,school'))return {rowCount:1,rows:[{id:'manager',school:'sandbox'}]};
  if(q.startsWith('INSERT INTO hani_sign_accounts')){writes.push(args);return {rowCount:1,rows:[{id:args[0]}]}}
  if(q.startsWith('SELECT a.id,a.role,COALESCE(to_jsonb(a)')){assert.equal(args[1],'sandbox');return {rowCount:1,rows:[{id:args[0],role:'teacher',login:args[0]}]}}
  return {rowCount:1,rows:[]};
 }};
 return {store:open({connect:async()=>c}),writes};
}
test('new accounts never persist a 10-digit identifier, including separator variants',async()=>{
 const {store,writes}=fixture();
 for(const id of ['0000000000','000-000-0000','000_000_0000','٠٠٠٠٠٠٠٠٠٠'])
  await assert.rejects(store.change({id:'manager'},{expectedManager:'manager',action:'create',id,role:'teacher'}),{status:400});
 assert.equal(writes.length,0);
});
test('existing numeric aliases can still be disabled, and non-identifying names are created',async()=>{
 const {store,writes}=fixture();
 await store.change({id:'manager'},{expectedManager:'manager',action:'disable',id:'0000000000'});
 await store.change({id:'manager'},{expectedManager:'manager',action:'create',id:'teacher-synthetic-01',role:'teacher',password:'synthetic-fixture-password'});
 assert.deepEqual(writes,[['teacher-synthetic-01','sandbox','teacher']]);
});

test('the intended manager is checked before querying or mutating a target',async()=>{
 const {store,writes}=fixture();
 for(const expectedManager of [undefined,'other-manager'])
  await assert.rejects(store.change({id:'manager'},{expectedManager,action:'create',id:'synthetic-staff',role:'teacher'}),{status:409});
 assert.equal(writes.length,0);
});

test('eight-character non-obvious passwords accepted without composition constraints',async()=>{const {validatePassword}=require('../server-development/password-policy.cjs');for(const p of ['jadefern','48273915','كلمةطويلة'])assert.doesNotThrow(()=>validatePassword(p,'teacher'));for(const p of ['12345678','password','aaaaaaa','aaaaaaaa','teacher1'])assert.throws(()=>validatePassword(p,'teacher1'),{status:400});const {store}=fixture();await store.change({id:'manager'},{expectedManager:'manager',action:'create',id:'teacher-short',role:'teacher',password:'jadefern'});});
