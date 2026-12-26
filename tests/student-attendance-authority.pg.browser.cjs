'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),root=path.join(__dirname,'..');
const ink={version:1,strokes:[{width:.015,points:[[.1,.2],[.5,.5],[.85,.3]]}]};
const otherInk={version:1,strokes:[{width:.019,points:[[.2,.7],[.3,.3],[.9,.8]]}]};
const digest=b=>createHash('sha256').update(b).digest('hex');
const next=(day,n)=>new Date(Date.parse(day)+86400000*n).toISOString().slice(0,10);
test('actual student delegated workspace is same-session, exclusive, revocable and guardian-scoped',{timeout:300000},async()=>{
 const db=new URL(process.env.HANI_DAY_SEAL_DB);assert.equal(db.pathname,'/hani_day_seal');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),records=require('../server-development/sequential-store.cjs').open(pool,{numbering:true,requireApprovalStamp:true}),stage=require('../server-development/legacy-stage.cjs').open(pool),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true,requireApprovalStamp:true}),terms=require('../server-development/academic-terms.cjs').open(pool),identity=require('../server-development/manager-identity.cjs').open(pool);
 const adapter=require('../server-development/student-attendance-authority.cjs').open(students);let server,chrome,safari;
 try{
  for(const f of ['schema.sql','sessions.sql','account-login-name.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql','daily-device.sql','notification-receipts.sql','academic-terms.sql','student-day-closure.sql','manager-identity.sql','school-authority.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  const R=require('../server-development/school-authority-runtime.cjs'),schoolAuthority=R.open(pool,{adapters:[adapter]});await R.ready(pool,{required:false,capabilities:schoolAuthority.capabilities});
  const generation='2'.repeat(40),assets=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'954',HANI_CLEAN_GENERATION:generation,HANI_PILOT_DEPLOYED_AT:'2026-12-24T00:00:00Z'});
  server=serve(records,auth,assets,{cleanCutover:true,cleanGeneration:generation,allowInsecureDevelopment:true,academicTerms:terms,legacyStage:stage,managerIdentity:identity,studentStore:students,schoolAuthority,staffLedger:require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),accountAdmin:require('../server-development/account-admin.cjs').open(pool),notificationInbox:require('../server-development/notification-inbox.cjs').open(pool)});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;chrome=await chromium.launch();safari=await webkit.launch();
  const today=(await pool.query("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date::text AS d")).rows[0].d;let date=today;while(new Date(date+'T12:00:00Z').getUTCDay()>4)date=next(date,-1);const weekday=new Date(date+'T12:00:00Z').getUTCDay();
  for(const [engine,opts,key,mode] of [[chrome,{viewport:{width:1180,height:820}},'desktop','acting'],[safari,{...devices['iPad Mini'],viewport:{width:1024,height:768}},'ipad','responsibility'],[safari,{...devices['iPhone 13']},'iphone','acting']]){
   const school='student-authority-'+key,m={id:school+'-manager',role:'manager',school},t={id:school+'-teacher',role:'teacher',school},p={id:school+'-parent',role:'parent',school},p2={id:school+'-other-parent',role:'parent',school},a={id:school+'-a',role:'student',school},b={id:school+'-b',role:'student',school},pass='SyntheticProof1234';
   for(const x of [m,t,p,p2,a,b]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[x.id,x.school,x.role]);if(x.role!=='student')await auth.provision(x.id,pass);}
   const termInput={expectedAccount:m.id,reviewed:true,expectedRevision:0,academicYear:'1448',semester:1,from:next(date,-20),to:next(today,25)};await terms.save(m,termInput);const scope=await terms.resolve(m,{academicYear:'1448',semester:1});
   await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير الاختبار',year:'١٤٤٨',staff:[{id:'source',name:'معلم الاختبار المكلف',roles:['معلم']}],events:[],students:[],letters:[],meetings:[],duties:[]}});await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'source',t.id,m.id]);
   await students.profile(m,a.id,'طالب Alpha تجريبي',1,'A');await students.profile(m,b.id,'طالب Beta تجريبي',1,'A');await students.timetable(m,1,'A',weekday,next(date,-7),[{period:1,start:420,end:455,subject:'علوم',teacher:m.id}]);for(const [pupil,parent] of [[a,p],[b,p2]])await pool.query('INSERT INTO hani_sign_parent_links(school,student,parent,approved_by) VALUES($1,$2,$3,$4)',[school,pupil.id,parent.id,m.id]);await students.prepare(m,date,scope);
   const ctx=await engine.newContext(opts);
   try{
    await ctx.addCookies([{name:'hani_session_manager',value:await auth.issue(m.id),url:origin,httpOnly:true,sameSite:'Strict'},{name:'hani_session_teacher',value:await auth.issue(t.id),url:origin,httpOnly:true,sameSite:'Strict'},{name:'hani_session_parent',value:await auth.issue(p.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();await page.goto(origin+'/clean-v5/index.html?role=teacher');const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=87;c.height=83;const x=c.getContext('2d');x.strokeStyle='#24559a';x.lineWidth=4;x.strokeRect(5,5,77,73);return c.toDataURL('image/png').split(',')[1]});const seal=await identity.save(m,{expectedAccount:m.id,revision:0,signature:otherInk,stamp:{type:'image/png',data:png}});
    const headers=(x,g=null)=>({'X-Hani-Role':x.role,'X-Hani-Expected-Account':x.id,'X-Hani-Academic-Year':'1448','X-Hani-Semester':'1',...(g?{'X-Hani-Authority-Grant':g}:{})}),base=origin+'/api/signing/',prefix='authority-workspace/student-attendance/';
    const method=(x,path,b,g=null)=>b===undefined?page.request.get(base+path,{headers:headers(x,g)}):page.request.post(base+path,{headers:headers(x,g),data:b});
    async function ok(res,status=200){assert.equal(res.status(),status,await res.text());return res.json()}
    const requested={expectedAccount:m.id,mode,teacherAccount:t.id,roleLabel:'معلم',from:today,to:next(today,3),scopes:[mode==='acting'?{kind:'module',module:'student-attendance',key:'student-attendance',actions:['read','fill','issue']}:{kind:'record',module:'student-attendance',key:'day:'+date,actions:['read','fill','issue']}],reason:'اختبار التفويض',academicYear:'1448',semester:1,termRevision:scope.revision};
    const grant=(await ok(await method(m,'authority-grants',requested),201)).grant;const listed=await ok(await method(t,'my-authority'));assert.ok(listed.grants.some(g=>g.id===grant.id&&g.targets.some(x=>x.module==='student-attendance')));
    const block=await method(m,'attendance/prepare',{date,expectedAccount:m.id});assert.equal(block.status(),409,await block.text());
    const unset=await method(t,prefix+'list?date='+date);assert.ok([400,403].includes(unset.status()));
    const wrong=await method(p,prefix+'list?date='+date,undefined,grant.id);assert.equal(wrong.status(),403);
    const list=await ok(await method(t,prefix+'list?date='+date,undefined,grant.id));assert.equal(list.length,2);
    const status=await ok(await method(t,prefix+'status?date='+date,undefined,grant.id));assert.equal(status.authoritySealRevision,seal.revision);assert.equal(status.authority.actorName,'معلم الاختبار المكلف');assert.ok(!JSON.stringify(status).includes(png)&&!JSON.stringify(status).includes(JSON.stringify(otherInk)));
    assert.equal((await method(t,'manager-identity',undefined,grant.id)).status(),403);
    const managerStatus=await ok(await method(m,'attendance/day-archive?date='+date));assert.equal(managerStatus.permissions.fill,false);assert.equal(managerStatus.permissions.issue,false);
    const row=list.find(x=>x.state.student===a.id);
    await ok(await method(t,prefix+'day',{expectedAccount:t.id,student:a.id,date,version:row.version,status:'absent'},grant.id));
    assert.equal((await method(t,prefix+'day',{expectedAccount:m.id,student:b.id,date,version:1,status:'absent'},grant.id)).status(),400);
    const versions=(await ok(await method(t,prefix+'list?date='+date,undefined,grant.id))).map(x=>[x.state.student,x.version]);const close={action:'close',expectedAccount:t.id,date,expectedRevision:0,versions,ink,stampRevision:seal.revision};
    assert.equal((await method(t,prefix+'archive',{...close,stamp:{type:'image/png',data:png}},grant.id)).status(),400);
    await ok(await method(t,prefix+'archive',close,grant.id));
    const snap=(await pool.query('SELECT snapshot,pdf,byte_digest,closed_by FROM hani_student_day_archive WHERE school=$1 AND day=$2 AND revision=1',[school,date])).rows[0];assert.equal(snap.closed_by,t.id);assert.equal(snap.snapshot.directorProof.authority.actorAccount,t.id);assert.equal(snap.snapshot.directorProof.authority.mode,mode);assert.equal(snap.snapshot.directorProof.seal.account,m.id);assert.deepEqual(snap.snapshot.directorProof.ink,ink);assert.equal(snap.byte_digest,digest(snap.pdf));assert.notDeepEqual(snap.snapshot.directorProof.ink,otherInk);
    assert.equal((await pool.query("SELECT actor FROM hani_student_audit WHERE school=$1 AND student=$2 AND action LIKE 'delegated:%' ORDER BY id DESC LIMIT 1",[school,a.id])).rows[0].actor,t.id);
    const pdf=await method(t,prefix+'archive.pdf?date='+date+'&revision=1',undefined,grant.id);assert.equal(pdf.status(),200,await pdf.text());assert.equal(digest(await pdf.body()),snap.byte_digest);
    await assert.rejects(students.parentDayPdf(p,date,a.id),e=>e.status===404||e.status===409);await ok(await method(t,prefix+'archive',{action:'send',date,expectedAccount:t.id,expectedRevision:1,student:a.id},grant.id));
    const one=await students.parentDayPdf(p,date,a.id),txt=execFileSync('pdftotext',['-','-'],{input:one,encoding:'utf8'});assert.ok(txt.includes('Alpha')&&!txt.includes('Beta'));await assert.rejects(students.parentDayPdf(p2,date,a.id),e=>[403,404,409].includes(e.status));
    await ok(await method(m,'authority-grants/'+grant.id+'/revoke',{expectedAccount:m.id,revision:grant.revision}));
    assert.equal((await method(t,prefix+'list?date='+date,undefined,grant.id)).status(),403);
    assert.equal((await method(t,prefix+'archive',{action:'reopen',expectedAccount:t.id,date,expectedRevision:1},grant.id)).status(),403);
    await ok(await method(m,'attendance/day-archive',{action:'reopen',expectedAccount:m.id,date,expectedRevision:1}));
    assert.equal(digest(await students.dayArchivePdf(m,date,1,scope)),snap.byte_digest);
    console.log('HANI_STUDENT_AUTHORITY_HTTP_PASS',key,mode);
   }finally{await ctx.close();}
  }
 }finally{await chrome?.close();await safari?.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
