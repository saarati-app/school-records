'use strict';
const crypto=require('node:crypto');
const AR='٠١٢٣٤٥٦٧٨٩',FA='۰۱۲۳۴۵۶۷۸۹';
const normalize=s=>String(s??'').trim().replace(/[٠-٩]/g,x=>String(AR.indexOf(x))).replace(/[۰-۹]/g,x=>String(FA.indexOf(x)));
const uid=(...parts)=>crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const weekdays={'sunday':0,'monday':1,'tuesday':2,'wednesday':3,'thursday':4,'friday':5,'saturday':6,'الأحد':0,'الاحد':0,'الاثنين':1,'الإثنين':1,'الثلاثاء':2,'الأربعاء':3,'الاربعاء':3,'الخميس':4,'الجمعة':5,'السبت':6};
function day(s){s=normalize(s);let m=s.match(/^(?:([A-Za-z]+|[\u0600-\u06ff]+)\s+)?(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/),w=null;
 if(m){if(m[1]){w=weekdays[m[1].toLowerCase()];if(w===undefined)throw Error('unknown weekday')}let yr=Number(m[4]);if(yr<100)yr+=2000;s=yr+'-'+m[3].padStart(2,'0')+'-'+m[2].padStart(2,'0')}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw Error('invalid date');if(w!==null&&new Date(s+'T12:00:00Z').getUTCDay()!==w)throw Error('weekday/date mismatch');return s}
function time(s){s=normalize(s);if(!s||s==='-')return null;const m=s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);if(!m||+m[1]>23||+m[2]>59)throw Error('invalid time');return +m[1]*60 + +m[2]}
const checkRef=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
function checkTeacher(x){if(!checkRef(x))throw Error('explicit teacher account required')}
const weekend=d=>[5,6].includes(new Date(d+'T12:00:00Z').getUTCDay());
function newStore(){return{observations:new Map(),permissions:new Map(),history:[],review:new Map(),manualObservations:[]}}
function ingest(store,{attendance=[],permissions=[]}){
  const next={...store,observations:new Map(store.observations),permissions:new Map(store.permissions),history:[...store.history],review:new Map(store.review)};
  let adds=0,changes=0,same=0;const conflicts=[];
  function put(map,key,row){const old=map.get(key);if(old&&JSON.stringify(old)===JSON.stringify(row)){same++;return}if(old){changes++;next.history.push({key,prior:old})}else adds++;map.set(key,row)}
  const seen=new Map();
  for(const r of attendance){checkTeacher(r.teacher);const d=day(r.day);if(!['present','absent','unrecorded','leave'].includes(r.state))throw Error('unknown attendance state');const x={teacher:r.teacher,day:d,state:r.state,sourceLabel:typeof r.sourceLabel==='string'?normalize(r.sourceLabel).slice(0,100):null,arrival:time(r.arrival),departure:time(r.departure),...(typeof r.reportAsOf==='string'&&Number.isFinite(Date.parse(r.reportAsOf))?{reportAsOf:r.reportAsOf}:{}),exits:(r.exits||[]).map(e=>({from:time(e.from),to:time(e.to)}))};if(x.exits.some(e=>e.from==null||e.to==null||e.to<=e.from))throw Error('invalid exit');const key=uid('attendance',x.teacher,x.day);const prior=seen.get(key);if(prior&&JSON.stringify(prior)!==JSON.stringify(x)){conflicts.push(key);continue}seen.set(key,x)}
  if(conflicts.length)return{store,adds:0,changes:0,same:0,conflicts,requiresReview:true};
  for(const [k,x] of seen)put(next.observations,k,x);
  const permits=new Map();
  for(const r of permissions){checkTeacher(r.teacher);if(!checkRef(r.requestId)||!['approved','rejected','pending'].includes(r.status))throw Error('invalid permission');const x={teacher:r.teacher,requestId:r.requestId,day:day(r.day),from:time(r.from),to:time(r.to),status:r.status,type:normalize(r.type).slice(0,100)};if(r.scope){
   if(!['range-review','untimed-review'].includes(r.scope)||x.from!==null||x.to!==null)throw Error('invalid untimed permission');
   const a=day(r.originFromDay),b=day(r.originToDay),f=time(r.originFromClock),t=time(r.originToClock);
   if(a>b||Date.parse(b)-Date.parse(a)>366*864e5||x.day<a||x.day>b||(r.scope==='range-review')!==(a!==b))throw Error('invalid origin range');
   Object.assign(x,{scope:r.scope,originFromDay:a,originToDay:b,originFromClock:f,originToClock:t});
  }else if(x.from===null||x.to===null||x.to<=x.from)throw Error('precise permission interval expected');const k=uid('permission',x.teacher,x.requestId,x.day);if(permits.has(k)&&JSON.stringify(permits.get(k))!==JSON.stringify(x))conflicts.push(k);else permits.set(k,x)}
  if(conflicts.length)return{store,adds:0,changes:0,same:0,conflicts,requiresReview:true};
  for(const [k,x] of permits)put(next.permissions,k,x);
  return{store:next,adds,changes,same,conflicts,requiresReview:false}
}
// Local adapter supplies existing, verified school references; never infer an approved
// excuse from a name or from a day-level record that cannot identify this incident.
function events(store,{schedule,calendar={},schoolReferences=[]}){
 const verified=schoolReferences.map(r=>{
  checkTeacher(r.teacher);if(!checkRef(r.referenceId)||!['absence','late','early','midday','remote','leave','unrecorded'].includes(r.type))throw Error('invalid school reference');
  const from=time(r.from),to=time(r.to);if(['late','early','midday'].includes(r.type)&&(from===null||to===null||to<=from))throw Error('exact school incident interval required');
  if(!['late','early','midday'].includes(r.type)&&(from!==null||to!==null))throw Error('day reference cannot carry an incident interval');
  return {teacher:r.teacher,day:day(r.day),type:r.type,from,to,referenceId:r.referenceId};
 });
 let output=[];for(const a of store.observations.values()){
 const d=a.day,cal=calendar[d],s=schedule[d];if(weekend(d)||['official','extended'].includes(cal))continue;
 const emit=(type,f,t)=>{const key=uid('event',a.teacher,d,type,f,t);const refs=[...store.permissions.values()].filter(p=>p.teacher===a.teacher&&p.day===d&&(type==='absence'?!!p.scope:!p.scope&&p.from<t&&p.to>f)).sort((x,y)=>x.requestId.localeCompare(y.requestId));const linked=verified.filter(r=>r.teacher===a.teacher&&r.day===d&&r.type===type&&r.from===f&&r.to===t).sort((x,y)=>x.referenceId.localeCompare(y.referenceId));const {reportAsOf,...source}=a;const version=uid(source,refs,linked,cal??null,s??null);const saved=store.review.get(key)||null;const review=saved?.sourceVersion===version?saved:null;const coverage=refs.map(p=>p.status);
 const covered=[];if(f!==null)for(const [lo,hi] of refs.map(p=>[Math.max(f,p.from),Math.min(t,p.to)]).filter(([lo,hi])=>hi>lo).sort((x,y)=>x[0]-y[0])){
  const previous=covered.at(-1);if(previous&&lo<=previous[1])previous[1]=Math.max(previous[1],hi);else covered.push([lo,hi]);
 }
 const matchedMinutes=covered.reduce((n,[lo,hi])=>n+hi-lo,0);
 // Rejected source is never itself a final HR decision. Manager review explicitly provided.
 const state=review?.decision||(!refs.length&&!linked.length?'missing':coverage.includes('pending')?'pending':'source-reference');
 output.push({key,teacher:a.teacher,day:d,type,from:f,to:t,minutes:f===null?0:t-f,sourceStatus:refs.map(p=>({requestId:p.requestId,status:p.status,type:p.type,from:p.from,to:p.to,...(p.scope?{scope:p.scope}:{})})),permissionCoverage:f===null?null:{matchedMinutes,uncoveredMinutes:t-f-matchedMinutes},schoolReferences:linked.map(r=>r.referenceId),managerDecision:review?.decision||null,decisionDocumented:!!review?.evidenceRef,state,red:!refs.length&&!linked.length,needsReview:!review,sourceVersion:version})
 };
 if(cal==='calendar-review'){output.push({key:uid('calendar-review',a.teacher,d),teacher:a.teacher,day:d,state:'calendar-conflict-or-legacy',red:false,needsReview:true});continue}
 if(cal==='remote'){const linked=verified.filter(r=>r.teacher===a.teacher&&r.day===d&&r.type==='remote');output.push({key:uid('remote',a.teacher,d),teacher:a.teacher,day:d,state:linked.length?'remote-reference':'remote-evidence-needed',schoolReferences:linked.map(r=>r.referenceId),red:false,needsReview:!linked.length});continue}
 if(a.state==='absent'){emit('absence',null,null);continue}
 if(a.state==='leave'||a.state==='unrecorded'){
 const linked=verified.filter(r=>r.teacher===a.teacher&&r.day===d&&r.type===a.state);
 output.push({key:uid('raw-status',a.teacher,d,a.state),teacher:a.teacher,day:d,type:a.state,state:linked.length?'school-reference':a.state==='leave'?'leave-type-review':'unrecorded-review',schoolReferences:linked.map(r=>r.referenceId),red:a.state==='unrecorded'&&!linked.length,needsReview:!linked.length});continue
 }
 if(a.state!=='present')continue;
 if(!s){output.push({key:uid('schedule',a.teacher,d),teacher:a.teacher,day:d,state:'missing-schedule',red:false,needsReview:true});continue}
 const begin=time(s.from),end=time(s.to);if(begin==null||end==null||begin>=end)throw Error('invalid schedule');
 if(a.arrival!==null&&a.arrival>begin&&a.arrival<end&&a.departure===null)emit('late',begin,a.arrival);
 if(a.arrival===null||a.departure===null||a.arrival>=a.departure||a.arrival>=end||a.departure<=begin){
 output.push({key:uid('punch-review',a.teacher,d),teacher:a.teacher,day:d,state:'incomplete-or-inconsistent-punches',red:false,needsReview:true});continue
 }
 if(a.arrival!==null&&a.arrival>begin&&a.arrival<=end)emit('late',begin,a.arrival);
 if(a.departure!==null&&a.departure<end&&a.departure>=begin)emit('early',a.departure,end);
 const left=Math.max(begin,a.arrival??begin),right=Math.min(end,a.departure??end);
 let merged=[];for(const x of a.exits.map(e=>[Math.max(left,e.from),Math.min(right,e.to)]).filter(([f,t])=>t>f).sort((x,y)=>x[0]-y[0])){const prev=merged.at(-1);if(prev&&x[0]<prev[1])prev[1]=Math.max(prev[1],x[1]);else merged.push(x)}
 for(const [f,t] of merged)emit('midday',f,t)
 }return store.manualObservations?.length?[...output,...require('./manual-observation.cjs').events(store,{schedule,calendar,schoolReferences},output)]:output
}
function reviewed(store,event,decision,evidence){
 if(!event||!['accepted','rejected','documented'].includes(decision)||typeof evidence!=='string'||!evidence.trim())throw Error('explicit review evidence required');
 store.review.set(event.key,{decision,evidence,sourceVersion:event.sourceVersion});
}
function decisionMinutes(e){return e.manualObservation&&e.managerDecision==='rejected'?e.permissionCoverage.uncoveredMinutes:e.minutes;}
function summarize(ev,teacher,year){const x=ev.filter(e=>e.teacher===teacher&&e.day.startsWith(year+'-'));let minutes=(d)=>x.filter(e=>e.managerDecision===d&&e.type!=='absence').reduce((n,e)=>n+decisionMinutes(e),0);
 return{absenceDays:new Set(x.filter(e=>e.type==='absence').map(e=>e.day)).size,unreferencedAbsenceDays:new Set(x.filter(e=>e.type==='absence'&&e.red).map(e=>e.day)).size,acceptedMinutes:minutes('accepted'),rejectedMinutes:minutes('rejected'),reviewCandidates:x.filter(e=>e.needsReview).map(e=>e.key),informationalDraftStages:[2,3,4,5,6,7].filter(h=>minutes('rejected')>=h*60).map(h=>({id:uid('draft',teacher,year,h),hours:h,kind:h===7?'referral-draft':'review-reminder'}))}
}
module.exports={day,time,newStore,ingest,events,reviewed,summarize,decisionMinutes};
