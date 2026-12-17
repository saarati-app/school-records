'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {waitForDatabase}=require('../server-development/startup-recovery.cjs');
test('startup recovers after transient network failure without replaying writes',async()=>{
 let n=0;const delays=[];await waitForDatabase(async()=>{if(++n<3)throw Object.assign(Error('offline'),{code:'ECONNREFUSED'})},{attempts:4,sleep:async ms=>delays.push(ms)});
 assert.equal(n,3);assert.deepEqual(delays,[1000,2000]);
});
test('startup fails closed on bad certificate, password or missing schema',async()=>{
 for(const code of ['CERT_HAS_EXPIRED','28P01','missing-schema']){let n=0;await assert.rejects(waitForDatabase(async()=>{n++;throw Object.assign(Error('failure'),{code})},{attempts:4,sleep:async()=>{}}));assert.equal(n,1)}
});
test('startup retries are bounded',async()=>{let n=0;await assert.rejects(waitForDatabase(async()=>{n++;throw Object.assign(Error('offline'),{code:'57P03'})},{attempts:4,sleep:async()=>{}}));assert.equal(n,4)});
