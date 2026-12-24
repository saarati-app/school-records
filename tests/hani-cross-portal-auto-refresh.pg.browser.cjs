'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/sequential-store.cjs'),student=require('../server-development/student-store.cjs'),portfolio=require('../server-development/teacher-portfolio.cjs'),notices=require('../server-development/school-notices.cjs');
test('authenticated Chromium/WebKit portal screens refresh across devices and preserve drafts and role scope',{timeout:150000},async()=>{
 const db=new URL(process.env.HANI_PORTAL_REFRESH_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(db.hostname)||(process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres'));assert.equal(db.pathname,'/hani_portal_refresh');assert.equal(db.username,'hani_test');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),st=student.open(pool),root=path.join(__dirname,'..');
 let server,windows,apple;
 try{
  for(const f of ['schema.sql','sessions.sql','student-schema.sql','student-period-workflow.sql','teacher-portfolio.sql','school-notices.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('refresh-manager','refresh-school','manager'),('refresh-teacher','refresh-school','teacher'),('refresh-parent','refresh-school','parent'),('refresh-unlinked','refresh-school','parent'),('refresh-pupil','refresh-school','student'),('refresh-foreign','refresh-foreign-school','teacher')");
  const m={id:'refresh-manager'},t={id:'refresh-teacher'},p={id:'refresh-parent'},stu='refresh-pupil';
  const day=new Date(Date.now()+3*3600000-86400000);while(day.getUTCDay()>4)day.setUTCDate(day.getUTCDate()-1);const date=day.toISOString().slice(0,10);
  await pool.query("INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES ('refresh-parent','refresh-pupil','refresh-school','refresh-manager')");
  await st.profile(m,stu,'طالب اصطناعي',1,'A');await st.timetable(m,1,'A',day.getUTCDay(),date,[{period:1,start:420,end:460,subject:'لغتي',teacher:t.id}]);await st.prepare(m,date);
  const assets={};for(const name of ['hani-student-communications','hani-teacher-portfolio','hani-school-notices'])for(const ext of ['html','js']){const f=name+'.'+ext;assets['/'+f]={type:ext==='html'?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))}}
  for(const f of ['hani-visual-status.js','ink496.js','hani-view-guard.js','hani-push-client.js','hani-qr.js'])assets['/'+f]={type:'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  server=serve(open(pool),auth,assets,{studentStore:st,teacherPortfolio:portfolio.open(pool),schoolNotices:notices.open(pool),allowInsecureDevelopment:true});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});const url='http://127.0.0.1:'+server.address().port;
  windows=await chromium.launch();apple=await webkit.launch();
  const page=async(browser,id,device)=>{const context=await browser.newContext(device?{...devices[device]}:{viewport:{width:1280,height:800}});await context.addCookies([{name:'hani_session',value:await auth.issue(id),url,httpOnly:true,sameSite:'Strict'}]);return context.newPage()};
  const manager=await page(windows,m.id),manager2=await page(apple,m.id,'iPad Mini'),teacher=await page(windows,t.id),teacher2=await page(apple,t.id,'iPhone 13'),parent=await page(apple,p.id,'iPhone 13'),parent2=await page(windows,p.id),unlinked=await page(windows,'refresh-unlinked'),foreign=await page(apple,'refresh-foreign','iPhone 13');
  const wait=async(page,selector,value)=>page.waitForFunction(([s,v])=>document.querySelector(s)?.textContent.includes(v),[selector,value],{timeout:25000});
  const communication=url+'/hani-student-communications.html?portal=1&date='+date;
  await Promise.all([manager.goto(communication),parent.goto(communication),parent2.goto(communication),unlinked.goto(communication)]);
  for(const x of [manager,parent,parent2,unlinked])await wait(x,'#status','تم عرض طلبات اليوم');
  const version=(await st.read(m,stu,date)).version;
  await st.periodWorkflowAction(t,{action:'submit',date,grade:1,section:'A',period:1,student:stu,version,attendanceStatus:'present',fields:{note:'متابعة تلقائية اصطناعية'}});
  await wait(manager,'#workflow-items','متابعة تلقائية اصطناعية');assert.doesNotMatch(await parent.locator('#workflow-items').innerText(),/متابعة تلقائية اصطناعية/);
  await manager.getByRole('button',{name:'اعتماد وإرسال لولي الأمر'}).click();
  await Promise.all([wait(parent,'#workflow-items','متابعة تلقائية اصطناعية'),wait(parent2,'#workflow-items','متابعة تلقائية اصطناعية')]);
  assert.doesNotMatch(await unlinked.locator('#workflow-items').innerText(),/متابعة تلقائية اصطناعية/);
  await parent.locator('#workflow-items textarea').fill('إفادة عبر الآيفون التجريبي');await parent.getByRole('button',{name:'إرسال الرد للمدير'}).click();
  await Promise.all([wait(manager,'#workflow-items','إفادة عبر الآيفون التجريبي'),wait(parent2,'#workflow-items','إفادة عبر الآيفون التجريبي')]);
  await manager.getByRole('button',{name:'اعتماد الرد وإرساله للمعلم المعني'}).click();await wait(manager,'#status','تم اعتماد الرد');
  assert.equal((await st.periodWorkflowList(t,date)).items[0].parentReply.body,'إفادة عبر الآيفون التجريبي');
  console.log('HANI_MANAGER_PARENT_AUTO_APPROVAL_REPLY_CROSS_DEVICE_ROLE_SCOPE_PASS');
  const pf=url+'/hani-teacher-portfolio.html';await Promise.all([manager.goto(pf),teacher.goto(pf),teacher2.goto(pf),foreign.goto(pf)]);
  for(const x of [manager,teacher,teacher2,foreign]){await wait(x,'#summary','0 / 55');await x.locator('#body [data-category="1"] .portfolio-toggle').click();}
  const pdf=Buffer.from('%PDF-1.4\n synthetic fixture\n%%EOF');
  const upload=async(page,title,name,submit=true)=>{const form=page.locator('#body form').first();await form.locator('input:not([type=file])').fill(title);await form.locator('input[type=file]').setInputFiles({name,mimeType:'application/pdf',buffer:pdf});if(submit){page.once('dialog',d=>d.accept());await form.getByRole('button',{name:'رفع الشاهد'}).click();await wait(page,'#status','تم حفظ الشاهد')}};
  await upload(teacher2,'مسودة الآيفون','draft.pdf',false);
  await upload(teacher,'شاهد من الويندوز','windows.pdf');
  await wait(manager,'#body','شاهد من الويندوز');
  assert.equal(await teacher2.locator('#body form').first().locator('input:not([type=file])').inputValue(),'مسودة الآيفون');
  assert.equal(await teacher2.locator('#body form').first().locator('input[type=file]').evaluate(n=>n.files[0].name),'draft.pdf');
  assert.doesNotMatch(await foreign.locator('#body').innerText(),/شاهد من الويندوز/);
  teacher2.once('dialog',d=>d.accept());await teacher2.locator('#body form').first().getByRole('button',{name:'رفع الشاهد'}).click();await wait(teacher2,'#status','تم حفظ الشاهد');
  await Promise.all([wait(manager,'#body','مسودة الآيفون'),wait(teacher,'#body','مسودة الآيفون')]);
  console.log('HANI_TEACHER_PORTFOLIO_AUTO_CROSS_DEVICE_AND_DRAFT_UPLOAD_PASS');
  const notice=url+'/hani-school-notices.html';await Promise.all([manager.goto(notice),manager2.goto(notice),teacher.goto(notice),parent.goto(notice),foreign.goto(notice)]);
  await Promise.all([manager.locator('#new-notice').click(),manager2.locator('#new-notice').click()]);await manager.locator('#editor').waitFor({state:'visible'});await manager2.locator('#editor').waitFor({state:'visible'});
  await manager2.locator('#title').fill('مسودة إعلان الآيباد');
  await manager.locator('#title').fill('إعلان مركزي تجريبي');await manager.locator('#body').fill('إعلان اختبار');await manager.locator('#teacher').check();await manager.locator('#parent').check();await manager.locator('#published').check();
  await manager.locator('#save').click();await wait(manager,'#status','تم الحفظ');
  await Promise.all([wait(manager2,'#items','إعلان مركزي تجريبي'),wait(teacher,'#items','إعلان مركزي تجريبي'),wait(parent,'#items','إعلان مركزي تجريبي')]);
  assert.equal(await manager2.locator('#title').inputValue(),'مسودة إعلان الآيباد');assert.doesNotMatch(await foreign.locator('#items').innerText(),/إعلان مركزي تجريبي/);
  console.log('HANI_MANAGER_NOTICES_AUTO_REFRESH_WITH_DRAFT_ROLE_ISOLATION_PASS');
 }finally{if(windows)await windows.close();if(apple)await apple.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}await pool.end()}
});