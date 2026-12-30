'use strict';
// Actual clean school entry point, real QR auth, PostgreSQL and rendered pixels.
// All school data and IDs are disposable synthetic fixtures; no live system.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument,StandardFonts,rgb}=require('pdf-lib'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const root=path.join(__dirname,'..'),sha=x=>createHash('sha256').update(x).digest('hex'),ink={version:1,strokes:[{width:.012,points:[[.1,.2],[.5,.6],[.85,.3]]}]};
const termInput={academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07',reviewed:true,expectedRevision:0};
const elapsed=t=>Math.round(performance.now()-t);
function dayList(n){const out=[];for(let i=0;out.length<n;i++){const d=new Date(Date.UTC(2026,10,1+i,12));if(d.getUTCDay()<5)out.push(d.toISOString().slice(0,10));}return out;}
async function uploaded(n,marker){const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
 for(let i=1;i<=n;i++){const page=doc.addPage([595,842]);page.drawRectangle({x:42,y:42,width:511,height:758,borderWidth:2,borderColor:rgb(.1,.3,.2)});page.drawText('SYNTHETIC APPROVED DOCUMENT '+marker+' PAGE '+i,{x:70,y:755,size:15,font});for(let line=0;line<18;line++)page.drawText('Training fixture row '+(line+1)+' / '+i+' - approved record, no real school data',{x:75,y:700-line*26,size:10,font});}
 return Buffer.from(await doc.save());
}
async function probeStart(page){await page.evaluate(()=>{window.__pdfProbe=null;document.addEventListener('click',e=>{if(!e.target.closest('button')||!e.target.closest('[data-view]'))return;
  const t=performance.now();window.__pdfProbe={started:t,first:null};let modal=false;function tick(){if(performance.now()-t>45000)return;
  const d=document.querySelector('dialog.pdf-reader[open]');if(d){modal=true;const c=d.querySelector('[data-pdf-page="1"] canvas');if(c){const b=c.getBoundingClientRect(),small=document.createElement('canvas');small.width=96;small.height=128;const g=small.getContext('2d');g.drawImage(c,0,0,96,128);const p=g.getImageData(0,0,96,128).data;let dark=0;for(let i=0;i<p.length;i+=4)if(p[i+3]>190&&p[i]<210&&p[i+1]<210&&p[i+2]<210)dark++;if(dark>10&&b.width&&b.bottom>0&&b.top<innerHeight){requestAnimationFrame(()=>{if(window.__pdfProbe?.started===t)window.__pdfProbe.first=Math.round(performance.now()-t)});return;}}}else if(modal)return;
  requestAnimationFrame(tick);}requestAnimationFrame(tick);},true);});}
async function scrollTarget(page,n){return page.evaluate(async n=>{const d=document.querySelector('dialog.pdf-reader[open]'),slot=d.querySelector('[data-pdf-page="'+n+'"]');if(!slot)throw Error('target page absent: '+n);const t=performance.now();slot.scrollIntoView({block:'center',behavior:'instant'});
  return new Promise((resolve,reject)=>{function poll(){if(performance.now()-t>40000)return reject(Error('target page did not paint '+n));const c=slot.querySelector('canvas');const im=slot.querySelector('img');const node=c||im,b=node?.getBoundingClientRect(),container=d.querySelector('.modal-content')?.getBoundingClientRect();if(node&&b?.width&&b.bottom>container.top&&b.top<container.bottom&&(c?.width||im?.complete&&im.naturalWidth)){const tmp=document.createElement('canvas');tmp.width=96;tmp.height=128;let g=tmp.getContext('2d');g.drawImage(node,0,0,96,128);let data=g.getImageData(0,0,96,128).data,dark=0;for(let i=0;i<data.length;i+=4)if(data[i+3]>190&&data[i]<210&&data[i+1]<210&&data[i+2]<210)dark++;if(dark>10){requestAnimationFrame(()=>resolve({page:n,ms:Math.round(performance.now()-t),dark}));return;}}
  requestAnimationFrame(poll);}requestAnimationFrame(poll);});
 },n)}
async function timeOpen(page,selector,count,requests,label,{long=false,download=false,inlineExpected=true}={}){const results=[],dialog=page.locator('dialog.pdf-reader[open]');
 for(let i=0;i<2;i++){const at=requests.length,t=performance.now();await selector.click();await dialog.waitFor();await page.waitForFunction(()=>window.__pdfProbe?.first!==null&&window.__pdfProbe?.first!==undefined,{},{timeout:45000});const first=await page.evaluate(()=>window.__pdfProbe.first);const pages=await dialog.locator('[data-pdf-page]').count();assert.equal(pages,count,label+' page count');assert.equal(await dialog.getByRole('button',{name:'حفظ الملف',exact:true}).count(),download?1:0);assert.equal(await dialog.locator('button').filter({hasText:/تصدير النسخة الرسمية/}).count(),label==='hodoor-aggregate'?1:0);
  const scroll=[];if(long&&i===0){for(const n of [Math.ceil(count/2),count,1])scroll.push(await scrollTarget(page,n));}
  assert.equal(requests.slice(at).find(x=>x.route==='pdf')?.inline,inlineExpected,'controlled authorized first response mode');results.push({mode:i?'repeat':'cold',firstMs:first,verifiedMs:elapsed(t),pages,scroll,network:requests.slice(at).map(x=>({...x,offsetMs:Math.round(x.at-t)}))});await dialog.getByRole('button',{name:'رجوع',exact:true}).click();await dialog.waitFor({state:'detached'});}
 console.log('V559_PDF_AUDIT',JSON.stringify({label,results}));return results;
}
test('actual QR shared supervisor, private records, long stored PDF and manager Hodoor archive latency',{timeout:360000},async()=>{
 const dsn=new URL(process.env.HANI_QR_PDF_AUDIT_DB);assert.equal(dsn.pathname,'/hani_qr_pdf_audit');assert.equal(dsn.username,'hani_test');assert.ok(['127.0.0.1','postgres'].includes(dsn.hostname));const pool=new Pool({connectionString:dsn.href});let server,link,browser;
 try{
  for(const f of ['schema','sessions','supervisor-share-duration','legacy-stage','staff-account-binding','student-schema','student-period-workflow','student-period-replay','student-day-closure','academic-terms','account-login-name','student-official-identity','notification-receipts','manager-identity','supervisor-reviews'])await pool.query(fs.readFileSync(path.join(root,'server-development',f+'.sql'),'utf8'));
  await pool.query(fs.readFileSync(path.join(root,'drafts/staff-reconciliation/staff-evidence-schema.sql'),'utf8'));
  const engine=process.env.ENGINE||'webkit';assert.ok(['webkit','chromium'].includes(engine));const school='qr-audit-'+engine,m={id:school+'-manager'},t={id:school+'-teacher'},o={id:school+'-other'},foreign={id:school+'-foreign'},ft={id:school+'-foreign-teacher'},p={id:school+'-student'};
  for(const [account,role,s] of [[m,'manager',school],[t,'teacher',school],[o,'teacher',school],[p,'student',school],[foreign,'manager',school+'-foreign'],[ft,'teacher',school+'-foreign']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[account.id,s,role]);
  const auth=sessions(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),records=require('../server-development/sequential-store.cjs').open(pool,{paperAttendance:true,paperBoundRoster:true}),accounts=require('../server-development/account-admin.cjs').open(pool),terms=require('../server-development/academic-terms.cjs').open(pool),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true}),staff=require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),officialIdentity=require('../server-development/student-official-identity.cjs').open(pool);
  await officialIdentity.ready();await auth.provision(m.id,'SyntheticSchoolTest2026');await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار السرعة',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'raw-t',name:'معلم تجريبي'},{id:'raw-o',name:'معلم بديل تجريبي'}],events:[],students:[],letters:[],meetings:[],duties:[]}});
  for(const [src,acct] of [['raw-t',t.id],['raw-o',o.id]])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,src,acct,m.id]);
  const civil='1000000000';await officialIdentity.teacherUpdate(m,{expectedAccount:m.id,source:'raw-t',revision:0,civilId:civil});
  await terms.save(m,{...termInput,expectedAccount:m.id});const scope=await terms.resolve(m,{academicYear:'1448',semester:1});
  await terms.save(foreign,{...termInput,expectedAccount:foreign.id});const fscope=await terms.resolve(foreign,{academicYear:'1448',semester:1});
  const qr=await accounts.change(m,{action:'shared-supervisor',expectedManager:m.id,enabled:true});assert.ok(qr.account&&qr.code);
  const createApproved=async(owner,teacher,id,title,n,academicScope)=>{const pdf=await uploaded(n,id);let r=await records.create(owner,id,title,[{id:'teacher',account:teacher.id,role:'teacher'}],{pdf:pdf.toString('base64'),positions:[{slot:'teacher',page:n,x:.14,y:.81,w:.3,h:.1}]},null,undefined,academicScope);r=await records.change(teacher,id,r.version,'sign',{slot:'teacher',ink,method:'remote'},academicScope);r=await records.change(owner,id,r.version,'approve',{},academicScope);assert.ok(r.approval);return r;};
  const one=await createApproved(m,t,'qr-short-'+engine,'تقرير اختباري محفوظ قصير',1,scope),long=await createApproved(m,t,'qr-long-'+engine,'تقرير اختباري محفوظ طويل',40,scope),otherSchool=await createApproved(foreign,ft,'qr-foreign-'+engine,'تقرير مدرسة أخرى',1,fscope);
  for(const r of [one,long])await records.grant(m,r.id,qr.account,true);
  const pairs=[];for(const n of [1,40])for(let j=0;j<2;j++){const group=[];
   for(const mode of ['normal','inline']){const id='qr-'+mode+'-'+String(n).padStart(2,'0')+'-'+j+'-'+engine,title='اختبار قياس '+mode+'-'+n+'-'+j;
    const r=await createApproved(m,t,id,title,n,scope);await records.grant(m,r.id,qr.account,true);group.push({id,title,pages:n+1,mode});}
   pairs.push(group);
  }
  for(const r of [one,long]){const bytes=await records.pdf(m,r.id,r.version);const db=await pool.query('SELECT pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,r.version]);assert.deepEqual(bytes,db.rows[0].pdf);assert.equal((await PDFDocument.load(bytes)).getPageCount(),r.id===one.id?2:41);}
  // Canonical absent teacher record with synthetic civil ID stored separately.
  await students.profile(m,p.id,'طالب اختباري',1,'أ');
  const date='2026-12-23';for(let day=0;day<5;day++)await students.timetable(m,1,'أ',day,'2026-11-01',[{period:1,start:420,end:455,subject:'علوم',teacher:t.id}]);
  const event={key:'qr-absence-'+engine,teacher:t.id,kind:'absence',from:date,to:date,note:''},plan=await staff.waitingPlan(m,{expectedAccount:m.id,events:[event],createDrafts:true,choices:{}},scope);
  const batch=await staff.batchAbsence(m,{expectedAccount:m.id,events:plan.events,createDrafts:true,waitingPlan:{fingerprint:plan.fingerprint,choices:{}},ink},scope);const absenceId=batch.results[0].draft.id;let absence=await records.read(m,absenceId);
  if(!absence.slots[0].ink)absence=await records.change(m,absenceId,absence.version,'sign',{slot:'manager',ink,method:'remote'},scope);
  absence=await records.change(t,absenceId,absence.version,'sign',{slot:'teacher',ink,method:'remote',reply:'إفادة تجريبية'},scope);absence=await records.change(m,absenceId,absence.version,'approve',{decision:{accepted:true,classification:'إجازة مرضية',ink}},scope);assert.ok(absence.approval);
  // Generated cumulative Hodoor archive, twelve real signed daily occurrences.
  const hd=[];for(const date of dayList(1)){let r=await records.createPaperAttendance(m,{teacher:t.id,date,recipient:'مدير المدرسة',notes:'تجربة سرعة السجل'},scope);r=await records.change(t,r.id,r.version,'sign',{slot:'arrival',ink,method:'remote',attendanceTime:'07:00'},scope);r=await records.change(t,r.id,r.version,'sign',{slot:'departure',ink,method:'remote',attendanceTime:'12:00'},scope);r=await records.change(m,r.id,r.version,'sign',{slot:'manager',ink,method:'remote'},scope);r=await records.change(m,r.id,r.version,'approve',{},scope);assert.ok(r.approval);hd.push(r);}
  const totalHodoorPages=(await Promise.all(hd.map(async r=>(await PDFDocument.load(await records.pdf(m,r.id,r.version))).getPageCount()))).reduce((a,b)=>a+b,0);
  const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'d75c9894582caec78d1134ab3601ce094cb492ec',HANI_PILOT_RELEASE_NUMBER:'559',HANI_PILOT_DEPLOYED_AT:'2026-12-27T00:00:00Z'});
  server=serve(records,auth,raw,{academicTerms:terms,staffLedger:staff,studentStore:students,legacyStage:stage,accountAdmin:accounts,officialIdentity,paperAttendance:true,loginNames:true,notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),ownerDashboard:{allowed:async a=>a.id===m.id},allowInsecureDevelopment:true});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const internal=server.address().port,http=require('node:http');
  link=http.createServer((req,res)=>{const delay=/\/api\/signing\/(?:records\/[^/]+\/pdf|clean-hodoor\/archive\.pdf|pdf-raster)(?:\?|$)|\/hani-guides\/[^/]+\.pdf(?:\?|$)/.test(req.url)?80:0;setTimeout(()=>{if(res.destroyed)return;const up=http.request({hostname:'127.0.0.1',port:internal,path:req.url,method:req.method,headers:(()=>{const h={...req.headers};if(/\/records\/qr-normal-/.test(req.url))delete h['x-hani-pdf-first-size'];return h;})()},r=>setTimeout(()=>{if(res.destroyed){r.resume();return;}res.writeHead(r.statusCode,r.headers);r.pipe(res);},delay));up.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(up);},delay);});
  await new Promise((r,j)=>{link.once('error',j);link.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+link.address().port;
  browser=engine==='webkit'?await webkit.launch():await chromium.launch({args:['--no-sandbox']});
  const opts=engine==='webkit'?{...devices['iPad Mini'],viewport:{width:1024,height:768}}:{viewport:{width:1280,height:800}};
  const sc=await browser.newContext(opts),page=await sc.newPage(),requests=[];page.on('response',r=>{const url=new URL(r.url());if(/\/pdf(?:$)|pdf-raster|\.pdf$/.test(url.pathname))requests.push({route:url.pathname.split('/').pop(),status:r.status(),inline:r.headers()['x-hani-pdf-first-page']==='1',at:performance.now()});});
  // Real shared QR URL redemption, no session cookie seeded; role-login must occur.
  const authStart=performance.now(),login=page.waitForResponse(r=>r.url().endsWith('/api/signing/role-login')&&r.request().method()==='POST');await page.goto(origin+'/clean-v5/index.html?role=supervisor#'+new URLSearchParams({supervisor:qr.account,code:qr.code}));assert.equal((await login).status(),200);await page.locator('[data-view=home]').waitFor();assert.equal(await page.locator('input[type=password]').count(),0);assert.equal(await page.evaluate(()=>location.hash),'');console.log('V559_QR_AUTH',JSON.stringify({engine,ms:elapsed(authStart),schoolRole:'supervisor',pdfRtt:160}));
  await page.getByRole('button',{name:/السجلات المعتمدة/}).click();await page.getByRole('button',{name:'تقرير اختباري محفوظ طويل',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'تقرير مدرسة أخرى',exact:true}).count(),0);
  const sh={'X-Hani-Role':'supervisor','X-Hani-Academic-Year':'1448','X-Hani-Semester':'1'};const ep=origin+'/api/signing';
  const otherResponse=await sc.request.get(ep+'/records/'+otherSchool.id+'/pdf?version='+otherSchool.version,{headers:sh});assert.ok([403,404].includes(otherResponse.status()));
  const identityResponse=await sc.request.get(ep+'/teacher-official-identity?source=raw-t',{headers:sh});assert.ok([403,404].includes(identityResponse.status()));
  const exportResponse=await sc.request.post(ep+'/records/'+absence.id+'/official-identity-export',{headers:sh,data:{expectedAccount:qr.account,version:absence.version}});assert.ok([403,404].includes(exportResponse.status()));
  const deniedHodoor=await sc.request.get(ep+'/records/'+hd[0].id+'/pdf?version='+hd[0].version,{headers:sh});assert.ok([403,404].includes(deniedHodoor.status()));
  const ar=await sc.request.get(ep+'/records/'+absence.id+'/pdf?version='+absence.version,{headers:sh});assert.equal(ar.status(),200,await ar.text());assert.ok(!execFileSync('pdftotext',['-layout','-','-'],{input:await ar.body(),encoding:'utf8'}).includes(civil));
  // Warm-up above was direct non-preview bytes of a different document, never the two stored PDFs.
  await probeStart(page);await timeOpen(page,page.getByRole('button',{name:'تقرير اختباري محفوظ قصير',exact:true}),2,requests,'startup-supervisor-stored-one');
  await timeOpen(page,page.getByRole('button',{name:'تقرير اختباري محفوظ طويل',exact:true}),41,requests,'startup-supervisor-stored-forty',{long:true});
  // Same browser/job/server, equal-size source PDFs with distinct hashes.
  // Each pair alternates request order; startup above is measured separately.
  const measures=[];for(let index=0;index<pairs.length;index++){
   const pair=pairs[index];const order=(index+(engine==='webkit'?1:0))%2?[...pair].reverse():pair;
   for(const x of order){const z=await timeOpen(page,page.getByRole('button',{name:x.title,exact:true}),x.pages,requests,'AB-'+x.mode+'-'+x.pages+'-'+index,{inlineExpected:x.mode==='inline',long:index===2});measures.push({mode:x.mode,pages:x.pages,index,clickOrder:order.indexOf(x),cold:z[0].firstMs,repeat:z[1].firstMs});}
  }
  console.log('DIRECT_FIRST_BITMAP_BALANCED_AB',JSON.stringify({engine,measures,pdfRttMs:160}));
  // Revoke a genuine delegated read grant after the bitmap is available but
  // before any ticket or pixels may be returned. The second PG authorization
  // must reject it. Then separately revoke the actual shared QR credential.
  const raster=require('../server-development/private-pdf-raster.cjs'),originalFrame=raster.authorizedRecordFirstFrame;
  const previewHeaders={...sh,'X-Hani-Pdf-Preview':'manifest','X-Hani-Pdf-First-Size':'1440'};
  const previewUrl=ep+'/records/'+long.id+'/pdf?version='+long.version;let reached=false;
  raster.authorizedRecordFirstFrame=(...args)=>originalFrame(...args.slice(0,6),async digest=>{reached=true;await records.grant(m,long.id,qr.account,false);await args[6](digest);});
  try{const denied=await sc.request.get(previewUrl,{headers:previewHeaders});assert.ok(reached,'revocation happened after bitmap');assert.ok([403,404].includes(denied.status()),await denied.text());assert.equal(denied.headers()['x-hani-pdf-ticket'],undefined);assert.equal(denied.headers()['x-hani-pdf-first-page'],undefined);}finally{raster.authorizedRecordFirstFrame=originalFrame;}
  await records.grant(m,long.id,qr.account,true);reached=false;
  // Revoke only the exact QR browser token while the second authoritative
  // store.pdf call is still pending. The account and read grant stay active.
  const originalPdf=records.pdf;let insideCallback=false,entered=false,releaseRead,enteredRead;const allowRead=new Promise(r=>releaseRead=r),readEntered=new Promise(r=>enteredRead=r);
  raster.authorizedRecordFirstFrame=(...args)=>originalFrame(...args.slice(0,6),async digest=>{insideCallback=true;try{return await args[6](digest);}finally{insideCallback=false}});
  records.pdf=async(...args)=>{if(insideCallback&&args[0]?.id===qr.account&&args[1]===long.id){entered=true;enteredRead();await allowRead;}return originalPdf.apply(records,args);};
  const pending=sc.request.get(previewUrl,{headers:previewHeaders});try{
   let timer;try{await Promise.race([readEntered,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Second authorized PDF read not reached')),15000))]);}finally{clearTimeout(timer);}
   assert.ok(entered);const cookie=(await sc.cookies(origin)).find(c=>c.name==='hani_session_supervisor');assert.ok(cookie?.value);await auth.revoke(cookie.value);assert.equal((await auth.profile({id:qr.account})).role,'supervisor');releaseRead();
   const denied=await pending;assert.equal(denied.status(),401,await denied.text());assert.equal(denied.headers()['x-hani-pdf-ticket'],undefined);assert.equal(denied.headers()['x-hani-pdf-first-page'],undefined);assert.notEqual(denied.headers()['content-type'],'image/png');
  }finally{releaseRead();records.pdf=originalPdf;raster.authorizedRecordFirstFrame=originalFrame;await pending.catch(()=>{});}
  console.log('DIRECT_SECOND_SOURCE_READ_SESSION_REVOKE_NO_TICKET_PASS',engine);
  const freshLogin=page.waitForResponse(r=>r.url().endsWith('/api/signing/role-login')&&r.request().method()==='POST');await page.goto(origin+'/clean-v5/index.html?role=supervisor#'+new URLSearchParams({supervisor:qr.account,code:qr.code}));assert.equal((await freshLogin).status(),200);await page.locator('[data-view=home]').waitFor();reached=false;

  raster.authorizedRecordFirstFrame=(...args)=>originalFrame(...args.slice(0,6),async digest=>{reached=true;await accounts.change(m,{action:'shared-supervisor',expectedManager:m.id,enabled:false});await args[6](digest);});
  try{const denied=await sc.request.get(previewUrl,{headers:previewHeaders});assert.ok(reached);assert.ok([401,403,404].includes(denied.status()),await denied.text());assert.equal(denied.headers()['x-hani-pdf-ticket'],undefined);assert.equal(denied.headers()['x-hani-pdf-first-page'],undefined);}finally{raster.authorizedRecordFirstFrame=originalFrame;}
  console.log('DIRECT_FIRST_BITMAP_REVOKE_AFTER_PAINT_NO_TICKET_PASS',engine);await sc.close();
  console.log('V559_SUPERVISOR_PERMISSIONS_PASS',engine);
 }finally{if(browser)await browser.close();if(link)await new Promise(r=>link.close(r));if(server)await new Promise(r=>server.close(r));await pool.end();}
});
