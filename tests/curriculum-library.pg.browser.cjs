'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{Pool}=require('pg'),{chromium}=require('playwright'),{PDFDocument}=require('pdf-lib'),{serve,sessions}=require('../server-development/sequential-http.cjs'),lib=require('../server-development/curriculum-library.cjs');
const root=path.join(__dirname,'..');
test('official metadata, six grades, strict term and version gates',()=>{
 assert.equal(lib.defaultCatalogue.length,48);assert.equal(new Set(lib.defaultCatalogue.map(r=>r.grade)).size,6);assert.equal(lib.defaultCatalogue.filter(r=>r.status==='verified').length,0);
 assert.equal(lib.urlOk('https://iencontent.ien.edu.sa.evil.com/books/a.pdf'),false);assert.equal(lib.urlOk('https://iencontent.ien.edu.sa/books/a.pdf?x=1'),false);
 assert.throws(()=>lib.validateInk([{color:'#000',width:.01,points:[[0,0]]}]));
 assert.throws(()=>lib.validateInk([{color:'#174eb0',width:.01,points:[[0,1.1]]}]));
});
test('real clean portal authenticated assignment, verified synthetic version, private persistent ink', {timeout:120000}, async()=>{
 const dsn=new URL(process.env.HANI_CURRICULUM_TEST_DB);assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.pathname,'/hani_curriculum_test');
 const pool=new Pool({connectionString:dsn.href});let browser,server;
 try{
 for(const f of ['schema','sessions','supervisor-share-duration','account-login-name','legacy-stage','staff-account-binding','student-schema','academic-terms','daily-device','notification-receipts','manager-identity','curriculum-library'])await pool.query(fs.readFileSync(path.join(root,'server-development',f+'.sql'),'utf8'));
 const school='curriculum-test',m={id:'ct-manager',school,role:'manager'},t={id:'ct-teacher1',school,role:'teacher'},t2={id:'ct-teacher2',school,role:'teacher'},t3={id:'ct-teacher3',school,role:'teacher'},auth=sessions(pool),terms=require('../server-development/academic-terms.cjs').open(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),store=require('../server-development/sequential-store.cjs').open(pool);
 for(const a of [m,t,t2,t3]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[a.id,a.school,a.role]);await auth.provision(a.id,'SyntheticCurriculum1234');}
 for(const [year,semester,from,to] of [['1448',1,'2026-08-23','2027-01-06'],['1448',2,'2027-01-10','2027-06-24']])await terms.save(m,{expectedAccount:m.id,academicYear:year,semester,from,to,expectedRevision:0,reviewed:true});
 const first=await terms.resolve(m,{academicYear:'1448',semester:1}),second=await terms.resolve(m,{academicYear:'1448',semester:2});
 for(const [a,i] of [[t,'staff1'],[t2,'staff2'],[t3,'staff3']])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,i,a.id,m.id]);
 for (const [a,sec,subject] of [[t,'أ','رياضيات'],[t2,'ب','الرياضيات'],[t3,'ج','العلوم']])await pool.query("INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,5,$2,0,'2026-08-23',$3,$4)",[school,sec,JSON.stringify([{period:1,start:'07:00',end:'07:40',subject,teacher:a.id}]),m.id]);
 await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة تجريبية',director:'مدير تجريبي',year:'١٤٤٨',staff:[],students:[],events:[],letters:[],meetings:[],duties:[]}});
 const pdf=await PDFDocument.create();pdf.addPage([595,842]);pdf.addPage([595,842]);const bytes=Buffer.from(await pdf.save()),orig=lib.defaultCatalogue.find(r=>r.grade===5&&r.subject==='الرياضيات');
 // Fixture is synthetic; this metadata is never written to the release catalogue.
 const records=lib.catalog({records:[{...orig,semester:1,bytesVerified:true,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,pages:2,termEvidence:'https://www.moe.gov.sa/fixture',reviewedAt:'2026-12-30T00:00:00Z'}]});
 const b=records[0],svc=lib.open(pool,{records,today:()=> '2026-12-30'});
 const ink=[{color:'#174eb0',width:.003,points:[[.1,.2],[.2,.4]]}];
 assert.equal((await svc.list(t,first)).assignments[0].books[0].id,b.id);assert.equal((await svc.list(t2,first)).assignments[0].books[0].id,b.id);
 assert.equal((await svc.list(t3,first)).assignments[0].books.length,0);assert.equal((await svc.list(t,second)).assignments[0].books.length,0);
 await assert.rejects(svc.read(t3,first,b.id,1),/غير متاح/);await assert.rejects(svc.read(t,second,b.id,1),/غير متاح/);await assert.rejects(svc.read(m,first,b.id,1),/للمعلم/);
 assert.equal((await svc.save(t,first,{expectedAccount:t.id,bookId:b.id,page:1,expectedRevision:0,strokes:ink})).revision,1);
 assert.deepEqual((await svc.read(t,first,b.id,1)).strokes,ink);assert.deepEqual((await svc.read(t2,first,b.id,1)).strokes,[]);
 assert.deepEqual((await svc.read(t,first,b.id,2)).strokes,[]);await assert.rejects(svc.save(t2,first,{expectedAccount:t.id,bookId:b.id,page:1,expectedRevision:0,strokes:ink}),/الحساب/);
 await assert.rejects(svc.save(t,first,{expectedAccount:t.id,bookId:b.id,page:1,expectedRevision:0,strokes:[]}),/تغيرت/);
 const gen='3'.repeat(40),assets=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'4'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'572',HANI_CLEAN_GENERATION:gen,HANI_PILOT_DEPLOYED_AT:'2026-12-30T00:00:00Z'});
 server=serve(store,auth,assets,{academicTerms:terms,legacyStage:stage,curriculumLibrary:svc,accountAdmin:require('../server-development/account-admin.cjs').open(pool),cleanCutover:true,cleanGeneration:gen,secondTermPortfolio:true,secondTermRecords:true,allowInsecureDevelopment:true,notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),studentStore:require('../server-development/student-store.cjs').open(pool,{boundRoster:true})});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:'/workspace/scratch/e35e7bb20337/teacher-engine-v570/runtime/chromium/usr/lib/chromium/chromium-headless-shell',args:['--no-sandbox']});const context=await browser.newContext({viewport:{width:1024,height:768}});await context.addCookies([{name:'hani_session_teacher',value:await auth.issue(t.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const p=await context.newPage();p.on('pageerror',e=>console.log('PAGE ERROR',e.message));p.on('console',e=>console.log('CONSOLE',e.type(),e.text()));p.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url())});await p.clock.setFixedTime(new Date('2026-12-30T10:00:00+03:00'));await p.goto(origin+'/clean-v5/index.html?role=teacher&view=curriculum-library&workspaceYear=1448&workspaceSemester=1');await p.locator('.curriculum-library').waitFor();console.log('UI:',await p.locator('.curriculum-library').innerText());await p.getByRole('button',{name:'فتح الكتاب والكتابة'}).click();
 await p.locator('input[type=file]').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:bytes});
 try{await p.getByText('الكتاب مطابق للنسخة المراجعة.').waitFor({timeout:8000});}catch(e){console.log('status:',await p.locator('.curriculum-library').innerText());throw e;}
 const c=p.locator('.curriculum-library canvas').last();await c.scrollIntoViewIfNeeded();const rect=await c.boundingBox(),x=rect.x+60,y=Math.max(rect.y+20,200);await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+30,y+20,{steps:10});await p.mouse.up();await p.getByRole('button',{name:'حفظ القلم'}).click();try{await p.getByText('حُفظت ملاحظاتك الخاصة.').waitFor({timeout:5000});}catch(e){console.log('save status:',await p.locator('.curriculum-library').innerText());throw e;}assert.equal((await svc.read(t,first,b.id,1)).revision,2);assert.deepEqual((await svc.read(t2,first,b.id,1)).strokes,[]);await terms.save(m,{expectedAccount:m.id,academicYear:'1449',semester:1,from:'2027-08-22',to:'2028-01-05',expectedRevision:0,reviewed:true});const later=await terms.resolve(m,{academicYear:'1449',semester:1});assert.equal((await svc.list(t,later)).assignments.length,0);
 }finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
test('async official-source ingest rejects unreviewed term, wrong host, non-PDF and invalid PDF',async()=>{
 const {verify}=require('../server-development/curriculum-import.cjs'),row=lib.defaultCatalogue[0],pdf=await PDFDocument.create();pdf.addPage();const bytes=Buffer.from(await pdf.save());
 const review={fileUrl:row.fileUrl,semester:1,termEvidence:'https://www.moe.gov.sa/fixture',termConfirmed:true,bytesAuthorized:true};
 let calls=0;const fetcher=async(url,options)=>{calls++;assert.equal(url,row.fileUrl);assert.equal(options.redirect,'error');return new Response(bytes,{headers:{'Content-Type':'application/pdf'}});};
 await assert.rejects(verify(row,{...review,termConfirmed:false},{fetcher}),/Review/);assert.equal(calls,0);
 await assert.rejects(verify({...row,fileUrl:'https://evil.invalid/books/a.pdf'},review,{fetcher}),/Review/);
 await assert.rejects(verify(row,review,{fetcher:async()=>new Response('not pdf',{headers:{'Content-Type':'text/html'}})}),/PDF/);
 await assert.rejects(verify(row,review,{fetcher:async()=>new Response('%PDF-garbage',{headers:{'Content-Type':'application/pdf'}})}));
 const got=await verify(row,review,{fetcher});assert.equal(got.pages,1);assert.equal(got.bytes,bytes.length);assert.equal(got.sha256,crypto.createHash('sha256').update(bytes).digest('hex'));assert.equal(lib.catalog({records:[got]})[0].status,'verified');
});
