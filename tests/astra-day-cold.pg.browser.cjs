'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument}=require('pdf-lib'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const root=path.join(__dirname,'..'),sha=b=>createHash('sha256').update(b).digest('hex'),elapsed=t=>Math.round(performance.now()-t);
const names={m:'pdf-speed-manager',a:'pdf-speed-absent',b:'pdf-speed-cover',p:'pdf-speed-pupil',other:'pdf-speed-other'},school='synthetic-pdf-speed',date='2026-12-23';
test('authenticated first day-card press before any full PDF or page-image warmup',{timeout:180000},async()=>{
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
  // Off-date synthetic school workload: 35 days x five duties; no civil IDs, files or real accounts.
  const slots=periods.map(p=>({...p,teacher:b.id,waiting:{original:a.id,reference:'synthetic-'+p.period}}));
  await pool.query("INSERT INTO hani_student_days(school,student,day,state) SELECT $1,$2,day,jsonb_build_object('profile',jsonb_build_object('grade',1,'section','A'),'slots',$3::jsonb) FROM (SELECT x::date AS day FROM generate_series('2026-09-01'::date,'2026-10-31'::date,'1 day') x WHERE extract(dow FROM x) BETWEEN 0 AND 4 ORDER BY day LIMIT 35) s ON CONFLICT DO NOTHING",[school,names.p,JSON.stringify(slots)]);
  const whole=await staff.archive(m,scope);
  if(process.env.MODE==='candidate'){
   const one=await staff.archive(m,scope,null,date);
   assert.ok(whole.waiting.length>=175);assert.deepEqual(one.waiting,whole.waiting.filter(x=>x.date===date));
   const proj=d=>d.teachers.flatMap(t=>t.events.filter(e=>e.from<=date&&date<=e.to));assert.deepEqual(proj(one),proj(whole));
   await assert.rejects(()=>staff.archive(m,scope,null,'2027-01-17'));await assert.rejects(()=>staff.archive(a,scope,null,date));
  }
  const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'910',HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'});
  server=serve(records,auth,raw,{academicTerms:terms,staffLedger:staff,studentStore:students,legacyStage:stage,managerIdentity,notificationInbox:require('../server-development/notification-inbox.cjs').open(pool),allowInsecureDevelopment:true});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
  const token=await auth.issue(m.id),teacherToken=await auth.issue(a.id),otherToken=await auth.issue(names.other);
  const headers={Authorization:'Bearer '+token,'x-hani-academic-year':'1448','x-hani-semester':'1'};
  const api='staff-ledger/archive.pdf?'+new URLSearchParams({kind:'day',date,expectedAccount:m.id,sessionRole:'manager',academicYear:'1448',semester:'1'}),url=origin+'/api/signing/'+api;
  const useWebKit=process.env.ENGINE!=='chromium';
  const engine=useWebKit?(safari=await webkit.launch()):(chrome=await chromium.launch({args:['--no-sandbox']}));
  const ctx=await engine.newContext(useWebKit?{...devices['iPad Mini']}:{viewport:{width:1280,height:800}});
  await ctx.addCookies([{name:'hani_session_manager',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);
  const page=await ctx.newPage(), requests=[];page.on('response',r=>{const u=new URL(r.url());if(u.pathname.endsWith('/archive.pdf')||u.pathname.endsWith('/pdf-raster'))requests.push({route:u.pathname.split('/').pop(),status:r.status(),t:performance.now()});});
  await page.goto(origin+'/clean-v5/index.html?role=manager&view=absence-days');const card=page.locator('[data-archive-date="'+date+'"]');await card.waitFor();assert.equal(requests.length,0,'No prewarm of the PDF or page images');
  const reader=page.locator('dialog.pdf-reader'),cache=require('../server-development/private-pdf-cache.cjs');assert.equal(cache.stats().entries,0,'Cold derivative cache');
  const measurements=[];for(let i=0;i<4;i++){const mark=requests.length,start=performance.now();await card.click();const canvas=reader.locator('[data-pdf-page="1"] canvas');await canvas.waitFor();
   const content=await canvas.evaluate(async c=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const rect=c.getBoundingClientRect(),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let dark=0;for(let j=0;j<p.length;j+=64)if(p[j+3]>192&&p[j]<200&&p[j+1]<200&&p[j+2]<200)dark++;return {dark,visible:rect.width>0&&rect.bottom>0&&rect.top<innerHeight};});assert.ok(content.visible&&content.dark>20,JSON.stringify(content));
   measurements.push({mode:i?'repeat':'first',ms:elapsed(start),responses:requests.slice(mark).map(x=>({...x,t:Math.round(x.t-start)}))});await reader.getByRole('button',{name:'رجوع',exact:true}).click();await reader.waitFor({state:'detached'});}
  console.log('ASTRA_COLD_CLICK_FIRST_FRAME',JSON.stringify({baseline:process.env.MODE==='baseline',engine:process.env.ENGINE,dates:36,measurements}));
  await ctx.close();const r=await fetch(url,{headers});assert.equal(r.status,200);assert.equal((await PDFDocument.load(await r.arrayBuffer())).getPageCount(),2);
  for(const t of [teacherToken,otherToken])assert.ok([403,409].includes((await fetch(url,{headers:{...headers,Authorization:'Bearer '+t}})).status));
 }finally{if(chrome)await chrome.close();if(safari)await safari.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});