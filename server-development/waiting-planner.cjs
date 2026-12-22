'use strict';
// Conservative weekly load: retain scheduled periods and add actual waiting periods;
// identical simultaneous periods count once. Never assign an absent or busy person.
function plan({staff,absent,states,weekly,manager,date}){
 const excluded=new Set(absent),groups=new Map(),occupied=new Map(),loads=new Map();
 const add=(map,id,p)=>{if(!id)return;if(!map.has(id))map.set(id,[]);map.get(id).push(p)};
 const key=(day,p)=>JSON.stringify([day,p.start,p.end]);
 const load=(id,day,p)=>{if(!id)return;if(!loads.has(id))loads.set(id,new Set());loads.get(id).add(key(day,p))};
 // Canonical timetable occupancy must include classes without prepared student rows.
 for(const x of weekly)for(const p of x.periods){load(p.teacher,x.date,p);if(x.date===date)add(occupied,p.teacher,p);}
 for(const x of states)for(const p of x.state.slots||[]){
  if(x.date===date)add(occupied,p.teacher,p);
  if(p.waiting)load(p.teacher,x.date,p);
  if(x.date!==date||!excluded.has(p.teacher)||p.waiting||p.followup||!x.state.profile?.grade||!x.state.profile?.section)continue;
  const k=JSON.stringify([p.teacher,p.period,p.start,p.end,p.subject]);
  if(!groups.has(k))groups.set(k,{original:p.teacher,period:p.period,start:p.start,end:p.end,subject:p.subject,classes:new Map()});
  const g=groups.get(k),cls={grade:x.state.profile.grade,section:x.state.profile.section};
  g.classes.set(JSON.stringify(cls),cls);
 }
 const jobs=[],unassigned=[];
 for(const g of [...groups.values()].sort((a,b)=>a.start-b.start||a.original.localeCompare(b.original))){
  const free=id=>!excluded.has(id)&&!(occupied.get(id)||[]).some(p=>p.start<g.end&&g.start<p.end);
  const count=id=>loads.get(id)?.size||0;
  const eligible=staff.filter(s=>s.role==='teacher'&&free(s.id)&&count(s.id)<24).sort((a,b)=>count(a.id)-count(b.id)||a.id.localeCompare(b.id));
  const cover=eligible[0]?.id||(staff.some(s=>s.id===manager&&s.role==='manager')&&free(manager)?manager:null);
  const item={original:g.original,period:g.period,start:g.start,end:g.end,subject:g.subject,classes:[...g.classes.values()]};
  if(g.period>7){unassigned.push({...item,reason:'unsupported-period'});continue}
  if(!cover){unassigned.push(item);continue}
  add(occupied,cover,g);load(cover,date,g);jobs.push({...item,cover});
 }
 return {jobs,unassigned};
}
module.exports={plan};
