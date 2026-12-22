'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {validate}=require('../server-development/timetable-swap.cjs');
const manager={id:'m',role:'manager',school:'s'};
const first={grade:1,section:'أ',weekday:0,period:1,expectedEffective:'2027-02-01',teacher:'a',subject:'لغتي'};
const second={grade:2,section:'أ',weekday:1,period:2,expectedEffective:'2027-02-01',teacher:'b',subject:'رياضيات'};
const body={mode:'weekly-revision',expectedAccount:'m',effective:'2027-02-08',first,second};
test('swap contract only allows explicit manager-confirmed approved core subject pairs',()=>{
 assert.deepEqual(validate(body,manager),{effective:body.effective,first,second});
 for(const value of [null,{}, {...body,mode:'single-day'}, {...body,expectedAccount:'other'}, {...body,first:{...first,subject:'لغة إنجليزية'}}, {...body,first:{...first,subject:'قرآن'}}, {...body,first:{...first,period:0}}, {...body,first:{...first,weekday:5}}, {...body,second:{...second,teacher:'a'}}, {...body,effective:'2027-02-01'}, {...body,effective:'2027-02-30'}])assert.throws(()=>validate(value,manager),e=>[400,409].includes(e.status));
 assert.throws(()=>validate(body,{...manager,role:'teacher'}),{status:403});
});
