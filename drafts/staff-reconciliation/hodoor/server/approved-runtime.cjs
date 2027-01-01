'use strict';
// Explicit, separately owned activation policy. No migrations or enabling
// writes are performed by runtime startup. Default V5 routes are unchanged.
const scope=require('./deployment-scope.cjs'),{privileges}=require('./approved-schema.cjs');
const names=Object.keys(privileges).map(k=>'hani_hodoor_v2_'+k);
const rights=['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'];
function request(env=process.env){
 if(env.HANI_HODOOR_CODED_MODE===undefined){
  if(env.HANI_HODOOR_CODED_UI!==undefined||env.HANI_HODOOR_CODED_LEGACY_NAMESPACE!==undefined)throw Error('Unexpected Hodoor activation marker');
  return null;
 }
 const cfg=scope.configuration(env);
 if(cfg.mode!=='approved-coded'||env.HANI_CLEAN_APPLICATION!=='1'||env.HANI_LOCAL_ACCEPTANCE==='1'||env.HANI_HODOOR_CODED_UI!==undefined)throw Error('Reviewed clean TLS application required');
 if(env.HANI_ACADEMIC_TERMS!=='ENABLE_ACADEMIC_TERMS_V1'||env.HANI_SCHOOL_CALENDAR!=='ENABLE_REVIEWED_SCHOOL_CALENDAR_V1')throw Error('Verified academic terms and calendar required');
 if(cfg.legacyNamespace&&env.HANI_STAFF_RECONCILIATION_SYNTHETIC!=='ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW')throw Error('Legacy namespace must retain the existing reviewed V5 routes');
 return cfg;
}
function dispatch(coded,legacy){
 return (req,res,a,auth)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p.startsWith('/api/signing/staff-reconciliation/hodoor/'))return coded(req,res,a,auth);
  if(legacy)return legacy(req,res,a,auth);
  throw Object.assign(Error('Not found'),{status:404});
 };
}
async function prepare(pool,env=process.env,{legacy=false,syntheticOnly=false}={}){
 const cfg=request(env);
 if(!cfg)return null;
 if(JSON.stringify(cfg)!==JSON.stringify(scope.configuration()))throw Error('Service environment scope mismatch');
 const c=await pool.connect();
 try{
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await scope.verify(c,cfg.school,cfg);
  const q=await c.query(`SELECT t.relname AS name,t.oid=to_regclass(t.relname) AS visible,
  pg_has_role(current_user,t.relowner,'MEMBER') AS owner,
  (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser,
  ${rights.map(r=>"has_table_privilege(current_user,t.oid,'"+r+"') AS "+r.toLowerCase()).join(',')}
  FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
  WHERE n.nspname='public' AND t.relkind='r' AND t.relname=ANY($1::text[])`,[names]);
  if(q.rowCount!==names.length)throw Error('Coded schema not ready');
  for(const row of q.rows){
   const allowed=privileges[row.name.slice('hani_hodoor_v2_'.length)];
   if(!allowed||!row.visible||row.owner||row.superuser||rights.some(r=>row[r.toLowerCase()]!==allowed.includes(r)))throw Error('Coded schema least privilege check failed');
  }
  await require('./document-context.cjs').schoolFor(c,cfg.school);
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 const http=require('../../staff-evidence-http.cjs');
 return {cfg,handler:dispatch(http.openHttp(pool,{approvedCoded:true}),legacy?http.openHttp(pool,{syntheticOnly}):null),assetEnv:{...env,HANI_HODOOR_CODED_UI:'ENABLE_VERIFIED_CODED_UI_V1'}};
}
module.exports={request,prepare,dispatch,names};
