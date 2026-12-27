'use strict';
// One debounced in-process preparation, no credentials, no persistence, no
// per-school background history. A foreground request for the same verified
// fence joins a running job, or discards a not-yet-started one. Any actual
// source change invalidates the fence before delivery.
let job=null,foreground=new Map(),started=0,completed=0,discarded=0,joined=0,preempted=0;
const interest=new Map(),intents=new Map(),accountEpoch=new Map(),INTEREST_TTL=20*60*1000,MAX_INTEREST=12;let committedScheduled=0,committedSkipped=0;
function key(a,scope,fence){return JSON.stringify([a.school,a.id,a.role,scope.academicYear,scope.semester,scope.revision,scope.from,scope.to,fence]);}
function finish(j,ok){if(job===j)job=null;clearTimeout(j.timer);if(ok)completed++;else discarded++;j.resolve(ok);}
function schedule(a,scope,fence,run){
 if(a.role!=='manager'||!scope||!/^[a-f0-9]{64}$/.test(fence||''))return false;
 return scheduleKey(a,key(a,scope,fence),run,'waiting');
}
function scheduleKey(a,k,run,family){
 if(foreground.has(k))return false;if(job)return job.key===k;
 let resolve;const promise=new Promise(r=>resolve=r),controller=new AbortController();
 const entry={key:k,account:a.id,school:a.school,family,controller,resolve,promise,running:false,timer:null};
 job=entry;entry.timer=setTimeout(async()=>{if(job!==entry||controller.signal.aborted){finish(entry,false);return;}entry.running=true;started++;try{const ok=await run(controller.signal);finish(entry,!!ok&&!controller.signal.aborted);}catch{finish(entry,false);}},350);entry.timer.unref?.();return true;
}
function cancel(j){if(!j)return;preempted++;j.controller.abort();if(!j.running)finish(j,false);}
function dropIntent(k){const i=intents.get(k);if(i){i.cancelled=true;clearTimeout(i.timer);intents.delete(k);}}
function cancelAccount(account){if(job?.account===account)cancel(job);while(accountEpoch.size>=32)accountEpoch.delete(accountEpoch.keys().next().value);accountEpoch.set(account,(accountEpoch.get(account)||0)+1);for(const [k,x] of interest)if(x.principal.id===account)interest.delete(k);for(const [k,x] of intents)if(x.principal.id===account)dropIntent(k);}
function interrupt(){cancel(job);}
function cancelSchool(school){if(job?.school===school)cancel(job);for(const [k,x] of intents)if(x.principal.school===school)dropIntent(k);}
function beginForeground(a,scope,fence){const k=key(a,scope,fence);foreground.set(k,(foreground.get(k)||0)+1);return ()=>{const n=foreground.get(k)||0;if(n<=1)foreground.delete(k);else foreground.set(k,n-1);};}
// Portfolio preparation shares the single existing lane. Only an already
// authorized HTTP route may submit a selection. No token or PDF is stored here.
function dayKey(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
function derivedKey(a,scope,selection){
 if(!['manager','teacher','supervisor'].includes(a?.role)||!a.id||!a.school||!scope?.academicYear||!scope?.semester||!scope?.from||!scope?.to||!Number.isSafeInteger(scope.revision)||!selection)return null;
 const common=[a.school,a.id,a.role,scope.academicYear,scope.semester,scope.revision,scope.from,scope.to],family=selection.family,route=selection.route;
 if(family==='portfolio'){
  if(!['teacher-portfolio/pdf','director-portfolio/pdf','supervisor-portfolio/pdf'].includes(route)||!['teacher','director'].includes(selection.kind)||typeof selection.owner!=='string'||!selection.owner||typeof selection.year!=='string')return null;
  if((a.role==='teacher'&&(route!=='teacher-portfolio/pdf'||selection.kind!=='teacher'||selection.owner!==a.id))||(a.role==='supervisor'&&route!=='supervisor-portfolio/pdf')||(a.role==='manager'&&(route==='supervisor-portfolio/pdf'||(route==='director-portfolio/pdf'&&(selection.kind!=='director'||selection.owner!==a.id))||(route==='teacher-portfolio/pdf'&&selection.kind!=='teacher'))))return null;
  return JSON.stringify(['derived',family,...common,route,selection.kind,selection.owner,selection.year]);
 }
 if(a.role!=='manager')return null;
 if(family==='student'&&route==='attendance/daily.pdf'){
  if(!dayKey(selection.date)||selection.date<scope.from||selection.date>scope.to)return null;
  return JSON.stringify(['derived',family,...common,route,selection.date]);
 }
 if(family==='hodoor'&&route==='clean-hodoor/archive.pdf'){
  if(!/^[a-f0-9]{64}$/.test(selection.fence||'')||selection.teacher!=null&&!/^[a-zA-Z0-9_-]{1,128}$/.test(selection.teacher))return null;
  return JSON.stringify(['derived',family,...common,route,selection.teacher??null,selection.fence]);
 }
 if(family==='staff-grouped'&&route==='staff-ledger/archive.pdf'){
  const {kind,date,teacher,fence}=selection;
  if(!/^[a-f0-9]{64}$/.test(fence||'')||!['day','accountability','cumulative'].includes(kind))return null;
  if(kind==='day'&&(!dayKey(date)||date<scope.from||date>scope.to||teacher!=null))return null;
  if(['accountability','cumulative'].includes(kind)&&(date!=null||typeof teacher!=='string'||!teacher))return null;
  return JSON.stringify(['derived',family,...common,route,kind,date??null,teacher??null,fence]);
 }
 return null;
}
function scheduleDerived(a,scope,selection,run){const k=derivedKey(a,scope,selection);return !!k&&typeof run==='function'&&scheduleKey(a,k,run,selection.family);}
function beginDerivedForeground(a,scope,selection){const k=derivedKey(a,scope,selection);if(!k)return ()=>{};if(job?.key===k&&!job.running)cancel(job);foreground.set(k,(foreground.get(k)||0)+1);return ()=>{const n=foreground.get(k)||0;if(n<=1)foreground.delete(k);else foreground.set(k,n-1);};}
function joinDerived(a,scope,selection){const k=derivedKey(a,scope,selection);if(!k||job?.key!==k)return null;if(!job.running){cancel(job);return null;}joined++;return job.promise;}
function cancelDerived(a,scope,selection){const k=derivedKey(a,scope,selection);if(k&&job?.key===k){cancel(job);return true;}return false;}
function cancelDerivedSchool(school,family='portfolio'){if(['portfolio','student','staff-grouped','hodoor'].includes(family)&&job?.family===family&&job.school===school)cancel(job);}
function join(a,scope,fence){if(!job||job.key!==key(a,scope,fence))return null;if(!job.running){cancel(job);return null;}joined++;return job.promise;}
function stats(){return {started,completed,discarded,joined,preempted,committedScheduled,committedSkipped,interests:interest.size,intents:intents.size,active:job?.running?1:0,queued:job&&!job.running?1:0};}
function scheduleWaitingArtifact(staff,store,principal,selected,fence,{rememberManager=true,auth=null}={}){if(!auth?.hasActiveSession)return false;if(rememberManager)rememberInterest(principal,selected);const live=async()=>{const ok=await auth.hasActiveSession(principal.id,principal.school,'manager');if(!ok)cancelAccount(principal.id);return ok;};const query=new URLSearchParams({kind:'waiting',expectedAccount:principal.id,sessionRole:'manager'});return schedule(principal,selected,fence,async signal=>require('./private-pdf-cache.cjs').runWaitingPreparation(principal,selected,async()=>{
 if(!await live()||signal.aborted)return false;
 const bytes=await require('./staff-grouped-archive.cjs').grouped(staff,store,principal,query,selected,{preparation:true,expectedFence:fence,signal,preparationStillAllowed:live});
 if(signal.aborted||!await live()||await staff.waitingFence(principal,selected)!==fence)return false;
 await require('./private-pdf-raster.cjs').primePreparedFirstPage(principal,bytes,1440);return !signal.aborted;
}));}
// Interest is an in-memory *manager authorization descriptor*, not a session.
// Only an actual authenticated manager preparation or committed manager
// mutation can establish it. A teacher mutation may refresh an existing exact
// school/term lease, but never selects or impersonates an arbitrary manager.
function termKey(school,scope){return JSON.stringify([school,scope.academicYear,Number(scope.semester)]);}
function sameScope(a,b){return a&&b&&a.academicYear===b.academicYear&&Number(a.semester)===Number(b.semester)&&a.revision===b.revision&&a.from===b.from&&a.to===b.to;}
function rememberInterest(principal,scope){
 if(principal?.role!=='manager'||!scope?.from||!scope?.to||!Number.isSafeInteger(scope.revision))return;
 const now=Date.now(),k=termKey(principal.school,scope);for(const [key,v] of interest)if(v.until<=now)interest.delete(key);
 interest.delete(k);while(interest.size>=MAX_INTEREST)interest.delete(interest.keys().next().value);
 interest.set(k,{principal:{id:principal.id,school:principal.school,role:'manager'},scope:{...scope},until:now+INTEREST_TTL});
}
function enqueueCommitted(auth,staff,store,principal,scope){
 const k=termKey(principal.school,scope);dropIntent(k);while(intents.size>=MAX_INTEREST)dropIntent(intents.keys().next().value);
 const item={principal,scope:{...scope},staff,store,timer:null,cancelled:false,attempts:0};intents.set(k,item);
 const retry=()=>{item.timer=setTimeout(run,650);item.timer.unref?.();};
 async function run(){
  if(item.cancelled||intents.get(k)!==item)return;
  try{const fence=await staff.waitingFence(principal,scope);if(item.cancelled||intents.get(k)!==item)return;if(!fence){dropIntent(k);committedSkipped++;return;}
   if(scheduleWaitingArtifact(staff,store,principal,scope,fence,{rememberManager:false,auth})){dropIntent(k);committedScheduled++;return;}
   // An interrupted/finishing preparation may occupy the single lane
   // briefly. Try a bounded number of times; do not compete with foreground.
   if(++item.attempts<3){retry();return;}dropIntent(k);committedSkipped++;
  }catch{dropIntent(k);committedSkipped++;}
 }
 retry();
}
// Called only after a successful committed mutation response has been sent.
// This function returns immediately; its service closure contains only
// explicit account ID, role hint, term scope and server-owned services.
function afterCommittedMutation(auth,staff,store,account,roleHint,scope){
 if(!staff||!store||!account||!['manager','teacher'].includes(roleHint)||!scope?.from||!scope?.to)return;
 const selected={...scope},epoch=accountEpoch.get(account)||0;
 const timer=setTimeout(async()=>{
  try{if((accountEpoch.get(account)||0)!==epoch)return;const live=await auth.profile({id:account});if(live.role!==roleHint||(accountEpoch.get(account)||0)!==epoch)return;
   let principal;
   if(live.role==='manager'){principal={id:live.id,school:live.school,role:'manager'};rememberInterest(principal,selected);}
   else {const k=termKey(live.school,selected),lease=interest.get(k);if(!lease||lease.until<=Date.now()||!sameScope(lease.scope,selected)){committedSkipped++;return;}principal={...lease.principal};}
   if(!auth.hasActiveSession||!await auth.hasActiveSession(principal.id,principal.school,'manager')){cancelAccount(principal.id);committedSkipped++;return;}enqueueCommitted(auth,staff,store,principal,selected);
  }catch{committedSkipped++;}},0);timer.unref?.();
}
module.exports={scheduleWaitingArtifact,afterCommittedMutation,join,beginForeground,cancelAccount,cancelSchool,interrupt,stats,scheduleDerived,beginDerivedForeground,joinDerived,cancelDerived,cancelDerivedSchool};
