'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const period=require('../extension/period.js');
const now=new Date('2026-12-31T21:05:00Z');
test('Riyadh rollover and optional cross-month selection',()=>{
 assert.deepEqual(period(null,now),{from:'2027-01-01',to:'2027-01-01'});
 const selection={from:'2026-12-25',to:'2027-01-01'};
 assert.deepEqual(period(selection,now),selection);
});
test('bad, future, reversed and excessive intervals fail closed',()=>{
 for(const [from,to] of [['2026-02-29','2026-03-01'],['2027-01-01','2027-01-02'],['2026-12-05','2026-12-04'],['2025-01-01','2027-01-01'],['','']])
  assert.throws(()=>period({from,to},now));
});
