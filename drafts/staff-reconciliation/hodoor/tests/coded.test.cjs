'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {coded,resolve}=require('../server/coded-batch.cjs');
const day='2027-01-03',teacher='staff-'+'a'.repeat(64),requestId='staff-'+'b'.repeat(64);
const batch={attendanceDigest:'a'.repeat(64),permissionDigest:'b'.repeat(64),roster:[{name:'PRIVATE'}],
 attendance:[{teacher,day,state:'present',arrival:'07:00',departure:'11:33',name:'PRIVATE',sourceLabel:'PRIVATE',exits:[{from:'08:00',to:'08:10',identity:'PRIVATE'}]}],
 permissions:[{teacher,day,requestId,status:'approved',type:'PRIVATE',from:'08:00',to:'08:10'}]};
test('no roster, identity or free text leaves local projection; mapping is explicit',()=>{
 const clean=coded(batch,day,day);
 assert(!JSON.stringify(clean).includes('PRIVATE'));
 assert.throws(()=>resolve(clean,new Map()));
 const resolved=resolve(clean,new Map([[teacher,'t1']]));
 assert.equal(resolved.permissions[0].teacher,'t1');
 assert.equal(resolved.attendance[0].teacher,'t1');
 assert.equal(clean.attendance[0].teacher,teacher);
});
test('mixed dates and duplicate account mappings block the batch',()=>{
 assert.throws(()=>coded(batch,'2027-01-04','2027-01-05'));
 const b=coded({...batch,attendance:[...batch.attendance,{...batch.attendance[0],teacher:requestId}]},day,day);
 assert.throws(()=>resolve(b,new Map([[teacher,'t1'],[requestId,'t1']])));
});
