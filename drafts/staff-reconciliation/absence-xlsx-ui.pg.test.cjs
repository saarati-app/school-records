'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg'),{webkit}=require('playwright'),ExcelJS=require('exceljs');
const {serve,sessions}=require('../../server-development/sequential-http.cjs');
const {openEvidence}=require('./staff-evidence-store.cjs'),{openHttp}=require('./staff-evidence-http.cjs');
const {absenceReport}=require('./absence-report-xlsx.cjs');
test('export uses a report-local label for identity-shaped legacy usernames',async()=>{
 const a={from:'2026-12-13',to:'2026-12-14',items:[{status:'absence',state:'candidate',teacher:'١٢٣-٤٥٦-٧٨٩٠',day:'2026-12-13',hijri:'1448-07-03',decisions:[{id:'private'}],pending:[]},{status:'absence',state:'existing-ledger',teacher:'١٢٣-٤٥٦-٧٨٩٠',day:'2026-12-14',hijri:'1448-07-04',decisions:[{id:'private'}],pending:[]}]};
 const b=new ExcelJS.Workbook();await b.xlsx.load((await absenceReport(a)).bytes);
 assert.equal(b.worksheets[0].getCell('A2').value,'حساب محجوب 1');
 assert.equal(b.worksheets[0].getCell('A3').value,'حساب محجوب 1');
});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
test('iPad WebKit downloads a manager-only XLSX of confirmed absence days without writes',async()=>{
 const db=new URL(process.env.HANI_DRAFT_DB);
 assert.ok(db.hostname==='127.0.0.1'&&db.pathname==='/hani_draft');
 const pool=new Pool({connectionString:db.href}),manager='export-manager',teacher='export-teacher',colleague='export-teacher-b',other='export-other',school='export-school';
 let server,browser;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$4,'manager'),($2,$4,'teacher'),($3,'other-school','manager'),($5,$4,'teacher')",[manager,teacher,other,school,colleague]);
  const evidence=openEvidence(pool);
  async function add(input,review){
   const ev=await evidence.create({id:manager},input,png);
   if(review)await evidence.decide({id:manager},ev.id,{action:'review',revision:ev.revision,reviewedDigest:ev.fileDigest,confirmed:true,checkedPaperSignatures:true,reason:'Synthetic fixture'});
  }
  await add({type:'manual',teacher,kind:'absence',from:'2026-12-13',to:'2026-12-18'},true);
  await add({type:'manual',teacher:colleague,kind:'absence',from:'2026-12-13',to:'2026-12-14'},true);
  await add({type:'fares',teacher,kind:'sick',externalState:'pending',from:'2026-12-14',to:'2026-12-14'},true);
  await add({type:'calendar',kind:'suspension',scope:'staff',from:'2026-12-16',to:'2026-12-16'},true);
  await add({type:'fares',teacher,kind:'sick',externalState:'approved',from:'2026-12-17',to:'2026-12-17'},true);
  await add({type:'fares',teacher,kind:'annual',externalState:'approved',from:'2026-12-20',to:'2026-12-20'},true);
  await add({type:'manual',teacher,kind:'work-assignment',from:'2026-12-21',to:'2026-12-21'},true);
  await add({type:'calendar',kind:'official',scope:'staff',from:'2026-12-22',to:'2026-12-22'},true);
  await add({type:'calendar',kind:'official',scope:'all',from:'2026-12-22',to:'2026-12-22'},true);
  await add({type:'calendar',kind:'official',scope:'students',from:'2026-12-23',to:'2026-12-23'},true);
  await add({type:'fares',teacher,kind:'annual',externalState:'pending',from:'2026-12-24',to:'2026-12-24'},true);
  await add({type:'paper',teacher:colleague,day:'2026-12-20',arrival:'08:30',departure:'11:00'},true);
  await add({type:'paper',teacher:colleague,day:'2026-12-21',arrival:'08:29',departure:'11:00'},true);
  await add({type:'paper',teacher:colleague,day:'2026-12-22',arrival:'08:35',departure:'11:00'},true);
  await add({type:'paper',teacher:colleague,day:'2026-12-23',arrival:'09:30',departure:'11:00'},true);
  await add({type:'paper',teacher:colleague,day:'2026-12-24',arrival:'09:05',departure:'11:00'},true);
  await add({type:'paper',teacher:colleague,day:'2026-12-24',arrival:'09:10',departure:'11:00'},true);
  await pool.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES($1,'synthetic-export-already',$2,'absence','2026-12-15','2026-12-15','fixture',$3)",[school,teacher,manager]);
  const assets={};for(const ext of ['html','js']){
   const f='staff-reconciliation.'+ext;assets['/'+f]={type:ext==='html'?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,f))};
  }
  const auth=sessions(pool);
  server=serve({},auth,assets,{allowInsecureDevelopment:true,staffReconciliation:openHttp(pool),staffLedger:{directory:async()=>[{id:teacher,role:'teacher'}]}});
  await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});
  const url='http://127.0.0.1:'+server.address().port,api=url+'/api/signing/staff-reconciliation/absence-report.xlsx?from=2026-12-13&to=2026-12-24';
  browser=await webkit.launch();const ctx=await browser.newContext({viewport:{width:820,height:1180},hasTouch:true,acceptDownloads:true});
  const token=await auth.issue(manager);
  await ctx.addCookies([{name:'hani_session',value:token,url,httpOnly:true,sameSite:'Strict'}]);
  const page=await ctx.newPage();await page.goto(url+'/staff-reconciliation.html');
  await page.locator('#status').filter({hasText:'تم عرض التقرير'}).waitFor();
  await page.locator('#reportCalendar').selectOption('gregorian');
  await page.locator('#reportFrom').fill('2026-12-13');await page.locator('#reportTo').fill('2026-12-24');
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'تنزيل الغياب المؤكد فقط (Excel)'}).click()]);
  assert.equal(download.suggestedFilename(),'absence-only-2026-12-13-to-2026-12-24.xlsx');
  const booked=new ExcelJS.Workbook();await booked.xlsx.readFile(await download.path());
  const rows=booked.worksheets[0].getRows(2,2).map(r=>r.values.slice(1));
  assert.deepEqual(rows.map(r=>r[2]),['2026-12-13','2026-12-15']);
  assert.ok(rows.every(r=>r[0]===teacher&&/^1448-/.test(r[3])));
  assert.match(rows[0][4],/لم يُرحّل/);assert.match(rows[1][4],/موجود/);
  assert.equal(booked.worksheets[0].rowCount,5);
  assert.deepEqual(booked.getWorksheet('ملخص المعلمين').getRow(2).values.slice(1),[teacher,1,1,2]);
  await page.locator('#status').filter({hasText:'تم إعداد تقرير الغياب المؤكد'}).waitFor();
  const [combined]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'تنزيل الغياب والإجازات والمهام (Excel)'}).click()]);
  assert.equal(combined.suggestedFilename(),'attendance-actions-2026-12-13-to-2026-12-24.xlsx');
  const two=new ExcelJS.Workbook();await two.xlsx.readFile(await combined.path());
  assert.equal(two.worksheets[0].rowCount,5);
  const collective=two.getWorksheet('الغياب الجماعي');
  assert.equal(collective.rowCount,2);assert.equal(collective.getCell('A2').value,'2026-12-13');
  assert.deepEqual(collective.getRow(2).values.slice(3),[2,0,2]);
  assert.deepEqual(two.getWorksheet('ملخص المعلمين').getRow(2).values.slice(1),[teacher,1,1,2,1,1]);
  const actionSheet=two.getWorksheet('الإجازة السنوية والمهام'),calendarSheet=two.getWorksheet('الإجازات الرسمية');
  assert.deepEqual(actionSheet.getRows(2,2).map(r=>[r.getCell(3).value,r.getCell(5).value]),[['2026-12-20','إجازة سنوية'],['2026-12-21','مهمة عمل']]);
  assert.equal(actionSheet.rowCount,3);
  assert.equal(calendarSheet.rowCount,2);
  assert.equal(calendarSheet.getCell('B2').value,'2026-12-22');
  assert.equal(calendarSheet.getCell('D2').value,'المعلمون والطلاب');
  const arrivals=two.getWorksheet('دخول 08-30 إلى 09-30');
  assert.equal(arrivals.rowCount,3);
  assert.deepEqual(arrivals.getRows(2,2).map(r=>[r.getCell(2).value,r.getCell(4).value]),[['2026-12-20','08:30'],['2026-12-23','09:30']]);

  for(const id of [teacher,other]){
   const res=await fetch(api,{headers:{Authorization:'Bearer '+await auth.issue(id)}});
   if(id===teacher){assert.equal(res.status,403);assert.equal((await fetch(api.replace('absence-report','attendance-actions'),{headers:{Authorization:'Bearer '+await auth.issue(id)}})).status,403);}else{
    assert.equal(res.status,200);const empty=new ExcelJS.Workbook();
    await empty.xlsx.load(await res.arrayBuffer());assert.equal(empty.worksheets[0].rowCount,1);
   }
  }
  assert.equal((await fetch(api)).status,401);
  assert.equal(Number((await pool.query("SELECT count(*) FROM hani_staff_ledger WHERE school=$1",[school])).rows[0].count),1);
  assert.equal(Number((await pool.query("SELECT count(*) FROM hani_sign_records WHERE school=$1",[school])).rows[0].count),0);
  await auth.revoke(token);assert.equal((await ctx.request.get(api)).status(),401);
  console.log('HANI_REVIEWED_ABSENCE_XLSX_WEBKIT_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});
