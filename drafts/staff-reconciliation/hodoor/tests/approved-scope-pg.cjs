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
 const pool=new Pool({connectionString:url.href}),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-approved-tls-'));let server,browser,runtimePool;
 try{
  const existing=await pool.query("SELECT count(*) AS n FROM hani_sign_accounts");assert.equal(existing.rows[0].n,'0');
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager'),($3,$2,'teacher'),($4,'foreign-fixture','manager')",[manager,school,teacher,foreign]);
  await pool.query(sql());
  assert.equal((await pool.query("SELECT enabled FROM hani_hodoor_v2_deployment")).rows[0].enabled,false);
  const c=await pool.connect();try{await assert.rejects(scope.verify(c,school),/not enabled/);await assert.rejects(scope.verify(c,'foreign-fixture'),/scope mismatch/);}finally{c.release()}
  await pool.query("INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,'synthetic-local-1',$2,$3)",[school,teacher,manager]);
  await assert.rejects(pool.query("INSERT INTO hani_hodoor_v2_binding_registry VALUES('foreign-fixture',$1)",[registry]),/check constraint/);
  const keyPath=path.join(tmp,'key.pem'),certPath=path.join(tmp,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',keyPath,'-out',certPath,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  const cert=fs.readFileSync(certPath),key=fs.readFileSync(keyPath);
  const {serve,sessions}=require('../../../../server-development/sequential-http.cjs'),auth=sessions(pool);
  const generation='a'.repeat(40);const assets=require('../../../../server-development/clean-v5-assets.cjs').assets(path.join(__dirname,'../../../..'),{HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_CODED_UI:'ENABLE_VERIFIED_CODED_UI_V1',HANI_PILOT_RELEASE_SHA:generation,HANI_PILOT_RELEASE_NUMBER:'999',HANI_PILOT_DEPLOYED_AT:'2027-01-01T00:00:00Z'});
  server=serve({},auth,assets,{tls:{key,cert},cleanCutover:true,cleanGeneration:generation,staffReconciliation:require('../../staff-evidence-http.cjs').openHttp(pool,{approvedCoded:true})});
  await new Promise((ok,fail)=>server.once('error',fail).listen(55442,'127.0.0.1',ok));
  const tokens={};for(const id of [manager,teacher,foreign])tokens[id]=await auth.issue(id);
  const post=(endpoint,body,who=manager,extra={})=>new Promise((ok,no)=>{
   const bytes=Buffer.from(JSON.stringify(body)),role=who===teacher?'teacher':'manager';
   const request=https.request(origin+endpoint,{method:'POST',ca:cert,headers:{'Content-Type':'application/json','Content-Length':bytes.length,'Cookie':'hani_session_'+role+'='+tokens[who],'X-Hani-Role':role,'X-Hani-Clean-Client':'1','X-Hani-Clean-Generation':generation,Origin:origin,...extra}},res=>{let s='';res.on('data',x=>s+=x);res.on('end',()=>ok({status:res.statusCode,body:JSON.parse(s)}))});request.on('error',no);request.end(bytes);
  });
  const e=envelope(data,registry),preview=base+'/coded-pair/preview',commit=base+'/coded-pair/commit',bindings=base+'/coded-bindings';
  const check=async(p,status)=>{const r=await p;assert.equal(r.status,status,JSON.stringify(r));return r.body};
  await check(post(preview,{envelope:e}),503);
  const b1={registry,confirm:true,bindings:[{code:1,account:teacher}]};
  await check(post(bindings,b1),503);
  // Fixture owner explicitly enables this one disposable scope; the test is not a production approval.
  await pool.query("UPDATE hani_hodoor_v2_deployment SET enabled=true WHERE school=$1",[school]);
  await check(post(bindings,{...b1,confirm:false}),400);
  await check(post(bindings,b1,teacher),403);
  await check(post(bindings,{...b1,bindings:[{code:1,account:foreign}]}),409);
  assert.equal((await check(post(bindings,b1),200)).added,1);
  assert.equal((await check(post(bindings,b1),200)).added,0);
  await check(post(base+'/coded-status',{registry,codes:[1,2]}),409);
  assert.equal((await check(post(base+'/coded-status',{registry,codes:[1]}),200)).ready,true);
  await check(post(bindings,{...b1,registry:'f'.repeat(64)}),409);
  await check(post(bindings,{...b1,bindings:[{code:2,account:teacher}]}),409);
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('fixture-new',$1,'teacher')",[school]);
  await check(post(bindings,{...b1,bindings:[{code:2,account:'fixture-new'}]}),409);
  await pool.query("INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,'synthetic-local-2','fixture-new',$2)",[school,manager]);
  assert.equal((await check(post(bindings,{...b1,bindings:[...b1.bindings,{code:2,account:'fixture-new'}]}),200)).added,1);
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
  // Actual Chromium UI with route interception limited to the fixture origin.
  // The routed Node request validates the ephemeral TLS certificate, not bypassing browser TLS errors.
  if(process.env.HODOOR_APPROVED_BROWSER==='DISPOSABLE_SYNTHETIC_ONLY'){
   const {chromium}=require('playwright'),worker=require('../extension/worker.js');
   browser=await chromium.launch({executablePath:process.env.TEST_BROWSER||'/tmp/chromium-hodoor',headless:true,args:['--no-sandbox']});
   const ctx=await browser.newContext({serviceWorkers:'block'});
   await ctx.addCookies([{name:'hani_session_manager',value:tokens[manager],url:origin,httpOnly:true,secure:true,sameSite:'Strict'}]);
   await ctx.route('**/*',async route=>{
    const r=route.request(),u=new URL(r.url());
    if(u.origin!==origin)return route.abort();
    const headers=await r.allHeaders();headers.host=u.host;delete headers['accept-encoding'];
    const result=await new Promise((ok,no)=>{const q=https.request(u,{method:r.method(),headers,ca:cert},res=>{const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>ok({status:res.statusCode,headers:{'content-type':res.headers['content-type']||'application/json'},body:Buffer.concat(chunks)}))});q.on('error',no);if(r.postDataBuffer())q.write(r.postDataBuffer());q.end()});
    return route.fulfill(result);
   });
   const page=await ctx.newPage();
   await page.goto(origin+'/clean-v5/hodoor-intake.html');await page.locator('#hodoorReceipt[data-ready=yes][data-mode=approved-coded]').waitFor();
   assert.equal(await page.locator('#hodoorFile').isVisible(),false);
   assert.equal(await page.locator('#entry').isVisible(),false);
   const preflight=await page.evaluate(([fn,o,f,c])=>(0,eval)('('+fn+')')(o,f,c),[worker.codedPreflight.toString(),origin,registry,[1,2]]);
   assert.equal(preflight.ready,true);
   const call=e=>page.evaluate(([fn,o,data])=>(0,eval)('('+fn+')')(o,data),[worker.receiveCoded.toString(),origin,e]);
   const next={...data,id:'1'.repeat(64),attendanceDigest:'2'.repeat(64),permissionDigest:'3'.repeat(64),from:'2027-01-04',to:'2027-01-04',attendance:[{...data.attendance[0],day:'2027-01-04'}],permissions:[]};
   const first=await call(envelope(next,registry));assert.equal(first.pendingReview,false);
   assert.equal((await pool.query("SELECT count(*) AS n FROM hani_hodoor_v2_current")).rows[0].n,'3');
   const changed={...next,id:'4'.repeat(64),attendanceDigest:'5'.repeat(64),attendance:[{...next.attendance[0],arrival:'08:00'}]};
   const pending=await call(envelope(changed,registry));assert.equal(pending.pendingReview,true);
   const current=()=>pool.query("SELECT r.payload->>'arrival' AS arrival FROM hani_hodoor_v2_current x JOIN hani_hodoor_v2_revision r USING(school,record_key,source_version) WHERE r.day='2027-01-04'");
   assert.equal((await current()).rows[0].arrival,'420');
   await page.locator('#hodoorConfirm').check();await page.locator('#hodoorCommit').click();
   await page.waitForFunction(()=>document.querySelector('#hodoorReceipt').dataset.pending==='false');
   assert.equal((await current()).rows[0].arrival,'480');
   console.log('Actual Chromium hosted-shaped intake, routed fixture TLS, hidden raw uploads, two-code preflight, automatic new batch and explicit changed-source review PASS');
  }
  // Separate DB runtime role cannot control activation or mutate immutable records.
  await pool.query("INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2,$3)",[school,{school:'مدرسة اختبار معزولة'},manager]);
  await pool.query('CREATE ROLE hani_fixture_runtime LOGIN');
  await pool.query('GRANT USAGE ON SCHEMA public TO hani_fixture_runtime; GRANT SELECT,UPDATE ON hani_sign_accounts TO hani_fixture_runtime; GRANT SELECT ON hani_legacy_stage,hani_staff_account_bindings TO hani_fixture_runtime');
  const schema=require('../server/approved-schema.cjs');await pool.query(schema.grants('hani_fixture_runtime'));
  const runtimeURL=new URL(url.href);runtimeURL.username='hani_fixture_runtime';
  runtimePool=new Pool({connectionString:runtimeURL.href});
  delete process.env.HANI_LOCAL_ACCEPTANCE;delete process.env.HANI_STAFF_RECONCILIATION_PREVIEW;
  Object.assign(process.env,{HANI_CLEAN_APPLICATION:'1',HANI_ACADEMIC_TERMS:'ENABLE_ACADEMIC_TERMS_V1',HANI_SCHOOL_CALENDAR:'ENABLE_REVIEWED_SCHOOL_CALENDAR_V1'});
  const runtime=require('../server/approved-runtime.cjs');
  await assert.rejects(runtime.prepare(pool),/least privilege/);
  const prepared=await runtime.prepare(runtimePool);assert.equal(prepared.cfg.school,school);
  assert.equal(prepared.assetEnv.HANI_HODOOR_CODED_UI,'ENABLE_VERIFIED_CODED_UI_V1');
  await assert.rejects(runtimePool.query("UPDATE hani_hodoor_v2_deployment SET enabled=false"),/permission denied/);
  await assert.rejects(runtimePool.query("UPDATE hani_hodoor_v2_binding SET code=9"),/permission denied/);
  await assert.rejects(runtimePool.query("DELETE FROM hani_hodoor_v2_batch"),/permission denied/);
  const transport=require('../server/coded-pair-transport.cjs').openSyntheticTransport(runtimePool);
  const replay=await transport.preview({id:manager},e);assert((await transport.commit({id:manager},e,replay.reviewToken)).duplicate);
  await pool.query(schema.activation(scope.configuration(),false));
  await assert.rejects(runtime.prepare(runtimePool),/not enabled/);
  await pool.query(schema.activation(scope.configuration(),true));
  assert(await runtime.prepare(runtimePool));
  console.log('Actual separate PostgreSQL runtime role: exact grants, cannot enable itself or update/delete immutable tables, coded import replay under restricted role, admin-only activation PASS');
  await pool.query("UPDATE hani_hodoor_v2_deployment SET enabled=false WHERE school=$1",[school]);
  await check(post(commit,b),503);
  assert.equal((await pool.query("SELECT count(*) AS n FROM hani_hodoor_v2_current")).rows[0].n,browser?'3':'2');
  console.log('Actual fresh PostgreSQL + trusted TLS + V5 sessions: approved-coded scope disabled by default, rejects raw, cross-tenant, teacher, foreign origin, sensitive medical code and wrong registry; imports two records once; disables safely.');
 }finally{await browser?.close();server?.closeAllConnections();if(server?.listening)await new Promise(ok=>server.close(ok));await runtimePool?.end();await pool.end();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
