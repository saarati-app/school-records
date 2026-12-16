'use strict';
// PostgreSQL transaction adapter. Pool must be server-owned; actor from verified session only.
const policy=require('./sequential-policy.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function open(pool){
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const out=await fn(c);await c.query('COMMIT');return out;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 async function actor(c,a){if(!a?.id)fail(401,'Unauthorized');const q=await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE',[a.id]);if(q.rowCount!==1)fail(401,'Unauthorized');return q.rows[0];}
 async function read(c,a,id,lock=false){const q=await c.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2'+(lock?' FOR UPDATE':''),[id,a.school]);if(!q.rowCount)fail(404,'Not found');const r=q.rows[0].state;if(r.approval&&!policy.verify(r))fail(409,'Approval integrity conflict');if(a.role!=='manager'&&!r.slots.some(s=>s.account===a.id&&s.role===a.role))fail(404,'Not found');return r;}
 async function audit(c,a,r,action){await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[r.id,a.school,a.id,action,r.version]);}
 return {
 create(session,id,body,slots){return tx(async c=>{const a=await actor(c,session);const r=policy.create(a,id,body,slots);for(const s of r.slots){const q=await c.query('SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role=$3 AND active=true FOR SHARE',[s.account,a.school,s.role]);if(q.rowCount!==1)fail(400,'Invalid signer account');}await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[r.id,r.school,r.version,JSON.stringify(r)]);await audit(c,a,r,'create');return r;});},
 read(session,id){return tx(async c=>read(c,await actor(c,session),id));},
 list(session){return tx(async c=>{const a=await actor(c,session);const q=await c.query('SELECT state FROM hani_sign_records WHERE school=$1 ORDER BY id',[a.school]);return q.rows.map(x=>x.state).filter(r=>a.role==='manager'||r.slots.some(s=>s.account===a.id&&s.role===a.role)).map(r=>({id:r.id,version:r.version,approved:!!r.approval,next:!r.approval&&r.slots.find(s=>!s.ink)?.account===a.id,canApprove:!r.approval&&a.role==='manager'&&r.slots.every(s=>s.ink)}));});},
 change(session,id,expected,action,input={}){return tx(async c=>{const a=await actor(c,session);const r=await read(c,a,id,true);let n;switch(action){case 'sign':n=policy.sign(a,r,expected,input.slot,input.ink,input.method,input.size);break;case 'approve':n=policy.approve(a,r,expected);break;case 'reopen':n=policy.reopen(a,r,expected,input.reason);break;case 'edit':n=policy.edit(a,r,expected,input.body);break;default:fail(400,'Unknown action');}if(n.version===r.version)return n;const q=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[n.version,JSON.stringify(n),id,a.school,r.version]);if(q.rowCount!==1)fail(409,'Revision conflict');await audit(c,a,n,action);return n;});}
 };
}
module.exports={open};
