'use strict';
const {days}=require('./staff-reconciliation.cjs'),{createHash}=require('node:crypto');
const kinds=['emergency','sick','sports','annual','work-assignment','companion','training-permission'];
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const digest=b=>createHash('sha256').update(b).digest('hex');
const one=(x,a)=>a.includes(x);
const ref=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
function media(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<8||bytes.length>5*1024*1024)fail(400,'Invalid evidence file size');
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.length>=33)return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217)return 'image/jpeg';
 if(bytes.subarray(0,5).toString('ascii')==='%PDF-'&&bytes.subarray(-1024).includes(Buffer.from('%%EOF')))return 'application/pdf';
 fail(400,'Unsupported evidence file');
}
function clock(s){if(typeof s!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))fail(400,'Invalid attendance time');return s}
function normalize(b,bytes){
 if(!b||typeof b!=='object'||!one(b.type,['fares','paper','calendar','manual']))fail(400,'Invalid evidence type');
 const type=b.type,teacher=type==='calendar'?null:b.teacher,from=type==='paper'?b.day:b.from,to=type==='paper'?b.day:b.to;
 if(type==='calendar'&&b.teacher!=null||type!=='calendar'&&!ref(teacher))fail(400,'Invalid teacher');
 try{days(from,to)}catch{fail(400,'Invalid evidence dates')}
 let details;
 if(type==='fares'){
  if(!one(b.kind,kinds)||!one(b.externalState,['approved','pending','rejected']))fail(400,'Invalid Fares decision');
  details={kind:b.kind,externalState:b.externalState};
 }else if(type==='paper'){
  const arrival=clock(b.arrival),departure=clock(b.departure);
  if(arrival>=departure)fail(400,'Departure must follow arrival');
  details={arrival,departure};
 }else if(type==='calendar'){
  if(!one(b.kind,['official','extended','suspension'])||!one(b.scope,['students','staff','all']))fail(400,'Invalid calendar decision');
  details={kind:b.kind,scope:b.scope};
 }else{
  if(!one(b.kind,[...kinds,'absence']))fail(400,'Invalid manual decision');
  details={kind:b.kind};
 }
 const mediaType=media(bytes);
 // Media identification is a signature check, not OCR, malware scanning or authenticity verification.
 const fileDigest=digest(bytes),id='evidence-'+digest(JSON.stringify([type,teacher,from,to,details,fileDigest]));
 return {id,type,teacher,from,to,details,mediaType,fileDigest};
}
function project(rows){
 const out={fares:[],paper:[],calendar:[],manual:[]};
 for(const r of rows){
  if(r.state!=='reviewed')continue;
  const base={id:r.id,teacher:r.teacher,from:r.from,to:r.to,source:r.id};
  switch(r.type){
  case 'fares':out.fares.push({...base,kind:r.details.kind,state:r.details.externalState});break;
  case 'paper':out.paper.push({id:r.id,teacher:r.teacher,day:r.from,state:'approved',arrival:r.details.arrival,departure:r.details.departure});break;
  case 'calendar':out.calendar.push({id:r.id,from:r.from,to:r.to,source:r.id,kind:r.details.kind,scope:r.details.scope,state:'approved'});break;
  case 'manual':out.manual.push({...base,kind:r.details.kind,state:'confirmed'});break;
  }
 }
 return out;
}
module.exports={normalize,project,fail};
