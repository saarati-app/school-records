'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit}=require('playwright'),{PDFDocument}=require('pdf-lib');
const root=path.join(__dirname,'..'),{serve,sessions}=require('../server-development/sequential-http.cjs'),storeOpen=require('../server-development/sequential-store.cjs').open,stageOpen=require('../server-development/legacy-stage.cjs').open,accountOpen=require('../server-development/account-admin.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
test('actual blank letter table editor, numbered reload, exact personal cell signatures, multipage PDF and immutable archive', {timeout:360000},async()=>{
 const url=new URL(process.env.HANI_TABLE_LETTER_DB);assert.ok(['localhost','127.0.0.1'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_table_letter');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,browsers=[];
 try{
 for(const name of ['schema','sessions','student-schema','legacy-stage','staff-account-binding','daily-device','academic-terms'])await pool.query(fs.readFileSync(path.join(root,'server-development',name+'.sql'),'utf8'));
 const m={id:'table-owner'},t={id:'table-teacher'},v={id:'table-supervisor'},other={id:'table-other'},school='table-letters-fixture';
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('table-owner','table-letters-fixture','manager'),('table-teacher','table-letters-fixture','teacher'),('table-supervisor','table-letters-fixture','supervisor'),('supervisor-shared-fixture','table-letters-fixture','supervisor'),('table-other','other-table','teacher')");
 const auth=sessions(pool),store=storeOpen(pool,{numbering:true}),stage=stageOpen(pool,{numbering:true}),accounts=accountOpen(pool),academicTerms=require('../server-development/academic-terms.cjs').open(pool);
 const reviewed=await academicTerms.save(m,{academicYear:'1448',semester:1,from:'2026-08-01',to:'2027-01-31',expectedAccount:m.id,expectedRevision:0,reviewed:true});assert.deepEqual([reviewed.academicYear,reviewed.semester,reviewed.revision],['1448',1,1]);assert.equal((await academicTerms.list(m)).terms.length,1);
 await auth.provision(t.id,'Synthetic-teacher-2026');await auth.provision(v.id,'Synthetic-supervisor-2026');await auth.provision('supervisor-shared-fixture','Synthetic-shared-2026');
 const staff=[{id:'teacher-source',name:'معلم اصطناعي',roles:['معلم']}];const seed={schema:1,school:'مدرسة اختبار',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff,events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
 await stage.write(m,{revision:0,expectedAccount:m.id,payload:seed});await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'teacher-source',t.id,m.id]);
 const raw=originalV5Assets(),entry=raw['/api/signing/v5-original/index.html'];entry.body=Buffer.from(require('../server-development/hosted-app-surface.cjs').apply(require('../server-development/native-letter-surface.cjs').apply(entry.body.toString('utf8')).replace('</body>','<script src="v5-central-letter.js"></script></body>')));raw['/api/signing/v5-original/v5-central-letter.js']={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'v5-central-letter.js'))};
 // Use the actual central HTML asset injection (role session and view guard), just as hosting does.
 const assets={...require('../server-development/start.cjs').assets(),...raw};
 server=serve(store,auth,assets,{legacyStage:stage,accountAdmin:accounts,academicTerms,ownerDashboard:{allowed:async a=>a.id===m.id},ownerProtectedAssets:new Set(Object.keys(raw)),legacyOwnerOnly:true,allowInsecureDevelopment:true});
 await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const origin='http://127.0.0.1:'+server.address().port;
 const win=await chromium.launch(),apple=await webkit.launch();browsers.push(win,apple);
 const context=await win.newContext({viewport:{width:900,height:850}}),teacherContext=await apple.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),supervisorContext=await apple.newContext({viewport:{width:1024,height:768}});
 for(const [ctx,a,role] of [[context,m,'manager'],[teacherContext,t,'teacher'],[supervisorContext,v,'supervisor']])await ctx.addCookies([{name:'hani_session_'+role,value:await auth.issue(a.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
 const page=await context.newPage();await page.clock.setFixedTime(new Date('2026-12-24T09:00:00Z'));let alerts=[];page.on('dialog',async d=>{if(d.type()==='alert'){alerts.push(d.message());await d.dismiss()}else await d.accept()});
 await page.goto(origin+'/api/signing/v5-original/index.html');await page.waitForFunction(()=>typeof db!=='undefined'&&typeof HaniOpenCentralTableLetter==='function'&&db.staff.length===1);
 await page.evaluate(()=>go('letters'));await page.locator('[data-go=newLetter]').click();
 await page.locator('#editor [name=title]').fill('خطاب جدول تجريبي');await page.locator('#editor [name=recipient]').fill('الجهة التجريبية');await page.locator('#editor [name=body]').fill('هذا نص الخطاب؛ يليه جدول المتابعة.');
 await page.locator('[data-letter-table-editor] summary').click();await page.locator('#letter-table-rows').fill('12');await page.locator('#letter-table-cols').fill('3');await page.locator('#letter-table-create').click();
 const cells=page.locator('[data-letter-cell]');assert.equal(await cells.count(),36);
 for(let i=1;i<=12;i++)await page.locator('[data-letter-cell="'+i+'-1"]').fill(('بيانات صف تجريبي رقم '+i+' — وصف عمل مفصل مع مجموعة بنود للتحقق. ').repeat(3));
 await page.locator('[data-letter-cell="1-2"]').fill('اسم المعلم الاصطناعي');await page.locator('[data-letter-cell="12-3"]').fill('اسم المشرف الاصطناعي');
 await page.waitForFunction(()=>document.querySelector('[data-letter-signer="1-2"] option[value^="teacher:"]'));
 await page.locator('[data-letter-signer="1-2"]').selectOption('teacher:table-teacher:teacher-source');
 await page.locator('[data-letter-signer="12-3"]').selectOption('supervisor:table-supervisor:');
 assert.equal(await page.locator('[data-letter-signer="12-3"] option[value*="supervisor-shared"]').count(),0);
 const storedDraft=await page.evaluate(()=>JSON.parse(JSON.stringify(draft.tableV1)));
 await page.locator('#editor button[type="submit"]').click();await page.getByRole('button',{name:'فتح التوقيع التتابعي للخطاب'}).waitFor({timeout:35000}).catch(e=>{throw Error('محاولة الحفظ: '+alerts.join(' | ')+' / '+e.message)});
 let current=await stage.read(m),letter=current.payload.letters[0];assert.deepEqual(letter.tableV1,storedDraft);assert.match(letter.centralLetterHash,/^[a-f0-9]{64}$/);assert.equal(letter.letterIdentityVersion,1);
 await page.reload();await page.waitForFunction(id=>typeof db!=='undefined'&&db.letters.some(x=>x.id===id&&x.centralLetterHash),letter.id);await page.evaluate(()=>go('letters'));await page.locator('[data-kind=letters][data-id="'+letter.id+'"]').click();await page.getByRole('button',{name:'فتح التوقيع التتابعي للخطاب'}).waitFor();assert.deepEqual(await page.evaluate(()=>draft.pages[0].letterIdentity.tableV1),storedDraft);
 await page.evaluate(()=>window.fixtureLetterHost=crypto.randomUUID());const hostMark=await page.evaluate(()=>fixtureLetterHost);await page.getByRole('button',{name:'فتح التوقيع التتابعي للخطاب'}).click();await page.locator('#hani-app-module-panel.hani-module-ready iframe').waitFor({timeout:50000}).catch(e=>{throw Error('محاولة إرسال الجدول: '+alerts.join(' | ')+' / '+e.message)});const managerModule=page.frameLocator('#hani-app-module-panel iframe');assert.equal(await page.evaluate(()=>fixtureLetterHost),hostMark);assert.match(page.url(),/\/api\/signing\/v5-original\/index\.html/);
 const id=require('../server-development/document-numbers.cjs').nativeRef(m,'letters',letter.id);let rec=await store.read(m,id);assert.deepEqual(rec.academicScope,{academicYear:'1448',semester:1});
 assert.deepEqual(rec.slots.map(s=>[s.id,s.account,s.role]),[['manager',m.id,'manager'],['cell-1-2',t.id,'teacher'],['cell-12-3',v.id,'supervisor']]);
 assert.equal(rec.transactionNumber,letter.transactionNumber);assert.equal(rec.source.positions.length,3);
 const source=Buffer.from(rec.source.pdf,'base64'),doc=await PDFDocument.load(source);assert.ok(doc.getPageCount()>=2);assert.ok(rec.source.positions.find(x=>x.slot==='cell-12-3').page>rec.source.positions.find(x=>x.slot==='cell-1-2').page);
 // Wrong account and wrong sequence cannot sign; each signer is personal.
 const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.4,.5],[.8,.2]]}]};await assert.rejects(()=>store.change(t,id,rec.version,'sign',{slot:'cell-1-2',ink,method:'remote'}),e=>e.status===409);await assert.rejects(()=>store.change(other,id,rec.version,'sign',{slot:'manager',ink,method:'remote'}),e=>e.status===404);
 async function signUI(p,method,host=p){await p.locator('#sign-area').waitFor({state:'visible'});const selector=p.locator('#method');if(await selector.isVisible())await selector.selectOption(method);else{assert.equal(method,'remote');assert.match(await p.locator('body').getAttribute('class'),/\bteacher-compact-task\b/);assert.equal(await selector.inputValue(),'remote');}await p.locator('#pad').scrollIntoViewIfNeeded();const b=await p.locator('#pad').boundingBox();await host.mouse.move(b.x+b.width*.2,b.y+b.height*.2);await host.mouse.down();await host.mouse.move(b.x+b.width*.6,b.y+b.height*.55,{steps:10});await host.mouse.up();await p.locator('#sign').click();await p.locator('#status').filter({hasText:'تم حفظ التوقيع'}).waitFor();}
 await signUI(managerModule,'in-person',page);rec=await store.read(m,id);assert.equal(rec.slots[0].signedBy,m.id);await managerModule.locator('.hani-floating-back').click();await page.locator('#hani-app-module-panel').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>fixtureLetterHost),hostMark);assert.equal(await page.evaluate(()=>route),'preview');
 const teacher=await teacherContext.newPage();await teacher.goto(origin+'/hani-portal.html?role=teacher');await teacher.locator('#home:not([hidden])').waitFor();await teacher.locator('[data-teacher-folder=communications]').click();await teacher.getByRole('link',{name:'السجلات والتوقيعات',exact:true}).click();await teacher.locator('#hani-app-module-panel.hani-module-ready iframe').waitFor();const teacherModule=teacher.frameLocator('#hani-app-module-panel iframe');await teacherModule.locator('#inbox-list [data-record="'+id+'"]').click();await teacherModule.locator('#sign-area').waitFor({state:'visible'});
 const teacherToken=await auth.issue(t.id),preview=await fetch(origin+'/api/signing/records/'+id+'/preview-pdf?version='+rec.version,{headers:{Authorization:'Bearer '+teacherToken}});assert.equal(preview.status,200);assert.notDeepEqual(Buffer.from(await preview.arrayBuffer()),source);
 await signUI(teacherModule,'remote',teacher);await teacherModule.locator('[data-hani-destination=home]').click();await teacher.locator('#hani-app-module-panel').waitFor({state:'detached'});await teacher.locator('#home[data-portal-view=home]').waitFor();const supervisor=await supervisorContext.newPage();await supervisor.goto(origin+'/hani-sequential-ui.html?portal=1&v5=1&role=supervisor&record='+id);await signUI(supervisor,'in-person');
 rec=await store.read(m,id);assert.deepEqual(rec.slots.map(s=>s.signedBy),[m.id,t.id,v.id]);assert.deepEqual(rec.slots.map(s=>s.method),['in-person','remote','in-person']);
 rec=await store.change(m,id,rec.version,'approve',{});assert.ok(rec.approval);const final=await store.pdf(m,id);assert.deepEqual(await store.pdf(t,id),final);assert.deepEqual(await store.pdf(v,id),final);await require('./assert-positioned-blue-pdf.cjs').assertPositionedBluePdf(source,final,rec);
 // The completed raw manager page has its real 10-second autosync writer.
 // Close that finished device before this direct synthetic server-side tamper
 // probe, retaining the mounted flow above. An already-in-flight autosync may
 // still win the CAS: retry only that expected revision conflict against fresh
 // state; never accept a stale write or skip the immutable-table assertion.
 await context.close();
 const snapshotRace=e=>e.status===409&&e.message==='Snapshot revision conflict';
 async function fixtureWrite(transform){let last;for(let i=0;i<5;i++){const now=await stage.read(m);const issued=now.payload.letters.find(x=>x.id===letter.id);assert.deepEqual(issued.tableV1,storedDraft);try{await stage.write(m,{revision:now.revision,expectedAccount:m.id,payload:transform(now.payload)});return now.revision;}catch(e){if(!snapshotRace(e))throw e;last=e;}}throw last;}
 const staleRevision=await fixtureWrite(payload=>payload);
 current=await stage.read(m);assert.ok(current.revision>staleRevision);
 const tamper=payload=>({...payload,letters:payload.letters.map(x=>x.id===letter.id?{...x,tableV1:{version:1,rows:[[{text:'تعديل بعد الإصدار'}]]}}:x)});
 await assert.rejects(()=>stage.write(m,{revision:staleRevision,expectedAccount:m.id,payload:tamper(current.payload)}),snapshotRace);
 await fixtureWrite(tamper);
 letter=(await stage.read(m)).payload.letters.find(x=>x.id===letter.id);assert.deepEqual(letter.tableV1,storedDraft);
 console.log('HANI_NATIVE_LETTER_STALE_SNAPSHOT_DENIED_AND_CANONICAL_TABLE_PRESERVED_PASS');
 // Combined release: this same issued table cannot be silently deleted or
 // cancelled while approved. Reopen a new revision, then cancel it while
 // retaining the exact previous approved PDF and canonical table/number.
 await assert.rejects(()=>store.change(m,id,rec.version,'cancel',{reason:'لا يحذف المعتمد'}),e=>e.status===409);
 const reopened=await store.change(m,id,rec.version,'reopen',{reason:'تصحيح النسخة الجديدة'});
 const cancelled=await store.change(m,id,reopened.version,'cancel',{reason:'إلغاء النسخة المفتوحة'});
 assert.deepEqual(await store.pdf(m,id,rec.version),final);
 assert.equal(cancelled.history[0].snapshot.version,rec.version);
 letter=(await stage.read(m)).payload.letters[0];assert.deepEqual(letter.tableV1,storedDraft);assert.equal(letter.cancelled2026.record,id);assert.equal(letter.transactionNumber,rec.transactionNumber);
 await assert.rejects(()=>store.change(m,id,cancelled.version,'sign',{slot:'manager',ink,method:'remote'}),e=>e.status===409);
 console.log('HANI_COMBINED_TABLE_CANCELLATION_PRESERVES_APPROVED_ARCHIVE_PASS');


 // Compact blank letter and acting-principal assignment through the actual manager
 // raw entry and teacher portal; all identities and records are synthetic.
 const ipadCtx=await apple.newContext({viewport:{width:1024,height:768},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await ipadCtx.addCookies([{name:'hani_session_manager',value:await auth.issue(m.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
 const ipad=await ipadCtx.newPage();await ipad.clock.setFixedTime(new Date('2026-12-24T09:00:00Z'));const messages=[];ipad.on('dialog',async d=>{if(d.type()==='alert'){messages.push(d.message());await d.dismiss()}else await d.accept()});
 const output=process.env.HANI_LETTER_SCREEN_DIR||path.join(root,'artifacts','letter-compact');fs.mkdirSync(output,{recursive:true});
 await ipad.goto(origin+'/api/signing/v5-original/index.html');await ipad.waitForFunction(()=>typeof HaniOpenCentralTableLetter==='function'&&typeof db!=='undefined'&&db.staff.length===1);
 await ipad.evaluate(()=>go('letters'));await ipad.locator('[data-go=newLetter]').click();
 await ipad.locator('#editor[data-letter-compact]').waitFor();await ipad.locator('#editor [name=title]').fill('خطاب اطلاع تجريبي');await ipad.locator('#editor [name=recipient]').fill('معلمو المدرسة');await ipad.locator('#editor [name=body]').fill('يرجى الاطلاع على الخطاب والتوقيع بالعلم.');
 assert.equal(await ipad.locator('[data-letter-table-editor]').getAttribute('open'),null);assert.equal(await ipad.locator('.letter-sign-tools').getAttribute('open'),null);
 assert.equal(await ipad.locator('#letter-table-grid').isVisible(),false);assert.equal(await ipad.locator('#sig').isVisible(),false);
 assert.equal(await ipad.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
 await ipad.locator('#editor > div .use35').filter({visible:true}).waitFor({state:'hidden',timeout:5000});await ipad.waitForTimeout(3500);await ipad.screenshot({path:path.join(output,'ipad-blank-compact.png')});
 await ipad.locator('[data-letterQuickSign] summary,[data-letter-quick-sign] summary').click();
 await ipad.locator('[data-letter-quick-teacher][value="table-teacher"]').check();
 await ipad.locator('#letter-quick-add').click();assert.equal(await ipad.locator('[data-letter-quick-sign]').getAttribute('open'),null);
 assert.deepEqual(await ipad.evaluate(()=>draft.tableV1.rows.flat().filter(c=>c.signer).map(c=>c.signer)),[{role:'teacher',account:t.id,sourceStaff:'teacher-source'}]);
 assert.match(await ipad.locator('[data-letter-quick-sign] summary').textContent(),/1 محدد/);
 await ipad.screenshot({path:path.join(output,'ipad-blank-selected.png')});
 await ipad.locator('#editor button[type=submit]').click();
 await ipad.getByRole('button',{name:'فتح التوقيع التتابعي للخطاب'}).waitFor({timeout:45000}).catch(e=>{throw Error('Quick letter save: '+messages.join(' | ')+' / '+e.message)});
 let quickLetter=(await stage.read(m)).payload.letters.find(x=>x.title==='خطاب اطلاع تجريبي');
 assert.ok(quickLetter?.centralLetterHash);assert.equal(quickLetter.tableV1.rows.length,2);
 await ipad.evaluate(()=>window.fixtureLetterHost=crypto.randomUUID());const quickHost=await ipad.evaluate(()=>fixtureLetterHost);
 await ipad.getByRole('button',{name:'فتح التوقيع التتابعي للخطاب'}).click();
 await ipad.locator('#hani-app-module-panel.hani-module-ready iframe').waitFor({timeout:60000}).catch(e=>{throw Error('Quick letter signing: '+messages.join(' | ')+' / '+e.message)});
 const quickModule=ipad.frameLocator('#hani-app-module-panel iframe');
 assert.equal(await ipad.evaluate(()=>fixtureLetterHost),quickHost);
 const quickId=require('../server-development/document-numbers.cjs').nativeRef(m,'letters',quickLetter.id);
 let quickRec=await store.read(m,quickId);assert.deepEqual(quickRec.academicScope,{academicYear:'1448',semester:1});
 assert.deepEqual(quickRec.slots.map(s=>[s.id,s.account]),[['manager',m.id],['cell-2-2',t.id]]);assert.equal(quickRec.source.letterSigningVersion,2);assert.deepEqual(quickRec.source.letterSigners,[{slot:'manager',name:'مدير تجريبي'},{slot:'cell-2-2',name:'معلم اصطناعي'}]);
 await signUI(quickModule,'in-person',ipad);await quickModule.locator('.hani-floating-back').click();await ipad.locator('#hani-app-module-panel').waitFor({state:'detached'});
 const quickTeacherCtx=await apple.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await quickTeacherCtx.addCookies([{name:'hani_session_teacher',value:await auth.issue(t.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const quickTeacherPage=await quickTeacherCtx.newPage();await quickTeacherPage.goto(origin+'/hani-portal.html?role=teacher');await quickTeacherPage.locator('#home:not([hidden])').waitFor();
 await quickTeacherPage.locator('[data-teacher-folder=communications]').click();await quickTeacherPage.waitForTimeout(500);
 console.log('HANI_QUICK_TEACHER_FOLDER_DEBUG',JSON.stringify(await quickTeacherPage.evaluate(()=>({url:location.pathname+location.search+location.hash,home:{view:document.querySelector('#home')?.dataset.portalView,folder:document.querySelector('#home')?.dataset.portalFolder,hidden:document.querySelector('#home')?.hidden},links:[...document.querySelectorAll('#links a')].map(a=>({label:a.textContent,href:a.getAttribute('href'),folder:a.dataset.teacherFolderItem,display:getComputedStyle(a).display,aria:a.getAttribute('aria-label')}))}))));
 await quickTeacherPage.screenshot({path:path.join(output,'iphone-teacher-folder.png')});
 await quickTeacherPage.locator('#home[data-portal-view=folder][data-portal-folder=communications]').waitFor({timeout:5000});
 await quickTeacherPage.locator('#links a[href^="/hani-sequential-ui.html?portal=1"]').click({timeout:10000});await quickTeacherPage.locator('#hani-app-module-panel.hani-module-ready iframe').waitFor();
 const quickTeacher=quickTeacherPage.frameLocator('#hani-app-module-panel iframe');await quickTeacher.locator('#inbox-list [data-record="'+quickId+'"]').click();await quickTeacher.locator('#sign-area').waitFor({state:'visible'});
 await quickTeacherPage.screenshot({path:path.join(output,'iphone-letter-task.png')});await signUI(quickTeacher,'remote',quickTeacherPage);
 quickRec=await store.read(m,quickId);quickRec=await store.change(m,quickId,quickRec.version,'approve',{});const quickPdf=await store.pdf(m,quickId);assert.deepEqual(await store.pdf(t,quickId),quickPdf);assert.equal(quickRec.slots[1].signedBy,t.id);
 fs.writeFileSync(path.join(output,'blank-letter-approved-synthetic.pdf'),quickPdf);
 await ipad.evaluate(()=>go('letters'));await ipad.locator('[data-go=newAssignment]').click();await ipad.locator('#editor[data-letter-compact]').waitFor();
 assert.equal(await ipad.locator('#editor [name=teacher]').inputValue(),'');assert.equal(await ipad.locator('#editor [name=teacher]').evaluate(el=>el.required),true);
 await ipad.locator('#editor [name=recipient]').fill('المعلم المكلف');await ipad.locator('#editor [name=teacher]').selectOption('teacher-source');await ipad.locator('#editor [name=reason]').selectOption('دورة تدريبية');
 await ipad.locator('#editor [name=details]').fill('تكليف تجريبي لأغراض التحقق');
 await ipad.locator('.hani-hijri-trigger').first().waitFor({state:'visible'});
 assert.equal(await ipad.locator('#editor input[type=date]').count(),2);assert.equal(await ipad.locator('#editor .hani-hijri-trigger').count(),2);
 assert.equal(await ipad.locator('.letter-sign-tools').getAttribute('open'),null);
 assert.equal(await ipad.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
 await ipad.waitForTimeout(1000);await ipad.screenshot({path:path.join(output,'ipad-assignment-compact.png')});
 await ipad.locator('#editor button[type=submit]').click();await ipad.getByRole('button',{name:'فتح التوقيع التتابعي والاعتماد'}).waitFor({timeout:45000}).catch(e=>{throw Error('Assignment save: '+messages.join(' | ')+' / '+e.message)});
 const assigned=(await stage.read(m)).payload.letters.find(x=>x.assignment&&x.teacher==='teacher-source');assert.ok(assigned?.transactionNumber);
 assert.equal(assigned.letterIdentityVersion,1);
 const assignmentId=require('../server-development/document-numbers.cjs').nativeRef(m,'letters',assigned.id);
 await ipad.getByRole('button',{name:'فتح التوقيع التتابعي والاعتماد'}).click();await ipad.locator('#hani-app-module-panel.hani-module-ready iframe').waitFor({timeout:60000}).catch(e=>{throw Error('Assignment signing: '+messages.join(' | ')+' / '+e.message)});
 const assignmentModule=ipad.frameLocator('#hani-app-module-panel iframe');let assignmentRec=await store.read(m,assignmentId);assert.deepEqual(assignmentRec.academicScope,{academicYear:'1448',semester:1});
 assert.equal(await ipad.evaluate(()=>fixtureLetterHost),quickHost);assert.equal(assignmentRec.slots[1].account,t.id);assert.equal(assignmentRec.source.letterSigningVersion,2);assert.ok(assignmentRec.source.positions.find(x=>x.slot==='teacher').signedDate);assert.deepEqual(assignmentRec.source.letterSigners,[{slot:'manager',name:'مدير تجريبي'},{slot:'teacher',name:'معلم اصطناعي'}]);
 // A mismatched account is denied by canonical source verification,
 // even if an authenticated owner attempted to construct custom slots.
 const badTeacher='table-wrong-teacher';await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,\'teacher\')',[badTeacher,school]);await auth.provision(badTeacher,'Synthetic-Wrong-Teacher-2026');
 const wrong={...assignmentRec,slots:[{id:'manager',account:m.id,role:'manager'},{id:'teacher',account:badTeacher,role:'teacher'}]};
 const check=await pool.connect();try{await check.query('BEGIN');await assert.rejects(()=>require('../server-development/native-letter-table.cjs').verifyRecord(check,{...m,school,role:'manager'},wrong),e=>e.status===409);await check.query('ROLLBACK');}finally{check.release()}
 await signUI(assignmentModule,'in-person',ipad);await assignmentModule.locator('.hani-floating-back').click();await ipad.locator('#hani-app-module-panel').waitFor({state:'detached'});
 const assignedTeacherCtx=await apple.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await assignedTeacherCtx.addCookies([{name:'hani_session_teacher',value:await auth.issue(t.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const assignedTeacherPage=await assignedTeacherCtx.newPage();await assignedTeacherPage.goto(origin+'/hani-portal.html?role=teacher');await assignedTeacherPage.locator('#home:not([hidden])').waitFor();await assignedTeacherPage.locator('[data-teacher-folder=communications]').click();await assignedTeacherPage.locator('#home[data-portal-view=folder][data-portal-folder=communications]').waitFor({timeout:5000});await assignedTeacherPage.locator('#links a[href^="/hani-sequential-ui.html?portal=1"]').click({timeout:10000});await assignedTeacherPage.locator('#hani-app-module-panel.hani-module-ready iframe').waitFor();
 const assignedTeacher=assignedTeacherPage.frameLocator('#hani-app-module-panel iframe');await assignedTeacher.locator('#inbox-list [data-record="'+assignmentId+'"]').click();await assignedTeacher.locator('#sign-area').waitFor({state:'visible'});await signUI(assignedTeacher,'remote',assignedTeacherPage);
 assignmentRec=await store.read(m,assignmentId);assert.equal(assignmentRec.slots[1].signedBy,t.id);assert.ok(assignmentRec.slots[1].signedAt);
 assignmentRec=await store.change(m,assignmentId,assignmentRec.version,'approve',{});const assignmentPdf=await store.pdf(m,assignmentId);assert.deepEqual(await store.pdf(t,assignmentId),assignmentPdf);
 fs.writeFileSync(path.join(output,'assignment-approved-synthetic.pdf'),assignmentPdf);
 const expectedDate=require('../server-development/native-letter-signature-pdf.cjs').signingDate(assignmentRec.slots[1].signedAt),{execFileSync}=require('node:child_process');const mainText=execFileSync('pdftotext',['-f','1','-l','1',path.join(output,'assignment-approved-synthetic.pdf'),'-'],{encoding:'utf8'});assert.ok(mainText.includes(expectedDate),JSON.stringify(mainText));const allText=execFileSync('pdftotext',[path.join(output,'assignment-approved-synthetic.pdf'),'-'],{encoding:'utf8'});assert.ok(!allText.includes(t.id),'technical account identifier must not appear in the official letter');assert.ok(!allText.includes('APPROVED SIGNING APPENDIX - DEVELOPMENT'));await require('./assert-positioned-blue-pdf.cjs').assertPositionedBluePdf(Buffer.from(assignmentRec.source.pdf,'base64'),assignmentPdf,assignmentRec);await require('./assert-positioned-blue-pdf.cjs').assertPositionedBluePdf(Buffer.from(quickRec.source.pdf,'base64'),quickPdf,quickRec);console.log('HANI_NATIVE_LETTER_REAL_SOURCE_SIGNING_DATE_AND_COMPACT_POSITIONED_INK_PASS');
 console.log('HANI_COMPACT_BLANK_SIGNER_PICKER_AND_ASSIGNMENT_MOUNTED_IPAD_TEACHER_IPHONE_PASS');
 console.log('HANI_LETTER_TABLE_MOUNTED_MANAGER_TEACHER_RETURN_AND_OFFICIAL_ARCHIVE_PASS');console.log('HANI_LETTER_TABLE_RTL_MULTIPAGE_CANONICAL_PERSONAL_CELL_SIGNATURES_PASS');
 }finally{for(const browser of browsers)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
