'use strict';
// One authoritative local code allocator (pair.py) and immutable account
// bindings. Synthetic acceptance roster only; never infer a name or ID.
const {execFile}=require('node:child_process'),path=require('node:path');
const {folder}=require('./drop.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function reserveCodes(identities,directory=folder()){
 return new Promise((resolve,reject)=>{
  const child=execFile(require('./python-runtime.cjs').interpreter(),['-I','-B',path.join(__dirname,'pair.py'),directory,'reserve'],{timeout:24000,windowsHide:true,maxBuffer:65536},(error,stdout)=>{
   if(error)return reject(Object.assign(Error('Local synthetic code reservation unavailable'),{status:422}));
   try{const {codes,registry}=JSON.parse(stdout);if(!/^[a-f0-9]{64}$/.test(registry||'')||!Array.isArray(codes)||codes.length!==identities.length||codes.some(n=>!Number.isSafeInteger(n)||n<=0)||new Set(codes).size!==codes.length)throw Error();resolve({codes,registry})}catch{reject(Error('Invalid local code allocation'))}
  });
  child.stdin.on('error',reject);child.stdin.end(JSON.stringify({identities}));
 });
}
async function sync(pool,session,{reserve=reserveCodes}={}){
 if(session?.id!=='acceptance-manager')fail(403,'Synthetic manager only');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const a=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school='hani-acceptance-synthetic' AND role='manager' AND active AND current_database()='hani_acceptance'",[session.id]);
  if(a.rowCount!==1)fail(403,'Synthetic database only');
  const school='hani-acceptance-synthetic';
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1),194822)',[school]);
  const rows=(await c.query(`SELECT a.id, p->>'hodoorSyntheticIdentity' AS identity
  FROM hani_sign_accounts a JOIN hani_staff_account_bindings b ON b.school=a.school AND b.account=a.id
  JOIN hani_legacy_stage s ON s.school=a.school CROSS JOIN LATERAL jsonb_array_elements(s.payload->'staff') p
  WHERE a.school=$1 AND a.active=true AND a.role='teacher' AND b.source_staff_id=p->>'id' ORDER BY a.id`,[school])).rows;
  // Historical synthetic fixtures/manual mappings can be reviewed without
  // guessing new ones. When verified synthetic IDs are present, require all.
  if(!rows.some(x=>x.identity)){await c.query('COMMIT');return {added:0,requiresVerifiedRoster:true}}
  if(rows.some(x=>typeof x.identity!=='string'||!/^TEST[-_A-Za-z0-9]{1,60}$/.test(x.identity))||new Set(rows.map(x=>x.id)).size!==rows.length||new Set(rows.map(x=>x.identity)).size!==rows.length)fail(409,'Verified unique local teacher mapping required');
  const {codes,registry}=await reserve(rows.map(x=>x.identity));
  if(!/^[a-f0-9]{64}$/.test(registry||'')||!Array.isArray(codes)||codes.length!==rows.length||new Set(codes).size!==codes.length||codes.some(n=>!Number.isSafeInteger(n)||n<=0))fail(409,'Invalid local registry');
  const prior=(await c.query('SELECT code,teacher FROM hani_hodoor_v2_binding WHERE school=$1 FOR UPDATE',[school])).rows;
  const anchor=(await c.query('SELECT fingerprint FROM hani_hodoor_v2_binding_registry WHERE school=$1 FOR UPDATE',[school])).rows[0];
  if(anchor&&anchor.fingerprint!==registry||!anchor&&prior.length)fail(409,'Local registry changed or needs verified recovery; no reassignment');
  if(!anchor)await c.query('INSERT INTO hani_hodoor_v2_binding_registry(school,fingerprint) VALUES($1,$2)',[school,registry]);
  const byCode=new Map(prior.map(x=>[Number(x.code),x.teacher])),byTeacher=new Map(prior.map(x=>[x.teacher,Number(x.code)]));
  let added=0;
  for(const [i,row] of rows.entries()){
   const code=codes[i];
   if(byCode.has(code)&&byCode.get(code)!==row.id||byTeacher.has(row.id)&&byTeacher.get(row.id)!==code)fail(409,'Existing numbered binding conflict; review without reassignment');
   if(!byTeacher.has(row.id)){await c.query('INSERT INTO hani_hodoor_v2_binding(school,code,teacher) VALUES($1,$2,$3)',[school,code,row.id]);added++}
  }
  await c.query('COMMIT');return {added,requiresVerifiedRoster:false}
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
// Approved registry provisioning sends only immutable internal numbers and
// already verified V5 account identifiers; no original IDs or names.
async function syncCoded(pool,session,input){
 const scope=require('./deployment-scope.cjs'),cfg=scope.configuration();
 if(cfg.mode!=='approved-coded')fail(404,'Coded registry provisioning is disabled');
 if(!input||Array.isArray(input)||Object.keys(input).sort().join()!=='bindings,confirm,registry'||input.confirm!==true||!/^[a-f0-9]{64}$/.test(input.registry||'')||!Array.isArray(input.bindings)||!input.bindings.length||input.bindings.length>1000)fail(400,'Explicit reviewed coded registry required');
 const rows=input.bindings;
 if(rows.some(r=>!r||Array.isArray(r)||!(['account,code','account,code,kind'].includes(Object.keys(r).sort().join()))||Object.hasOwn(r,'kind')&&r.kind!=='manager-self'||!Number.isSafeInteger(r.code)||r.code<1||r.code>2147483647||typeof r.account!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(r.account)||/^\d{10}$/.test(r.account))||new Set(rows.map(r=>r.account)).size!==rows.length||new Set(rows.map(r=>r.code)).size!==rows.length)fail(400,'Unique internal account bindings only');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const a=await scope.actor(c,session,['manager'],{managerOnly:true,lock:true});
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1),194822)',[a.school]);
  const prior=(await c.query('SELECT code,teacher FROM hani_hodoor_v2_binding WHERE school=$1',[a.school])).rows;
  const anchor=(await c.query('SELECT fingerprint FROM hani_hodoor_v2_binding_registry WHERE school=$1',[a.school])).rows[0];
  if(anchor&&anchor.fingerprint!==input.registry||!anchor&&prior.length)fail(409,'Local registry changed; verified recovery required');
  const byCode=new Map(prior.map(x=>[Number(x.code),x.teacher])),byTeacher=new Map(prior.map(x=>[x.teacher,Number(x.code)]));
  for(const row of rows){
   if(byCode.has(row.code)&&byCode.get(row.code)!==row.account||byTeacher.has(row.account)&&byTeacher.get(row.account)!==row.code)fail(409,'Existing numbered binding conflict; no reassignment');
   if(row.kind==='manager-self'){
    if(row.account!==cfg.manager||row.account!==a.id||a.role!=='manager')fail(403,'Exact configured manager self binding required');
    const self=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND active AND role='manager' FOR SHARE",[a.id,a.school]);if(self.rowCount!==1)fail(409,'Active manager required');
   }else if(row.account===cfg.manager)fail(403,'Manager requires explicit manager-self binding');
   else if(!byTeacher.has(row.account)){
    // Exact current account and existing roster binding; never match by label.
    const q=await c.query("SELECT a.id FROM hani_sign_accounts a JOIN hani_staff_account_bindings b ON b.school=a.school AND b.account=a.id WHERE a.id=$1 AND a.school=$2 AND a.active AND a.role='teacher' FOR SHARE OF a",[row.account,a.school]);
    if(q.rowCount!==1)fail(409,'Verified active teacher account required');
   }
  }
  if(!anchor)await c.query('INSERT INTO hani_hodoor_v2_binding_registry(school,fingerprint) VALUES($1,$2)',[a.school,input.registry]);
  let added=0;
  for(const row of rows)if(!byTeacher.has(row.account)){
   await c.query('INSERT INTO hani_hodoor_v2_binding(school,code,teacher) VALUES($1,$2,$3)',[a.school,row.code,row.account]);added++;
  }
  await c.query('COMMIT');return {added,registry:input.registry};
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
module.exports={reserveCodes,sync,syncCoded};
