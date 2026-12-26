'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{webkit}=require('playwright'),{PDFDocument}=require('pdf-lib'),{randomUUID}=require('node:crypto');
const root=path.join(__dirname,'..'),proofDir=path.join(root,'test-artifacts','document-authority'),{serve,sessions}=require('../server-development/sequential-http.cjs');
const ink={version:1,strokes:[{width:.014,points:[[.12,.15],[.45,.55],[.88,.2]]}]};
test('actual HTTP + PG delegated official document issue, exact rights, revision and teacher signing', {timeout:240000},async()=>{
 const dsn=new URL(process.env.HANI_DOC_AUTHORITY_DB);assert.equal(dsn.pathname,'/hani_document_authority');assert.ok(['127.0.0.1','localhost'].includes(dsn.hostname)||process.env.GITHUB_ACTIONS==='true'&&dsn.hostname==='postgres');
 const pool=new Pool({connectionString:dsn.href});let server,browser;
 const school='doc-authority-fixture',m={id:'authority-owner'},t={id:'authority-delegate'},b={id:'authority-attendee'},foreign={id:'authority-foreign'};
 fs.mkdirSync(proofDir,{recursive:true});
 try{
  for(const n of ['schema','sessions','student-schema','legacy-stage','staff-account-binding','daily-device','academic-terms','notification-receipts','manager-identity','school-authority'])await pool.query(fs.readFileSync(path.join(root,'server-development',n+'.sql'),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$5,'manager'),($2,$5,'teacher'),($3,$5,'teacher'),($4,'foreign-fixture','teacher')",[m.id,t.id,b.id,foreign.id,school]);
  const auth=sessions(pool),store=require('../server-development/sequential-store.cjs').open(pool,{numbering:true,documentAuthority:true}),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),academicTerms=require('../server-development/academic-terms.cjs').open(pool),managerIdentity=require('../server-development/manager-identity.cjs').open(pool);
  await auth.provision(t.id,'FixtureTeacher-A123');await auth.provision(b.id,'FixtureTeacher-B123');
  const days=(await pool.query("SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date::text AS today,((now() AT TIME ZONE 'Asia/Riyadh')::date-2)::text AS past,((now() AT TIME ZONE 'Asia/Riyadh')::date+25)::text AS last,((now() AT TIME ZONE 'Asia/Riyadh')::date+1)::text AS tomorrow")).rows[0];
  await academicTerms.save(m,{academicYear:'1448',semester:1,from:days.past,to:days.last,expectedAccount:m.id,expectedRevision:0,reviewed:true});
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'src-a',name:'معلم مكلف تجريبي',roles:['معلم','وكيل المدرسة','الموجه الطلابي']},{id:'src-b',name:'معلم حاضر تجريبي',roles:['معلم']}],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4),($1,$5,$6,$4)',[school,'src-a',t.id,m.id,'src-b',b.id]);
  const scope=await academicTerms.resolve(m,{academicYear:'1448',semester:1});
  const runtime=require('../server-development/school-authority-runtime.cjs').open(pool,{adapters:require('../server-development/clean-document-authority-http.cjs').adapters});
  const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'910',HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'});
  server=serve(store,auth,raw,{legacyStage:stage,academicTerms,staffLedger:require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),managerIdentity,schoolAuthority:runtime,ownerDashboard:{allowed:async a=>a.id===m.id},allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
  const tokens={m:await auth.issue(m.id),t:await auth.issue(t.id),b:await auth.issue(b.id),foreign:await auth.issue(foreign.id)};
  async function call(who,p,method='GET',data,grant){const role=who==='m'?'manager':'teacher',id={m,t,b,foreign}[who].id;const headers={'Cookie':'hani_session_'+role+'='+tokens[who],'X-Hani-Role':role,'X-Hani-Expected-Account':id,'X-Hani-Academic-Year':'1448','X-Hani-Semester':'1','Content-Type':'application/json',...(grant?{'X-Hani-Authority-Grant':grant}:{})};return fetch(origin+'/api/signing/'+p,{method,headers,...(data?{body:JSON.stringify(data)}:{})});}
  async function json(w,p,method='GET',data,grant,expect=200){const r=await call(w,p,method,data,grant),payload=await r.json();assert.equal(r.status,expect,JSON.stringify(payload));return payload;}
  browser=await webkit.launch();const context=await browser.newContext({viewport:{width:1180,height:820},isMobile:true,hasTouch:true});const page=await context.newPage();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=96;const x=c.getContext('2d');x.strokeStyle='#194da6';x.lineWidth=4;x.beginPath();x.arc(48,48,40,0,2*Math.PI);x.stroke();x.font='bold 16px sans-serif';x.fillStyle='#194da6';x.textAlign='center';x.fillText('TEST',48,52);return c.toDataURL('image/png').split(',')[1]});
  const saved=await managerIdentity.save(m,{expectedAccount:m.id,revision:0,signature:ink,stamp:{type:'image/png',data:png}});
  const grantReq=(scopes,mode='responsibility')=>({expectedAccount:m.id,academicYear:scope.academicYear,semester:1,termRevision:scope.revision,teacherAccount:t.id,roleLabel:'وكيل المدرسة',mode,from:days.today,to:days.tomorrow,scopes,reason:'تكليف تجريبي'});
  const rights=['read','fill','issue'],prefix='authority-workspace/meetings/',letters='authority-workspace/letters/';
  const model=await json('m','authority-grants');assert.ok(model.enabled);assert.ok(model.capabilities.some(c=>c.module==='meetings'&&c.targets.some(t=>t.kind==='team')));
  const gm=(await json('m','authority-grants','POST',grantReq([{kind:'module',key:'meetings',module:'meetings',actions:rights}],'acting'),undefined,201)).grant;
  const gl=(await json('m','authority-grants','POST',grantReq([{kind:'template',key:'letter',module:'letters',actions:rights}]),undefined,201)).grant;
  const fields={date:days.today,templateId:39,period:0,agenda:'محاور الاجتماع التجريبي',decisions:'قرار موثق للاختبار فقط',attendance:[b.id],stampRevision:saved.revision};
  const makeInput=(kind,fields,who=t)=>({kind,requestId:randomUUID(),expectedAccount:who.id,fields});
  await json('m','clean-documents','POST',makeInput('meeting',fields,m),undefined,409);
  await json('b',prefix+'catalog','GET',undefined,gm.id,403);assert.ok([403,409].includes((await call('foreign',prefix+'catalog','GET',undefined,gm.id)).status));
  const cat=await json('t',prefix+'catalog','GET',undefined,gm.id);assert.ok(cat.forms.some(f=>f.kind==='team'));assert.equal(cat.stamp.revision,saved.revision);assert.equal(JSON.stringify(cat).includes('signature'),false);
  const input=makeInput('meeting',fields);
  const preview=await json('t',prefix+'preview','POST',input,gm.id);assert.ok((await PDFDocument.load(Buffer.from(preview.previewPdf,'base64'))).getPageCount()>=1);
  const r=await json('t',prefix+'issue','POST',{input,ink},gm.id);
  const stored=await json('m','records/'+r.id);assert.equal(stored.slots[0].signedBy,t.id);assert.deepEqual(stored.slots[0].ink,ink);assert.equal(stored.cleanDocument.authority.mode,'acting');assert.equal(stored.cleanDocument.authority.principalName,'مدير تجريبي');assert.equal(stored.cleanDocument.fields.stampRevision,saved.revision);
  assert.equal((await call('t','records/'+r.id)).status,404);
  const signed=await json('b','records/'+r.id+'/sign','POST',{version:r.version,slot:'attendance-1',ink,method:'remote',size:1});assert.ok(signed.approval);assert.equal(signed.approval.method,'clean-all-signatures-v1');
  const pdfRes=await call('t',prefix+'pdf?id='+r.id+'&version='+signed.version,'GET',undefined,gm.id);assert.equal(pdfRes.status,200);const pdf=Buffer.from(await pdfRes.arrayBuffer());fs.writeFileSync(path.join(proofDir,'acting-meeting.pdf'),pdf);
  assert.ok((await PDFDocument.load(pdf)).getPageCount()<=3);const html=require('../server-development/v5-meeting-pdf.cjs').meetingHtml(signed);assert.match(html,/عنه \/ وكيل المدرسة معلم مكلف تجريبي/);assert.match(require('node:child_process').execFileSync('pdfimages',['-list',path.join(proofDir,'acting-meeting.pdf')],{encoding:'utf8'}),/\b96\s+96\b/);
  // Committee and role variants must keep attendance distinct from task acknowledgements.
  const committeeInput=makeInput('meeting',{...fields,templateId:26,committee:'لجنة التوجيه والإرشاد',duties:[t.id,b.id],attendance:[b.id],agenda:'محاور اللجنة',decisions:'إقرار المهام الفعلية'});
  const committee=await json('t',prefix+'issue','POST',{input:committeeInput,ink},gm.id);
  let cFinal=committee;
  for(const slot of ['duty-1','attendance-1']){const owner=cFinal.slots.find(x=>x.id===slot);assert.equal(owner.account,b.id);cFinal=await json('b','records/'+committee.id+'/sign','POST',{version:cFinal.version,slot,ink,method:'remote',size:1});}
  assert.ok(cFinal.approval);assert.equal(cFinal.approval.method,'clean-all-signatures-v1');assert.equal(cFinal.slots.length,3);
  fs.writeFileSync(path.join(proofDir,'committee-acting.pdf'),Buffer.from(await (await call('t',prefix+'pdf?id='+committee.id,'GET',undefined,gm.id)).arrayBuffer()));
  const dutyInput=makeInput('meeting',{...fields,templateId:14,roleName:'الموجه الطلابي',duties:[t.id],attendance:[b.id],agenda:'وصف الدور',decisions:'متابعة دور الموجه'});
  const duty=await json('t',prefix+'issue','POST',{input:dutyInput,ink},gm.id);
  const dFinal=await json('b','records/'+duty.id+'/sign','POST',{version:duty.version,slot:'attendance-1',ink,method:'remote',size:1});assert.ok(dFinal.approval);
  fs.writeFileSync(path.join(proofDir,'role-duty-acting.pdf'),Buffer.from(await (await call('t',prefix+'pdf?id='+duty.id,'GET',undefined,gm.id)).arrayBuffer()));
  const ga=(await json('m','authority-grants','POST',grantReq([{kind:'template',key:'assignment',module:'letters',actions:rights}]),undefined,201)).grant;
  const assignInput=makeInput('assignment',{date:days.today,teacher:b.id,from:days.today,to:days.tomorrow,reason:'تكليف تجريبي',stampRevision:saved.revision});
  const assignment=await json('t',letters+'issue','POST',{input:assignInput,ink},ga.id);
  const aFinal=await json('b','records/'+assignment.id+'/sign','POST',{version:assignment.version,slot:'teacher',ink,method:'remote',size:1});assert.ok(aFinal.approval);const renderedAssignment=require('../server-development/clean-document-pdf.cjs').html(aFinal);assert.doesNotMatch(renderedAssignment,/المستند المكتمل بالتوقيعات المثبتة/);assert.match(renderedAssignment,/ختم المدرسة/);
  fs.writeFileSync(path.join(proofDir,'assignment-responsibility.pdf'),Buffer.from(await (await call('t',letters+'pdf?id='+assignment.id,'GET',undefined,ga.id)).arrayBuffer()));
  await json('m','authority-grants/'+ga.id+'/revoke','POST',{expectedAccount:m.id,revision:1});
  const letter=makeInput('letter',{date:days.today,recipient:'جهة تجريبية',topic:'عنوان تجريبي',content:'نص خطاب تجريبي',signers:[b.id],stampRevision:saved.revision});
  await json('t',letters+'issue','POST',{input:{...letter,kind:'assignment'},ink},gl.id,403);
  await json('t',letters+'issue','POST',{input:{...letter,fields:{...letter.fields,signers:[t.id]}},ink},gl.id,409);
  const issued=await json('t',letters+'issue','POST',{input:letter,ink},gl.id);const other=await json('b','records/'+issued.id+'/sign','POST',{version:issued.version,slot:'signer-1',ink,method:'remote',size:1});assert.ok(other.approval);
  const oldPdf=Buffer.from(await (await call('t',letters+'pdf?id='+issued.id,'GET',undefined,gl.id)).arrayBuffer());fs.writeFileSync(path.join(proofDir,'responsibility-letter.pdf'),oldPdf);
  await json('m','clean-documents/'+issued.id+'/modify','POST',{action:'edit',version:other.version,expectedAccount:m.id,requestId:randomUUID(),fields:letter.fields,reason:'test'},undefined,409);
  const revised=await json('t',letters+'reissue','POST',{id:issued.id,version:other.version,reason:'تصحيح تجريبي',input:{...letter,requestId:randomUUID(),fields:{...letter.fields,topic:'عنوان مصحح'}},ink},gl.id);assert.ok(revised.version>other.version);
  const prior=Buffer.from(await (await call('t',letters+'pdf?id='+issued.id+'&version='+other.version,'GET',undefined,gl.id)).arrayBuffer());assert.deepEqual(prior,oldPdf);
  await json('m','authority-grants/'+gl.id+'/revoke','POST',{expectedAccount:m.id,revision:1});await json('t',letters+'catalog','GET',undefined,gl.id,403);
  const gm2=await json('m','authority-grants/'+gm.id+'/revoke','POST',{expectedAccount:m.id,revision:1});assert.ok(gm2.grant.revokedAt);
  await json('t',prefix+'read?id='+r.id,'GET',undefined,gm.id,403);
  console.log('HANI_DELEGATED_DOCUMENT_ACTUAL_HTTP_PG_SIGNATURE_PDF_REVOKE_ARCHIVE_PASS');
  // Exact responsibility on one already-issued record, independent of its module/template.
  const gr=(await json('m','authority-grants','POST',grantReq([{kind:'record',key:r.id,module:'meetings',actions:rights}]),undefined,201)).grant;
  const cr=await json('t',prefix+'catalog?id='+r.id,'GET',undefined,gr.id);assert.equal(cr.forms.length,1);
  await json('t',prefix+'catalog','GET',undefined,gr.id,403);
  await json('t',prefix+'issue','POST',{input:makeInput('meeting',fields),ink},gr.id,403);
  const repeated=await json('t',prefix+'reissue','POST',{id:r.id,version:signed.version,reason:'تصحيح موثق',input:makeInput('meeting',{...fields,decisions:'قرار مصحح للاختبار'}),ink},gr.id);assert.ok(repeated.version>signed.version);
  // Exact actual app route. Login remains the teacher's own session.
  await context.addCookies([{name:'hani_session_teacher',value:tokens.t,url:origin,httpOnly:true,sameSite:'Strict'}]);await page.goto(origin+'/clean-v5/index.html?role=teacher');
  const tile=page.getByText('التكليفات المحددة',{exact:true}).first();await tile.waitFor({timeout:30000});await tile.click();
  await page.locator('[data-authority-scope]').first().waitFor({timeout:30000});await page.locator('[data-authority-scope]').first().click();
  await page.getByRole('button',{name:'عرض PDF كامل',exact:true}).waitFor({timeout:30000});await page.screenshot({path:path.join(proofDir,'ipad-authority-record.png')});
  await page.getByRole('button',{name:'تعديل أو إعادة إصدار',exact:true}).click();
  await page.locator('.doc-meeting-content').waitFor({timeout:30000});assert.equal(await page.locator('.doc-meeting-content').getAttribute('open'),null);
  assert.equal(await page.getByRole('button',{name:'استخدام توقيعي المحفوظ',exact:true}).count(),0);
  const dateInput=page.getByLabel('تاريخ الاجتماع',{exact:true});const visibleDate=await dateInput.inputValue();assert.match(visibleDate,/^14\d{2}\/\d{2}\/\d{2}$/);assert.equal(await dateInput.evaluate(el=>getComputedStyle(el).direction),'ltr');await dateInput.fill(visibleDate.split('/').reverse().join('/'));await dateInput.blur();assert.equal(await dateInput.inputValue(),visibleDate);await page.screenshot({path:path.join(proofDir,'ipad-delegated-meeting-compact.png')});console.log('HANI_HIJRI_PHYSICAL_YEAR_LEFT_DAY_RIGHT_ROUNDTRIP_PASS');
  assert.ok((await page.locator('.doc-sign-box canvas').boundingBox()).height>=100);
  console.log('HANI_DELEGATED_DOCUMENT_ACTUAL_IPAD_WEBKIT_COMPACT_PROOF_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
