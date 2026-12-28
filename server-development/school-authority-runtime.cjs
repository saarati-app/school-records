'use strict';
const A=require('./school-authority.cjs'),H=require('./school-authority-http.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function ready(pool,{required=false,capabilities=[]}={}){
 const row=(await pool.query("SELECT to_regclass('public.hani_school_authority_grants') IS NOT NULL AS present")).rows[0];
 if(!row?.present){if(required||capabilities.length)throw Error('School authority schema missing');return false;}
 if(required){
  const coverage=(await pool.query("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hani_school_authority_grants' AND column_name='replacement_for') AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hani_school_authority_grants' AND column_name='replacement_absence_fingerprints') AS present")).rows[0];if(!coverage?.present)throw Error('School authority coverage schema missing');
  const p=(await pool.query("SELECT has_table_privilege(current_user,'public.hani_school_authority_grants','SELECT') AND has_table_privilege(current_user,'public.hani_school_authority_grants','INSERT') AND has_column_privilege(current_user,'public.hani_school_authority_grants','revoked_at','UPDATE') AND has_column_privilege(current_user,'public.hani_school_authority_grants','revoked_by','UPDATE') AND has_column_privilege(current_user,'public.hani_school_authority_grants','revision','UPDATE') AND NOT has_table_privilege(current_user,'public.hani_school_authority_grants','UPDATE') AND NOT has_column_privilege(current_user,'public.hani_school_authority_grants','issuer','UPDATE') AND NOT has_column_privilege(current_user,'public.hani_school_authority_grants','grantee','UPDATE') AND NOT has_column_privilege(current_user,'public.hani_school_authority_grants','scopes','UPDATE') AND NOT has_column_privilege(current_user,'public.hani_school_authority_grants','replacement_for','UPDATE') AND NOT has_column_privilege(current_user,'public.hani_school_authority_grants','replacement_absence_fingerprints','UPDATE') AND NOT has_table_privilege(current_user,'public.hani_school_authority_grants','DELETE') AND NOT has_table_privilege(current_user,'public.hani_school_authority_grants','TRUNCATE') AS ready")).rows[0];if(!p?.ready)throw Error('School authority least privilege check failed');
 }
 // Never silently disable manager write exclusion while an unrevoked current
 // or future grant may still become operative. A rollback must preserve verified
 // adapters and write guards, or use explicit revocation before cutover.
 const rows=(await pool.query("SELECT mode,scopes FROM public.hani_school_authority_grants WHERE revoked_at IS NULL AND to_day>=(clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date")).rows;
 if(rows.some(g=>g.scopes.some(s=>!capabilities.some(cap=>cap.module===s.module&&cap.modes.includes(g.mode)&&cap.kinds.includes(s.kind)&&s.actions.every(action=>cap.actions.includes(action))))))throw Error('School authority registry incompatible with unrevoked grants');
 return true;
}
function open(pool,{adapters=[],secondTermRecords=false}={}){
 if(!Array.isArray(adapters))throw Error('Invalid school authority adapters');
 const routeMap=new Map(),capabilities=[];
 for(const adapter of adapters){
  const caps=adapter?.capabilities?.();if(!Array.isArray(caps)||caps.length!==1||!adapter.routes||typeof adapter.routes!=='object')throw Error('One verified authority capability per adapter required');
  const cap=caps[0];capabilities.push(cap);
  for(const [key,value] of Object.entries(adapter.routes)){
   const match=key.match(/^(GET|POST) ([A-Za-z0-9_.-]{1,64})$/);
   const action=typeof value==='function'?adapter.routeActions?.[key]:value?.action;
   const fn=typeof value==='function'?value:value?.handle;
   if(!match||typeof fn!=='function'||!cap.actions.includes(action)||match[1]==='GET'&&action!=='read'||match[1]==='POST'&&action==='read')throw Error('Invalid school authority action route');
   const route=match[1]+' '+cap.module+'/'+match[2];if(routeMap.has(route))throw Error('Duplicate authority route');
   routeMap.set(route,{cap,action,fn});
  }
  // Every action advertised must have at least one registered route. A read-only
  // adapter does not accidentally advertise issue/approve via a generic handler.
  for(const action of cap.actions)if(![...routeMap.values()].some(x=>x.cap===cap&&x.action===action))throw Error('Unimplemented authority action');
 }
 const registry=H.buildRegistry(capabilities),admin=H.open(pool,{registry,secondTermRecords});
 async function dispatch({req,res,actor,scope,grantId,module,suffix,body}){
  if(!UUID.test(grantId||'')||actor?.role!=='teacher'||!scope||(scope.semester!==1&&!(secondTermRecords===true&&scope.semester===2)))fail(403,'مساحة التكليف غير مصرح بها.');
  const route=routeMap.get(req.method+' '+module+'/'+suffix);
  if(!route)fail(404,'هذا المسار غير متاح للتكليف.');
  const c=await pool.connect();let grants;try{await c.query('BEGIN');grants=await A.list(c,actor,scope,'teacher');await c.query('COMMIT')}catch(e){await c.query('ROLLBACK');throw e}finally{c.release();}
  const grant=grants.find(g=>g.id===grantId&&g.scopes.some(s=>s.module===module&&s.actions.includes(route.action)&&registry.supports(g.mode,s)));
  if(!grant)fail(403,'انتهت صلاحية التكليف أو الإجراء خارج نطاقه.');
  // This preflight is for discovery/dispatch only. The adapter MUST perform exact
  // canonical A.authorize in its own operational transaction. No generic owner
  // actor conversion: original teacher identity only.
  const out=await route.fn({pool,a:actor,scope,grantId,req,url:new URL(req.url,'http://localhost'),body:(limit=32768)=>body(req,Math.min(limit,7500000)),module,action:route.action});
  if(out?.pdf!==undefined){if(!Buffer.isBuffer(out.pdf)||out.pdf.length<5||out.pdf.subarray(0,5).toString()!=='%PDF-'||out.pdf.length>96*1024*1024)fail(500,'تعذر عرض المستند.');if(req.method==='GET'&&module==='teacher-absence'&&suffix==='archive.pdf')await require('./admin-collection-pdf.cjs').setCollectionIndex(res,out.pdf);res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition','inline');res.end(out.pdf);}
  else res.end(JSON.stringify(out));
 }
 return Object.freeze({...admin,dispatch,enabled:capabilities.length>0,capabilities:registry.capabilities});
}
module.exports={open,ready};