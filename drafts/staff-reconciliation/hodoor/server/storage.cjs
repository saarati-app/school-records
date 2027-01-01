'use strict';
// Adapter for existing server-owned PostgreSQL pool. Caller supplies verified central session;
// this draft is not wired to any public endpoint; no direct file or HR writes.
const {createHash}=require('node:crypto');const core=require('./reconcile.cjs');
const digest=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const rawDigest=p=>{const {reportAsOf,...rest}=p||{};return digest(canon(rest))};
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const fail=(code,msg)=>{throw Object.assign(Error(msg),{status:code})};
function open(pool,{guard,allowManagerSelf=false}={}){
 async function tx(session,fn){if(!session||typeof session.id!=='string')fail(401,'Unauthorized');const c=await pool.connect();try{
 await c.query('BEGIN');const a=await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE',[session.id]);if(a.rowCount!==1)fail(401,'Unauthorized');const actor=a.rows[0];
 if(guard)await guard(c,session,actor);
 const val=await fn(c,actor);await c.query('COMMIT');return val;
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 async function manager(c,a,teachers){if(a.role!=='manager')fail(403,'Manager only');if(!teachers.length)fail(400,'No rows');const regular=teachers.filter(id=>id!==a.id),self=regular.length!==teachers.length;if(self){const cfg=require('./deployment-scope.cjs').configuration();if(!allowManagerSelf||cfg.mode!=='approved-coded'||a.id!==cfg.manager||a.school!==cfg.school)fail(403,'Manager self monitoring unavailable');const m=await c.query("SELECT a.id FROM hani_sign_accounts a JOIN hani_hodoor_v2_binding b ON b.school=a.school AND b.teacher=a.id WHERE a.id=$1 AND a.school=$2 AND a.active AND a.role='manager' FOR SHARE OF a",[a.id,a.school]);if(m.rowCount!==1)fail(403,'Explicit manager self binding required');}const q=await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND active=true AND role='teacher' AND id=ANY($2::text[]) FOR SHARE",[a.school,regular]);if(q.rowCount!==regular.length)fail(400,'Teacher mapping unavailable')}
 function validate(b){if(!b||!hex(b.attendanceDigest)||!hex(b.permissionDigest)||!Array.isArray(b.attendance)||!Array.isArray(b.permissions)||b.attendance.length+b.permissions.length>20000)fail(400,'Invalid batch');const from=core.day(b.from),to=core.day(b.to);if(from>to||Date.parse(to)-Date.parse(from)>366*86400000)fail(400,'Invalid range');
 if((b.issues||[]).length)fail(409,'Unresolved mapping or data');const checked=core.ingest(core.newStore(),{attendance:b.attendance,permissions:b.permissions});if(checked.requiresReview)fail(409,'Conflicting source observations');
 const records=[...checked.store.observations].map(([key,payload])=>({key,payload,sourceType:'attendance'})).concat([...checked.store.permissions].map(([key,payload])=>({key,payload,sourceType:'permission'})));
 if(records.some(r=>r.payload.day<from||r.payload.day>to))fail(400,'Record outside selected date range');
 return {records,from,to,teachers:[...new Set(records.map(r=>r.payload.teacher))],batchKey:digest(b.attendanceDigest,b.permissionDigest,from,to),token:digest(b.attendanceDigest,b.permissionDigest,from,to,records)}}
 async function state(c,a,v){const q=await c.query('SELECT x.record_key,x.source_version,r.payload FROM hani_hodoor_v2_current x JOIN hani_hodoor_v2_revision r ON r.school=x.school AND r.record_key=x.record_key AND r.source_version=x.source_version WHERE x.school=$1 AND x.record_key=ANY($2::text[]) ORDER BY x.record_key',[a.school,v.records.map(r=>r.key)]);const by=new Map(q.rows.map(x=>[x.record_key,x]));const changes=v.records.filter(r=>by.has(r.key)&&rawDigest(by.get(r.key).payload)!==rawDigest(r.payload)).map(r=>({key:r.key,teacher:r.payload.teacher,day:r.payload.day,sourceType:r.sourceType}));return {changes,token:digest(v.token,q.rows)}}
 return {
  async preview(session,decodedServerBatch){return tx(session,async(c,a)=>{const v=validate(decodedServerBatch);await manager(c,a,v.teachers);const review=await state(c,a,v);return {count:v.records.length,teachers:v.teachers.length,from:v.from,to:v.to,changedSources:review.changes,requiresReview:review.changes.length>0,reviewToken:review.token}})},
  async commit(session,decodedServerBatch,confirmedToken,{acknowledgeChanges=false}={}){return tx(session,async(c,a)=>{const v=validate(decodedServerBatch);await manager(c,a,v.teachers);
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1),194822)',[a.school]);
   const automate=()=>allowManagerSelf&&require('./deployment-scope.cjs').configuration().mode==='approved-coded'?require('./draft-service.cjs').autoMaterialize(c,a,v):null;
   const past=await c.query('SELECT batch_key FROM hani_hodoor_v2_batch WHERE school=$1 AND batch_key=$2',[a.school,v.batchKey]);if(past.rowCount){
    // Re-exported identical bytes can upgrade capture provenance without a duplicate batch.
    const upgrades=[];for(const r of v.records){if(!r.payload.reportAsOf)continue;const prior=(await c.query('SELECT r.payload FROM hani_hodoor_v2_current x JOIN hani_hodoor_v2_revision r ON r.school=x.school AND r.record_key=x.record_key AND r.source_version=x.source_version WHERE x.school=$1 AND x.record_key=$2',[a.school,r.key])).rows[0]?.payload;
     if(prior&&rawDigest(prior)===rawDigest(r.payload)&&(!prior.reportAsOf||r.payload.reportAsOf>prior.reportAsOf))upgrades.push(r);
    }
    if(upgrades.length){const fresh=await state(c,a,v);if(fresh.token!==confirmedToken)fail(409,'Current preview required; capture changed');for(const r of upgrades){const version=digest(r.payload);await c.query('INSERT INTO hani_hodoor_v2_revision(school,record_key,source_version,teacher,day,source_type,payload,batch_key) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8) ON CONFLICT DO NOTHING',[a.school,r.key,version,r.payload.teacher,r.payload.day,r.sourceType,JSON.stringify(r.payload),v.batchKey]);await c.query('INSERT INTO hani_hodoor_v2_current(school,record_key,source_version) VALUES($1,$2,$3) ON CONFLICT(school,record_key) DO UPDATE SET source_version=EXCLUDED.source_version WHERE hani_hodoor_v2_current.source_version<>EXCLUDED.source_version RETURNING record_key',[a.school,r.key,version]);}}
    const drafts=await automate();return{batchKey:v.batchKey,duplicate:true,changes:0,captureUpgrades:upgrades.length,...(drafts?{drafts}:{})};}
   const review=await state(c,a,v);if(review.token!==confirmedToken)fail(409,'Current preview required; source revision changed');if(review.changes.length&&acknowledgeChanges!==true)fail(409,'Review changed source first');
   const b=await c.query('INSERT INTO hani_hodoor_v2_batch(school,batch_key,attendance_digest,permission_digest,from_day,to_day,imported_by) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING batch_key',[a.school,v.batchKey,decodedServerBatch.attendanceDigest,decodedServerBatch.permissionDigest,v.from,v.to,a.id]);
   if(!b.rowCount)return{batchKey:v.batchKey,duplicate:true,changes:0};
   let changes=0;
   for(const r of v.records){const previous=(await c.query('SELECT r.payload FROM hani_hodoor_v2_current x JOIN hani_hodoor_v2_revision r ON r.school=x.school AND r.record_key=x.record_key AND r.source_version=x.source_version WHERE x.school=$1 AND x.record_key=$2',[a.school,r.key])).rows[0]?.payload; if(previous?.reportAsOf&&(!r.payload.reportAsOf||r.payload.reportAsOf<previous.reportAsOf)){if(rawDigest(previous)===rawDigest(r.payload))continue;fail(409,'Older or unverified report cannot replace a completed observation; export a fresh report');}const version=digest(r.payload);await c.query('INSERT INTO hani_hodoor_v2_revision(school,record_key,source_version,teacher,day,source_type,payload,batch_key) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8) ON CONFLICT DO NOTHING',[a.school,r.key,version,r.payload.teacher,r.payload.day,r.sourceType,JSON.stringify(r.payload),v.batchKey]);
     const q=await c.query('INSERT INTO hani_hodoor_v2_current(school,record_key,source_version) VALUES($1,$2,$3) ON CONFLICT(school,record_key) DO UPDATE SET source_version=EXCLUDED.source_version WHERE hani_hodoor_v2_current.source_version<>EXCLUDED.source_version RETURNING record_key',[a.school,r.key,version]);changes+=q.rowCount;}
   const drafts=await automate();return{batchKey:v.batchKey,duplicate:false,changes,...(drafts?{drafts}:{})};
  })},
  async ownCurrent(session,teacher,from,to){return tx(session,async(c,a)=>{from=core.day(from);to=core.day(to);if(from>to||Date.parse(to)-Date.parse(from)>366*86400000)fail(400,'Invalid range');if(a.role==='teacher'&&teacher!==a.id)fail(403,'Forbidden');if(!['manager','teacher'].includes(a.role))fail(403,'Forbidden');const rows=await c.query('SELECT r.teacher,r.day::text,r.source_type,r.payload FROM hani_hodoor_v2_current x JOIN hani_hodoor_v2_revision r ON r.school=x.school AND r.record_key=x.record_key AND r.source_version=x.source_version WHERE x.school=$1 AND r.teacher=$2 AND r.day BETWEEN $3 AND $4 ORDER BY r.day,r.source_type',[a.school,teacher,from,to]);return rows.rows})}
 }
}
// Server-side only. Bindings must be read from the same institution's verified directory.
function openCoded(pool,bindingsForSession){
 const storage=open(pool);
 async function decode(session,batch){
  const bindings=await bindingsForSession(session);
  return require('./coded-batch.cjs').resolve(batch,bindings);
 }
 return {
  async preview(session,batch){return storage.preview(session,await decode(session,batch))},
  async commit(session,batch,token,opts){return storage.commit(session,await decode(session,batch),token,opts)}
 };
}
module.exports={open,openCoded};
