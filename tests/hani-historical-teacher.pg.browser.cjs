'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),open=require('../server-development/sequential-store.cjs').open,studentOpen=require('../server-development/student-store.cjs').open,stageOpen=require('../server-development/legacy-stage.cjs').open,accountOpen=require('../server-development/account-admin.cjs').open,inboxOpen=require('../server-development/notification-inbox.cjs').open;
test('historical teacher followup: date selection, approved schedule, pending correction and reviewed lock',{timeout:180000},async()=>{
 const db=new URL(process.env.HANI_STUDENT_SEND_DB);assert.ok(['localhost','127.0.0.1'].includes(db.hostname)||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');assert.equal(db.pathname,'/hani_student_send');assert.equal(db.username,'hani_test');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),st=studentOpen(pool,{boundRoster:true}),stage=stageOpen(pool),accounts=accountOpen(pool),root=path.join(__dirname,'..');let server,chrome,safari;
 const d=new Date(Date.now()+10800000);d.setUTCDate(d.getUTCDate()-1);while(d.getUTCDay()>4)d.setUTCDate(d.getUTCDate()-1);const date=d.toISOString().slice(0,10),weekday=d.getUTCDay();
 const wait=async(page,selector,txt)=>page.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[selector,txt],{timeout:20000});
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','account-login-name.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  server=serve(open(pool),auth,require('../server-development/start.cjs').assets(),{studentStore:st,legacyStage:stage,accountAdmin:accounts,loginNames:true,notificationInbox:inboxOpen(pool),allowInsecureDevelopment:true});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
  chrome=await chromium.launch();safari=await webkit.launch();
  for(const [engine,opts,key] of [[chrome,{viewport:{width:1280,height:800}},'chromium'],[safari,{...devices['iPhone 13']},'webkit']]){
   const school='hist-'+key,manager=school+'-manager',m={id:manager},source='raw-staff-'+key,pass='synthetic-send-password';
   await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[manager,school,'manager']);await auth.provision(manager,pass);
   const stageRow=await stage.write(m,{revision:0,expectedAccount:manager,payload:{schema:1,school:'مدرسة اختبار',director:'مدير اختبار',staff:[{id:source,name:'معلم اختبار الإرسال'}],students:[],events:[],letters:[],meetings:[],duties:[]}});
   const context=async()=>engine.newContext({...opts,acceptDownloads:true});
   const mc=await context();await mc.addCookies([{name:'hani_session_manager',value:await auth.issue(manager),url:origin,httpOnly:true,sameSite:'Strict'}]);
   const mp=async(route,data,expect=200)=>{const res=await mc.request.post(origin+'/api/signing'+route,{headers:{'X-Hani-Role':'manager'},data});assert.equal(res.status(),expect,route+' '+(await res.text()).slice(0,200));return res.json()};
   const teacher=await mp('/legacy-stage/bindings',{expectedAccount:manager,revision:stageRow.revision,source,generate:true,loginName:'teacher-'+key,password:pass});assert.notEqual(teacher.target,source);
   const student=await mp('/account-admin',{action:'register-student',expectedManager:manager,name:'طالب تاريخي',grade:1,section:'A'}),t={id:teacher.target};
   const old=new Date(d);old.setUTCDate(old.getUTCDate()-7);const earlier=old.toISOString().slice(0,10);
   const next=new Date(d);next.setUTCDate(next.getUTCDate()+7);const later=next.toISOString().slice(0,10);
   await st.timetable(m,1,'A',weekday,earlier,[{period:1,start:420,end:455,subject:'رياضيات',teacher:t.id}]);
   await st.timetable(m,1,'A',weekday,later,[{period:1,start:420,end:455,subject:'علوم',teacher:manager}]);
   const tc=await context(),tp=await tc.newPage();await tc.addCookies([{name:'hani_session_teacher',value:await auth.issue(t.id),url:origin,httpOnly:true,sameSite:'Strict'}]);await tp.goto(origin+'/hani-teacher-followup.html?portal=1&role=teacher');await tp.locator('#portal').waitFor();
   await tp.locator('#date').fill(earlier);await wait(tp,'#students','لم يهيئ المدير');await wait(tp,'#lesson-title','رياضيات');assert.equal(await tp.locator('[data-student]').count(),0);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_student_days WHERE school=$1',[school])).rows[0].n,0);
   await mp('/attendance/prepare',{date});await tp.locator('#date').fill(date);await wait(tp,'#lesson-title','رياضيات');const tr=tp.locator('[data-student="'+student.id+'"]');await tr.locator('[data-field=status]').selectOption('present');await tr.locator('[data-field=recitation]').selectOption('not-completed');await tr.locator('[data-field=notes]').fill('مراجعة تاريخية');await tr.getByRole('button',{name:'تم / إرسال متابعة الطالب'}).click();await wait(tp,'#status','أُرسلت المتابعة');
   const readWork=async()=> (await tc.request.get(origin+'/api/signing/attendance/period-workflow?date='+date,{headers:{'X-Hani-Role':'teacher'}})).json();
   const before=(await readWork()).items.find(x=>x.student===student.id);assert.equal(before.fields.recitation,'not-completed');
   await tp.locator('#date').fill(earlier);await wait(tp,'#students','لم يهيئ المدير');await tp.locator('#date').fill(date);await tr.locator('[data-field=recitation]').waitFor();assert.equal(await tr.locator('[data-field=recitation]').inputValue(),'not-completed');assert.equal(await tr.locator('[data-field=notes]').inputValue(),'مراجعة تاريخية');
   await tr.locator('[data-field=recitation]').selectOption('completed');await tr.getByRole('button',{name:'حفظ التصحيح وإرساله للمدير'}).click();await wait(tp,'#status','أُرسلت المتابعة');const after=(await readWork()).items.find(x=>x.student===student.id);assert.equal(after.id,before.id);assert.equal(after.fields.recitation,'completed');assert.equal(after.status,'submitted');
   const stale=await tc.request.post(origin+'/api/signing/attendance/period-workflow',{headers:{'X-Hani-Role':'teacher'},data:{action:'submit',date,period:1,grade:1,section:'A',student:student.id,version:(await st.read(m,student.id,date)).version,expectedWorkflowRevision:before.revision,fields:{recitation:'not-completed'}}});assert.equal(stale.status(),409);
   await mp('/attendance/period-workflow',{action:'internal-save',noticeId:after.id});await tp.goto(origin+'/hani-teacher-followup.html?portal=1&role=teacher&date='+date);await tr.locator('[data-field=recitation]').waitFor();assert.equal(await tr.locator('[data-field=recitation]').inputValue(),'completed');assert.equal(await tr.locator('[data-field=recitation]').isDisabled(),true);await wait(tp,'#students','سبق اعتمادها');
   const denied=await tc.request.post(origin+'/api/signing/attendance/period-workflow',{headers:{'X-Hani-Role':'teacher'},data:{action:'submit',date,period:1,grade:1,section:'A',student:student.id,version:(await st.read(m,student.id,date)).version,fields:{recitation:'not-completed'}}});assert.equal(denied.status(),409);
   await tp.locator('#date').fill(later);await wait(tp,'#status','لا توجد حصص محفوظة');assert.equal(await tp.locator('[data-student]').count(),0);
   const record=(await readWork()).items.find(x=>x.student===student.id);assert.equal(record.status,'internal');assert.equal(record.fields.recitation,'completed');
   console.log('HANI_HISTORICAL_TEACHER_DATE_PRIOR_PENDING_CORRECTION_AND_REVIEW_LOCK_PASS '+key);await Promise.all([mc,tc].map(c=>c.close()));
  }
 }finally{await chrome?.close();await safari?.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
