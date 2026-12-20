'use strict';
// Explicit development-only staging area. Never imports or overwrites V6 records.
const {inventory}=require('./legacy-inventory.cjs');
const {plan}=require('./legacy-mapping.cjs'),{provision}=require('./generated-account.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function open(pool){
 async function actor(c,a){const q=await c.query("SELECT id,school FROM hani_sign_accounts WHERE id=$1 AND active=true AND role='manager' FOR SHARE",[a.id]);if(q.rowCount!==1)fail(403,'Manager only');return q.rows[0]}
 async function transaction(a,fn){const c=await pool.connect();try{await c.query('BEGIN');const who=await actor(c,a);const result=await fn(c,who);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 return {
 bindings(a){return transaction(a,async(c,w)=>{
  const staged=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[w.school])).rows[0];
  const rows=(await c.query("SELECT b.source_staff_id AS source,b.account AS target,COALESCE(a.active AND a.school=b.school AND a.role='teacher',false) AS active FROM hani_staff_account_bindings b LEFT JOIN hani_sign_accounts a ON a.id=b.account WHERE b.school=$1 ORDER BY b.source_staff_id",[w.school])).rows;
  const staff=(staged?.payload?.staff||[]).map(x=>({id:String(x.id??''),name:String(x.name??'')}));
  const counts=new Map();for(const x of staff)counts.set(x.id,(counts.get(x.id)||0)+1);
  const accounts=(await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND active=true AND role='teacher' ORDER BY id",[w.school])).rows;
  return {revision:staged?.revision||0,staff:staff.filter(x=>x.id&&counts.get(x.id)===1),accounts,bindings:rows.map(x=>({...x,active:x.active&&counts.get(x.source)===1}))};
 })},
 bindTeacher(a,b){return transaction(a,async(c,w)=>{
  if(!b||b.expectedAccount!==w.id||!Number.isSafeInteger(b.revision)||typeof b.source!=='string'||!b.source||b.source.length>128||(b.generate!==true&&(typeof b.target!=='string'||!b.target||b.target.length>128)))fail(400,'Invalid binding');
  const stage=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[w.school])).rows[0];
  if(!stage||stage.revision!==b.revision||(stage.payload.staff||[]).filter(x=>String(x.id??'')===b.source).length!==1)fail(409,'Snapshot or staff identity changed');
  if(b.generate===true){const old=await c.query('SELECT 1 FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2',[w.school,b.source]);if(old.rowCount)fail(409,'Staff account already bound');const created=await provision(c,w.school,'teacher');await c.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[w.school,b.source,created.id,w.id]);return {source:b.source,target:created.id,password:created.password,generated:true};}
  const target=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true FOR SHARE",[b.target,w.school]);if(target.rowCount!==1)fail(400,'Active teacher account required');
  const existing=(await c.query('SELECT source_staff_id AS source,account AS target FROM hani_staff_account_bindings WHERE school=$1 AND (source_staff_id=$2 OR account=$3)',[w.school,b.source,b.target])).rows;
  if(existing.length){if(existing.length===1&&existing[0].source===b.source&&existing[0].target===b.target)return {source:b.source,target:b.target,existing:true};fail(409,'Binding already reserved; no overwrite allowed');}
  await c.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[w.school,b.source,b.target,w.id]);return {source:b.source,target:b.target,existing:false};
 })},
 review(a){return transaction(a,async(c,w)=>{const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[w.school]);if(!q.rowCount)return {revision:0,inventory:null,staff:[],accounts:[]};const payload=q.rows[0].payload,summary=inventory(payload);const accounts=await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND role IN ('manager','teacher') ORDER BY id",[w.school]);return {revision:q.rows[0].revision,inventory:summary,staff:payload.staff.map(s=>({id:s.id===undefined||s.id===null?'':String(s.id),name:typeof s.name==='string'?s.name:''})),accounts:accounts.rows}})},
 mapping(a,b){return transaction(a,async(c,w)=>{if(!b||!Number.isSafeInteger(b.revision)||typeof b.sha256!=='string')fail(400,'Revision and fingerprint required');const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[w.school]);if(!q.rowCount||q.rows[0].revision!==b.revision||inventory(q.rows[0].payload).sha256!==b.sha256)fail(409,'Snapshot changed');const accounts=await c.query('SELECT id,role,active FROM hani_sign_accounts WHERE school=$1',[w.school]);const records=await c.query('SELECT id FROM hani_sign_records WHERE school=$1',[w.school]);return plan(q.rows[0].payload,accounts.rows,records.rows,b.mappings);})},
 preview(a){return transaction(a,async(c,w)=>{const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school]);if(!q.rowCount)return {revision:0,inventory:null};return {revision:q.rows[0].revision,inventory:inventory(q.rows[0].payload)}})},
 read(a){return transaction(a,async(c,w)=>{const q=await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[w.school]);return q.rows[0]||{revision:0,payload:null}})},
 write(a,b){return transaction(a,async(c,w)=>{if(b.expectedAccount!==undefined&&b.expectedAccount!==w.id)fail(409,'Session account changed');if(!Number.isSafeInteger(b.revision)||b.revision<0||!b.payload||typeof b.payload!=='object'||Array.isArray(b.payload))fail(400,'Invalid staged snapshot');const manifest=inventory(b.payload);const json=JSON.stringify(b.payload);if(Buffer.byteLength(json)>2000000)fail(413,'Snapshot too large');let q;if(b.revision===0)q=await c.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3) ON CONFLICT DO NOTHING RETURNING revision',[w.school,json,w.id]);else q=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[w.school,json,w.id,b.revision]);if(q.rowCount!==1)fail(409,'Snapshot revision conflict');await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[w.school,q.rows[0].revision,json,manifest.sha256,w.id]);return q.rows[0]})}
 }
}
module.exports={open};
