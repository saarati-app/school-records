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
  if(!e||!Object.hasOwn(A.MODULES,e.module)||m.has(e.module)||!Array.isArray(e.modes)||!e.modes.length||e.modes.some(x=>!['acting','responsibility'].includes(x))||!Array.isArray(e.kinds)||!e.kinds.length||e.kinds.some(x=>!['module','record','team','template'].includes(x))||!Array.isArray(e.actions)||!e.actions.includes('read')||e.actions.some(x=>!A.MODULES[e.module].includes(x))||typeof e.validateScope!=='function')throw Error('Invalid or duplicate authority capability');
  m.set(e.module,Object.freeze({...e,modes:Object.freeze([...e.modes]),kinds:Object.freeze([...e.kinds]),actions:Object.freeze([...e.actions])}));
 }
 const supports=(mode,s)=>{const e=m.get(s.module);return !!e&&e.modes.includes(mode)&&e.kinds.includes(s.kind)&&s.actions.every(a=>e.actions.includes(a));};
 return Object.freeze({
  capabilities:Object.freeze([...m.values()].map(({module,modes,kinds,actions})=>Object.freeze({module,modes,kinds,actions}))),
  supports,
  async check(c,a,scope,mode,s){const e=m.get(s.module);return supports(mode,s)&&await e.validateScope(c,a,scope,s,mode)===true;}
 });
}
function open(pool,{registry=buildRegistry()}={}){
 if(!pool||typeof pool.connect!=='function')throw Error('Authority requires a database pool');
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release();}}
 const enabled=registry.capabilities.length>0;
 const checkTerm=scope=>{if(!scope||scope.semester!==1||!scope.from||!scope.to||!Number.isSafeInteger(scope.revision))fail(409,'الفصل الدراسي غير مفعل للتكليف.');};
 async function teachers(c,a){return A.directory(c,a);}
 return {
  async list(a,scope,role){checkTerm(scope);return tx(async c=>({enabled,capabilities:role==='manager'?registry.capabilities:undefined,term:scope,grants:(enabled||role==='manager'&&(await c.query("SELECT to_regclass('hani_school_authority_grants') IS NOT NULL AS ready")).rows[0].ready)?(await A.list(c,a,scope,role)).filter(g=>role==='manager'||g.scopes.every(s=>registry.supports(g.mode,s))):[],...(role==='manager'?{teachers:enabled?await teachers(c,a):[]}:{} )}));},
  async create(a,scope,b){checkTerm(scope);if(!enabled)fail(503,'لم تُفعّل مسارات التكليف بعد.');return tx(async c=>{
   const scopes=A.normalizeScopes(b.mode,b.scopes);
   if(scopes.some(s=>!registry.supports(b.mode,s)))fail(409,'هذا المسار لم يجتز التحقق أو غير مفعل.');
   return {grant:await A.create(c,a,scope,b,{validateScope:(c,a,scope,s)=>registry.check(c,a,scope,b.mode,s),validateAllScopes:true})};
  });},
  async revoke(a,scope,id,b){checkTerm(scope);return tx(async c=>({grant:await A.revoke(c,a,scope,id,b)}));}
 };
}
// Called after original auth, session role-cookie checks, mutation origin check and owner activation gate.
async function handle({req,res,p,a,auth,selectedAcademic,termScope,body,authority}){
 const manager=p==='/api/signing/authority-grants',teacher=p==='/api/signing/my-authority',revoke=p.match(/^\/api\/signing\/authority-grants\/([a-fA-F0-9-]+)\/revoke$/);
 if(!manager&&!teacher&&!revoke)return false;
 const role=(await auth.profile(a)).role;
 if(role!==(teacher?'teacher':'manager'))fail(403,'غير مصرح.');
 if(req.headers['x-hani-expected-account']!==a.id)fail(409,'تغير الحساب أو لم يحدد.');
 if(!selectedAcademic)fail(400,'حدد الفصل الدراسي.');
 if(!authority)fail(503,'إدارة التكليف غير متاحة.');
 const scope=await termScope();
 let out;
 if((manager||teacher)&&req.method==='GET')out=await authority.list(a,scope,role);
 else if(manager&&req.method==='POST'){out=await authority.create(a,scope,await body(req,32768));res.statusCode=201;}
 else if(revoke&&req.method==='POST')out=await authority.revoke(a,scope,revoke[1],await body(req,4096));
 else fail(405,'الطريقة غير متاحة.');
 res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(out));return true;
}
module.exports={buildRegistry,open,handle};
