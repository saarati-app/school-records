'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const period=require('../extension/period.js'),worker=require('../extension/worker.js');
test('browser worker and coded-status share one approved period calculator',()=>{
 assert.equal(worker.approvedPeriod,period.approvedPeriod);
 assert.deepEqual(period.approvedPeriod(null,{latestDay:'2027-01-08',termFrom:'2027-01-01'},new Date('2027-01-10T06:00Z')),{from:'2027-01-03',to:'2027-01-09'});
 assert.deepEqual(period.approvedPeriod(null,{latestDay:'2027-01-04'},new Date('2027-01-04T21:01Z')),{from:'2027-01-03',to:'2027-01-04'});
 assert.deepEqual(period.approvedPeriod(null,{latestDay:'2027-01-06'},new Date('2027-01-07T06:00Z')),{from:'2027-01-04',to:'2027-01-06'});
 assert.deepEqual(period.approvedPeriod(null,{latestDay:'2027-01-08',pendingDay:'2026-12-01',termFrom:'2027-01-01'},new Date('2027-01-10T06:00Z')),{from:'2026-12-01',to:'2027-01-09'});
 assert.deepEqual(period.approvedPeriod(null,{termFrom:'2027-01-08'},new Date('2027-01-10T06:00Z')),{from:'2027-01-08',to:'2027-01-09'});
 assert.throws(()=>period.approvedPeriod(null,{termFrom:'2027-01-10'},new Date('2027-01-10T06:00Z')),/range/);
 assert.throws(()=>period.approvedPeriod(null,{pendingDay:'2025-12-01'},new Date('2027-01-10T06:00Z')),/range/);
 assert.throws(()=>period.approvedPeriod({from:'2027-01-10',to:'2027-01-10'},null,new Date('2027-01-10T06:00Z')),/أيامًا سابقة فقط/);
});
