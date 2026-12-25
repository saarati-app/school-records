'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
async function closeShared(scope){const dlg=scope.locator('.hani-shared-pdf-dialog[open]'),back=dlg.locator('.hani-modal-back:visible');await back.waitFor({timeout:15000});assert.equal(await back.count(),1,'One visible global back control in the PDF preview');assert.equal(await dlg.getByRole('button',{name:'إغلاق المعاينة',exact:true}).count(),0,'No duplicate visible close control');await back.click();await dlg.waitFor({state:'detached'});}

test('actual raw V5 annual meetings route groups roles committees and preserves saved records', {timeout:180000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,win,ipad;
 try{
  for(const file of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','daily-device.sql','academic-terms.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES('raw-sync-owner','raw-sync-fixture','manager'),('raw-sync-foreign','other-fixture','manager')");
  const owner={id:'raw-sync-owner'},auth=sessions(pool),stage=stageOpen(pool,{numbering:true}),academicTerms=require('../server-development/academic-terms.cjs').open(pool);for(const term of [{academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'},{academicYear:'1448',semester:2,from:'2027-01-17',to:'2027-06-24'}])await academicTerms.save(owner,{...term,expectedAccount:owner.id,reviewed:true,expectedRevision:0});
  const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',staff:[{id:'teacher-a',name:'معلم وكيل تجريبي',roles:['وكيل المدرسة','الوكيل للشؤون التعليمية','الوكيل لشؤون الطلاب','الوكيل للشؤون المدرسية']},{id:'teacher-b',name:'معلم مرشد تجريبي',roles:['الموجه الطلابي']},{id:'teacher-c',name:'معلم صحي تجريبي',roles:['المرشد الصحي']}],events:[],late:[],letters:[],meetings:[{id:'old-duty-meeting',period:0,title:'محضر قديم للوكيل',date:'2026-12-10',readySlot4998:JSON.stringify(['١٤٤٨',0,'duty-meeting','وكيل المدرسة']),people:[{id:'teacher-a',name:'معلم وكيل تجريبي'}],agenda:'محضر سابق'},{id:'old-manual-meeting',period:0,title:'محضر يدوي محفوظ',date:'2026-12-10',people:[],agenda:'محضر يدوي سابق'}],duties:[{id:'old-duty',period:0,title:'تكليف قديم للوكيل',date:'2026-12-10',readySlot4998:JSON.stringify(['١٤٤٨',0,'duty','وكيل المدرسة']),people:[{id:'teacher-a',name:'معلم وكيل تجريبي'}],tasks:'مهام سابقة'},{id:'old-manual-duty',period:0,title:'تكليف يدوي محفوظ',date:'2026-12-10',people:[],tasks:'تكليف يدوي سابق'}],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
  const generated=async source=>stage.bindTeacher(owner,{expectedAccount:owner.id,revision:(await stage.read(owner)).revision,source,generate:true});const teacher=await generated('teacher-b'),invited=await generated('teacher-c');const teacherId=teacher.target,invitedId=invited.target;let deputyId;assert.match(teacherId,/^teacher-[a-f0-9]{16}$/);assert.notEqual(teacherId,'teacher-b');assert.equal((await auth.verify(await auth.login(teacherId,teacher.password))).id,teacherId);
  const assets=originalV5Assets();Object.assign(assets,require('../server-development/pdf-preview-vendor-assets.cjs').pdfPreviewVendorAssets(path.resolve(__dirname,'..')));
  for(const name of ['hani-role-session.js','hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js','ink496.js','hani-pdf-preview.js','hani-sequential-ui.js','hani-password-visibility.js','hani-sequential-ui.html'])assets['/'+name]={type:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',name))};
  // Use the exact production-injected central signing surface in this raw fixture.
   const productionAssets=require('../server-development/start.cjs').assets();
   for(const name of ['/hani-sequential-ui.html','/hani-hijri-date.js'])assets[name]=productionAssets[name];
   assets['/hani-school-notices-runtime.json']={type:'application/json',body:Buffer.from(JSON.stringify({enabled:true}))};
  server=serve(signOpen(pool,{numbering:true}),auth,assets,{academicTerms,numbers:require('../server-development/document-numbers.cjs').open(pool),teacherPortfolio:{},legacyStage:stage,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>x.startsWith('/api/signing/v5-original/'))),legacyOwnerOnly:true,allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/api/signing/v5-original/index.html';
  win=await chromium.launch();ipad=await webkit.launch();const wc=await win.newContext({viewport:{width:1280,height:800}}),ic=await ipad.newContext({...devices['iPad Mini']});
  for(const c of [wc,ic])await c.addCookies([{name:'hani_session_manager',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'},{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
  

  async function assertMeetingDate(page){
   const field=page.locator('.meeting4998-date-field').first(),input=field.locator('input[type=hidden]');await field.waitFor();assert.equal(await input.isVisible(),false);const initial=await input.inputValue(),parts=(v,calendar)=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{calendar,numberingSystem:'arab',timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(v+'T12:00:00Z')).map(p=>[p.type,p.value]));const numeric=(v,c)=>{const p=parts(v,c);return [p.year,p.month,p.day].join('/')};
   assert.equal(await field.locator('.meeting4998-date-picker bdi').textContent(),numeric(initial,'islamic-umalqura'));assert.equal(await field.locator('small bdi').textContent(),numeric(initial,'gregory'));
   const url=page.url();await field.locator('.meeting4998-date-picker').click();const popup=page.locator('dialog[aria-label="اختيار التاريخ الهجري"][open]');await popup.waitFor();const choices=popup.locator('button[data-iso]'),first=await choices.first().getAttribute('data-iso');assert.match(first,/^\d{4}-\d{2}-\d{2}$/);await choices.first().click();await popup.waitFor({state:'detached'});assert.equal(await input.inputValue(),first);assert.equal(await field.locator('.meeting4998-date-picker bdi').textContent(),numeric(first,'islamic-umalqura'));assert.equal(await page.url(),url);
   await field.locator('.meeting4998-date-picker').click();await popup.locator('button[data-iso="'+initial+'"]').click();await popup.waitFor({state:'detached'});assert.equal(await input.inputValue(),initial);
  }
  for(const ctx of [wc,ic]){
   const page=await ctx.newPage();await page.goto(entry);
   await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي')).catch(async e=>{throw Error(e.message+' | '+JSON.stringify(await page.evaluate(()=>({sync:document.getElementById('hani-central-sync-state')?.textContent,body:document.body.innerText.slice(0,300),route:typeof route==='undefined'?null:route,semester:typeof db==='undefined'?null:db.sem12,activeIds:typeof db==='undefined'?null:db.meetings?.map(x=>x.id),inactive:typeof db==='undefined'?null:Object.keys(db.semStore12||{})}))));});
   await page.locator('[data-go=records]').first().click();await page.locator('[data-go=cat3]').first().click();await page.locator('[data-go=meetings]').waitFor();
   assert.equal(await page.locator('#app button.tile').count(),1);
   await page.locator('[data-go=meetings]').click();
   const combined='التكليف وتوزيع المهام والوصف الوظيفي واللجان والفرق';
   const home=async semester=>{await page.locator('[data-hani-destination="home"]').click();await page.locator('[data-x12="semester"][data-n="'+semester+'"]').click();await page.waitForFunction(n=>Number(db.sem12)===n&&route==='home',semester);await page.evaluate(()=>HaniRawCentralSync.sync());await page.waitForFunction(async n=>{const r=await fetch('/api/signing/legacy-stage');if(!r.ok)return false;const p=(await r.json()).payload,first=n===1?p:p?.semStore12?.[1],second=n===2?p:p?.semStore12?.[2];return Number(p?.sem12)===n&&first?.meetings?.some(x=>x.id==='old-duty-meeting')},semester);await page.locator('[data-go=records]').first().click();await page.locator('[data-go=cat3]').first().click();await page.locator('[data-go=meetings]').click()};
   for(let semester=1;semester<=2;semester++){
    if(semester!==1){await home(semester);if(ctx===wc){const additions=[{id:'term-two-manual',period:2,title:'محضر الفصل الثاني التجريبي',date:'2027-03-01',people:[],agenda:'محضر للفصل الثاني'},{id:'misfiled-first-term',period:0,title:'محضر الفصل الأول المحفوظ سابقًا بمسار آخر',date:'2026-12-10',people:[],agenda:'محضر تاريخي لا يُنقل'}];await page.evaluate(async rows=>{db.meetings.push(...rows);await writeSchool49(db);await HaniRawCentralSync.sync();draw()},additions);await page.waitForFunction(async()=>{const r=await fetch('/api/signing/legacy-stage');if(!r.ok)return false;const p=(await r.json()).payload;return Number(p?.sem12)===2&&p.meetings?.some(x=>x.id==='term-two-manual')&&p.meetings?.some(x=>x.id==='misfiled-first-term')});}}
    assert.deepEqual(await page.locator('#app [data-meeting-period]').evaluateAll(xs=>xs.map(x=>Number(x.dataset.meetingPeriod))),[(semester-1)*2,(semester-1)*2+1]);assert.equal((await page.locator('#app').innerText()).includes('محضر الفصل الأول المحفوظ سابقًا بمسار آخر'),semester===1&&ctx!==wc);assert.equal(await page.getByRole('button',{name:'الفترة الأولى',exact:true}).count(),1);assert.equal(await page.getByRole('button',{name:'الفترة الثانية',exact:true}).count(),1);
    assert.equal(await page.evaluate(p=>HaniMeetingGroups.open({year:db.year,p,k:'meet',n:'اجتماع الاختبارات النهائية'}),semester===1?2:0),false);
    const enterPeriod=async period=>{
     await page.evaluate(()=>{window.__meetingRouteTrace=[];if(!window.__meetingRouteTraceBinding){window.__meetingRouteTraceBinding=true;for(const kind of ['pointerdown','pointerup','pointercancel','click'])document.addEventListener(kind,e=>{if(window.__meetingRouteTrace.length<30)window.__meetingRouteTrace.push([kind,route,db.sem12,HaniRawCentralSync.meetingPressActive(),e.target?.closest?.('button')?.textContent?.trim().slice(0,100)||e.target?.tagName]);},true);}});
     await page.getByRole('button',{name:period,exact:true}).click();
     const target='period'+((semester-1)*2+(period==='الفترة الثانية'?1:0));await page.waitForFunction(r=>route===r&&!!document.querySelector('#app [data-meeting-section=meet]'),target,{timeout:5000}).catch(async e=>{throw Error(e.message+' | '+JSON.stringify(await page.evaluate(()=>({route,semester:db.sem12,trace:window.__meetingRouteTrace,body:document.querySelector('#app')?.innerText.slice(0,450),sync:document.getElementById('hani-central-sync-state')?.textContent}))))});
    };
    if(ctx===ic&&semester===2){
     // Reproduce the observed WebKit sequence exactly: down/up, no click.
     // Moving/cancelling must not activate; ordinary keyboard click still works.
     const periodButton=page.locator('#app button[data-meeting-period="2"]');
     const press=async (button,mode)=>{await button.scrollIntoViewIfNeeded();await button.evaluate((b,mode)=>{const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;for(const type of ['pointerdown',mode==='cancel'?'pointercancel':mode==='move'?'pointermove':'pointerup',...(mode==='move'?['pointerup']:[])]){const moved=type==='pointermove';b.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:701,isPrimary:true,pointerType:'touch',button:0,clientX:x+(moved?30:0),clientY:y}));}},mode);};
     for(const mode of ['cancel','move']){await press(periodButton,mode);await page.waitForTimeout(400);assert.equal(await page.evaluate(()=>route),'meetings','cancelled or scrolling press must not open a period');}
     await press(periodButton,'drop-click');await page.waitForFunction(()=>route==='period2'&&!!document.querySelector('#app [data-meeting-section=meet]'));
     const sectionButton=page.locator('#app button[data-meeting-section="meet"]');
     await press(sectionButton,'drop-click');await page.waitForFunction(()=>route==='packs4998'&&draft?.p===2&&draft?.k==='meet');
     const groupButton=page.locator('#app button[data-meeting-group]').filter({hasText:'اجتماع الاختبارات النهائية'});await groupButton.waitFor();
     await press(groupButton,'drop-click');await page.waitForFunction(()=>route==='meetingForm'&&draft?.period===2&&draft?.readyTitle4998==='اجتماع الاختبارات النهائية');
     await page.evaluate(()=>back());await page.waitForFunction(()=>route==='packs4998');await page.evaluate(()=>back());await page.waitForFunction(()=>route==='period2');await page.evaluate(()=>back());await page.waitForFunction(()=>route==='meetings');
     await periodButton.focus();await periodButton.press('Enter');await page.waitForFunction(()=>route==='period2');await page.evaluate(()=>back());await page.waitForFunction(()=>route==='meetings');
     console.log('HANI_WEBKIT_PERIOD_SECTION_GROUP_LOST_CLICK_CANCEL_SCROLL_KEYBOARD_PASS');
    }
    for(let period of ['الفترة الأولى','الفترة الثانية']){
     await enterPeriod(period);
     assert.deepEqual(await page.locator('#app button.tile').allTextContents(),['الاجتماعات العامة',combined]);
     await page.evaluate(()=>back());
    }
    await enterPeriod('الفترة الأولى');
    await page.getByRole('button',{name:'الاجتماعات العامة',exact:true}).click();
    await page.waitForFunction(()=>route==='packs4998'&&draft?.k==='meet');
    const text=await page.locator('#app').innerText();assert.equal(text.includes('محضر يدوي محفوظ'),semester===1);assert.equal(text.includes('محضر الفصل الثاني التجريبي'),semester===2);
    assert.ok(await page.locator('[data-meeting-group]').evaluateAll(xs=>xs.every(x=>Math.floor(JSON.parse(x.dataset.meetingGroup).p/2)+1===Number(db.sem12))));
    await page.evaluate(()=>back());await page.evaluate(()=>back());
   }
   await home(1);
   assert.match(await page.locator('#app').innerText(),/محضر الفصل الأول المحفوظ سابقًا بمسار آخر/);
   assert.equal(await page.evaluate(()=>db.semStore12?.[2]?.meetings?.find(x=>x.id==='misfiled-first-term')?.agenda),'محضر تاريخي لا يُنقل');
   await page.getByRole('button',{name:'الفترة الأولى',exact:true}).click();
   await page.waitForFunction(()=>route==='period0'&&!!document.querySelector('#app [data-meeting-section=meet]'),{},{timeout:10000});
   assert.equal(await page.locator('#app button.tile').count(),2);
   await page.getByRole('button',{name:'الاجتماعات العامة',exact:true}).click();
   // WebKit can omit its native click; allow the guarded 200 ms navigation recovery to settle, never retry the click.
   await page.locator('#app button[data-meeting-group]').filter({hasText:'اجتماع الاختبارات النهائية'}).waitFor({state:'visible',timeout:500});
   assert.match(await page.locator('#app').innerText(),/اجتماع الاختبارات النهائية/);
   assert.match(await page.locator('#app').innerText(),/اجتماع متابعة الأداء والأعمال التحريرية/);assert.equal(await page.locator('#app button.tile').filter({hasText:/^مدونة السلوك الوظيفي —|^الدليل التنظيمي والإجرائي والصلاحيات —|^الاختبارات التحريرية —/}).count(),0);
   assert.doesNotMatch(await page.locator('#app').innerText(),/اجتماع تشكيل اللجان المدرسية|اجتماع توزيع المهام الإدارية|اجتماع التعريف بالأوصاف الوظيفية/);
   assert.equal(await page.locator('#app button.tile').filter({hasText:'محضر يدوي محفوظ'}).count(),1);
   const preview=page.locator('[data-template-preview="identity-13"]');await preview.waitFor();await preview.scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>document.querySelector('[data-template-preview="identity-13"]')?.naturalWidth>=848);await page.locator('.tile[data-meeting-group]').filter({hasText:'اجتماع الاختبارات النهائية'}).click();await assertMeetingDate(page);await page.evaluate(()=>back());
   await page.evaluate(()=>back());await page.getByRole('button',{name:combined,exact:true}).click();
   await page.locator('#app button[data-meeting-group]').filter({hasText:'وكيل المدرسة — محفوظ'}).waitFor({state:'visible',timeout:500});
   assert.deepEqual(await page.locator('.tile[data-meeting-group]').evaluateAll(nodes=>[...new Set(nodes.map(x=>JSON.parse(x.dataset.meetingGroup).k))].sort()),['comm','meet','role']);
   assert.equal(await page.locator('#app button.tile').filter({hasText:'تكليف يدوي محفوظ'}).count(),1);
   assert.equal(await page.locator('#app button.tile').filter({hasText:'محضر يدوي محفوظ'}).count(),0);
   assert.match(await page.locator('#app').innerText(),/معلم وكيل تجريبي/);
   await page.locator('.tile[data-meeting-group]').filter({hasText:/وكيل المدرسة — محفوظ/}).click();
   await page.getByRole('button',{name:'محضر قديم للوكيل',exact:true}).waitFor({state:'visible',timeout:500});
   assert.equal(await page.getByRole('button',{name:'محضر قديم للوكيل',exact:true}).count(),1);
   assert.equal(await page.getByRole('button',{name:'تكليف قديم للوكيل',exact:true}).count(),1);
   assert.equal(await page.getByRole('button',{name:'معاينة وتصدير الملف المتكامل',exact:true}).count(),1);
   assert.equal(await page.getByRole('button',{name:'حفظ وفتح الملف المتكامل',exact:true}).count(),0);
   await page.evaluate(()=>back());await page.locator('.tile[data-meeting-group]').filter({hasText:/الموجه الطلابي — جاهز للتعبئة/}).click();
    await page.waitForFunction(name=>route==='pack4998'&&draft?.n===name&&!!document.querySelector('#app .meeting4998-form input[name=groupAssignee4998]'),"الموجه الطلابي",{timeout:5000}).catch(async e=>{throw Error(e.message+' | '+JSON.stringify(await page.evaluate(()=>({route,draft,semester:db.sem12,trace:window.__meetingRouteTrace,body:document.querySelector('#app')?.innerText.slice(0,450),sync:document.getElementById('hani-central-sync-state')?.textContent}))))});
   assert.deepEqual(await page.locator('#app input[name=groupAssignee4998]:checked').evaluateAll(x=>x.map(y=>y.value)),['teacher-b']);
   assert.equal(await page.getByText('٣. المهام والاختصاصات',{exact:true}).count(),1);
   await page.evaluate(()=>back());await page.locator('.tile[data-meeting-group]').filter({hasText:/مدير المدرسة — جاهز للتعبئة/}).click();
    await page.waitForFunction(name=>route==='pack4998'&&draft?.n===name&&!!document.querySelector('#app .meeting4998-form input[name=groupAssignee4998]'),"مدير المدرسة",{timeout:5000}).catch(async e=>{throw Error(e.message+' | '+JSON.stringify(await page.evaluate(()=>({route,draft,semester:db.sem12,trace:window.__meetingRouteTrace,body:document.querySelector('#app')?.innerText.slice(0,450),sync:document.getElementById('hani-central-sync-state')?.textContent}))))});
   assert.deepEqual(await page.locator('#app input[name=groupAssignee4998]:checked').evaluateAll(x=>x.map(y=>y.value)),['principal']);
   await page.evaluate(()=>back());
   assert.equal(await page.locator('.tile[data-meeting-group]').filter({hasText:/وكيل المدرسة — محفوظ/}).count(),1);
   const committee=page.locator('.tile[data-meeting-group][data-group-template-preview="16"]');await committee.waitFor();await committee.scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>document.querySelector('[data-template-preview="identity-16"]')?.naturalWidth>=848);
   assert.match(await committee.innerText(),/ليست المستند الفعلي/);
   const meta=JSON.parse(await committee.getAttribute('data-meeting-group'));assert.deepEqual(meta,{year:'١٤٤٨',p:0,k:'comm',n:'اللجنة الإدارية'});assert.match(await committee.getAttribute('data-record-key'),/^meeting-group:/);
   assert.equal(await page.evaluate(o=>HaniMeetingGroups.open({...o,year:'invalid'}),meta),false);await committee.click();
   assert.match(await page.locator('#app').innerText(),/١\. محضر الاجتماع/);
   assert.match(await page.locator('#app').innerText(),/٢\. قرار التشكيل أو التكليف/);
   assert.match(await page.locator('#app').innerText(),/٣\. المهام والاختصاصات/);
   assert.deepEqual(await page.locator('#app input[name=groupAssignee4998]:checked').evaluateAll(x=>x.map(y=>y.value)),['principal','teacher-a','teacher-b']);assert.equal(await page.locator('#app input[name=groupAttendee4998]:checked').count(),0);assert.equal(await page.locator('#app input[name=groupAssignee4998][value=teacher-c]').count(),0);assert.equal(await page.locator('#app input[name=groupAttendee4998][value=teacher-c]').isEnabled(),true);assert.equal(await page.locator('#app input[name=groupAttendee4998][value=principal]').isEnabled(),true);assert.equal(await page.locator('#app input[name=groupAttendee4998]').count(),4);await assertMeetingDate(page);console.log('HANI_NUMERIC_HIJRI_MANAGER_MEETING_PICKER_PASS',ctx===wc?'Chromium':'WebKit');
   const thumbnail=page.locator('.meeting4998-preview img');await thumbnail.waitFor();await page.waitForFunction(()=>document.querySelector('.meeting4998-preview img')?.naturalWidth>=848);
   const sameUrl=page.url(),tabs=ctx.pages().length;await page.locator('.meeting4998-preview-action').click();await page.locator('.hani-shared-pdf-dialog[open] [data-pdf-rendered]').first().waitFor({timeout:30000});await closeShared(page);assert.equal(page.url(),sameUrl);assert.equal(ctx.pages().length,tabs);assert.equal(await page.locator('#app input[name=groupAttendee4998]').count(),4);assert.equal(await page.locator('#app .meeting4998-details[open]').count(),0);
   console.log('HANI_MANAGER_COMPACT_COMMITTEE_REAL_TEMPLATE_PREVIEW_PASS',ctx===wc?'Chromium':'WebKit');

   await page.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'comm',n:'لجنة التوجيه والإرشاد'}));assert.deepEqual(await page.locator('#app input[name=groupAssignee4998]:checked').evaluateAll(x=>x.map(y=>y.value)),['teacher-a','teacher-b']);assert.equal(await page.locator('#app input[name=groupAssignee4998][value=principal]').count(),0);assert.equal(await page.locator('#app input[name=groupAssignee4998][value=teacher-c]').count(),0);
   await page.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'comm',n:'فريق الأمن والسلامة'}));assert.deepEqual(await page.locator('#app input[name=groupAssignee4998]:checked').evaluateAll(x=>x.map(y=>y.value)),['teacher-a','teacher-b','teacher-c']);assert.equal(await page.locator('#app input[name=groupAttendee4998]:checked').count(),0);assert.equal(await page.locator('#app input[name=groupAssignee4998][value=principal]').count(),0);
   assert.deepEqual(await page.evaluate(()=>[db.meetings.length,db.duties.length]),[2,2]);
   console.log('HANI_MEETING_INTEGRATED_ROUTE_AND_ROLE_IDS_PASS',ctx===wc?'Chromium':'WebKit');
  }
  const created=wc.pages()[0],other=ic.pages()[0];
  // A real offline Home switch on Windows and an independent committed
  // period-0 meeting on iPad must not mix scopes when Windows reconnects.
  await created.locator('[data-hani-destination="home"]').click();await other.locator('[data-hani-destination="home"]').click();
  await created.evaluate(()=>HaniRawCentralSync.sync());await other.evaluate(()=>HaniRawCentralSync.sync());
  await wc.setOffline(true);
  await created.locator('[data-x12="semester"][data-n="2"]').click();await created.waitForFunction(()=>Number(db.sem12)===2&&route==='home');
  await other.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'meet',n:'اجتماع متابعة الأداء والأعمال التحريرية'}));
  await other.locator('[name=meetingPeople][value=teacher-b]').check();await other.locator('[name=review4991]').check();await other.getByRole('button',{name:'حفظ المحضر',exact:true}).click();await other.getByRole('button',{name:'إرسال ومتابعة التوقيع التتابعي المركزي'}).waitFor();
  const concurrent=await other.evaluate(()=>db.meetings.find(x=>x.title==='اجتماع متابعة الأداء والأعمال التحريرية'));assert.equal(concurrent.period,0);
  await other.evaluate(()=>HaniRawCentralSync.sync());await other.waitForFunction(async id=>{const r=await fetch('/api/signing/legacy-stage');return r.ok&&(await r.json()).payload.meetings.some(x=>x.id===id)},concurrent.id);await other.locator('[data-hani-destination="home"]').click();
  await wc.setOffline(false);await created.evaluate(()=>HaniRawCentralSync.sync());await created.waitForFunction(async id=>{const r=await fetch('/api/signing/legacy-stage');if(!r.ok)return false;const p=(await r.json()).payload;return Number(p.sem12)===2&&p.meetings?.some(x=>x.id==='term-two-manual')&&!p.meetings?.some(x=>x.id===id)&&p.semStore12?.[1]?.meetings?.some(x=>x.id===id)},concurrent.id);
  await created.locator('[data-x12="semester"][data-n="1"]').click();await created.waitForFunction(n=>Number(db.sem12)===n&&route==='home',1);await created.evaluate(()=>HaniRawCentralSync.sync());await created.waitForFunction(async id=>{const r=await fetch('/api/signing/legacy-stage');if(!r.ok)return false;const p=(await r.json()).payload;return Number(p.sem12)===1&&p.meetings?.some(x=>x.id===id)&&p.meetings?.some(x=>x.id==='old-duty-meeting')&&p.semStore12?.[2]?.meetings?.some(x=>x.id==='term-two-manual')},concurrent.id);
  console.log('HANI_REAL_WINDOWS_OFFLINE_TERM_SWITCH_IPAD_INDEPENDENT_MEETING_PASS');
  await created.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'role',n:'مدير المدرسة'}));
   assert.deepEqual(await created.locator('#app input[name=groupAssignee4998]:checked').evaluateAll(x=>x.map(y=>y.value)),['principal']);
   assert.equal(await created.locator('#app input[name=groupAttendee4998]:checked').count(),0);
   await created.getByLabel('راجعت البيانات الفعلية وأوافق على حفظها').check();
   await created.getByRole('button',{name:'حفظ وفتح الملف المتكامل',exact:true}).click();
   await created.waitForFunction(()=>db.meetings.some(m=>m.readyGroup4998==='director'));
   await created.getByRole('button',{name:'معاينة وتصدير الملف المتكامل',exact:true}).waitFor();
   const fresh=await created.evaluate(()=>{const m=db.meetings.find(m=>m.readyGroup4998==='director');const d=db.duties.find(d=>d.meetingId===m.id);return {m,d}});
   assert.equal(fresh.m.review4991,true);assert.deepEqual(fresh.m.people,[]);assert.equal(fresh.d.people[0].id,'principal');
   await created.evaluate(()=>HaniRawCentralSync.sync());
   await created.waitForFunction(async ({id,duty})=>{const r=await fetch('/api/signing/legacy-stage');if(!r.ok)return false;const p=(await r.json()).payload;return p?.meetings?.some(m=>m.id===id)&&p?.duties?.some(d=>d.id===duty&&d.meetingId===id)}, {id:fresh.m.id,duty:fresh.d.id});
   const stored=await stage.read(owner);console.log('HANI_SEMESTER_SNAPSHOT',JSON.stringify({active:stored.payload.sem12,activeIds:stored.payload.meetings.map(x=>[x.id,x.period]),inactiveIds:Object.fromEntries(Object.entries(stored.payload.semStore12||{}).map(([k,v])=>[k,v.meetings?.map(x=>[x.id,x.period])]))}));for(let m of seed.meetings)assert.deepEqual(stored.payload.meetings.find(x=>x.id===m.id),m);for(let d of seed.duties)assert.deepEqual(stored.payload.duties.find(x=>x.id===d.id),d);
   assert.equal(stored.payload.duties.some(d=>d.meetingId===fresh.m.id),true);
   const req=created.getByRole('button',{name:'إرسال ومتابعة التوقيع التتابعي المركزي',exact:true});
   await req.click();await created.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).click().catch(async e=>{throw Error(e.message+' | central signing status: '+await created.locator('dialog[open] [role=status]').allTextContents())});
   await created.getByText('تم حفظ طلب التوقيع التتابعي — بانتظار التوقيعات',{exact:true}).waitFor();
   const getRecord=async id=>{const crypto=require('node:crypto'),ref='v5-meeting-'+crypto.createHash('sha256').update(owner.id+'\n'+id).digest('hex');const r=await created.request.get(origin+'/api/signing/records/'+ref,{headers:{'X-Hani-Role':'manager'}});assert.equal(r.status(),200);return r.json()};
   let record=await getRecord(fresh.m.id);assert.match(String(record.transactionNumber),/^[1-9][0-9]*$/);const confirmedNumber=(await pool.query('SELECT number::text AS number FROM hani_document_numbers WHERE school=$1 AND reference=$2',['raw-sync-fixture',record.id])).rows[0].number;assert.equal(String(record.transactionNumber),confirmedNumber);assert.ok(record.body.includes('رقم الاجتماع: '+confirmedNumber));assert.deepEqual(record.slots.map(x=>[x.id,x.role,x.account]),[['duty-1','manager',owner.id],['manager','manager',owner.id]]);assert.match(record.body,/القرارات والتكليفات المرتبطة/);
   // Open the actual raw manager meeting request through the same protected module
   // as the tasks centre, without opening another tab or a generic login.
   const rawURL=created.url(),rawTabs=wc.pages().length;
   await created.getByRole('button',{name:'فتح الطلب والتوقيعات والتصدير',exact:true}).click();
   const mounted=created.locator('#hani-app-module-panel iframe');
   await mounted.waitFor({state:'visible',timeout:30000});const target=new URL(await mounted.getAttribute('src'),origin);
   assert.equal(target.pathname,'/hani-sequential-ui.html');assert.equal(target.searchParams.get('role'),'manager');assert.equal(target.searchParams.get('fromTasks'),'1');assert.equal(target.searchParams.get('record'),record.id);
   const exactManager=created.frameLocator('#hani-app-module-panel iframe');
   await exactManager.locator('#source-preview').waitFor({state:'visible',timeout:30000});assert.equal(await exactManager.locator('#connection').isVisible(),false);assert.equal(created.url(),rawURL);assert.equal(wc.pages().length,rawTabs);
   await exactManager.locator('.hani-floating-back').click();await mounted.waitFor({state:'detached',timeout:20000});await created.locator('[data-meeting-sign-dialog]').waitFor({state:'detached'});console.log('HANI_RAW_MEETING_EXACT_MANAGER_TASK_ROUTE_PASS');
   await req.click();await created.getByText(/الطلب محفوظ في المحرك المركزي/).waitFor().catch(async e=>{throw Error(e.message+' | status: '+await created.locator('dialog[open] [role=status]').allTextContents())});assert.equal(await created.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).count(),0);assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_sign_records WHERE id=$1',[record.id])).rows[0].n,1);assert.equal((await getRecord(fresh.m.id)).transactionNumber,confirmedNumber);console.log('HANI_NUMBERED_MEETING_EXACT_IDEMPOTENT_SEND_PASS');
   await created.locator('dialog[open]').getByRole('button',{name:'إغلاق',exact:true}).click();await created.locator('[data-meeting-sign-dialog]').waitFor({state:'detached'});
   await created.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'role',n:'الموجه الطلابي'}));
   assert.equal(await created.locator('#app input[name=groupAttendee4998]:checked').count(),0);await created.locator('#app input[name=groupAttendee4998][value=teacher-b]').check();
   await created.getByText('محاور الاجتماع والتوصيات والقرارات',{exact:true}).click();await created.getByText('عرض أو تعديل المهام',{exact:true}).click();await created.getByLabel('القرارات الفعلية').fill('fixture-decision-unique');
   await created.getByLabel('المهام',{exact:true}).fill('fixture-duty-unique');
   assert.equal(await created.locator('dialog[open]').count(),0);
   assert.deepEqual(await created.evaluate(()=>({bodyFixed:document.body.style.position==='fixed',htmlLocked:document.documentElement.style.overflow==='hidden',inert:document.getElementById('app').hasAttribute('inert')})),{bodyFixed:false,htmlLocked:false,inert:false});
   const roleReview=created.getByLabel('راجعت البيانات الفعلية وأوافق على حفظها');
   try{await roleReview.check()}catch(e){console.log('HANI_REVIEW_VIEWPORT_DIAGNOSTIC',await roleReview.evaluate(el=>({rect:el.getBoundingClientRect().toJSON(),parent:el.parentElement.getBoundingClientRect().toJSON(),viewport:[innerWidth,innerHeight],scroll:[scrollX,scrollY],bodyStyle:document.body.getAttribute('style'),htmlStyle:document.documentElement.getAttribute('style'),scrollSize:[document.documentElement.scrollWidth,document.documentElement.scrollHeight]})));throw e}
   await created.getByRole('button',{name:'حفظ وفتح الملف المتكامل',exact:true}).click();
   await created.getByRole('button',{name:'إرسال ومتابعة التوقيع التتابعي المركزي',exact:true}).waitFor();
   const teacherMeeting=await created.evaluate(()=>db.meetings.find(x=>x.readyGroup4998==='integrated'));
   await created.evaluate(()=>HaniRawCentralSync.sync());await created.waitForFunction(async id=>{const r=await fetch('/api/signing/legacy-stage');return r.ok&&(await r.json()).payload?.meetings?.some(m=>m.id===id)},teacherMeeting.id);
   await req.click();await created.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).click();
   await created.getByText('تم حفظ طلب التوقيع التتابعي — بانتظار التوقيعات',{exact:true}).waitFor();
   record=await getRecord(teacherMeeting.id);assert.deepEqual(record.slots.map(x=>[x.id,x.role,x.account]),[['attendance-1','teacher',teacherId],['duty-1','teacher',teacherId],['manager','manager',owner.id]]);
   assert.match(record.body,/معلم مرشد تجريبي/);assert.match(record.body,/القرارات والتكليفات المرتبطة/);assert.match(record.body,/^اجتماع التعريف بالأوصاف الوظيفية/);
   const {PDFDocument}=require('pdf-lib'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
   const exactBytes=fs.readFileSync(path.join(__dirname,'../templates4985/identity-14.pdf'));const expectedHash=createHash('sha256').update(exactBytes).digest('hex');assert.ok(record.body.includes('SHA256:'+expectedHash));
   const teacherToken=await auth.login(teacherId,teacher.password),managerToken=await auth.issue(owner.id),recordRoute='/api/signing/records/'+record.id;
   const call=(token,url,b)=>fetch(origin+url,{method:b?'POST':'GET',headers:{Authorization:'Bearer '+token,...(b?{'Content-Type':'application/json'}:{})},body:b?JSON.stringify(b):undefined});
   const pdfCheck=async(token,p,subject)=>{const res=await call(token,p);assert.equal(res.status,200,p);const bytes=Buffer.from(await res.arrayBuffer()),pdf=await PDFDocument.load(bytes);assert.match(pdf.getSubject(),subject);assert.ok(pdf.getPageCount()>=3);assert.equal(pdf.getForm().getFields().length,0);
     const result=spawnSync('pdftotext',['-raw','-','-'],{input:bytes,encoding:'utf8'});assert.equal(result.status,0);if(subject.source.includes('\\d+'))assert.match(result.stdout,/fixture-general-decision/);else{assert.match(result.stdout,/fixture-decision-unique/);assert.match(result.stdout,/fixture-duty-unique/)}return bytes};
   const preview=await pdfCheck(teacherToken,recordRoute+'/preview-pdf?version='+record.version,/Unapproved preview identity 14/);
   assert.equal(record.slots.every(x=>x.ink===null),true);
   const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};
   const change=async(token,kind,b)=>{const res=await call(token,recordRoute+'/'+kind,b);assert.equal(res.status,200,kind);return res.json()};
   record=await change(teacherToken,'sign',{version:record.version,slot:'attendance-1',ink,method:'remote',size:1});
   record=await change(teacherToken,'sign',{version:record.version,slot:'duty-1',ink:{version:1,strokes:[{width:.02,points:[[.2,.1],[.6,.7]]}]},method:'remote',size:1});
   await pdfCheck(managerToken,recordRoute+'/preview-pdf?version='+record.version,/Unapproved preview identity 14/);
   record=await change(managerToken,'sign',{version:record.version,slot:'manager',ink,method:'remote',size:1});
   assert.equal(record.approval.method,'all-required-signatures-v1');assert.equal((await call(managerToken,recordRoute+'/approve',{version:record.version})).status,409);
   assert.deepEqual(record.slots.map(x=>x.signedBy),[teacherId,teacherId,owner.id]);
   const signed=await pdfCheck(managerToken,recordRoute+'/pdf',new RegExp('Approved identity 14.*'+record.approval.digest));assert.notDeepEqual(signed,preview);
   const repeat=await call(managerToken,recordRoute+'/pdf');assert.deepEqual(Buffer.from(await repeat.arrayBuffer()),signed);
   console.log('HANI_RAW_GROUP_CENTRAL_SIGNING_EXACT_IDS_APPROVED_TEMPLATE_FULL_PDF_ARCHIVE_PASS');
   await created.locator('dialog[open]').getByRole('button',{name:'إغلاق',exact:true}).click();await created.locator('[data-meeting-sign-dialog]').waitFor({state:'detached'});
   await created.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'comm',n:'اللجنة الإدارية'}));
   assert.equal(await created.locator('#app input[name=groupAssignee4998][value="teacher-b"]').isChecked(),true);await created.getByLabel('راجعت الشواغر والعدد الناقص الظاهر؛ لا أعتبرها عضويات مكتملة').check();await created.locator('#app input[name=groupAttendee4998][value="teacher-b"]').check();await created.locator('#app input[name=groupAttendee4998][value="teacher-c"]').check();await created.locator('#app input[name=groupAttendee4998][value="principal"]').check();
   await created.getByText('محاور الاجتماع والتوصيات والقرارات',{exact:true}).click();await created.getByText('عرض أو تعديل المهام',{exact:true}).click();await created.getByLabel('القرارات الفعلية').fill('fixture-decision-unique');await created.getByLabel('المهام',{exact:true}).fill('fixture-duty-unique');
   await created.getByLabel('راجعت البيانات الفعلية وأوافق على حفظها').check();await created.getByRole('button',{name:'حفظ وفتح الملف المتكامل',exact:true}).click();
   await req.waitFor();const committeeMeeting=await created.evaluate(()=>db.meetings.find(x=>x.title==='اجتماع اللجنة الإدارية'));
   await created.evaluate(()=>HaniRawCentralSync.sync());await created.waitForFunction(async id=>{const r=await fetch('/api/signing/legacy-stage');return r.ok&&(await r.json()).payload?.meetings?.some(m=>m.id===id)},committeeMeeting.id);
   await req.click();await created.getByText(/لم يرتبط بحساب بوابة بعد: معلم وكيل تجريبي/).waitFor();assert.equal(await created.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).count(),0);
   await created.locator('dialog[open]').getByRole('button',{name:'إغلاق',exact:true}).click();await created.locator('[data-meeting-sign-dialog]').waitFor({state:'detached'});
   const deputy=await generated('teacher-a');deputyId=deputy.target;assert.equal((await auth.verify(await auth.login(deputyId,deputy.password))).id,deputyId);
   await req.click();await created.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).click();await created.getByText('تم حفظ طلب التوقيع التتابعي — بانتظار التوقيعات',{exact:true}).waitFor();
   let committeeRecord=await getRecord(committeeMeeting.id);assert.match(committeeRecord.body,/^اجتماع اللجنة الإدارية/);assert.match(committeeRecord.body,/التشكيل وفق الدليل ص 17/);assert.equal(committeeMeeting.committeeChair4998.id,'principal');
   const expected=[['attendance-1',owner.id],['attendance-2',teacherId],['attendance-3',invitedId],['duty-1',owner.id],['duty-2',deputyId],['duty-3',teacherId],['manager',owner.id]];
   assert.deepEqual(committeeRecord.slots.map(x=>[x.id,x.account]),expected);assert.deepEqual(committeeMeeting.people.map(x=>x.id),['principal','teacher-b','teacher-c']);const duty=await created.evaluate(()=>db.duties.find(x=>x.title==='مهام واختصاصات اللجنة الإدارية'));assert.ok(!duty.people.some(x=>x.id==='teacher-c'));assert.ok(duty.people.some(x=>x.id==='teacher-a'));assert.match(committeeRecord.body,/الحاضرون:[\s\S]*معلم صحي تجريبي[\s\S]*المقرون بالمهام والمسؤوليات:[\s\S]*معلم وكيل تجريبي/);
   const invitedToken=await auth.login(invitedId,invited.password),deputyToken=await auth.login(deputyId,deputy.password),committeeRoute='/api/signing/records/'+committeeRecord.id;
   const forged=await call(managerToken,'/api/signing/records',{id:committeeRecord.id,body:committeeRecord.body,slots:committeeRecord.slots.map(({id,account,role})=>({id,account:id==='duty-2'?invitedId:account,role}))});assert.equal(forged.status,409);
   const wrong=await call(invitedToken,committeeRoute+'/sign',{version:committeeRecord.version,slot:'attendance-1',ink,method:'remote',size:1});assert.equal(wrong.status,403);
   const pre=await pdfCheck(teacherToken,committeeRoute+'/preview-pdf?version='+committeeRecord.version,/Unapproved preview identity 16/);
   const signers=[managerToken,teacherToken,invitedToken,managerToken,deputyToken,teacherToken,managerToken];
   async function portalSign(engine,token,slot,expectedText){
     const ctx=await engine.newContext({viewport:{width:1024,height:768}});try{await ctx.addCookies([{name:'hani_session',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();await page.goto(origin+'/hani-sequential-ui.html?portal=1&record='+committeeRecord.id);
     await page.locator('#sign').waitFor({state:'visible'});assert.match(await page.locator('#state').innerText(),new RegExp(expectedText));assert.equal(await page.locator('#sign').innerText(),'حفظ '+expectedText);assert.match(await page.locator('#state').innerText(),/معلم مرشد تجريبي/);
     const pad=page.locator('#pad');await pad.scrollIntoViewIfNeeded();const box=await pad.boundingBox();assert.ok(box.width>100&&box.height>80);await page.mouse.move(box.x+box.width*.2,box.y+box.height*.25);await page.mouse.down();await page.mouse.move(box.x+box.width*.55,box.y+box.height*.65,{steps:5});await page.mouse.up();const answer=page.waitForResponse(r=>r.url().endsWith(committeeRoute+'/sign')&&r.request().method()==='POST');await page.locator('#sign').click();const result=await answer;assert.equal(result.status(),200);const signed=await result.json();assert.equal(signed.slots.find(s=>s.id===slot).signedBy,teacherId);console.log('HANI_COMMITTEE_PURPOSE_PORTAL_REAL_INK_PASS',slot);return signed;}finally{await ctx.close()}
   }
   for(let i=0;i<expected.length;i++){const [slot,account]=expected[i];const thisInk={version:1,strokes:[{width:.01,points:[[.1,i/10+.1],[.4,i/10+.2]]}]};if(slot==='attendance-2'||slot==='duty-3'){committeeRecord=await portalSign(slot==='attendance-2'?win:ipad,teacherToken,slot,slot==='attendance-2'?'توقيع الحضور الفعلي':'توقيع إقرار المهام والمسؤوليات');assert.ok(committeeRecord.slots[i].ink.strokes.length)}else{const signedSlot=await call(signers[i],committeeRoute+'/sign',{version:committeeRecord.version,slot,ink:thisInk,method:'remote',size:1});assert.equal(signedSlot.status,200,slot);committeeRecord=await signedSlot.json();assert.deepEqual(committeeRecord.slots[i].ink,thisInk);}assert.equal(committeeRecord.slots[i].signedBy,account);if(i===2){const early=await call(managerToken,committeeRoute+'/approve',{version:committeeRecord.version});assert.equal(early.status,409);}}
   assert.equal(committeeRecord.approval.method,'all-required-signatures-v1');assert.equal((await call(managerToken,committeeRoute+'/approve',{version:committeeRecord.version})).status,409);assert.deepEqual(committeeRecord.slots.map(x=>x.signedBy),expected.map(x=>x[1]));const html=require('../server-development/v5-meeting-pdf.cjs').meetingHtml(committeeRecord);assert.match(html,/توقيعات الحضور الفعلي/);assert.match(html,/توقيعات إقرار المهام والمسؤوليات/);assert.match(html,/توقيع المدير على المحضر/);assert.doesNotMatch(html,/اعتماد المدير — مستقل/);assert.equal((html.match(/<svg/g)||[]).length,7);const final=await pdfCheck(managerToken,committeeRoute+'/pdf',new RegExp('Approved identity 16.*'+committeeRecord.approval.digest));assert.notDeepEqual(final,pre);const repeated=await call(managerToken,committeeRoute+'/pdf');assert.deepEqual(Buffer.from(await repeated.arrayBuffer()),final);
   const reopened=await call(managerToken,committeeRoute+'/reopen',{version:committeeRecord.version,reason:'fixture-new-version'});assert.equal(reopened.status,200);const rr=await reopened.json();assert.equal(rr.history.length,1);assert.equal(rr.slots.every(x=>!x.ink),true);const historical=await call(managerToken,committeeRoute+'/pdf?version='+committeeRecord.version);assert.deepEqual(Buffer.from(await historical.arrayBuffer()),final);
   console.log('HANI_COMMITTEE_DISTINCT_ATTENDANCE_DUTY_AND_MANAGER_SEVEN_SIGNATURES_PDF_ARCHIVE_PASS');
   console.log('HANI_RAW_COMMITTEE_EXACT_APPROVED_PDF_FULL_DUTY_PASS');
   // Actual ordinary meeting form, exact generated teacher identity and protected PDF.
   await created.locator('dialog[open]').getByRole('button',{name:'إغلاق',exact:true}).click();await created.locator('[data-meeting-sign-dialog]').waitFor({state:'detached'});
   await created.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'meet',n:'اجتماع الاختبارات النهائية'}));
   assert.equal(await created.locator('#editor input[name=meetingPeople]:checked').count(),0);assert.equal(await created.locator('#editor input[name=meetingPeople]').count(),4);assert.equal(await created.locator('#editor button[type=submit]').count(),1);assert.equal(await created.locator('#editor .use35').count(),0);assert.equal(await created.locator('#editor [name=number],#editor [name=period],#editor [name=extraMeetingPeople]').count(),0);
   const previewUrl=created.url();await created.locator('#editor [name=meetingPeople][value=teacher-b]').check();await created.locator('#editor .meeting4998-preview-action').click();await created.locator('.hani-shared-pdf-dialog[open] [data-pdf-rendered]').first().waitFor({timeout:30000});await closeShared(created);assert.equal(created.url(),previewUrl);assert.ok(await created.locator('#editor [name=meetingPeople][value=teacher-b]').isChecked());
   await created.locator('#editor [name=meetingPeople][value=teacher-a]').uncheck();
   await created.locator('#editor [name=meetingPeople][value=teacher-c]').uncheck();
   await created.locator('#editor [name=meetingPeople][value=teacher-b]').check();
   await created.locator('#editor details summary').filter({hasText:'محاور الاجتماع والتوصيات والقرارات'}).click();await created.locator('#editor [name=decisions4991]').fill('fixture-general-decision');
   await created.locator('#editor [name=review4991]').check();
   await created.locator('#editor button[type=submit]').click();
   await req.waitFor();
   const general=await created.evaluate(()=>db.meetings.find(x=>x.title==='اجتماع الاختبارات النهائية'));assert.ok(general);assert.equal(general.people.length,1);
   await created.evaluate(()=>HaniRawCentralSync.sync());
   await created.waitForFunction(async id=>{const r=await fetch('/api/signing/legacy-stage');return r.ok&&(await r.json()).payload?.meetings?.some(m=>m.id===id)},general.id);
   assert.equal(await created.locator('[data-sign4951]').count(),0);
   await req.click();await created.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).click();await created.getByText('تم حفظ طلب التوقيع التتابعي — بانتظار التوقيعات',{exact:true}).waitFor();
   let generalRecord=await getRecord(general.id);assert.match(generalRecord.body,/مسار التوقيعات: حضور \/ توقيع المدير/);assert.equal(generalRecord.meetingCompletion.mode,'all-required-signatures-v1');assert.deepEqual(generalRecord.slots.map(x=>[x.id,x.account]),[['attendance-1',teacherId],['manager',owner.id]]);
   const generalRoute='/api/signing/records/'+generalRecord.id;await pdfCheck(teacherToken,generalRoute+'/preview-pdf?version='+generalRecord.version,/Unapproved preview identity \d+/);
   await created.locator('dialog[open]').getByRole('button',{name:'إغلاق',exact:true}).click();await created.locator('[data-meeting-sign-dialog]').waitFor({state:'detached'});
   // Hold the actual central PDF response, update a relevant same-view
   // preference on Mرفقي, and require a true redraw while it is in flight.
   // The exact logical record request must survive that DOM replacement.
   const heldPreview=async({leave=false}={})=>{
    const match=url=>url.pathname===generalRoute+'/preview-pdf';let release,started,held=false;const gate=new Promise(r=>release=r),entered=new Promise(r=>started=r);
    const handler=async route=>{if(!held){held=true;started();await gate;}await route.continue()};
    await created.route(match,handler);
    try{
     await created.evaluate(()=>window.__previewBackgroundNode=document.querySelector('#app').firstElementChild);
     await created.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'meet',n:'اجتماع الاختبارات النهائية'}));let timer;await Promise.race([entered,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('The exact central preview request did not start')),15000))]).finally(()=>clearTimeout(timer));
     if(leave){await created.locator('[data-hani-destination="home"]').click();await created.waitForFunction(()=>route==='home');}
     else{
      const label='مزامنة معاينة اجتماع تجريبية';let written=false;for(let i=0;i<5&&!written;i++){const snap=await stage.read(owner);try{await stage.write(owner,{revision:snap.revision,expectedAccount:owner.id,payload:{...snap.payload,favorite4987:[...(snap.payload.favorite4987||[]).filter(x=>x.id!=='r:records'),{id:'r:records',label}]}});written=true}catch(e){if(e.status!==409)throw e;}}assert.equal(written,true);
      await created.evaluate(()=>HaniRawCentralSync.sync());await created.waitForFunction(v=>db.favorite4987?.some(x=>x.id==='r:records'&&x.label===v)&&!window.__previewBackgroundNode.isConnected&&route==='meetingSaved4998',label);
     }
     const response=created.waitForResponse(r=>r.url().includes(generalRecord.id+'/preview-pdf?version=')&&r.ok()),verified=created.waitForResponse(r=>new URL(r.url()).pathname===generalRoute&&r.request().method()==='GET'&&r.ok());release();await response;await verified;
     if(leave){await created.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await created.locator('.hani-shared-pdf-dialog[open]').count(),0);assert.equal(await created.evaluate(()=>route),'home');console.log('HANI_MEETING_PREVIEW_ACTUAL_HOME_NAVIGATION_CANCELS_PENDING_EXACT_PDF');}
     else{await created.locator('.hani-shared-pdf-dialog[open] [data-pdf-rendered]').first().waitFor({timeout:30000});console.log('HANI_MEETING_PREVIEW_SURVIVES_ACTUAL_SAME_VIEW_CENTRAL_REDRAW');}
    }finally{release();await created.unroute(match,handler);}
   };
   await heldPreview();assert.match(await created.locator('.hani-shared-pdf-dialog h2').textContent(),/بانتظار توقيعات الحضور/);await created.locator('.hani-shared-pdf-dialog').getByRole('button',{name:'متابعة التوقيعات',exact:true}).waitFor();await closeShared(created);
   await req.click();await created.getByText(/الطلب محفوظ في المحرك المركزي/).waitFor();
   // Use the actual protected teacher signing UI in this same browser test.
   const gc=await ipad.newContext({...devices['iPad Mini']});try{await gc.addCookies([{name:'hani_session',value:teacherToken,url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await gc.newPage();await page.goto(origin+'/hani-sequential-ui.html?portal=1&record='+generalRecord.id);await page.locator('#sign').waitFor({state:'visible'});assert.match(await page.locator('#state').innerText(),/توقيع الحضور الفعلي/);const pad=page.locator('#pad');await pad.scrollIntoViewIfNeeded();const b=await pad.boundingBox();await page.mouse.move(b.x+b.width*.2,b.y+b.height*.25);await page.mouse.down();await page.mouse.move(b.x+b.width*.55,b.y+b.height*.65,{steps:5});await page.mouse.up();const answer=page.waitForResponse(r=>r.url().endsWith(generalRoute+'/sign')&&r.request().method()==='POST');await page.locator('#sign').click();const result=await answer;assert.equal(result.status(),200);generalRecord=await result.json();}finally{await gc.close()}
   assert.equal(generalRecord.slots[0].signedBy,teacherId);assert.equal(generalRecord.approval,null);// Deterministically occupy both existing renderer slots with actual WeasyPrint
   // preview jobs in the same process as the HTTP approval (not a mock). This
   // previously produces 503 even though the sequential signatures are valid.
   const previewHtml=require('../server-development/v5-meeting-pdf.cjs').meetingHtml(generalRecord,{preview:true}),renderHtml=require('../server-development/accountability-pdf.cjs').renderHtml;
   const occupied=Promise.all([renderHtml(previewHtml),renderHtml(previewHtml)]);occupied.catch(()=>{});
   let approvedGeneral=await call(managerToken,generalRoute+'/sign',{version:generalRecord.version,slot:'manager',ink,method:'remote',size:1});assert.equal(approvedGeneral.status,200,'Last signature and official archive while two PDF previews render: '+(approvedGeneral.ok?'':await approvedGeneral.text()));
   for(const bytes of await occupied)assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
   console.log('HANI_OFFICIAL_APPROVAL_DURING_TWO_REAL_PDF_RENDERS_PASS');generalRecord=await approvedGeneral.json();assert.equal(generalRecord.approval.method,'all-required-signatures-v1');assert.ok(require('../server-development/sequential-policy.cjs').verify(generalRecord));assert.equal((await call(managerToken,generalRoute+'/approve',{version:generalRecord.version})).status,409);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_sign_pdf_archive WHERE record=$1',[generalRecord.id])).rows[0].n,1);const archived=await pdfCheck(managerToken,generalRoute+'/pdf',new RegExp('Approved identity \\d+.*'+generalRecord.approval.digest));assert.deepEqual(Buffer.from(await (await call(managerToken,generalRoute+'/pdf')).arrayBuffer()),archived);
   await created.locator('dialog[open]').getByRole('button',{name:'إغلاق',exact:true}).click();await created.locator('[data-meeting-sign-dialog]').waitFor({state:'detached'});await req.click();await created.getByText(/الطلب محفوظ في المحرك المركزي/).waitFor().catch(async e=>{throw Error(e.message+' | status: '+await created.locator('dialog[open] [role=status]').allTextContents())});assert.equal(await created.getByRole('button',{name:'إنشاء طلب التوقيع التتابعي',exact:true}).count(),0);
   
   await created.locator('dialog[open]').getByRole('button',{name:'إغلاق',exact:true}).click();await created.locator('[data-meeting-sign-dialog]').waitFor({state:'detached'});const centralResponse=created.waitForResponse(r=>r.url().includes(generalRecord.id+'/preview-pdf?version=')&&r.ok());await created.locator('.meeting4998-preview-action').click();const exactPdf=await centralResponse;assert.deepEqual(await exactPdf.body(),archived);await created.locator('.hani-shared-pdf-dialog[open] [data-pdf-rendered]').first().waitFor({timeout:30000});await closeShared(created);assert.equal(created.url(),previewUrl);const direct=created.waitForResponse(r=>r.url().includes(generalRecord.id+'/preview-pdf?version=')&&r.ok());await created.evaluate(()=>HaniMeetingGroups.open({year:db.year,p:0,k:'meet',n:'اجتماع الاختبارات النهائية'}));assert.deepEqual(await (await direct).body(),archived);await created.locator('.hani-shared-pdf-dialog[open] [data-pdf-rendered]').first().waitFor({timeout:30000});assert.match(await created.locator('.hani-shared-pdf-dialog h2').textContent(),/مكتمل بالتوقيعات/);assert.equal(await created.locator('.hani-shared-pdf-dialog').getByRole('button',{name:'متابعة التوقيعات والاعتماد'}).count(),0);await created.locator('.hani-shared-pdf-dialog').getByRole('button',{name:'تعديل المستند وإعادة التوقيعات'}).waitFor({state:'visible'});await closeShared(created);console.log('HANI_MANAGER_COMPACT_GENERAL_REAL_ARCHIVED_PDF_PREVIEW_CORRECTION_ACTION_PASS');
   await heldPreview({leave:true});
   // Issue an exact central native letter in term one, then switch through
   // the actual manager Home control. Old exact IDs still work, but only
   // their original semantic bucket may be amended.
   const letter={id:'historical-letter-fixture',assignment:false,title:'Synthetic semester archive letter',recipient:'Synthetic recipient',body:'Synthetic body',tableV1:{version:1,rows:[[{text:'Teacher signature',signer:{role:'teacher',account:teacherId,sourceStaff:'teacher-b'}}]]}};
   const append=()=>call(managerToken,'/api/signing/legacy-stage/letter',{expectedAccount:owner.id,letter});
   const issuedResp=await append();assert.equal(issuedResp.status,200,await issuedResp.clone().text());const issued=await issuedResp.json();
   await created.evaluate(()=>HaniRawCentralSync.sync());await created.waitForFunction(id=>db.letters.some(x=>x.id===id),letter.id).catch(async e=>{throw Error(e.message+' | '+JSON.stringify(await created.evaluate(()=>({route,draft:!!draft,renderedDraft:!!renderedDraft,forms:document.querySelectorAll('#app form,#app #editor,#app .meeting4998-form').length,dialogs:document.querySelectorAll('dialog[open]').length,focus:document.activeElement?.tagName,sync:document.getElementById('hani-central-sync-state')?.textContent,sem:db.sem12,letterIds:db.letters.map(x=>x.id)}))))});
   await created.locator('[data-x12="semester"][data-n="2"]').click();
   await created.waitForFunction(()=>route==='home'&&Number(db.sem12)===2);
   await created.evaluate(()=>HaniRawCentralSync.sync());
   await created.waitForFunction(async({mid,lid})=>{const r=await fetch('/api/signing/legacy-stage');if(!r.ok)return false;const p=(await r.json()).payload;return Number(p.sem12)===2&&p.semStore12?.[1]?.meetings?.some(x=>x.id===mid)&&p.semStore12?.[1]?.letters?.some(x=>x.id===lid)&&!p.meetings.some(x=>x.id===mid)&&!p.letters.some(x=>x.id===lid)},{mid:general.id,lid:letter.id});
   const oldTerm=(await stage.read(owner)).payload,activeBefore=JSON.stringify({meetings:oldTerm.meetings,letters:oldTerm.letters,duties:oldTerm.duties}),oldVersion=generalRecord.version;
   assert.deepEqual(Buffer.from(await (await call(teacherToken,generalRoute+'/pdf?version='+oldVersion)).arrayBuffer()),archived);
   const foreign=await call(await auth.issue('raw-sync-foreign'),generalRoute+'/pdf?version='+oldVersion);assert.equal(foreign.status,404);
   const correctionResponse=await call(managerToken,generalRoute+'/reissue');assert.equal(correctionResponse.status,200,await correctionResponse.clone().text());const correction=await correctionResponse.json();
   const reissued=await call(managerToken,generalRoute+'/reissue',{version:correction.version,expectedAccount:owner.id,requestId:require('node:crypto').randomUUID(),reason:'Synthetic historical correction',fields:{...correction.fields,decisions:correction.fields.decisions+'\nHistorical correction'}});
   assert.equal(reissued.status,200,await reissued.clone().text());let revised=await reissued.json();
   assert.equal(revised.id,generalRecord.id);assert.equal(revised.transactionNumber,generalRecord.transactionNumber);assert.deepEqual(revised.history.at(-1).snapshot.slots,generalRecord.slots);assert.ok(revised.slots.every(x=>!x.ink));
   assert.deepEqual(Buffer.from(await (await call(managerToken,generalRoute+'/pdf?version='+oldVersion)).arrayBuffer()),archived);
   const newSign=await call(teacherToken,generalRoute+'/sign',{version:revised.version,slot:'attendance-1',ink,method:'remote',size:1});assert.equal(newSign.status,200,await newSign.clone().text());revised=await newSign.json();assert.equal(revised.slots[0].signedBy,teacherId);
   const lateManagerSign=await call(managerToken,generalRoute+'/sign',{version:revised.version,slot:'manager',ink,method:'remote',size:1});assert.equal(lateManagerSign.status,200);revised=await lateManagerSign.json();assert.equal(revised.approval.method,'all-required-signatures-v1');assert.equal((await call(managerToken,generalRoute+'/approve',{version:revised.version})).status,409);
   assert.deepEqual(Buffer.from(await (await call(managerToken,generalRoute+'/pdf?version='+oldVersion)).arrayBuffer()),archived);
   const cancellable=await getRecord(fresh.m.id);assert.ok(!cancellable.approval);const cancel=await call(managerToken,'/api/signing/records/'+cancellable.id+'/cancel',{version:cancellable.version,reason:'Synthetic historical pending cancellation'});assert.equal(cancel.status,200,await cancel.clone().text());const cancelled=await cancel.json();assert.equal(cancelled.id,cancellable.id);
   const retryLetter=await append();assert.equal(retryLetter.status,200,await retryLetter.clone().text());assert.deepEqual(await retryLetter.json(),issued);
   const differingLetter=await call(managerToken,'/api/signing/legacy-stage/letter',{expectedAccount:owner.id,letter:{...letter,body:'Changed historical content'}});assert.equal(differingLetter.status,409);
   const letterRef=require('../server-development/document-numbers.cjs').nativeRef(owner,'letters',letter.id),letterRoute='/api/signing/records/'+letterRef;
   const sourceDoc=await PDFDocument.create();sourceDoc.addPage([595,842]);const letterSource={pdf:Buffer.from(await sourceDoc.save()).toString('base64'),positions:[{slot:'manager',page:1,x:.1,y:.1,w:.25,h:.1},{slot:'cell-1-1',page:1,x:.1,y:.3,w:.25,h:.1}],letterSigningVersion:2};
   const slots=[{id:'manager',role:'manager',account:owner.id},{id:'cell-1-1',role:'teacher',account:teacherId}];
   const forgedLetter=await call(managerToken,'/api/signing/records',{id:letterRef,body:letter.body,source:letterSource,slots:[slots[0],{...slots[1],account:invitedId}]});assert.equal(forgedLetter.status,409);
   const nativeLetter=await call(managerToken,'/api/signing/records',{id:letterRef,body:letter.body,source:letterSource,slots});assert.ok([200,201].includes(nativeLetter.status),await nativeLetter.clone().text());let letterRecord=await nativeLetter.json();assert.equal(letterRecord.transactionNumber,issued.number);assert.deepEqual(letterRecord.source.letterSigners.map(s=>[s.slot,s.name]),[['manager','مدير المدرسة'],['cell-1-1','معلم مرشد تجريبي']]);
   for(const [slot,token] of [['manager',managerToken],['cell-1-1',teacherToken]]){const signed=await call(token,letterRoute+'/sign',{version:letterRecord.version,slot,ink,method:'remote',size:1});assert.equal(signed.status,200,await signed.clone().text());letterRecord=await signed.json();}
   const letterApproved=await call(managerToken,letterRoute+'/approve',{version:letterRecord.version});assert.equal(letterApproved.status,200,await letterApproved.clone().text());letterRecord=await letterApproved.json();const letterPDF=Buffer.from(await (await call(managerToken,letterRoute+'/pdf')).arrayBuffer());assert.equal(letterPDF.subarray(0,5).toString(),'%PDF-');assert.deepEqual(Buffer.from(await (await call(teacherToken,letterRoute+'/pdf')).arrayBuffer()),letterPDF);
   const finalTerm=(await stage.read(owner)).payload;assert.equal(Number(finalTerm.sem12),2);assert.equal(JSON.stringify({meetings:finalTerm.meetings,letters:finalTerm.letters,duties:finalTerm.duties}),activeBefore);
   assert.equal(finalTerm.semStore12[1].meetings.find(x=>x.id===general.id).reissued2026.record,generalRecord.id);
   assert.equal(finalTerm.semStore12[1].meetings.find(x=>x.id===fresh.m.id).cancelled2026.record,cancellable.id);
   assert.equal(finalTerm.semStore12[1].letters.filter(x=>x.id===letter.id).length,1);assert.equal(finalTerm.semStore12[1].letters.find(x=>x.id===letter.id).transactionNumber,issued.number);
   console.log('HANI_HISTORICAL_EXACT_NATIVE_MEETING_REISSUE_CANCEL_LETTER_RETRY_AND_ARCHIVE_PASS');
   console.log('HANI_GENERAL_RAW_MEETING_FORM_GENERATED_TEACHER_PDF_APPROVAL_RETRY_PASS');
 }finally{if(win)await win.close();if(ipad)await ipad.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
