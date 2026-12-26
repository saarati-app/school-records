'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{Pool}=require('pg'),A=require('../server-development/school-authority.cjs');
test('isolated authority: actual PG grants, own sessions, exact scopes, no impersonation, expiry and revocation',async()=>{
 const dsn=new URL(process.env.HANI_AUTHORITY_TEST_DB);assert.ok(dsn.pathname==='/hani_authority_test'&&dsn.username==='hani_test'&&(dsn.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&dsn.hostname==='postgres'));
 const pool=new Pool({connectionString:dsn.toString()});
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','academic-terms.sql','school-authority.sql'])await pool.query(fs.readFileSync(__dirname+'/../server-development/'+f,'utf8'));
  const school='synthetic-school',m={id:'m'},t={id:'t'},other={id:'other'},foreign={id:'foreign'};
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('m',$1,'manager'),('t',$1,'teacher'),('other',$1,'teacher'),('foreign','foreign-school','teacher'),('outside','foreign-school','manager')",[school]);
  await pool.query("INSERT INTO hani_sign_credentials(account,salt,secret_hash) VALUES ('t','synthetic','synthetic'),('other','synthetic','synthetic'),('foreign','synthetic','synthetic')");
  await pool.query("INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,'m')",[school,JSON.stringify({school:'مدرسة اختبار',director:'مدير تجريبي',staff:[{id:'s1',name:'معلم تجريبي',roles:['وكيل المدرسة']},{id:'s2',name:'معلم ثان'}]})]);
  await pool.query("INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,'s1','t','m'),($1,'s2','other','m')",[school]);
  const dates=(await pool.query("SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date::text AS today,((now() AT TIME ZONE 'Asia/Riyadh')::date+1)::text AS future,((now() AT TIME ZONE 'Asia/Riyadh')::date+2)::text AS end,((now() AT TIME ZONE 'Asia/Riyadh')::date-1)::text AS past")).rows[0];
  const scope={academicYear:'1448',semester:1,revision:1,from:dates.past,to:dates.end};
  await pool.query("INSERT INTO hani_academic_terms(school,academic_year,semester,from_day,to_day,revision,reviewed_by) VALUES($1,'1448',1,$2,$3,1,'m')",[school,scope.from,scope.to]);
  async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const x=await fn(c);await c.query('COMMIT');return x}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
  const base={expectedAccount:'m',academicYear:'1448',semester:1,termRevision:1,mode:'acting',teacherAccount:'t',roleLabel:'وكيل المدرسة',from:dates.today,to:dates.end,scopes:[{kind:'module',module:'teacher-absence',key:'teacher-absence',actions:['read','fill','issue','approve']}],reason:'غياب المدير'};
  const deny=async(fn,status)=>assert.rejects(tx(fn),e=>e.status===status);
  await deny(c=>A.create(c,t,scope,base),403);
  await deny(c=>A.create(c,m,scope,{...base,teacherAccount:'foreign',roleLabel:'معلم'}),403);
  await deny(c=>A.create(c,m,scope,{...base,roleLabel:'مدير المدرسة'}),400);
  await deny(c=>A.create(c,m,scope,{...base,from:dates.past}),400);
  await deny(c=>A.create(c,m,scope,{...base,scopes:[{kind:'module',module:'waiting',key:'waiting',actions:['read','approve']}]}),400);
  // Actual HTTP entry point with real PG session verification, not a mocked auth function.
  const {serve,sessions}=require('../server-development/sequential-http.cjs');
  const H=require('../server-development/school-authority-http.cjs'),terms=require('../server-development/academic-terms.cjs');
  const {randomBytes,createHash}=require('node:crypto');
  const tokens={};
  for(const acct of ['m','t','other','foreign']){const token=randomBytes(32).toString('hex');tokens[acct]=token;await pool.query("INSERT INTO hani_sign_sessions VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),acct]);}
  const registry=H.buildRegistry([{module:'teacher-absence',modes:['acting','responsibility'],kinds:['module'],actions:['read','fill','issue','approve'],validateScope:async(c,a,s,x)=>x.key==='teacher-absence',listTargets:async()=>[{kind:'module',key:'teacher-absence',title:'غياب المعلمين',route:{name:'teacher-absence',params:{}}}]}]);
  async function httpVerify(reg,fn){const server=serve({},sessions(pool),null,{allowInsecureDevelopment:true,academicTerms:terms.open(pool),schoolAuthority:H.open(pool,{registry:reg})});await new Promise(r=>server.listen(0,'127.0.0.1',r));try{
   const origin='http://127.0.0.1:'+server.address().port;
   await fn(async(who,path,method='GET',b,more={})=>{const res=await fetch(origin+'/api/signing/'+path,{method,headers:{'Cookie':'hani_session_'+(who==='m'?'manager':'teacher')+'='+tokens[who],'X-Hani-Role':who==='m'?'manager':'teacher','X-Hani-Expected-Account':who,'X-Hani-Academic-Year':'1448','X-Hani-Semester':'1','Content-Type':'application/json',...more},...(b?{body:JSON.stringify(b)}:{})});assert.equal(res.headers.get('cache-control'),'no-store');return {status:res.status,payload:await res.json()};});
  }finally{await new Promise(r=>server.close(r));}}
  await httpVerify(H.buildRegistry(),async call=>{const x=await call('m','authority-grants');assert.equal(x.status,200);assert.equal(x.payload.enabled,false);assert.deepEqual(x.payload.capabilities,[]);assert.equal((await call('m','authority-grants','POST',base)).status,503);});
  await httpVerify(registry,async call=>{
   const x=await call('m','authority-grants');assert.equal(x.status,200);assert.equal(x.payload.teachers.length,2);assert.equal(x.payload.capabilities[0].targets[0].key,'teacher-absence');assert.equal(x.payload.teachers.some(t=>Object.hasOwn(t,'password')||Object.hasOwn(t,'secret_hash')),false);
   assert.equal((await call('t','authority-grants')).status,403);
   assert.equal((await call('m','my-authority')).status,403);
   assert.equal((await call('m','authority-grants','POST',base,{'X-Hani-Expected-Account':'t'})).status,409);
   assert.equal((await call('m','authority-grants','POST',base,{'Sec-Fetch-Site':'cross-site'})).status,403);
   assert.equal((await call('m','authority-grants','POST',{...base,scopes:[{kind:'module',module:'letters',key:'letters',actions:['read','issue']}]})).status,409);
   const created=await call('m','authority-grants','POST',base);assert.equal(created.status,201);const id=created.payload.grant.id;
   const t=await call('t','my-authority');assert.equal(t.status,200);assert.equal(t.payload.grants.length,1);assert.equal(t.payload.grants[0].id,id);assert.equal(t.payload.grants[0].targets[0].key,'teacher-absence');
   assert.equal((await call('other','my-authority')).payload.grants.length,0);
   assert.equal((await call('t','authority-grants/'+id+'/revoke','POST',{expectedAccount:'t',revision:1})).status,403);
   assert.equal((await call('m','authority-grants/'+id+'/revoke','POST',{expectedAccount:'m',revision:1})).status,200);
   assert.equal((await call('t','my-authority')).payload.grants.length,0);
  });
  console.log('HANI_AUTHORITY_HTTP_SESSION_ROLE_CAPABILITY_REVOKE_PASS');
  const g=await tx(c=>A.create(c,m,scope,base));assert.equal(g.teacherAccount,'t');assert.equal(g.roleLabel,'وكيل المدرسة');
  await deny(c=>A.create(c,m,scope,{...base,teacherAccount:'other',roleLabel:'معلم'}),409);
  const target={kind:'record',module:'teacher-absence',key:'absence-synthetic'};
  const valid={validateTarget:async(c,a,s,x)=>x.key==='absence-synthetic'};
  const canonical={validateTargets:async(c,a,s,targets)=>targets.length===1&&targets[0].key==='absence-synthetic'};
  await deny(c=>A.managerWrite(c,m,scope,[target],'approve',canonical),409);
  await deny(c=>A.managerWrite(c,t,scope,[target],'approve',canonical),403);
  assert.equal(await tx(c=>A.managerWrite(c,m,scope,[{kind:'module',module:'letters',key:'letters'}],'issue',{validateTargets:async()=>true})),true);
  const proof=await tx(c=>A.authorize(c,t,scope,g.id,target,'approve',valid));assert.equal(proof.actorAccount,'t');assert.equal(proof.principalAccount,'m');assert.equal(proof.actorRole,'وكيل المدرسة');assert.equal(proof.principalName,'مدير تجريبي');assert.equal(proof.mode,'acting');
  await deny(c=>A.authorize(c,other,scope,g.id,target,'approve',valid),403);
  await deny(c=>A.authorize(c,foreign,scope,g.id,target,'approve',valid),403);
  await deny(c=>A.authorize(c,t,scope,g.id,target,'approve'),403);
  await deny(c=>A.authorize(c,t,scope,g.id,{...target,key:'forged-record'},'approve',valid),403);
  await deny(c=>A.authorize(c,t,scope,g.id,{kind:'module',module:'letters',key:'letters'},'issue',valid),403);
  assert.equal((await tx(c=>A.list(c,t,scope,'teacher'))).length,1);assert.equal((await tx(c=>A.list(c,other,scope,'teacher'))).length,0);
  await deny(c=>A.revoke(c,t,scope,g.id,{expectedAccount:'t',revision:1}),403);
  // A revoke cannot race between authority validation and the caller's write transaction.
  const held=await pool.connect();await held.query('BEGIN');await A.authorize(held,t,scope,g.id,target,'approve',valid);
  let revoked=false;const revocation=tx(c=>A.revoke(c,m,scope,g.id,{expectedAccount:'m',revision:1})).then(v=>{revoked=true;return v});
  try{await new Promise(resolve=>setTimeout(resolve,70));assert.equal(revoked,false);}finally{await held.query('COMMIT');held.release();}
  await revocation;assert.equal(revoked,true);assert.equal(await tx(c=>A.managerWrite(c,m,scope,[target],'approve',canonical)),true);
  await deny(c=>A.authorize(c,t,scope,g.id,target,'approve',valid),403);
  assert.equal((await tx(c=>A.list(c,t,scope,'teacher'))).length,0);
  const scoped={...base,mode:'responsibility',scopes:[{kind:'team',module:'meetings',key:'team-1',actions:['read','fill','issue']}]};
  await deny(c=>A.create(c,m,scope,scoped),409);
  const s=await tx(c=>A.create(c,m,scope,scoped,{validateScope:async(c,a,scope,x)=>x.key==='team-1'}));
  await deny(c=>A.authorize(c,t,scope,s.id,{kind:'team',module:'meetings',key:'team-2'},'issue',{validateTarget:async()=>true}),403);
  assert.equal((await tx(c=>A.authorize(c,t,scope,s.id,{kind:'team',module:'meetings',key:'team-1'},'issue',{validateTarget:async()=>true}))).mode,'responsibility');
  await deny(c=>A.managerWrite(c,m,scope,[{kind:'record',module:'meetings',key:'record-1'},{kind:'team',module:'meetings',key:'team-1'}],'issue',{validateTargets:async()=>true}),409);
  assert.equal(await tx(c=>A.managerWrite(c,m,scope,[{kind:'team',module:'meetings',key:'team-2'}],'issue',{validateTargets:async()=>true})),true);
  await pool.query("UPDATE hani_academic_terms SET revision=2 WHERE school=$1",[school]);
  await deny(c=>A.authorize(c,t,{...scope,revision:2},s.id,{kind:'team',module:'meetings',key:'team-1'},'issue',{validateTarget:async()=>true}),403);
  const f=await tx(c=>A.create(c,m,{...scope,revision:2},{...base,termRevision:2,from:dates.future,scopes:[{kind:'module',module:'letters',key:'letters',actions:['read','issue']}]}));
  await deny(c=>A.authorize(c,t,{...scope,revision:2},f.id,{kind:'module',module:'letters',key:'letters'},'issue',{validateTarget:async()=>true}),403);
  const expired=(await pool.query("INSERT INTO hani_school_authority_grants(id,school,issuer,grantee,role_label,mode,academic_year,semester,term_revision,from_day,to_day,scopes,reason) VALUES('b79ab759-1b0a-42a1-95f3-94115fddc693',$1,'m','t','وكيل المدرسة','acting','1448',1,2,$2,$2,$3::jsonb,'synthetic expired') RETURNING id",[school,dates.past,JSON.stringify(base.scopes)])).rows[0];
  await deny(c=>A.authorize(c,t,{...scope,revision:2},expired.id,target,'approve',valid),403);
  console.log('HANI_AUTHORITY_SCOPE_REVOKE_RIYADH_TERM_ISOLATION_PASS');
 }finally{await pool.end();}
});
