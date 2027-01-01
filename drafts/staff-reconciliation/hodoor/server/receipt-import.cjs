'use strict';
// Bridge the ONE accepted pair into the existing cumulative storage adapter.
// Test lane only: no MRFQY, no production accounts, no signatures or tasks issued.
const {execFile}=require('node:child_process');
const path=require('node:path');
const {folder}=require('./drop.cjs');
const core=require('./reconcile.cjs');
const {open}=require('./storage.cjs');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function readReceipt(receipt,directory=folder()){
 if(!hex(receipt))fail(400,'Invalid receipt');
 return new Promise((resolve,reject)=>{
  const child=execFile(require('./python-runtime.cjs').interpreter(),['-I','-B',path.join(__dirname,'pair.py'),directory,'read'],
   {timeout:24000,windowsHide:true,maxBuffer:24*1024*1024},(error,stdout)=>{
    if(error)return reject(Object.assign(Error('Receipt unavailable'),{status:422}));
    try{resolve(JSON.parse(stdout))}catch{reject(Error('Invalid receipt content'))}
   });
  child.stdin.on('error',reject);child.stdin.end(JSON.stringify({receipt}));
 });
}
function resolvePair(pair,bindings){
 if(!pair||!hex(pair.id)||!hex(pair.attendanceDigest)||!hex(pair.permissionDigest)||!Array.isArray(pair.attendance)||!pair.attendance.length||!Array.isArray(pair.permissions))fail(422,'Invalid accepted pair');
 const from=core.day(pair.from),to=core.day(pair.to);
 if(from>to||Date.parse(to)-Date.parse(from)>366*86400000)fail(422,'Invalid period');
 const ids=new Set(),used=new Map();
 for(const row of pair.attendance){
  if(!Number.isSafeInteger(row.teacher)||row.teacher<1)fail(422,'Invalid teacher code');
  const account=bindings.get(row.teacher);
  if(typeof account!=='string'||!account)fail(409,'Teacher number needs verified account mapping');
  if(!used.has(row.teacher)&&ids.has(account))fail(409,'Ambiguous account mapping');
  ids.add(account);used.set(row.teacher,account);
 }
 const days=new Set(pair.attendance.map(x=>JSON.stringify([x.teacher,core.day(x.day)])));
 function bind(r){const day=core.day(r.day),teacher=used.get(r.teacher);
  if(day<from||day>to||!teacher||(!r.scope&&!days.has(JSON.stringify([r.teacher,day]))))fail(422,'Conflicting receipt row');
  return {teacher,day};
 }
 const capture=pair.observedAt;
 const capturedDay=capture?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date(capture)):null;
 if(capture&&(!capturedDay||to>capturedDay))fail(422,'Report period after capture');
 const attendance=pair.attendance.map(r=>({...bind(r),state:r.state,arrival:r.arrival,departure:r.departure,exits:[],...(capture?{reportAsOf:r.day<capturedDay?new Date(Date.parse(r.day+'T21:00:00Z')).toISOString():capture}:{} )}));
 const permissions=pair.permissions.map(r=>{
  if(!hex(r.requestId))fail(422,'Invalid coded request');
  return {...bind(r),requestId:r.requestId,status:r.status,type:r.type,from:r.from,to:r.to,...(r.scope?{scope:r.scope,originFromDay:r.originFromDay,originToDay:r.originToDay,originFromClock:r.originFromClock,originToClock:r.originToClock}:{})};
 });
 if(core.ingest(core.newStore(),{attendance,permissions}).requiresReview)fail(409,'Conflicting observations');
 return {from,to,attendanceDigest:pair.attendanceDigest,permissionDigest:pair.permissionDigest,attendance,permissions};
}
function openReceiptImport(pool,{read=readReceipt,reserve}={}){
 const storage=open(pool);
 async function batch(session,receipt){
  if(!session||session.id!=='acceptance-manager'||!hex(receipt))fail(403,'Synthetic manager only');
  await require('./binding.cjs').sync(pool,session,{reserve});
  const c=await pool.connect();
  let bindings;
  try{
   const actor=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school='hani-acceptance-synthetic' AND role='manager' AND active AND current_database()='hani_acceptance'",[session.id]);
   if(actor.rowCount!==1)fail(403,'Synthetic database only');
   const q=await c.query("SELECT b.code,b.teacher FROM hani_hodoor_v2_binding b JOIN hani_sign_accounts a ON a.id=b.teacher AND a.school=b.school AND a.active AND a.role='teacher' WHERE b.school='hani-acceptance-synthetic' ORDER BY b.code");
   bindings=new Map(q.rows.map(x=>[Number(x.code),x.teacher]));
  }finally{c.release()}
  return resolvePair(await read(receipt),bindings);
 }
 return {
  async preview(session,receipt){return storage.preview(session,await batch(session,receipt))},
  async commit(session,receipt,token,options){return storage.commit(session,await batch(session,receipt),token,options)}
 };
}
module.exports={readReceipt,resolvePair,openReceiptImport};
