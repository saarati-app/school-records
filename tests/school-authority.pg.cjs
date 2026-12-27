'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{Pool}=require('pg'),A=require('../server-development/school-authority.cjs');
test('isolated authority: actual PG grants, own sessions, exact scopes, no impersonation, expiry and revocation',async()=>{
 const dsn=new URL(process.env.HANI_AUTHORITY_TEST_DB);assert.ok(dsn.pathname==='/hani_authority_test'&&dsn.username==='hani_test'&&(dsn.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&dsn.hostname==='postgres'));
 const pool=new Pool({connectionString:dsn.toString()});
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','academic-terms.sql','manager-identity.sql','school-authority.sql','school-authority-coverage.sql','student-schema.sql','notification-receipts.sql'])await pool.query(fs.readFileSync(__dirname+'/../server-development/'+f,'utf8'));
  const school='synthetic-school',m={id:'m'},t={id:'t'},other={id:'other'},foreign={id:'foreign'};
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('m',$1,'manager'),('m2',$1,'manager'),('t',$1,'teacher'),('other',$1,'teacher'),('foreign','foreign-school','teacher'),('outside','foreign-school','manager')",[school]);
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
  const registry=H.buildRegistry([{module:'teacher-absence',modes:['acting','responsibility'],kinds:['module'],actions:['read','fill','issue','approve'],validateScope:async(c,a,s,x)=>x.key==='teacher-absence',listTargets:async(c,a)=>{assert.equal(a.school,school);assert.ok(['manager','teacher'].includes(a.role));return [{kind:'module',key:'teacher-absence',title:'غياب المعلمين',route:{name:'teacher-absence',params:{}}}]}}]);
  async function httpVerify(reg,fn){const server=serve({},sessions(pool),null,{allowInsecureDevelopment:true,academicTerms:terms.open(pool),schoolAuthority:reg.dispatch?reg:H.open(pool,{registry:reg})});await new Promise(r=>server.listen(0,'127.0.0.1',r));try{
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
   const t=await call('t','my-authority');assert.equal(t.status,200);assert.equal(t.payload.grants.length,1);assert.equal(t.payload.grants[0].id,id);assert.equal(t.payload.grants[0].targets[0].key,'teacher-absence');assert.deepEqual(t.payload.grants[0].targets[0].actions,['read','fill','issue','approve']);
   assert.equal((await call('other','my-authority')).payload.grants.length,0);
   const inbox=require('../server-development/notification-inbox.cjs').open(pool);
   const notice=(await inbox.timeline({id:'t'},{academicScope:scope})).items.find(x=>x.kind==='authority-acting'&&x.id===id);
   assert.ok(notice&&notice.current===true&&notice.state==='new'&&!notice.actionRequired);
   assert.equal((await inbox.timeline(other,{academicScope:scope})).items.filter(x=>x.kind.startsWith('authority-')).length,0);
   const opened=await inbox.opened({id:'t'},{account:'t',notificationId:notice.notificationId},{academicScope:scope});
   assert.equal(opened.items.find(x=>x.id===id).state,'completed');

   assert.equal((await call('t','authority-grants/'+id+'/revoke','POST',{expectedAccount:'t',revision:1})).status,403);
   assert.equal((await call('m','authority-grants/'+id+'/revoke','POST',{expectedAccount:'m',revision:1})).status,200);
   assert.equal((await call('t','my-authority')).payload.grants.length,0);
   const historical=(await inbox.timeline({id:'t'},{academicScope:scope})).items.find(x=>x.id===id);assert.ok(historical&&historical.current===false&&historical.state==='completed');
  });
  console.log('HANI_AUTHORITY_HTTP_SESSION_ROLE_CAPABILITY_REVOKE_PASS');
  // Actual common runtime dispatch and transaction-bound authorization. This
  // synthetic module is registered ONLY in the isolated test, not in startup.
  const R=require('../server-development/school-authority-runtime.cjs'),S=require('../server-development/approval-stamp.cjs');
  const sealFixture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAE8AAABTCAIAAABRQs0xAAACxUlEQVR4nO2cMU7DMBSG/0CXsrCVjSPAzFARhnZkoxfgIGywcQCGnqBSLwGMXCJbJZgrFjM4lJI4zrPz4tqOP3WIqsTv/f1tx3biZkIIDIajQyfglKQ2XoalduQmTJa1nOCmr+xRbavCppP7U86v1kikvgR22ZxqNTpb81ZeK79k1JyxjC6UuVoXzFvav5I7qq1nxmkFd+Gd1Fay6al3YYxif791I7Vecpde0NJbNzcM9qDGap1Z2kd0M7UHsZQxDct2e9hJsXV0A7X9DXEs2OVg1GlR1XolVWIhmKS2+9C3b4gZtqv1pGdSsp8PRbBBu/VNqoSzT/awudahN+BhrdTo1AZhrIRob/IWQFDGSij2Jm8DNFbSam/yNl4UagOtxhJ9ZR68t0TWa+Q58hyjUXmwWuHkpDzOczw/A8DHB+Zz3NxgNkNRqK9yh6gBlB8ip6fqY8nlpSgKIYRYrcRioTuTC03+1Scj7FPZzQbbLQDc3mIyYS5cT5ZVu57GmszVRT0+YjrF/T1eXzGd8pSpR5c5vRo0sV8nx2NxfV1+3t/LL7++xHIpLi7Ew4P6KnaaVDCrrWjYbMTb29/x2Vnjmbw0qej3DpRlWCxQFADw+Ynz816jtcP8tPr7G3leHl9d4ekJLy+4u8N4jONjLJe80YypPisIeiC1o0lFGkvFS1IbL0ktgBCe/TRhsAoX9I2nQl1LqsnxMni1dg/5PUE/8h28txGjVhtoZW6dwCVvAQRoL2Vmnrz9JSB7iUsuyds9grCXvpZm81anVzC/1Wn6dp1LTN9KJHnr/6SXmCG1JnvYgC2Wvm3e6vRBsN0qv+Ud6LCCraOnPSOGUWPeD6SMbR3ecSz7kSPjhjM9jD9r2qNpUcpA9t/+K4t7bzXxWjqcassS+Rqw1/vmJd2HXCH9J8IOo8lT8P93sY8ns6i0UhMvSW28/ACeL3vj7YJqZwAAAABJRU5ErkJggg==','base64');await pool.query('INSERT INTO hani_manager_identity(account,school,revision,signature,stamp_png) VALUES($1,$2,1,NULL,$3)',[m.id,school,sealFixture]);
  // Re-run exact additive SQL; limited app role gets precisely the release GRANT.
  await pool.query(fs.readFileSync(__dirname+'/../server-development/school-authority.sql','utf8'));
  await pool.query('CREATE ROLE hani_authority_app_fixture NOLOGIN');
  await pool.query('GRANT SELECT,INSERT,UPDATE(revoked_at,revoked_by,revision) ON public.hani_school_authority_grants TO hani_authority_app_fixture');
  const limited=await pool.connect();
  try{await limited.query('SET ROLE hani_authority_app_fixture');assert.equal(await R.ready(limited,{required:true}),true);
   await assert.rejects(limited.query('DELETE FROM public.hani_school_authority_grants'),e=>e.code==='42501');
   await assert.rejects(limited.query("UPDATE public.hani_school_authority_grants SET scopes='[]'::jsonb"),e=>e.code==='42501');
  }finally{await limited.query('RESET ROLE');limited.release();}
  await pool.query('CREATE TABLE authority_fixture_writes(actor text,grant_id uuid,operation text)');
  const cap={module:'teacher-absence',modes:['acting','responsibility'],kinds:['module','record'],actions:['read','fill','issue','approve'],validateScope:async(c,a,s,x)=>x.key===x.module||x.key==='sample-record',listTargets:async()=>[{kind:'module',key:'teacher-absence',title:'غياب المعلمين',route:{name:'teacher-absence',params:{}}},{kind:'record',key:'sample-record',title:'سجل اختبار',route:{name:'authority-record',params:{id:'sample-record'}},lineage:[{kind:'module',key:'teacher-absence'}]}]};
  const handler=action=>async ctx=>tx(async c=>{
   const id=ctx.req.method==='GET'?ctx.url.searchParams.get('id'):(await ctx.body()).id;
   const target={kind:'record',module:ctx.module,key:id};
   const proof=await A.authorize(c,ctx.a,ctx.scope,ctx.grantId,target,action,{validateTarget:async(c,a,s,target)=>target.key==='sample-record'});
   assert.ok(await A.isAuthorized(proof,c,ctx.a,action));assert.equal(await A.isAuthorized({...proof},c,ctx.a,action),false);const receipt=A.snapshot(proof);assert.ok(A.validReceipt(receipt));assert.equal(A.validReceipt({...receipt,unexpected:true}),false);assert.deepEqual(await S.authorityStampMeta(c,ctx.a,proof),{revision:1,available:true});
   if(action==='approve'){const seal=await S.savedForAuthority(c,ctx.a,{stampRevision:1},proof);assert.equal(seal.account,'m');assert.ok(S.validAuthoritySeal({school},seal,receipt));await assert.rejects(S.savedForAuthority(c,ctx.a,{stampRevision:1},receipt),e=>e.status===403);await assert.rejects(S.savedForAuthority(c,ctx.a,{stampRevision:2},proof),e=>e.status===409);await assert.rejects(S.savedForAuthority(c,ctx.a,{stampRevision:null},proof),e=>e.status===400);assert.equal(await S.savedForAuthority(c,ctx.a,{stampRevision:null},proof,{required:false}),null);}
   if(action!=='read')await c.query('INSERT INTO authority_fixture_writes VALUES($1,$2,$3)',[ctx.a.id,proof.grantId,action]);
   return {record:target.key,actor:proof.actorAccount,principal:proof.principalAccount,mode:proof.mode};
  });
  const runtime=R.open(pool,{adapters:[{capabilities:()=>[cap],routes:{'GET read':{action:'read',handle:handler('read')},'POST fill':{action:'fill',handle:handler('fill')},'POST issue':{action:'issue',handle:handler('issue')},'POST approve':{action:'approve',handle:handler('approve')}}}]});
  assert.throws(()=>R.open(pool,{adapters:[{capabilities:()=>[cap],routes:{}}]}),/Unimplemented/);
  await httpVerify(runtime,async call=>{
   const cr=await call('m','authority-grants','POST',base);assert.equal(cr.status,201);const id=cr.payload.grant.id,header={'X-Hani-Authority-Grant':id};
   assert.equal(await R.ready(pool,{capabilities:runtime.capabilities}),true);
   await assert.rejects(R.ready(pool),/incompatible/);
   assert.equal((await call('m','authority-workspace/teacher-absence/read?id=sample-record','GET',null,header)).status,403);
   assert.equal((await call('t','authority-workspace/teacher-absence/read?id=sample-record')).status,403);
   assert.equal((await call('other','authority-workspace/teacher-absence/read?id=sample-record','GET',null,header)).status,403);
   assert.equal((await call('t','authority-workspace/teacher-absence/read?id=sample-record','GET',null,header)).payload.actor,'t');
   assert.equal((await call('t','authority-workspace/teacher-absence/approve','POST',{id:'wrong'},header)).status,403);
   assert.equal((await call('t','records/sample-record/pdf','GET',null,header)).status,403);
   assert.equal((await call('m','records/sample-record/official-pdf','GET',null,header)).status,403);
   const ok=await call('t','authority-workspace/teacher-absence/approve','POST',{id:'sample-record'},header);assert.equal(ok.status,200);assert.equal(ok.payload.principal,'m');
   assert.deepEqual((await pool.query('SELECT actor,operation FROM authority_fixture_writes')).rows,[{actor:'t',operation:'approve'}]);
   await assert.rejects(pool.query("UPDATE hani_school_authority_grants SET scopes='[]'::jsonb WHERE id=$1",[id]),e=>e.code==='23514');
   assert.equal((await call('m','authority-grants/'+id+'/revoke','POST',{expectedAccount:'m',revision:1})).status,200);
   assert.equal((await call('t','authority-workspace/teacher-absence/approve','POST',{id:'sample-record'},header)).status,403);
   await assert.rejects(pool.query("UPDATE hani_school_authority_grants SET revoked_at=clock_timestamp() WHERE id=$1",[id]),e=>e.code==='23514');
   assert.equal(await R.ready(pool),true);
  });
  console.log('HANI_AUTHORITY_RUNTIME_REAL_PG_ROUTE_AND_PROOF_PASS');

  const g=await tx(c=>A.create(c,m,scope,base));assert.equal(g.teacherAccount,'t');assert.equal(g.roleLabel,'وكيل المدرسة');
  await deny(c=>A.create(c,m,scope,{...base,teacherAccount:'other',roleLabel:'معلم'}),409);
  const target={kind:'record',module:'teacher-absence',key:'absence-synthetic'};
  const valid={validateTarget:async(c,a,s,x)=>x.key==='absence-synthetic'};
  const canonical={validateTargets:async(c,a,s,targets)=>targets.length===1&&targets[0].key==='absence-synthetic'};
  await deny(c=>A.managerWrite(c,m,scope,[target],'approve',canonical),409);
  await deny(c=>A.managerWrite(c,{id:'m2'},scope,[target],'approve',canonical),409);
  await deny(c=>A.managerWrite(c,t,scope,[target],'approve',canonical),403);
  assert.equal(await tx(c=>A.managerWrite(c,m,scope,[{kind:'module',module:'letters',key:'letters'}],'issue',{validateTargets:async()=>true})),true);
  const proof=await tx(c=>A.authorize(c,t,scope,g.id,target,'approve',valid));assert.equal(await tx(c=>A.isAuthorized(proof,c,{...t,school,role:'teacher'},'approve')),false);assert.equal(proof.actorAccount,'t');assert.equal(proof.principalAccount,'m');assert.equal(proof.actorRole,'وكيل المدرسة');assert.equal(proof.principalName,'مدير تجريبي');assert.equal(proof.mode,'acting');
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
  await deny(c=>A.create(c,m,scope,{...scoped,scopes:[{kind:'record',module:'meetings',key:'record-1',actions:['read','issue']}]},{validateScope:async()=>true}),409);
  await deny(c=>A.authorize(c,t,scope,s.id,{kind:'team',module:'meetings',key:'team-2'},'issue',{validateTarget:async()=>true}),403);
  assert.equal((await tx(c=>A.authorize(c,t,scope,s.id,{kind:'team',module:'meetings',key:'team-1'},'issue',{validateTarget:async()=>true}))).mode,'responsibility');
  await deny(c=>A.managerWrite(c,m,scope,[{kind:'record',module:'meetings',key:'record-1'},{kind:'team',module:'meetings',key:'team-1'}],'issue',{validateTargets:async()=>true}),409);
  assert.equal(await tx(c=>A.managerWrite(c,m,scope,[{kind:'team',module:'meetings',key:'team-2'}],'issue',{validateTargets:async()=>true})),true);
  // Scope replacement retains immutable history and current permissions in one transaction.
  const multi={...base,mode:'responsibility',scopes:[{kind:'module',module:'paper-attendance',key:'paper-attendance',actions:['read','fill','approve']},{kind:'module',module:'weekly-editorial',key:'weekly-editorial',actions:['read','fill','issue']}]};
  const full=await tx(c=>A.create(c,m,scope,multi));
  const paperTarget={kind:'module',module:'paper-attendance',key:'paper-attendance'},weeklyTarget={kind:'module',module:'weekly-editorial',key:'weekly-editorial'},allowTarget={validateTarget:async()=>true},allowTargets={validateTargets:async()=>true};
  const replaced=await tx(c=>A.replace(c,m,scope,full.id,{expectedAccount:'m',revision:1,scopes:[multi.scopes[0]]},{validateScope:async()=>true}));
  await deny(c=>A.authorize(c,t,scope,full.id,paperTarget,'fill',allowTarget),403);
  assert.equal((await tx(c=>A.authorize(c,t,scope,replaced.id,paperTarget,'fill',allowTarget))).actorAccount,t.id);
  assert.equal(await tx(c=>A.managerWrite(c,m,scope,[weeklyTarget],'issue',allowTargets)),true);
  await deny(c=>A.managerWrite(c,m,scope,[paperTarget],'approve',allowTargets),409);
  assert.deepEqual((await pool.query('SELECT scopes,revision FROM hani_school_authority_grants WHERE id=$1',[full.id])).rows[0].scopes.map(x=>x.module),multi.scopes.map(x=>x.module));
  assert.equal((await pool.query('SELECT revision FROM hani_school_authority_grants WHERE id=$1',[full.id])).rows[0].revision,2);
  // A factual absence, even awaiting excuse, removes delegated execution during the actual dates.
  await pool.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES($1,'coverage-fixture','t','absence',$2,$2,'Synthetic absent','m')",[school,dates.today]);
  await deny(c=>A.create(c,m,scope,{...base,scopes:[{kind:'module',module:'letters',key:'letters',actions:['read','issue']}]}),409);
  // No newly allocated responsibility (not merely acting/temporary grants)
  // can be created over a known absence; nonoverlapping future work is allowed.
  const absentGrant={...base,mode:'responsibility',scopes:[{kind:'module',module:'letters',key:'letters',actions:['read','issue']}]};
  await assert.rejects(tx(c=>A.create(c,m,scope,absentGrant)),e=>e.status===409&&/المعلم المختار مسجل غائبًا/.test(e.message));
  const futureGrant=await tx(c=>A.create(c,m,scope,{...absentGrant,from:dates.future}));assert.equal(futureGrant.mode,'responsibility');
  await tx(c=>A.revoke(c,m,scope,futureGrant.id,{expectedAccount:'m',revision:1}));
  await deny(c=>A.authorize(c,t,scope,replaced.id,paperTarget,'approve',allowTarget),403);
  assert.equal(await tx(c=>A.managerWrite(c,m,scope,[paperTarget],'approve',allowTargets)),true);
  const managerList=await tx(c=>A.list(c,m,scope,'manager'));assert.equal(managerList.find(x=>x.id===replaced.id).available,false);assert.equal(managerList.find(x=>x.id===replaced.id).absences[0].status,'pending');
  const managerBell=await require('../server-development/notification-inbox.cjs').open(pool).timeline(m,{academicScope:scope});assert.ok(managerBell.items.some(x=>x.kind==='authority-absence'&&x.id===replaced.id&&x.current===true));
  const coveredGrant={...multi,teacherAccount:'other',roleLabel:'معلم',to:dates.today,scopes:[multi.scopes[0]],replacementFor:replaced.id};
  await deny(c=>A.create(c,m,scope,{...coveredGrant,to:dates.end}),409);
  const substitute=await tx(c=>A.create(c,m,scope,coveredGrant));
  assert.equal(substitute.replacementFor,replaced.id);
  assert.equal((await tx(c=>A.authorize(c,other,scope,substitute.id,paperTarget,'approve',allowTarget))).actorAccount,other.id);
  await deny(c=>A.managerWrite(c,m,scope,[paperTarget],'approve',allowTargets),409);
  await deny(c=>A.create(c,m,scope,{...coveredGrant,replacementFor:substitute.id}),409);
  await deny(c=>A.replace(c,m,scope,replaced.id,{expectedAccount:'m',revision:1,scopes:[multi.scopes[0]]},{validateScope:async()=>true}),409);
  // Withdrawal of factual absence restores original immediately; the substitute cannot execute.
  await pool.query("DELETE FROM hani_staff_ledger WHERE school=$1 AND event_key='coverage-fixture'",[school]);
  await deny(c=>A.authorize(c,other,scope,substitute.id,paperTarget,'approve',allowTarget),403);
  assert.equal((await tx(c=>A.authorize(c,t,scope,replaced.id,paperTarget,'approve',allowTarget))).actorAccount,t.id);
  await deny(c=>A.managerWrite(c,m,scope,[paperTarget],'approve',allowTargets),409);
  // A new factual occurrence during the former coverage interval cannot revive the old substitute.
  await pool.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES($1,'new-coverage-fixture','t','absence',$2,$2,'New synthetic absence','m')",[school,dates.today]);
  await deny(c=>A.authorize(c,other,scope,substitute.id,paperTarget,'approve',allowTarget),403);
  assert.equal(await tx(c=>A.managerWrite(c,m,scope,[paperTarget],'approve',allowTargets)),true);
  await pool.query("DELETE FROM hani_staff_ledger WHERE school=$1 AND event_key='new-coverage-fixture'",[school]);
  assert.equal((await pool.query('SELECT cardinality(replacement_absence_fingerprints) AS n FROM hani_school_authority_grants WHERE id=$1',[substitute.id])).rows[0].n,1);
  assert.equal(Object.hasOwn(substitute,'replacement_absence_fingerprints'),false);
  await tx(c=>A.revoke(c,m,scope,substitute.id,{expectedAccount:'m',revision:1}));
  await tx(c=>A.revoke(c,m,scope,replaced.id,{expectedAccount:'m',revision:1}));
  console.log('HANI_AUTHORITY_ATOMIC_SCOPE_EDIT_AND_TEMPORARY_ABSENCE_COVERAGE_PASS');
  await pool.query("UPDATE hani_academic_terms SET revision=2 WHERE school=$1",[school]);
  await deny(c=>A.authorize(c,t,{...scope,revision:2},s.id,{kind:'team',module:'meetings',key:'team-1'},'issue',{validateTarget:async()=>true}),403);
  const f=await tx(c=>A.create(c,m,{...scope,revision:2},{...base,termRevision:2,from:dates.future,scopes:[{kind:'module',module:'letters',key:'letters',actions:['read','issue']}]}));
  await deny(c=>A.authorize(c,t,{...scope,revision:2},f.id,{kind:'module',module:'letters',key:'letters'},'issue',{validateTarget:async()=>true}),403);
  const expired=(await pool.query("INSERT INTO hani_school_authority_grants(id,school,issuer,grantee,role_label,mode,academic_year,semester,term_revision,from_day,to_day,scopes,reason) VALUES('b79ab759-1b0a-42a1-95f3-94115fddc693',$1,'m','t','وكيل المدرسة','acting','1448',1,2,$2,$2,$3::jsonb,'synthetic expired') RETURNING id",[school,dates.past,JSON.stringify(base.scopes)])).rows[0];
  await deny(c=>A.authorize(c,t,{...scope,revision:2},expired.id,target,'approve',valid),403);
  console.log('HANI_AUTHORITY_SCOPE_REVOKE_RIYADH_TERM_ISOLATION_PASS');
 }finally{await pool.end();}
});
