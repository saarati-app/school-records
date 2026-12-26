'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{Pool}=require('pg'),{execFileSync}=require('node:child_process');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),H=require('../server-development/school-authority-runtime.cjs'),D=require('../server-development/staff-absence-delegated.cjs'),policy=require('../server-development/sequential-policy.cjs');
const ink={version:1,strokes:[{width:.02,points:[[.1,.2],[.6,.5],[.9,.2]]}]};
const syntheticCivil='1000000000';
const day=(d,days)=>new Date(Date.parse(d+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
test('actual delegated teacher absence issuance/independent waiting/final principal stamp and exclusive manager write', {timeout:180000},async()=>{
 const dsn=new URL(process.env.HANI_ABSENCE_AUTHORITY_DB);assert.equal(dsn.pathname,'/hani_absence_authority');assert.equal(dsn.username,'hani_test');assert.ok(dsn.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&dsn.hostname==='postgres');
 const pool=new Pool({connectionString:dsn.href});let server;
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql','daily-device.sql','notification-receipts.sql','academic-terms.sql','account-login-name.sql','manager-identity.sql','supervisor-reviews.sql','school-authority.sql'])await pool.query(fs.readFileSync(__dirname+'/../server-development/'+f,'utf8'));await pool.query(fs.readFileSync(__dirname+'/../drafts/staff-reconciliation/staff-evidence-schema.sql','utf8'));
  const auth=sessions(pool),records=require('../server-development/sequential-store.cjs').open(pool,{numbering:true,requireApprovalStamp:true,paperBoundRoster:true}),stage=require('../server-development/legacy-stage.cjs').open(pool),staff=require('../server-development/staff-ledger.cjs').open(pool,{numbering:true,boundRoster:true,requireApprovalStamp:true,authorityEnabled:true}),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true}),terms=require('../server-development/academic-terms.cjs').open(pool),identity=require('../server-development/manager-identity.cjs').open(pool);
  const school='absence-auth-school',m={id:'m',school,role:'manager'},d={id:'delegate',school,role:'teacher'},t={id:'absent',school,role:'teacher'},cover={id:'cover',school,role:'teacher'},pupil={id:'pupil',school,role:'student'},foreign={id:'foreign',school:'elsewhere',role:'teacher'};
  for(const a of [m,d,t,cover,pupil,foreign]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[a.id,a.school,a.role]);if(a.role!=='student')await auth.provision(a.id,'SyntheticProof1234');}
  const today=(await pool.query("SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date::text AS today")).rows[0].today,from=day(today,-10),to=day(today,20);
  let date=today;while(new Date(date+'T12:00:00Z').getUTCDay()>4)date=day(date,1);
  const weekday=new Date(date+'T12:00:00Z').getUTCDay();
  await terms.save(m,{expectedAccount:m.id,reviewed:true,expectedRevision:0,academicYear:'1448',semester:1,from,to});const scope=await terms.resolve(m,{academicYear:'1448',semester:1});await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('foreign-manager','elsewhere','manager')");await terms.save({id:'foreign-manager'},{expectedAccount:'foreign-manager',reviewed:true,expectedRevision:0,academicYear:'1448',semester:1,from,to});
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير الاختبار',year:'١٤٤٨',staff:[{id:'d',name:'معلم الإنابة',roles:['وكيل المدرسة']},{id:'t',name:'المعلم الغائب',civilId:syntheticCivil,roles:['معلم']},{id:'c',name:'معلم الانتظار',roles:['معلم']}],events:[],students:[],letters:[],meetings:[],duties:[]}});
  for(const [source,id] of [['d',d.id],['t',t.id],['c',cover.id]])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,source,id,m.id]);
  await students.profile(m,pupil.id,'طالب تجريبي',1,'A');await students.timetable(m,1,'A',weekday,from,[{period:1,start:420,end:455,subject:'علوم',teacher:t.id}]);
  const runtime=H.open(pool,{adapters:[D.adapter(pool,staff)]});server=serve(records,auth,null,{allowInsecureDevelopment:true,academicTerms:terms,legacyStage:stage,staffLedger:staff,studentStore:students,managerIdentity:identity,schoolAuthority:runtime});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port,tokens={};for(const a of [m,d,t,cover,foreign])tokens[a.id]=await auth.issue(a.id);
  async function call(a,path,method='GET',b=null,grant=null){const res=await fetch(origin+'/api/signing/'+path,{method,headers:{Cookie:'hani_session_'+a.role+'='+tokens[a.id],'X-Hani-Role':a.role,'X-Hani-Expected-Account':a.id,'X-Hani-Academic-Year':'1448','X-Hani-Semester':'1','Content-Type':'application/json',...(grant?{'X-Hani-Authority-Grant':grant}:{})},...(b?{body:JSON.stringify(b)}:{})});const raw=res.headers.get('content-type')==='application/pdf'?Buffer.from(await res.arrayBuffer()):await res.json();return {status:res.status,payload:raw};}
  const ws=(a,path,method='GET',b=null,g)=>call(a,'authority-workspace/teacher-absence/'+path,method,b,g);
  const event={key:'delegate-absence-first',kind:'absence',teacher:t.id,from:date,to:date,note:''},initial={expectedAccount:d.id,events:[event],createDrafts:true,choices:{}};
  const grantBody={expectedAccount:m.id,academicYear:'1448',semester:1,termRevision:1,mode:'acting',teacherAccount:d.id,roleLabel:'وكيل المدرسة',from:today,to,scopes:[{kind:'module',module:'teacher-absence',key:'teacher-absence',actions:['read','issue','approve']}],reason:'إنابة تجريبية'};
  const grant=await call(m,'authority-grants','POST',grantBody);assert.equal(grant.status,201,JSON.stringify(grant.payload));const gid=grant.payload.grant.id;
  assert.equal((await call(m,'staff-ledger/waiting-plan','POST',{...initial,expectedAccount:m.id})).status,409);
  assert.equal((await call(d,'staff-ledger/waiting-plan','POST',initial)).status,403);
  assert.equal((await ws(cover,'archive','GET',null,gid)).status,403);
  assert.equal((await ws(foreign,'archive','GET',null,gid)).status,403);
  assert.equal((await ws(d,'waiting-plan','POST',{...initial,events:[{...event,teacher:d.id}]},gid)).status,403);
  assert.equal((await ws(d,'waiting-plan','POST',{...initial,autoActivate:true},gid)).status,403);
  const plan=await ws(d,'waiting-plan','POST',initial,gid);assert.equal(plan.status,200,JSON.stringify(plan.payload));
  const published=await ws(d,'batch-absence','POST',{expectedAccount:d.id,events:plan.payload.events,createDrafts:true,waitingPlan:{fingerprint:plan.payload.fingerprint,choices:{}},ink},gid);assert.equal(published.status,200,JSON.stringify(published.payload));
  const id=published.payload.results[0].draft.id;
  const ledger=(await pool.query('SELECT created_by FROM hani_staff_ledger WHERE school=$1 AND event_key=$2',[school,event.key])).rows[0];assert.equal(ledger.created_by,d.id);
  const raw=()=>pool.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[school,id]).then(q=>q.rows[0].state);
  let r=await raw();assert.equal(r.slots[0].account,m.id);assert.equal(r.slots[0].signedBy,d.id);assert.equal(r.accountability.issuerAuthority.actorAccount,d.id);assert.equal(r.accountability.issuerAuthority.mode,'acting');assert.equal(r.accountability.issuerStamp,undefined);
  const issueAudit=(await pool.query("SELECT actor FROM hani_sign_audit WHERE school=$1 AND record=$2 AND action IN ('create','sign') ORDER BY version",[school,id])).rows;assert.deepEqual(issueAudit.map(x=>x.actor),[d.id,d.id]);
  const waiting=published.payload.waiting.flatMap(x=>x.signatureDrafts);assert.ok(waiting.length>0,'waiting generated by the real delegated actor');
  for(const w of waiting){const stored=(await pool.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2',[w.id,school])).rows[0].state;assert.equal(stored.waitingDuty.assignedBy,d.id);assert.equal(stored.slots.length,1);const actor=w.cover===d.id?d:w.cover===cover.id?cover:m;const signed=await records.change(actor,w.id,stored.version,'sign',{slot:'cover',ink,method:'remote'});assert.ok(policy.verify(signed));assert.equal(signed.directorApproval,undefined);}
  const preview=await ws(d,'preview-pdf?id='+id+'&version='+r.version,'GET',null,gid);assert.equal(preview.status,200);assert.ok(!execFileSync('pdftotext',['-layout','-','-'],{input:preview.payload,encoding:'utf8'}).includes(syntheticCivil));
  await records.change(t,id,r.version,'sign',{slot:'teacher',ink,method:'remote',reply:'إفادة تجريبية'});r=await raw();
  const decision={accepted:true,classification:'إجازة مرضية',ink};
  await assert.rejects(records.change(m,id,r.version,'approve',{decision}),e=>e.status===409);
  const absentStamp=await ws(d,'authority-stamp?id='+id,'GET',null,gid);assert.equal(absentStamp.status,200);assert.equal(absentStamp.payload.available,false);
  const stampPng=process.env.HANI_TEST_STAMP||'iVBORw0KGgoAAAANSUhEUgAAAE8AAABTCAIAAABRQs0xAAACxUlEQVR4nO2cMU7DMBSG/0CXsrCVjSPAzFARhnZkoxfgIGywcQCGnqBSLwGMXCJbJZgrFjM4lJI4zrPz4tqOP3WIqsTv/f1tx3biZkIIDIajQyfglKQ2XoalduQmTJa1nOCmr+xRbavCppP7U86v1kikvgR22ZxqNTpb81ZeK79k1JyxjC6UuVoXzFvav5I7qq1nxmkFd+Gd1Fay6al3YYxif791I7Vecpde0NJbNzcM9qDGap1Z2kd0M7UHsZQxDct2e9hJsXV0A7X9DXEs2OVg1GlR1XolVWIhmKS2+9C3b4gZtqv1pGdSsp8PRbBBu/VNqoSzT/awudahN+BhrdTo1AZhrIRob/IWQFDGSij2Jm8DNFbSam/yNl4UagOtxhJ9ZR68t0TWa+Q58hyjUXmwWuHkpDzOczw/A8DHB+Zz3NxgNkNRqK9yh6gBlB8ip6fqY8nlpSgKIYRYrcRioTuTC03+1Scj7FPZzQbbLQDc3mIyYS5cT5ZVu57GmszVRT0+YjrF/T1eXzGd8pSpR5c5vRo0sV8nx2NxfV1+3t/LL7++xHIpLi7Ew4P6KnaaVDCrrWjYbMTb29/x2Vnjmbw0qej3DpRlWCxQFADw+Ynz816jtcP8tPr7G3leHl9d4ekJLy+4u8N4jONjLJe80YypPisIeiC1o0lFGkvFS1IbL0ktgBCe/TRhsAoX9I2nQl1LqsnxMni1dg/5PUE/8h28txGjVhtoZW6dwCVvAQRoL2Vmnrz9JSB7iUsuyds9grCXvpZm81anVzC/1Wn6dp1LTN9KJHnr/6SXmCG1JnvYgC2Wvm3e6vRBsN0qv+Ud6LCCraOnPSOGUWPeD6SMbR3ecSz7kSPjhjM9jD9r2qNpUcpA9t/+K4t7bzXxWjqcassS+Rqw1/vmJd2HXCH9J8IOo8lT8P93sY8ns6i0UhMvSW28/ACeL3vj7YJqZwAAAABJRU5ErkJggg==';
  const saved=await identity.save(m,{expectedAccount:m.id,revision:0,signature:ink,stamp:{type:'image/png',data:stampPng}});
  const stampInfo=await ws(d,'authority-stamp?id='+id,'GET',null,gid);assert.deepEqual(stampInfo.payload,{revision:saved.revision,available:true});
  const input={id,expectedAccount:d.id,version:r.version,decision};assert.equal((await ws(d,'approve','POST',input,gid)).status,400);
  const final=await ws(d,'approve','POST',{...input,stampRevision:saved.revision},gid);assert.equal(final.status,200,JSON.stringify(final.payload));assert.equal(final.payload.directorApproval.data,undefined);
  r=await raw();assert.ok(policy.verify(r));assert.equal(r.approval.by,d.id);assert.equal(r.directorApproval.account,m.id);assert.equal(r.accountability.decisionAuthority.actorAccount,d.id);assert.equal(r.accountability.issuerStamp,undefined);
  const archived=(await pool.query('SELECT pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,r.version])).rows[0].pdf;assert.ok(!execFileSync('pdftotext',['-layout','-','-'],{input:archived,encoding:'utf8'}).includes(syntheticCivil));
  assert.match(require('../server-development/accountability-pdf.cjs').formHtml(r),/عنه وكيل المدرسة/);
  await D.open(pool).grouped(staff,d,scope,gid,new URLSearchParams({kind:'day',date,expectedAccount:d.id}));const report=await ws(d,'archive.pdf?kind=day&date='+date+'&expectedAccount='+d.id,'GET',null,gid);assert.equal(report.status,200,Buffer.isBuffer(report.payload)?'':JSON.stringify(report.payload));assert.ok(!execFileSync('pdftotext',['-layout','-','-'],{input:report.payload,encoding:'utf8'}).includes(syntheticCivil));
  assert.equal((await ws(d,'official-identity-export','POST',{expectedAccount:d.id,version:r.version},gid)).status,404);
  assert.equal((await call(d,'records/'+id+'/pdf?version='+r.version,'GET',null,gid)).status,403);
  const revoked=await call(m,'authority-grants/'+gid+'/revoke','POST',{expectedAccount:m.id,revision:1});assert.equal(revoked.status,200);
  assert.equal((await ws(d,'read?id='+id,'GET',null,gid)).status,403);
  // Responsibility grant on exactly one record: manager creation rights
  // restored after revocation; only this exact committee/ledger decision
  // is delegated now, not the entire module.
  const nextDate=day(date,7),nextEvent={...event,key:'manager-reissue-independent',from:nextDate,to:nextDate};
  const managerPlan=await staff.waitingPlan(m,{expectedAccount:m.id,events:[nextEvent],createDrafts:true,choices:{}},scope);
  const managerIssued=await staff.batchAbsence(m,{expectedAccount:m.id,events:managerPlan.events,createDrafts:true,waitingPlan:{fingerprint:managerPlan.fingerprint,choices:{}},ink},scope);
  const rid=managerIssued.results[0].draft.id;let pending=await records.read(m,rid);pending=await records.change(t,rid,pending.version,'sign',{slot:'teacher',ink,method:'remote',reply:'إفادة ثانية'});
  const responsibility=await call(m,'authority-grants','POST',{...grantBody,mode:'responsibility',scopes:[{kind:'record',module:'teacher-absence',key:rid,actions:['read','approve']}]});assert.equal(responsibility.status,201,JSON.stringify(responsibility.payload));const rg=responsibility.payload.grant.id;
  assert.equal((await ws(d,'archive','GET',null,rg)).status,403);assert.equal((await ws(d,'read?id='+id,'GET',null,rg)).status,403);assert.equal((await ws(d,'read?id='+rid,'GET',null,rg)).status,200);
  await assert.rejects(records.change(m,rid,pending.version,'approve',{decision,stampRevision:saved.revision}),e=>e.status===409);
  const acted=await ws(d,'approve','POST',{id:rid,expectedAccount:d.id,version:pending.version,decision:{accepted:false,classification:'غياب دون عذر',reason:'سبب تجريبي',ink},stampRevision:saved.revision},rg);assert.equal(acted.status,200,JSON.stringify(acted.payload));
  const rr=(await pool.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2',[rid,school])).rows[0].state;assert.ok(policy.verify(rr));assert.equal(rr.accountability.decisionAuthority.mode,'responsibility');assert.equal(rr.approval.by,d.id);assert.equal(rr.directorApproval.account,m.id);assert.match(require('../server-development/accountability-pdf.cjs').formHtml(rr),/توقيع المكلّف/);
  console.log('HANI_ACTUAL_DELEGATED_ABSENCE_ISSUE_WAITING_DECISION_ARCHIVE_EXCLUSION_PASS');
 }finally{if(server)await new Promise(r=>server.close(r));await pool.end()}
});
