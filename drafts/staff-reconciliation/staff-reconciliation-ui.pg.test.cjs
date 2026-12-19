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
test('WebKit reviewed transfer: explicit confirmation, stale revocation, one canonical absence and accountability draft',async()=>{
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
  const auth=sessions(pool),assets={};for(const f of ['staff-reconciliation.html','staff-reconciliation.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,f))};
  const ledger=require('../../server-development/staff-ledger.cjs').open(pool);
  server=serve({},auth,assets,{allowInsecureDevelopment:true,staffReconciliation:openHttp(pool,{enableTransfer:true}),staffLedger:ledger});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch({headless:true});
  const context=await browser.newContext({viewport:{width:820,height:1180},hasTouch:true});
  await context.addCookies([{name:'hani_session',value:await auth.issue(manager),url,httpOnly:true,sameSite:'Strict'}]);
  const page=await context.newPage();await page.goto(url+'/staff-reconciliation.html');await page.locator('#panel').waitFor();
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
  await preview();assert.equal(await pick(day2).count(),0);assert.equal((await ledger.list(actor,teacher,day1,day2)).events.length,1);
  await context.close();
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
