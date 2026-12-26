'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit}=require('playwright'),{PDFDocument}=require('pdf-lib');
const root=path.join(__dirname,'..'),{serve,sessions}=require('../server-development/sequential-http.cjs');
const cleanDocs=require('../server-development/clean-documents.cjs'),policy=require('../server-development/sequential-policy.cjs');
const ink={version:1,strokes:[{width:.014,points:[[.12,.15],[.45,.55],[.88,.2]]}]};
test('clean document manager forms, independent teacher signatures, true official previews and immutable correction archives', {timeout:360000},async()=>{
 const dsn=process.env.HANI_CLEAN_DOC_DB;assert.ok(dsn);const u=new URL(dsn);assert.equal(u.pathname,'/hani_clean_docs');assert.ok(['localhost','127.0.0.1'].includes(u.hostname)||(process.env.GITHUB_ACTIONS==='true'&&u.hostname==='postgres'));const pool=new Pool({connectionString:dsn});let server,browsers=[],leastPool;
 const m={id:'clean-owner'},t={id:'clean-teacher-a'},b={id:'clean-teacher-b'},foreign={id:'clean-foreign'},student='clean-pupil',school='clean-fixture';
 try{
  for(const n of ['schema','sessions','student-schema','legacy-stage','staff-account-binding','daily-device','academic-terms','notification-receipts','manager-identity'])await pool.query(fs.readFileSync(path.join(root,'server-development',n+'.sql'),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$5,'manager'),($2,$5,'teacher'),($3,$5,'teacher'),($4,'foreign-fixture','teacher'),($6,$5,'student')",[m.id,t.id,b.id,foreign.id,school,student]);
  const auth=sessions(pool),store=require('../server-development/sequential-store.cjs').open(pool,{numbering:true}),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),academicTerms=require('../server-development/academic-terms.cjs').open(pool),managerIdentity=require('../server-development/manager-identity.cjs').open(pool);
  await auth.provision(t.id,'FixtureTeacher-A123');await auth.provision(b.id,'FixtureTeacher-B123');
  await academicTerms.save(m,{academicYear:'1448',semester:1,from:'2026-08-01',to:'2027-01-31',expectedAccount:m.id,expectedRevision:0,reviewed:true});
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'src-a',name:'معلم تجريبي أ',roles:['معلم','الموجه الطلابي']},{id:'src-b',name:'معلم تجريبي ب',roles:['معلم','وكيل المدرسة']},{id:'src-unbound',name:'معلم غير مرتبط',roles:['معلم']}],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4),($1,$5,$6,$4)',[school,'src-a',t.id,m.id,'src-b',b.id]);
  await pool.query('INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES($1,$2,$3,1,$4)',[school,student,'طالب اختبار','أ']);
  await pool.query('INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,1,$2,1,$3,$4::jsonb,$5)',[school,'أ','2026-08-01',JSON.stringify([{period:1,subject:'علوم',teacher:'src-a',start:'07:00',end:'07:45'}]),m.id]);
  // Production binding migration grants SELECT and INSERT only; ordinary CI
  // table ownership conceals PostgreSQL's UPDATE requirement for FOR SHARE.
  await pool.query("CREATE ROLE hani_catalog_fixture LOGIN PASSWORD 'catalog_fixture_only' NOSUPERUSER NOCREATEDB NOCREATEROLE");
  await pool.query('GRANT USAGE ON SCHEMA public TO hani_catalog_fixture; GRANT SELECT, UPDATE ON hani_sign_accounts,hani_sign_credentials,hani_legacy_stage TO hani_catalog_fixture; GRANT SELECT, INSERT ON hani_staff_account_bindings TO hani_catalog_fixture; GRANT SELECT ON hani_student_profiles,hani_class_timetable,hani_manager_identity TO hani_catalog_fixture; GRANT SELECT,INSERT,UPDATE ON hani_sign_records,hani_academic_terms TO hani_catalog_fixture; GRANT SELECT,INSERT ON hani_document_numbers,hani_sign_audit,hani_academic_object_scope TO hani_catalog_fixture; GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO hani_catalog_fixture');
  const leastDsn=new URL(dsn);leastDsn.username='hani_catalog_fixture';leastDsn.password='catalog_fixture_only';leastPool=new Pool({connectionString:leastDsn.href,max:2});
  const privileges=(await leastPool.query("SELECT has_table_privilege(current_user,'hani_staff_account_bindings','SELECT') AS can_read,has_table_privilege(current_user,'hani_staff_account_bindings','INSERT') AS can_insert,has_table_privilege(current_user,'hani_staff_account_bindings','UPDATE') AS can_update")).rows[0];assert.deepEqual(privileges,{can_read:true,can_insert:true,can_update:false});
  await assert.rejects(()=>leastPool.query("SELECT b.source_staff_id AS source,b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts s ON s.id=b.account AND s.school=b.school AND s.active=true AND s.role='teacher' JOIN hani_sign_credentials k ON k.account=s.id WHERE b.school=$1 FOR SHARE OF b,s,k",[school]),e=>e.code==='42501'&&/hani_staff_account_bindings/.test(e.message));
  const leastStore=require('../server-development/sequential-store.cjs').open(leastPool,{numbering:true});const appStore=Object.assign(Object.create(store),{cleanCatalog:leastStore.cleanCatalog,cleanCreate:leastStore.cleanCreate});
  console.log('HANI_PRODUCTION_BINDING_PRIVILEGE_REGRESSION_REPRODUCED_WITHOUT_ELEVATION');

  const fixtureScript=`import {mount} from '/clean-v5/documents.js';
const root=document.querySelector('main');let ctrl=new AbortController();const term={academicYear:'1448',semester:1,from:'2026-08-01',to:'2027-01-31'};
const ctx={me:{id:'clean-owner',role:'manager'},term,signal:ctrl.signal,api:async(p,o={})=>{let rr=await fetch('/api/signing/'+p,{method:o.method||'GET',headers:{'x-hani-role':'manager','x-hani-academic-year':'1448','x-hani-semester':'1','Content-Type':'application/json'},...(o.body?{body:JSON.stringify(o.body)}:{})});if(!rr.ok)throw Error((await rr.json()).error);return rr.json()},navigate:(name,params={})=>{ctrl.abort();ctrl=new AbortController();ctx.signal=ctrl.signal;root.replaceChildren();window.currentRoute=name;return mount(root,ctx,{name,params})},notice:(msg,type)=>window.lastNotice={msg,type},pdf:async(path,title)=>{const p=path.startsWith('/')?path:'/api/signing/'+path;const rr=await fetch(p,{headers:{'x-hani-role':'manager','x-hani-academic-year':'1448','x-hani-semester':'1'}});if(!rr.ok)throw Error('PDF '+rr.status);const bytes=await rr.arrayBuffer();window.lastPdf={path,title,length:bytes.byteLength,head:new TextDecoder().decode(bytes.slice(0,5))};},task:id=>window.lastTask=id,signature:canvas=>{let stroke=null,points=[];const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height].map(v=>Math.max(0,Math.min(1,v)))};canvas.addEventListener('pointerdown',e=>{stroke={width:.01,points:[point(e)]};points.push(stroke);canvas.setPointerCapture(e.pointerId)});canvas.addEventListener('pointermove',e=>{if(stroke)stroke.points.push(point(e));});canvas.addEventListener('pointerup',()=>stroke=null);return {vector:()=>({version:1,strokes:points}),clear:()=>{points=[];stroke=null}}}};
window.fixtureCtx=ctx;window.fixtureMount=ctx.navigate;ctx.navigate('meetings');`;
  const raw={...require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'910',HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'}), '/clean-doc-fixture.html':{type:'text/html; charset=utf-8',body:Buffer.from('<!doctype html><html lang="ar" dir="rtl"><link rel="stylesheet" href="/clean-v5/documents.css"><body><main></main><script type="module" src="/clean-doc-fixture.js"></script></body></html>')},'/clean-doc-fixture.js':{type:'text/javascript; charset=utf-8',body:Buffer.from(fixtureScript)},'/clean-v5/documents.js':{type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'clean-v5/documents.js'))},'/clean-v5/documents.css':{type:'text/css; charset=utf-8',body:fs.readFileSync(path.join(root,'clean-v5/documents.css'))}};
  const notification=require('../server-development/notification-inbox.cjs').open(pool);
  server=serve(appStore,auth,raw,{legacyStage:stage,academicTerms,staffLedger:require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),notificationInbox:notification,managerIdentity,ownerDashboard:{allowed:async actor=>[m.id,'empty-ui-manager'].includes(actor.id)},allowInsecureDevelopment:true});
  await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const origin='http://127.0.0.1:'+server.address().port;
  const tokens={m:await auth.issue(m.id),t:await auth.issue(t.id),b:await auth.issue(b.id),foreign:await auth.issue(foreign.id)};
  const call=(who,p,data)=>fetch(origin+'/api/signing/'+p,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+tokens[who],'x-hani-academic-year':'1448','x-hani-semester':'1','Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
  async function json(w,p,data,status=200){const r=await call(w,p,data);const value=await r.json();assert.equal(r.status,status,JSON.stringify(value));return value;}
  const scope=await academicTerms.resolve(m,{academicYear:'1448',semester:1});
  const catalog=await json('m','clean-documents/catalog');assert.equal(catalog.roster.length,3);assert.deepEqual(catalog.unavailableStaff,[{source:'src-unbound',name:'معلم غير مرتبط'}]);assert.equal((await call('foreign','clean-documents/catalog')).status,403);assert.equal(catalog.meetingTemplates.some(x=>x.id===13),false);assert.equal(catalog.guides.documents.length,15);assert.ok(catalog.assignments.some(x=>x.account===t.id&&x.subject==='علوم'));console.log('HANI_CLEAN_CATALOG_LEAST_PRIVILEGE_HTTP_PASS');
  const blank=await call('m','clean-documents/templates/weekly');assert.equal(blank.status,200);assert.equal((await PDFDocument.load(await blank.arrayBuffer())).getPageCount(),1);
  const win=await chromium.launch({args:['--no-sandbox']}),apple=await webkit.launch();browsers.push(win,apple);
  // Fresh reset owner: neither term dates nor school profile exist. The catalog and
  // approved PDFs must be browseable; creating official records still requires setup.
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('empty-ui-manager','empty-ui-school','manager')");
  const freshCtx=await apple.newContext({viewport:{width:1024,height:768},isMobile:true,hasTouch:true});await freshCtx.addCookies([{name:'hani_session_manager',value:await auth.issue('empty-ui-manager'),url:origin,httpOnly:true,sameSite:'Strict'}]);
  const fresh=await freshCtx.newPage();let legacyLoads=[],navRequests=0;fresh.on('request',r=>{if(r.isNavigationRequest()&&r.frame()===fresh.mainFrame())navRequests++;if(/v5-original\/|hani-portal\.html|hani-view-guard\.js/.test(r.url()))legacyLoads.push(r.url());});
  await fresh.goto(origin+'/clean-v5/index.html?role=manager');await fresh.locator('[data-view=home]').waitFor();const initial=await fresh.getByRole('button',{name:/سجلاتي المدرسية/}).elementHandle();await fresh.locator('[data-view=home] .folder-wrap details').first().waitFor();assert.ok(await initial.evaluate(e=>e.isConnected),'organizer must not replace the navigation button');
  await fresh.getByRole('button',{name:/سجلاتي المدرسية/}).click();await fresh.getByRole('button',{name:/السجلات السنوية/}).click();await fresh.getByRole('button',{name:/الاجتماعات المدرسية/}).click();await fresh.locator('[data-view=meetings] .doc-card-thumb[data-actual-pdf=true] canvas').first().waitFor({timeout:60000});
  assert.equal(await fresh.locator('[data-view=meetings] .doc-record-main').count(),8);const canvasProof=await fresh.locator('[data-view=meetings] .doc-card-thumb[data-actual-pdf=true] canvas').first().evaluate(c=>{const bounds=c.getBoundingClientRect(),top=c.getContext('2d').getImageData(0,0,c.width,Math.round(c.height*.24)).data;return {width:c.width,height:c.height,shown:bounds.width,ink:top.some((v,i)=>i%4!==3&&v<180)}});assert.ok(canvasProof.height===540&&canvasProof.width>300&&canvasProof.shown>=100&&canvasProof.ink,JSON.stringify(canvasProof));
  await fresh.getByRole('button',{name:/اجتماع استراتيجيات التعليم والتعلم/}).click();await fresh.getByRole('button',{name:'معاينة النموذج الفارغ',exact:true}).waitFor();await fresh.getByRole('button',{name:'معاينة النموذج الفارغ',exact:true}).click();await fresh.locator('dialog .pdf-stage [data-pdf-page="1"][data-rendered=true] canvas').waitFor({timeout:60000});await fresh.getByRole('button',{name:'رجوع',exact:true}).click();await fresh.getByRole('button',{name:'رجوع إلى القسم السابق',exact:true}).click();await fresh.locator('[data-view=meetings]').waitFor();
  await fresh.locator('[data-route=home]').click();await fresh.getByRole('button',{name:/خطاباتي/}).click();await fresh.getByRole('button',{name:/خطاب فارغ/}).waitFor();assert.ok(await fresh.getByRole('button',{name:/تكليف معلم/}).isVisible());
  await fresh.locator('[data-route=home]').click();await fresh.getByRole('button',{name:/الغياب والانتظار/}).click();await fresh.getByRole('button',{name:/مساءلات الغياب/}).click();await fresh.getByRole('button',{name:'معاينة نموذج المساءلة الفارغ',exact:true}).waitFor();await fresh.getByRole('button',{name:'معاينة نموذج المساءلة الفارغ',exact:true}).click();await fresh.locator('dialog .pdf-stage [data-pdf-page="1"][data-rendered=true] canvas').waitFor({timeout:60000});await fresh.getByRole('button',{name:'رجوع',exact:true}).click();
  assert.equal(navRequests,1);assert.deepEqual(legacyLoads,[]);await freshCtx.close();


  // Actual iPad-sized manager entry, synthetic school and accounts only.
  const ctx=await apple.newContext({viewport:{width:1024,height:768},isMobile:true,hasTouch:true});
  await ctx.addCookies([{name:'hani_session_manager',value:tokens.m,url:origin,httpOnly:true,sameSite:'Strict'}]);
  const proofDir=path.join(root,'test-artifacts','clean-visual');fs.mkdirSync(proofDir,{recursive:true});
  async function screen(p,name){await p.screenshot({path:path.join(proofDir,name+'.png')});}
  async function openMeeting(group,caption){
   const page=await ctx.newPage();await page.goto(origin+'/clean-v5/index.html?role=manager');
   await page.locator('[data-view=home]').waitFor();await page.getByRole('button',{name:/سجلاتي المدرسية/}).click();await page.getByRole('button',{name:/السجلات السنوية/}).click();await page.getByRole('button',{name:/الاجتماعات المدرسية/}).click();
   await page.locator('[data-view=meetings]').waitFor();if(group!=='general')await page.locator('.doc-tabs [data-key="'+group+'"]').click();
   const card=page.locator('[data-view=meetings] .doc-record').filter({hasText:caption}).first();await card.locator('.doc-record-main').click();await page.locator('[data-view=meeting] .doc-kind-meeting').waitFor();return page;
  }
  async function fillAndCapture(group,caption,file,decision,attendance,duties){
   const p=await openMeeting(group,caption),form=p.locator('[data-view=meeting] form');
   await form.getByLabel('وقت الاجتماع').fill('09:00');
   assert.equal(await form.getByLabel('القرارات المعتمدة').inputValue(),'');
   await form.getByRole('button',{name:'إدراج مقترح القرارات',exact:true}).click();
   assert.ok((await form.getByLabel('القرارات المعتمدة').inputValue()).length>10);
   await form.getByLabel('القرارات المعتمدة').fill(decision);
   const attendees=form.locator('fieldset').filter({has:p.locator('legend',{hasText:'الحاضرون'})});
   for(const id of attendance)await attendees.locator('input[value="'+id+'"]').check();
   const duty=form.locator('fieldset').filter({has:p.locator('legend',{hasText:'المكلفون — توقيع مستقل'})});
   for(const id of duties)await duty.locator('input[value="'+id+'"]').check();
   const sizes=await form.evaluate(e=>{const box=n=>{const b=n?.getBoundingClientRect();return b?{x:Math.round(b.x),y:Math.round(b.y),width:Math.round(b.width),height:Math.round(b.height),bottom:Math.round(b.bottom)}:null};const main=e.closest('main');return {viewport:{width:innerWidth,height:innerHeight},form:box(e),fields:box(e.querySelector('.doc-author-fields')),signature:box(e.querySelector('.doc-sign-box')),participants:[...e.querySelectorAll('fieldset')].map(x=>({title:x.querySelector('legend')?.textContent,...box(x)})),actions:box(e.querySelector('.doc-actions')),footer:box(document.querySelector('#shell-footer')),main:main?{...box(main),scrollHeight:main.scrollHeight,clientHeight:main.clientHeight}:null};});fs.writeFileSync(path.join(proofDir,file+'-layout.json'),JSON.stringify(sizes,null,2));console.log('INPUT_LAYOUT',file,JSON.stringify(sizes));try{await form.screenshot({path:path.join(proofDir,file+'-00-full-form.png'),timeout:15000});}catch(e){console.log('FULL_FORM_CAPTURE_LIMIT',file,e.message.slice(0,180));}
   await p.locator('[data-view=meeting] h1, [data-view=meeting] h2').first().evaluate(x=>x.scrollIntoView({block:'start'}));
   await screen(p,file+'-01-data');
   await form.getByLabel('القرارات المعتمدة').evaluate(x=>x.scrollIntoView({block:'start'}));await screen(p,file+'-02-decisions');
   await attendees.evaluate(x=>x.scrollIntoView({block:'center'}));await screen(p,file+'-03-participants');
   const canvas=form.locator('.doc-sign-box canvas');await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox();assert.ok(b.width>144&&b.height>50);await p.mouse.move(b.x+25,b.y+25);await p.mouse.down();await p.mouse.move(b.x+120,b.y+45,{steps:5});await p.mouse.up();
   await form.getByRole('button',{name:'معاينة الملف',exact:true}).scrollIntoViewIfNeeded();await screen(p,file+'-04-signature');
   await form.getByRole('button',{name:'معاينة الملف',exact:true}).click();
   await p.locator('dialog .pdf-stage [data-pdf-page="1"][data-rendered=true] canvas').waitFor({timeout:60000});await screen(p,file+'-05-pdf-preview');
   console.log('INPUT_PREVIEW_OK',file);await p.close();
  }
  await fillAndCapture('general','اجتماع استراتيجيات التعليم والتعلم','01-general-meeting','مثال تعبئة تجريبي: تطبيق استراتيجية مناسبة لكل صف ومراجعة الأثر في لقاء المتابعة.',[t.id,b.id],[]);
  await fillAndCapture('committee','اللجنة الإدارية','02-committee-meeting','مثال تعبئة تجريبي: مراجعة توزيع المسؤوليات الفعلية وتحديد موعد متابعة التنفيذ.',[t.id,b.id],[m.id,t.id,b.id]);
  await fillAndCapture('role','الموجه الطلابي','03-role-assignment','مثال تعبئة تجريبي: توثيق اطلاع المكلف على وصفه الوظيفي ومتابعة الأعمال المسندة إليه.',[t.id,b.id],[t.id]);
  fs.writeFileSync(path.join(proofDir,'ABOUT.txt'),'Synthetic school and staff, actual manager UI, WebKit, 1024x768. Source 31eee8324447012b7449f395e98a3779cf943963. No real school data.\n');
  await ctx.close();console.log('ALL_MANAGER_INPUT_PREVIEW_IMAGES_READY');
 }finally{for(const b of browsers)await b.close();if(server)await new Promise(r=>server.close(r));if(leastPool)await leastPool.end();await pool.end();}
});