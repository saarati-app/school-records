'use strict';
// Operator-only narrow runtime-role readiness probe. It never runs the server,
// migrates, grants privileges, reads a private row, or changes a database.
const {Pool}=require('pg'),{databaseOptions}=require('./database-options.cjs'),{calendarReadiness}=require('./start.cjs'),{administrationRequestsReadiness,portfolioSelectionReadiness}=require('./feature-readiness.cjs');
async function probe(env,database){
 if(env.HANI_FULL_FEATURE_MIGRATION_CONFIRM!=='MIGRATE_REVIEWED_SYNTHETIC_FULL_FEATURES_V1'||!/^hani_(?:acceptance|verify_[0-9]+_[0-9]+)$/.test(database||''))throw Error('Reviewed staging readiness probe refused');
 const url=new URL(env.HANI_DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(url.protocol)||url.hostname!=='127.0.0.1'||url.username!=='hani'||url.pathname!=='/hani_acceptance'||url.search||url.hash)throw Error('Exact staging runtime connection required');
 url.pathname='/'+database;
 const pool=new Pool(databaseOptions({...env,HANI_DATABASE_URL:url.href}));
 try{
  const r=(await pool.query("SELECT current_user AS actor,current_database() AS db,rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user")).rows[0];
  if(!r||r.actor!=='hani'||r.db!==database||r.rolsuper||r.rolcreatedb||r.rolcreaterole)throw Error('Unexpected staging runtime role');
  for(const f of [calendarReadiness,administrationRequestsReadiness,portfolioSelectionReadiness])for(const enabled of [false,true])if(await f(pool,enabled,false)!==true)throw Error('Private feature schema not ready');
  return true;
 }finally{await pool.end();}
}
if(require.main===module)probe(process.env,process.argv[2]).then(()=>console.log('HANI_FULL_FEATURE_PRIVATE_RUNTIME_READY')).catch(()=>{console.error('Reviewed staging readiness probe failed; no credentials or row details printed.');process.exitCode=1;});
module.exports={probe};
