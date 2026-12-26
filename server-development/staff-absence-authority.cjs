'use strict';
// Disabled contract checkpoint. No HTTP route or workflow can call this until
// the issuance/store/PDF/waiting refactor and the PG acceptance suite pass.
const {createHash}=require('node:crypto');
const authority=require('./school-authority.cjs'),term=require('./academic-terms.cjs');
const MODULE='teacher-absence',moduleTarget=Object.freeze({module:MODULE,kind:'module',key:MODULE});
const fail=()=>{throw Object.assign(Error('تعذر التحقق من صلاحية مساءلة الغياب.'),{status:403})};
const keyOf=(school,key)=>'absence-'+createHash('sha256').update(JSON.stringify([school,key])).digest('hex');
const validKey=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const validId=x=>typeof x==='string'&&/^absence-[a-f0-9]{64}$/.test(x);
const exactTarget=id=>Object.freeze({module:MODULE,kind:'record',key:id});
const receipts=new WeakMap(),provenances=new WeakSet(),batches=new WeakMap();
const same=(a,b)=>a.id===b.id&&a.teacher===b.teacher&&a.from===b.from&&a.to===b.to;
async function linkedTeacher(c,a,teacher){
 if(typeof teacher!=='string'||!teacher||teacher.length>200)return false;
 const row=(await c.query("SELECT a.id,b.source_staff_id FROM hani_sign_accounts a JOIN hani_staff_account_bindings b ON b.school=a.school AND b.account=a.id WHERE a.school=$1 AND a.id=$2 AND a.role='teacher' AND a.active FOR SHARE OF a",[a.school,teacher])).rows;
 if(row.length!==1)return false;
 const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload,source=row[0].source_staff_id;
 return !!stage&&(stage.staff||[]).filter(x=>String(x.id??'')===source).length===1&&!(stage.rawRetiredStaff2026||[]).some(x=>String(x.id)===source);
}
async function canonicalEvent(c,a,scope,event,delegate){
 if(!event||event.kind!=='absence'||!validKey(event.key)||!term.contained(scope,event.from,event.to)||typeof event.note!=='string'||event.note.length>2000||delegate&&event.teacher===a.id||event.reissueOf!==undefined)fail();
 if(!await linkedTeacher(c,a,event.teacher))fail();
 return Object.freeze({id:keyOf(a.school,event.key),teacher:event.teacher,from:event.from,to:event.to});
}
// The future policy must hash issuerAuthority alongside ink and state.
function issuerAttribution(r){
 const m=r.slots[0],p=r.accountability.issuerAuthority;
 if(m.signedBy===m.account)return !p&&['remote','in-person'].includes(m.method);
 return validProvenance({receipt:p,binding:r.accountability.issuerAuthorityBinding},r,'issue')&&p.actorAccount===m.signedBy&&m.method==='delegated-authority';
}
async function canonicalRecord(c,a,scope,id,{decision=false,delegate=false}={}){
 if(!validId(id))fail();
 const rows=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows;
 const r=rows.length===1?rows[0].state:null,t=r?.accountability;
 if(!r||r.id!==id||r.school!==a.school||t?.schema!==1||!term.contained(scope,t.from,t.to)||delegate&&t.teacher===a.id||r.cancelled)fail();
 const facts=(await c.query("SELECT event_key,teacher,from_day::text AS \"from\",to_day::text AS \"to\" FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day=$3 AND to_day=$4",[a.school,t.teacher,t.from,t.to])).rows.filter(e=>keyOf(a.school,e.event_key)===id);
 if(facts.length!==1||!await linkedTeacher(c,a,t.teacher))fail();
 if(decision&&(r.approval||r.slots?.length!==2||r.slots[0]?.id!=='manager'||r.slots[0].role!=='manager'||!r.slots[0].ink||!issuerAttribution(r)||r.slots[1]?.id!=='teacher'||r.slots[1].role!=='teacher'||r.slots[1].account!==t.teacher||r.slots[1].signedBy!==t.teacher||!r.slots[1].ink||!['remote','in-person','witnessed-in-person'].includes(r.slots[1].method)))fail();
 return {record:r,target:Object.freeze({id,teacher:t.teacher,from:t.from,to:t.to})};
}
function makeReceipt(c,context,target,action){
 const receipt=Object.freeze({schema:1,grantId:context.grantId,grantRevision:context.grantRevision,mode:context.mode,school:context.school,principalAccount:context.principalAccount,principalName:context.principalName,schoolName:context.schoolName,actorAccount:context.actorAccount,actorName:context.actorName,actorRole:context.actorRole,academicYear:context.academicYear,semester:context.semester,effectiveDay:context.effectiveDay,action,target});
 receipts.set(receipt,{c,context});
 return receipt;
}
// The adapter must call this inside its actual transaction before ledger/waiting
// writes. Preview may use the same authorization but must not retain receipts.
async function issue(c,session,scope,grantId,event,action='issue'){
 let target;if(!['issue','fill'].includes(action))fail();
 const ctx=await authority.authorize(c,session,scope,grantId,moduleTarget,action,{validateTarget:async(db,a,s)=>{
  target=await canonicalEvent(db,a,s,event,true);return true;
 }});
 return makeReceipt(c,ctx,target,action);
}
// Existing facts/records are derived and locked *after* the school-authority
// lock, not based on a target key or teacher supplied by the client.
async function decide(c,session,scope,grantId,id){
 let locked;
 if(!validId(id))fail();
 const ctx=await authority.authorize(c,session,scope,grantId,exactTarget(id),'approve',{validateTarget:async(db,a,s)=>{
  locked=await canonicalRecord(db,a,s,id,{decision:true,delegate:true});return true;
 }});
 if(locked.record.slots[0].account!==ctx.principalAccount)fail();
 return {record:locked.record,receipt:makeReceipt(c,ctx,locked.target,'approve')};
}
// Future caller: pass receipt directly within this locked transaction to a
// narrowly scoped policy method; never accept provenance or receipt in JSON.
async function provenance(c,receipt,action,actor,record){
 await authorization(c,actor,receipt);
 const marked=receipts.get(receipt);
 if(!marked||marked.c!==c||receipt.action!==action||actor?.id!==receipt.actorAccount||actor.role!=='teacher'||actor.school!==receipt.school||record.school!==receipt.school||record.slots?.[0]?.account!==receipt.principalAccount||!same(receipt.target,{id:record.id,teacher:record.accountability?.teacher,from:record.accountability?.from,to:record.accountability?.to}))fail();
 // Consume to prevent mistaken in-process reuse. DB retry must reauthorize.
 receipts.delete(receipt);
 const {target}=receipt;
 const proof=Object.freeze({receipt:authority.snapshot(marked.context),binding:Object.freeze({recordId:target.id,teacher:target.teacher,from:target.from,to:target.to})});
 provenances.add(proof);return proof;
}
function validProvenance(p,r,action){
 const x=p?.receipt,b=p?.binding;
 return authority.validReceipt(x)&&x.action===action&&x.school===r.school&&x.target.module===MODULE&&b?.recordId===r.id&&b.teacher===r.accountability?.teacher&&b.from===r.accountability.from&&b.to===r.accountability.to&&x.principalAccount===r.slots?.[0]?.account&&x.actorAccount!==b.teacher&&(x.target.kind==='module'||x.target.kind==='record'&&x.target.key===r.id);
}
function consumeProvenance(p,a,r,action){
 if(!provenances.has(p)||!validProvenance(p,r,action)||a?.id!==p.receipt.actorAccount||a.role!=='teacher'||a.school!==p.receipt.school)fail();
 provenances.delete(p);return p;
}
async function authorization(c,a,receipt){
 const stored=receipts.get(receipt);if(!stored||stored.c!==c||!await authority.isAuthorized(stored.context,c,a,receipt.action))fail();return stored.context;
}
async function stampPrincipal(c,a,receipt){
 await authorization(c,a,receipt);if(receipts.get(receipt)?.c!==c||receipt.action!=='approve'||a?.role!=='teacher'||a.id!==receipt.actorAccount||a.school!==receipt.school)fail();
 return {account:receipt.principalAccount,school:receipt.school};
}
async function read(c,session,scope,grantId,id){
 let locked;
 if(!validId(id))fail();
 const ctx=await authority.authorize(c,session,scope,grantId,exactTarget(id),'read',{validateTarget:async(db,a,s)=>{locked=await canonicalRecord(db,a,s,id,{delegate:false});return true;}});
 if(locked.record.slots[0].account!==ctx.principalAccount)fail();
 return {record:locked.record,context:ctx};
}
async function readModule(c,session,scope,grantId){
 return authority.authorize(c,session,scope,grantId,moduleTarget,'read',{validateTarget:async()=>true});
}
// All issue batch operations remain in one PostgreSQL client and transaction.
// Each saved event has its own single-use provenance receipt; derived waiting
// is permitted only for actually selected absent teacher + date, never by a
// module-wide generic teacher operation.
async function beginBatch(c,a,session,scope,grantId,events,action='issue'){
 if(a.role!=='teacher'||a.id!==session.id||batches.has(c)||!Array.isArray(events)||!events.length||events.length>30)fail();
 const rs=new Map();
 for(const e of events){const r=await issue(c,session,scope,grantId,e,action);if(rs.has(r.target.id))fail();rs.set(r.target.id,r);}
 const first=[...rs.values()][0];
 if([...rs.values()].some(r=>r.principalAccount!==first.principalAccount||r.school!==first.school||r.grantId!==first.grantId||r.grantRevision!==first.grantRevision))fail();
 batches.set(c,{actor:a.id,school:a.school,principal:first.principalAccount,principalName:first.principalName,rs});
 return first;
}
function endBatch(c){batches.delete(c);}
function batch(c,a){
 const b=batches.get(c);if(!b||a?.role!=='teacher'||b.actor!==a.id||b.school!==a.school)fail();
 return b;
}
function batchPrincipal(c,a){return a.role==='manager'?a.id:batch(c,a).principal;}
function batchPrincipalName(c,a){return a.role==='manager'?null:batch(c,a).principalName;}
function batchIssue(c,a,event){
 if(a.role==='manager')return null;
 const key=keyOf(a.school,event.key),r=batch(c,a).rs.get(key);
 if(!r||!same(r.target,{id:key,teacher:event.teacher,from:event.from,to:event.to}))fail();
 return r;
}
function batchDate(c,a,date,original=null){
 if(a.role==='manager')return true;
 if(![...batch(c,a).rs.values()].some(r=>(original===null||r.target.teacher===original)&&r.target.from<=date&&date<=r.target.to))fail();
 return true;
}
function batchReceiptForDate(c,a,date,original){const r=[...batch(c,a).rs.values()].find(r=>r.target.teacher===original&&r.target.from<=date&&date<=r.target.to);if(!r)fail();return r;}
function batchRecord(c,a,id){
 if(a.role==='manager')return null;
 const receipt=batch(c,a).rs.get(id);if(!receipt)fail();return receipt;
}
function signatureCaption(p){
 if(!authority.validReceipt(p))fail();
 return p.mode==='acting'?{principal:p.principalName,proxy:'عنه '+p.actorRole+' / '+p.actorName,inkColor:'#194da6'}:{principal:null,proxy:p.actorRole+' / '+p.actorName,inkColor:'#194da6'};
}
async function managerIssue(c,session,scope,event){
 return authority.managerWrite(c,session,scope,[moduleTarget],'issue',{validateTargets:async(db,a,s)=>{await canonicalEvent(db,a,s,event,false);return true;}});
}
async function managerDecision(c,session,scope,id){
 if(!validId(id))fail();
 return authority.managerWrite(c,session,scope,[exactTarget(id)],'approve',{validateTargets:async(db,a,s)=>{await canonicalRecord(db,a,s,id,{decision:true});return true;}});
}
async function currentScope(c,a,from,to,selected=null){
 const ready=(await c.query("SELECT to_regclass('public.hani_school_authority_grants') IS NOT NULL AS ready")).rows[0]?.ready;if(!ready)return null;
 if(selected){term.checkDates(selected,from,to);return selected;}
 const rows=(await c.query('SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to",revision FROM hani_academic_terms WHERE school=$1 AND from_day<=$2 AND to_day>=$3',[a.school,from,to])).rows;if(rows.length>1)fail();return rows[0]||null;
}
async function guardManagerEvent(c,a,scope,event,action='issue'){
 if(a.role!=='manager'||event?.kind!=='absence')return;
 const s=await currentScope(c,a,event.from,event.to,scope);if(!s)return;
 // New issue targets module; a record-specific decision grant cannot prevent
 // unrelated new factual absences.
 return authority.managerWrite(c,a,s,[moduleTarget],action,{validateTargets:async()=>true});
}
async function guardManagerRecord(c,a,scope,id,actions=['approve']){
 if(a.role!=='manager'||!validId(id))return;
 const row=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,id])).rows[0]?.state;if(!row?.accountability)return;
 const s=await currentScope(c,a,row.accountability.from,row.accountability.to,scope);if(!s)return;
 for(const action of actions)await authority.managerWrite(c,a,s,[exactTarget(id)],action,{validateTargets:async(db,actor,actual)=>{
  // Compare original target after acquiring the school lock, so a concurrent
  // revision/grant cannot escape the same locked transaction.
  const latest=(await db.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[actor.school,id])).rows[0]?.state;
  return latest?.accountability?.schema===1&&latest.accountability.from===row.accountability.from&&latest.accountability.to===row.accountability.to&&latest.accountability.teacher===row.accountability.teacher&&term.contained(actual,latest.accountability.from,latest.accountability.to);
 }});
}
module.exports={issue,decide,read,readModule,canonicalRecord,provenance,consumeProvenance,validProvenance,authorization,stampPrincipal,signatureCaption,managerIssue,managerDecision,beginBatch,endBatch,batchPrincipal,batchPrincipalName,batchIssue,batchDate,batchReceiptForDate,batchRecord,guardManagerEvent,guardManagerRecord};
