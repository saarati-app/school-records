'use strict';
// Real PG and real TLS HTTP, disposable fixture only; no production data or host.
const assert=require('node:assert/strict'),https=require('node:https'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{Pool}=require('pg');
const url=new URL(process.env.HODOOR_APPROVED_TEST_DATABASE_URL||'http://invalid');
if(process.env.HODOOR_TEST_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.pathname!=='/hani_scope_rehearsal')throw Error('Disposable scope rehearsal database required');
const school='hani-scope-fixture',manager='fixture-manager',teacher='fixture-teacher',foreign='fixture-foreign',origin='https://127.0.0.1:55442';
Object.assign(process.env,{HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:school,HANI_HODOOR_DATABASE:'hani_scope_rehearsal',HANI_HODOOR_MANAGER:manager,HANI_HODOOR_HTTPS_ORIGIN:origin,HANI_LOCAL_ACCEPTANCE:'1',HANI_STAFF_RECONCILIATION_PREVIEW:'1'});
const scope=require('../server/deployment-scope.cjs'),{sql}=require('../server/approved-schema.cjs'),{envelope}=require('../server/coded-pair-transport.cjs');
const base='/api/signing/staff-reconciliation/hodoor';
const data={id:'a'.repeat(64),from:'2027-01-03',to:'2027-01-03',attendanceDigest:'b'.repeat(64),permissionDigest:'c'.repeat(64),attendance:[{teacher:1,day:'2027-01-03',state:'present',arrival:'07:00',departure:'11:33'}],permissions:[{teacher:1,day:'2027-01-03',requestId:'d'.repeat(64),status:'approved',type:'شخصي',from:'06:45',to:'07:00'}]};
const registry='e'.repeat(64);
(async()=>{
 const pool=new Pool({connectionString:url.href}),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-approved-tls-'));let server;
 try{
  const existing=await pool.query("SELECT count(*) AS n FROM hani_sign_accounts");assert.equal(existing.rows[0].n,'0');
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager'),($3,$2,'teacher'),($4,'foreign-fixture','manager')",[manager,school,teacher,foreign]);
  await pool.query(sql());
  assert.equal((await pool.query("SELECT enabled FROM hani_hodoor_v2_deployment")).rows[0].enabled,false);
  const c=await pool.connect();try{await assert.rejects(scope.verify(c,school),/not enabled/);await assert.rejects(scope.verify(c,'foreign-fixture'),/scope mismatch/);}finally{c.release()}
  await pool.query("INSERT INTO hani_hodoor_v2_binding_registry VALUES($1,$2)",[school,registry]);
  await pool.query("INSERT INTO hani_hodoor_v2_binding VALUES($1,1,$2)",[school,teacher]);
  await assert.rejects(pool.query("INSERT INTO hani_hodoor_v2_binding_registry VALUES('foreign-fixture',$1)",[registry]),/check constraint/);
  const keyPath=path.join(tmp,'key.pem'),certPath=path.join(tmp,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',keyPath,'-out',certPath,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  const cert=fs.readFileSync(certPath),key=fs.readFileSync(keyPath);
  const {serve,sessions}=require('../../../../server-development/sequential-http.cjs'),auth=sessions(pool);
  server=serve({},auth,null,{tls:{key,cert},staffReconciliation:require('../../staff-evidence-http.cjs').openHttp(pool,{approvedCoded:true})});
  await new Promise((ok,fail)=>server.once('error',fail).listen(55442,'127.0.0.1',ok));
  const tokens={};for(const id of [manager,teacher,foreign])tokens[id]=await auth.issue(id);
  const post=(endpoint,body,who=manager,extra={})=>new Promise((ok,no)=>{
   const bytes=Buffer.from(JSON.stringify(body)),role=who===teacher?'teacher':'manager';
   const request=https.request(origin+endpoint,{method:'POST',ca:cert,headers:{'Content-Type':'application/json','Content-Length':bytes.length,'Cookie':'hani_session_'+role+'='+tokens[who],'X-Hani-Role':role,Origin:origin,...extra}},res=>{let s='';res.on('data',x=>s+=x);res.on('end',()=>ok({status:res.statusCode,body:JSON.parse(s)}))});request.on('error',no);request.end(bytes);
  });
  const e=envelope(data,registry),preview=base+'/coded-pair/preview',commit=base+'/coded-pair/commit';
  const check=async(p,status)=>{const r=await p;assert.equal(r.status,status,JSON.stringify(r));return r.body};
  await check(post(preview,{envelope:e}),503);
  // Fixture owner explicitly enables this one disposable scope; the test is not a production approval.
  await pool.query("UPDATE hani_hodoor_v2_deployment SET enabled=true WHERE school=$1",[school]);
  await check(post(base+'/pair',{attendance:'RAW',permissions:'RAW'}),404);
  await check(post(base+'/pair/preview',{receipt:'a'.repeat(64)}),404);
  await check(post(base+'/sheets',{file:'RAW'}),404);
  await check(post(preview,{attendance:'RAW'}),400);
  await check(post(preview,{envelope:e},teacher),403);
  await check(post(preview,{envelope:e},foreign),403);
  await check(post(preview,{envelope:e},manager,{Origin:'https://evil.invalid','X-Forwarded-Proto':'https'}),403);
  await check(post(preview,{envelope:envelope(data,'f'.repeat(64))}),409);
  await check(post(preview,{envelope:envelope({...data,permissions:[{...data.permissions[0],type:'طبي'}]},registry)}),400);
  const p=await check(post(preview,{envelope:e}),200);assert.equal(p.count,2);
  const b={envelope:e,reviewToken:p.reviewToken,acknowledgeChanges:false};
  assert.equal((await check(post(commit,b),200)).changes,2);
  assert.equal((await check(post(commit,b),200)).duplicate,true);
  const db=await pool.query("SELECT count(*) AS n FROM hani_hodoor_v2_current");assert.equal(db.rows[0].n,'2');
  await pool.query("UPDATE hani_hodoor_v2_deployment SET enabled=false WHERE school=$1",[school]);
  await check(post(commit,b),503);
  assert.equal((await pool.query("SELECT count(*) AS n FROM hani_hodoor_v2_current")).rows[0].n,'2');
  console.log('Actual fresh PostgreSQL + trusted TLS + V5 sessions: approved-coded scope disabled by default, rejects raw, cross-tenant, teacher, foreign origin, sensitive medical code and wrong registry; imports two records once; disables safely.');
 }finally{server?.closeAllConnections();if(server?.listening)await new Promise(ok=>server.close(ok));await pool.end();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
