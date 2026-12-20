'use strict';
// Private operator only: issue a short-lived code for the existing owner after
// independent identity verification. No web endpoint; no SMS provider configured.
const {randomBytes,createHash}=require('node:crypto');
const {writeFile,stat,realpath}=require('node:fs/promises');
const path=require('node:path');
const digest=code=>createHash('sha256').update('hani-offline-recovery-v1:'+code).digest('hex');
async function issue(pool,{confirm}={}){
 if(confirm!=='OWNER_IDENTITY_VERIFIED_OUT_OF_BAND')throw Error('Verified owner confirmation required');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const check=(await c.query("SELECT current_database() AS db,has_table_privilege(current_user,'hani_project_owner_grant','UPDATE') AS privileged, count(*)::int AS n,bool_and(school='hani-acceptance-synthetic') AS synthetic FROM hani_sign_accounts")).rows[0];
  if(check.db!=='hani_acceptance'||!check.privileged||!check.n||check.synthetic!==true)throw Error('Private synthetic pilot admin required');
  const grant=await c.query("SELECT a.id FROM hani_project_owner_grant g JOIN hani_sign_accounts a ON a.id=g.account AND a.school=g.school JOIN hani_sign_credentials k ON k.account=a.id WHERE g.singleton=true AND g.enabled=true AND a.role='manager' AND a.active=true FOR UPDATE OF g,a,k");
  if(grant.rowCount!==1)throw Error('Existing exclusive active owner required');
  const account=grant.rows[0].id,code=randomBytes(16).toString('base64url');
  await c.query('DELETE FROM hani_account_recovery_codes WHERE account=$1',[account]);
  await c.query("INSERT INTO hani_account_recovery_codes(digest,account,expires_at) VALUES($1,$2,now()+interval '15 minutes')",[digest(code),account]);
  await c.query('COMMIT');
  return code;
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
if(require.main===module)(async()=>{
 const env=process.env,output=env.HANI_OWNER_RECOVERY_PRIVATE_FILE;
 if(!env.HANI_OWNER_ADMIN_DATABASE_URL||!output||!path.isAbsolute(output))throw Error('Private administrator connection and output path required');
 const parent=await realpath(path.dirname(output)),info=await stat(parent);
 if(!info.isDirectory()||(info.mode&0o077)!==0||info.uid!==process.getuid())throw Error('Private owner-only output directory required');
 const {Pool}=require('pg');const pool=new Pool({connectionString:env.HANI_OWNER_ADMIN_DATABASE_URL});
 try{const code=await issue(pool,{confirm:env.HANI_OWNER_RECOVERY_CONFIRM});await writeFile(path.join(parent,path.basename(output)),code+'\n',{mode:0o600,flag:'wx'});console.log('Private recovery code file created. Deliver only through verified channel.');}
 finally{await pool.end()}
})().catch(()=>{console.error('Recovery issuance refused or failed; no code printed.');process.exitCode=1});
module.exports={issue};
