'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg'),{webkit}=require('playwright'),{serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/sequential-store.cjs'),student=require('../server-development/student-store.cjs'),inbox=require('../server-development/notification-inbox.cjs');
test('actual student daily portal: scoped attendance, teacher follow-up, manager moderation, guardian response and daily PDF', {timeout:90000},async()=>{
 const db=new URL(process.env.HANI_STUDENT_PERIOD_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_student_period'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),st=student.open(pool),root=path.join(__dirname,'..'),pass='synthetic-period-journey-password';
 const day=new Date(Date.now()+3*3600000);day.setUTCDate(day.getUTCDate()-1);while(day.getUTCDay()>4)day.setUTCDate(day.getUTCDate()-1);const date=day.toISOString().slice(0,10),weekday=day.getUTCDay();
 const m={id:'portal-director'},t={id:'portal-teacher'},p={id:'portal-guardian'},stu='portal-pupil';
 let server,browser;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('portal-director','portal-school','manager'),('portal-teacher','portal-school','teacher'),('portal-other','portal-school','teacher'),('portal-guardian','portal-school','parent'),('portal-pupil','portal-school','student')");
  await pool.query("INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES ('portal-guardian','portal-pupil','portal-school','portal-director')");
  await st.profile(m,stu,'طالب تجريبي للمتابعة',1,'A');
  await st.timetable(m,1,'A',weekday,date,[{period:1,start:420,end:455,subject:'رياضيات',teacher:t.id},{period:2,start:457,end:492,subject:'علوم',teacher:m.id}]);await st.prepare(m,date);
  for(const id of [m.id,t.id,p.id,'portal-other'])await auth.provision(id,pass);
  const assets={};for(const name of ['hani-portal','hani-attendance-ui','hani-teacher-followup','hani-parent-day','hani-student-history','hani-student-communications','hani-notification-inbox'])for(const ext of ['html','js']){const f=name+'.'+ext;assets['/'+f]={type:ext==='html'?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))}}
  for(const f of ['hani-visual-status.js','ink496.js','hani-qr.js'])assets['/'+f]={type:'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  server=serve(open(pool),auth,assets,{studentStore:st,notificationInbox:inbox.open(pool),allowInsecureDevelopment:true});await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});
  const base='http://127.0.0.1:'+server.address().port;browser=await webkit.launch();
  const login=async id=>{const c=await browser.newContext({viewport:{width:980,height:730},acceptDownloads:true}),page=await c.newPage();await page.goto(base+'/hani-portal.html');await page.locator('#account').fill(id);await page.locator('#password').fill(pass);await page.locator('#enter').click();await page.locator('#home').waitFor({state:'visible'});return page};
  const waitText=async(page,sel,text)=>page.waitForFunction(([s,v])=>document.querySelector(s)?.textContent.includes(v),[sel,text]);
  const manager=await login(m.id),teacher=await login(t.id),parent=await login(p.id);
  const dir=process.env.HANI_STUDENT_ARTIFACTS;if(dir)fs.mkdirSync(dir,{recursive:true});
  await manager.goto(base+'/hani-attendance-ui.html?portal=1&daily=1&date='+date);await manager.locator('#attendance').waitFor({state:'visible'});await waitText(manager,'#heading','عدد الطلاب');
  assert.equal(await manager.locator('#head th').count(),11);const row=manager.locator('[data-student="'+stu+'"]');
  assert.equal(await row.locator('[data-period="1"]').isDisabled(),true);assert.equal(await row.locator('[data-period="2"]').isEnabled(),true);
  await row.getByRole('button',{name:'غائب اليوم'}).click();await waitText(manager,'#status','تم حفظ الحضور');assert.equal((await st.read(m,stu,date)).state.slots[0].status,'unrecorded');assert.equal((await st.read(m,stu,date)).state.slots[1].status,'absent');
  if(dir)await manager.screenshot({path:dir+'/manager-seven-periods.png',fullPage:true});
  await manager.goto(base+'/hani-notification-inbox.html?v5=1');await waitText(manager,'#items','حصة انتهت دون رصد متابعة');assert.equal(await manager.locator('#manager-center').isVisible(),true);assert.equal(await manager.locator('#back-link').getAttribute('href'),'/api/signing/v5-original/index.html');
  await teacher.goto(base+'/hani-teacher-followup.html?portal=1');await teacher.locator('#portal').waitFor({state:'visible'});await teacher.locator('#date').fill(date);await teacher.locator('#load').click();await waitText(teacher,'#lesson-title','رياضيات');const tr=teacher.locator('[data-student="'+stu+'"]');await tr.locator('[data-field=status]').selectOption('present');await tr.locator('[data-field=homework]').selectOption('not-completed');await tr.locator('[data-field=notes]').fill('ملاحظة دراسية اصطناعية');await tr.getByRole('button',{name:'تم / إرسال متابعة الطالب'}).click();await waitText(teacher,'#status','أُرسلت المتابعة');
  if(dir)await teacher.screenshot({path:dir+'/teacher-followup.png',fullPage:true});
  const pending=(await st.periodWorkflowList(m,date)).items.find(x=>x.student===stu);assert.ok(pending);assert.equal(pending.status,'submitted');assert.equal((await st.periodWorkflowList(p,date)).items.length,0);
  await teacher.getByRole('button',{name:'إنهاء متابعة الحصة'}).click();await waitText(teacher,'#status','تم إرسال الحصة');assert.equal((await st.periodWorkflowList(t,date)).alerts.length,0);
  await manager.goto(base+'/hani-student-communications.html?portal=1');await manager.locator('#date').fill(date);await manager.locator('#refresh').click();await waitText(manager,'#workflow-items','ملاحظة دراسية اصطناعية');await manager.getByRole('button',{name:'اعتماد وإرسال لولي الأمر'}).click();await waitText(manager,'#status','تم تسجيل الإشعار');
  await parent.goto(base+'/hani-notification-inbox.html');await waitText(parent,'#items','إشعار متابعة معتمد من المدير');assert.equal(await parent.locator('#manager-center').isVisible(),false);
  await parent.goto(base+'/hani-student-communications.html?portal=1');await parent.locator('#date').fill(date);await parent.locator('#refresh').click();await waitText(parent,'#workflow-items','ملاحظة دراسية اصطناعية');await parent.locator('#workflow-items textarea').fill('رد ولي أمر اصطناعي');await parent.getByRole('button',{name:'إرسال الرد للمدير'}).click();await waitText(parent,'#status','أُرسل الرد');assert.equal((await st.periodWorkflowList(t,date)).items[0].parentReply,null);
  if(dir)await parent.screenshot({path:dir+'/guardian-approved-notice.png',fullPage:true});
  await manager.locator('#refresh').click();await waitText(manager,'#workflow-items','رد ولي أمر اصطناعي');await manager.getByRole('button',{name:'اعتماد الرد وإرساله للمعلم المعني'}).click();await waitText(manager,'#status','تم اعتماد الرد');assert.equal((await st.periodWorkflowList(t,date)).items[0].parentReply.body,'رد ولي أمر اصطناعي');
  const response=await manager.request.get(base+'/api/signing/attendance/daily.pdf?'+new URLSearchParams({date,expectedAccount:m.id}));assert.equal(response.status(),200);const bytes=await response.body();assert.equal(bytes.subarray(0,5).toString(),'%PDF-');if(dir)fs.writeFileSync(dir+'/student-daily-register.pdf',bytes);
  assert.equal((await parent.request.get(base+'/api/signing/attendance/daily.pdf?'+new URLSearchParams({date,expectedAccount:p.id}))).status(),403);
  console.log('DOT_STUDENT_DAILY_PORTAL_SCOPED_APPROVAL_REPLY_PDF_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});
