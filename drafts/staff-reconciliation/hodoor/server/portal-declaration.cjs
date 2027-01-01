'use strict';
// A teacher's yes/no is not a decision; only a manager can verify or reverse it.
// All mutations require a disposable synthetic school and existing absence observation.
const core=require('./reconcile.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function open(pool){
 async function declare(session,input){
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   const a=await require('./deployment-scope.cjs').actor(c,session,['teacher','manager'],{lock:true});
   const b=input||{};
   if(Object.keys(b).some(k=>!['teacher','day','status','evidenceRef','revision'].includes(k)))fail(400,'Invalid declaration');
   const teacher=a.role==='teacher'?a.id:b.teacher,day=core.day(b.day);
   if(a.role==='teacher'&&b.teacher!==undefined&&b.teacher!==a.id)fail(403,'Personal scope only');
   const allowed=a.role==='teacher'?['reported','not-raised']:['verified','not-verified'];
   if(!allowed.includes(b.status)||typeof b.evidenceRef!=='string'||!b.evidenceRef.trim()||b.evidenceRef.length>128||!Number.isSafeInteger(b.revision)||b.revision<0)fail(400,'Explicit statement or verified reference and revision required');
   if(require('./deployment-scope.cjs').configuration().mode==='approved-coded'&&!(b.status==='verified'?/^[a-f0-9]{64}$/.test(b.evidenceRef):b.evidenceRef==='no-reference'))fail(400,'Coded reference only; underlying evidence stays local');
   const target=await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND id=$2 AND active AND role='teacher' FOR SHARE",[a.school,teacher]);
   if(target.rowCount!==1)fail(403,'Teacher unavailable');
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[a.school,teacher+'|'+day]);
   const absence=await c.query("SELECT 1 FROM hani_hodoor_v2_current x JOIN hani_hodoor_v2_revision r ON r.school=x.school AND r.record_key=x.record_key AND r.source_version=x.source_version WHERE x.school=$1 AND r.teacher=$2 AND r.day=$3 AND r.source_type='attendance' AND r.payload->>'state'='absent'",[a.school,teacher,day]);
   if(absence.rowCount!==1)fail(409,'No current absence observation');
   const current=(await c.query('SELECT revision,status,evidence_ref FROM hani_hodoor_v2_portal WHERE school=$1 AND teacher=$2 AND day=$3 ORDER BY revision DESC LIMIT 1',[a.school,teacher,day])).rows[0];
   const revision=current?.revision||0;
   if(b.revision!==revision)fail(409,'Declaration changed; refresh report');
   if(a.role==='teacher'&&['verified','not-verified'].includes(current?.status))fail(409,'Manager verification already recorded');
   if(current?.status===b.status&&current.evidence_ref===b.evidenceRef.trim()){await c.query('COMMIT');return {day,revision,status:b.status,duplicate:true}}
   await c.query('INSERT INTO hani_hodoor_v2_portal(school,teacher,day,revision,status,evidence_ref,actor) VALUES($1,$2,$3,$4,$5,$6,$7)',[a.school,teacher,day,revision+1,b.status,b.evidenceRef.trim(),a.id]);
   await c.query('COMMIT');return {day,revision:revision+1,status:b.status,duplicate:false};
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 return {declare}
}
module.exports={open};
