'use strict';
// Isolated adapter for the EXISTING V5 timetable approval and school-calendar
// shapes. This does not query production or change a record. Callers must pass
// records scoped to the same authenticated school and authoritative revisions.
const core=require('./reconcile.cjs');
function project({from,to,approvals=[],calendarRows=[]}){
 from=core.day(from);to=core.day(to);if(from>to||Date.parse(to)-Date.parse(from)>366*864e5)throw Error('invalid projection range');
 const versions=approvals.map(a=>{
  const effective=core.day(a.effective),reference=a.reference;
  if(!reference||reference.schema!=='hani-timetable-preparation-v2'||!Array.isArray(reference.periods)||!Array.isArray(reference.grades)||reference.grades.length===0)throw Error('invalid approved timetable');
  const periods=reference.periods,starts=periods.filter(p=>p.kind==='assembly');
  if(starts.length!==1||starts[0]!==periods[0]||core.time(starts[0].start)===null)throw Error('approved assembly start required');
  if(!periods.every(p=>core.time(p.start)!==null&&core.time(p.end)>core.time(p.start)))throw Error('invalid approved period');
  if(!reference.grades.every(g=>Array.isArray(g.lessons)&&g.lessons.length===5&&g.lessons.every(row=>Array.isArray(row)&&row.length===periods.length)))throw Error('invalid approved class timetable');
  const daily=Array.from({length:5},(_,w)=>{
   const end=periods.filter((p,i)=>p.kind==='lesson'&&reference.grades.some(g=>g.lessons[w][i]!==null&&g.lessons[w][i]!==undefined)).at(-1)?.end;
   return end&&core.time(end)>core.time(starts[0].start)?{from:starts[0].start,to:end}:null
  });return {effective,daily}
 }).sort((a,b)=>a.effective.localeCompare(b.effective));
 const unique=new Map();for(const a of versions){const old=unique.get(a.effective);if(old&&JSON.stringify(old.daily)!==JSON.stringify(a.daily))throw Error('conflicting timetable revisions');unique.set(a.effective,a)}
 const active=calendarRows.filter(c=>c.state==='active').map(c=>({...c,from:core.day(c.from_day),to:core.day(c.to_day)}));
 if(active.some(c=>c.from>c.to))throw Error('invalid calendar range');
 const schedule={},calendar={},issues=[];
 for(let t=Date.parse(from);t<=Date.parse(to);t+=864e5){
  const d=new Date(t).toISOString().slice(0,10),w=new Date(t).getUTCDay();if(w>4)continue;
  const match=active.filter(c=>c.from<=d&&d<=c.to);
  const modes=new Set(match.map(c=>c.day_mode==='holiday'&&c.nonworking===true&&['official','extended'].includes(c.kind)?c.kind:c.day_mode==='remote'&&c.nonworking===false&&['weather','water','electricity','maintenance'].includes(c.kind)?'remote':c.day_mode==='incident'&&c.nonworking===false?'incident':'calendar-review'));
  const mode=[...modes].filter(x=>x!=='incident');
  if(mode.includes('calendar-review')||mode.includes('remote')&&mode.some(m=>m==='official'||m==='extended')){calendar[d]='calendar-review';issues.push({day:d,reason:'calendar-conflict-or-legacy'});continue}
  if(mode.includes('official')||mode.includes('extended')){calendar[d]=mode.includes('official')?'official':'extended';continue}
  if(mode.includes('remote')){calendar[d]='remote';continue}
  const approved=[...unique.values()].filter(x=>x.effective<=d).at(-1);if(approved?.daily[w])schedule[d]=approved.daily[w];else issues.push({day:d,reason:'missing-approved-day-schedule'});
 }
 return {schedule,calendar,issues}
}
module.exports={project};
