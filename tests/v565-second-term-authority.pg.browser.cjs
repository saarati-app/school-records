'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{webkit,chromium}=require('playwright'),{PDFDocument}=require('pdf-lib'),{randomUUID}=require('node:crypto');
const root=path.join(__dirname,'..'),proofDir=path.join(root,'test-artifacts','second-term-authority'),{serve,sessions}=require('../server-development/sequential-http.cjs');
const ink={version:1,strokes:[{width:.014,points:[[.12,.15],[.45,.55],[.88,.2]]}]};
test('second term actual clean HTTP + PG delegated official document issue and strict revocation', {timeout:240000},async()=>{
 const dsn=new URL(process.env.HANI_SECOND_TERM_AUTHORITY_DB);assert.equal(dsn.pathname,'/hani_second_term_authority');assert.equal(dsn.username,'hani_test');assert.ok(['127.0.0.1','localhost'].includes(dsn.hostname)||process.env.GITHUB_ACTIONS==='true'&&dsn.hostname==='postgres');
 const pool=new Pool({connectionString:dsn.href});let server,browser;
 const school='doc-authority-fixture',m={id:'authority-owner'},t={id:'authority-delegate'},b={id:'authority-attendee'},foreign={id:'authority-foreign'};
 fs.mkdirSync(proofDir,{recursive:true});
 try{
  for(const n of ['schema','sessions','student-schema','legacy-stage','staff-account-binding','daily-device','academic-terms','notification-receipts','manager-identity','school-authority','school-authority-coverage','authority-review'])await pool.query(fs.readFileSync(path.join(root,'server-development',n+'.sql'),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$5,'manager'),($2,$5,'teacher'),($3,$5,'teacher'),($4,'foreign-fixture','teacher')",[m.id,t.id,b.id,foreign.id,school]);
  const auth=sessions(pool),store=require('../server-development/sequential-store.cjs').open(pool,{numbering:true,documentAuthority:true}),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),academicTerms=require('../server-development/academic-terms.cjs').open(pool),managerIdentity=require('../server-development/manager-identity.cjs').open(pool);
  await auth.provision(t.id,'FixtureTeacher-A123');await auth.provision(b.id,'FixtureTeacher-B123');
  const days=(await pool.query("SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date::text AS today,((now() AT TIME ZONE 'Asia/Riyadh')::date-2)::text AS past,((now() AT TIME ZONE 'Asia/Riyadh')::date+25)::text AS last,((now() AT TIME ZONE 'Asia/Riyadh')::date+1)::text AS tomorrow")).rows[0];
  const shift=(iso,n)=>new Date(Date.parse(iso+'T12:00:00Z')+n*86400000).toISOString().slice(0,10),weekday=iso=>new Date(iso+'T12:00:00Z').getUTCDay();const nextSchool=(iso,n=0)=>{let d=shift(iso,n);while(weekday(d)>4)d=shift(d,1);return d;};days.schoolDay=nextSchool(days.today);days.nextSchoolDay=nextSchool(days.schoolDay,1);let weekend=days.schoolDay;while(weekday(weekend)!==5)weekend=shift(weekend,1);
  await academicTerms.save(m,{academicYear:'1448',semester:1,from:shift(days.past,-40),to:shift(days.past,-3),expectedAccount:m.id,expectedRevision:0,reviewed:true});
  await academicTerms.save(m,{academicYear:'1448',semester:2,from:days.past,to:days.last,expectedAccount:m.id,expectedRevision:0,reviewed:true});
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'src-a',name:'معلم مكلف تجريبي',roles:['معلم','وكيل المدرسة','الموجه الطلابي']},{id:'src-b',name:'معلم حاضر تجريبي',roles:['معلم']}],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4),($1,$5,$6,$4)',[school,'src-a',t.id,m.id,'src-b',b.id]);
  const scope=await academicTerms.resolve(m,{academicYear:'1448',semester:2});
  const runtime=require('../server-development/school-authority-runtime.cjs').open(pool,{secondTermRecords:true,adapters:[...require('../server-development/clean-document-authority-http.cjs').adapters,require('../server-development/weekly-editorial-authority.cjs')]});
  const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'910',HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'});
  const reviewService=require('../server-development/authority-review.cjs').open(pool);const options={cleanCutover:true,secondTermPortfolio:true,secondTermRecords:true,authorityReview:reviewService,legacyStage:stage,academicTerms,staffLedger:require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),managerIdentity,schoolAuthority:runtime,ownerDashboard:{allowed:async a=>a.id===m.id},allowInsecureDevelopment:true};server=serve(store,auth,raw,options);
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
  const tokens={m:await auth.issue(m.id),t:await auth.issue(t.id),b:await auth.issue(b.id),foreign:await auth.issue(foreign.id)};
  async function call(who,p,method='GET',data,grant,semester=2){const role=who==='m'?'manager':'teacher',id={m,t,b,foreign}[who].id;const headers={'Cookie':'hani_session_'+role+'='+tokens[who],'X-Hani-Role':role,'X-Hani-Expected-Account':id,'X-Hani-Academic-Year':'1448','X-Hani-Semester':String(semester),'X-Hani-Clean-Client':'1','Content-Type':'application/json',...(grant?{'X-Hani-Authority-Grant':grant}:{})};return fetch(origin+'/api/signing/'+p,{method,headers,...(data?{body:JSON.stringify(data)}:{})});}
  async function json(w,p,method='GET',data,grant,expect=200,semester=2){const r=await call(w,p,method,data,grant,semester),payload=await r.json();assert.equal(r.status,expect,JSON.stringify(payload));return payload;}
  async function awaitRecordMenu(card,label){const choice=card.getByRole('button',{name:label,exact:true});for(let attempt=0;attempt<5;attempt++){if(await choice.isVisible())return choice;const details=card.locator('details.doc-menu').first();if(!await details.evaluate(el=>el.open))await details.locator('summary').click();try{await choice.waitFor({state:'visible',timeout:1500});return choice}catch(e){if(e.name!=='TimeoutError')throw e;}}await choice.waitFor({state:'visible',timeout:3000});return choice;}

  browser=await chromium.launch(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN,args:['--no-sandbox','--disable-dev-shm-usage']}:{});const context=await browser.newContext({viewport:{width:1180,height:820},isMobile:true,hasTouch:true});const page=await context.newPage();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=96;const x=c.getContext('2d');x.strokeStyle='#194da6';x.lineWidth=4;x.beginPath();x.arc(48,48,40,0,2*Math.PI);x.stroke();x.font='bold 16px sans-serif';x.fillStyle='#194da6';x.textAlign='center';x.fillText('TEST',48,52);return c.toDataURL('image/png').split(',')[1]});
  const saved=await managerIdentity.save(m,{expectedAccount:m.id,revision:0,signature:ink,stamp:{type:'image/png',data:png}});
  const grantReq=(scopes,mode='responsibility')=>({expectedAccount:m.id,academicYear:scope.academicYear,semester:2,termRevision:scope.revision,teacherAccount:t.id,roleLabel:'وكيل المدرسة',mode,from:days.today,to:days.nextSchoolDay,scopes,reason:'تكليف تجريبي'});
  const rights=['read','fill','issue'],prefix='authority-workspace/meetings/',letters='authority-workspace/letters/';
  const model=await json('m','authority-grants');assert.ok(model.enabled);assert.ok(model.capabilities.some(c=>c.module==='meetings'&&c.targets.some(t=>t.kind==='team')));
  const gm=(await json('m','authority-grants','POST',grantReq([{kind:'module',key:'meetings',module:'meetings',actions:rights}],'acting'),undefined,201)).grant;
  const gl=(await json('m','authority-grants','POST',grantReq([{kind:'template',key:'letter',module:'letters',actions:rights}]),undefined,201)).grant;
  const fields={date:days.schoolDay,templateId:39,period:0,agenda:'محاور الاجتماع التجريبي',decisions:'قرار موثق للاختبار فقط',attendance:[b.id],stampRevision:saved.revision};
  const makeInput=(kind,fields,who=t)=>({kind,requestId:randomUUID(),expectedAccount:who.id,fields});
  await json('m','clean-documents','POST',makeInput('meeting',fields,m),undefined,409);
  await json('b',prefix+'catalog','GET',undefined,gm.id,403);assert.ok([403,409].includes((await call('foreign',prefix+'catalog','GET',undefined,gm.id)).status));
  const cat=await json('t',prefix+'catalog','GET',undefined,gm.id);assert.ok(cat.forms.some(f=>f.kind==='team'));assert.equal(cat.stamp.revision,saved.revision);assert.equal(JSON.stringify(cat).includes('signature'),false);
  const input=makeInput('meeting',fields);const deniedWeekend=await json('t',prefix+'preview','POST',makeInput('meeting',{...fields,date:weekend}),gm.id,409);assert.match(deniedWeekend.error,/عطلة أسبوعية/);
  const preview=await json('t',prefix+'preview','POST',input,gm.id);assert.ok((await PDFDocument.load(Buffer.from(preview.previewPdf,'base64'))).getPageCount()>=1);
  const r=await json('t',prefix+'issue','POST',{input,ink},gm.id);
  const stored=await json('m','records/'+r.id);assert.equal(stored.slots[0].signedBy,t.id);assert.deepEqual(stored.slots[0].ink,ink);assert.equal(stored.cleanDocument.authority.mode,'acting');assert.equal(stored.cleanDocument.authority.principalName,'مدير تجريبي');assert.equal(stored.cleanDocument.fields.stampRevision,saved.revision);
  assert.equal((await call('t','records/'+r.id)).status,404);
  const signed=await json('b','records/'+r.id+'/sign','POST',{version:r.version,slot:'attendance-1',ink,method:'remote',size:1});assert.ok(signed.approval);assert.equal(signed.approval.method,'clean-all-signatures-v1');
  const pdfRes=await call('t',prefix+'pdf?id='+r.id+'&version='+signed.version,'GET',undefined,gm.id);assert.equal(pdfRes.status,200);const pdf=Buffer.from(await pdfRes.arrayBuffer());fs.writeFileSync(path.join(proofDir,'acting-meeting.pdf'),pdf);
  assert.ok((await PDFDocument.load(pdf)).getPageCount()<=3);const html=require('../server-development/v5-meeting-pdf.cjs').meetingHtml(signed);assert.match(html,/عنه \/ وكيل المدرسة معلم مكلف تجريبي/);assert.match(require('node:child_process').execFileSync('pdfimages',['-list',path.join(proofDir,'acting-meeting.pdf')],{encoding:'utf8'}),/\b96\s+96\b/);
  // Active grant belongs only to semester 2, not another term, actor or tenant.
  assert.equal(stored.academicScope.semester,2);
  assert.equal(stored.cleanDocument.authority.semester,2);assert.equal(stored.cleanDocument.authority.actorAccount,t.id);
  assert.equal((await call('t',prefix+'catalog','GET',undefined,gm.id,1)).status,403);
  assert.equal((await json('t','my-authority','GET',undefined,undefined,200,1)).grants.length,0);
  assert.equal((await call('m','records/'+r.id,'GET',undefined,undefined,1)).status,404);
  assert.equal((await call('t','records/'+r.id,'GET',undefined,gm.id)).status,403);
  assert.equal((await call('t',prefix+'issue','POST',{input:makeInput('meeting',{...fields,date:shift(days.past,-5)}),ink},gm.id)).status,409);
  assert.equal((await call('m','authority-grants/'+gm.id+'/revoke','POST',{expectedAccount:m.id,revision:gm.revision},undefined,1)).status,409);
  await json('m','authority-grants/'+gm.id+'/revoke','POST',{expectedAccount:m.id,revision:gm.revision});
  assert.equal((await call('t',prefix+'catalog','GET',undefined,gm.id)).status,403);
  assert.equal((await json('t','my-authority')).grants.some(g=>g.id===gm.id),false);
  // A real manager-reviewed boundary revision invalidates still-unrevoked grants.
  const changed=await academicTerms.save(m,{academicYear:'1448',semester:2,from:days.past,to:shift(days.last,1),expectedAccount:m.id,expectedRevision:scope.revision,reviewed:true});
  assert.equal(changed.revision,scope.revision+1);assert.equal((await call('t',letters+'catalog','GET',undefined,gl.id)).status,403);
  assert.equal((await json('t','my-authority')).grants.some(g=>g.id===gl.id),false);
  assert.equal((await call('m','authority-grants','POST',grantReq([{kind:'module',key:'meetings',module:'meetings',actions:rights}],'acting'))).status,409);
  const after=await json('m','records/'+r.id);assert.equal(after.approval.digest,signed.approval.digest);
  // Dedicated review and dispatch stay disabled if full term2 gate is off.
  options.secondTermRecords=false;
  assert.equal((await call('m','authority-grants')).status,409);
  assert.equal((await call('t',letters+'catalog','GET',undefined,gl.id)).status,403);
  console.log('SECOND_TERM_REAL_DELEGATED_MEETING_SIGNED_RECEIPT_CROSS_TERM_FOREIGN_STALE_REVOKED_FLAG_PASS');
 }finally{if(browser)await browser.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}await pool.end()}
});
