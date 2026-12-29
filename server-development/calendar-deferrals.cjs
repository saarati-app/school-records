'use strict';
const {createHash}=require('node:crypto'),calendar=require('./reviewed-calendar.cjs');
const dayDelta=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const noCarry=new Set(['absence','absence-folder','absence-new','absence-days','absence-event','absence-teacher','absence-day','waiting','waiting-day','cumulative','hodoor','student-attendance','student-review','class-followup']);
const termAt=(terms,day)=>terms.find(t=>t.from<=day&&day<=t.to);
const hashRule=r=>createHash('sha256').update(JSON.stringify([r.id,r.frequency,r.start,r.weekday??null,r.day??null,r.target,r.title??null])).digest('hex');
function nextWorking(day,terms,closures){const last=terms.map(t=>t.to).sort().at(-1);if(!last)return null;for(let d=dayDelta(day,1),n=0;d<=last&&n<732;d=dayDelta(d,1),n++){if(termAt(terms,d)&&!calendar.closedOn(closures,d,'staff'))return d;}return null;}
function entries({event,rules,terms,closures,organizer,shortcuts,complete=()=>false}){
 const reminders=require('./clean-reminders.cjs'),out=[];
 if(!event.nonworking)return out;
 for(let d=event.from;d<=event.to;d=dayDelta(d,1)){
  const t=termAt(terms,d);if(!t||calendar.weeklyOff(d))continue;
  const model=reminders.project(rules,new Date(d+'T12:00:00Z'),organizer,terms.filter(x=>x.academicYear===t.academicYear),shortcuts);
  for(const item of model.items){if(noCarry.has(item.route.name))continue;const rule=rules.find(r=>r.id===item.id);if(!rule||complete(item,d,t,rule))continue;const due=nextWorking(d,terms,closures),effective=due?termAt(terms,due):null;out.push({reminderId:item.id,originalDue:d,originalYear:t.academicYear,originalSemester:Number(t.semester),originalRevision:t.revision,effectiveDue:due,effectiveYear:effective?.academicYear||null,effectiveSemester:effective?Number(effective.semester):null,effectiveRevision:effective?.revision||null,ruleDigest:hashRule(rule),snapshot:item});}
 }
 return out;
}
module.exports={entries,nextWorking,hashRule,noCarry,termAt};
