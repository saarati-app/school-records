'use strict';
// Private operator tool only; never mounted in HTTP, never run by normal app startup.
// Password for CREATE is read through private stdin, not an argument, env value, or output.
const {randomBytes,scrypt}=require('node:crypto'),{promisify}=require('node:util'),derive=promisify(scrypt);
const SCHOOL='hani-acceptance-synthetic',ID=/^[a-zA-Z0-9_-]{1,128}$/;
async function provision(pool,{account,mode,password,confirm}){
 if(confirm!=='EXCLUSIVE_SYNTHETIC_OWNER'||!ID.test(account||'')||account.startsWith('acceptance-')||!['existing','create'].includes(mode))throw Error('Explicit exclusive owner confirmation required');
 if(mode==='create'&&(typeof password!=='string'||password.length<16||password.length>128))throw Error('Private password must be 16–128 characters');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const q=await c.query("SELECT current_database() AS db,count(*)::int AS n,bool_and(school=$1) AS synthetic FROM hani_sign_accounts",[SCHOOL]);
  if(q.rows[0].db!=='hani_acceptance'||!q.rows[0].n||q.rows[0].synthetic!==true)throw Error('Not synthetic staging');
  // Serialize singleton grant changes with the readonly application tick
  // before taking the owner-only table lock. Never silently transfer ownership.
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['hani-project-owner-grant-v1']);
  await c.query('LOCK TABLE hani_project_owner_grant IN EXCLUSIVE MODE');
  const grant=await c.query('SELECT account,school FROM hani_project_owner_grant WHERE singleton=true');
  if(grant.rowCount&&(grant.rows[0].account!==account||grant.rows[0].school!==SCHOOL))throw Error('Owner transfer requires separate approval');
  if(mode==='create'){
   const inserted=await c.query("INSERT INTO hani_sign_accounts(id,school,role,active) VALUES($1,$2,'manager',true) ON CONFLICT DO NOTHING RETURNING id",[account,SCHOOL]);
   if(inserted.rowCount!==1)throw Error('Account exists; no password reset performed');
   const salt=randomBytes(24).toString('hex'),hash=(await derive(password,salt,64)).toString('hex');
   await c.query('INSERT INTO hani_sign_credentials(account,salt,secret_hash) VALUES($1,$2,$3)',[account,salt,hash]);
  }
  const existing=await c.query("SELECT 1 FROM hani_sign_accounts a JOIN hani_sign_credentials k ON k.account=a.id WHERE a.id=$1 AND a.school=$2 AND a.role='manager' AND a.active=true FOR UPDATE OF a",[account,SCHOOL]);
  if(existing.rowCount!==1)throw Error('Exclusive active manager account with credential required');
  await c.query("INSERT INTO hani_project_owner_grant(singleton,account,school,enabled) VALUES(true,$1,$2,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true,granted_at=now()",[account,SCHOOL]);
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
if(require.main===module){
 (async()=>{
  const {Pool}=require('pg');const env=process.env;
  if(!env.HANI_OWNER_ADMIN_DATABASE_URL)throw Error('Private admin connection required');
  let password;
  if(env.HANI_OWNER_PROVISION_MODE==='create'){
   if(process.stdin.isTTY)throw Error('Use concealed private input pipe, never type in visible terminal');
   const chunks=[];let count=0;for await(const b of process.stdin){count+=b.length;if(count>512)throw Error('Input too large');chunks.push(b)}
   password=Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/,'');
  }
  const pool=new Pool({connectionString:env.HANI_OWNER_ADMIN_DATABASE_URL});
  try{await provision(pool,{account:env.HANI_PROJECT_OWNER_ACCOUNT,mode:env.HANI_OWNER_PROVISION_MODE,password,confirm:env.HANI_OWNER_PROVISION_CONFIRM});console.log('Exclusive synthetic owner grant configured; no credentials printed.')}finally{await pool.end()}
 })().catch(()=>{console.error('Owner provisioning refused or failed; check private prerequisites.');process.exitCode=1});
}
module.exports={provision};
