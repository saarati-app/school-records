'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{envelope,validate}=require('../server/coded-pair-transport.cjs');
const data=()=>({id:'a'.repeat(64),from:'2027-01-03',to:'2027-01-03',attendanceDigest:'b'.repeat(64),permissionDigest:'c'.repeat(64),attendance:[{teacher:1,day:'2027-01-03',state:'present',arrival:'07:00',departure:'11:33'}],permissions:[{teacher:1,day:'2027-01-03',requestId:'d'.repeat(64),status:'approved',type:'شخصي',from:'06:45',to:'07:00'}]});
test('coded envelope rejects raw IDs, names, workbook bytes, forged extra metadata, ambiguous rows and tampered digest',()=>{
 const registry='e'.repeat(64),e=envelope(data(),registry);assert.deepEqual(validate(e),e);
 for(const payload of [{...data(),xlsx:'UEsDB...'},{...data(),attendance:[{...data().attendance[0],name:'اسم'}]},{...data(),attendance:[{...data().attendance[0],teacher:'TEST-A'}]},{...data(),permissions:[{...data().permissions[0],type:'medical note'}]},{...data(),attendance:[...data().attendance,...data().attendance]}])assert.throws(()=>envelope(payload,registry));
 const tampered=structuredClone(e);tampered.attendance[0].arrival='08:00';assert.throws(()=>validate(tampered),/changed/);
 assert.throws(()=>validate({...e,raw:'XLSX'}),/envelope/);
 assert.doesNotMatch(JSON.stringify(e),/TEST-A|اسم|xlsx|sourceLabel/);
});
test('extended source range is preserved without guessing minutes',()=>{
 const d=data();d.permissions[0]={...d.permissions[0],from:'-',to:'-',scope:'range-review',originFromDay:'2027-01-02',originToDay:'2027-01-04',originFromClock:'08:00',originToClock:'09:00'};
 const e=envelope(d,'e'.repeat(64));assert.equal(validate(e).permissions[0].scope,'range-review');assert.equal(e.permissions[0].from,'-');
});
