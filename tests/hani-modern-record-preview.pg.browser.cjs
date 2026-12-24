'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument,PDFName}=require('pdf-lib');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,staffOpen=require('../server-development/staff-ledger.cjs').open,studentOpen=require('../server-development/student-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs');
const evidenceDir=process.env.HANI_IDENTITY_ARTIFACTS;function evidence(name,bytes){if(evidenceDir){fs.mkdirSync(evidenceDir,{recursive:true});fs.writeFileSync(path.join(evidenceDir,name),bytes)}}
const project=path.resolve(__dirname,'..'),day='2027-02-07',ink={version:1,strokes:[{width:.02,points:[[.1,.2],[.3,.4],[.5,.2]]}]};
const words=bytes=>{const r=spawnSync('pdftotext',['-layout','-','-'],{input:Buffer.from(bytes),encoding:'utf8'});assert.equal(r.status,0,String(r.stderr));return r.stdout;};
async function modern(bytes){const doc=await PDFDocument.load(bytes),resources=doc.getPage(0).node.Resources();assert.ok(resources.lookup(PDFName.of('Font')).keys().length>0,'vector text');const objects=resources.lookup(PDFName.of('XObject'));assert.ok(objects.keys().length>0);let logo=0;for(const key of objects.keys()){const x=objects.lookup(key);if(x.dict.get(PDFName.of('Subtype'))===PDFName.of('Image')){assert.equal(Number(x.dict.get(PDFName.of('Width')).toString()),588,'no old full-page raster');assert.equal(Number(x.dict.get(PDFName.of('Height')).toString()),331);logo++;}}assert.ok(logo>=1);return words(bytes);}
test('actual raw daily menu previews exact modern blank and signed/current central absence PDF, with no stale legacy template', {timeout:180000},async()=>{
 const url=new URL(process.env.HANI_IDENTITY_PREVIEW_DB);assert.equal(url.pathname,'/hani_identity_preview');assert.equal(url.username,'hani_test');assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));
 const pool=new Pool({connectionString:url.href});let server;const browsers=[];
 try{
  for(const file of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql'])await pool.query(fs.readFileSync(path.join(project,'server-development',file),'utf8'));
  const owner='identity-preview-manager',foreign='identity-preview-foreign',student='identity-preview-student',school='identity-preview-school';for(const [id,role,scope] of [[owner,'manager',school],[foreign,'manager','foreign-preview-school'],[student,'student',school]])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,scope,role]);
  const actor={id:owner},auth=sessions(pool),stage=stageOpen(pool),sign=signOpen(pool),staff=staffOpen(pool,{boundRoster:true}),students=studentOpen(pool);
  const seed={schema:1,school:'مدرسة تجريبية',director:'SYNTHETIC_DIRECTOR',year:'١٤٤٨',staff:[{id:'source-a',name:'SYNTHETIC_TEACHER_A'},{id:'source-b',name:'SYNTHETIC_TEACHER_B'}],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
  await stage.write(actor,{revision:0,expectedAccount:owner,payload:seed});
  const generate=async source=>stage.bindTeacher(actor,{expectedAccount:owner,revision:(await stage.read(actor)).revision,source,generate:true});
  const a=(await generate('source-a')).target,b=(await generate('source-b')).target;
  const assets=originalV5Assets();Object.assign(assets,require('../server-development/pdf-preview-vendor-assets.cjs').pdfPreviewVendorAssets(project));
  for(const f of ['hani-pdf-preview.js','hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js','hani-password-visibility.js'])assets['/'+f]={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(project,f))};
  server=serve(sign,auth,assets,{legacyStage:stage,staffLedger:staff,studentStore:students,ownerDashboard:{allowed:async x=>x.id===owner},ownerProtectedAssets:new Set(Object.keys(assets).filter(x=>x.startsWith('/api/signing/v5-original/'))),legacyOwnerOnly:true,allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/api/signing/v5-original/index.html';
  const tokens={};for(const id of [owner,foreign,a,b])tokens[id]=await auth.issue(id);
  const req=(id,p,body)=>fetch(origin+'/api/signing/'+p,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+tokens[id],...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const blankPath='staff-ledger/preview-template.pdf?kind=accountability';
  assert.equal((await req(a,blankPath)).status,403);
  assert.equal((await req(owner,'staff-ledger/preview-template.pdf?kind=not-valid')).status,400);
  const emptyWait=await req(owner,'staff-ledger/preview-template.pdf?kind=waiting');assert.equal(emptyWait.status,200);const emptyWaitingPdf=Buffer.from(await emptyWait.arrayBuffer());await modern(emptyWaitingPdf);evidence('04-Blank-Waiting.pdf',emptyWaitingPdf);
  const open=async browser=>{const ctx=await browser.newContext(browser===browsers[0]?{viewport:{width:1280,height:800}}:{...devices['iPad Mini']});await ctx.addCookies([{name:'hani_session',value:tokens[owner],url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();await page.goto(entry);await page.waitForFunction(()=>document.getElementById('hani-central-sync-state')?.textContent.includes('متزامن مع مرفقي'));await page.locator('[data-go=records]').first().click();await page.locator('[data-go=cat0]').first().click();const card=page.locator('.hani-record-card').filter({has:page.locator('[data-go=inquiries]')});await card.locator('.hani-card-tools button').first().waitFor();return {ctx,page,card};};
  browsers.push(await chromium.launch(),await webkit.launch());
  const blank=await open(browsers[0]);
  const before=await req(owner,'records');assert.equal((await before.json()).length,0);for(const old of ['template-07.pdf','template-01.pdf','template-12.pdf','identity-06.pdf','identity-07.pdf'])assert.equal((await blank.page.request.get(origin+'/api/signing/v5-original/templates4985/'+old)).status(),404,old);
  const blankResponse=blank.page.waitForResponse(r=>r.url().includes('/'+blankPath)&&r.status()===200);
  await blank.card.locator('.hani-card-tools button').first().click();
  const blankBytes=Buffer.from(await (await blankResponse).body());const blankText=await modern(blankBytes);assert.doesNotMatch(blankText,/2000-01-01|SYNTHETIC_TEACHER/);evidence('01-Blank-Accountability.pdf',blankBytes);
  await blank.page.locator('.hani-preview-pane [data-pdf-rendered]').first().waitFor({timeout:30000});assert.equal(await blank.page.locator('.hani-preview-pane select[aria-label="السجل الموجود للمعاينة"]').count(),0);
  const blob=async page=>{const downloaded=page.waitForEvent('download');await page.locator('.hani-preview-pane a[download]').click();const file=await (await downloaded).path();return fs.readFileSync(file)};
  assert.deepEqual(await blob(blank.page),blankBytes);
  assert.equal(blank.page.url(),entry);assert.equal(blank.ctx.pages().length,1);
  assert.equal((await (await req(owner,'records')).json()).length,0,'blank reads do not create records');
  await blank.page.getByRole('button',{name:'إغلاق المعاينة',exact:true}).click();await blank.page.evaluate(()=>window.schoolPdf4984.open());const library=blank.page.locator('dialog.pdf84[open]');await library.waitFor();assert.equal(await library.locator('[data-catalog*="template-"]').count(),0);assert.equal(await library.locator('[data-catalog*="identity-06"],[data-catalog*="identity-07"]').count(),0);assert.ok(await library.locator('[data-catalog*="identity-12"]').count()>0);await library.locator('#p84absencego').waitFor();await library.locator('#p84waitgo').waitFor();
  await blank.ctx.close();
  await students.profile(actor,student,'Synthetic Student',1,'أ');await students.timetable(actor,1,'أ',0,'2027-02-01',[{period:1,start:420,end:465,subject:'Synthetic',teacher:a}]);
  const created=await req(owner,'staff-ledger/batch-absence',{createDrafts:true,events:[{key:'fixture-a',kind:'absence',teacher:a,from:day,to:day,note:'Synthetic'}]});assert.equal(created.status,200,await created.clone().text());
  const batch=await created.json(),first=batch.results[0].draft.id;const waitingId=batch.waiting.flatMap(d=>d.signatureDrafts||[])[0]?.id;assert.ok(waitingId,'actual waiting signature generated from canonical assignment');const waitingState=await sign.read(actor,waitingId);assert.ok(waitingState.source&&waitingState.source.positions.length===2);const identity01=await blankSafeIdentity();async function blankSafeIdentity(){return fs.readFileSync(path.join(project,'templates4985','identity-01.pdf'))}assert.equal(identity01.subarray(0,5).toString(),'%PDF-');
  const managerSign=await req(owner,'records/'+first+'/sign',{version:(await sign.read(actor,first)).version,slot:'manager',ink});assert.equal(managerSign.status,200);
  const signedManager=await managerSign.json(),proof=Buffer.from('%PDF-1.4\nSynthetic attachment fixture');
  const teacherSign=await req(a,'records/'+first+'/sign',{version:signedManager.version,slot:'teacher',ink,reply:'SYNTHETIC_REPLY',replyAttachments:[{name:'SYNTHETIC_PROOF.pdf',type:'application/pdf',data:proof.toString('base64')}]});assert.equal(teacherSign.status,200,await teacherSign.clone().text());
  const signed=await teacherSign.json();assert.equal(signed.accountability.reply,'SYNTHETIC_REPLY');assert.equal(signed.slots[1].signedBy,a);assert.equal(signed.accountability.attachments[0].data,proof.toString('base64'));
  const approved=await req(owner,'records/'+first+'/approve',{version:signed.version,decision:'SYNTHETIC_DECISION'});assert.equal(approved.status,200);const final=await approved.json();
  const archive=Buffer.from(await (await req(owner,'records/'+first+'/pdf?version='+final.version)).arrayBuffer()),archiveText=await modern(archive);evidence('02-Filled-Synthetic-Accountability.pdf',archive);for(const mark of ['SYNTHETIC_TEACHER_A','SYNTHETIC_REPLY','SYNTHETIC_PROOF.pdf','SYNTHETIC_DECISION',final.approval.digest])assert.ok(archiveText.includes(mark),mark);
  const waitingReport=await req(owner,'staff-ledger/waiting-report.pdf?'+new URLSearchParams({view:'daily',from:day,to:day,expectedAccount:owner}));assert.equal(waitingReport.status,200,await waitingReport.clone().text());const reportPdf=Buffer.from(await waitingReport.arrayBuffer());assert.ok((await modern(reportPdf)).includes('Synthetic'));evidence('03-Modern-Waiting-Report.pdf',reportPdf);
  const pending=await req(owner,'staff-ledger/batch-absence',{createDrafts:true,events:[{key:'fixture-b',kind:'absence',teacher:b,from:'2027-02-08',to:'2027-02-08',note:'Synthetic pending'}]});assert.equal(pending.status,200);const pendingId=(await pending.json()).results[0].draft.id;
  for(const browser of browsers){
   const {ctx,page,card}=await open(browser);assert.match(await page.locator('#app').innerText(),/السجل التراكمي لغياب وتأخر المعلمين/);assert.equal(await page.getByText('سجل غياب الطلاب',{exact:true}).filter({visible:true}).count(),1);assert.equal(await page.getByText('سجل متابعة أداء الطلاب',{exact:true}).filter({visible:true}).count(),1);
   const response=page.waitForResponse(r=>r.url().includes('/records/'+pendingId+'/preview-pdf?version=')&&r.status()===200);
   await card.locator('.hani-card-tools button').first().click();const pendingBytes=Buffer.from(await (await response).body());assert.ok((await modern(pendingBytes)).includes('SYNTHETIC_TEACHER_B'));evidence('05-Pending-Accountability.pdf',pendingBytes);
   await page.locator('.hani-preview-pane [data-pdf-rendered]').first().waitFor({timeout:30000});assert.equal(await page.getByRole('button',{name:'معاينة النموذج الفارغ',exact:true}).count(),0);
   assert.deepEqual(await blob(page),pendingBytes);
   const sel=page.locator('.hani-preview-pane select[aria-label="السجل الموجود للمعاينة"]');assert.equal(await sel.inputValue(),pendingId);
   const selected=page.waitForResponse(r=>r.url().includes('/records/'+first+'/preview-pdf?version='+final.version)&&r.status()===200);await sel.selectOption(first);
   const selectedBytes=Buffer.from(await (await selected).body());assert.deepEqual(selectedBytes,archive,'actual approved bytes unchanged');
   await page.locator('.hani-preview-pane [data-pdf-rendered]').first().waitFor({timeout:30000});assert.deepEqual(await blob(page),archive);
   assert.equal(page.url(),entry);assert.equal(ctx.pages().length,1);
   await page.getByRole('button',{name:'إغلاق المعاينة',exact:true}).click();await card.waitFor();console.log('HANI_MODERN_ACTUAL_RECORD_PREVIEW_BYTES_AND_IDENTITY_PASS',browser===browsers[0]?'Chromium':'WebKit');await ctx.close();
  }
  assert.equal((await req(foreign,'records/'+first+'/preview-pdf?version='+final.version)).status,404);
  assert.deepEqual(Buffer.from(await (await req(owner,'records/'+first+'/pdf?version='+final.version)).arrayBuffer()),archive);
 }finally{for(const b of browsers)await b.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});