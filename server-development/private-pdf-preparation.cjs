'use strict';
// One debounced in-process preparation, no credentials, no persistence, no
// per-school background history. A foreground request for the same verified
// fence joins a running job, or discards a not-yet-started one. Any actual
// source change invalidates the fence before delivery.
let job=null,foreground=new Map(),started=0,completed=0,discarded=0,joined=0,preempted=0;
function key(a,scope,fence){return JSON.stringify([a.school,a.id,a.role,scope.academicYear,scope.semester,scope.revision,scope.from,scope.to,fence]);}
function finish(j,ok){if(job===j)job=null;clearTimeout(j.timer);if(ok)completed++;else discarded++;j.resolve(ok);}
function schedule(a,scope,fence,run){
 if(a.role!=='manager'||!scope||!/^[a-f0-9]{64}$/.test(fence||''))return false;
 const k=key(a,scope,fence);if(foreground.has(k))return false;if(job)return job.key===k;
 let resolve;const promise=new Promise(r=>resolve=r),controller=new AbortController();
 const entry={key:k,account:a.id,school:a.school,controller,resolve,promise,running:false,timer:null};
 job=entry;entry.timer=setTimeout(async()=>{if(job!==entry||controller.signal.aborted){finish(entry,false);return;}entry.running=true;started++;try{const ok=await run(controller.signal);finish(entry,!!ok&&!controller.signal.aborted);}catch{finish(entry,false);}},350);entry.timer.unref?.();return true;
}
function cancel(j){if(!j)return;preempted++;j.controller.abort();if(!j.running)finish(j,false);}
function cancelAccount(account){if(job?.account===account)cancel(job);}
function interrupt(){cancel(job);}
function cancelSchool(school){if(job?.school===school)cancel(job);}
function beginForeground(a,scope,fence){const k=key(a,scope,fence);foreground.set(k,(foreground.get(k)||0)+1);return ()=>{const n=foreground.get(k)||0;if(n<=1)foreground.delete(k);else foreground.set(k,n-1);};}
function join(a,scope,fence){if(!job||job.key!==key(a,scope,fence))return null;if(!job.running){cancel(job);return null;}joined++;return job.promise;}
function stats(){return {started,completed,discarded,joined,preempted,active:job?.running?1:0,queued:job&&!job.running?1:0};}
function scheduleWaitingArtifact(staff,store,principal,selected,fence){const query=new URLSearchParams({kind:'waiting',expectedAccount:principal.id,sessionRole:'manager'});return schedule(principal,selected,fence,async signal=>require('./private-pdf-cache.cjs').runWaitingPreparation(principal,selected,async()=>{
 const bytes=await require('./staff-grouped-archive.cjs').grouped(staff,store,principal,query,selected,{preparation:true,expectedFence:fence,signal});
 if(signal.aborted||await staff.waitingFence(principal,selected)!==fence)return false;
 await require('./private-pdf-raster.cjs').primePreparedFirstPage(principal,bytes,1440);return !signal.aborted;
}));}
module.exports={scheduleWaitingArtifact,join,beginForeground,cancelAccount,cancelSchool,interrupt,stats};
