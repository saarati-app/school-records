'use strict';
// Hosted synthetic intake rehearsal. Accept only a coded projection from the
// local registry, never uploaded source workbooks, names or government IDs.
// This shares the existing cumulative storage adapter and verified bindings.
const {createHash,timingSafeEqual}=require('node:crypto'),core=require('./reconcile.cjs'),{resolvePair}=require('./receipt-import.cjs'),{open}=require('./storage.cjs');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
const exact=(o,keys)=>plain(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const clock=x=>typeof x==='string'&&/^(-|(?:[01]\d|2[0-3]):[0-5]\d)$/.test(x);
const validAsOf=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x&&Date.parse(x)<=Date.now()+5000;
const code=x=>Number.isSafeInteger(x)&&x>0&&x<=2147483647;
const iso=x=>{try{return typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&core.day(x)===x}catch{return false}};
const canon=x=>Array.isArray(x)?x.map(canon):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const digest=x=>createHash('sha256').update(JSON.stringify(canon(x))).digest('hex');
const equal=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const rowKeys=['teacher','day','state','arrival','departure'],permKeys=['teacher','day','requestId','status','type','from','to'];
const extendedKeys=['scope','originFromDay','originToDay','originFromClock','originToClock'];
function sanitize(pair,registry){
 if(!plain(pair)||!hex(pair.id)||!hex(registry)||!hex(pair.attendanceDigest)||!hex(pair.permissionDigest)||!iso(pair.from)||!iso(pair.to)||pair.from>pair.to||Date.parse(pair.to)-Date.parse(pair.from)>366*864e5||!Array.isArray(pair.attendance)||!pair.attendance.length||!Array.isArray(pair.permissions)||pair.attendance.length+pair.permissions.length>20000)fail(400,'Invalid coded batch');
 const attendance=pair.attendance.map(r=>{
  if(!exact(r,rowKeys)||!code(r.teacher)||!iso(r.day)||!['present','absent','unrecorded','leave'].includes(r.state)||!clock(r.arrival)||!clock(r.departure))fail(400,'Invalid coded attendance row');
  return Object.fromEntries(rowKeys.map(k=>[k,r[k]]));
 });
 const permissions=pair.permissions.map(r=>{
  const scope=r?.scope;
  // SQLite's extended workbook represents empty optional cells as null;
  // normalize only this exact schema and omit those unused cells.
  const extended=exact(r,[...permKeys,...extendedKeys]);
  if(!exact(r,permKeys)&&!extended||!code(r.teacher)||!iso(r.day)||!hex(r.requestId)||!['approved','pending','rejected'].includes(r.status)||!['شخصي','مهمة عمل','طبي','أخرى'].includes(r.type)||!clock(r.from)||!clock(r.to))fail(400,'Invalid coded permission row');
  const out=Object.fromEntries(permKeys.map(k=>[k,r[k]]));
  if(scope){
   if(!extended||!['range-review','untimed-review'].includes(scope)||!iso(r.originFromDay)||!iso(r.originToDay)||!clock(r.originFromClock)||!clock(r.originToClock)||r.from!=='-'||r.to!=='-')fail(400,'Invalid coded permission scope');
   for(const k of extendedKeys)out[k]=r[k];
  }else if(extended&&extendedKeys.some(k=>r[k]!==null))fail(400,'Unexpected permission metadata');
  return out;
 });
 for(const r of [...attendance,...permissions])if(r.day<pair.from||r.day>pair.to)fail(400,'Row out of period');
 // Enforce no duplicate rows at the transport boundary; local pair.py has
 // already deduplicated. A new envelope cannot smuggle two accounts per code.
 const check=(rows,keys)=>{const seen=new Set();for(const r of rows){const k=JSON.stringify(keys.map(f=>r[f]));if(seen.has(k))fail(409,'Duplicated coded source');seen.add(k)}};
 check(attendance,['teacher','day']);check(permissions,['teacher','day','requestId']);
 if(pair.observedAt!==undefined&&!validAsOf(pair.observedAt))fail(400,'Invalid report capture time');
 return {schema:pair.observedAt===undefined?1:2,registry,receipt:pair.id,from:pair.from,to:pair.to,attendanceDigest:pair.attendanceDigest,permissionDigest:pair.permissionDigest,attendance,permissions,...(pair.observedAt===undefined?{}:{observedAt:pair.observedAt})};
}
function envelope(pair,registry){
 if(!exact(pair,['id','from','to','attendanceDigest','permissionDigest','attendance','permissions',...(Object.hasOwn(pair||{},'observedAt')?['observedAt']:[])]))fail(400,'Unexpected local pair properties');
 const payload=sanitize(pair,registry);
 return {...payload,digest:digest(payload)};
}
function validate(en){
 if(!exact(en,['schema','registry','receipt','from','to','attendanceDigest','permissionDigest','attendance','permissions','digest',...(en?.schema===2?['observedAt']:[])])||![1,2].includes(en.schema)||!hex(en.digest))fail(400,'Coded envelope only');
 const clean=envelope({id:en.receipt,from:en.from,to:en.to,attendanceDigest:en.attendanceDigest,permissionDigest:en.permissionDigest,attendance:en.attendance,permissions:en.permissions,...(en.schema===2?{observedAt:en.observedAt}:{})},en.registry);
 if(!equal(clean.digest,en.digest))fail(409,'Coded envelope changed');
 return clean;
}
function openSyntheticTransport(pool){
 const scope=require("./deployment-scope.cjs");
 const storage=open(pool,{guard:(c,session)=>scope.actor(c,session,["manager"],{managerOnly:true,lock:true}),allowManagerSelf:true});
 async function decode(session,en){
  const cfg=scope.configuration();if(session?.id!==cfg.manager)fail(403,cfg.mode==='synthetic'?'Synthetic manager only':'Scoped Hodoor manager only');
  const data=validate(en),c=await pool.connect();
  try{
   await scope.actor(c,session,['manager'],{managerOnly:true});
   if(cfg.mode==='approved-coded'&&data.permissions.some(p=>p.type==='طبي'))fail(400,'Sensitive reason is not part of the coded attendance scope');
   const q=await c.query("SELECT fingerprint FROM hani_hodoor_v2_binding_registry WHERE school=$1",[cfg.school]);
   if(q.rowCount!==1||!equal(data.registry,q.rows[0].fingerprint))fail(409,'Verified local registry required');
   const rows=(await c.query("SELECT b.code,b.teacher FROM hani_hodoor_v2_binding b JOIN hani_sign_accounts a ON a.id=b.teacher AND a.school=b.school AND a.active AND (a.role='teacher' OR ($2::text IS NOT NULL AND a.role='manager' AND a.id=$2)) WHERE b.school=$1",[cfg.school,cfg.mode==='approved-coded'?cfg.manager:null])).rows;
   return resolvePair({id:data.receipt,...data},new Map(rows.map(x=>[Number(x.code),x.teacher])));
  }finally{c.release()}
 }
 return {async preview(session,en){return storage.preview(session,await decode(session,en))},
 async commit(session,en,token,opts){return storage.commit(session,await decode(session,en),token,opts)}};
}
module.exports={envelope,validate,openSyntheticTransport};
