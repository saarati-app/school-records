'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument,StandardFonts}=require('pdf-lib');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),recordsOpen=require('../server-development/sequential-store.cjs').open,termOpen=require('../server-development/academic-terms.cjs').open,root=path.join(__dirname,'..');
test('clean shell uses real role credentials and scoped sessions, one-document navigation, actual PDF bytes and true ink',{timeout:120000},async()=>{
 const db=new URL(process.env.HANI_CLEAN_SHELL_TEST_DB);assert.equal(db.pathname,'/hani_clean_shell');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),terms=termOpen(pool),accounts=require('../server-development/account-admin.cjs').open(pool);let server,browsers=[];
 try{
 for(const f of ['schema.sql','sessions.sql','supervisor-share-duration.sql','legacy-stage.sql','student-schema.sql','student-period-workflow.sql','daily-device.sql','school-notices.sql','teacher-portfolio.sql','academic-terms.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
 const password='Synthetic-Login-218!',roles=['manager','teacher','parent','supervisor'];for(const role of roles){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',['clean-'+role,'clean-fixture',role]);await auth.provision('clean-'+role,password);}
 await terms.save({id:'clean-manager'},{expectedAccount:'clean-manager',academicYear:'1450',semester:1,from:'2028-08-14',to:'2029-01-01',expectedRevision:0,reviewed:true});
 const assets=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'910',HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'});
 assert.ok(assets['/clean-v5/index.html']);assert.ok(!assets['/hani-portal.html']);assert.ok(!Object.keys(assets).some(x=>x.includes('/v5-original/')));
 // A test-only module exercises the shell contract, not the product task module.
 const testModule="export async function mount(root,ctx){const real=await ctx.api('me');const p=document.createElement('p');p.id='actor-proof';p.textContent=real.id;const button=document.createElement('button');button.id='open-pdf';button.textContent='PDF';button.onclick=()=>ctx.pdf('/hani-guides/test-clean-shell.pdf','وثيقة اختبار');const canvas=document.createElement('canvas');canvas.id='test-pad';const proof=document.createElement('output');proof.id='ink-proof';ctx.signature(canvas,{onChange:ink=>proof.textContent=JSON.stringify(ink)});root.append(p,button,canvas,proof);return ()=>{};}";
 for(const name of ['tasks','school','absence','documents']){assets['/clean-v5/'+name+'.js']={type:'text/javascript; charset=utf-8',cleanShell:true,body:Buffer.from(testModule)};assets['/clean-v5/'+name+'.css']={type:'text/css; charset=utf-8',cleanShell:true,body:Buffer.from('')};}
 const pdf=await PDFDocument.create(),pg=pdf.addPage([420,595]);pg.drawText('CLEAN SHELL ACTUAL PDF',{x:30,y:520,size:20,font:await pdf.embedFont(StandardFonts.Helvetica)});assets['/hani-guides/test-clean-shell.pdf']={type:'application/pdf',body:Buffer.from(await pdf.save())};
 server=serve(recordsOpen(pool),auth,assets,{academicTerms:terms,allowInsecureDevelopment:true,notificationInbox:require('../server-development/notification-inbox.cjs').open(pool)});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 const call=async(role,expected)=>fetch(origin+'/api/signing/me',{headers:{cookie:'hani_session_'+role+'='+await auth.issue('clean-'+role),'x-hani-role':role,'x-hani-clean-client':'1','x-hani-expected-account':expected}});
 assert.equal((await call('manager','clean-teacher')).status,409);const ok=await call('manager','clean-manager');assert.equal(ok.status,200);assert.equal(ok.headers.get('X-Hani-Session-Account'),'clean-manager');
 async function assertNumericDate(page){
   const proof=await page.locator('.date-card').evaluate(async card=>{
     const {displayDate}=await import('/clean-v5/dates.js?release='+'1'.repeat(40));
     const nodes=[...card.querySelectorAll('bdi')],expected=[displayDate(new Date()),displayDate(new Date(),'gregory')];
     const rows=nodes.map(n=>{const t=n.firstChild,r=(a,b)=>{const q=document.createRange();q.setStart(t,a);q.setEnd(t,b);return q.getBoundingClientRect().left;};return {text:n.textContent,dir:getComputedStyle(n).direction,left:r(0,4),middle:r(5,7),right:r(8,10)}})
     return {rows,expected,known:displayDate('2026-12-25')};
   });
   assert.equal(proof.known,'١٤٤٨/٠٧/١٦');
   assert.deepEqual(proof.rows.map(x=>x.text),proof.expected);
   for(const row of proof.rows){assert.match(row.text,/^[٠-٩]{4}\/[٠-٩]{2}\/[٠-٩]{2}$/);assert.equal(row.dir,'ltr');assert.ok(row.left<row.middle&&row.middle<row.right,'physical year-left month-center day-right');}
 }
 for(const [engine,device] of [[chromium,null],[webkit,'iPad Mini']]){
   const browser=await engine.launch();browsers.push(browser);const context=await browser.newContext(device?{...devices[device]}:{viewport:{width:1250,height:850}});const page=await context.newPage();
   const open=async role=>{await page.goto(origin+'/clean-v5/index.html?role='+role);await page.locator('input[name=username]').fill('clean-'+role);await page.locator('input[name=password]').fill(password);await page.getByRole('button',{name:'دخول',exact:true}).click();await page.locator('[data-view=home]').waitFor();};
   await open('manager');await assertNumericDate(page);assert.equal(await page.locator('[data-view=home] .folder').count(),5);assert.match(await page.locator('[data-view=home]').innerText(),/الفصل الدراسي الأول/);
   let documents=0,old=[];page.on('request',r=>{if(r.isNavigationRequest()&&r.frame()===page.mainFrame())documents++;if(/hani-portal\.html|v5-original\/|hani-role-session\.js|hani-view-guard\.js/.test(r.url()))old.push(r.url());});
   const homeProof=await page.locator('[data-view=home] .folder').evaluateAll(cards=>cards.map(c=>{const st=getComputedStyle(c);return {route:c.dataset.folderRoute,bg:st.backgroundColor,align:st.textAlign,shadow:st.boxShadow,height:c.getBoundingClientRect().height,icon:c.querySelector('.folder-icon')?.textContent}}));assert.equal(new Set(homeProof.map(c=>c.bg)).size,5);assert.ok(homeProof.every(c=>c.align==='center'&&c.shadow!=='none'&&c.height>=145));assert.deepEqual(homeProof.map(c=>c.icon),['▤','✓','✉','▦','▣']);assert.match(await page.locator('.hero h1').innerText(),/منظومتي المدرسية/);assert.ok(await page.locator('.date-card bdi').first().innerText().then(t=>/^\d|^[٠-٩]/.test(t)));
   await page.getByRole('button',{name:/سجلاتي المدرسية/}).click();await page.locator('[data-view=records]').waitFor();assert.equal(await page.locator('[data-view=records] .folder').count(),5);
   await page.getByRole('button',{name:/السجلات السنوية/}).click();await page.locator('[data-view=records-annual]').waitFor();await page.getByRole('button',{name:/الاجتماعات المدرسية/}).click();await page.locator('[data-view=meetings] #actor-proof').waitFor();assert.equal(documents,0);
   await page.locator('[data-route=home]').click();await page.locator('[data-view=home]').waitFor();await page.getByRole('button',{name:/سجلاتي المدرسية/}).click();await page.getByRole('button',{name:/السجلات اليومية/}).click();await page.locator('[data-view=records-daily]').waitFor();assert.ok(await page.getByRole('button',{name:/حصص الانتظار/}).isVisible());assert.ok(await page.getByRole('button',{name:/مساءلات المعلمين/}).isVisible());await page.locator('[data-route=home]').click();await page.locator('[data-view=home]').waitFor();assert.equal(documents,0);

   await page.getByRole('button',{name:/الغياب والانتظار/}).click();await page.locator('[data-view=absence-folder]').waitFor();
   await page.getByRole('button',{name:/تسجيل غياب معلم/}).click();await page.locator('#actor-proof').waitFor();assert.equal(await page.locator('#actor-proof').innerText(),'clean-manager');assert.equal(documents,0);
   const actualRaster=page.waitForResponse(r=>r.url().includes('/api/signing/pdf-raster?')&&r.request().method()==='POST');await page.locator('#open-pdf').click();const raster=await actualRaster;assert.equal(raster.status(),200,'authenticated Poppler renderer must render actual shell fixture PDF');assert.equal(raster.headers()['content-type'],'image/png');await page.locator('dialog .pdf-stage [data-pdf-page="1"][data-rendered=true] canvas').waitFor({timeout:20000});assert.ok(await page.locator('dialog .pdf-stage [data-pdf-page="1"][data-rendered=true] canvas').evaluate(c=>c.width>100&&c.height>100));await page.getByRole('button',{name:'رجوع',exact:true}).click();assert.equal(documents,0);
   const rect=await page.locator('#test-pad').boundingBox();await page.mouse.move(rect.x+40,rect.y+40);await page.mouse.down();await page.mouse.move(rect.x+120,rect.y+85,{steps:4});await page.mouse.up();assert.ok(JSON.parse(await page.locator('#ink-proof').innerText()).strokes[0].points.length>1);assert.ok(await page.locator('#test-pad').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<d.length;i+=4)if(d[i+3]>200&&Math.abs(d[i]-25)<4&&Math.abs(d[i+1]-77)<4&&Math.abs(d[i+2]-166)<4)return true;return false;}),'actual blue ink');
   page.once('dialog',d=>d.dismiss());await page.locator('[data-route=home]').click();assert.equal(await page.locator('#actor-proof').innerText(),'clean-manager');
   page.once('dialog',d=>d.accept());await page.locator('[data-route=home]').click();await page.locator('[data-view=home]').waitFor();assert.equal(documents,0);assert.deepEqual(old,[]);
   // Queue cryptography on both engines; only callback fixture here, actual
   // publication idempotence tested through the central absence engine suite.
   const queueProof=await page.evaluate(async()=>{const m=await import('/clean-v5/offline.js'),actor={id:'clean-manager',school:'clean-fixture',role:'manager'},other={...actor,id:'other-manager'},term={academicYear:'1450',semester:1,from:'2028-08-14',to:'2029-01-01',revision:1},gen='1'.repeat(40),payload={expectedAccount:actor.id,events:[{kind:'absence',teacher:'synthetic-teacher',key:'fixture-key',from:'2028-09-01',to:'2028-09-01',note:'private synthetic queue body'}],waitingPlan:{fingerprint:'a'.repeat(64),choices:{}},ink:{version:1,legacy:false,strokes:[{width:.01,points:[[.1,.1],[.6,.6]]}]}};
     const one=await m.enqueue(actor,term,gen,payload),two=await m.enqueue(actor,term,gen,payload);
     const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('hani-clean-absence-queue-v1');r.onsuccess=()=>resolve(r.result);r.onerror=reject;});const raw=await new Promise((resolve,reject)=>{const r=db.transaction('jobs').objectStore('jobs').get(one.queueId);r.onsuccess=()=>resolve(r.result);r.onerror=reject;});db.close();let exact=null;const foreign=await m.list(other),sent=await m.replay(actor,term,gen,b=>{exact=b;return Promise.resolve({saved:true});});await m.enqueue(actor,term,gen,payload);const stale=await m.replay(actor,term,'2'.repeat(40),()=>{throw Error('must not send');});const left=await m.list(actor);if(left.length)await m.discard(actor,left[0].id);return {dedup:one.queueId===two.queueId,encrypted:raw.cipher instanceof ArrayBuffer&&!Object.hasOwn(raw,'body')&&!JSON.stringify(raw).includes('private synthetic queue body'),isolated:foreign.length===0,sent:sent.sent===1&&JSON.stringify(exact)===JSON.stringify(payload),stale:stale.review===1&&left[0].status==='review'};});
   assert.deepEqual(queueProof,{dedup:true,encrypted:true,isolated:true,sent:true,stale:true});
   // Real role-login creates distinct cookie without expiring the manager session.
   await open('teacher');await assertNumericDate(page);await page.goto(origin+'/clean-v5/index.html?role=teacher&view=task&id=fixture');await page.locator('#actor-proof').waitFor();assert.equal(await page.locator('#actor-proof').innerText(),'clean-teacher');
   await page.goto(origin+'/clean-v5/index.html?role=teacher&view=absence-new');await page.locator('[data-view=home]').waitFor();assert.equal(await page.locator('[data-view=absence-new]').count(),0);
   await page.goto(origin+'/clean-v5/index.html?role=manager');await page.locator('[data-view=home]').waitFor();
   await open('parent');await assertNumericDate(page);
   // The director issues a real school-scoped QR; the camera opens its URL, which logs in without a credential form.
   await page.goto(origin+'/clean-v5/index.html?role=supervisor');
   await page.getByText('امسح باركود المدرسة بكاميرا جهازك، أو افتح رابط المشرف الذي يرسله المدير.',{exact:true}).waitFor();
   assert.equal(await page.locator('input[name=username],input[name=password]').count(),0);
   const permit=await accounts.change({id:'clean-manager'},{action:'shared-supervisor',expectedManager:'clean-manager',enabled:true});
   const qr=origin+'/clean-v5/index.html?role=supervisor#'+new URLSearchParams({supervisor:permit.account,code:permit.code});
   await page.goto(qr);await page.locator('[data-view=home]').waitFor();await assertNumericDate(page);
   assert.equal(new URL(page.url()).hash,'');assert.equal(await page.locator('input[name=username],input[name=password]').count(),0);
   await page.getByRole('button',{name:/السجلات المعتمدة/}).click();await page.locator('#actor-proof').waitFor();assert.equal(await page.locator('#actor-proof').innerText(),permit.account);
   await page.goto(origin+'/clean-v5/index.html?role=manager');await page.locator('[data-view=home]').waitFor();
   await page.goto(origin+'/clean-v5/index.html?role=supervisor');await page.locator('[data-view=home]').waitFor();
   await accounts.change({id:'clean-manager'},{action:'shared-supervisor',expectedManager:'clean-manager',enabled:false});
   await page.goto(qr);await page.getByText('الباركود غير صالح أو انتهت صلاحيته. اطلب باركودًا جديدًا من مدير المدرسة.',{exact:true}).waitFor();assert.equal(await page.locator('[data-view=home],input[name=username],input[name=password]').count(),0);
   const active=await accounts.change({id:'clean-manager'},{action:'shared-supervisor',expectedManager:'clean-manager',enabled:true});
   await page.goto(origin+'/clean-v5/index.html?role=supervisor#'+new URLSearchParams({supervisor:active.account,code:active.code}));await page.locator('[data-view=home]').waitFor();
   const cookies=await context.cookies();assert.ok(roles.every(r=>cookies.some(c=>c.name==='hani_session_'+r&&c.httpOnly)));
   await page.goto(origin+'/clean-v5/index.html?role=manager');await page.locator('[data-view=home]').waitFor();
   await page.getByRole('button',{name:'الإعدادات',exact:true}).click();await page.getByRole('button',{name:'تسجيل الخروج',exact:true}).waitFor();
   await page.getByRole('button',{name:'تسجيل الخروج',exact:true}).click();await page.getByText('تم تسجيل الخروج.',{exact:true}).waitFor();
   assert.equal((await context.cookies()).some(c=>c.name==='hani_session_manager'),false);
   await page.getByRole('link',{name:'بوابة المعلم',exact:true}).click();await page.locator('[data-view=home]').waitFor();assert.equal(await page.locator('input[name=username]').count(),0);
   await page.getByRole('button',{name:'الإعدادات',exact:true}).click();await page.getByRole('button',{name:'الانتقال إلى بوابة أخرى',exact:true}).click();await page.getByRole('link',{name:/بوابة المعلم/}).waitFor();
   await page.goto(origin+'/clean-v5/index.html?role=teacher');await page.locator('[data-view=home]').waitFor();
   if(engine===webkit){
     const phone=await browser.newContext({...devices['iPhone 13']});
     // Reproduce the iOS Intl regression in the user's screenshots: numeric month
     // unexpectedly returned as the Arabic month name for Arabic locale.
     await phone.addInitScript(()=>{const native=Intl.DateTimeFormat.prototype.formatToParts;Intl.DateTimeFormat.prototype.formatToParts=function(...args){const p=native.apply(this,args),o=this.resolvedOptions();return o.calendar==='islamic-umalqura'&&o.locale.startsWith('ar')?p.map(x=>x.type==='month'?{...x,value:'رجب'}:x):p;};});
     const p=await phone.newPage();
     for(const r of ['manager','teacher','parent']){
       await p.goto(origin+'/clean-v5/index.html?role='+r);await p.locator('input[name=username]').fill('clean-'+r);await p.locator('input[name=password]').fill(password);await p.getByRole('button',{name:'دخول',exact:true}).click();await p.locator('[data-view=home]').waitFor();await assertNumericDate(p);
     }
     await phone.close();
   }
   await context.close();
 }
 console.log('HANI_CLEAN_SHELL_REAL_ROLE_LOGIN_NO_DOCUMENT_TRANSITIONS_PDF_AND_INK_PASS');
 }finally{for(const b of browsers)await b.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await pool.end();}
});
