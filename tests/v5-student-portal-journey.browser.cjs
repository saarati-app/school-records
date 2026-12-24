'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg'),{webkit}=require('playwright'),{serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/sequential-store.cjs'),student=require('../server-development/student-store.cjs'),inbox=require('../server-development/notification-inbox.cjs');
test('actual three-portal journey: teacher period absence, manager approval, guardian scoped alert, supervisor denial, whole-day reply and safe session switch',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),st=student.open(pool),root=path.join(__dirname,'..'),date='2026-12-22',studentId='journey-child',pass='synthetic-journey-password';
 let server,browser;
 const wait=async(page,sel,expected)=>{await page.waitForFunction(([s,v])=>document.querySelector(s)?.textContent?.includes(v),[sel,expected]);};
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('journey-manager','journey-school','manager'),('journey-teacher','journey-school','teacher'),('journey-parent','journey-school','parent'),('journey-unlinked','journey-school','parent'),('journey-supervisor','journey-school','supervisor'),('journey-child','journey-school','student')");
  const m={id:'journey-manager'},t={id:'journey-teacher'};
  await pool.query("INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES ('journey-parent','journey-child','journey-school','journey-manager')");
  await st.profile(m,studentId,'طالب اختبار اصطناعي',1,'أ');
  await st.create(m,studentId,date,[{period:1,start:420,end:465,subject:'رياضيات',teacher:t.id},{period:2,start:465,end:510,subject:'علوم',teacher:m.id}]);
  for(const id of ['journey-manager','journey-teacher','journey-parent','journey-unlinked','journey-supervisor'])await auth.provision(id,pass);
  const assets={};for(const name of ['hani-portal','hani-attendance-ui','hani-teacher-followup','hani-parent-day','hani-notification-inbox'])for(const ext of ['html','js']){const f=name+'.'+ext;assets['/'+f]={type:ext==='html'?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))}}
  assets['/hani-visual-status.js']={type:'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'hani-visual-status.js'))};
  server=serve(open(pool),auth,assets,{studentStore:st,notificationInbox:inbox.open(pool),allowInsecureDevelopment:true});
  await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch();
  const login=async id=>{const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});const p=await c.newPage();await p.goto(url+'/hani-portal.html');await p.locator('#account').fill(id);await p.locator('#password').fill(pass);await p.locator('#enter').click();await p.locator('#home').waitFor({state:'visible'});return p};
  const teacher=await login(t.id),manager=await login(m.id),parent=await login('journey-parent'),supervisor=await login('journey-supervisor');
  await teacher.locator('[data-teacher-folder=lessons]').click();await teacher.getByRole('link',{name:'حصصي ومتابعة الطلاب'}).click();await teacher.locator('#portal').waitFor({state:'visible'});await teacher.locator('#date').fill(date);await teacher.locator('#load').click();await wait(teacher,'#lesson-title','رياضيات');
  assert.equal(await teacher.locator('#lessons button').count(),1);
  const tr=teacher.locator('[data-student=journey-child]');await tr.locator('[data-field=status]').selectOption('absent');await tr.locator('[data-field=notes]').fill('ملاحظة اختبار غير منشورة');await tr.getByRole('button',{name:'حفظ متابعة الطالب'}).click();await wait(teacher,'#status','تم حفظ متابعة الطالب');
  await parent.getByRole('link',{name:'متابعة أبنائي والإفادات'}).click();await parent.locator('#portal').waitFor({state:'visible'});await parent.locator('#date').fill(date);await parent.locator('#load').click();await wait(parent,'#children','لم يرصد');assert.doesNotMatch(await parent.locator('#children').textContent(),/ملاحظة اختبار غير منشورة/);
  assert.equal(await supervisor.evaluate(async()=> (await fetch('/api/signing/attendance?date=2026-12-22')).status),403);
  assert.equal(await supervisor.evaluate(async()=> (await fetch('/api/signing/notification-inbox')).status),403);
  await manager.getByRole('link',{name:'مركز الإشعارات'}).click();await wait(manager,'#items','رصد حصة ينتظر مراجعة المدير');
  await manager.locator('#items article').filter({hasText:'رصد حصة ينتظر مراجعة المدير'}).getByRole('link',{name:'فتح'}).click();await manager.locator('#attendance').waitFor({state:'visible'});const mr=manager.locator('[data-student=journey-child]');await mr.locator('details.parent-review summary').first().click();manager.once('dialog',d=>d.accept());await mr.getByRole('button',{name:'اعتماد لولي الأمر'}).click();await wait(manager,'#status','تم اعتماد عرض الحصة لولي الأمر');
  await manager.goto(url+'/hani-attendance-ui.html?portal=1&daily=1&date='+date);await manager.locator('#attendance').waitFor({state:'visible'});await wait(manager,'#attendance-summary','الحصص المرصودة: 1 من 2');
  assert.equal(await mr.locator('[data-period="1"]').isVisible(),true);assert.equal(await mr.locator('[data-period="1"]').inputValue(),'absent');assert.deepEqual(await mr.locator('.slot-subject').allTextContents(),['رياضيات','علوم']);assert.equal(await mr.locator('[data-period="2"]').inputValue(),'unrecorded');
  await manager.locator('#toggle-periods').click();assert.equal(await mr.locator('[data-period="1"]').isVisible(),false);await manager.locator('#toggle-periods').click();assert.equal(await mr.locator('[data-period="1"]').isVisible(),true);
  assert.equal(await manager.locator('.hijri-date').isVisible(),true);assert.equal(await manager.locator('.screen-only-date').isVisible(),true);await manager.emulateMedia({media:'print'});assert.equal(await manager.locator('.screen-only-date').isVisible(),false);assert.equal(await manager.locator('.hijri-date').isVisible(),true);assert.match(await mr.locator('.print-state').first().textContent(),/غائب/);await manager.emulateMedia({media:'screen'});
  console.log('V5_DAILY_STUDENT_APPROVED_SUBJECTS_MARKING_HIJRI_PRINT_PASS');
  await parent.locator('#load').click();await wait(parent,'#children','ملاحظة اختبار غير منشورة');assert.match(await parent.locator('[data-student=journey-child] [data-period="1"]').textContent(),/غائب/);
  await parent.goto(url+'/hani-notification-inbox.html');await wait(parent,'#items','غياب عن الحصة');await parent.locator('#items article').filter({hasText:'غياب عن الحصة'}).getByRole('link',{name:'فتح'}).click();await wait(parent,'#children','ملاحظة اختبار غير منشورة');
  await mr.getByRole('button',{name:'غائب اليوم'}).click();await wait(manager,'#status','تم حفظ الحضور');
  await parent.locator('#load').click();await wait(parent,'#children','غياب اليوم الكامل');
  await parent.getByRole('button',{name:'فتح طلب الإفادة'}).click();await parent.locator('[data-absence-draft]').fill('إفادة اصطناعية للاختبار');await parent.getByRole('button',{name:'إرسال الإفادة للمدير'}).click();await wait(parent,'#children','الإفادة بانتظار اعتماد المدير');
  await manager.locator('#review-load').click();await wait(manager,'#reviews','إفادة اصطناعية للاختبار');await manager.getByRole('button',{name:'اعتماد الإفادة'}).click();await wait(manager,'#status','تم تسجيل القرار');
  await parent.locator('#load').click();await wait(parent,'#children','تم اعتماد الإفادة');
  const sid=await auth.issue('journey-unlinked');await parent.context().addCookies([{name:'hani_session',value:sid,domain:'127.0.0.1',path:'/api/signing',httpOnly:true,sameSite:'Strict'}]);await parent.evaluate(()=>window.dispatchEvent(new Event('online')));await parent.locator('#login').waitFor({state:'visible',timeout:20000});assert.equal(await parent.locator('#children article').count(),0);
  console.log('V5_STUDENT_PORTAL_FULL_JOURNEY_MANAGER_TEACHER_PARENT_SUPERVISOR_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});
