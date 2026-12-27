'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),root=path.join(__dirname,'..'),date='2026-12-27';
test('Sunday student readiness explains missing exact approved class, auto prepares once after real publication, no invented sections or weekends',{timeout:240000},async()=>{
 const db=new URL(process.env.HANI_DAY_SEAL_DB);assert.equal(db.pathname,'/hani_day_seal');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),records=require('../server-development/sequential-store.cjs').open(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true}),terms=require('../server-development/academic-terms.cjs').open(pool);let server,chrome,safari;
 try{
 for(const f of ['schema.sql','sessions.sql','account-login-name.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql','daily-device.sql','notification-receipts.sql','academic-terms.sql','student-day-closure.sql','manager-identity.sql','student-official-identity.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
 const officialIdentity=require('../server-development/student-official-identity.cjs').open(pool),identity=require('../server-development/manager-identity.cjs').open(pool);await officialIdentity.ready();
 const generation='2'.repeat(40),assets=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'955',HANI_CLEAN_GENERATION:generation,HANI_PILOT_DEPLOYED_AT:'2026-12-24T00:00:00Z'});
 server=serve(records,auth,assets,{cleanCutover:true,cleanGeneration:generation,allowInsecureDevelopment:true,academicTerms:terms,legacyStage:stage,managerIdentity:identity,officialIdentity,studentStore:students,staffLedger:require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),accountAdmin:require('../server-development/account-admin.cjs').open(pool),notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),ownerDashboard:{allowed:async a=>a.id.endsWith('-manager')}});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 chrome=await chromium.launch();safari=await webkit.launch();
 for(const [engine,opts,key]of[[chrome,{viewport:{width:1280,height:800}},'chromium'],[safari,{...devices['iPad Mini'],viewport:{width:1024,height:768}},'webkit-ipad']]){
  const school='student-ready-'+key,m={id:school+'-manager',role:'manager',school},guardian={id:school+'-parent',role:'parent',school};
  const teachers=[1,2,5,6].map(g=>({id:school+'-teacher-'+g,role:'teacher',school,g})),pupils=[1,2,5,6].flatMap(g=>(g<=2?[1,2]:[1]).map(n=>({id:school+'-student-'+g+'-'+n,role:'student',school,g})));
  for(const x of [m,guardian,...teachers,...pupils]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[x.id,x.school,x.role]);if(x.role!=='student')await auth.provision(x.id,'SyntheticReady1234');}
  await terms.save(m,{expectedAccount:m.id,reviewed:true,expectedRevision:0,academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'});const scope=await terms.resolve(m,{academicYear:'1448',semester:1});
  const initial=await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير الاختبار',year:'١٤٤٨',staff:teachers.map(t=>({id:'raw-'+t.g,name:'معلم الصف '+t.g,roles:['معلم']})),events:[],students:[],letters:[],meetings:[],duties:[]}});
  for(const t of teachers)await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'raw-'+t.g,t.id,m.id]);
  for(const [i,p]of pupils.entries())await students.profile(m,p.id,'طالب تجريبي '+i,p.g,'1');
  await pool.query('INSERT INTO hani_sign_parent_links(school,student,parent,approved_by) VALUES($1,$2,$3,$4)',[school,pupils[0].id,guardian.id,m.id]);
  const names=['الطابور','الأولى','الثانية','الثالثة','الفسحة','الرابعة','الخامسة','السادسة','السابعة'],time=i=>'07:'+String(i*5).padStart(2,'0');
  const periods=names.map((label,i)=>({slot:i+1,period:i===0||i===4?null:i<4?i:i-1,kind:i===0?'assembly':i===4?'break':'lesson',label,start:time(i),end:time(i+1)}));
  const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects:{SCI:{name:'علوم',short:'علوم',color:'#e4f0eb',ink:'#185c4d'}},grades:teachers.map(t=>({grade:t.g,label:'الصف '+t.g,lessons:Array.from({length:5},()=>[null,'SCI',null,null,null,null,null,null,null])})),assignments:teachers.map(t=>({grade:t.g,key:'SCI',account:t.id}))};
  const draft=await stage.saveTimetableReference(m,{expectedAccount:m.id,revision:initial.revision,reference});
  assert.equal((await stage.timetableReference(m,true)).approvedEffective,null);
  const ctx=await engine.newContext(opts);try{
   const token=await auth.issue(m.id);await ctx.addCookies([{name:'hani_session_manager',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();
   const actualHeaders={Authorization:'Bearer '+token,'x-hani-role':'manager','x-hani-academic-year':'1448','x-hani-semester':'1','x-hani-clean-client':'1','x-hani-clean-generation':generation,'content-type':'application/json'};
   await page.goto(origin+'/clean-v5/index.html?role=manager&view=student-attendance&date='+date);
   await page.getByText('6 طالب بانتظار تجهيز الكشف',{exact:true}).waitFor({timeout:30000});
   assert.equal(await page.locator('[data-student]').count(),6);assert.equal(await page.getByRole('button',{name:'إعادة محاولة تجهيز الكشف',exact:true}).isVisible(),true);
   assert.equal(await page.getByRole('button',{name:'مراجعة الجدول المعتمد',exact:true}).isVisible(),true);
   const missing=await students.list(m,date,scope);assert.ok(missing.every(x=>x.version===0&&x.state.readiness.code==='not-approved'));assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_student_days WHERE school=$1',[school])).rows[0].n,0);
   // Explicit genuine manager approval from another authorized request,
   // then the already-open attendance screen's existing synchronization
   // must materialize all six records automatically, without a fresh page.
   const published=await fetch(origin+'/api/signing/v5-timetable-reference/publish',{method:'POST',headers:actualHeaders,body:JSON.stringify({expectedAccount:m.id,revision:draft.revision,effective:date,sections:{'1':'1','2':'1','5':'1','6':'1'},activation:'confirmed-school-sections'})});assert.equal(published.status,200,await published.text());
   assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_class_timetable WHERE school=$1 AND weekday=0 AND effective<=$2",[school,date])).rows[0].n,4);
   await page.evaluate(()=>document.dispatchEvent(new CustomEvent('hani-clean-sync')));
   await page.locator('[data-student] [data-period="1"]').first().waitFor({timeout:30000});assert.equal(await page.locator('[data-student] [data-period="1"]').count(),6);
   const prepared=await students.list(m,date,scope);assert.ok(prepared.every(x=>x.version===1&&x.state.slots[0].status==='unrecorded'&&x.state.slots[0].teacher===teachers.find(t=>t.g===x.state.profile.grade).id));
   assert.equal(await page.getByRole('button',{name:'مراجعة الجدول المعتمد',exact:true}).count(),0);
   for(const t of teachers){const lessons=await students.lessons(t,date);assert.equal(lessons.length,1);assert.equal(lessons[0].grade,t.g);assert.equal(lessons[0].subject,'علوم');assert.ok(lessons[0].students.every(s=>pupils.some(p=>p.id===s.student&&p.g===t.g)));assert.equal(lessons[0].students.length,pupils.filter(p=>p.g===t.g).length);}
   await page.evaluate(()=>document.dispatchEvent(new CustomEvent('hani-clean-sync')));assert.deepEqual(await students.list(m,date,scope),prepared);
   const t=teachers[0],p=pupils[0],teacherToken=await auth.issue(t.id),teacherHeaders={...actualHeaders,Authorization:'Bearer '+teacherToken,'x-hani-role':'teacher'};
   const mark=await fetch(origin+'/api/signing/attendance/period-workflow',{method:'POST',headers:teacherHeaders,body:JSON.stringify({action:'mark',date,student:p.id,period:1,status:'absent',version:1})});assert.equal(mark.status,200,await mark.text());
   await page.evaluate(()=>document.dispatchEvent(new CustomEvent('hani-clean-sync')));await page.waitForFunction(id=>document.querySelector('[data-student="'+id+'"] [data-period="1"]')?.value==='absent',p.id);
   assert.equal((await students.read(m,p.id,date)).state.slots[0].status,'absent');assert.equal((await students.parentDay(guardian,date))[0].slots[0].status,'unrecorded');
   const mismatch={id:school+'-mismatch'};await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'student')",[mismatch.id,school]);await students.profile(m,mismatch.id,'طالب شعبة أخرى',1,'أ');
   await page.goto(origin+'/clean-v5/index.html?role=manager&view=student-attendance&date='+date);await page.getByRole('button',{name:'مراجعة شعب الطلاب',exact:true}).waitFor({timeout:30000});
   const unmatched=(await students.list(m,date,scope)).find(x=>x.state.student===mismatch.id);assert.equal(unmatched.version,0);assert.equal(unmatched.state.readiness.code,'section-mismatch');assert.deepEqual(unmatched.state.readiness.sections,['1']);
   const oldDay=(await students.list(m,'2026-12-20',scope)).find(x=>x.state.student===p.id);assert.equal(oldDay.state.readiness.code,'not-effective');assert.equal(oldDay.state.readiness.effective,date);
   await assert.rejects(students.prepare(m,'2026-12-26',scope),e=>[400,409].includes(e.status));assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_student_days WHERE school=$1 AND day='2026-12-26'",[school])).rows[0].n,0);
   await page.goto(origin+'/clean-v5/index.html?role=manager&view=student-attendance&date=2026-12-26');await page.getByText('اختر يوم دوام من الأحد إلى الخميس داخل الفصل الدراسي.',{exact:true}).waitFor();assert.equal(await page.locator('[data-student]').count(),0);
   // Defensive synthetic exact latest empty row: it must not resurrect an older
   // approved timetable or alter any already-recorded historical attendance.
   const past=await students.read(m,p.id,date),future='2027-01-03';
   await pool.query("INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,1,'1',0,$2,'[]'::jsonb,$3)",[school,future,m.id]);
   const futureState=await students.prepare(m,future,scope);assert.ok(futureState.missing.includes(p.id));assert.equal(futureState.created,4);
   const futureRows=await students.list(m,future,scope);const retired=futureRows.find(x=>x.state.student===p.id);assert.equal(retired.version,0);assert.equal(retired.state.readiness.code,'not-approved');assert.deepEqual(retired.state.slots,[]);
   assert.equal((await students.lessons(teachers[0],future)).length,0);assert.deepEqual(await students.read(m,p.id,date),past);
   console.log('HANI_STUDENT_SUNDAY_AUTO_READY_PASS',key);
  }finally{await ctx.close();}
 }
 }finally{await chrome?.close();await safari?.close();if(server){server.closeAllConnections?.();await new Promise(r=>server.close(r));}await pool.end();}
});