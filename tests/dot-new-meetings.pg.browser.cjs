'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
async function closeShared(scope){const dlg=scope.locator('.hani-shared-pdf-dialog[open]'),back=dlg.locator('.hani-modal-back:visible');await back.waitFor({timeout:15000});assert.equal(await back.count(),1,'One visible global back control in the PDF preview');assert.equal(await dlg.getByRole('button',{name:'إغلاق المعاينة',exact:true}).count(),0,'No duplicate visible close control');await back.click();await dlg.waitFor({state:'detached'});}

test('new approved modern meeting groups, scheduled exam reminders and real signed PDF', {timeout:180000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,win,ipad;
 try{
  for(const file of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','daily-device.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('raw-sync-owner','raw-sync-fixture','manager'),('raw-sync-foreign','other-fixture','manager')");
  const owner={id:'raw-sync-owner'},auth=sessions(pool),stage=stageOpen(pool,{numbering:true});
  const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',staff:[{id:'teacher-a',name:'معلم وكيل تجريبي',roles:['وكيل المدرسة','الوكيل للشؤون التعليمية','الوكيل لشؤون الطلاب','الوكيل للشؤون المدرسية']},{id:'teacher-b',name:'معلم مرشد تجريبي',roles:['الموجه الطلابي']},{id:'teacher-c',name:'معلم صحي تجريبي',roles:['المرشد الصحي']}],events:[],late:[],letters:[],meetings:[{id:'old-duty-meeting',period:0,title:'محضر قديم للوكيل',date:'2026-12-10',readySlot4998:JSON.stringify(['١٤٤٨',0,'duty-meeting','وكيل المدرسة']),people:[{id:'teacher-a',name:'معلم وكيل تجريبي'}],agenda:'محضر سابق'},{id:'old-manual-meeting',period:0,title:'محضر يدوي محفوظ',date:'2026-12-10',people:[],agenda:'محضر يدوي سابق'}],duties:[{id:'old-duty',period:0,title:'تكليف قديم للوكيل',date:'2026-12-10',readySlot4998:JSON.stringify(['١٤٤٨',0,'duty','وكيل المدرسة']),people:[{id:'teacher-a',name:'معلم وكيل تجريبي'}],tasks:'مهام سابقة'},{id:'old-manual-duty',period:0,title:'تكليف يدوي محفوظ',date:'2026-12-10',people:[],tasks:'تكليف يدوي سابق'}],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
  const generated=async source=>stage.bindTeacher(owner,{expectedAccount:owner.id,revision:(await stage.read(owner)).revision,source,generate:true});const teacher=await generated('teacher-b'),invited=await generated('teacher-c');const teacherId=teacher.target,invitedId=invited.target;let deputyId;assert.match(teacherId,/^teacher-[a-f0-9]{16}$/);assert.notEqual(teacherId,'teacher-b');assert.equal((await auth.verify(await auth.login(teacherId,teacher.password))).id,teacherId);
  const assets=originalV5Assets();Object.assign(assets,require('../server-development/pdf-preview-vendor-assets.cjs').pdfPreviewVendorAssets(path.resolve(__dirname,'..')));
  for(const name of ['hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js','ink496.js','hani-pdf-preview.js','hani-sequential-ui.js','hani-password-visibility.js','hani-sequential-ui.html'])assets['/'+name]={type:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',name))};
  Object.assign(assets,require('../server-development/official-guide-assets.cjs').officialGuideAssets(path.resolve(__dirname,'..')));
  assets['/hani-school-notices-runtime.json']={type:'application/json',body:Buffer.from(JSON.stringify({enabled:true}))};
  server=serve(signOpen(pool,{numbering:true}),auth,assets,{numbers:require('../server-development/document-numbers.cjs').open(pool),teacherPortfolio:{},legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>x.startsWith('/api/signing/v5-original/'))),legacyOwnerOnly:true,allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/api/signing/v5-original/index.html';
  win=await chromium.launch();ipad=await webkit.launch();const wc=await win.newContext({viewport:{width:1280,height:800}}),ic=await ipad.newContext({...devices['iPad Mini']});
  for(const c of [wc,ic])await c.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
  


  const crypto=require('node:crypto'),{PDFDocument}=require('pdf-lib'),extensions=require('../server-development/v5-meeting-extensions.cjs');
  const managerToken=await auth.issue(owner.id),teacherToken=await auth.login(teacherId,teacher.password);
  const call=(token,url,b)=>fetch(origin+url,{method:b?'POST':'GET',headers:{Authorization:'Bearer '+token,...(b?{'Content-Type':'application/json'}:{})},body:b?JSON.stringify(b):undefined});

  const checkGuide=async(preview,page,ctx)=>{
    const originalUrl=page.url();
    // Decode the actual QR printed on the PDF reference page using its decoded bitmap.
    const refImage=preview.locator('.hani-pdf-rendered-pages > div > img').first();
    const pix=await refImage.evaluate(async im=>{await im.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=500;const g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,500,500);g.drawImage(im,45/595*im.naturalWidth,229/842*im.naturalHeight,130/595*im.naturalWidth,130/842*im.naturalHeight,0,0,500,500);return Array.from(g.getImageData(0,0,500,500).data)});
    assert.equal(require('jsqr')(new Uint8ClampedArray(pix),500,500)?.data,'https://91.226.221.62/hani-guides/organizational-guide.pdf');
    // Explicitly compare returned PNG bytes to independent local rendering of the pinned original.
    for(const n of [31,32]){const actual=await fetch(origin+'/hani-guides/organizational-guide/page/'+n+'.png');assert.equal(actual.status,200);const expected=require('node:child_process').execFileSync('pdftoppm',['-f',String(n),'-l',String(n),'-scale-to','1400','-png','-singlefile','-'],{input:assets['/hani-guides/organizational-guide.pdf'].body,maxBuffer:4*1024*1024});assert.deepEqual(Buffer.from(await actual.arrayBuffer()),expected)}
    await preview.locator('a[href="/hani-guides/organizational-guide.pdf#page=31"]').first().click();const image=preview.getByRole('img',{name:'صفحة الدليل 31'});await image.waitFor({timeout:30000});assert.ok(await image.evaluate(async im=>{await im.decode();return im.naturalWidth>500&&im.naturalHeight>500}));assert.equal(await preview.getByRole('spinbutton',{name:'رقم صفحة الدليل'}).inputValue(),'31');assert.equal(page.url(),originalUrl);assert.equal(ctx.pages().length,1);
    await preview.getByRole('button',{name:'التالية'}).click();await preview.getByRole('img',{name:'صفحة الدليل 32'}).waitFor({timeout:30000});await preview.getByRole('button',{name:'الرجوع إلى المحضر'}).click();await preview.locator('a[href="/hani-guides/organizational-guide.pdf#page=31"]').first().waitFor();assert.equal(page.url(),originalUrl);
  };

  for(const ctx of [wc,ic]){
    const page=await ctx.newPage();await page.goto(entry);await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
    await page.locator('[data-go=records]').first().click();await page.locator('[data-go=cat3]').first().click();await page.locator('[data-go=meetings]').click();
    await page.getByRole('button',{name:'الفترة الأولى',exact:true}).first().click();await page.getByRole('button',{name:'الاجتماعات العامة',exact:true}).click();
    assert.match(await page.locator('#app').innerText(),/اجتماع مدونة السلوك الوظيفي/);assert.match(await page.locator('#app').innerText(),/اجتماع الدليل التنظيمي والإجرائي وصلاحيات مدير المدرسة/);assert.match(await page.locator('#app').innerText(),/اجتماع الاختبارات التحريرية - الفترة الأولى/);assert.doesNotMatch(await page.locator('#app').innerText(),/اجتماع الاختبارات التحريرية - الفترة الثانية/);
    await page.evaluate(()=>HaniMeetingGroups.open({year:String(db.year||''),p:0,k:'meet',n:'اجتماع الدليل التنظيمي والإجرائي وصلاحيات مدير المدرسة'}));await page.locator('.meeting4998-preview-action').click();const preview=page.locator('.hani-shared-pdf-dialog[open]');await preview.locator('[data-pdf-rendered="3"]').waitFor({timeout:30000});await checkGuide(preview,page,ctx);await closeShared(page);
    await page.evaluate(()=>HaniMeetingGroups.open({year:String(db.year||''),p:1,k:'meet',n:'اجتماع الاختبارات التحريرية - الفترة الثانية'}));await page.locator('.meeting4998-form').waitFor();assert.equal(await page.locator('[name=examStart4998]').count(),1);
    await page.close();
  }
  const page=await wc.newPage();await page.goto(entry);await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));
  await page.evaluate(()=>HaniMeetingGroups.open({year:String(db.year||''),p:0,k:'meet',n:'اجتماع الاختبارات التحريرية - الفترة الأولى'}));await page.locator('.meeting4998-form').waitFor();
  const currentDate=await page.locator('[name=date]').inputValue(),examDate=new Date(Date.parse(currentDate+'T12:00:00Z')+7*86400000).toISOString().slice(0,10);
  const setExam=async d=>page.locator('[name=examStart4998]').evaluate((el,d)=>{el.value=d;el.dispatchEvent(new Event('change',{bubbles:true}))},d);
  await setExam(new Date(Date.parse(currentDate+'T12:00:00Z')+6*86400000).toISOString().slice(0,10));await page.getByRole('button',{name:'حفظ موعد الاجتماع والتذكير'}).click();
  assert.equal(await page.evaluate(()=>((db.adminPlanner2026||{}).meetings||[]).some(m=>m.title.includes('الاختبارات التحريرية - الفترة الأولى'))),false);
  await setExam(examDate);await page.getByRole('button',{name:'حفظ موعد الاجتماع والتذكير'}).click();await page.waitForFunction(()=>db.adminPlanner2026?.meetings?.some(m=>m.title.includes('الاختبارات التحريرية - الفترة الأولى')));
  const plan=await page.evaluate(()=>db.adminPlanner2026.meetings.find(m=>m.title.includes('الاختبارات التحريرية - الفترة الأولى')));assert.equal(plan.examStart4998,examDate);assert.ok(!((await page.evaluate(()=>db.meetings)).some(m=>m.id===plan.id)));
  await page.evaluate(()=>HaniRawCentralSync.sync());
  const snap=(await stage.read(owner)).payload;assert.equal(snap.adminPlanner2026.meetings.find(m=>m.id===plan.id).examStart4998,examDate);assert.ok(!snap.meetings.some(m=>m.id===plan.id));
  const now=new Date(currentDate+'T04:00:00Z');assert.ok(require('../server-development/push-notifications.cjs').dailyTasks(snap,[],now).includes('task:'+currentDate+':meeting:'+crypto.createHash('sha256').update(plan.id).digest('hex')));
  await page.evaluate(()=>HaniMeetingGroups.open({year:String(db.year||''),p:0,k:'meet',n:'اجتماع الاختبارات التحريرية - الفترة الأولى'}));assert.equal(await page.locator('[name=examStart4998]').inputValue(),examDate);
  await page.locator('[name=meetingPeople][value=teacher-b]').check();await page.locator('[name=review4991]').check();await page.getByRole('button',{name:'حفظ المحضر',exact:true}).click();
  const req=page.getByRole('button',{name:'إرسال ومتابعة التوقيع التتابعي المركزي'});await req.waitFor();await page.evaluate(()=>HaniRawCentralSync.sync());await req.click();await page.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).click();await page.getByText('تم حفظ طلب التوقيع التتابعي — بانتظار التوقيعات',{exact:true}).waitFor();
  const ref='v5-meeting-'+crypto.createHash('sha256').update(owner.id+'\n'+plan.id).digest('hex'),route='/api/signing/records/'+ref;
  let response=await call(teacherToken,route),record=await response.json();assert.equal(response.status,200);assert.equal(record.slots[0].account,teacherId);assert.match(record.body,new RegExp('بداية الاختبارات: '+examDate));
  let pre=await call(teacherToken,route+'/preview-pdf?version='+record.version);assert.equal(pre.status,200);let draft=await PDFDocument.load(Buffer.from(await pre.arrayBuffer()));assert.match(draft.getSubject(),/Unapproved preview identity 41/);
  const teacherContext=await ipad.newContext({...devices['iPad Mini']});try{await teacherContext.addCookies([{name:'hani_session',value:teacherToken,url:origin,httpOnly:true,sameSite:'Strict'}]);const teacherPage=await teacherContext.newPage();await teacherPage.goto(origin+'/hani-sequential-ui.html?portal=1&record='+ref);await teacherPage.locator('#sign').waitFor({state:'visible'});const pad=teacherPage.locator('#pad');await pad.scrollIntoViewIfNeeded();const b=await pad.boundingBox();await teacherPage.mouse.move(b.x+b.width*.2,b.y+b.height*.25);await teacherPage.mouse.down();await teacherPage.mouse.move(b.x+b.width*.55,b.y+b.height*.65,{steps:5});await teacherPage.mouse.up();const answer=teacherPage.waitForResponse(r=>r.url().endsWith(route+'/sign')&&r.request().method()==='POST');await teacherPage.locator('#sign').click();const result=await answer;assert.equal(result.status(),200);record=await result.json()}finally{await teacherContext.close()}
  const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};response=await call(managerToken,route+'/sign',{version:record.version,slot:'manager',ink,method:'remote',size:1});assert.equal(response.status,200);record=await response.json();response=await call(managerToken,route+'/approve',{version:record.version});assert.equal(response.status,200,(response.ok?'':await response.text()));record=await response.json();
  let approved=await call(managerToken,route+'/pdf');assert.equal(approved.status,200);const bytes=Buffer.from(await approved.arrayBuffer()),doc=await PDFDocument.load(bytes);assert.match(doc.getSubject(),/Approved identity 41/);assert.equal(doc.getForm().getFields().length,0);assert.deepEqual(Buffer.from(await (await call(managerToken,route+'/pdf')).arrayBuffer()),bytes);
  console.log('HANI_EXAM_SCHEDULE_REMINDER_AND_ACTUAL_TEACHER_SIGNATURE_APPROVED_IDENTITY_PASS');

  // A second actual meeting carries the guide references to the teacher portal.
  await page.locator('[data-meeting-sign-dialog]').getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.evaluate(()=>HaniMeetingGroups.open({year:String(db.year||''),p:0,k:'meet',n:'اجتماع الدليل التنظيمي والإجرائي وصلاحيات مدير المدرسة'}));
  const pastMeetingDate=new Date(Date.parse(currentDate+'T12:00:00Z')-86400000).toISOString().slice(0,10);await page.locator('[name=date]').evaluate((el,d)=>{el.value=d;el.dispatchEvent(new Event('change',{bubbles:true}))},pastMeetingDate);
  await page.locator('[name=meetingPeople][value=teacher-b]').check();await page.locator('[name=review4991]').check();await page.getByRole('button',{name:'حفظ المحضر',exact:true}).click();
  await req.waitFor();await page.evaluate(()=>HaniRawCentralSync.sync());const guideMeeting=await page.evaluate(()=>db.meetings.find(m=>m.title==='اجتماع الدليل التنظيمي والإجرائي وصلاحيات مدير المدرسة'));assert.ok(guideMeeting);
  await req.click();await page.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).click();await page.getByText('تم حفظ طلب التوقيع التتابعي — بانتظار التوقيعات',{exact:true}).waitFor();
  const guideRef='v5-meeting-'+crypto.createHash('sha256').update(owner.id+'\n'+guideMeeting.id).digest('hex'),guideRoute='/api/signing/records/'+guideRef;
  const gc=await ipad.newContext({...devices['iPad Mini']});let guideRecord;try{
    await gc.addCookies([{name:'hani_session',value:teacherToken,url:origin,httpOnly:true,sameSite:'Strict'}]);const teacherPage=await gc.newPage();
    await teacherPage.goto(origin+'/hani-sequential-ui.html?portal=1&record='+guideRef);await teacherPage.locator('#sign').waitFor({state:'visible'});assert.match(await teacherPage.locator('#sign').innerText(),/الحضور والاطلاع والعلم/);
    await teacherPage.locator('#source-preview').click();const preview=teacherPage.locator('#source-view[open]');await preview.locator('[data-pdf-rendered]').waitFor({timeout:30000});await checkGuide(preview,teacherPage,gc);await teacherPage.locator('#close-source').click();
    const pad=teacherPage.locator('#pad');await pad.scrollIntoViewIfNeeded();const b=await pad.boundingBox();await teacherPage.mouse.move(b.x+b.width*.2,b.y+b.height*.25);await teacherPage.mouse.down();await teacherPage.mouse.move(b.x+b.width*.55,b.y+b.height*.65,{steps:5});await teacherPage.mouse.up();const answer=teacherPage.waitForResponse(r=>r.url().endsWith(guideRoute+'/sign')&&r.request().method()==='POST');await teacherPage.locator('#sign').click();const result=await answer;assert.equal(result.status(),200);guideRecord=await result.json();
  }finally{await gc.close()}
  assert.equal(guideRecord.slots[0].signedBy,teacherId);assert.equal(guideMeeting.date,pastMeetingDate);assert.notEqual(guideMeeting.date,currentDate);assert.ok(Math.abs(Date.now()-Date.parse(guideRecord.slots[0].signedAt))<120000);
  const signDate=require('../server-development/v5-meeting-date.cjs').htmlTimestamp(guideRecord.slots[0].signedAt);assert.ok(require('../server-development/v5-meeting-pdf.cjs').meetingHtml(guideRecord,{preview:true}).includes(signDate));
  response=await call(managerToken,guideRoute+'/sign',{version:guideRecord.version,slot:'manager',ink,method:'remote',size:1});assert.equal(response.status,200);guideRecord=await response.json();response=await call(managerToken,guideRoute+'/approve',{version:guideRecord.version});assert.equal(response.status,200);guideRecord=await response.json();
  const finalGuide=Buffer.from(await (await call(managerToken,guideRoute+'/pdf')).arrayBuffer()),guideDoc=await PDFDocument.load(finalGuide);assert.match(guideDoc.getSubject(),/Approved identity 40/);
  const anns=guideDoc.getPages()[2].node.lookup(require('pdf-lib').PDFName.of('Annots'),require('pdf-lib').PDFArray);assert.ok(anns.size()>0);assert.deepEqual(Buffer.from(await (await call(managerToken,guideRoute+'/pdf')).arrayBuffer()),finalGuide);
  console.log('HANI_REAL_GUIDE_MANAGER_TEACHER_PRINTED_QR_AND_SIGN_DATE_PASS');

 }finally{if(win)await win.close();if(ipad)await ipad.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
