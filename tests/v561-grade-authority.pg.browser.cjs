'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),root=path.join(__dirname,'..'),date='2026-12-27';
test('Existing six numeric-section pupils, approved grade authority, history, scoped roles, grade-only roster UI',{timeout:240000},async()=>{
 assert.ok(['chromium','webkit-ipad'].includes(process.env.ENGINE));const db=new URL(process.env.HANI_DAY_SEAL_DB);assert.equal(db.pathname,'/hani_day_seal');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),records=require('../server-development/sequential-store.cjs').open(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true}),terms=require('../server-development/academic-terms.cjs').open(pool);let server,chrome,safari;
 try{
 for(const f of ['schema.sql','sessions.sql','account-login-name.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql','daily-device.sql','notification-receipts.sql','academic-terms.sql','student-day-closure.sql','manager-identity.sql','student-official-identity.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
 const officialIdentity=require('../server-development/student-official-identity.cjs').open(pool),identity=require('../server-development/manager-identity.cjs').open(pool);await officialIdentity.ready();
 const generation='2'.repeat(40),assets=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'955',HANI_CLEAN_GENERATION:generation,HANI_PILOT_DEPLOYED_AT:'2026-12-24T00:00:00Z'});
 server=serve(records,auth,assets,{cleanCutover:true,cleanGeneration:generation,allowInsecureDevelopment:true,academicTerms:terms,legacyStage:stage,managerIdentity:identity,officialIdentity,studentStore:students,staffLedger:require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),accountAdmin:require('../server-development/account-admin.cjs').open(pool),notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),ownerDashboard:{allowed:async a=>a.id.endsWith('-manager')}});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 chrome=await chromium.launch();safari=await webkit.launch();
 for(const [engine,opts,key]of[[chrome,{viewport:{width:1280,height:800}},'chromium'],[safari,{...devices['iPad Mini'],viewport:{width:1024,height:768}},'webkit-ipad']].filter(x=>x[2]===process.env.ENGINE)){
  const school='student-ready-'+key,m={id:school+'-manager',role:'manager',school},guardian={id:school+'-parent',role:'parent',school};
  const teachers=[1,2,5,6].map(g=>({id:school+'-teacher-'+g,role:'teacher',school,g})),pupils=[1,2,5,6].flatMap(g=>(g<=2?[1,2]:[1]).map(n=>({id:school+'-student-'+g+'-'+n,role:'student',school,g})));
  for(const x of [m,guardian,...teachers,...pupils]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[x.id,x.school,x.role]);if(x.role!=='student')await auth.provision(x.id,'SyntheticReady1234');}
  await terms.save(m,{expectedAccount:m.id,reviewed:true,expectedRevision:0,academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'});const scope=await terms.resolve(m,{academicYear:'1448',semester:1});
  const initial=await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير الاختبار',year:'١٤٤٨',staff:teachers.map(t=>({id:'raw-'+t.g,name:'معلم الصف '+t.g,roles:['معلم']})),events:[],students:[],letters:[],meetings:[],duties:[]}});
  for(const t of teachers)await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'raw-'+t.g,t.id,m.id]);
  for(const [i,p]of pupils.entries())await students.profile(m,p.id,'طالب تجريبي '+i,p.g,'أ');
  await pool.query('INSERT INTO hani_sign_parent_links(school,student,parent,approved_by) VALUES($1,$2,$3,$4)',[school,pupils[0].id,guardian.id,m.id]);
  const names=['الطابور','الأولى','الثانية','الثالثة','الفسحة','الرابعة','الخامسة','السادسة','السابعة'],time=i=>'07:'+String(i*5).padStart(2,'0');
  const periods=names.map((label,i)=>({slot:i+1,period:i===0||i===4?null:i<4?i:i-1,kind:i===0?'assembly':i===4?'break':'lesson',label,start:time(i),end:time(i+1)}));
  const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects:{SCI:{name:'علوم',short:'علوم',color:'#e4f0eb',ink:'#185c4d'}},grades:teachers.map(t=>({grade:t.g,label:'الصف '+t.g,lessons:Array.from({length:5},()=>[null,'SCI',null,null,null,null,null,null,null])})),assignments:teachers.map(t=>({grade:t.g,key:'SCI',account:t.id}))};
  const draft=await stage.saveTimetableReference(m,{expectedAccount:m.id,revision:initial.revision,reference});
  assert.equal((await stage.timetableReference(m,true)).approvedEffective,null);
  const ctx=await engine.newContext(opts);try{
   const token=await auth.issue(m.id);await ctx.addCookies([{name:'hani_session_manager',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();
   const actualHeaders={Authorization:'Bearer '+token,'x-hani-role':'manager','x-hani-academic-year':'1448','x-hani-semester':'1','x-hani-clean-client':'1','x-hani-clean-generation':generation,'content-type':'application/json'};
   const canonicalDate='2026-12-20';
   const published=await fetch(origin+'/api/signing/v5-timetable-reference/publish',{method:'POST',headers:actualHeaders,body:JSON.stringify({expectedAccount:m.id,revision:draft.revision,effective:canonicalDate,sections:{'1':'أ','2':'أ','5':'أ','6':'أ'},activation:'confirmed-school-sections'})});assert.equal(published.status,200,await published.text());
   const oldPrepared=await students.prepare(m,canonicalDate,scope);assert.equal(oldPrepared.created,6);
   const historicalPupil=pupils[0];
   await students.change(m,historicalPupil.id,canonicalDate,1,'day',{status:'absent'},scope);
   const versions=async day=>(await pool.query('SELECT student,version FROM hani_student_days WHERE school=$1 AND day=$2 ORDER BY student',[school,day])).rows.map(x=>[x.student,x.version]);
   const ink={version:1,strokes:[{width:.015,points:[[.1,.2],[.5,.5],[.85,.3]]}]};
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=87;c.height=83;const x=c.getContext('2d');x.strokeStyle='#24559a';x.lineWidth=4;x.strokeRect(5,5,77,73);return c.toDataURL('image/png').split(',')[1]});
   const seal=await identity.save(m,{expectedAccount:m.id,revision:0,signature:ink,stamp:{type:'image/png',data:png}});
   await students.dayArchiveAction(m,{action:'close',expectedAccount:m.id,expectedRevision:0,date:canonicalDate,versions:await versions(canonicalDate),ink,stampRevision:seal.revision},scope);
   await students.dayArchiveAction(m,{action:'send',expectedAccount:m.id,expectedRevision:1,date:canonicalDate,student:historicalPupil.id},scope);
   const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
   const historicalDigest=hash(await students.dayArchivePdf(m,canonicalDate,1)),beforeParent=await students.parentDayPdf(guardian,canonicalDate,historicalPupil.id),runPdf=(cmd,args,input,encoding)=>require('node:child_process').execFileSync(cmd,args,{input,...(encoding?{encoding}:{}),maxBuffer:16*1024*1024}),rasterHash=bytes=>hash(runPdf('pdftoppm',['-f','1','-l','1','-singlefile','-r','72','-png','-'],bytes)),historicalParentText=runPdf('pdftotext',['-','-'],beforeParent,'utf8'),historicalParentRaster=rasterHash(beforeParent);const parentImageList=runPdf('pdfimages',['-list','-'],beforeParent,'utf8').split('\n').slice(2).map(x=>x.trim().split(/\s+/).slice(0,9).join(' ')).join('\n');
   const oldState=await students.list(m,canonicalDate,scope);const historicalRows=(await pool.query('SELECT student,state,version FROM hani_student_days WHERE school=$1 AND day=$2 ORDER BY student',[school,canonicalDate])).rows;
   // Reproduce genuine persisted legacy roster mismatch without republishing.
   // Direct fixture change simulates older V5 behavior, not application behavior.
   await pool.query("UPDATE hani_student_profiles SET section='1' WHERE school=$1",[school]);
   const oldRows=(await pool.query('SELECT student,grade,section FROM hani_student_profiles WHERE school=$1 ORDER BY student',[school])).rows;
   assert.deepEqual(oldRows.map(x=>x.student).sort(),pupils.map(x=>x.id).sort());assert.ok(oldRows.every(x=>x.section==='1'));
   assert.equal((await pool.query("SELECT count(*)::int n FROM hani_class_timetable WHERE school=$1 AND section='أ'",[school])).rows[0].n,20);
   await page.goto(origin+'/clean-v5/index.html?role=manager&view=student-attendance&date='+date);
   await page.getByText('6 طالب بانتظار تجهيز الكشف',{exact:true}).waitFor({timeout:30000});
   assert.equal(await page.locator('[data-student]').count(),6);
   assert.equal(await page.getByRole('button',{name:'مراجعة شعب الطلاب',exact:true}).isVisible(),true);
   assert.ok((await students.list(m,date,scope)).every(x=>x.version===0&&x.state.readiness.code==='section-mismatch'));
   assert.equal((await pool.query("SELECT count(*)::int n FROM hani_student_days WHERE school=$1 AND day=$2",[school,date])).rows[0].n,0);
   const catalog=await fetch(origin+'/api/signing/clean-documents/catalog?date='+date,{headers:actualHeaders});assert.equal(catalog.status,200,await catalog.clone().text());const c=await catalog.json();assert.ok(c.weeklyReadiness.every(x=>x.reason==='no-matching-students'));assert.ok(c.students.every(x=>x.section==='1'));
   for(const t of teachers){const own=c.assignments.filter(x=>x.account===t.id);assert.equal(own.length,1);assert.equal(own[0].grade,t.g);assert.equal(own[0].subject,'علوم');assert.equal(own[0].section,'أ');}
   assert.deepEqual(await students.list(m,canonicalDate,scope),oldState);
   console.log('V560_REAL_MISMATCH_REPRODUCED',key);
   // Explicit school-scoped grade-only normalization is the same controlled
   // operation called by production startup, not a new user-facing action.
   const gradeAuthority=require('../server-development/school-grade-authority.cjs');
   const result=await gradeAuthority.normalize(pool,school,date);assert.equal(result.before.mismatches,6);assert.equal(result.updated,6);assert.equal(result.after.mismatches,0);assert.equal(result.after.activePupils,6);console.log('GRADE_AUTHORITY_AGGREGATE',JSON.stringify(result));gradeAuthority.configure(school);
   const normalized=(await pool.query('SELECT student,grade,section FROM hani_student_profiles WHERE school=$1 ORDER BY student',[school])).rows;
   assert.deepEqual(normalized.map(x=>x.student),oldRows.map(x=>x.student));assert.ok(normalized.every(x=>x.section==='أ'));assert.deepEqual(await students.list(m,canonicalDate,scope),oldState);
   assert.equal((await pool.query("SELECT count(*)::int n FROM hani_class_timetable WHERE school=$1 AND section='أ'",[school])).rows[0].n,20);
   assert.equal((await pool.query("SELECT count(*)::int n FROM hani_class_timetable WHERE school=$1 AND section='1'",[school])).rows[0].n,0);
   assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_parent_links WHERE school=$1 AND parent=$2 AND student=$3',[school,guardian.id,pupils[0].id])).rows[0].n,1);
   await page.reload();
   await page.locator('[data-student] [data-period="1"]').first().waitFor({timeout:30000});
   assert.equal(await page.locator('[data-student] [data-period="1"]').count(),6);
   assert.equal(await page.getByRole('button',{name:'مراجعة شعب الطلاب',exact:true}).count(),0);
   const current=await students.list(m,date,scope);assert.ok(current.every(x=>x.version===1&&x.state.profile.section==='أ'));
   const currentCatalog=await fetch(origin+'/api/signing/clean-documents/catalog?date='+date,{headers:actualHeaders});assert.equal(currentCatalog.status,200,await currentCatalog.clone().text());const ready=await currentCatalog.json();assert.ok(ready.weeklyReadiness.every(x=>x.reason==='ready'));
   for(const t of teachers){const own=ready.assignments.filter(x=>x.account===t.id);assert.equal(own.length,1);assert.equal(own[0].grade,t.g);assert.equal(own[0].subject,'علوم');assert.deepEqual(ready.students.filter(x=>own.some(y=>y.grade===x.grade&&y.section===x.section)).map(x=>x.id).sort(),pupils.filter(p=>p.g===t.g).map(p=>p.id).sort());const lessons=await students.lessons(t,date);assert.equal(lessons.length,1);assert.equal(lessons[0].grade,t.g);assert.equal(lessons[0].subject,'علوم');assert.deepEqual(lessons[0].students.map(x=>x.student).sort(),pupils.filter(p=>p.g===t.g).map(p=>p.id).sort());}
   // Actual weekly editor must populate without visiting timetable setup.
   await page.goto(origin+'/clean-v5/index.html?role=manager&view=weekly&new=1&date='+date);
   const weeklyTeacher=page.getByRole('combobox',{name:'المعلم',exact:true}),weeklyStudent=page.getByRole('combobox',{name:'الطالب',exact:true}),weeklySubject=page.getByRole('combobox',{name:'المادة',exact:true});
   await weeklyTeacher.waitFor({timeout:30000});await weeklyTeacher.selectOption(teachers[0].id);
   await page.waitForFunction(id=>Array.from(document.querySelector('select[aria-label="الطالب"]').options).some(x=>x.value===id),pupils[0].id);
   assert.equal(await weeklyStudent.locator('option').count(),3);await weeklyStudent.selectOption(pupils[0].id);await page.waitForFunction(()=>document.querySelector('select[aria-label="المادة"]').value==='علوم');assert.equal(await weeklySubject.locator('option').count(),2);console.log('GRADE_AUTHORITY_WEEKLY_UI_PASS',key);
   assert.equal(await page.getByText('الشعبة',{exact:true}).count(),0);
   const teacher=teachers[0], pupil=pupils[0], other=pupils.find(p=>p.g===6);
   const teacherToken=await auth.issue(teacher.id),teacherHeaders={...actualHeaders,Authorization:'Bearer '+teacherToken,'x-hani-role':'teacher'};
   const body={action:'mark',date,student:pupil.id,period:1,status:'absent',version:1};
   const wrong=await fetch(origin+'/api/signing/attendance/period-workflow',{method:'POST',headers:teacherHeaders,body:JSON.stringify({...body,student:other.id})});assert.ok([403,404].includes(wrong.status),await wrong.text());
   // Use teacher's own authenticated browser session, actual class UI action.
   const tc=await engine.newContext(opts);try{await tc.addCookies([{name:'hani_session_teacher',value:teacherToken,url:origin,httpOnly:true,sameSite:'Strict'}]);const tp=await tc.newPage();
   await tp.goto(origin+'/clean-v5/index.html?role=teacher&view=home');await tp.getByText('حصصي ومتابعة الطلاب',{exact:true}).waitFor({timeout:30000});
   await tp.goto(origin+'/clean-v5/index.html?role=teacher&view=class-followup&date='+date+'&grade=1&section='+encodeURIComponent('أ')+'&period=1');
   const card=tp.locator('section.school-panel').filter({has:tp.getByRole('heading',{name:'طالب تجريبي 0',exact:true})});await card.waitFor({timeout:30000});assert.equal(await tp.locator('.school-followup-grid > section').count(),2);assert.equal(await tp.getByText('الصف 1',{exact:true}).count(),1);
   await card.getByRole('combobox',{name:'الحضور',exact:true}).selectOption('absent');
   const sent=tp.waitForResponse(r=>r.url().endsWith('/attendance/period-workflow')&&r.request().method()==='POST');await card.getByRole('button',{name:'حفظ وإرسال للمدير',exact:true}).click();const mark=await sent;assert.equal(mark.status(),200,await mark.text());
   await card.getByText('تم حفظ المتابعة وإرسالها للمدير',{exact:true}).waitFor();console.log('GRADE_AUTHORITY_TEACHER_UI_PASS',key);}finally{await tc.close();}
   await page.goto(origin+'/clean-v5/index.html?role=manager&view=student-attendance&date='+date);
   await page.evaluate(()=>document.dispatchEvent(new CustomEvent('hani-clean-sync')));await page.waitForFunction(id=>document.querySelector('[data-student="'+id+'"] [data-period="1"]')?.value==='absent',pupil.id);
   const parent=await students.parentDay(guardian,date);assert.deepEqual(parent.map(x=>x.student),[pupil.id]);assert.equal(parent[0].slots[0].status,'unrecorded');
   const pc=await engine.newContext(opts);try{const parentToken=await auth.issue(guardian.id);await pc.addCookies([{name:'hani_session_parent',value:parentToken,url:origin,httpOnly:true,sameSite:'Strict'}]);const pp=await pc.newPage();await pp.goto(origin+'/clean-v5/index.html?role=parent&view=home');await pp.getByText('سجلات الطالب',{exact:true}).waitFor({timeout:30000});await pp.goto(origin+'/clean-v5/index.html?role=parent&view=parent-records&date='+date);await pp.locator('[data-student="'+pupil.id+'"]').waitFor({timeout:30000});assert.equal(await pp.locator('[data-student]').count(),1);assert.equal(await pp.locator('[data-student="'+pupil.id+'"] > small').textContent(),'الصف 1');assert.equal(await pp.getByText('طالب تجريبي 5',{exact:true}).count(),0);assert.equal(await pp.getByText('إفادة عن غياب اليوم',{exact:true}).count(),0);console.log('GRADE_AUTHORITY_PARENT_UI_PASS',key);}finally{await pc.close();}
   const sup={id:'supervisor-shared-'+require('node:crypto').createHash('sha256').update(school).digest('hex').slice(0,24),role:'supervisor',school};await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[sup.id,school,sup.role]);await auth.provision(sup.id,'SyntheticReady1234');
   const directory=await stage.timetableReference(sup,false);assert.equal(directory.approvedEffective,canonicalDate);assert.equal(directory.reference.grades.length,4);assert.equal(directory.draftPending,false);
   const supervisorToken=await auth.issue(sup.id),supervisorHeaders={...actualHeaders,Authorization:'Bearer '+supervisorToken,'x-hani-role':'supervisor'};
   const forbidden=await fetch(origin+'/api/signing/attendance/daily.pdf?date='+date,{headers:supervisorHeaders});assert.ok([403,404].includes(forbidden.status),await forbidden.text());
   const sc=await engine.newContext(opts);try{await sc.addCookies([{name:'hani_session_supervisor',value:supervisorToken,url:origin,httpOnly:true,sameSite:'Strict'}]);const sp=await sc.newPage();await sp.goto(origin+'/clean-v5/index.html?role=supervisor&view=timetable');await sp.getByRole('heading',{name:'الجدول المدرسي',exact:true}).waitFor({timeout:30000});await sp.locator('table').first().waitFor({timeout:30000});assert.equal(await sp.getByText('اعتماد الجدول',{exact:true}).count(),0);assert.equal(await sp.getByText('طالب تجريبي 0',{exact:true}).count(),0);console.log('GRADE_AUTHORITY_SUPERVISOR_UI_PASS',key);}finally{await sc.close();}
   await page.goto(origin+'/clean-v5/index.html?role=manager&view=student-profile&id='+encodeURIComponent(pupil.id));await page.getByText('بيانات الطالب',{exact:true}).waitFor();
   assert.equal(await page.getByText('الشعبة',{exact:true}).count(),0);
   // Existing edit and a new student both save directly to roster; no section input.
   assert.equal(await page.getByRole('textbox',{name:'الشعبة',exact:true}).count(),0);
   await page.getByRole('button',{name:'حفظ الطالب',exact:true}).click();await page.getByRole('heading',{name:'الطلاب وأولياء أمورهم',exact:true}).waitFor({timeout:30000});
   await page.getByRole('button',{name:'إضافة طالب',exact:true}).click();await page.getByRole('heading',{name:'إضافة طالب',exact:true}).waitFor({timeout:30000});assert.equal(await page.getByRole('textbox',{name:'الشعبة',exact:true}).count(),0);
   await page.getByRole('textbox',{name:'الاسم',exact:true}).fill('طالب جديد تجريبي');await page.getByRole('combobox',{name:'الصف',exact:true}).selectOption('1');await page.getByRole('button',{name:'حفظ الطالب',exact:true}).click();await page.getByRole('heading',{name:'الطلاب وأولياء أمورهم',exact:true}).waitFor({timeout:30000});const added=(await pool.query("SELECT student,grade,section FROM hani_student_profiles WHERE school=$1 AND name='طالب جديد تجريبي'",[school])).rows;assert.equal(added.length,1);assert.equal(added[0].section,'أ');
   assert.deepEqual((await pool.query('SELECT student,state,version FROM hani_student_days WHERE school=$1 AND day=$2 ORDER BY student',[school,canonicalDate])).rows,historicalRows);
   assert.equal(hash(await students.dayArchivePdf(m,canonicalDate,1)),historicalDigest);const afterParent=await students.parentDayPdf(guardian,canonicalDate,historicalPupil.id);assert.equal(rasterHash(afterParent),historicalParentRaster);assert.equal(require('node:child_process').execFileSync('pdftotext',['-','-'],{input:afterParent,encoding:'utf8'}),historicalParentText);assert.equal(require('node:child_process').execFileSync('pdfimages',['-list','-'],{input:afterParent,encoding:'utf8'}).split('\n').slice(2).map(x=>x.trim().split(/\s+/).slice(0,9).join(' ')).join('\n'),parentImageList);
   // A genuinely ambiguous school must not be forced into one class.
   const ambiguous=school+'-ambiguous',am=ambiguous+'-manager',ap=ambiguous+'-student';
   for(const [id,role] of [[am,'manager'],[ap,'student']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,ambiguous,role]);
   await students.profile({id:am,role:'manager',school:ambiguous},ap,'طالب مدرسة أخرى',1,'1');
   const pslots=[{period:1,start:420,end:455,subject:'علوم',teacher:am}];for(const section of ['أ','ب'])await pool.query('INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,1,$2,0,$3,$4::jsonb,$5)',[ambiguous,section,canonicalDate,JSON.stringify(pslots),am]);
   await assert.rejects(gradeAuthority.normalize(pool,ambiguous,date));assert.equal((await pool.query('SELECT section FROM hani_student_profiles WHERE student=$1',[ap])).rows[0].section,'1');
   console.log('V561_EXISTING_GRADE_AUTHORITY_LOGIN_ROSTER_PRESERVED_PASS',key);

  }finally{await ctx.close();}
 }
 }finally{await chrome?.close();await safari?.close();if(server){server.closeAllConnections?.();await new Promise(r=>server.close(r));}await pool.end();}
});
