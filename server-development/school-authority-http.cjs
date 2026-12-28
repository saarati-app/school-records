'use strict';
// HTTP administration only. The registry is constructed by trusted server code;
// registering an entry is permitted only after its real operational adapter and
// manager write exclusion have passed acceptance tests. No registry is enabled by default.
const A=require('./school-authority.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function buildRegistry(entries=[]){
 if(!Array.isArray(entries))throw Error('Invalid authority registry');
 const m=new Map();
 for(const e of entries){
  if(!e||!Object.hasOwn(A.MODULES,e.module)||m.has(e.module)||!Array.isArray(e.modes)||!e.modes.length||e.modes.some(x=>!['acting','responsibility'].includes(x))||!Array.isArray(e.kinds)||!e.kinds.length||e.kinds.some(x=>!['module','record','team','template'].includes(x))||!Array.isArray(e.actions)||!e.actions.includes('read')||e.actions.some(x=>!A.MODULES[e.module].includes(x))||typeof e.validateScope!=='function'||typeof e.listTargets!=='function')throw Error('Invalid or duplicate authority capability');
  m.set(e.module,Object.freeze({...e,modes:Object.freeze([...e.modes]),kinds:Object.freeze([...e.kinds]),actions:Object.freeze([...e.actions])}));
 }
 const supports=(mode,s)=>{const e=m.get(s.module);return !!e&&e.modes.includes(mode)&&e.kinds.includes(s.kind)&&s.actions.every(a=>e.actions.includes(a));};
 return Object.freeze({
  capabilities:Object.freeze([...m.values()].map(({module,modes,kinds,actions})=>Object.freeze({module,modes,kinds,actions}))),
  supports,
  async project(c,a,scope,grants=null){
   const result=[];
   for(const entry of m.values()){
    const selected=grants===null?null:grants.filter(g=>g.scopes.some(s=>s.module===entry.module));if(selected!==null&&!selected.length)continue;
    const values=await entry.listTargets(c,a,scope,selected);
    if(!Array.isArray(values)||values.length>1000)throw Error('Invalid scope projection');
    const targets=[];
    for(const t of values){
     if(!t||!entry.kinds.includes(t.kind)||typeof t.key!=='string'||!(/^[a-zA-Z0-9_.:-]{1,128}$/.test(t.key))||t.kind==='module'&&t.key!==entry.module||typeof t.title!=='string'||!t.title.trim()||t.title.length>150||!t.route||!/^[a-zA-Z0-9_-]{1,100}$/.test(t.route.name)||!t.route.params||typeof t.route.params!=='object'||Array.isArray(t.route.params)||Object.entries(t.route.params).some(([k,v])=>!(/^[a-zA-Z0-9_-]{1,40}$/.test(k))||typeof v!=='string'||v.length>150||!(/^[a-zA-Z0-9_.:-]+$/.test(v))))throw Error('Invalid authority target projection');
     const targetActions=t.actions??entry.actions;if(!Array.isArray(targetActions)||!targetActions.includes('read')||new Set(targetActions).size!==targetActions.length||targetActions.some(x=>!entry.actions.includes(x)))throw Error('Invalid authority target actions');
     const lineage=t.lineage??[];if(!Array.isArray(lineage)||lineage.length>5||lineage.some(x=>!x||!['module','record','team','template'].includes(x.kind)||typeof x.key!=='string'||!(/^[a-zA-Z0-9_.:-]{1,128}$/.test(x.key))||x.kind==='module'&&x.key!==entry.module))throw Error('Invalid authority target lineage');
     targets.push({kind:t.kind,key:t.key,title:t.title,actions:[...targetActions],route:{name:t.route.name,params:t.route.params},lineage:lineage.map(({kind,key})=>({kind,key}))});
    }
    const {module,modes,kinds,actions}=entry;
    result.push({module,modes,kinds,actions,targets});
   }
   return result;
  },
  async check(c,a,scope,mode,s){const e=m.get(s.module);return supports(mode,s)&&await e.validateScope(c,a,scope,s,mode)===true;}
 });
}
function open(pool,{registry=buildRegistry(),secondTermRecords=false}={}){
 if(!pool||typeof pool.connect!=='function')throw Error('Authority requires a database pool');
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release();}}
 const enabled=registry.capabilities.length>0;
 const checkTerm=scope=>{if(!scope||(scope.semester!==1&&!(secondTermRecords===true&&scope.semester===2))||!scope.from||!scope.to||!Number.isSafeInteger(scope.revision))fail(409,'الفصل الدراسي غير مفعل للتكليف.');};
 async function teachers(c,a,scope){return A.directory(c,a,scope);}
 return {
  async list(session,scope,role){checkTerm(scope);return tx(async c=>{
   const a=await A.profile(c,session,role);
   let grants=(enabled||role==='manager'&&(await c.query("SELECT to_regclass('hani_school_authority_grants') IS NOT NULL AS ready")).rows[0].ready)?(await A.list(c,a,scope,role)).filter(g=>role==='manager'||g.scopes.every(s=>registry.supports(g.mode,s))):[];
   // listTargets must itself be actor/tenant/term-filtered; teacher calls are
   // restricted further to exact active scope, never expose unrelated projections.
   const projected=enabled&&(role==='manager'||grants.length)?await registry.project(c,a,scope,role==='teacher'?grants:null):[];
   if(role==='teacher')grants=grants.map(g=>({...g,targets:projected.flatMap(cap=>cap.targets.filter(t=>g.scopes.some(s=>s.module===cap.module&&(s.kind==='module'||s.kind===t.kind&&s.key===t.key||t.lineage.some(x=>x.kind===s.kind&&x.key===s.key)))).map(t=>({...t,module:cap.module,actions:t.actions.filter(action=>g.scopes.some(s=>s.module===cap.module&&s.actions.includes(action)&&(s.kind==='module'||s.kind===t.kind&&s.key===t.key||t.lineage.some(x=>x.kind===s.kind&&x.key===s.key))))})))})).filter(g=>g.targets.length);
   return {enabled,capabilities:role==='manager'?projected:undefined,term:scope,grants,...(role==='manager'?{teachers:enabled?await teachers(c,a,scope):[]}:{} )};
  });},
  async create(a,scope,b){checkTerm(scope);if(!enabled)fail(503,'لم تُفعّل مسارات التكليف بعد.');return tx(async c=>{
   const scopes=A.normalizeScopes(b.mode,b.scopes);
   if(scopes.some(s=>!registry.supports(b.mode,s)))fail(409,'هذا المسار لم يجتز التحقق أو غير مفعل.');
   return {grant:await A.create(c,a,scope,b,{validateScope:(c,a,scope,s)=>registry.check(c,a,scope,b.mode,s),validateAllScopes:true})};
  });},
  async revoke(a,scope,id,b){checkTerm(scope);return tx(async c=>({grant:await A.revoke(c,a,scope,id,b)}));},
  async replace(a,scope,id,b){checkTerm(scope);if(!enabled)fail(503,'لم تُفعّل مسارات التكليف بعد.');return tx(async c=>({grant:await A.replace(c,a,scope,id,b,{validateScope:(c,a,scope,s,mode)=>registry.check(c,a,scope,mode,s),validateAllScopes:true})}));}
 };
}
// Called after original auth, session role-cookie checks, mutation origin check and owner activation gate.
async function handle({req,res,p,a,auth,selectedAcademic,termScope,body,authority}){
 const manager=p==='/api/signing/authority-grants',teacher=p==='/api/signing/my-authority',revoke=p.match(/^\/api\/signing\/authority-grants\/([a-fA-F0-9-]+)\/(revoke|replace)$/);
 const work=p.match(/^\/api\/signing\/authority-workspace\/([a-z-]+)\/([a-zA-Z0-9_.-]{1,64})$/);
 if(!manager&&!teacher&&!revoke&&!work)return false;
 const actor=await auth.profile(a),role=actor.role;
 if(role!==((teacher||work)?'teacher':'manager'))fail(403,'غير مصرح.');
 if(req.headers['x-hani-expected-account']!==a.id)fail(409,'تغير الحساب أو لم يحدد.');
 if(!selectedAcademic)fail(400,'حدد الفصل الدراسي.');
 if(!authority)fail(503,'إدارة التكليف غير متاحة.');
 const scope=await termScope();
 if(work){if(typeof authority.dispatch!=='function')fail(404,'هذا المسار غير متاح للتكليف.');await authority.dispatch({req,res,actor,scope,grantId:req.headers['x-hani-authority-grant'],module:work[1],suffix:work[2],body});return true;}
 let out;
 if((manager||teacher)&&req.method==='GET')out=await authority.list(actor,scope,role);
 else if(manager&&req.method==='POST'){out=await authority.create(actor,scope,await body(req,32768));res.statusCode=201;}
 else if(revoke&&req.method==='POST')out=await authority[revoke[2]](actor,scope,revoke[1],await body(req,32768));
 else fail(405,'الطريقة غير متاحة.');
 res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(out));return true;
}
module.exports={buildRegistry,open,handle};
