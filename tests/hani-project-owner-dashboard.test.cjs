'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {open,collect,normalizeCounters,normalizeAudit,liveWork}=require('../server-development/project-owner-dashboard.cjs');
const {serve}=require('../server-development/sequential-http.cjs');
const MAIN='a'.repeat(40),DOT='b'.repeat(40),CHAT='c'.repeat(40),BASE='d'.repeat(40);
const NOW=Date.parse('2026-12-19T11:15:00Z'),when='2026-12-19T11:10:00Z';
const work={shared_branch:'hani-v5-6-development',last_verified:'2026-12-19',owner:'Dot',status:'in-progress',active_scope:'Attendance',verified_release:{sha:DOT,full:101,rehearsal:102,deployment:103,external:104,verified_at_utc:when,regression_passed:54,regression_failed:0},parallel_chatgpt_checkpoint:{branch:'hani-v6-integrated-chatgpt-20261219',commit:CHAT,base:BASE,test_run:105,unit_passed:13,webkit_passed:2,failed:0,scope:'Notifications'},documentation_ci:{run:106,passed:53,failed:1,newer_dot_regression_result:{run:107,passed:54,failed:0}}};
const progress={as_of:'2026-12-19',historical_general_pct:84.1,counters:{principal:{done:6,total:25},corrections:{done:8,total:8},physical_device_acceptance:{done:0,total:36},infrastructure:{done:9,total:9},new_requests:{done:0,total:12},prior_deployment:{done:8,total:8}}};
function fakeSource({unavailable=false,old=false,partial=false,overlap=true,advanced=false,checkpoint=null,projectWork=work}={}){
 const calls=[];let broken=unavailable,liveDone=6,liveRuns=1;const fetcher=async(url,options)=>{
  calls.push(url);assert.equal(options.redirect,'error');assert.ok(!options.headers.Authorization);assert.match(url,/^https:\/\/(api\.github\.com\/repos|raw\.githubusercontent\.com)\/saarati-app\/school-records\//);
  if(broken)throw Error('network');
  const at=old?'2026-12-18T10:00:00Z':when;
  const reply=v=>new Response(JSON.stringify(v),{status:200,headers:{'content-type':'application/json'}});
  if(url.includes('/git/ref/heads/'))return reply({object:{sha:url.endsWith('hani-v5-6-development')?MAIN:advanced?BASE:CHAT}});
  if(url.includes('/WORK_STATUS.json'))return reply(projectWork);
  if(url.includes('/PROGRESS.json?minute='))return reply({...progress,counters:{...progress.counters,principal:{done:liveDone,total:25}}});
  if(url.includes('/actions/runs?'))return reply({total_count:liveRuns,workflow_runs:[{id:987,created_at:when,status:'completed',conclusion:'success'}]});
  if(url.endsWith('/PROGRESS.json'))return reply(progress);
  if(url.endsWith('/RELEASE_CHECKPOINT.json'))return reply(checkpoint||{});
  if(url.includes('/actions/runs/')){const id=Number(url.split('/').pop());if(partial&&id===105)return new Response(null,{status:503});return reply({id,head_sha:id===105?CHAT:DOT,status:id===105?'in_progress':'completed',conclusion:id===106?'failure':id===105?null:'success',updated_at:at,run_attempt:1,secret:'do-not-expose'})}
  if(url.includes('/commits?'))return reply([{sha:MAIN,commit:{committer:{date:at},message:'not returned'}}]);
  if(url.includes('/compare/'))return reply({files:[{filename:overlap?'shared.js':url.endsWith(MAIN)?'dot.js':'chat.js'}]});
  if(url.includes('/commits/')){const id=url.split('/').pop();return reply({sha:id,commit:{committer:{date:at}}})}
  throw Error('Unexpected request');
 };
 return {fetcher,calls,break:()=>{broken=true},change:()=>{liveDone=7;liveRuns=2}};
}
function poolFixture(){let active=true;const calls=[];return {calls,disable(){active=false},async query(sql,args){calls.push(args);return {rowCount:active&&args[0]==='owner'&&args[1]==='synthetic-school'?1:0}}}}
const env={HANI_PROJECT_OWNER_ACCOUNT:'owner',HANI_PROJECT_OWNER_SCHOOL:'synthetic-school',HANI_PILOT_RELEASE_SHA:DOT,HANI_PILOT_DEPLOYED_AT:when};
test('real-data model uses pinned shared documents, exact run IDs, no agent-running inference and independent counters',async()=>{
 const source=fakeSource();const data=await collect(source.fetcher,NOW);
 assert.equal(data.source.head,MAIN);assert.ok(source.calls.some(x=>x.includes(MAIN+'/docs/project/WORK_STATUS.json')));
 assert.equal(data.scopes[1].state,'test-in-progress');assert.equal(data.scopes[1].agentLive,'unknown');
 assert.equal(data.scopes[0].agentLive,'unknown');assert.equal(data.counters.principal.percent,24);
 assert.equal(data.historicalGeneralPct,84.1);assert.equal(data.programmingCompletionPct,null);
 assert.equal(data.tests.publishedRegression.passPercent,100);assert.equal(data.tests.chatgpt.passed,15);
 assert.equal(data.errors.openCount,null);assert.equal(data.errors.documentedIncident.resolution,'retest-passed');
 assert.equal(data.overlap,1);assert.equal(data.handovers[0].commit,MAIN);assert.doesNotMatch(JSON.stringify(data),/do-not-expose|not returned/);
});
test('old evidence, changed branch, unavailable run and missing counters are not treated as current or zero',async()=>{
 const source=fakeSource({old:true,partial:true,advanced:true,overlap:false});const data=await collect(source.fetcher,NOW);
 assert.equal(data.scopes[1].state,'stale');assert.equal(data.scopes[1].branchAdvanced,true);
 assert.equal(data.scopes[1].test,null);assert.ok(data.source.warnings.includes('run-unavailable:105'));
 assert.equal(data.overlap,0);assert.equal(normalizeCounters({}).principal.done,null);
 assert.equal(normalizeCounters({counters:{principal:{done:9,total:2}}}).principal.percent,null);
});
test('owner account must be explicitly configured, active, exact and role/school checked before GitHub is queried',async()=>{
 const pool=poolFixture(),source=fakeSource(),disabled=open({pool,env:{},fetcher:source.fetcher,readiness:async()=>{},clock:()=>NOW});
 assert.equal(await disabled.allowed({id:'owner'}),false);
 const shared=open({pool,env:{...env,HANI_PROJECT_OWNER_ACCOUNT:'acceptance-manager'},fetcher:source.fetcher});
 assert.equal(await shared.allowed({id:'acceptance-manager'}),false);await assert.rejects(disabled.data({id:'owner'}),e=>e.status===403);
 const dashboard=open({pool,env,fetcher:source.fetcher,readiness:async()=>{},clock:()=>NOW});
 await assert.rejects(dashboard.data({id:'manager-but-not-owner'}),e=>e.status===403);
 assert.equal(source.calls.length,0);assert.equal(await dashboard.allowed({id:'owner'}),true);assert.deepEqual(pool.calls.at(-1),['owner','synthetic-school']);
 pool.disable();await assert.rejects(dashboard.data({id:'owner'}),e=>e.status===403);
});
test('cache preserves evidence, reclassifies stale data, checks local readiness independently and retries safely',async()=>{
 let now=NOW,ready=true;const pool=poolFixture(),source=fakeSource();
 const dashboard=open({pool,env,fetcher:source.fetcher,readiness:async()=>{if(!ready)throw Error('private');},clock:()=>now});
 let d=await dashboard.data({id:'owner'});assert.equal(d.sourceStatus,'fresh');assert.equal(d.server.status,'ready');assert.equal(d.server.releaseMatch,true);
 const calls=source.calls.length;assert.equal(d.live.progress.counters.principal.done,6);assert.equal(d.live.activity.total,1);source.change();now+=10_000;d=await dashboard.data({id:'owner'});assert.equal(source.calls.length,calls+2);assert.equal(d.live.progress.counters.principal.done,7);assert.equal(d.live.activity.total,1);assert.equal(d.snapshot.counters.principal.done,6);now+=170_000;d=await dashboard.data({id:'owner'});assert.equal(d.live.activity.total,2);assert.equal(d.live.activity.counts.success,1);
 now=NOW+61*60_000;ready=false;source.break();d=await dashboard.data({id:'owner'});
 assert.equal(d.sourceStatus,'stale');assert.equal(d.snapshot.scopes[1].state,'stale');assert.equal(d.server.status,'not-ready');assert.equal(d.live.progress.status,'stale');assert.equal(d.live.activity.status,'stale');assert.doesNotMatch(JSON.stringify(d),/private/);
 let unavailable=open({pool,env,fetcher:fakeSource({unavailable:true}).fetcher,readiness:async()=>{},clock:()=>now});
 d=await unavailable.data({id:'owner'});assert.equal(d.sourceStatus,'unavailable');assert.equal(d.snapshot,null);assert.equal(d.server.status,'ready');
});
test('protected dashboard HTML, script and JSON deny non-owner and anonymous, even another manager; no-store on owner data',async()=>{
 const pool=poolFixture(),source=fakeSource(),dashboard=open({pool,env,fetcher:source.fetcher,readiness:async()=>{},clock:()=>NOW});
 let valid=true;
 const auth={verify:async(token)=>{if(!token||!valid)throw Object.assign(Error('Unauthorized'),{status:401});return {id:token.startsWith('a')?'owner':'other-manager'}}};
 const assets={'/api/signing/owner-project.html':{type:'text/html',body:Buffer.from('owner page')},'/api/signing/owner-project.js':{type:'text/javascript',body:Buffer.from('owner script')}};
 const srv=serve({},auth,assets,{ownerDashboard:dashboard,allowInsecureDevelopment:true});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 try{
  const call=(p,t)=>fetch('http://127.0.0.1:'+srv.address().port+p,{headers:t?{Cookie:'hani_session='+t.repeat(64)}:{}});
  for(const p of ['/api/signing/owner-project.html','/api/signing/owner-project.js','/api/signing/project-owner/dashboard']){
   assert.equal((await call(p)).status,401);assert.equal((await call(p,'b')).status,403);
  }
  assert.equal(source.calls.length,0);
  assert.deepEqual(await (await call('/api/signing/project-owner/access','b')).json(),{allowed:false});
  assert.deepEqual(await (await call('/api/signing/project-owner/access','a')).json(),{allowed:true});
  const html=await call('/api/signing/owner-project.html','a');assert.equal(html.status,200);assert.match(html.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  const res=await call('/api/signing/project-owner/dashboard','a');assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
  assert.equal((await res.json()).snapshot.counters.principal.done,6);const summary=await call('/api/signing/project-owner/summary','a');assert.equal(summary.status,200);assert.equal((await summary.json()).progress.counters.principal.done,6);assert.equal((await call('/api/signing/project-owner/summary','b')).status,403);assert.equal((await call('/api/signing/project-owner/summary')).status,401);
  valid=false;assert.equal((await call('/api/signing/project-owner/dashboard','a')).status,401);
 }finally{await new Promise(r=>srv.close(r))}
});
test('account disabled during source read does not receive snapshot',async()=>{
 const pool=poolFixture(),source=fakeSource();let first=true;
 const dashboard=open({pool,env,readiness:async()=>{},clock:()=>NOW,fetcher:async(...args)=>{if(first){first=false;pool.disable()}return source.fetcher(...args)}});
 await assert.rejects(dashboard.data({id:'owner'}),e=>e.status===403);
});

test('a verified release checkpoint supersedes older work status without reassigning historical test counts',async()=>{
 const source=fakeSource({checkpoint:{intent:'synthetic-staging-release-verified',exact_live_release:MAIN,deployment_run:108,external_verification_run:109,closed_at_utc:when}});
 const data=await collect(source.fetcher,NOW);
 assert.equal(data.documentedRelease.sha,MAIN);assert.equal(data.tests.external.id,109);assert.equal(data.tests.publishedRegression.expectedCommit,DOT);
});




test('audit subdivisions retain distinct historic evidence and reject inconsistent counts',()=>{
 const keys=['partial','review','missing','automated','deferred'];
 const groups=Array.from({length:12},(_,i)=>({id:'إغلاق-'+String(i+1).padStart(2,'0'),label:'مسار '+(i+1),priority:'P0',total:2,counts:Object.fromEntries(keys.map(k=>[k,k==='partial'?1:k==='automated'?1:0]))}));
 const audit={as_of:'2026-12-19',source:'synthetic fixture',total:24,groups};
 const r=normalizeAudit(audit);assert.equal(r.total,24);assert.equal(r.counts.partial,12);assert.equal(r.counts.automated,12);assert.equal(r.groups.length,12);assert.equal(normalizeAudit({...audit,total:25}),null);assert.equal(normalizeAudit({...audit,groups:[groups[0],...groups.slice(0,11)]}),null);assert.equal(liveWork({shared_branch:'other'}),null);assert.equal(liveWork({...work,active_checkpoint:{commit:CHAT,branch:'test-branch',run:14,status:'recorded'}}).agentRuntime,'unknown');
});

test('ChatGPT primary preserves Dot monitoring as distinct historical scope without agent runtime claims',async()=>{
 const projectWork={...work,owner:'Muhammad and main ChatGPT conversation (primary development); Dot independent read-only monitoring',handover_log:[{agent:'Dot',kind:'staging-deployed',commit:DOT,branch:'hani-v5-6-development',at:when}]};
 const d=await collect(fakeSource({projectWork}).fetcher,NOW);
 assert.equal(d.scopes[0].agent,'ChatGPT');const dot=d.scopes.find(s=>s.agent==='Dot');assert.ok(dot);assert.equal(dot.agentLive,'unknown');assert.match(dot.scope,/مراقبة مستقلة/);
});
