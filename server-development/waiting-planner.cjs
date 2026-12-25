'use strict';
// Conservative weekly load: retain scheduled periods and add actual waiting periods;
// identical simultaneous periods count once. Never assign an absent or busy person.
function plan({staff,absent,states,weekly,manager,date,classes=[],duties=[],review=false,choices={},targetOriginals=null}){
 const excluded=new Set(absent),targets=targetOriginals?new Set(targetOriginals):excluded,groups=new Map(),occupied=new Map(),loads=new Map(),dutyKeys=new Set(),conflicts=[];
 const add=(map,id,p)=>{if(!id)return;if(!map.has(id))map.set(id,[]);map.get(id).push(p)};
 const key=(day,p)=>JSON.stringify([day,p.start,p.end]);
 const load=(id,day,p)=>{if(!id)return;if(!loads.has(id))loads.set(id,new Set());loads.get(id).add(key(day,p))};
 // Canonical timetable occupancy must include classes without prepared student rows.
 for(const x of weekly)for(const p of x.periods){load(p.teacher,x.date,p);if(x.date===date)add(occupied,p.teacher,p);}
 for(const d of duties){load(d.cover,d.date,d);if(d.date===date){add(occupied,d.cover,d);dutyKeys.add(JSON.stringify([d.grade,d.section,d.period]));if(excluded.has(d.cover))conflicts.push({grade:d.grade,section:d.section,period:d.period,subject:d.subject,reason:'stored-waiting-cover-absent'});}}
 const addClass=(p,grade,section,canonicalOnly=false)=>{
  if(!excluded.has(p.teacher)||!targets.has(p.teacher)||p.waiting||p.followup||!grade||!section||dutyKeys.has(JSON.stringify([grade,section,p.period])))return;
  const k=JSON.stringify([p.teacher,p.period,p.start,p.end,p.subject]);
  if(!groups.has(k))groups.set(k,{original:p.teacher,period:p.period,start:p.start,end:p.end,subject:p.subject,classes:new Map()});
  const g=groups.get(k),cls={grade,section,...(canonicalOnly?{canonicalOnly:true}:{})};g.classes.set(JSON.stringify([grade,section]),cls);
 };
 for(const x of states)for(const p of x.state.slots||[]){if(x.date===date)add(occupied,p.teacher,p);if(p.waiting)load(p.teacher,x.date,p);if(x.date===date)addClass(p,x.state.profile?.grade,x.state.profile?.section);}
 // Confirmed canonical class sessions without a prepared pupil are staff
 // duties only. They never become artificial student attendance records.
 for(const x of classes)if(x.date===date)for(const p of x.periods||[])addClass(p,x.grade,x.section,true);
 const jobs=[],unassigned=[];
 for(const g of [...groups.values()].sort((a,b)=>a.start-b.start||a.original.localeCompare(b.original))){
  const free=id=>!excluded.has(id)&&!(occupied.get(id)||[]).some(p=>p.start<g.end&&g.start<p.end);
  const count=id=>loads.get(id)?.size||0;
  const eligible=staff.filter(s=>s.role==='teacher'&&free(s.id)&&count(s.id)<24).sort((a,b)=>count(a.id)-count(b.id)||a.id.localeCompare(b.id));
  const managerFree=staff.some(s=>s.id===manager&&s.role==='manager')&&free(manager),options=[...eligible.map(s=>s.id),...(managerFree?[manager]:[])],planKey=require('node:crypto').createHash('sha256').update(JSON.stringify([date,g.original,g.period,g.start,g.end,g.subject])).digest('hex');let cover=options[0]||null;if(review&&Object.hasOwn(choices,planKey)){cover=choices[planKey];if(!options.includes(cover))throw Object.assign(Error('تغيرت إتاحة المعلم البديل؛ حدّث خطة الانتظار'),{status:409});}
  const item={original:g.original,period:g.period,start:g.start,end:g.end,subject:g.subject,classes:[...g.classes.values()],...(review?{planKey,options}: {})};
  if(g.period>7){unassigned.push({...item,reason:'unsupported-period'});continue}
  if(!cover){unassigned.push(item);continue}
  add(occupied,cover,g);load(cover,date,g);jobs.push({...item,cover});
 }
 return {jobs,unassigned,...(conflicts.length?{conflicts}:{} )};
}
module.exports={plan};
