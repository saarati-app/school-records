'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),recordsOpen=require('../server-development/sequential-store.cjs').open,studentOpen=require('../server-development/student-store.cjs').open,staffOpen=require('../server-development/staff-ledger.cjs').open,stageOpen=require('../server-development/legacy-stage.cjs').open,inboxOpen=require('../server-development/notification-inbox.cjs').open;
const ink={version:1,strokes:[{width:.01,points:[[.1,.1],[.5,.5]]}]};
test('actual absence, waiting and meeting notification names, Hijri dates, exact document and scope',{timeout:180000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(url.hostname==='localhost'||url.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres');assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href}),auth=sessions(pool),root=path.resolve(__dirname,'..'),records=recordsOpen(pool),students=studentOpen(pool),staff=staffOpen(pool,{boundRoster:true}),stage=stageOpen(pool),inbox=inboxOpen(pool);let server,browsers=[];
 try{
 for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','notification-receipts.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
 server=serve(records,auth,require('../server-development/start.cjs').assets(),{studentStore:students,staffLedger:staff,legacyStage:stage,notificationInbox:inbox,allowInsecureDevelopment:true});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 for(const [driver,opts,key] of [[chromium,{viewport:{width:1280,height:800}},'chromium'],[webkit,{...devices['iPhone 13']},'webkit']]){
 const engine=await driver.launch();browsers.push(engine);const school='notify-doc-'+key,manager=school+'-m',teacher=school+'-t',cover=school+'-cover',parent=school+'-p',child=school+'-child',other=school+'-other-school';
 for(const [id,role,sc] of [[manager,'manager',school],[teacher,'teacher',school],[cover,'teacher',school],[parent,'parent',school],[child,'student',school],[other,'teacher',school+'-other']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,sc,role]);
 await stage.write({id:manager},{revision:0,expectedAccount:manager,payload:{schema:1,school:'مدرسة اختبار',director:'مدير الاختبار',staff:[{id:'raw-t',name:'معلم الغياب'},{id:'raw-c',name:'معلم الانتظار'}],events:[],students:[],letters:[],meetings:[],duties:[]}});
 await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4),($1,$5,$6,$4)',[school,'raw-t',teacher,manager,'raw-c',cover]);
 await pool.query('INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES($1,$2,$3,$4)',[parent,child,school,manager]);
 const day='2026-12-24';await students.timetable({id:manager},1,'A',4,day,[{period:1,start:420,end:455,subject:'علوم',teacher}]);
 const batch=await staff.batchAbsence({id:manager},{events:[{key:'absence-test',teacher,kind:'absence',from:day,to:day,note:'محتوى داخلي 1234567890 لا يظهر في الإشعار'}],createDrafts:true});const absence=batch.results[0].draft.id;
 await records.change({id:manager},absence,1,'sign',{slot:'manager',ink,method:'remote',size:1});const waiting=batch.waiting[0].signatureDrafts[0];assert.ok(waiting);assert.equal(waiting.cover,cover);
 const title='اجتماع الاختبارات النهائية',meeting='v5-meeting-'+createHash('sha256').update(school).digest('hex');
 await records.create({id:manager},meeting,title+'\nالمدرسة: مدرسة اختبار\nرئيس الاجتماع: مدير الاختبار\nالتاريخ: '+day+'\nرقم الاجتماع: 1\nالفصل والفترة: الأول\nالمكان: المدرسة\nالوقت: 10:00\nجدول الأعمال:\nمحتوى سري تجريبي\nالتوصيات المقترحة:\n—\nالقرارات المعتمدة:\n—\nموعد الاجتماع القادم: —\nالحاضرون:\nمعلم الغياب',[{id:'teacher',role:'teacher',account:teacher},{id:'manager',role:'manager',account:manager}]);
 const parentRecord=school+'-parent-doc';await records.create({id:manager},parentRecord,'إفادة ولي الأمر\nالتاريخ: '+day+'\nمحتوى سري خاص',[{id:'parent',role:'parent',account:parent}],null,child);
 async function open(id,role){const ctx=await engine.newContext(opts);await ctx.addCookies([{name:'hani_session_'+role,value:await auth.issue(id),url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();await page.goto(origin+'/hani-portal.html?role='+role);return {ctx,page,role,id}}
 const t=await open(teacher,'teacher'),w=await open(cover,'teacher'),p=await open(parent,'parent'),o=await open(other,'teacher'),m=await open(manager,'manager');
 const call=async(w,route,data)=>{const res=await w.ctx.request[data?'post':'get'](origin+'/api/signing'+route,{headers:{'X-Hani-Role':w.role},...(data?{data}:{})});assert.equal(res.status(),200);return res.json()};
 const dateParts=Object.fromEntries(new Intl.DateTimeFormat('ar-SA',{calendar:'islamic-umalqura',numberingSystem:'arab',timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(day+'T12:00:00Z')).map(x=>[x.type,x.value]));const numeric=[dateParts.year,dateParts.month,dateParts.day].join('/');
 async function entry(w){if(w.role==='manager'){await w.page.goto(origin+'/hani-notification-inbox.html?portal=1&role=manager');return w.page}await w.page.locator('#home:not([hidden])').waitFor();await w.page.locator('#teacherBell').click();await w.page.waitForFunction(()=>location.pathname.includes('notification-inbox')||Array.from(document.querySelectorAll('iframe')).some(f=>f.src.includes('notification-inbox')));return w.page.url().includes('notification-inbox')?w.page:w.page.frameLocator('iframe[src*="notification-inbox"]')}
 const tv=await entry(t),wv=await entry(w),pv=await entry(p); 
 async function assertCard(v,id,label){const art=v.locator('#items article').filter({has:v.locator('a[href*="'+id+'"]')});await art.waitFor();assert.ok((await art.textContent()).includes(label));assert.equal(await art.locator('bdi').textContent(),numeric);assert.ok((await art.locator('a').getAttribute('href')).includes('record='+id));return art}
 const absent=await assertCard(tv,absence,'مساءلة غياب');await assertCard(tv,meeting,title);await assertCard(wv,waiting.id,'حصص الانتظار');await assertCard(pv,parentRecord,'إفادة ولي الأمر');
 assert.doesNotMatch(await tv.locator('#items').textContent(),/محتوى سري|1234567890|حصر الانتظار|إفادة ولي الأمر/);
 assert.equal((await call(o,'/notification-timeline')).items.length,0);assert.deepEqual((await call(p,'/notification-timeline')).items.map(x=>x.id),[parentRecord]);assert.equal((await call(m,'/notification-summary')).unfinishedCount,0);
 const item=(await call(t,'/notification-timeline')).items.find(x=>x.id===absence);assert.equal(item.documentDate,day);assert.equal(item.state,'new');const {inboxKeys}=require('../server-development/push-notifications.cjs');assert.deepEqual(inboxKeys([item]),inboxKeys([{...item,documentTitle:undefined,documentDate:undefined}]));
 await call(t,'/notification-opened',{account:teacher,notificationId:item.notificationId});await tv.locator('#refresh').click();await absent.locator('[data-notification-state=pending]').count();await tv.locator('#items article[data-notification-state=pending]').filter({hasText:'مساءلة غياب'}).waitFor();
 await records.change({id:teacher},absence,2,'sign',{slot:'teacher',ink,method:'remote',size:1,reply:'رد تجريبي لا يظهر في الإشعار'});
 await tv.locator('#refresh').click();await tv.locator('#items article[data-notification-state=completed]').filter({hasText:'مساءلة غياب'}).waitFor();assert.equal((await call(t,'/notification-timeline')).items.find(x=>x.id===absence).documentDate,day);
 const mv=await entry(m);await assertCard(mv,absence,'مساءلة غياب');assert.equal((await call(m,'/notification-summary')).unfinishedCount,1);
 // The manager home tasks and the bell are distinct views of the same authoritative records.
 assert.equal(await mv.locator('#manager-center').isVisible(),false);
 await m.page.goto(origin+'/hani-notification-inbox.html?portal=1&role=manager&view=tasks');
 await m.page.locator('#manager-tiles button').nth(2).waitFor();assert.equal(await m.page.locator('#notice-area').isVisible(),false);
 assert.equal(await m.page.locator('#manager-tiles button').count(),3);
 const mine=m.page.locator('article[data-record-id="'+absence+'"]');await mine.waitFor();assert.match(await mine.textContent(),/مساءلة غياب.*معلم الغياب/);
 await m.page.locator('#manager-tiles button[data-group=outgoing]').click();const task=m.page.locator('article[data-record-id="'+meeting+'"]');await task.waitFor();
 assert.match(await task.textContent(),/اجتماع الاختبارات النهائية.*معلم الغياب/);assert.doesNotMatch(await m.page.locator('#outgoing-items').textContent(),/v5-meeting-|waiting-[a-f0-9]{16,}|absence-[a-f0-9]{16,}|محتوى سري/);
 const waitTask=m.page.locator('article[data-record-id="'+waiting.id+'"]');assert.match(await waitTask.textContent(),/الحصة 1.*الصف 1.*علوم/);assert.ok((await waitTask.getByText('توقيع حضوري').getAttribute('href')).includes('inPerson=1'));
 const meetingItem=(await call(t,'/notification-timeline')).items.find(x=>x.id===meeting);await call(t,'/notification-opened',{account:teacher,notificationId:meetingItem.notificationId});
 const rem=m.page.waitForResponse(r=>r.url().endsWith('/task-remind')&&r.request().method()==='POST');await task.getByText('تذكير').click();const remResponse=await rem;assert.equal(remResponse.status(),200);assert.equal((await remResponse.json()).queued,true);
 const revived=(await call(t,'/notification-timeline')).items.find(x=>x.id===meeting);assert.equal(revived.state,'new');assert.ok(revived.remindedAt);
 const duplicate=await call(m,'/task-remind',{record:meeting,version:1,slot:'teacher',expectedAccount:manager});assert.equal(duplicate.duplicate,true);
 const stale=await m.ctx.request.post(origin+'/api/signing/task-remind',{headers:{'X-Hani-Role':'manager'},data:{record:meeting,version:2,slot:'teacher',expectedAccount:manager}});assert.equal(stale.status(),409);
 const unauthorized=await t.ctx.request.get(origin+'/api/signing/records?taskView=1',{headers:{'X-Hani-Role':'teacher'}});assert.equal(unauthorized.status(),403);
 await waitTask.getByText('توقيع حضوري').click();await m.page.locator('#in-person-dialog[open]').waitFor({timeout:25000});assert.equal(await m.page.locator('#connection').isVisible(),false);
 console.log('HANI_MANAGER_TASKS_SEPARATE_EXACT_REMINDER_PHYSICAL_PASS '+key);

 await pool.query('DELETE FROM hani_sign_parent_links WHERE parent=$1 AND student=$2',[parent,child]);assert.equal((await call(p,'/notification-timeline')).items.length,0);
 await engine.close();browsers.pop();console.log('HANI_AUTHORIZED_NOTIFICATION_DOCUMENT_TITLE_DATE_STATE_PASS '+key);
 }
 }finally{for(const e of browsers)await e.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
