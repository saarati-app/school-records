'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {collect,collectLiveProgress,collectActivity}=require('../server-development/project-owner-dashboard.cjs');
test('read the actual public GitHub project evidence and current run metadata without credentials',{skip:process.env.HANI_OWNER_LIVE_SOURCE!=='1',timeout:60000},async()=>{
 const d=await collect(globalThis.fetch,Date.now());
 assert.match(d.source.head,/^[a-f0-9]{40}$/);
 assert.equal(d.source.repository,'saarati-app/school-records');
 assert.ok(d.counters.principal.total>0);
 assert.ok(d.scopes.some(s=>s.agent==='Dot')&&d.scopes.some(s=>s.agent==='ChatGPT'));
 assert.ok(d.tests.external?.id&&d.tests.external?.updatedAt,'External run evidence must be available');
 assert.ok(d.scopes.every(s=>s.agentLive==='unknown'));
 console.log('Pinned project reference '+d.source.head.slice(0,7)+'; external run '+d.tests.external.id+'; no credentials, no agent-running inference.');
});

test('actual minute progress and recent workflow source return validated counters',{skip:process.env.HANI_OWNER_LIVE_SOURCE!=='1',timeout:30000},async()=>{const now=Date.now(),[p,a]=await Promise.all([collectLiveProgress(fetch,now),collectActivity(fetch,now)]);assert.ok(p.counters.principal.total>0);assert.equal(p.counters.principal.remaining,p.counters.principal.total-p.counters.principal.done);assert.ok(Number.isSafeInteger(a.total));assert.ok(a.sampleSize<=30);assert.equal(Object.values(a.counts).reduce((x,y)=>x+y,0),a.sampleSize);console.log('Actual project progress and GitHub Actions feed verified; no simulated counts.');});
