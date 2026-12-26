'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument}=require('pdf-lib'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const root=path.join(__dirname,'..'),sha=b=>createHash('sha256').update(b).digest('hex'),elapsed=t=>Math.round(performance.now()-t);
const names={m:'pdf-speed-manager',a:'pdf-speed-absent',b:'pdf-speed-cover',p:'pdf-speed-pupil',other:'pdf-speed-other'},school='synthetic-pdf-speed',date='2026-12-23';
test('actual authenticated grouped 2-page preview includes 1 absent teacher and 5 central waiting duties, exact cache and fresh raster timings',{timeout:180000},async()=>{
 const dsn=process.env.HANI_GROUP_ARCHIVE_DB;assert.ok(dsn);const u=new URL(dsn);assert.equal(u.pathname,'/hani_group_archive');assert.equal(u.username,'hani_test');assert.ok(u.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&u.hostname==='postgres');
 const pool=new Pool({connectionString:dsn});let server,chrome,safari;
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','notification-receipts.sql','academic-terms.sql','manager-identity.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  for(const id of ['m','a','b','p','other'])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[names[id],id==='other'?'other-fixture':school,id==='m'||id==='other'?'manager':id==='p'?'student':'teacher']);
  const m={id:names.m},a={id:names.a},b={id:names.b},auth=sessions(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),staff=require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true}),records=require('../server-development/sequential-store.cjs').open(pool),terms=require('../server-development/academic-terms.cjs').open(pool),managerIdentity=require('../server-development/manager-identity.cjs').open(pool);
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة تجريبية',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'raw-a',name:'معلم تجريبي غائب'},{id:'raw-b',name:'معلم تجريبي منتظر'}],events:[],students:[],letters:[],meetings:[],duties:[]}});
  for(const [src,id]of[['raw-a',a.id],['raw-b',b.id]])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,src,id,m.id]);
  await terms.save(m,{academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07',expectedAccount:m.id,expectedRevision:0,reviewed:true});
  await students.profile(m,names.p,'طالب تجريبي',1,'A');
  const periods=Array.from({length:5},(_,i)=>({period:i+1,start:420+35*i,end:455+35*i,subject:'علوم',teacher:a.id}));await students.timetable(m,1,'A',3,'2026-12-20',periods);
  const ink={version:1,strokes:[{points:[[.1,.1],[.5,.6]],width:.02}]},e={key:'ui-absence-'+sha(JSON.stringify(['staff-absence-ui-v1',m.id,a.id,date,date])),teacher:a.id,kind:'absence',from:date,to:date,note:''},scope=await terms.resolve(m,{academicYear:'1448',semester:1});
  const plan=await staff.waitingPlan(m,{expectedAccount:m.id,events:[e],createDrafts:true,choices:{}},scope);
  const published=await staff.batchAbsence(m,{expectedAccount:m.id,events:plan.events,createDrafts:true,waitingPlan:{fingerprint:plan.fingerprint,choices:{}},ink},scope);
  assert.ok(published.results.length===1);const index=await staff.archive(m,scope);assert.equal(index.waiting.length,5);assert.ok(index.waiting.every(x=>x.date===date&&x.draft));
  const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'910',HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'});
  server=serve(records,auth,raw,{academicTerms:terms,staffLedger:staff,studentStore:students,legacyStage:stage,managerIdentity,notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),allowInsecureDevelopment:true});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
  const token=await auth.issue(m.id),teacherToken=await auth.issue(a.id),otherToken=await auth.issue(names.other);
  const headers={Authorization:'Bearer '+token,'x-hani-academic-year':'1448','x-hani-semester':'1'};
  const api='staff-ledger/archive.pdf?'+new URLSearchParams({kind:'day',date,expectedAccount:m.id,sessionRole:'manager',academicYear:'1448',semester:'1'}),url=origin+'/api/signing/'+api;
  const cache=require('../server-development/private-pdf-cache.cjs');
  const t0=performance.now(),cold=await fetch(url,{headers:{...headers,'X-Hani-Pdf-Preview':'manifest'}});assert.equal(cold.status,200,await cold.clone().text());await cold.arrayBuffer();const manifestMs=elapsed(t0),digest=cold.headers.get('x-hani-pdf-digest'),ticket=cold.headers.get('x-hani-pdf-ticket');assert.match(digest,/^[a-f0-9]{64}$/);assert.match(ticket,/^[a-f0-9-]{36}$/);
  const rasterURL=(page,ticket,digest)=>origin+'/api/signing/pdf-raster?'+new URLSearchParams({account:m.id,role:'manager',page:String(page),size:'1440',sha:digest,ticket,reuse:'1',count:page===1?'1':'0',academicYear:'1448',semester:'1'});
  const t1=performance.now(),first=await fetch(rasterURL(1,ticket,digest),{method:'POST',headers:{...headers,'content-type':'application/pdf'}});assert.equal(first.status,200,await first.clone().text());const bitmap=Buffer.from(await first.arrayBuffer()),firstRasterMs=elapsed(t1);assert.equal(bitmap.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(first.headers.get('x-hani-pdf-pages'),'2');
  const t2=performance.now(),second=await fetch(rasterURL(2,ticket,digest),{method:'POST',headers:{...headers,'content-type':'application/pdf'}});assert.equal(second.status,200);await second.arrayBuffer();const secondRasterMs=elapsed(t2);
  const prev=cache.stats();const t3=performance.now(),warm=await fetch(url,{headers:{...headers,'X-Hani-Pdf-Preview':'manifest'}});assert.equal(warm.status,200);await warm.arrayBuffer();const warmManifestMs=elapsed(t3);assert.equal(warm.headers.get('x-hani-pdf-digest'),digest);assert.ok(cache.stats().hits>prev.hits);
  const t4=performance.now(),warmRaster=await fetch(rasterURL(1,warm.headers.get('x-hani-pdf-ticket'),digest),{method:'POST',headers:{...headers,'content-type':'application/pdf'}});assert.equal(warmRaster.status,200);assert.deepEqual(Buffer.from(await warmRaster.arrayBuffer()),bitmap);const warmRasterMs=elapsed(t4);
  const full=await fetch(url,{headers});assert.equal(full.status,200);const pdf=Buffer.from(await full.arrayBuffer());assert.equal(sha(pdf),digest);assert.equal((await PDFDocument.load(pdf)).getPageCount(),2);
  assert.ok([403,409].includes((await fetch(url,{headers:{...headers,Authorization:'Bearer '+teacherToken}})).status));assert.ok([403,409].includes((await fetch(url,{headers:{...headers,Authorization:'Bearer '+otherToken}})).status));
  if(process.env.HANI_V558_BASELINE!=='1'){
   const cancelledIndex=JSON.parse(JSON.stringify(index));for(const t of [...cancelledIndex.teachers,...cancelledIndex.roster])for(const e of t.events||[])if(e.teacher===a.id){e.draft=null;e.simpleCancellation=true;e.accountabilityCancelled=true;}
   const grouped=require('../server-development/staff-grouped-archive.cjs');const reduced=await grouped.grouped({archive:async()=>cancelledIndex},records,{...m,role:'manager',school},new URLSearchParams({kind:'day',date,expectedAccount:m.id,sessionRole:'manager'}),scope);assert.equal((await PDFDocument.load(reduced)).getPageCount(),1,'simple cancellation does not add a cover or previous accountability; factual waits remain');
  }
  console.log('HANI_V558_ACTUAL_2PAGE_5WAITS_HTTP_MS',JSON.stringify({manifestMs,firstRasterMs,secondRasterMs,warmManifestMs,warmRasterMs,bytes:pdf.length,worker:require('../server-development/accountability-pdf.cjs').workerStats?.()||null}));
  // The real navigation: manager absence list > "حسب اليوم" > date card > PDF.
  chrome=await chromium.launch({args:['--no-sandbox']});safari=await webkit.launch();
  for(const [engine,opts,label]of[[chrome,{viewport:{width:1280,height:800}},'chromium'],[safari,{...devices['iPad Mini']},'webkit-ipad']]){
   const ctx=await engine.newContext(opts);try{
    await ctx.addCookies([{name:'hani_session_manager',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();await page.goto(origin+'/clean-v5/index.html?role=manager&view=absence-days');
    const card=page.locator('[data-archive-date="'+date+'"]');await card.waitFor({timeout:30000});const started=performance.now();await card.click();
    const reader=page.locator('dialog.pdf-reader');await reader.locator('[data-pdf-page="1"] canvas').waitFor({timeout:30000});console.log('HANI_V558_ACTUAL_DAY_CARD_BROWSER_MS',JSON.stringify({label,firstMs:elapsed(started)}));
    await reader.getByRole('button',{name:'رجوع',exact:true}).click();await reader.waitFor({state:'detached'});
   }finally{await ctx.close();}
  }
 }finally{if(chrome)await chrome.close();if(safari)await safari.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
