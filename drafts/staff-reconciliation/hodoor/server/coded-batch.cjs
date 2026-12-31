'use strict';
// No network operations. The mapping is provided by a trusted operator locally.
// Project only the minimum fields; roster, identity, labels and free text stay local.
const core=require('./reconcile.cjs');
const code=/^staff-[a-f0-9]{64}$/;
function coded(batch,from,to){
 if(!batch||batch.issues?.length||!batch.attendance?.length||!Array.isArray(batch.permissions))throw Error('Incomplete batch');
 from=core.day(from);to=core.day(to);
 if(from>to||Date.parse(to)-Date.parse(from)>366*86400000)throw Error('Invalid period');
 const staff=new Set(batch.attendance.map(a=>a.teacher));
 function base(r){
  const day=core.day(r.day);
  if(typeof r.teacher!=='string'||!code.test(r.teacher)||!staff.has(r.teacher)||day<from||day>to)throw Error('Review scope');
  return {teacher:r.teacher,day};
 }
 const attendance=batch.attendance.map(r=>({...base(r),state:r.state,arrival:r.arrival,departure:r.departure,exits:(r.exits||[]).map(x=>({from:x.from,to:x.to}))}));
 const permissions=batch.permissions.map(r=>{
  if(typeof r.requestId!=='string'||!code.test(r.requestId))throw Error('Coded request required');
  return {...base(r),requestId:r.requestId,from:r.from,to:r.to,status:r.status,...(r.scope?{scope:r.scope,originFromDay:r.originFromDay,originToDay:r.originToDay,originFromClock:r.originFromClock,originToClock:r.originToClock}:{}),type:['شخصي','مهمة عمل','طبي'].includes(r.type)?r.type:'أخرى'};
 });
 for(const x of [...attendance,...permissions]){
  for(const t of [x.from,x.to,x.arrival,x.departure,...(x.exits||[]).flatMap(e=>[e.from,e.to])]){
   if(t!=null&&(typeof t!=='string'||!/^(-|\d{1,2}:\d{2})$/.test(t)))throw Error('Unexpected time');
  }
 }
 const {attendanceDigest,permissionDigest}=batch;
 if(![attendanceDigest,permissionDigest].every(d=>typeof d==='string'&&/^[0-9a-f]{64}$/.test(d)))throw Error('Digest required');
 if(core.ingest(core.newStore(),{attendance,permissions}).requiresReview)throw Error('Conflicting records');
 return {from,to,attendanceDigest,permissionDigest,attendance,permissions};
}
function resolve(batch,verifiedBindings){
 const clean=coded(batch,batch.from,batch.to);
 const ids=new Set();
 const map=new Map();
 for(const token of new Set(clean.attendance.map(x=>x.teacher))){
  const account=verifiedBindings.get(token);
  if(typeof account!=='string'||!account||ids.has(account))throw Error('Missing or ambiguous mapping');
  ids.add(account);map.set(token,account);
 }
 const bind=x=>({...x,teacher:map.get(x.teacher)});
 return {...clean,attendance:clean.attendance.map(bind),permissions:clean.permissions.map(bind)};
}
module.exports={coded,resolve};
