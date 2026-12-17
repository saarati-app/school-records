'use strict';
// Explicit development-only staging area. Never imports or overwrites V6 records.
const {inventory}=require('./legacy-inventory.cjs');
const {plan}=require('./legacy-mapping.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function open(pool){
 async function actor(c,a){const q=await c.query("SELECT id,school FROM hani_sign_accounts WHERE id=$1 AND active=true AND role='manager' FOR SHARE",[a.id]);if(q.rowCount!==1)fail(403,'Manager only');return q.rows[0]}
 async function transaction(a,fn){const c=await pool.connect();try{await c.query('BEGIN');const who=await actor(c,a);const result=await fn(c,who);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 return {
 mapping(a,b){return transaction(a,async(c,w)=>{if(!b||!Number.isSafeInteger(b.revision)||typeof b.sha256!=='string')fail(400,'Revision and fingerprint required');const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[w.school]);if(!q.rowCount||q.rows[0].revision!==b.revision||inventory(q.rows[0].payload).sha256!==b.sha256)fail(409,'Snapshot changed');const accounts=await c.query('SELECT id,role,active FROM hani_sign_accounts WHERE school=$1',[w.school]);const records=await c.query('SELECT id FROM hani_sign_records WHERE school=$1',[w.school]);return plan(q.rows[0].payload,accounts.rows,records.rows,b.mappings);})},
 preview(a){return transaction(a,async(c,w)=>{const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school]);if(!q.rowCount)return {revision:0,inventory:null};return {revision:q.rows[0].revision,inventory:inventory(q.rows[0].payload)}})},
 read(a){return transaction(a,async(c,w)=>{const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school]);return q.rows[0]||{revision:0,payload:null}})},
 write(a,b){return transaction(a,async(c,w)=>{if(b.expectedAccount!==undefined&&b.expectedAccount!==w.id)fail(409,'Session account changed');if(!Number.isSafeInteger(b.revision)||b.revision<0||!b.payload||typeof b.payload!=='object'||Array.isArray(b.payload))fail(400,'Invalid staged snapshot');const manifest=inventory(b.payload);const json=JSON.stringify(b.payload);if(Buffer.byteLength(json)>2000000)fail(413,'Snapshot too large');let q;if(b.revision===0)q=await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);else q=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]);if(q.rowCount!==1)fail(409,'Snapshot revision conflict');await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);return q.rows[0]})}
 }
}
module.exports={open};
