'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),fs=require('node:fs'),path=require('node:path'),{webkit,devices}=require('playwright');
const {open:legacyOpen}=require('../server-development/legacy-stage.cjs'),{open:recordOpen}=require('../server-development/sequential-store.cjs'),{sessions,serve}=require('../server-development/sequential-http.cjs'),{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
const root=path.resolve(__dirname,'..');
test('actual PG and owner HTTP registration: exact raw teacher settings, new own draft, separate canonical week, unified colors', {timeout:90000}, async()=>{
 const urlDB=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(urlDB.hostname)&&urlDB.pathname==='/hani_test'&&urlDB.username==='hani_test');
 const pool=new Pool({connectionString:urlDB.href}),school='synthetic-teacher-settings',m='synthetic-owner',restricted='synthetic-non-owner',other='synthetic-existing-teacher';let source;
 let browser,server;
 try{
  for(const [id,role] of [[m,'manager'],[restricted,'manager'],[other,'teacher']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,school,role]);
  const legacy=legacyOpen(pool),auth=sessions(pool),record=recordOpen(pool),student=require('../server-development/student-store.cjs').open(pool),staff=require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true});
  const raw=originalV5Assets(path.join(root,'v5-original')),assets={...raw,'/hani-v5-timetable.html':{type:'text/html; charset=utf-8',body:fs.readFileSync(path.join(root,'hani-v5-timetable.html'))}};
  server=serve(record,auth,assets,{legacyStage:legacy,studentStore:student,staffLedger:staff,loginNames:true,ownerDashboard:{allowed:async a=>a?.id===m},ownerProtectedAssets:new Set(Object.keys(raw)),allowInsecureDevelopment:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port;
  const token=await auth.issue(m),restrictedToken=await auth.issue(restricted);
  const call=(t,p,body)=>fetch(url+'/api/signing/'+p,{method:body?'POST':'GET',headers:{authorization:'Bearer '+t,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');let n=0;
  const periods=Array.from({length:9},(_,i)=>{const kind=i===0?'assembly':i===4?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++n:null,label:kind,start:fmt(390+i*30),end:fmt(390+(i+1)*30)};});
  const lessons=key=>Array.from({length:5},()=>[null,key,null,null,null,null,null,null,null]);
  const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects:{A:{name:'رياضيات',short:'رياضيات',color:'#123',ink:'#fff'},B:{name:'علوم',short:'علوم',color:'#abc',ink:'#000'},C:{name:'لغتي',short:'لغتي',color:'#faa',ink:'#111'}},grades:[{grade:1,label:'أول',lessons:lessons('B')},{grade:2,label:'ثاني',lessons:lessons('B')},{grade:5,label:'خامس',lessons:lessons('B')},{grade:6,label:'سادس',lessons:lessons('B')},{grade:3,label:'ثالث',lessons:lessons('A')}],assignments:[{account:other,grade:3,key:'A'}]};
  const start=await call(token,'v5-timetable-reference',{expectedAccount:m,revision:0,reference});assert.equal(start.status,200);
  // Existing teaching accounts are visible only after a real staff-profile binding.
  const existing={id:'linked-existing-staff',name:'معلم تجريبي موجود'};
  await pool.query("UPDATE hani_legacy_stage SET payload=jsonb_set(payload,'{staff}',$2::jsonb) WHERE school=$1",[school,JSON.stringify([existing])]);
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,existing.id,other,m]);
  const forbidden=await call(restrictedToken,'legacy-stage/bindings',{expectedAccount:restricted,revision:1,source:'forbidden',profileName:'معلم غير مصرح',generate:true});assert.equal(forbidden.status,403);
  browser=await webkit.launch();const context=await browser.newContext({...devices['iPad Mini']});await context.addCookies([{name:'hani_session',value:token,url,httpOnly:true}]);const owner=await context.newPage();
  await owner.goto(url+'/api/signing/v5-original/index.html');
  await owner.locator('button[aria-label="الإعدادات"]').click();
  await owner.locator('#app [data-go="staff"]').click();
  await owner.locator('#app [data-act="newStaff"]').click();
  await owner.locator('#editor input[name="name"]').fill('معلم تجريبي جديد');
  await owner.locator('#editor button[type="submit"]').click();
  const newStaff=owner.locator('#app [data-act="staffEdit"]').filter({hasText:'معلم تجريبي جديد'});
  await newStaff.waitFor();source=await newStaff.getAttribute('data-id');assert.ok(source);
  await newStaff.click();
  await owner.getByLabel('اسم المستخدم للحساب الجديد').fill('fixture-science');await owner.getByLabel('كلمة المرور للحساب الجديد').fill('58310497');const creation=owner.waitForResponse(r=>r.url().endsWith('/api/signing/legacy-stage/bindings')&&r.request().method()==='POST');await owner.getByRole('button',{name:'إنشاء الحساب وربطه بالمعلم'}).click();const created=await creation;assert.equal(created.status(),200,await created.text());
  await owner.getByRole('button',{name:'تعديل المواد والصفوف وجدول هذا المعلم'}).waitFor();
  const links=await (await call(token,'legacy-stage/bindings')).json(),bound=links.bindings.find(x=>x.source===source&&x.active);
  assert.ok(bound);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_credentials WHERE account=$1',[bound.target])).rows[0].n,1);
  const profile=(await pool.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[school])).rows[0].payload;
  assert.deepEqual(profile.staff.map(x=>[x.id,x.name]),[[existing.id,existing.name],[source,'معلم تجريبي جديد']]);assert.deepEqual(profile.v5TimetableReference.assignments,reference.assignments);
  const teacherToken=await auth.issue(bound.target),teacherContext=await browser.newContext({...devices['iPhone 13']});await teacherContext.addCookies([{name:'hani_session',value:teacherToken,url,httpOnly:true}]);const teacher=await teacherContext.newPage();
  await teacher.goto(url+'/hani-v5-timetable.html');await teacher.getByRole('button',{name:'تحديث الجدول'}).waitFor();
  const emptyDraft=await (await call(teacherToken,'v5-timetable-reference')).json();assert.equal(emptyDraft.draftPending,true);assert.deepEqual(emptyDraft.reference.assignments,[]);assert.deepEqual(emptyDraft.reference.subjects,{});
  // Existing saved legacy matrix is prefilled through exact immutable binding,
  // without touching the central classes grid or other teacher's assignments.
  const prior=(await legacy.read({id:m}));const legacyPayload={...prior.payload,year:'1448',sem12:1,schedule20:{'1448|1':{assign:{[source]:{'علوم':[1,2,5,6]}}}}};await legacy.write({id:m},{expectedAccount:m,revision:prior.revision,payload:legacyPayload});
  await owner.getByRole('button',{name:'تعديل المواد والصفوف وجدول هذا المعلم'}).click();
  await owner.waitForURL(/hani-v5-timetable\.html\?sourceStaff=/);await owner.locator('#assignmentMatrix').waitFor();
  assert.equal(await owner.locator('#assignmentMatrix input:checked').count(),4);assert.equal(await owner.locator('#assignmentMatrix input[data-assignment-subject="B"]:checked').count(),4);
  await owner.locator('#saveTeacherMatrix').click();await owner.locator('#persistStatus').filter({hasText:'تم حفظ توزيع المعلم'}).waitFor();
  await teacher.getByRole('button',{name:'تحديث الجدول'}).click();await teacher.locator('#view').getByText('علوم',{exact:true}).first().waitFor();
  const scoped=await (await call(teacherToken,'v5-timetable-reference')).json();assert.equal(scoped.draftPending,true);assert.equal(scoped.approvedReference,null);assert.equal(scoped.approvedEffective,null);assert.deepEqual(scoped.reference.assignments.map(a=>[a.account,a.grade,a.key]).sort(),[1,2,5,6].map(g=>[bound.target,g,'B']).sort());assert.deepEqual(Object.keys(scoped.reference.subjects),['B']);assert.deepEqual(scoped.accounts.map(x=>x.id),[bound.target]);assert.ok(!JSON.stringify(scoped).includes(other));assert.ok(!JSON.stringify(scoped).includes('رياضيات'));assert.ok(!JSON.stringify(scoped).includes('لغتي'));
  assert.match(await teacher.locator('#persistStatus').textContent(),/غير معتمد للحضور والانتظار/);
  assert.equal((await pool.query('SELECT count(*)::int n FROM hani_class_timetable WHERE school=$1',[school])).rows[0].n,0,'draft is not canonical attendance/waiting');
  assert.equal(await owner.locator('#backRaw').isVisible(),false);const rawBack=await owner.locator('#backRaw').getAttribute('href');assert.ok(rawBack.includes('staffSettings='));await owner.goto(new URL(rawBack,url).href);await owner.waitForURL(/v5-original\/index\.html/);await owner.getByRole('button',{name:'تعديل المواد والصفوف وجدول هذا المعلم'}).waitFor();
  const artifacts=process.env.HANI_TEACHER_SETTINGS_ARTIFACTS;
  if(artifacts){fs.mkdirSync(artifacts,{recursive:true});await owner.screenshot({path:path.join(artifacts,'synthetic-teacher-settings.png'),fullPage:true});}
  await owner.goto(url+'/hani-v5-timetable.html');await owner.locator('#view .all-table tbody tr').first().waitFor();assert.match(await owner.locator('[data-mode="classesAll"]').getAttribute('class'),/active/);assert.equal(await owner.locator('#legend').isVisible(),false);assert.ok((await owner.locator('#view tbody').innerText()).includes('رياضيات'));assert.equal(await owner.locator('#teacherSelect').count(),0);assert.equal(await owner.locator('#importBox').isVisible(),false);assert.equal(await owner.locator('#publishPanel').isVisible(),false);assert.equal(await owner.locator('#saveTeacherMatrix').count(),0);await owner.locator('[data-mode="teachersAll"]').click();await owner.locator('#view .teacher-cell').first().waitFor();assert.equal(await owner.locator('#view tbody tr').count(),2);assert.match(await owner.locator('#view tbody').innerText(),/معلم تجريبي جديد/);assert.match(await owner.locator('#view tbody').innerText(),/معلم تجريبي موجود/);assert.doesNotMatch(await owner.locator('#view tbody').innerText(),/synthetic-owner|synthetic-non-owner/);const fit=await owner.locator('#view').evaluate(v=>({width:v.clientWidth,tableWidth:v.querySelector('table').getBoundingClientRect().width,tableHeight:v.querySelector('table').getBoundingClientRect().height,height:v.clientHeight}));assert.ok(Math.abs(fit.width-fit.tableWidth)<=2,JSON.stringify(fit));assert.ok(fit.tableHeight<=fit.height+2,JSON.stringify(fit));
  const shades=new Set();for(const cell of await owner.locator('#view .teacher-cell').all()){const style=await cell.getAttribute('style');if(style?.includes('background:'))shades.add(style);}assert.equal(shades.size,2,'assigned teachers have different unified teacher colors');
  if(artifacts){await owner.screenshot({path:path.join(artifacts,'synthetic-unified-teacher-colors.png'),fullPage:true});await teacher.screenshot({path:path.join(artifacts,'synthetic-teacher-draft.png'),fullPage:true});}
  // One explicit complete-week approval bridges the same exact draft to
  // attendance and waiting. No canonical records existed for the draft.
  const beforePublish=await (await call(token,'v5-timetable-reference')).json(),effective='2027-02-07',sections={1:'أ',2:'أ',3:'أ',5:'أ',6:'أ'};
  for(const g of [1,2,3,5,6]){const id='science-fixture-student-'+g;await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,school,'student']);await student.profile({id:m},id,'Synthetic pupil '+g,g,'أ');}
  const published=await call(token,'v5-timetable-reference/publish',{expectedAccount:m,revision:beforePublish.revision,sections,effective});assert.equal(published.status,200);
  const canonical=await pool.query('SELECT grade,periods FROM hani_class_timetable WHERE school=$1 AND weekday=0 ORDER BY grade',[school]);assert.equal(canonical.rows.length,5);assert.deepEqual(canonical.rows.filter(r=>r.periods[0].teacher===bound.target).map(r=>r.grade),[1,2,5,6]);
  const absence=await call(token,'staff-ledger/batch-absence',{createDrafts:true,events:[{key:'science-profile-waiting-test',teacher:bound.target,kind:'absence',from:effective,to:effective,note:'Synthetic absence'}]});const result=await absence.json();assert.equal(absence.status,200,JSON.stringify(result));assert.equal(result.results.length,1);const report=await student.waitingReport({id:m},effective),jobs=Array.isArray(report)?report:report.jobs??report.rows;assert.ok(Array.isArray(jobs));assert.ok(jobs.length>=1);assert.deepEqual([...new Set(jobs.filter(x=>x.original===bound.target).flatMap(x=>x.classes?.map(g=>g.grade)||[x.grade]))].sort((a,b)=>a-b),[1,2,5,6]);assert.ok(jobs.filter(x=>x.original===bound.target).every(x=>x.cover!==bound.target));
  console.log('HANI_CANONICAL_PROFILE_SCIENCE_FOUR_GRADES_WAITING_PASS');
  console.log('TEACHER_SETTINGS_PG_HTTP_BROWSER_DRAFT_SCOPE_AND_COLOR_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
