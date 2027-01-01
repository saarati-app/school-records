'use strict';
// All approved-mode settings are service-owned, never request parameters.
// Default remains the disposable synthetic acceptance lane. A future
// approved deployment must also have a matching, enabled database row.
const synthetic=Object.freeze({mode:'synthetic',school:'hani-acceptance-synthetic',database:'hani_acceptance',manager:'acceptance-manager',origin:'http://127.0.0.1:8443'});
const safe=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function configuration(env=process.env){
 if(env.HANI_HODOOR_CODED_MODE===undefined)return synthetic;
 if(env.HANI_HODOOR_CODED_MODE!=='APPROVED_CODED_V1')fail(503,'Invalid Hodoor deployment mode');
 const {HANI_HODOOR_SCHOOL:school,HANI_HODOOR_DATABASE:database,HANI_HODOOR_MANAGER:manager,HANI_HODOOR_HTTPS_ORIGIN:origin}=env;
 if(!safe(school)||!safe(database)||!safe(manager)||typeof origin!=='string')fail(503,'Exact approved deployment configuration required');
 const legacyNamespace=school===synthetic.school||database===synthetic.database;
 if(legacyNamespace&&(school!==synthetic.school||database!==synthetic.database||env.HANI_HODOOR_CODED_LEGACY_NAMESPACE!=='REVIEWED_LEGACY_NAMESPACE_V1'))fail(503,'Explicit reviewed legacy namespace required');
 if(!legacyNamespace&&env.HANI_HODOOR_CODED_LEGACY_NAMESPACE!==undefined)fail(503,'Unexpected legacy namespace marker');
 let url;try{url=new URL(origin)}catch{fail(503,'Invalid approved origin')}
 if(url.protocol!=='https:'||url.origin!==origin||url.username||url.password)fail(503,'Approved HTTPS origin required');
 return Object.freeze({mode:'approved-coded',school,database,manager,origin,legacyNamespace});
}
function knownSchool(school){return school===configuration().school}
function assertSchool(school){if(!knownSchool(school))fail(403,'Hodoor school scope mismatch');return configuration()}
async function verify(c,school,config=configuration(),{lock=false}={}){
 if(school!==config.school)fail(403,'Hodoor school scope mismatch');
 const db=(await c.query('SELECT current_database() AS name')).rows[0]?.name;
 if(db!==config.database)fail(403,'Hodoor database scope mismatch');
 if(config.mode==='approved-coded'){
  // The runtime cannot update the activation table; admin activation uses
  // the same advisory lock instead of granting UPDATE just to take row locks.
  if(lock)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),194823)',[school]);
  const row=(await c.query("SELECT school,manager,origin,enabled FROM hani_hodoor_v2_deployment WHERE school=$1",[school])).rows[0];
  if(!row||row.enabled!==true||row.school!==school||row.manager!==config.manager||row.origin!==config.origin)fail(503,'Hodoor approved deployment not enabled');
 }
 return config;
}
async function actor(c,session,roles,{managerOnly=false,lock=false}={}){
 const cfg=configuration();
 if(typeof session?.id!=='string')fail(403,'Session required');
 if(managerOnly&&session.id!==cfg.manager)fail(403,'Hodoor scoped manager only');
 // Keep original synthetic SQL contract for existing reviewed fixtures.
 const row=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active AND school=$2 AND current_database()=$3",[session.id,cfg.school,cfg.database])).rows[0];
 if(!row||!roles.includes(row.role)||row.school!==cfg.school||cfg.mode==='approved-coded'&&row.role==='manager'&&row.id!==cfg.manager)fail(403,cfg.mode==='synthetic'?'Forbidden: Synthetic account only':'Forbidden');
 if(cfg.mode==='approved-coded')await verify(c,row.school,cfg,{lock});
 return row;
}
module.exports={synthetic,configuration,knownSchool,assertSchool,verify,actor};
