const {test,expect,chromium,webkit,devices}=require('@playwright/test');
const {Pool}=require('pg'),fs=require('node:fs'),path=require('node:path');
const root=process.env.GITHUB_WORKSPACE;
const {open}=require(path.join(root,'server-development/sequential-store.cjs'));
const {serve,sessions}=require(path.join(root,'server-development/sequential-http.cjs'));
test('manager iPad and teacher iPhone complete sequential server signing',async()=>{test.setTimeout(90000);const pool=new Pool({connectionString:process.env.HANI_TEST_DB});let server,browser;try{const auth=sessions(pool),store=open(pool),m=await auth.issue('m'),t=await auth.issue('t');await store.create({id:'m'},'ui-record','مستند اختبار',[{id:'initial',account:'m',role:'manager'},{id:'teacher',account:'t',role:'teacher'},{id:'final',account:'m',role:'manager'}]);await store.create({id:'m'},'ui-other-record','مستند آخر',[{id:'initial',account:'m',role:'manager'}]);const assets={};for(const f of ['hani-sequential-ui.html','hani-sequential-ui.js','ink496.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};server=serve(store,auth,assets);await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/hani-sequential-ui.html';browser=await webkit.launch();const manager=await browser.newPage({...devices['iPad Mini']}),teacher=await browser.newPage({...devices['iPhone 13']});for(const [p,token] of [[manager,m],[teacher,t]]){await p.goto(url);await p.locator('#token').fill(token);await p.locator('#record').fill('ui-record');await p.locator('#open').click();await expect(p.locator('#connection')).toBeHidden();await expect(p.locator('#body')).toHaveText('مستند اختبار');await expect(p.locator('#state')).toHaveText('بانتظار المدير');await expect(p.locator('#status')).toHaveText(p===manager?'تم فتح المستند':'');}for(const p of [manager,teacher]){await expect(p.locator('h1')).toHaveText('منظومتي المدرسية');expect(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);await expect(p.locator('#inbox-list')).toHaveCSS('display','grid');}async function sign(p){await expect(p.locator('#sign-area')).toBeVisible();await p.locator('#pad').scrollIntoViewIfNeeded();await expect(p.locator('#pad')).toBeInViewport({ratio:0.9});const b=await p.locator('#pad').boundingBox();await p.mouse.move(b.x+b.width*.2,b.y+b.height*.3);await p.mouse.down();await p.mouse.move(b.x+b.width*.65,b.y+b.height*.6,{steps:10});await p.mouse.up();await expect.poll(()=>p.locator('#pad').evaluate(c=>{const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return a.some((v,i)=>i%4===3&&v>0)})).toBe(true);await p.locator('#sign').click();await expect(p.locator('#status')).toHaveText('تم حفظ التوقيع في الخادم');}await manager.route('**/api/signing/records/ui-other-record',route=>route.fulfill({status:503,json:{error:'تعذر فتح المستند الآخر'}}));await manager.locator('[data-record="ui-other-record"]').click();await expect(manager.locator('#status')).toHaveText('تعذر فتح المستند الآخر');await expect(manager.locator('#body')).toHaveText('مستند اختبار');await manager.unroute('**/api/signing/records/ui-other-record');await expect(teacher.locator('#sign-area')).toBeHidden();await expect(teacher.locator('#notice')).toHaveText('لا توجد مستندات بانتظار إجراء منك');await manager.locator('#method').selectOption('in-person');await manager.locator('#signature-size').fill('50');await sign(manager);await expect(manager.locator('#saved-ink svg')).toHaveCount(1);await expect(manager.locator('#saved-ink path')).toHaveAttribute('stroke','#194da6');await expect(teacher.locator('[data-record="ui-record"]')).toContainText('بانتظار توقيعك',{timeout:15000});await expect(teacher.locator('#sign-area')).toBeVisible({timeout:15000});await sign(teacher);await manager.locator('#refresh').click();await sign(manager);await manager.locator('#approve').click();await expect(manager.locator('#state')).toHaveText('معتمد ومقفل');await expect(manager.locator('[data-record="ui-record"]')).toContainText('معتمد');await expect(manager.locator('[data-record="ui-record"]')).toHaveAttribute('data-state','approved');await expect(manager.locator('#cloud-list')).toContainText('ui-record');const approved=await store.read({id:'m'},'ui-record');expect(approved.approval).toBeTruthy();const pdf=await manager.request.get(url.replace('/hani-sequential-ui.html','/api/signing/records/ui-record/pdf'),{headers:{Authorization:'Bearer '+m}});expect(pdf.status()).toBe(200);expect((await pdf.body()).subarray(0,5).toString()).toBe('%PDF-');await expect(teacher.locator('#cloud-archive')).toBeHidden();await manager.locator('[data-archive-record="ui-record"]').click();await expect(manager.locator('#status')).toContainText('تم التحقق من سلامة PDF');await expect(manager.locator('[data-archive-record="ui-record"]').locator('..').locator('[data-archive-share]')).toBeVisible();await expect(teacher.locator('#archive-batch-prepare')).toHaveCount(0);await manager.locator('#archive-batch-prepare').click();await expect(manager.locator('#status')).toContainText('تم التحقق من سلامة دفعة الأرشيف');await expect(manager.locator('[data-batch-share]')).toBeVisible();await expect(teacher.locator('#state')).toHaveText('معتمد ومقفل',{timeout:15000});await expect(teacher.locator('#reopen-area')).toBeHidden();await manager.locator('#reason').fill('تصحيح تجريبي');await manager.locator('#reopen').click();await expect(manager.locator('#status')).toHaveText('تم حفظ النسخة السابقة وإعادة فتح المستند');const r=await store.read({id:'m'},'ui-record');expect(r.history[0].snapshot.slots.map(s=>s.signedBy)).toEqual(['m','t','m']);expect(r.history[0].snapshot.slots[0].method).toBe('in-person');expect(r.history[0].snapshot.slots[0].size).toBe(.5);expect(r.slots.every(s=>!s.ink)).toBe(true);await expect(manager.locator('#cloud-list')).toContainText('ui-record');const archived=await manager.request.get(url.replace('/hani-sequential-ui.html','/api/signing/records/ui-record/pdf?version='+r.history[0].snapshot.version),{headers:{Authorization:'Bearer '+m}});expect(archived.status()).toBe(200);expect(await archived.body()).toEqual(await pdf.body());await expect(teacher.locator('#create-area')).toBeHidden();await expect(manager.locator('#template option')).toHaveCount(38);await manager.locator('#template').selectOption('t07');await manager.locator('#new-id').fill('ui-template');await manager.locator('#new-body').fill('مساءلة تجريبية');await manager.locator('#new-slots [data-f=account]').selectOption('m');await expect(manager.locator('#new-slots [data-f=account]')).toHaveValue('m');await manager.locator('#create-record').click();await expect(manager.locator('#status')).toHaveText('تم إنشاء مستند التوقيع');const created=await store.read({id:'m'},'ui-template');expect(created.source.templateId).toBe('t07');expect(created.source.positions[0].x).toBe(.1);}finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end();}});

test('supervisor sees assigned and official school records read-only while parent and student stay assigned-only',async()=>{
 test.setTimeout(90000);const pool=new Pool({connectionString:process.env.HANI_TEST_DB});let server,browser;
 try{
  // Dedicated schools make the exact inbox assertions independent of earlier fixture records.
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('ui-scope-manager','ui-scope','manager'),('ui-scope-foreign-manager','ui-scope-foreign','manager'),('ui-supervisor','ui-scope','supervisor'),('ui-parent','ui-scope','parent'),('ui-other-parent','ui-scope','parent'),('ui-student','ui-scope','student')");
  const auth=sessions(pool),store=open(pool),managerId='ui-scope-manager',foreignManagerId='ui-scope-foreign-manager';
  for(const id of ['ui-parent','ui-other-parent'])await store.linkParent({id:managerId},id,'ui-student',true);
  for(const [id,role] of [['ui-supervisor','supervisor'],['ui-parent','parent'],['ui-other-parent','parent'],['ui-student','student']]){
   await store.create({id:managerId},'doc-'+id,'اختبار صلاحيات '+role,[{id:'a',account:id,role}],null,role==='parent'?'ui-student':null);
  }
  const catalog=require(path.join(root,'server-development/sequential-catalog.cjs'));
  const source=catalog.source('t12',[{slot:'a',page:1,x:.1,y:.1,w:.3,h:.1}]);
  await store.create({id:managerId},'ui-scope-official','محضر رسمي للمدرسة',[{id:'a',account:managerId,role:'manager'}],source);
  await store.create({id:managerId},'ui-scope-generic','مستند غير مشمول بالعرض المدرسي',[{id:'a',account:managerId,role:'manager'}]);
  await store.create({id:foreignManagerId},'ui-scope-foreign-official','محضر رسمي لمدرسة أخرى',[{id:'a',account:foreignManagerId,role:'manager'}],source);
  const assets={};for(const f of ['hani-sequential-ui.html','hani-sequential-ui.js','ink496.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  server=serve(store,auth,assets);await new Promise(r=>server.listen(0,'127.0.0.1',r));browser=await webkit.launch();
  const origin='http://127.0.0.1:'+server.address().port;
  for(const [id,title] of [['ui-supervisor','المشرف'],['ui-parent','ولي الأمر'],['ui-student','الطالب']]){
   const token=await auth.issue(id),p=await browser.newPage({...devices['iPhone 13']});await p.goto(origin+'/hani-sequential-ui.html');await p.locator('#token').fill(token);await p.locator('#open').click();await expect(p.locator('#role-title')).toHaveText('بوابة '+title);
   const own=p.locator('[data-record="doc-'+id+'"]'),expected=id==='ui-supervisor'?['doc-'+id,'ui-scope-official']:['doc-'+id];
   await expect.poll(async()=>p.locator('#inbox-list button').evaluateAll(b=>b.map(x=>x.dataset.record).sort())).toEqual(expected.sort());
   await expect(p.locator('#create-area')).toBeHidden();
   if(id==='ui-supervisor'){
    await expect(p.locator('[data-record="ui-scope-generic"]')).toHaveCount(0);await expect(p.locator('[data-record="ui-scope-foreign-official"]')).toHaveCount(0);
    const official=p.locator('[data-record="ui-scope-official"]');await official.locator('xpath=ancestor::details').locator('summary').click();await official.click();await expect(p.locator('#supervisor-document-title')).toHaveText('محضر رسمي للمدرسة');await expect(p.locator('#supervisor-pdf-pages iframe')).toHaveAttribute('src',/^blob:/,{timeout:15000});const preview=await p.request.get(origin+'/api/signing/records/ui-scope-official/preview-pdf?version=1',{headers:{Authorization:'Bearer '+token}});expect(preview.status()).toBe(200);expect((await preview.body()).subarray(0,5).toString()).toBe('%PDF-');await expect(p.locator('#body')).toBeHidden();await expect(p.locator('#steps')).toBeHidden();await expect(p.locator('#sign-area')).toBeHidden();await expect(p.locator('#approve')).toBeHidden();await expect(p.locator('#reopen-area')).toBeHidden();await expect(p.locator('#ack-area')).toBeHidden();
    const denied=await p.request.post(origin+'/api/signing/records/ui-scope-official/edit',{headers:{Authorization:'Bearer '+token},data:{version:1,body:'محاولة تعديل غير مصرح بها'}});expect(denied.status()).toBe(403);
    for(const record of ['ui-scope-generic','ui-scope-foreign-official'])expect((await p.request.get(origin+'/api/signing/records/'+record,{headers:{Authorization:'Bearer '+token}})).status()).toBe(404);
    await p.locator('#supervisor-back').click();await expect(p.locator('#inbox')).toBeVisible();await own.locator('xpath=ancestor::details').locator('summary').click();
   }
   await own.click();await expect(p.locator('#sign-area')).toBeVisible();await expect(p.locator('#approve')).toBeHidden();await expect(p.locator('#reopen-area')).toBeHidden();await expect(p.locator('#family-area')).toBeHidden();if(id==='ui-supervisor'){await expect(p.locator('#ack-area')).toBeHidden();const ack=await p.request.post(origin+'/api/signing/records/doc-'+id+'/ack',{headers:{Authorization:'Bearer '+token},data:{version:1}});expect(ack.status()).toBe(200);await p.locator('#supervisor-back').click();await expect(p.locator('#inbox')).toBeVisible();}else{await p.locator('#ack-read').click();await expect(p.locator('#status')).toHaveText('تم تسجيل تأكيد الاطلاع');}expect((await store.receipts({id:managerId},'doc-'+id)).some(r=>r.actor===id&&r.version===1)).toBe(true);await p.locator('#inbox-logout').click();await expect(p.locator('#role-home')).toBeHidden();await expect(p.locator('#connection')).toBeVisible();await p.close();
  }
  const manager=await browser.newPage({...devices['iPad Mini']});await manager.goto(origin+'/hani-sequential-ui.html');await manager.locator('#token').fill(await auth.issue(managerId));await manager.locator('#open').click();await expect(manager.locator('#family-area')).toBeVisible();await manager.locator('#family-parent').selectOption('ui-parent');await manager.locator('#family-student').selectOption('ui-student');await manager.locator('#family-unlink').click();await expect(manager.locator('#status')).toHaveText('تم إلغاء ربط ولي الأمر');await manager.locator('#family-link').click();await expect(manager.locator('#status')).toHaveText('تم اعتماد ربط ولي الأمر');await manager.locator('[data-record="doc-ui-parent"]').click();await expect(manager.locator('#receipts-list')).toContainText('ui-parent');await manager.close();
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});

test('clean V5 opens approved sequential signing with the same owner session and exact native PDF',async()=>{
 test.setTimeout(90000);
 const pool=new Pool({connectionString:process.env.HANI_TEST_DB});let server,browser;
 const {originalV5Assets,prefix}=require(path.join(root,'server-development/original-v5-assets.cjs'));
 const {PDFDocument}=require('pdf-lib');
 try{
  const auth=sessions(pool),store=open(pool),token=await auth.issue('m');
  const rawAssets=originalV5Assets(),assets={...rawAssets};
  for(const f of ['hani-sequential-ui.html','hani-sequential-ui.js','hani-visual-status.js','ink496.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  server=serve(store,auth,assets,{ownerProtectedAssets:new Set(Object.keys(rawAssets)),ownerDashboard:{allowed:async a=>a.id==='m',needsActivation:async()=>false}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch();const manager=await browser.newPage({...devices['iPad Mini']});
  await manager.context().addCookies([{name:'hani_session',value:token,url:origin,httpOnly:true}]);
  await manager.route(/^https?:/,route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await manager.goto(origin+prefix+'index.html');
  await expect(manager.locator('.hani-home-main-grid')).toBeVisible({timeout:30000});
  await expect(manager.locator('#v5-sequential-entry')).toHaveCount(0);
  await manager.locator('[data-go="all13"]').click();
  await expect(manager.locator('#v5-sequential-entry')).toBeVisible({timeout:30000});
  await manager.locator('#v5-sequential-entry').click();
  await expect(manager.locator('h1')).toHaveText('التوقيع التتابعي');
  await expect(manager.locator('#create-area')).toBeVisible();
  await expect(manager.locator('#connection')).toBeHidden();
  await expect(manager.locator('#family-area')).toBeHidden();
  await expect(manager.locator('#paper-attendance-create')).toBeHidden();
  const doc=await PDFDocument.create();doc.addPage([595,842]);const pdf=Buffer.from(await doc.save());
  await manager.locator('#v5-signing-file').setInputFiles({name:'synthetic-v5-record.pdf',mimeType:'application/pdf',buffer:pdf});
  await manager.locator('#new-body').fill('سجل V5 تجريبي للتوقيع');
  const slot=manager.locator('#new-slots fieldset').first();
  await slot.locator('[data-f="role"]').selectOption('teacher');
  await slot.locator('[data-f="account"]').selectOption('t');
  const id=await manager.locator('#new-id').inputValue();
  await manager.locator('#create-record').click();
  await expect(manager.locator('#status')).toHaveText('تم إنشاء مستند التوقيع');
  const stored=await store.read({id:'m'},id);
  expect(stored.source.pdf).toBe(pdf.toString('base64'));expect(stored.slots[0].account).toBe('t');
  expect((await store.read({id:'t'},id)).id).toBe(id);
  await manager.locator('#v5-signing-back').click();
  await expect(manager.locator('.hani-home-main-grid')).toBeVisible({timeout:30000});
  await expect(manager.locator('#v5-sequential-entry')).toHaveCount(0);
  await manager.locator('[data-go="all13"]').click();
  await expect(manager.locator('#v5-sequential-entry')).toBeVisible({timeout:30000});
  console.log('V5_RAW_SEQUENTIAL_SAME_SESSION_EXACT_PDF_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
