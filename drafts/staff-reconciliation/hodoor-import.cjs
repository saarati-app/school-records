'use strict';
// Validation stage after Excel decoding. No names are implicitly matched and no source is auto-approved.
const {createHash}=require('node:crypto');
const {days}=require('./staff-reconciliation.cjs');
const HASH=/^[a-f0-9]{64}$/;
const reference=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
function normalized(v){return typeof v==='string'?v.trim():v}
function iso(v,format){
 if(format==='excel-1900'){
  if(!Number.isSafeInteger(v)||v<1||v===60||v>2958465)throw Error('Invalid Excel date');
  const date=new Date(Date.UTC(1899,11,31)+(v-(v>60?1:0))*86400000).toISOString().slice(0,10);days(date,date);return date;
 }
 if(typeof v!=='string')throw Error('Date is not text');
 v=v.trim().replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
 let result;
 if(format==='iso')result=v;
 else if(format==='day-month-year'){const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);if(!m)throw Error('Invalid date format');result=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')}
 else throw Error('Explicit date format required');
 days(result,result);return result;
}
function preview({rows,mapping,teacherMap,statusMap,fileDigest,worksheetIndex,dateFormat}){
 if(!Array.isArray(rows)||rows.length>20000||!HASH.test(fileDigest)||!Number.isInteger(worksheetIndex)||worksheetIndex<1||worksheetIndex>10||!mapping||!Object.hasOwn(mapping,'teacher')||!Object.hasOwn(mapping,'day')||!Object.hasOwn(mapping,'state'))throw Error('Invalid import input');
 const cols=[mapping.teacher,mapping.day,mapping.state];if(cols.some(x=>!Number.isSafeInteger(x)||x<0||x>255)||new Set(cols).size!==3)throw Error('Invalid columns');
 if(!['iso','day-month-year','excel-1900'].includes(dateFormat))throw Error('Explicit date format required');
 if(!teacherMap||typeof teacherMap!=='object'||Array.isArray(teacherMap)||!statusMap||typeof statusMap!=='object'||Array.isArray(statusMap))throw Error('Explicit maps required');
 const events=[],provenance=[],issues=[],seen=new Map();
 for(let i=0;i<rows.length;i++){
  const row=rows[i],rowNumber=i+2; // first row is the explicitly mapped header
  if(!Array.isArray(row)){issues.push({row:rowNumber,reason:'invalid-row'});continue}
  const rawTeacher=normalized(row[mapping.teacher]),rawState=normalized(row[mapping.state]);
  if(row.every(x=>x==null||normalized(x)===''))continue;
  const teacher=typeof rawTeacher==='string'&&Object.hasOwn(teacherMap,rawTeacher)?teacherMap[rawTeacher]:null;
  const state=typeof rawState==='string'&&Object.hasOwn(statusMap,rawState)?statusMap[rawState]:null;
  if(!reference(teacher)){issues.push({row:rowNumber,reason:'teacher-needs-confirmation'});continue}
  if(!['present','absent','unrecorded'].includes(state)){issues.push({row:rowNumber,reason:'unknown-attendance-status'});continue}
  let day;try{day=iso(row[mapping.day],dateFormat)}catch{issues.push({row:rowNumber,reason:'invalid-date'});continue}
  const key=JSON.stringify([teacher,day,state]);
  const id='hodoor-'+createHash('sha256').update(key).digest('hex');
  provenance.push({id,fileDigest,worksheetIndex,row:rowNumber});
  if(seen.has(key)){issues.push({row:rowNumber,reason:'duplicate-row',firstRow:seen.get(key)});continue}
  seen.set(key,rowNumber);events.push({id,teacher,day,state});
 }
 const states=new Map();
 for(const e of events){const key=JSON.stringify([e.teacher,e.day]);if(!states.has(key))states.set(key,[]);states.get(key).push(e)}
 for(const group of states.values()){const meaningful=new Set(group.map(x=>x.state).filter(x=>x!=='unrecorded'));if(meaningful.size>1)for(const e of group)issues.push({row:seen.get(JSON.stringify([e.teacher,e.day,e.state])),reason:'conflicting-attendance-day'})}
 return {events,provenance,issues,requiresReview:issues.some(x=>x.reason!=='duplicate-row'),absent:events.filter(e=>e.state==='absent').length};
}
module.exports={preview,iso};
