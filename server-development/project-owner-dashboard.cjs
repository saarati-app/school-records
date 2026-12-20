'use strict';
// Read-only owner dashboard. No credentials are sent to GitHub; only fixed public repository endpoints.
const REPO='saarati-app/school-records', SHARED='hani-v5-6-development';
const API='https://api.github.com/repos/'+REPO, RAW='https://raw.githubusercontent.com/'+REPO;
const REF=/^[a-zA-Z0-9][a-zA-Z0-9/_-]{0,99}$/, SHA=/^[a-f0-9]{40}$/, ID=/^[a-zA-Z0-9_-]{1,128}$/;
const taskEvidence=require('./project-task-evidence.cjs');
const engineCounters=require('./project-owner-engine-counters.cjs');
const COUNTERS=['principal','corrections','infrastructure','prior_deployment','new_requests','physical_device_acceptance','student_historical','base_paths_historical'];
const CACHE_MS=60*60*1000, RETRY_MS=10*60*1000, RECENT_MS=30*60*1000, MAX_BYTES=768*1024;
const PROGRESS_MS=10000, ACTIVITY_MS=3*60000;
const iso=(v)=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(v)&&Number.isFinite(Date.parse(v))?v:null;
const day=(v)=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))?v:null;
const sha=(s)=>typeof s==='string'&&SHA.test(s)?s:null;
const branch=(s)=>typeof s==='string'&&REF.test(s)&&!s.includes('//')&&!s.endsWith('/')?s:null;
const num=(s)=>Number.isSafeInteger(s)&&s>=0?s:null;
const runId=(s)=>Number.isSafeInteger(s)&&s>0?s:null;
const pct=(a,b)=>a!==null&&b!==null&&b>0&&a<=b?Math.round(a/b*1000)/10:null;
const fixedUrl=(path)=>'https://github.com/'+REPO+'/'+path;
const safeText=(s)=>typeof s==='string'?s.replace(/[\x00-\x1f\x7f]/g,' ').replace(/https?:\/\/\S+/gi,'[رابط]').replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,'[عنوان]').replace(/(?:gh[pousr]_[a-zA-Z0-9]+|github_pat_[a-zA-Z0-9_]+|sk-[a-zA-Z0-9_-]+|(?:token|password|secret|api[_ -]?key)\s*[:=]\s*\S+)/gi,'[محجوب]').slice(0,250):null;
function fail(status,message){return Object.assign(Error(message),{status})}
async function jsonFrom(fetcher,url){
 const response=await fetcher(url,{headers:{Accept:'application/vnd.github+json','User-Agent':'Hani-V6-owner-dashboard'},redirect:'error',signal:AbortSignal.timeout(8500)});
 if(!response.ok)throw Error('Source unavailable');
 const len=Number(response.headers.get('content-length')||0);if(len>MAX_BYTES)throw Error('Source too large');
 if(!response.body)throw Error('Empty source');
 let total=0;const chunks=[];const reader=response.body.getReader();
 try{while(true){const item=await reader.read();if(item.done)break;total+=item.value.byteLength;if(total>MAX_BYTES){await reader.cancel();throw Error('Source too large')}chunks.push(Buffer.from(item.value))}}
 finally{reader.releaseLock()}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
const sourceRun=(run,id)=>run&&run.id===id?{
 id,commit:sha(run.head_sha),status:['queued','in_progress','completed','waiting','requested','pending'].includes(run.status)?run.status:'unknown',
 conclusion:['success','failure','cancelled','skipped','timed_out','action_required','neutral','stale'].includes(run.conclusion)?run.conclusion:null,
 updatedAt:iso(run.updated_at),attempt:num(run.run_attempt),url:fixedUrl('actions/runs/'+id)
}:null;
function normalizeCounters(progress){
 return Object.fromEntries(COUNTERS.map(k=>{
  const c=progress?.counters?.[k],done=num(c?.done),total=num(c?.total),percent=pct(done,total);
  return [k,{done:percent===null?null:done,total:percent===null?null:total,remaining:percent===null?null:total-done,percent}];
 }));
}
const AUDIT_KEYS=['partial','review','missing','automated','deferred'];
function normalizeAudit(audit){
 if(!audit||!day(audit.as_of)||!Array.isArray(audit.groups)||audit.groups.length!==12||num(audit.total)===null)return null;
 const seen=new Set(),groups=[];const counts=Object.fromEntries(AUDIT_KEYS.map(k=>[k,0]));
 for(const g of audit.groups){
  if(!g||typeof g.id!=='string'||!/^إغلاق-(0[1-9]|1[0-2])$/.test(g.id)||seen.has(g.id)||!['P0','P1','مؤجل'].includes(g.priority)||num(g.total)===null||!g.label||!g.counts)return null;
  const c=Object.fromEntries(AUDIT_KEYS.map(k=>[k,num(g.counts[k])]));if(AUDIT_KEYS.some(k=>c[k]===null)||Object.values(c).reduce((a,b)=>a+b,0)!==g.total)return null;
  seen.add(g.id);for(const k of AUDIT_KEYS)counts[k]+=c[k];groups.push({id:g.id,label:safeText(g.label),priority:g.priority,total:g.total,counts:c});
 }
 if(groups.reduce((sum,g)=>sum+g.total,0)!==audit.total)return null;
 return {asOf:audit.as_of,source:safeText(audit.source),total:audit.total,counts,groups};
}
function liveWork(work){
 if(work?.shared_branch!==SHARED)return null;
 const rel=work.verified_release||{},candidate=work.native_v5_canonical_checkpoint||{};const x=work.active_checkpoint||(iso(rel.verified_at_utc)&&(!iso(candidate.verified_at)||Date.parse(rel.verified_at_utc)>=Date.parse(candidate.verified_at))?{commit:rel.sha,branch:SHARED,run:rel.full,recorded_at:rel.verified_at_utc,status:work.status}:candidate);
 return {recordDay:day(work.last_verified),scope:safeText(work.active_scope),status:safeText(work.status),checkpoint:sha(x.commit),branch:branch(x.branch),run:runId(x.run),recordedAt:iso(x.verified_at||x.recorded_at),recordedStatus:safeText(x.status),agentRuntime:'unknown'};
}
function documentedTest({passed,failed,run,expectedCommit},actual){
 const p=num(passed),f=num(failed),count=p!==null&&f!==null?p+f:null;
 // Stored counts describe the recorded test, not the current rerun. On mismatch do not equate the evidence.
 return {passed:p,failed:f,total:count,passPercent:pct(p,count),run:runId(run),actual:actual||null,
 expectedCommit:sha(expectedCommit),verified:!!actual&&!!sha(expectedCommit)&&actual.commit===expectedCommit&&actual.status==='completed'&&actual.conclusion==='success'&&f===0};
}
async function collect(fetcher,now){
 const warnings=[];
 async function optional(url,label){try{return await jsonFrom(fetcher,url)}catch{warnings.push(label);return null}}
 const ref=await jsonFrom(fetcher,API+'/git/ref/heads/'+SHARED),head=sha(ref?.object?.sha);if(!head)throw Error('Invalid branch head');
 const [work,progress]=await Promise.all([jsonFrom(fetcher,RAW+'/'+head+'/docs/project/WORK_STATUS.json'),jsonFrom(fetcher,RAW+'/'+head+'/docs/project/PROGRESS.json')]);
 if(!work||work.shared_branch!==SHARED||!progress?.counters)throw Error('Invalid project record');
 const release=work.verified_release||{},checkpoint=await optional(RAW+'/'+head+'/docs/project/RELEASE_CHECKPOINT.json','release-checkpoint-unavailable'),chat=work.parallel_chatgpt_checkpoint||{},dashboard=work.owner_dashboard_checkpoint||{};
 const dc=work.documentation_ci||{},ret=dc.newer_dot_regression_result||{};
 const verifiedCheckpoint=checkpoint?.intent==='synthetic-staging-release-verified'&&sha(checkpoint.exact_live_release)&&runId(checkpoint.deployment_run)&&runId(checkpoint.external_verification_run)?checkpoint:null;
 const testIds=[verifiedCheckpoint?.deployment_run,verifiedCheckpoint?.external_verification_run,...(Array.isArray(verifiedCheckpoint?.application_flow_evidence)?verifiedCheckpoint.application_flow_evidence.slice(0,10):[]),release.full,release.rehearsal,release.expanded_ui,release.webkit_pg,release.notification,release.deployment,release.external,chat.test_run,dashboard.test_run,dc.run,ret.run].map(runId).filter(Boolean);
 const unique=[...new Set(testIds)];
 const runResults=await Promise.all(unique.map(id=>optional(API+'/actions/runs/'+id,'run-unavailable:'+id)));
 const runs=Object.fromEntries(unique.map((id,i)=>[id,sourceRun(runResults[i],id)]));
 const current=verifiedCheckpoint&&runs[verifiedCheckpoint.deployment_run]?.conclusion==='success'&&runs[verifiedCheckpoint.external_verification_run]?.conclusion==='success'?verifiedCheckpoint:null;
 if(verifiedCheckpoint&&!current)warnings.push('release-checkpoint-not-verified');
 const currentSha=sha(current?.exact_live_release)||sha(release.sha)||sha(work.staging_deployed_sha);
 const handovers=await optional(API+'/commits?sha='+encodeURIComponent(SHARED)+'&path=docs%2Fproject%2FWORK_STATUS.json&per_page=5','handover-unavailable');
 const history=Array.isArray(handovers)?handovers.slice(0,5).map(c=>({commit:sha(c.sha),at:iso(c.commit?.committer?.date),url:sha(c.sha)?fixedUrl('commit/'+c.sha):null})).filter(x=>x.commit&&x.at):[];
 const handoverLog=Array.isArray(work.handover_log)?work.handover_log.slice(-12).map(e=>({agent:['ChatGPT','Dot'].includes(e.agent)?e.agent:null,kind:['checkpoint','staging-deployed','handover'].includes(e.kind)?e.kind:null,commit:sha(e.commit),at:iso(e.at),branch:branch(e.branch)})).filter(e=>e.agent&&e.kind&&e.commit&&e.at):[];

 const dotEntry=Array.isArray(work.handover_log)?work.handover_log.slice().reverse().find(e=>e.agent==='Dot'&&sha(e.commit)&&branch(e.branch)):null;
 const scopes=[
  {agent:typeof work.owner==='string'&&work.owner.startsWith('Dot')?'Dot':'ChatGPT',source:work,branch:SHARED,commit:currentSha||sha(work.verified_code_base),test:runId(current?.external_verification_run)||runId(release.full),scope:safeText(current?.scope||work.active_scope),documented:typeof work.owner==='string'&&/Dot|ChatGPT/.test(work.owner)},
  ...(typeof work.owner==='string'&&!work.owner.startsWith('Dot')&&dotEntry?[{agent:'Dot',source:dotEntry,branch:branch(dotEntry.branch),commit:sha(dotEntry.commit),test:null,scope:'مراقبة مستقلة؛ آخر نقطة عمل موثقة، لا دليل على تشغيل البرمجة حاليًا',documented:true}]:[]),
  {agent:'ChatGPT',source:chat,branch:branch(chat.branch),commit:sha(chat.commit),test:runId(chat.test_run),scope:safeText(chat.scope),documented:!!chat.commit},
  ...(dashboard.commit?[{agent:'ChatGPT',source:dashboard,branch:branch(dashboard.branch),commit:sha(dashboard.commit),test:runId(dashboard.test_run),scope:safeText(dashboard.scope),documented:true}]:[])
 ];
 // No agent's runtime is inferred from a stored 'in-progress' label. CI is its own activity.
 const details=await Promise.all(scopes.map(async s=>{
  let tip=s.branch===SHARED?head:null;
  const commit=s.commit?await optional(API+'/commits/'+s.commit,'commit-unavailable:'+s.agent):null;
  if(s.branch&&s.branch!==SHARED){const r=await optional(API+'/git/ref/heads/'+s.branch.split('/').map(encodeURIComponent).join('/'),'branch-unavailable:'+s.agent);tip=sha(r?.object?.sha)}
  const at=commit&&commit.sha===s.commit?iso(commit.commit?.committer?.date):null;
  const test=runs[s.test]||null, testAt=test?.updatedAt||null;
  const activityTimes=[at,testAt].filter(Boolean).map(Date.parse).filter(t=>t<=now+60000);
  const recentAt=activityTimes.length?new Date(Math.max(...activityTimes)).toISOString():null;
  const recent=recentAt!==null&&now-Date.parse(recentAt)<=RECENT_MS;
  const advanced=tip&&s.commit?tip!==s.commit:null;
  return {agent:s.agent,scope:s.scope,branch:s.branch,branchHead:tip,checkpoint:s.commit,
   commitAt:at,lastEvidenceAt:recentAt,recentEvidence:recent,agentLive:'unknown',documented:s.documented,
   state:!recentAt?'unknown':!recent?'stale':test?.status==='in_progress'?'test-in-progress':'recent-evidence',
   branchAdvanced:advanced,test,url:s.branch?fixedUrl('tree/'+s.branch.split('/').map(encodeURIComponent).join('/')):null};
 }));
 // Compare tracked changes only when both refs are known; overlap is a review flag, not a merge-conflict claim.
 let overlap=null,overlapBranch=null;
 const chatBranch=details.slice().reverse().find(s=>s.agent==='ChatGPT'&&s.branch&&s.branch!==SHARED);
 if(chatBranch&&chatBranch.branchHead){
  overlapBranch=chatBranch.branch;
  const [left,right]=await Promise.all([optional(API+'/compare/'+chatBranch.branchHead+'...'+head,'comparison-unavailable:shared'),optional(API+'/compare/'+head+'...'+chatBranch.branchHead,'comparison-unavailable:chatgpt')]);
  if(['ahead','identical'].includes(left?.status)&&left.behind_by===0)chatBranch.integrationStatus='merged-in-shared';
  else if(left?.status==='diverged')chatBranch.integrationStatus='diverged';
  else if(left?.status==='behind')chatBranch.integrationStatus='pending-integration';
  if(Array.isArray(left?.files)&&Array.isArray(right?.files)&&left.files.length<300&&right.files.length<300){
   const paths=new Set(left.files.map(f=>f.filename));overlap=right.files.filter(f=>paths.has(f.filename)).length;
  }
 }
 const counters=normalizeCounters(progress);
 const historical=typeof progress.historical_general_pct==='number'&&progress.historical_general_pct>=0&&progress.historical_general_pct<=100?progress.historical_general_pct:null;
 const errors={historicalCorrections:counters.corrections,documentedIncident:runId(dc.run)?{
  originalRun:runId(dc.run),failed:num(dc.failed),passed:num(dc.passed),retest:runId(ret.run),retestPassed:num(ret.passed),
  retestFailed:num(ret.failed),resolution:ret.failed===0&&runs[ret.run]?.conclusion==='success'?'retest-passed':'not-verified'
 }:null,openCount:null};
 const tests={
  publishedRegression:documentedTest({passed:release.regression_passed??release.browser_passed,failed:release.regression_failed??release.browser_failed,run:release.full,expectedCommit:release.sha},runs[release.full]),
  postgresWebkit:documentedTest({passed:release.webkit_pg_passed,failed:release.webkit_pg_failed,run:release.webkit_pg,expectedCommit:release.sha},runs[release.webkit_pg]),
  publishedNotification:documentedTest({passed:release.notification_passed,failed:release.notification_failed,run:release.notification,expectedCommit:release.sha},runs[release.notification]),
  stagingRehearsal:runs[release.rehearsal]||null,
  expandedUi:runs[release.expanded_ui]||null,
  deployment:runs[current?.deployment_run||release.deployment]||null,
  external:runs[current?.external_verification_run||release.external]||null,
  chatgpt:documentedTest({passed:num(chat.unit_passed)!==null&&num(chat.webkit_passed)!==null?chat.unit_passed+chat.webkit_passed:null,failed:chat.failed,run:chat.test_run,expectedCommit:chat.commit},runs[chat.test_run]),
  ownerDashboard:dashboard.commit?documentedTest({passed:num(dashboard.passed),failed:dashboard.failed,run:dashboard.test_run,expectedCommit:dashboard.tested_commit||dashboard.commit},runs[dashboard.test_run]):null,
  previousRegression:documentedTest({passed:ret.passed,failed:ret.failed,run:ret.run,expectedCommit:ret.commit},runs[ret.run])
 };
 return {source:{repository:REPO,branch:SHARED,head,recordDay:day(work.last_verified),progressDay:day(progress.as_of),githubCheckedAt:new Date(now).toISOString(),warnings},scopes:details,overlap,overlapBranch,
  counters,taskLedger:taskEvidence.assess(taskEvidence.normalize(work.upload_tasks),runs,current),audit:normalizeAudit(progress.audit_snapshot),historicalGeneralPct:historical,programmingCompletionPct:null,tests,errors,handovers:history,handoverLog,
  documentedRelease:{sha:currentSha,at:iso(current?.closed_at_utc)||iso(release.verified_at_utc),scope:'synthetic staging only'},
  links:{repository:fixedUrl(''),master:fixedUrl('blob/'+head+'/docs/project/PROJECT_MASTER.md'),workStatus:fixedUrl('blob/'+head+'/docs/project/WORK_STATUS.json'),progress:fixedUrl('blob/'+head+'/docs/project/PROGRESS.json'),tests:fixedUrl('blob/'+head+'/docs/project/TEST_RESULTS.md'),handover:fixedUrl('blob/'+head+'/docs/project/HANDOVER.md')}};
}
// Minute-level progress reads do not consume GitHub's unauthenticated REST quota.
// The heavy pinned evidence remains independently cached; recent workflow activity has its own modest REST budget.
function riyadhDayStart(now){
 const d=new Date(now+3*3600000);d.setUTCHours(0,0,0,0);
 return new Date(d.getTime()-3*3600000).toISOString().replace('.000Z','Z');
}
async function collectLiveProgress(fetcher,now){
 const minute=Math.floor(now/PROGRESS_MS); // cache-busting 10-second window, not a REST request
 const [progress,work]=await Promise.all([jsonFrom(fetcher,RAW+'/'+SHARED+'/docs/project/PROGRESS.json?minute='+minute),jsonFrom(fetcher,RAW+'/'+SHARED+'/docs/project/WORK_STATUS.json?minute='+minute).catch(()=>null)]);
 if(!progress?.counters||typeof progress.counters!=='object')throw Error('Invalid progress');
 return {checkedAt:new Date(now).toISOString(),recordDay:day(progress.as_of),counters:normalizeCounters(progress),audit:normalizeAudit(progress.audit_snapshot),work:liveWork(work),taskLedger:taskEvidence.normalize(work?.upload_tasks),historicalGeneralPct:typeof progress.historical_general_pct==='number'&&progress.historical_general_pct>=0&&progress.historical_general_pct<=100?progress.historical_general_pct:null};
}
async function collectActivity(fetcher,now){
 const start=riyadhDayStart(now);
 const data=await jsonFrom(fetcher,API+'/actions/runs?per_page=30&created='+encodeURIComponent('>='+start));
 if(!Array.isArray(data?.workflow_runs)||!Number.isSafeInteger(data.total_count)||data.total_count<0)throw Error('Invalid activity');
 const rows=data.workflow_runs.slice(0,30).filter(r=>runId(r?.id)&&iso(r.created_at)&&Date.parse(r.created_at)>=Date.parse(start)&&Date.parse(r.created_at)<=now+60000);
 const distinct=[...new Map(rows.map(r=>[r.id,r])).values()];
 const counts={success:0,failure:0,active:0,other:0},workflows=new Map();
 for(const r of distinct){
  const state=['queued','in_progress','waiting','requested','pending'].includes(r.status)?'active':r.status==='completed'&&r.conclusion==='success'?'success':r.status==='completed'&&['failure','timed_out','startup_failure'].includes(r.conclusion)?'failure':'other';
  counts[state]++;const key=num(r.workflow_id)??safeText(r.name)??'unknown';
  if(!workflows.has(key))workflows.set(key,{key:String(key),name:safeText(r.name)||'اختبار غير مسمى',total:0,counts:{success:0,failure:0,active:0,other:0},latest:null});
  const g=workflows.get(key);g.total++;g.counts[state]++;const at=iso(r.updated_at)||iso(r.created_at);
  if(!g.latest||Date.parse(at)>Date.parse(g.latest.at))g.latest={id:r.id,at,commit:sha(r.head_sha),state,url:fixedUrl('actions/runs/'+r.id)};
 }

 return {checkedAt:new Date(now).toISOString(),dayStart:start,total:data.total_count,sampleSize:distinct.length,distinctCommits:new Set(distinct.map(r=>sha(r.head_sha)).filter(Boolean)).size,counts,workflows:[...workflows.values()]};
}
function liveCache(read,interval,clock){
 let value=null,attempt=null,pending=null,failed=false;
 return async(fetcher)=>{
  const now=clock();
  if(pending)await pending;
  else if(attempt===null||now-attempt>=interval){
   attempt=now;pending=read(fetcher,now).then(v=>{value=v;failed=false}).catch(()=>{failed=true}).finally(()=>{pending=null});
   await pending;
  }
  const fresh=value&&!failed&&clock()-Date.parse(value.checkedAt)<interval;
  return {status:!value?'unavailable':fresh?'fresh':'stale',...(value||{})};
 };
}
function open({pool,env={},readiness,fetcher=globalThis.fetch,clock=Date.now}){
 const account=env.HANI_PROJECT_OWNER_ACCOUNT,school=env.HANI_PROJECT_OWNER_SCHOOL,initialHash=env.HANI_PROJECT_OWNER_INITIAL_HASH;
 if(initialHash!==undefined&&!/^[a-f0-9]{128}$/.test(initialHash))throw Error('Invalid private owner activation configuration');
 const configured=typeof account==='string'&&ID.test(account)&&account!=='acceptance-manager'&&typeof school==='string'&&ID.test(school);
 let cache=null,pending=null,lastAttempt=null,sourceError=false;
 const progressLive=liveCache(collectLiveProgress,PROGRESS_MS,clock),activityLive=liveCache(collectActivity,ACTIVITY_MS,clock);
 async function allowed(actor){if(!configured||!actor||actor.id!==account)return false;try{const q=await pool.query("SELECT 1 FROM hani_sign_accounts a JOIN hani_project_owner_grant g ON g.account=a.id AND g.school=a.school WHERE a.id=$1 AND a.school=$2 AND a.role='manager' AND a.active=true AND g.enabled=true AND g.singleton=true",[account,school]);return q.rowCount===1}catch(e){if(e.code==='42P01')return false;throw e}}
 async function needsActivation(actor){
  if(!initialHash||!configured||actor?.id!==account)return false;
  const q=await pool.query('SELECT 1 FROM hani_sign_credentials WHERE account=$1 AND secret_hash=$2',[account,initialHash]);
  return q.rowCount===1;
 }
 async function activate(actor,newPassword){
  if(!initialHash||!await allowed(actor))throw fail(403,'Owner activation refused');
  require('./password-policy.cjs').validatePassword(newPassword,account);
  const {randomBytes,scrypt}=require('node:crypto'),derive=require('node:util').promisify(scrypt);
  const salt=randomBytes(24).toString('hex'),hash=(await derive(newPassword,salt,64)).toString('hex');
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   const result=await c.query("UPDATE hani_sign_credentials k SET salt=$2,secret_hash=$3,failures=0,blocked_until=NULL FROM hani_project_owner_grant g,hani_sign_accounts a WHERE k.account=$1 AND k.secret_hash=$4 AND a.id=k.account AND a.active AND a.role='manager' AND a.school=$5 AND g.account=a.id AND g.school=a.school AND g.singleton AND g.enabled",[account,salt,hash,initialHash,school]);
   if(result.rowCount!==1)throw fail(403,'Owner activation refused');
   await c.query('DELETE FROM hani_sign_sessions WHERE account=$1',[account]);
   await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 async function records(){try{const q=await pool.query('SELECT (SELECT count(*)::int FROM hani_sign_records WHERE school=$1) AS saved,(SELECT count(*)::int FROM hani_sign_pdf_archive p JOIN hani_sign_records r ON r.id=p.record WHERE r.school=$1) AS archived',[school]);const r=q.rows?.[0];return {saved:num(r?.saved),archived:num(r?.archived)}}catch{return {saved:null,archived:null}}}
 async function summary(actor){if(!await allowed(actor)||await needsActivation(actor))throw fail(403,'Forbidden');const [progress,activity,uploads]=await Promise.all([progressLive(fetcher),activityLive(fetcher),records()]);if(!await allowed(actor)||await needsActivation(actor))throw fail(403,'Forbidden');return {progress,activity,records:uploads,release:sha(env.HANI_PILOT_RELEASE_SHA),deployedAt:iso(env.HANI_PILOT_DEPLOYED_AT)}}
 async function data(actor){
  if(!await allowed(actor)||await needsActivation(actor))throw fail(403,'Forbidden');
  const now=clock();
  const livePending=Promise.all([progressLive(fetcher),activityLive(fetcher)]);
  if((!cache||now-Date.parse(cache.source.githubCheckedAt)>=CACHE_MS)&&(!sourceError||lastAttempt===null||now-lastAttempt>=RETRY_MS)){
   if(!pending){
    lastAttempt=now;pending=collect(fetcher,now).then(v=>{cache=v;sourceError=false}).catch(()=>{sourceError=true}).finally(()=>{pending=null});
   }
   await pending;
  }
  const [[progress,activity],uploads,engines]=await Promise.all([livePending,records(),engineCounters.read(pool,school)]);
  // Recheck authorization after the asynchronous source fetch, including account deactivation.
  if(!await allowed(actor)||await needsActivation(actor))throw fail(403,'Forbidden');
  let health='unknown';
  if(typeof readiness==='function'){try{let timer;await Promise.race([Promise.resolve().then(readiness),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),2500)})]).finally(()=>clearTimeout(timer));health='ready'}catch{health='not-ready'}}
  const liveRelease=sha(env.HANI_PILOT_RELEASE_SHA),deployedAt=iso(env.HANI_PILOT_DEPLOYED_AT);
  const now2=clock(),age=cache?now2-Date.parse(cache.source.githubCheckedAt):null;
  // Do not repeat stale activity assertions from the cache: recalculate evidence freshness for every response.
  const snapshot=cache?{...cache,scopes:cache.scopes.map(s=>{
   const recent=s.lastEvidenceAt!==null&&now2-Date.parse(s.lastEvidenceAt)<=RECENT_MS&&Date.parse(s.lastEvidenceAt)<=now2+60000;
   return {...s,recentEvidence:recent,state:!s.lastEvidenceAt?'unknown':!recent||sourceError||age>=CACHE_MS?'stale':s.test?.status==='in_progress'?'test-in-progress':'recent-evidence'}
  })}:null;
  return {checkedAt:new Date(now2).toISOString(),sourceStatus:!cache?'unavailable':sourceError||age>=CACHE_MS?'stale':cache.source.warnings.length?'partial':'fresh',
   sourceAgeMs:age,live:{progress,activity},records:uploads,engines,server:{status:health,checkedAt:new Date(now2).toISOString(),release:liveRelease,deployedAt,
    recordedRelease:snapshot?.documentedRelease?.sha||null,releaseMatch:liveRelease&&snapshot?.documentedRelease?.sha?liveRelease===snapshot.documentedRelease.sha:null},snapshot};
 }
 return {configured,allowed,data,summary,needsActivation,activate};
}
module.exports={open,collect,normalizeCounters,normalizeAudit,liveWork,collectLiveProgress,collectActivity};



