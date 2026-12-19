'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {collect,collectLiveProgress,collectActivity}=require('../server-development/project-owner-dashboard.cjs');
// CI alone may fall back to its read-only repository token after public REST rate limits. Runtime never receives this token.
async function liveFetch(url,options){const r=await fetch(url,options);const token=process.env.HANI_OWNER_CI_GITHUB_TOKEN;if(!token||![403,429].includes(r.status)||!url.startsWith('https://api.github.com/repos/saarati-app/school-records/'))return r;console.log('Public GitHub REST temporarily unavailable; retrying real read with scoped CI token.');return fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+token},redirect:'error'})}
test('read actual GitHub project evidence and current run metadata',{skip:process.env.HANI_OWNER_LIVE_SOURCE!=='1',timeout:60000},async()=>{
 const d=await collect(liveFetch,Date.now());
 assert.match(d.source.head,/^[a-f0-9]{40}$/);
 assert.equal(d.source.repository,'saarati-app/school-records');
 assert.ok(d.counters.principal.total>0);
 assert.ok(d.scopes.some(s=>s.agent==='Dot')&&d.scopes.some(s=>s.agent==='ChatGPT'));
 assert.ok(d.tests.external?.id&&d.tests.external?.updatedAt,'External run evidence must be available');
 assert.ok(d.scopes.every(s=>s.agentLive==='unknown'));
 console.log('Pinned project reference '+d.source.head.slice(0,7)+'; external run '+d.tests.external.id+'; no agent-running inference.');
});

test('actual short-interval progress and recent workflow source return validated counters',{skip:process.env.HANI_OWNER_LIVE_SOURCE!=='1',timeout:30000},async()=>{const now=Date.now(),[p,a]=await Promise.all([collectLiveProgress(liveFetch,now),collectActivity(liveFetch,now)]);assert.ok(p.counters.principal.total>0);assert.equal(p.counters.principal.remaining,p.counters.principal.total-p.counters.principal.done);assert.ok(Number.isSafeInteger(a.total));assert.ok(a.sampleSize<=30);assert.equal(Object.values(a.counts).reduce((x,y)=>x+y,0),a.sampleSize);console.log('Actual project progress and GitHub Actions feed verified; no simulated counts.');});
