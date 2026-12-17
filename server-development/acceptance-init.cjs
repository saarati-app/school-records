'use strict';
// Explicit, one-time initialization of an EMPTY acceptance database only.
const fs=require('node:fs'),path=require('node:path');
const {randomBytes,scrypt}=require('node:crypto'),{promisify}=require('node:util');
const derive=promisify(scrypt);
const roles=['manager','teacher','parent','supervisor','student'];
const school='hani-acceptance-synthetic';
function validate(env){
 if(env.HANI_ACCEPTANCE_CONFIRM!=='INITIALIZE_EMPTY_ACCEPTANCE_ONLY')throw Error('Explicit acceptance confirmation required');
 if(!env.HANI_DATABASE_URL)throw Error('Acceptance database URL required');
 let url;try{url=new URL(env.HANI_DATABASE_URL)}catch{throw Error('Invalid database URL')}
 if(!['postgres:','postgresql:'].includes(url.protocol)||url.pathname!=='/hani_acceptance')throw Error('Dedicated hani_acceptance database required');
 const passwords=roles.map(role=>env['HANI_ACCEPTANCE_'+role.toUpperCase()+'_PASSWORD']);
 if(passwords.some(p=>typeof p!=='string'||p.length<12||p.length>128)||new Set(passwords).size!==roles.length)throw Error('Five distinct acceptance passwords of 12–128 characters required');
 return {connectionString:env.HANI_DATABASE_URL,passwords};
}
async function initialize(pool,passwords){
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const db=await c.query('SELECT current_database() AS name');
  if(db.rows[0].name!=='hani_acceptance')throw Error('Wrong database');
  await c.query('SELECT pg_advisory_xact_lock(193821,1)');
  const objects=await c.query("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'");
  if(objects.rows[0].n!==0)throw Error('Acceptance database is not empty; no changes made');
  for(const file of ['schema.sql','sessions.sql','student-schema.sql'])await c.query(fs.readFileSync(path.join(__dirname,file),'utf8'));
  for(const [i,role] of roles.entries()){
   const id='acceptance-'+role;
   await c.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,school,role]);
   const salt=randomBytes(24).toString('hex'),hash=(await derive(passwords[i],salt,64)).toString('hex');
   await c.query('INSERT INTO hani_sign_credentials(account,salt,secret_hash) VALUES($1,$2,$3)',[id,salt,hash]);
  }
  await c.query('INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES($1,$2,$3,$4)',['acceptance-parent','acceptance-student',school,'acceptance-manager']);
  await c.query('INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES($1,$2,$3,$4,$5)',[school,'acceptance-student','طالب تجريبي',1,'A']);
  await c.query('COMMIT');
  return {accounts:roles.map(role=>'acceptance-'+role),school};
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
async function main(){
 const settings=validate(process.env),{Pool}=require('pg');
 const pool=new Pool({connectionString:settings.connectionString,connectionTimeoutMillis:5000});
 try{const result=await initialize(pool,settings.passwords);console.log('Synthetic acceptance accounts initialized: '+result.accounts.join(', '))}
 finally{await pool.end()}
}
if(require.main===module)main().catch(()=>{console.error('Acceptance initialization refused or failed. Check isolated database and settings; no credentials printed.');process.exitCode=1});
module.exports={validate,initialize};
