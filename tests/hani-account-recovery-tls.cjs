'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const https=require('node:https');
const {Pool}=require('pg');
const {start}=require('../server-development/start.cjs');
const {sessions}=require('../server-development/sequential-http.cjs');

test('verified TLS with the restricted database role can recover and change username without altering record access',async()=>{
 const url=new URL(process.env.HANI_RECOVERY_DB),runtime=new URL(process.env.HANI_RECOVERY_RUNTIME_DB);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/hani_recovery');
 assert.equal(runtime.hostname,url.hostname);assert.equal(runtime.pathname,url.pathname);
 assert.equal(runtime.username,'recovery_runtime');
 const ownerPool=new Pool({connectionString:url.href}),restricted=new Pool({connectionString:runtime.href});
 const env={HANI_DATABASE_URL:runtime.href,HANI_LOCAL_ACCEPTANCE:'1',HANI_ACCOUNT_RECOVERY_PREVIEW:'1',HANI_ACCOUNT_RECOVERY_TLS_REHEARSAL:'1',GITHUB_ACTIONS:'true',HANI_TLS_KEY:process.env.HANI_RECOVERY_KEY,HANI_TLS_CERT:process.env.HANI_RECOVERY_CERT,PORT:'0'};
 let app;
 try{
  await assert.rejects(start({...env,GITHUB_ACTIONS:'false'}),/disposable loopback CI/);
  await assert.rejects(start({...env,HANI_LOCAL_ACCEPTANCE:'0'}),/local synthetic/);
  await assert.rejects(start({...env,HANI_DATABASE_URL:'postgresql://127.0.0.1/not_the_fixture'}),/disposable loopback CI/);
  const role=(await restricted.query("SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user")).rows[0];
  assert.deepEqual(role,{rolsuper:false,rolcreatedb:false,rolcreaterole:false});
  await assert.rejects(restricted.query('SELECT id FROM hani_sign_records'),{code:'42501'});
  await ownerPool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('tls-teacher','tls-school','teacher')");
  await sessions(ownerPool).provision('tls-teacher','NumericLetters');
  app=await start(env);
  const base='https://127.0.0.1:'+app.server.address().port,ca=fs.readFileSync(env.HANI_TLS_CERT);
  function req(path,{body,cookie,origin=base,trust=true}={}){
   return new Promise((resolve,reject)=>{
    const data=body===undefined?undefined:JSON.stringify(body);
    const headers={Origin:origin,...(cookie?{Cookie:cookie}:{}),...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{})};
    const r=https.request(base+path,{method:data?'POST':'GET',headers,ca:trust?ca:undefined,timeout:5000,agent:false},res=>{
     let chunks='';res.setEncoding('utf8');res.on('data',x=>chunks+=x);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:JSON.parse(chunks)}));
    });
    r.on('error',reject);r.on('timeout',()=>r.destroy(Error('TLS test timed out')));r.end(data);
   });
  }
  await assert.rejects(req('/readyz',{trust:false}),e=>e.code==='DEPTH_ZERO_SELF_SIGNED_CERT');
  assert.equal((await req('/readyz')).status,200);
  const prefix='/api/signing/',post=(path,body,extras)=>req(prefix+path,{body,...extras});
  const login=await post('login',{account:'tls-teacher',password:'NumericLetters'});
  assert.equal(login.status,200);
  assert.match(login.headers['set-cookie'][0],/; HttpOnly; SameSite=Strict; Max-Age=86400; Secure$/);
  const cookie=login.headers['set-cookie'][0].split(';')[0];
  const setup={expectedAccount:'tls-teacher',currentPassword:'NumericLetters'};
  assert.equal((await post('account-recovery/enroll',setup,{cookie,origin:'https://different.invalid'})).status,403);
  const enrolled=await post('account-recovery/enroll',setup,{cookie});
  assert.equal(enrolled.status,200);assert.equal(enrolled.body.codes.length,5);
  const renamed=await post('account-recovery/username',{...setup,loginName:'tls-teacher-alias'},{cookie});
  assert.equal(renamed.status,200);
  assert.match(renamed.headers['set-cookie'][0],/Max-Age=0; Secure$/);
  assert.equal((await req(prefix+'me',{cookie})).status,401);
  const recovery=await post('account-recovery/recover',{code:enrolled.body.codes[0],newPassword:'86192573'});
  assert.equal(recovery.status,200);
  assert.deepEqual(recovery.body,{account:'tls-teacher-alias'});
  assert.equal(recovery.headers['set-cookie'],undefined);
  const back=await post('login',{account:'tls-teacher-alias',password:'86192573'});
  assert.equal(back.status,200);
  const profile=await req(prefix+'me',{cookie:back.headers['set-cookie'][0].split(';')[0]});
  assert.deepEqual(profile.body,{id:'tls-teacher',role:'teacher',school:'tls-school'});
  console.log('HANI_RECOVERY_LOOPBACK_VERIFIED_TLS_LEAST_PRIVILEGE_OK');
 }finally{if(app)await app.close();await Promise.all([ownerPool.end(),restricted.end()])}
});

