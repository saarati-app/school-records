'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process'),{Pool}=require('pg'),{webkit}=require('playwright'),{PDFDocument}=require('pdf-lib');
const {serve,sessions}=require('../../server-development/sequential-http.cjs');
const {open}=require('../../server-development/sequential-store.cjs');
test('WebKit: manager issues synthetic student and staff drafts; approved certificate is signed and archived as A4',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let browser,server;
 const manager='acceptance-manager',teacher='acceptance-teacher-4',student='demo-student-2-3',neighbor='appreciation-neighbor',school='appreciation-synthetic',date='2026-12-16';
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$5,'manager'),($2,$5,'teacher'),($3,$5,'student'),($4,'certificate-other-synthetic','manager')",[manager,teacher,student,neighbor,school]);
  await pool.query("INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES ($1,$2,'طالب تجريبي للشهادة',2,'A')",[school,student]);
  const store=open(pool,{appreciation:true}),auth=sessions(pool),assets={},root=path.resolve(__dirname,'../..');
  for(const f of ['hani-portal.html','hani-portal.js','hani-qr.js','hani-appreciation.html','hani-appreciation.js','hani-visual-status.js','hani-sequential-ui.html','hani-sequential-ui.js','ink496.js','hani-archive.html','hani-archive.js','hani-pdf-preview.js'])
   assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  Object.assign(assets,require('../../server-development/pdf-preview-vendor-assets.cjs').pdfPreviewVendorAssets(root));
  assets['/hani-reconciliation-runtime.json']={type:'application/json; charset=utf-8',body:'{"enabled":true}'};
  server=serve(store,auth,assets,{allowInsecureDevelopment:true,appreciation:true});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const url='http://127.0.0.1:'+server.address().port,ep='/api/signing/appreciation';
  browser=await webkit.launch();
  const openPortal=async (id,viewport)=>{
   const context=await browser.newContext({viewport,hasTouch:true,acceptDownloads:true});
   await context.addCookies([{name:'hani_session',value:await auth.issue(id),url,httpOnly:true,sameSite:'Strict'}]);
   const p=await context.newPage();await p.goto(url+'/hani-portal.html');await p.locator('#home').waitFor();return p;
  };
  const mgr=await openPortal(manager,{width:1024,height:768});
  const t=await openPortal(teacher,{width:390,height:844}),n=await openPortal(neighbor,{width:390,height:844});
  for(const p of [t,n]){assert.equal((await p.request.get(url+ep)).status(),403);assert.equal(await p.locator('a[href="/hani-appreciation.html"]').count(),0);}
  await mgr.locator('a[href="/hani-appreciation.html"]').click();
  await mgr.locator('#create').waitFor();
  const create=async(who,type,copy)=>{
   await mgr.locator('#recipient').selectOption(who);await mgr.locator('#date').fill(date);await mgr.locator('#template').selectOption(type);
   if(copy){await mgr.locator('#text').fill(copy);assert.equal(await mgr.locator('#text').inputValue(),copy);}
   assert.equal(await mgr.locator('#date').inputValue(),date);
   assert.equal(await mgr.locator('#template').inputValue(),type);
   await mgr.bringToFront();
   const button=mgr.getByRole('button',{name:'إنشاء مسودة للتوقيع'});
   const [res]=await Promise.all([mgr.waitForResponse(r=>new URL(r.url()).pathname===ep&&r.request().method()==='POST',{timeout:12000}),button.click()]).catch(async e=>{throw Error('Submission did not produce a response; '+await mgr.locator('#status').innerText(),{cause:e})});
   assert.equal(res.status(),200);await mgr.locator('#open-signature').waitFor();
   return res.json();
  };
  const staff=await create(teacher,'initiative');
  assert.equal(staff.appreciation.recipientRole,'teacher');
  const maxCopy=('شكرًا للمشاركة التجريبية. '+'المساهمة'.repeat(50)).slice(0,400);
  const raw=await create(student,'custom',maxCopy);
  assert.equal(raw.appreciation.recipientRole,'student');
  assert.equal(raw.appreciation.text,maxCopy);
  const id=raw.id,pdf='/api/signing/records/'+id+'/pdf';
  assert.equal((await mgr.request.get(url+pdf)).status(),409);
  assert.equal((await t.request.get(url+pdf)).status(),404);
  await mgr.locator('#open-signature').click();
  const pad=mgr.locator('#pad');await pad.waitFor();await pad.scrollIntoViewIfNeeded();await mgr.bringToFront();
  const bounds=await pad.boundingBox();assert.ok(bounds);
  await mgr.mouse.move(bounds.x+bounds.width*.2,bounds.y+bounds.height*.26);await mgr.mouse.down();
  await mgr.mouse.move(bounds.x+bounds.width*.62,bounds.y+bounds.height*.57,{steps:9});await mgr.mouse.up();
  await mgr.locator('#sign').click();
  await mgr.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('تم حفظ التوقيع في الخادم'));
  await mgr.locator('#approve').click();
  await mgr.waitForFunction(()=>document.querySelector('#state')?.textContent==='معتمد ومقفل');
  const approved=await store.read({id:manager},id);
  assert.equal(approved.slots[0].signedBy,manager);assert.equal(approved.approval.by,manager);
  await mgr.goto(url+'/hani-archive.html');
  await mgr.locator('#kind').selectOption('appreciation');
  await mgr.locator('#reference').fill('missing-reference');
  assert.equal(await mgr.locator('#rows article').count(),0);
  await mgr.locator('#reference').fill(id.slice(-8));
  const card=mgr.locator('#rows article[data-category=appreciation]');
  await card.getByText('شهادة شكر وتقدير',{exact:false}).waitFor();
  const link=card.locator('button[data-record-id="'+id+'"][data-record-version="'+approved.version+'"]');await link.waitFor();
  assert.equal((await t.request.get(url+'/api/signing/archive')).status(),403);assert.equal((await n.request.get(url+pdf+'?version='+approved.version)).status(),404);
  await link.click();const preview=mgr.locator('.hani-shared-pdf-dialog[open]');await preview.waitFor();await preview.locator('.hani-pdf-rendered-pages img').first().waitFor({timeout:45000});assert.equal(await preview.locator('.hani-pdf-rendered-pages img').first().evaluate(img=>img.naturalWidth>0&&img.naturalHeight>0),true);assert.equal(mgr.context().pages().length,1);
  const download=preview.getByRole('link',{name:'تنزيل PDF الكامل'});await download.waitFor();const [dl]=await Promise.all([mgr.waitForEvent('download'),download.click()]);
  const rawPdf=fs.readFileSync(await dl.path()),d=await PDFDocument.load(rawPdf),{width,height}=d.getPage(0).getSize();
  assert.equal(d.getPageCount(),1);assert.ok(Math.abs(width-841.89)<1&&Math.abs(height-595.28)<1);
  const text=execFileSync('pdftotext',['-layout','-','-'],{input:rawPdf,encoding:'utf8'});
  assert.match(text,/G 2026-12-16 [|] H 1448-07-07/);
  const archives=await pool.query('SELECT pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,approved.version]);
  assert.deepEqual(rawPdf,archives.rows[0].pdf);
  console.log('HANI_APPRECIATION_ISSUER_SIGNED_ARCHIVED_PDF_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
