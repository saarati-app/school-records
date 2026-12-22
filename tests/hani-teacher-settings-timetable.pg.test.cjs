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
  const legacy=legacyOpen(pool),auth=sessions(pool),record=recordOpen(pool);
  const raw=originalV5Assets(path.join(root,'v5-original')),assets={...raw,'/hani-v5-timetable.html':{type:'text/html; charset=utf-8',body:fs.readFileSync(path.join(root,'hani-v5-timetable.html'))}};
  server=serve(record,auth,assets,{legacyStage:legacy,ownerDashboard:{allowed:async a=>a?.id===m},ownerProtectedAssets:new Set(Object.keys(raw)),allowInsecureDevelopment:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port;
  const token=await auth.issue(m),restrictedToken=await auth.issue(restricted);
  const call=(t,p,body)=>fetch(url+'/api/signing/'+p,{method:body?'POST':'GET',headers:{authorization:'Bearer '+t,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');let n=0;
  const periods=Array.from({length:9},(_,i)=>{const kind=i===0?'assembly':i===4?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++n:null,label:kind,start:fmt(390+i*30),end:fmt(390+(i+1)*30)};});
  const lessons=key=>Array.from({length:5},()=>[null,key,null,null,null,null,null,null,null]);
  const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects:{A:{name:'رياضيات',short:'رياضيات',color:'#123',ink:'#fff'},B:{name:'علوم',short:'علوم',color:'#abc',ink:'#000'},C:{name:'لغتي',short:'لغتي',color:'#faa',ink:'#111'}},grades:[{grade:1,label:'أول',lessons:lessons('A')},{grade:5,label:'خامس',lessons:lessons('B')},{grade:6,label:'سادس',lessons:lessons('C')}],assignments:[{account:other,grade:5,key:'B'}]};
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
  await owner.getByRole('button',{name:'إنشاء حساب مركزي جديد وربطه'}).click();
  await owner.getByRole('button',{name:'تعديل المواد والصفوف وجدول هذا المعلم'}).waitFor();
  const links=await (await call(token,'legacy-stage/bindings')).json(),bound=links.bindings.find(x=>x.source===source&&x.active);
  assert.ok(bound);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_credentials WHERE account=$1',[bound.target])).rows[0].n,1);
  const profile=(await pool.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[school])).rows[0].payload;
  assert.deepEqual(profile.staff,[existing,{id:source,name:'معلم تجريبي جديد'}]);assert.deepEqual(profile.v5TimetableReference.assignments,reference.assignments);
  const teacherToken=await auth.issue(bound.target),teacherContext=await browser.newContext({...devices['iPhone 13']});await teacherContext.addCookies([{name:'hani_session',value:teacherToken,url,httpOnly:true}]);const teacher=await teacherContext.newPage();
  await teacher.goto(url+'/hani-v5-timetable.html');await teacher.getByRole('button',{name:'تحديث الجدول'}).waitFor();
  const emptyDraft=await (await call(teacherToken,'v5-timetable-reference')).json();assert.equal(emptyDraft.draftPending,true);assert.deepEqual(emptyDraft.reference.assignments,[]);assert.deepEqual(emptyDraft.reference.subjects,{});
  await owner.getByRole('button',{name:'تعديل المواد والصفوف وجدول هذا المعلم'}).click();
  await owner.waitForURL(/hani-v5-timetable\.html\?sourceStaff=/);await owner.locator('#teacherSelect').waitFor();assert.equal(await owner.locator('#teacherSelect').isDisabled(),true);
  await owner.locator('#teacherGrade').selectOption('1');await owner.locator('#teacherSubject').selectOption('A');
  await owner.locator('#addAssignment').click();await owner.locator('#persistStatus').filter({hasText:'حُفظت المسودة'}).waitFor();
  await teacher.getByRole('button',{name:'تحديث الجدول'}).click();await teacher.locator('#view').getByText('رياضيات',{exact:true}).first().waitFor();
  const scoped=await (await call(teacherToken,'v5-timetable-reference')).json();assert.equal(scoped.draftPending,true);assert.equal(scoped.approvedReference,null);assert.equal(scoped.approvedEffective,null);assert.deepEqual(scoped.reference.assignments,[{account:bound.target,grade:1,key:'A'}]);assert.deepEqual(Object.keys(scoped.reference.subjects),['A']);assert.deepEqual(scoped.accounts.map(x=>x.id),[bound.target]);assert.ok(!JSON.stringify(scoped).includes(other));assert.ok(!JSON.stringify(scoped).includes('علوم'));assert.ok(!JSON.stringify(scoped).includes('لغتي'));
  assert.match(await teacher.locator('#persistStatus').textContent(),/غير معتمد للحضور والانتظار/);
  assert.equal((await pool.query('SELECT count(*)::int n FROM hani_class_timetable WHERE school=$1',[school])).rows[0].n,0,'draft is not canonical attendance/waiting');
  assert.equal(await owner.locator('#backRaw').isVisible(),false);const rawBack=await owner.locator('#backRaw').getAttribute('href');assert.ok(rawBack.includes('staffSettings='));await owner.goto(new URL(rawBack,url).href);await owner.waitForURL(/v5-original\/index\.html/);await owner.getByRole('button',{name:'تعديل المواد والصفوف وجدول هذا المعلم'}).waitFor();
  const artifacts=process.env.HANI_TEACHER_SETTINGS_ARTIFACTS;
  if(artifacts){fs.mkdirSync(artifacts,{recursive:true});await owner.screenshot({path:path.join(artifacts,'synthetic-teacher-settings.png'),fullPage:true});}
  await owner.goto(url+'/hani-v5-timetable.html');await owner.locator('#view .all-table tbody tr').first().waitFor();assert.match(await owner.locator('[data-mode="classesAll"]').getAttribute('class'),/active/);assert.equal(await owner.locator('#legend').isVisible(),false);assert.ok((await owner.locator('#view tbody').innerText()).includes('رياضيات'));assert.equal(await owner.locator('#teacherSelect').count(),0);await owner.locator('[data-mode="teachersAll"]').click();await owner.locator('#view .teacher-cell').first().waitFor();assert.equal(await owner.locator('#view tbody tr').count(),2);assert.match(await owner.locator('#view tbody').innerText(),/معلم تجريبي جديد/);assert.match(await owner.locator('#view tbody').innerText(),/معلم تجريبي موجود/);assert.doesNotMatch(await owner.locator('#view tbody').innerText(),/synthetic-owner|synthetic-non-owner/);const fit=await owner.locator('#view').evaluate(v=>({width:v.clientWidth,tableWidth:v.querySelector('table').getBoundingClientRect().width,tableHeight:v.querySelector('table').getBoundingClientRect().height,height:v.clientHeight}));assert.ok(Math.abs(fit.width-fit.tableWidth)<=2,JSON.stringify(fit));assert.ok(fit.tableHeight<=fit.height+2,JSON.stringify(fit));
  const shades=new Set();for(const cell of await owner.locator('#view .teacher-cell').all()){const style=await cell.getAttribute('style');if(style?.includes('background:'))shades.add(style);}assert.equal(shades.size,2,'assigned teachers have different unified teacher colors');
  if(artifacts){await owner.screenshot({path:path.join(artifacts,'synthetic-unified-teacher-colors.png'),fullPage:true});await teacher.screenshot({path:path.join(artifacts,'synthetic-teacher-draft.png'),fullPage:true});}
  console.log('TEACHER_SETTINGS_PG_HTTP_BROWSER_DRAFT_SCOPE_AND_COLOR_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
