'use strict';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const {createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
function nativeRef(a,kind,id){return kind==='meetings'?'v5-meeting-'+hash(a.id+'\n'+id):'v5-native-'+hash(a.id+'\n'+kind+'\n'+id)}
async function assign(c,a,reference){
 if(a.role!=='manager'||typeof reference!=='string'||!reference||reference.length>256)fail(400,'Invalid transaction reference');
 await c.query("SELECT pg_advisory_xact_lock(hashtext($1),920027)",[a.school]);
 const prior=await c.query('SELECT number::text FROM hani_document_numbers WHERE school=$1 AND reference=$2',[a.school,reference]);
 if(prior.rowCount)return prior.rows[0].number;
 const historic=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload||{};let floor=0;for(const kind of ['meetings','letters','duties','events'])for(const item of historic[kind]||[]){const n=Number(item.number);if(Number.isSafeInteger(n)&&n>floor&&n<1000000000)floor=n}
 const r=await c.query('INSERT INTO hani_document_numbers(school,reference,number,creator) SELECT $1,$2,GREATEST(COALESCE(max(number),0),$4::bigint)+1,$3 FROM hani_document_numbers WHERE school=$1 RETURNING number::text',[a.school,reference,a.id,floor]);
 return r.rows[0].number;
}
function open(pool){return {async next(session,reference){const c=await pool.connect();try{await c.query('BEGIN');const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true AND role='manager' FOR SHARE",[session.id])).rows[0];if(!a)fail(403,'Manager only');if(!/^v5-(meeting|editorial|native)-[a-f0-9]{64}$/.test(reference||''))fail(400,'Invalid native reference');const number=await assign(c,a,reference);await c.query('COMMIT');return {number}}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}}}
async function snapshot(c,a,next,prior){const numbered=[];a={...a,role:'manager'};for(const kind of ['meetings','letters','duties']){if(!Array.isArray(next[kind]))continue;const existing=new Map((prior?.[kind]||[]).map(x=>[String(x.id),x]));const seen=new Set();for(const x of next[kind]){const id=String(x?.id??'');if(!id||id.length>128||seen.has(id))fail(400,'Invalid native document identity');seen.add(id);const priorRow=existing.get(id);if(priorRow?.cancelled2026?.record){if(x.cancelled2026?.record!==priorRow.cancelled2026.record)fail(409,'Cancelled native record locked');const confirmed=(await c.query('SELECT number::text FROM hani_document_numbers WHERE school=$1 AND reference=$2',[a.school,priorRow.cancelled2026.record])).rows[0]?.number;if(!confirmed||String(priorRow.transactionNumber)!==confirmed)fail(409,'Cancelled native number conflict');x.transactionNumber=confirmed;numbered.push({kind,id,number:confirmed});continue;}const ref=nativeRef(a,kind,id);let number=(await c.query('SELECT number::text FROM hani_document_numbers WHERE school=$1 AND reference=$2',[a.school,ref])).rows[0]?.number;if(!number&&!existing.has(id))number=await assign(c,a,ref);if(number){x.transactionNumber=number;numbered.push({kind,id,number})}else delete x.transactionNumber;}}return numbered}
function riyadhDay(at=new Date()){const f=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});const p=Object.fromEntries(f.formatToParts(at).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}
module.exports={assign,open,nativeRef,snapshot,riyadhDay};
