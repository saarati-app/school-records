'use strict';
// Calculation only. This module does not write attendance or claim an official Fares/Hodoor integration.
const DAY=86400000;
const LEAVE=new Set(['emergency','sick','sports','annual','work-assignment','companion','training-permission']);
function date(d){if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d)throw Error('Invalid date');return d}
function days(from,to){date(from);date(to);if(from>to||Date.parse(to)-Date.parse(from)>366*DAY)throw Error('Invalid range');const result=[];for(let t=Date.parse(from);t<=Date.parse(to);t+=DAY)result.push(new Date(t).toISOString().slice(0,10));return result}
function weekend(day){return [5,6].includes(new Date(day+'T12:00:00Z').getUTCDay())}
function ref(v){if(typeof v!=='string'||!v.trim()||v.length>128)throw Error('Invalid reference');return v}
function reconcile({teachers,from,to,hodoor=[],fares=[],paper=[],calendar=[],manual=[]}){
 const period=days(from,to);if(!Array.isArray(teachers)||teachers.length===0||new Set(teachers).size!==teachers.length)throw Error('Invalid teacher list');
 teachers.forEach(ref);const roster=new Set(teachers),buckets=new Map(), seen=new Map();
 function add(source,x,ds){
  ref(x.id);if(source!=='calendar'&&!roster.has(x.teacher))throw Error('Unknown teacher');
  const key=source+':'+x.id,canonical=JSON.stringify(Object.keys(x).sort().map(k=>[k,x[k]]));
  if(seen.has(key)){if(seen.get(key)!==canonical)throw Error('Conflicting source reference');return}
  seen.set(key,canonical);
  for(const d of ds){if(d<from||d>to)continue;for(const teacher of source==='calendar'?teachers:[x.teacher]){const k=JSON.stringify([teacher,d]); if(!buckets.has(k))buckets.set(k,{});const b=buckets.get(k);(b[source]??=[]).push(x)}}
 }
 for(const x of hodoor){if(!['present','absent','unrecorded'].includes(x.state))throw Error('Invalid Hodoor status');add('hodoor',x,[date(x.day)])}
 for(const x of fares){if(!LEAVE.has(x.kind)||!['approved','pending','rejected'].includes(x.state))throw Error('Invalid Fares status');add('fares',x,days(x.from,x.to))}
 for(const x of paper){if(!['approved','draft'].includes(x.state))throw Error('Invalid paper status');add('paper',x,[date(x.day)])}
 for(const x of calendar){if(!['students','staff','all'].includes(x.scope)||!['official','extended','suspension'].includes(x.kind)||!['approved','draft'].includes(x.state)||!x.source)throw Error('Invalid calendar decision');add('calendar',x,days(x.from,x.to))}
 for(const x of manual){if(![...LEAVE,'absence'].includes(x.kind)||!['confirmed','draft'].includes(x.state)||!x.source)throw Error('Invalid manual action');add('manual',x,days(x.from,x.to))}
 const result=[];
 for(const teacher of teachers)for(const day of period){
  const b=buckets.get(JSON.stringify([teacher,day]))||{},sources=Object.fromEntries(Object.entries(b).map(([k,v])=>[k,v.map(x=>x.id)]));
  const h=new Set((b.hodoor||[]).map(x=>x.state).filter(x=>x!=='unrecorded'));
  const leave=new Set((b.fares||[]).filter(x=>x.state==='approved').map(x=>x.kind));
  for(const x of (b.manual||[]))if(x.state==='confirmed')leave.add(x.kind);
  const p=(b.paper||[]).some(x=>x.state==='approved');
  const exc=(b.calendar||[]).filter(x=>x.state==='approved'&&x.scope!=='students');
  const excluded=weekend(day)||exc.length>0,conflicts=[];
  if(h.size>1)conflicts.push('hodoor-disagreement');
  if(leave.size>1)conflicts.push('multiple-actions');
  if((h.has('present')||p)&&leave.size)conflicts.push('attendance-vs-action');
  if(excluded&&(h.has('absent')||leave.has('absence')||p||h.has('present')))conflicts.push('excluded-day-evidence');
  let status='unrecorded';
  if(conflicts.length)status='review';
  else if(excluded)status='excluded';
  else if(p)status='paper-attendance';
  else if(leave.size===1)status=[...leave][0];
  else if(h.has('present'))status='present';
  else if(h.has('absent'))status='unresolved-absence';
  result.push({teacher,day,status,excluded,conflicts,sources,needsReview:status==='review'||status==='unresolved-absence',countAbsence:status==='absence'});
 }
 return result;
}
module.exports={reconcile,days,weekend};
