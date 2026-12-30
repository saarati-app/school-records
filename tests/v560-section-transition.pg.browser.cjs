'use strict';
// Actual clean school entry point, real QR auth, PostgreSQL and rendered pixels.
// All school data and IDs are disposable synthetic fixtures; no live system.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument,StandardFonts,rgb}=require('pdf-lib'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const root=path.join(__dirname,'..'),sha=x=>createHash('sha256').update(x).digest('hex'),ink={version:1,strokes:[{width:.012,points:[[.1,.2],[.5,.6],[.85,.3]]}]};
const termInput={academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07',reviewed:true,expectedRevision:0};
test('explicit active-roster section transition preserves historical timetable',{timeout:360000},async()=>{
 const dsn=new URL(process.env.HANI_SECTION_TRANSITION_DB);assert.equal(dsn.pathname,'/hani_section_transition');assert.equal(dsn.username,'hani_test');assert.ok(['127.0.0.1','postgres'].includes(dsn.hostname));const pool=new Pool({connectionString:dsn.href});let server,link,browser;
 try{
  for(const f of ['schema','sessions','supervisor-share-duration','legacy-stage','staff-account-binding','student-schema','student-period-workflow','student-period-replay','student-day-closure','academic-terms','account-login-name','student-official-identity','notification-receipts','manager-identity','supervisor-reviews'])await pool.query(fs.readFileSync(path.join(root,'server-development',f+'.sql'),'utf8'));
  await pool.query(fs.readFileSync(path.join(root,'drafts/staff-reconciliation/staff-evidence-schema.sql'),'utf8'));
  const engine=process.env.ENGINE||'webkit';assert.ok(['webkit','chromium'].includes(engine));const school='qr-audit-'+engine,m={id:school+'-manager'},t={id:school+'-teacher'},o={id:school+'-other'},foreign={id:school+'-foreign'},ft={id:school+'-foreign-teacher'},p={id:school+'-student'};
  for(const [account,role,s] of [[m,'manager',school],[t,'teacher',school],[o,'teacher',school],[p,'student',school],[foreign,'manager',school+'-foreign'],[ft,'teacher',school+'-foreign']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[account.id,s,role]);
  const auth=sessions(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),records=require('../server-development/sequential-store.cjs').open(pool,{paperAttendance:true,paperBoundRoster:true}),accounts=require('../server-development/account-admin.cjs').open(pool),terms=require('../server-development/academic-terms.cjs').open(pool),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true}),staff=require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),officialIdentity=require('../server-development/student-official-identity.cjs').open(pool);
  await officialIdentity.ready();await auth.provision(m.id,'SyntheticSchoolTest2026');await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار السرعة',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'raw-t',name:'معلم تجريبي'},{id:'raw-o',name:'معلم بديل تجريبي'}],events:[],students:[],letters:[],meetings:[],duties:[]}});
  for(const [src,acct] of [['raw-t',t.id],['raw-o',o.id]])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,src,acct,m.id]);
  const civil='1000000000';await officialIdentity.teacherUpdate(m,{expectedAccount:m.id,source:'raw-t',revision:0,civilId:civil});
  await terms.save(m,{...termInput,expectedAccount:m.id});const scope=await terms.resolve(m,{academicYear:'1448',semester:1});
  await terms.save(foreign,{...termInput,expectedAccount:foreign.id});const fscope=await terms.resolve(foreign,{academicYear:'1448',semester:1});
  const qr=await accounts.change(m,{action:'shared-supervisor',expectedManager:m.id,enabled:true});assert.ok(qr.account&&qr.code);
  // Canonical absent teacher record with synthetic civil ID stored separately.
  await students.profile(m,p.id,'طالب اختباري',1,'أ');
  const date='2026-12-23';const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');let lesson=0;
  const periods=Array.from({length:9},(_,i)=>{const kind=i===0?'assembly':i===4?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++lesson:null,label:['الطابور','الأولى','الثانية','الثالثة','الفسحة','الرابعة','الخامسة','السادسة','السابعة'][i],start:fmt(390+i*30),end:fmt(390+(i+1)*30)};});
  const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects:{SCI:{name:'علوم',short:'علوم',color:'#adc',ink:'#111'}},grades:[{grade:1,label:'أول',lessons:Array.from({length:5},()=>[null,'SCI',null,null,null,null,null,null,null])}],assignments:[{account:t.id,grade:1,key:'SCI'}]};
  let beforeSchedule=await stage.timetableReference(m,true);await stage.saveTimetableReference(m,{expectedAccount:m.id,revision:beforeSchedule.revision,reference});
  beforeSchedule=await stage.timetableReference(m,true);await stage.publishTimetableReference(m,{expectedAccount:m.id,revision:beforeSchedule.revision,effective:'2026-11-01',sections:{'1':'أ'},activation:'confirmed-school-sections'},scope);
  assert.equal((await students.timetableRead(m,1,'أ',3,date)).periods[0].teacher,t.id);

  await students.prepare(m,date,scope);const beforeDay=await students.list(m,date);
  await students.profile(m,p.id,'طالب اختباري',1,'1');let pending=await stage.timetableReference(m,true);
  assert.equal(pending.sectionChoices[0].section,'1');assert.equal(pending.sectionChoices[0].requiresExplicit,true);assert.equal(pending.draftPending,true);assert.equal(pending.activationSections,null);
  await assert.rejects(stage.publishTimetableReference(m,{expectedAccount:m.id,revision:pending.revision,effective:'2026-12-27',activation:'saved-profile-assignments'},scope));
  // Real registration and publication must serialize under the existing
  // school roster lock. Registration into the previous section arrives first;
  // publication must re-read the now-ambiguous roster and reject, no phantom.
  const gate=await pool.connect();let reg,pub;
  try{await gate.query('BEGIN');await gate.query('SELECT pg_advisory_xact_lock(hashtext($1),74019)',[school]);
   const waiting=async n=>{const stop=Date.now()+5000;while(Date.now()<stop){const q=await pool.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory' AND classid=hashtext($1)::oid AND objid=74019 AND NOT granted",[school]);if(q.rows[0].n>=n)return;await new Promise(r=>setTimeout(r,20));}throw Error('Roster lock waiter absent')};
   reg=accounts.change(m,{action:'register-student',expectedManager:m.id,name:'طالب سابق في سباق الاختبار',grade:1,section:'أ'});await waiting(1);
   pub=stage.publishTimetableReference(m,{expectedAccount:m.id,revision:pending.revision,effective:'2026-12-27',sections:{'1':'1'},activation:'confirmed-school-sections'},scope);pub.catch(()=>{});await waiting(2);await gate.query('COMMIT');
   const added=await reg;await assert.rejects(pub,/حدد الشعب الفعلية/);assert.equal((await stage.timetableReference(m,true)).approvedSections['1'],'أ');await pool.query('UPDATE hani_sign_accounts SET active=false WHERE id=$1',[added.id]);
  }finally{await gate.query('ROLLBACK').catch(()=>{});gate.release();}
  const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'d75c9894582caec78d1134ab3601ce094cb492ec',HANI_PILOT_RELEASE_NUMBER:'559',HANI_PILOT_DEPLOYED_AT:'2026-12-27T00:00:00Z'});
  server=serve(records,auth,raw,{academicTerms:terms,staffLedger:staff,studentStore:students,legacyStage:stage,accountAdmin:accounts,officialIdentity,paperAttendance:true,loginNames:true,notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),ownerDashboard:{allowed:async a=>a.id===m.id},allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const internal=server.address().port,http=require('node:http');
  link=http.createServer((req,res)=>{const delay=/\/api\/signing\/(?:records\/[^/]+\/pdf|clean-hodoor\/archive\.pdf|pdf-raster)(?:\?|$)|\/hani-guides\/(?:[^/]+\.pdf|[^/]+\/page\/\d+\.png)(?:\?|$)/.test(req.url)?80:0;setTimeout(()=>{if(res.destroyed)return;const up=http.request({hostname:'127.0.0.1',port:internal,path:req.url,method:req.method,headers:req.headers},r=>setTimeout(()=>{if(res.destroyed){r.resume();return;}res.writeHead(r.statusCode,r.headers);r.pipe(res);},delay));up.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(up);},delay);});
  await new Promise((r,j)=>{link.once('error',j);link.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+link.address().port;
  browser=engine==='webkit'?await webkit.launch():await chromium.launch({args:['--no-sandbox']});
  const opts=engine==='webkit'?{...devices['iPad Mini'],viewport:{width:1024,height:768}}:{viewport:{width:1280,height:800}};

  const mc=await browser.newContext(opts),managerToken=await auth.issue(m.id);await mc.addCookies([{name:'hani_session_manager',value:managerToken,url:origin,httpOnly:true,sameSite:'Strict'}]);
  const mp=await mc.newPage();await mp.clock.setFixedTime(new Date('2026-12-27T07:00:00+03:00'));await mp.goto(origin+'/clean-v5/index.html?role=manager&view=timetable-setup');
  const field=mp.getByLabel('شعبة الصف أول'),approve=mp.getByRole('button',{name:'اعتماد الجدول',exact:true});await field.waitFor();assert.equal(await field.inputValue(),'1');await mp.getByText(/تغيرت الشعبة الفعلية في سجل الطلاب/).waitFor();
  mp.once('dialog',d=>d.accept());const published=mp.waitForResponse(r=>r.url().endsWith('/v5-timetable-reference/publish')&&r.request().method()==='POST');await approve.click();const resp=await published;assert.equal(resp.status(),200,await resp.text());
  const current=await stage.timetableReference(m,true);assert.equal(current.approvedSections['1'],'1');assert.equal(current.approvedEffective,'2026-12-27');assert.equal(current.draftPending,false);
  assert.deepEqual(await students.list(m,date),beforeDay);assert.equal((await students.timetableRead(m,1,'أ',3,date)).periods[0].teacher,t.id);assert.equal(await students.timetableRead(m,1,'أ',0,'2026-12-27'),null);assert.equal((await students.timetableRead(m,1,'1',0,'2026-12-27')).periods[0].teacher,t.id);
  const tombstones=await pool.query("SELECT count(*)::int AS n FROM hani_class_timetable WHERE school=$1 AND grade=1 AND section='أ' AND effective='2026-12-27' AND periods='[]'::jsonb",[school]);assert.equal(tombstones.rows[0].n,5);
  await students.prepare(m,'2026-12-27',scope);assert.equal((await students.lessons(t,'2026-12-27')).length,1);assert.ok((await students.lessons(t,'2026-12-27')).every(x=>x.section==='1'));
  const planned=await staff.waitingPlan(m,{expectedAccount:m.id,events:[{key:'section-transition-'+engine,teacher:t.id,kind:'absence',from:'2026-12-28',to:'2026-12-28',note:''}],createDrafts:true,choices:{}},scope);assert.ok(planned.days.flatMap(d=>d.jobs).some(j=>j.original===t.id&&j.classes?.some(c=>c.section==='1')&&j.classes.every(c=>c.section==='1')));
  await students.prepare(m,'2026-12-29',scope);const later=await students.list(m,'2026-12-29');await students.profile(m,p.id,'طالب اختباري',1,'ب');pending=await stage.timetableReference(m,true);assert.equal(pending.sectionChoices[0].section,'ب');await assert.rejects(stage.publishTimetableReference(m,{expectedAccount:m.id,revision:pending.revision,effective:'2026-12-28',sections:{'1':'ب'},activation:'confirmed-school-sections'},scope),/كشوف حضور محفوظة/);assert.equal((await stage.timetableReference(m,true)).approvedSections['1'],'1');assert.deepEqual(await students.list(m,'2026-12-29'),later);
  console.log('V560_EXPLICIT_SECTION_TRANSITION_PASS',engine);
 }finally{if(browser)await browser.close();if(link)await new Promise(r=>link.close(r));if(server)await new Promise(r=>server.close(r));await pool.end();}
});
