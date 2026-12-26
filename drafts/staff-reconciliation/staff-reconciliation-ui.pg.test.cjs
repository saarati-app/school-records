'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{webkit}=require('playwright');
const {serve,sessions}=require('../../server-development/sequential-http.cjs'),{openHttp}=require('./staff-evidence-http.cjs'),{open}=require('./hodoor-store.cjs');
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
test('isolated WebKit manager UI at iPhone and iPad viewport: default Hijri, red unresolved row, review, role denial',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let browser,server;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('ui-phone-m','ui-phone','manager'),('ui-phone-t','ui-phone','teacher'),('ui-pad-m','ui-pad','manager'),('ui-pad-t','ui-pad','teacher')");
  const auth=sessions(pool),store=open(pool),assets={};for(const f of ['staff-reconciliation.html','staff-reconciliation.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,f))};
  server=serve({},auth,assets,{allowInsecureDevelopment:true,staffReconciliation:openHttp(pool),staffLedger:require('../../server-development/staff-ledger.cjs').open(pool)});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch({headless:true});
  for(const [suffix,viewport] of [['phone',{width:390,height:844}],['pad',{width:820,height:1180}]]){
   const manager='ui-'+suffix+'-m',teacher='ui-'+suffix+'-t';await store.commit({id:manager},{mapping:{teacher:0,day:1,state:2},teacherMap:{One:teacher},statusMap:{Absent:'absent'},fileDigest:'a'.repeat(64),worksheetIndex:1,dateFormat:'iso',rows:[['One','2026-12-13','Absent']]});
   const context=await browser.newContext({viewport,hasTouch:true});await context.addCookies([{name:'hani_session',value:await auth.issue(manager),url,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();await page.goto(url+'/staff-reconciliation.html');await page.locator('#panel').waitFor({state:'visible'});await page.waitForFunction(()=>document.getElementById('status').textContent==='تم عرض التقرير');
   assert.equal(await page.locator('#calendar').inputValue(),'hijri');assert.equal(await page.locator('#reportCalendar').inputValue(),'hijri');
   await page.locator('#reportCalendar').selectOption('gregorian');await page.locator('#reportFrom').fill('2026-12-13');await page.locator('#reportTo').fill('2026-12-13');await page.locator('#load').click();await page.locator('#rows tr.review').waitFor();assert.match(await page.locator('#rows').innerText(),/غياب غير معالج/);
   {const layout=await page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('main *')].filter(x=>x.getBoundingClientRect().right>window.innerWidth+2||x.getBoundingClientRect().left< -2).slice(0,8).map(x=>[x.tagName,x.id,Math.round(x.getBoundingClientRect().width)])}));assert(layout.scroll<=layout.width+2,JSON.stringify(layout))}
   await page.locator('#calendar').selectOption('gregorian');await page.locator('#from').fill('2026-12-13');await page.locator('#to').fill('2026-12-13');await page.locator('#kind').selectOption('sick');await page.locator('#external').selectOption('approved');await page.locator('#file').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:image});await page.locator('#create').click();const draft=page.locator('article[data-state="draft"]');await draft.waitFor();assert.match(await page.locator('#rows').innerText(),/غياب غير معالج/);
   await draft.getByRole('textbox',{name:'سبب القرار'}).fill('مراجعة مستند وهمي');await draft.getByRole('checkbox').check();await draft.getByRole('button',{name:'اعتماد المراجعة'}).click();await page.locator('article[data-state="reviewed"]').waitFor();assert.match(await page.locator('#rows').innerText(),/مرضية/);assert.equal(await page.locator('#rows tr.review').count(),0);
   await context.close();
  }
  const context=await browser.newContext();await context.addCookies([{name:'hani_session',value:await auth.issue('ui-phone-t'),url,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();await page.goto(url+'/staff-reconciliation.html');await page.waitForFunction(()=>document.getElementById('status').textContent.includes('للمدير فقط'));assert.equal(await page.locator('#panel').isVisible(),false);await context.close();
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});

test('WebKit XLSX import: explicit mapping, preview no writes, stale confirmation removed, save observations and no ledger write',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let browser,server;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('xl-ui-m','xl-ui','manager'),('xl-ui-t','xl-ui','teacher'),('xl-ui-other','xl-other','teacher')");
  const auth=sessions(pool),assets={};for(const f of ['staff-reconciliation.html','staff-reconciliation.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,f))};
  server=serve({},auth,assets,{allowInsecureDevelopment:true,staffReconciliation:openHttp(pool),staffLedger:require('../../server-development/staff-ledger.cjs').open(pool)});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch({headless:true});const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});await context.addCookies([{name:'hani_session',value:await auth.issue('xl-ui-m'),url,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();await page.goto(url+'/staff-reconciliation.html');await page.locator('#panel').waitFor();await page.waitForFunction(()=>document.getElementById('status').textContent==='تم عرض التقرير');
  const book=new (require('exceljs').Workbook)(),sheet=book.addWorksheet('حضور');sheet.addRow(['المعلم','التاريخ','الحالة']);sheet.addRow(['معلم وهمي','2026-12-13','غائب']); const file={name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await book.xlsx.writeBuffer())};
  await page.locator('#hodoorFile').setInputFiles(file);await page.locator('#hodoorSheets').click();await page.locator('#hodoorSheetBox').waitFor();await page.locator('#hodoorSheet').selectOption('حضور');await page.locator('#hodoorColumns').click();await page.locator('#hodoorColumnBox').waitFor();
  await page.locator('#hodoorTeacherCol').selectOption('0');await page.locator('#hodoorDayCol').selectOption('0');await page.locator('#hodoorStateCol').selectOption('2');await page.locator('#hodoorValues').click();await page.waitForFunction(()=>document.getElementById('status').dataset.error==='true');assert.equal(await page.locator('#hodoorMapBox').isVisible(),false);
  await page.locator('#hodoorDayCol').selectOption('1');await page.locator('#hodoorValues').click();await page.locator('#hodoorMapBox').waitFor();assert.equal(await page.locator('#hodoorTeachers option[value="xl-ui-other"]').count(),0);await page.getByLabel('معلم وهمي',{exact:true}).selectOption('xl-ui-t');await page.getByLabel('غائب',{exact:true}).selectOption('absent');await page.locator('#hodoorPreview').click();await page.locator('#hodoorPreviewBox').waitFor();
  const n=async table=>Number((await pool.query('SELECT count(*) FROM '+table+" WHERE school='xl-ui'")).rows[0].count);assert.equal(await n('hani_hodoor_observations'),0);assert.equal(await page.locator('#hodoorCommit').isDisabled(),true);assert.match(await page.locator('#hodoorRows').innerText(),/غياب غير معالج/);
  await page.locator('#hodoorConfirm').check();assert.equal(await page.locator('#hodoorCommit').isEnabled(),true);await page.getByLabel('غائب',{exact:true}).selectOption('present');assert.equal(await page.locator('#hodoorPreviewBox').isVisible(),false);await page.getByLabel('غائب',{exact:true}).selectOption('absent');await page.locator('#hodoorPreview').click();await page.locator('#hodoorPreviewBox').waitFor();assert.equal(await page.locator('#hodoorCommit').isDisabled(),true);await page.locator('#hodoorConfirm').check();await page.locator('#hodoorCommit').click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('تم حفظ 1 مشاهدة'));
  assert.equal(await n('hani_hodoor_observations'),1);assert.equal(await n('hani_staff_ledger'),0);assert.match(await page.locator('#rows').innerText(),/غياب غير معالج/);{const layout=await page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('main *')].filter(x=>x.getBoundingClientRect().right>window.innerWidth+2||x.getBoundingClientRect().left< -2).slice(0,8).map(x=>[x.tagName,x.id,Math.round(x.getBoundingClientRect().width)])}));assert(layout.scroll<=layout.width+2,JSON.stringify(layout))}await page.locator('#transferPreview').click();await page.locator('#transferBox').waitFor();assert.match(await page.locator('#transferRows').innerText(),/غير معالج/);assert.equal(await n('hani_staff_ledger'),0);await page.locator('#hodoorFile').setInputFiles(file);assert.equal(await page.locator('#hodoorPreviewBox').isVisible(),false);await context.close();
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
test('WebKit reviewed transfer: explicit confirmation, stale revocation, canonical waiting, scoped notification, written reply, signature, decision and Arabic archive',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let browser,server;
 try{
  const manager='transfer-ui-m',teacher='transfer-ui-t',cover='transfer-ui-cover',student='transfer-ui-student',school='transfer-ui';const actor={id:manager},day1='2026-12-13',day2='2026-12-14';
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$3,'manager'),($2,$3,'teacher'),($4,$3,'teacher'),($5,$3,'student')",[manager,teacher,school,cover,student]);
  await pool.query("INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES($1,$2,'طالب تجريبي',1,'A')",[school,student]);
  await pool.query("INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,1,'A',1,'2026-01-01',$2::jsonb,$3)",[school,JSON.stringify([{period:1,start:420,end:465,subject:'لغتي',teacher},{period:2,start:470,end:515,subject:'رياضيات',teacher:cover}]),manager]);
  const evidence=require('./staff-evidence-store.cjs').openEvidence(pool,{enableTransfer:true});
  await open(pool).commit(actor,{mapping:{teacher:0,day:1,state:2},teacherMap:{One:teacher},statusMap:{Absent:'absent'},fileDigest:'c'.repeat(64),worksheetIndex:1,dateFormat:'iso',rows:[[ 'One',day1,'Absent'],['One',day2,'Absent']]});
  const reviewed=[];
  for(const day of [day1,day2]){
   const draft=await evidence.create(actor,{type:'manual',teacher,from:day,to:day,kind:'absence'},image);
   reviewed.push(await evidence.decide(actor,draft.id,{action:'review',revision:draft.revision,reviewedDigest:draft.fileDigest,confirmed:true,reason:'Synthetic evidence'}));
  }
  const root=path.resolve(__dirname,'../..'),assets=require('../../server-development/start.cjs').assets(),auth=sessions(pool);
  for(const f of ['staff-reconciliation.html','staff-reconciliation.js','hani-portal.html','hani-portal.js','hani-qr.js','hani-visual-status.js','hani-sequential-ui.html','hani-sequential-ui.js','hani-notification-inbox.html','hani-notification-inbox.js','hani-archive.html','hani-archive.js','ink496.js']){
   assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(f.startsWith('staff-reconciliation.')?__dirname:root,f))};
  }
  const ledger=require('../../server-development/staff-ledger.cjs').open(pool);
  assets['/hani-reconciliation-runtime.json']={type:'application/json; charset=utf-8',body:Buffer.from('{"enabled":true}')};
  const signing=require('../../server-development/sequential-store.cjs').open(pool);
  server=serve(signing,auth,assets,{allowInsecureDevelopment:true,staffReconciliation:openHttp(pool,{enableTransfer:true}),staffLedger:ledger,notificationInbox:require('../../server-development/notification-inbox.cjs').open(pool)});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch({headless:true});
  const enter=async(id,viewport)=>{
   const password=require('node:crypto').randomBytes(18).toString('hex');
   await auth.provision(id,password);
   const ctx=await browser.newContext({viewport,hasTouch:true,acceptDownloads:true});
   const p=await ctx.newPage();await p.goto(url+'/hani-portal.html?role='+(id===manager?'manager':'teacher'));
   await p.locator('#account').fill(id);await p.locator('#password').fill(password);await p.locator('#enter').click();
   await p.locator('#home').waitFor();return p;
  };
  const page=await enter(manager,{width:820,height:1180});
  const reconciliation=page.locator('a[href^="/staff-reconciliation.html"]');await reconciliation.waitFor();const reconciliationURL=new URL(await reconciliation.getAttribute('href'),url);assert.equal(reconciliationURL.pathname,'/staff-reconciliation.html');reconciliationURL.searchParams.set('role','manager');await page.goto(reconciliationURL.href);await page.locator('#panel').waitFor();
  await page.waitForFunction(()=>document.getElementById('status').textContent==='تم عرض التقرير');
  await page.locator('#reportCalendar').selectOption('gregorian');await page.locator('#reportFrom').fill(day1);await page.locator('#reportTo').fill(day2);
  const preview=async()=>{await page.locator('#transferPreview').click();await page.locator('#transferBox').waitFor()};
  await preview();
  assert.equal(await page.locator('#transferCommit').isDisabled(),true);
  assert.equal((await ledger.list(actor,teacher,day1,day2)).events.length,0);
  const pick=day=>page.getByRole('checkbox',{name:'اختيار غياب '+teacher+' '+day});
  await pick(day1).check();assert.equal(await page.locator('#transferCommit').isDisabled(),true);
  await page.locator('#transferConfirm').check();
  await evidence.decide(actor,reviewed[0].id,{action:'revoke',revision:reviewed[0].revision,confirmed:true,reason:'Synthetic stale preview'});
  await page.locator('#transferCommit').click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('تغيرت المعاينة'));
  assert.equal((await ledger.list(actor,teacher,day1,day2)).events.length,0);
  await preview();assert.equal(await pick(day1).count(),0);
  const prior=await evidence.transferPreview(actor,day1,day2);const candidate=prior.items.find(x=>x.day===day2);
  await pick(day2).check();await page.locator('#transferConfirm').check();await page.locator('#transferCommit').click();
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('تم تسجيل 1 حالة'));
  const result=await ledger.list(actor,teacher,day1,day2);assert.equal(result.events.length,1);assert.equal(result.events[0].from,day2);assert.equal(result.events[0].draft.approved,false);assert.deepEqual(result.waiting.map(x=>[x.date,x.period,x.original,x.cover]),[[day2,1,teacher,cover]]);
  assert.ok(result.events[0].note.includes(reviewed[1].id+'@'+reviewed[1].revision));
  await assert.rejects(evidence.transfer(actor,{from:day1,to:day2,confirmed:true,items:[candidate]}),x=>x.status===409);
  const id=result.events[0].draft.id,recordHref='/hani-sequential-ui.html?portal=1&record='+encodeURIComponent(id);
  const teacherPage=await enter(teacher,{width:390,height:844}),otherPage=await enter(cover,{width:390,height:844});
  async function inboxFor(p){const res=await p.request.get(url+'/api/signing/notification-inbox',{headers:{'X-Hani-Role':'teacher'}});assert.equal(res.status(),200,await res.text());return (await res.json()).items;}
  for(const p of [teacherPage,otherPage])assert.equal((await inboxFor(p)).some(x=>x.id===id),false);
  await page.bringToFront();
  const openDraft=page.locator('#transferDocuments a'),draftURL=new URL(await openDraft.getAttribute('href'),url);assert.equal(draftURL.pathname,'/hani-sequential-ui.html');assert.equal(draftURL.searchParams.get('portal'),'1');assert.equal(draftURL.searchParams.get('record'),id);assert.equal(draftURL.searchParams.get('role'),'manager');await page.goto(draftURL.href);
  const waitText=(p,selector,value)=>p.waitForFunction(({selector,value})=>document.querySelector(selector).textContent===value,{selector,value});
  await waitText(page,'#state','بانتظار توقيع المدير لإرسال المساءلة');
  assert.equal(await page.locator('body.manager-accountability-pending').count(),1);for(const selector of ['#connection','main>header','#body','#grant-area','#receipts-area','#refresh','#logout','#cancel-area'])assert.equal(await page.locator(selector).isVisible(),false,selector);
  for(const selector of ['#accountability-origin-from','#accountability-origin-to']){const displayed=await page.locator(selector).textContent();assert.match(displayed,/١٤٤٨\/٠٧\/٠٥/);assert.match(displayed,/٢٠٢٦\/١٢\/١٤/);}const originalRecord=await signing.read(actor,id);assert.equal(originalRecord.accountability.from,day2);assert.equal(originalRecord.accountability.to,day2);
  assert.equal(await page.locator('#sign.accountability-required').isVisible(),true);
  assert.equal(await page.locator('#approve').isVisible(),false);
  assert.match(originalRecord.body,new RegExp(day2),'central source retains exact Gregorian date in addition to formatted UI dates');
  const sign=async p=>{
   const pad=p.locator('#pad');await pad.waitFor();await pad.scrollIntoViewIfNeeded();const b=await pad.boundingBox();assert.ok(b);
   await p.mouse.move(b.x+b.width*.2,b.y+b.height*.3);await p.mouse.down();await p.mouse.move(b.x+b.width*.6,b.y+b.height*.6,{steps:9});await p.mouse.up();
   await p.locator('#sign').click();await waitText(p,'#status','تم حفظ التوقيع في الخادم');
  };
  await sign(page);await waitText(page,'#state','بانتظار إفادة المعلم وتوقيعه');
  assert.equal(await page.locator('.accountability-required').count(),0);
  assert.equal((await inboxFor(teacherPage)).some(x=>x.id===id&&x.kind==='signature-request'),true);
  assert.equal((await inboxFor(otherPage)).some(x=>x.id===id),false);
  await teacherPage.bringToFront();
  await teacherPage.goto(url+recordHref+'&role=teacher');await waitText(teacherPage,'#state','بانتظار المعلم');
  assert.equal(await teacherPage.locator('#sign.accountability-required').isVisible(),true);
  assert.equal(await teacherPage.locator('#approve').isVisible(),false);
  assert.match(await teacherPage.locator('#accountability-reply-area').innerText(),/اختيارية/);await teacherPage.locator('#sign').click();await waitText(teacherPage,'#status','ارسم توقيعاً صالحاً أولاً');
  const reply='قدمت إفادة للتجربة فقط.\nREPLY-EXAMPLE-778';
  const decision='قبول العذر — إجازة مرضية';
  await teacherPage.bringToFront();
  await teacherPage.locator('#accountability-reply').fill(reply);
  await teacherPage.waitForResponse(r=>r.ok()&&new URL(r.url()).pathname==='/api/signing/records/'+id,{timeout:12000});
  assert.equal(await teacherPage.locator('#accountability-reply').inputValue(),reply);
  await teacherPage.locator('#accountability-attachments').setInputFiles({name:'synthetic-reply.png',mimeType:'image/png',buffer:image});
  await sign(teacherPage);
  assert.equal(await teacherPage.locator('#accountability-saved-reply').textContent(),reply);
  await page.bringToFront();
  await waitText(page,'#state','بانتظار الاعتماد النهائي');
  assert.equal(await page.locator('#approve.accountability-required').isVisible(),true);
  assert.equal(await page.locator('#sign-area').isVisible(),false);
  const evidenceButton=page.getByRole('button',{name:'معاينة المرفق: synthetic-reply.png'});await evidenceButton.waitFor();await evidenceButton.click();await page.locator('#accountability-evidence-dialog[open] img').waitFor();const [attachmentDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#accountability-evidence-download').click()]);assert.deepEqual(fs.readFileSync(await attachmentDownload.path()),image);await page.locator('#accountability-evidence-close').click();
  assert.equal(await page.locator('#accountability-saved-reply').textContent(),reply);
  await page.locator('#approve').click();await waitText(page,'#status','حدد رأي المدير ونوع الغياب');
  await page.locator('#accountability-decision').selectOption('accept');await page.locator('#accountability-classification').selectOption('إجازة مرضية');await page.locator('#approve').click();await waitText(page,'#status','ارسم توقيع المدير النهائي');assert.equal((await signing.read(actor,id)).approval,null);
  const finalPad=page.locator('#accountability-final-pad');await finalPad.scrollIntoViewIfNeeded();const finalBox=await finalPad.boundingBox();assert.ok(finalBox);await page.mouse.move(finalBox.x+finalBox.width*.2,finalBox.y+finalBox.height*.3);await page.mouse.down();await page.mouse.move(finalBox.x+finalBox.width*.7,finalBox.y+finalBox.height*.65,{steps:9});await page.mouse.up();
  await page.locator('#approve').click();await waitText(page,'#state','معتمد ومقفل');
  await waitText(page,'#status','تم الاعتماد النهائي');
  assert.equal(await page.locator('.accountability-required').count(),0);
  assert.equal(await page.locator('#sign-area').isVisible(),false);assert.equal(await page.locator('#saved-ink svg').count(),2);
  assert.match(await page.locator('#export-pdf').innerText(),/المستند المعتمد/);
  assert.equal(await page.locator('#accountability-saved-decision').textContent(),decision);
  assert.equal((await inboxFor(teacherPage)).some(x=>x.id===id),false);
  await page.locator('body.manager-accountability-approved').waitFor();await page.locator('#source-view[open] #source-pages img').first().waitFor({timeout:60000});
  await page.goto(url+'/hani-portal.html?role=manager');const archiveLink=page.locator('a[href^="/hani-archive.html"]');await archiveLink.waitFor();const archiveURL=new URL(await archiveLink.getAttribute('href'),url);assert.equal(archiveURL.pathname,'/hani-archive.html');archiveURL.searchParams.set('role','manager');await page.goto(archiveURL.href);
  const pdfLink=page.locator('#rows article[data-category=accountability] button[data-record-id="'+id+'"]');await pdfLink.waitFor();await pdfLink.click();const pdfDialog=page.locator('dialog.hani-shared-pdf-dialog[open]');await pdfDialog.locator('img').first().waitFor({timeout:60000});
  const [dl]=await Promise.all([page.waitForEvent('download'),pdfDialog.getByRole('link',{name:'تنزيل PDF الكامل'}).click()]);
  const downloaded=fs.readFileSync(await dl.path());
  const {PDFDocument}=require('pdf-lib'),parsed=await PDFDocument.load(downloaded);
  assert.equal(parsed.getPageCount(),1,'compact Arabic form contains initial, teacher and final signatures on the original page');
  const first=parsed.getPage(0).getSize();assert.ok(Math.abs(first.width-595.28)<1&&Math.abs(first.height-841.89)<1,'A4 form');
  const extracted=require('node:child_process').execFileSync('pdftotext',['-layout','-f','1','-l','1','-','-'],{input:downloaded,encoding:'utf8'});
  assert.match(extracted,/REPLY-EXAMPLE-778/);
  assert.doesNotMatch(extracted,/transfer-ui-t|t.{0,24}transfer-ui-/u);
  // The renderer's signature ink is blue (#194da6); verify three disjoint
  // vertical stroke bands on the downloaded original rather than appendix pages.
  const ppm=require('node:child_process').execFileSync('pdftoppm',['-r','96','-f','1','-l','1','-singlefile','-'],{input:downloaded,maxBuffer:5*1024*1024});
  const header=/^P6\s+(\d+)\s+(\d+)\s+255\n/.exec(ppm.subarray(0,100).toString('ascii'));assert.ok(header,'PDF rasterized to RGB');
  const width=Number(header[1]),height=Number(header[2]),rgb=ppm.subarray(header[0].length);assert.equal(rgb.length,width*height*3);
  const blueRows=[];
  for(let y=0;y<height;y++){let hits=0;for(let x=0;x<width;x++){const i=(y*width+x)*3;if(Math.abs(rgb[i]-25)<=9&&Math.abs(rgb[i+1]-77)<=9&&Math.abs(rgb[i+2]-166)<=9)hits++;}if(hits>=2)blueRows.push(y);}
  const bandCount=blueRows.length?1+blueRows.filter((y,i)=>i>0&&y-blueRows[i-1]>=8).length:0;assert.ok(blueRows.length>=12&&bandCount>=3,'three distinct blue ink bands embedded on the A4 form');
  const archived=await pool.query('SELECT version,pdf FROM hani_sign_pdf_archive WHERE record=$1',[id]);
  assert.equal(archived.rowCount,1);assert.equal(downloaded.subarray(0,5).toString(),'%PDF-');
  assert.deepEqual(downloaded,archived.rows[0].pdf);
  const approved=await signing.read(actor,id);
  const renderer=require('../../server-development/accountability-pdf.cjs'),projected=renderer.formHtml(approved);assert.ok(projected.includes(decision),'exact approved Arabic classification is present in the authoritative rendered form');assert.match(projected,/رأي الرئيس المباشر والاعتماد النهائي/);assert.match(projected,/اسم المعلم وتوقيعه/);assert.equal(approved.accountability.teacher,teacher,'exact teacher identity remains in central record');assert.ok(!projected.includes(teacher),'opaque teacher account must not appear in printed form');const fresh=await renderer.renderHtml(projected,{priority:'official'}),freshPixels=require('node:child_process').execFileSync('pdftoppm',['-r','96','-f','1','-l','1','-singlefile','-'],{input:fresh,maxBuffer:5*1024*1024});assert.deepEqual(ppm,freshPixels,'downloaded archived page visually equals the exact approved source including the Arabic decision and all signatures; text extraction may have incomplete Arabic glyph mappings');assert.equal(approved.accountability.reply,reply);assert.equal(approved.accountability.decision,decision);assert.equal(approved.accountability.excuseAccepted,true);assert.equal(approved.accountability.classification,'إجازة مرضية');assert.ok(require('../../server-development/sequential-policy.cjs').validInk(approved.accountability.finalInk));assert.equal(require('../../server-development/sequential-policy.cjs').verify(approved),true);assert.equal(approved.accountability.attachments[0].sha,require('node:crypto').createHash('sha256').update(image).digest('hex'));
  assert.equal(approved.version,archived.rows[0].version);assert.deepEqual(approved.slots.map(x=>x.signedBy),[manager,teacher]);
  const finalLedger=await ledger.list(actor,teacher,day1,day2);assert.equal(finalLedger.events.length,1);assert.equal(finalLedger.events[0].draft.approved,true);
  console.log('HANI_REVIEWED_ABSENCE_UI_THROUGH_ARABIC_ARCHIVE_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
