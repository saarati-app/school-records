'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{ready,ingest}=require('../windows/local-approved.cjs');
const origin='https://example.invalid',registry='e'.repeat(64),receipt='a'.repeat(64);
const req={action:'import',attendance:'fixture-a.xlsx',permissions:'fixture-p.xlsx',from:'2027-01-03',to:'2027-01-03'};
const status={registry,bindings:[{code:1,account:'fixture-one'}]};
const data={id:receipt,from:req.from,to:req.to,attendanceDigest:'b'.repeat(64),permissionDigest:'c'.repeat(64),attendance:[{teacher:1,day:req.from,state:'present',arrival:'07:00',departure:'11:33'}],permissions:[]};
test('native approved processor sends only coded envelope from local pair and rejects unprovisioned destination',()=>{
 const calls=[]; const run=(action,payload)=>{calls.push(action);if(action==='approved-status')return status;if(action==='approved-receive'){assert.equal(payload.attendance,'LOCAL-RAW');assert.equal(payload.permissions,'LOCAL-RAW');return {id:receipt}}if(action==='approved-read')return data;throw Error('unexpected')};
 assert.throws(()=>ready('http://example.invalid',run));
 const result=ingest(req,origin,run,()=> 'LOCAL-RAW');
 assert.equal(result.mode,'approved-coded');
 assert.deepEqual(calls,['approved-status','approved-receive','approved-read','approved-status']);
 assert.equal(result.envelope.attendance[0].teacher,1);
 assert.doesNotMatch(JSON.stringify(result),/fixture-one|LOCAL-RAW|fixture-a.xlsx/);
});
test('native approved processor rejects code registry swap and raw metadata',()=>{
 let i=0;
 const run=action=>action==='approved-status'?{...status,registry:++i===1?registry:'f'.repeat(64)}:action==='approved-receive'?{id:receipt}:data;
 assert.throws(()=>ingest(req,origin,run,()=> 'RAW'),/Registry changed/);
 const bad=action=>action==='approved-status'?status:action==='approved-receive'?{id:receipt}:{...data,name:'RAW'};
 assert.throws(()=>ingest(req,origin,bad,()=> 'RAW'),/Unexpected local pair properties/);
});
test('extension requires destination pinned in the package manifest, not just native reply',()=>{
 const {approvedOrigin}=require('../extension/worker.js'),status={mode:'approved-coded',origin,registry,codes:[1]};
 assert.equal(approvedOrigin(status,{host_permissions:[origin+'/*']}),origin);
 for(const manifest of [{host_permissions:['<all_urls>']},{host_permissions:['https://*.invalid/*']},{host_permissions:['https://hather-ui.moe.gov.sa/*','http://127.0.0.1/*']}])assert.throws(()=>approvedOrigin(status,manifest),/unreviewed destination/);
});
test('approved default resumes last accepted day across year and respects explicit period',()=>{
 const {approvedPeriod}=require('../extension/worker.js'),now=new Date('2027-01-02T03:00:00Z');
 assert.deepEqual(approvedPeriod(null,{latestDay:'2026-12-30',termFrom:'2026-12-01'},now),{from:'2026-12-30',to:'2027-01-02'});
 assert.deepEqual(approvedPeriod(null,{latestDay:null,termFrom:'2026-12-01'},now),{from:'2026-12-01',to:'2027-01-02'});
 assert.deepEqual(approvedPeriod({from:'2026-12-15',to:'2026-12-31'},{latestDay:'2027-01-01'},now),{from:'2026-12-15',to:'2026-12-31'});
 assert.throws(()=>approvedPeriod(null,{latestDay:'2025-12-01'},now),/range/);
});
