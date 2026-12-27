'use strict';
// In-memory only, intentionally restricted to integrity-checked approved
// accountability/Hodoor redacted derivatives. Never reads identity tables,
// never caches explicit full-identity exports, and never authorizes a caller.
// Every entry point must authenticate and authorize the actual role/record
// first, and fetch/verify the persisted archive each time.
const {createHash}=require('node:crypto'),policy=require('./sequential-policy.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const TTL=5*60*1000,MAX_BYTES=8*1024*1024,MAX_ENTRY=2*1024*1024,MAX_COUNT=32,MAX_PENDING=8;
const entries=new Map(),pending=new Map();
let size=0,rendered=0,hits=0,joined=0;
function drop(key){const old=entries.get(key);if(old){size-=old.bytes.length;entries.delete(key);}}
function sweep(now){for(const [key,row] of entries)if(row.expires<=now)drop(key);}
function store(key,bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length>MAX_ENTRY)return;
 sweep(Date.now());drop(key);
 while(entries.size>=MAX_COUNT||size+bytes.length>MAX_BYTES){const first=entries.keys().next().value;if(first===undefined)break;drop(first);}
 if(size+bytes.length<=MAX_BYTES){entries.set(key,{bytes:Buffer.from(bytes),expires:Date.now()+TTL});size+=bytes.length;}
}
function profile(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['schoolName','teacherName'].includes(k)))fail(400,'Invalid redacted rendering profile');
 return Object.fromEntries(['schoolName','teacherName'].filter(k=>typeof value[k]==='string').map(k=>[k,value[k]]));
}
function binding(record,printProfile){if(!record||record.source||!(record.accountability?.schema===1||record.paperAttendance?.schema===1)||!policy.verify(record)||record.accountability&&record.paperAttendance)fail(409,'Approved redacted archive integrity conflict');return {kind:record.accountability?'accountability':'paper-attendance',safe:profile(printProfile)};}
function keyFor(record,byteDigest,kind,safe){return hash(JSON.stringify(['redacted-approved-v1',record.school,record.id,record.version,record.approval.digest,byteDigest,kind,safe]));}
async function renderRecord(record,kind,safe){rendered++;const pdf=require('./accountability-pdf.cjs');const bytes=kind==='accountability'?await pdf.renderForm(record,{priority:'official',printProfile:safe,includeCivilId:false}):await pdf.renderHtml(require('./paper-attendance-pdf.cjs').formHtml(record,{includeCivilId:false}),{priority:'official',schoolStamp:require('./approval-stamp.cjs').resource(record)});if(!Buffer.isBuffer(bytes)||bytes.subarray(0,5).toString()!=='%PDF-')fail(503,'Invalid redacted PDF');return bytes;}
// Only the known no-ID renderer can seed the cache at new approval. The
// caller persists these exact bytes and digest; any rollback leaves an
// inaccessible entry until TTL (every read requires the actual archive).
async function renderFresh(record,{printProfile={}}={}){const {kind,safe}=binding(record,printProfile),bytes=await renderRecord(record,kind,safe);store(keyFor(record,hash(bytes),kind,safe),bytes);return bytes;}
async function approved(record,archive,{printProfile={}}={}){
 const {kind,safe}=binding(record,printProfile);
 if(!archive||archive.approval_digest!==record.approval.digest||!Buffer.isBuffer(archive.pdf)||hash(archive.pdf)!==archive.byte_digest)fail(409,'Approved redacted archive integrity conflict');
 // Approval and archive hashes, record ID/version and tenant are bound to
 // the rendering profile. A changed source cannot return stale cached bytes.
 const key=keyFor(record,archive.byte_digest,kind,safe);
 sweep(Date.now());const old=entries.get(key);
 if(old){entries.delete(key);entries.set(key,old);hits++;return Buffer.from(old.bytes);}
 if(pending.has(key)){joined++;return Buffer.from(await pending.get(key));}
 async function render(){const bytes=await renderRecord(record,kind,safe);store(key,bytes);return bytes;}
 // Only a bounded number of in-flight dedupe keys. The existing renderer
 // also caps concurrent processes and its own queue. Failed render promises
 // are always evicted; never serve unverified or partial buffers.
 if(pending.size>=MAX_PENDING)return Buffer.from(await render());
 const job=render();pending.set(key,job);try{return Buffer.from(await job);}finally{pending.delete(key);}
}
// Selected background Hodoor read shares exact redacted bytes, not originals.
async function preparePaper(record,archive,signal){
 const {kind,safe}=binding(record,{});if(kind!=='paper-attendance')fail(409,'Invalid paper preparation');
 if(!archive||archive.approval_digest!==record.approval.digest||!Buffer.isBuffer(archive.pdf)||hash(archive.pdf)!==archive.byte_digest)fail(409,'Approved redacted archive integrity conflict');
 const key=keyFor(record,archive.byte_digest,kind,safe);sweep(Date.now());const old=entries.get(key);if(old){entries.delete(key);entries.set(key,old);hits++;return Buffer.from(old.bytes);}
 if(signal?.aborted)fail(503,'Preparation canceled');
 rendered++;const bytes=await require('./accountability-pdf.cjs').renderHtml(require('./paper-attendance-pdf.cjs').formHtml(record,{includeCivilId:false}),{priority:'background',signal,schoolStamp:require('./approval-stamp.cjs').resource(record)});
 if(signal?.aborted||!Buffer.isBuffer(bytes)||bytes.subarray(0,5).toString()!=='%PDF-')fail(503,'Preparation canceled');store(key,bytes);return bytes;
}
// Internal diagnostics/test-only aggregate counters; no keys or record data.
function stats(){sweep(Date.now());return {entries:entries.size,bytes:size,pending:pending.size,rendered,hits,joined};}
module.exports={approved,renderFresh,preparePaper,stats};
