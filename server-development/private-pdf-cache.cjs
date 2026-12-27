'use strict';
// Read-only derivative cache. The calling route has already authenticated;
// every subsequent GET still executes its normal data/record authorization.
// A digest includes exact renderer input, stamp, school, actor, audience,
// term and route. No browser storage, no explicit identity export, no POST.
const {AsyncLocalStorage}=require('node:async_hooks'),{createHash}=require('node:crypto');
const scope=new AsyncLocalStorage(),cache=new Map(),pending=new Map();
const TTL=2*60*60*1000,MAX_BYTES=64*1024*1024,MAX_COUNT=128,MAX_ENTRY=24*1024*1024;let used=0,hits=0,misses=0,joined=0;
const hash=x=>createHash('sha256').update(x).digest('hex');
function enter(actor,req,pathname){
 if(req.method!=='GET'||req.headers['x-hani-authority-grant']!==undefined||req.headers['x-hani-official-export']!==undefined)return;
 if(!/^(?:\/api\/signing\/(?:records\/[a-zA-Z0-9_-]{1,128}\/(?:pdf|preview-pdf)|(?:teacher|director|supervisor)-portfolio\/pdf|staff-ledger\/(?:archive|personal|cumulative|waiting-report|preview-template)\.pdf|clean-hodoor\/archive\.pdf|paper-attendance\/template\.pdf|attendance\/(?:day-archive\.pdf|parent-daily\.pdf|daily\.pdf|review-pdf)|clean-documents\/(?:templates\/[a-zA-Z0-9_-]+|weekly\/(?:[a-zA-Z0-9_-]+\/)?cumulative\.pdf)|authority-review\/pdf))$/.test(pathname))return;
 if(!actor?.school||!actor?.role||!actor?.id)return;
 const u=req.url?new URL(req.url,'http://localhost'):null;scope.enterWith([actor.school,actor.id,actor.role,pathname,req.headers['x-hani-academic-year']||u?.searchParams.get('academicYear')||null,req.headers['x-hani-semester']||u?.searchParams.get('semester')||null]);
}
function drop(k){const x=cache.get(k);if(x){used-=x.bytes.length;cache.delete(k);}}
function sweep(){for(const [k,x] of cache)if(x.until<=Date.now())drop(k);}
async function render(input,produce){
 const context=scope.getStore();if(!context)return produce();
 const key=hash(JSON.stringify([context,input]));
 sweep();const existing=cache.get(key);
 if(existing){cache.delete(key);cache.set(key,existing);hits++;return Buffer.from(existing.bytes);}
 if(pending.has(key)){joined++;return Buffer.from(await pending.get(key));}
 misses++;async function run(){const b=await produce();if(Buffer.isBuffer(b)&&b.length<=MAX_ENTRY&&b.subarray(0,5).toString()==='%PDF-'){drop(key);while(cache.size>=MAX_COUNT||used+b.length>MAX_BYTES)drop(cache.keys().next().value);cache.set(key,{bytes:Buffer.from(b),until:Date.now()+TTL});used+=b.length;}return b;}
 if(pending.size>=8)return run();const job=run();pending.set(key,job);try{return Buffer.from(await job);}finally{pending.delete(key);}
}
// Internal prepared term artifacts are published only AFTER the caller
// rechecks the authoritative fence and all exact record/approval invariants.
// Reuse the existing byte-bounded LRU, not a duplicate PDF store.
function peek(input){const context=scope.getStore();if(!context)return null;sweep();const key=hash(JSON.stringify([context,input])),existing=cache.get(key);if(!existing)return null;cache.delete(key);cache.set(key,existing);hits++;return Buffer.from(existing.bytes);}
function remember(input,b){const context=scope.getStore();if(!context||!Buffer.isBuffer(b)||b.length>MAX_ENTRY||b.subarray(0,5).toString()!=='%PDF-')return false;const key=hash(JSON.stringify([context,input]));drop(key);while(cache.size>=MAX_COUNT||used+b.length>MAX_BYTES)drop(cache.keys().next().value);cache.set(key,{bytes:Buffer.from(b),until:Date.now()+TTL});used+=b.length;misses++;return true;}
function runWaitingPreparation(actor,term,fn){if(actor.role!=='manager'||!term?.academicYear||!term?.semester)throw Error('Invalid internal preparation scope');return scope.run([actor.school,actor.id,actor.role,'/api/signing/staff-ledger/archive.pdf',String(term.academicYear),String(term.semester)],fn);}
function runStudentPreparation(actor,term,fn){if(actor.role!=='manager'||!actor.id||!actor.school||!term?.academicYear||!term?.semester)throw Error('Invalid internal preparation scope');return scope.run([actor.school,actor.id,actor.role,'/api/signing/attendance/daily.pdf',String(term.academicYear),String(term.semester)],fn);}
function stats(){sweep();return {entries:cache.size,bytes:used,pending:pending.size,hits,misses,joined};}
function runHodoorPreparation(actor,term,fn){if(actor.role!=='manager'||!actor.id||!actor.school||!term?.academicYear||!term?.semester)throw Error('Invalid internal preparation scope');return scope.run([actor.school,actor.id,actor.role,'/api/signing/clean-hodoor/archive.pdf',String(term.academicYear),String(term.semester)],fn);}
module.exports={enter,render,peek,remember,runWaitingPreparation,runStudentPreparation,runHodoorPreparation,stats,enabled:()=>!!scope.getStore(),reset:()=>scope.enterWith(null)};
