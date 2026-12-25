'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg'),{randomUUID}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {webkit,chromium,devices}=require('playwright');
const {open:ledgerOpen}=require('../server-development/staff-ledger.cjs');
const {open:studentOpen}=require('../server-development/student-store.cjs');
const {open:stageOpen}=require('../server-development/legacy-stage.cjs');
const {open:recordOpen}=require('../server-development/sequential-store.cjs');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const fixtureDay='2027-02-07'; // Sunday
const project=path.resolve(__dirname,'..');
const engine=process.env.HANI_TEST_BROWSER==='chromium'?chromium:webkit;

test('manager daily page publishes two signed absence requests to actual teacher inbox and cumulative ledger', {timeout:90000}, async()=>{
 const db=new URL(process.env.HANI_TEST_DB);
 assert.ok((['localhost','127.0.0.1'].includes(db.hostname)||(process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres'))&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),school='ui-staff-'+randomUUID();
 const m=school+'-m', t1=school+'-t1',t2=school+'-t2',cover=school+'-cover',foreign=school+'-foreign',s1=school+'-s1',s2=school+'-s2';
 let browser,server,runtime;
 try{
  for(const [id,role,scope] of [[m,'manager',school],[t1,'teacher',school],[t2,'teacher',school],[cover,'teacher',school],[foreign,'teacher',school+'-other'],[s1,'student',school],[s2,'student',school]])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,scope,role]);
  await pool.query("CREATE ROLE hani_daily_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'synthetic_role_fixture'");
  await pool.query("GRANT USAGE ON SCHEMA public TO hani_daily_runtime; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hani_daily_runtime; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hani_daily_runtime; REVOKE UPDATE, DELETE ON hani_staff_account_bindings FROM hani_daily_runtime");
  const runUrl=new URL(db.href);runUrl.username='hani_daily_runtime';runUrl.password='synthetic_role_fixture';runtime=new Pool({connectionString:runUrl.href});
  assert.equal((await runtime.query("SELECT has_table_privilege(current_user,'hani_staff_account_bindings','UPDATE') AS allowed")).rows[0].allowed,false);
  const stage=stageOpen(runtime),staff=ledgerOpen(runtime,{boundRoster:true}), student=studentOpen(runtime),record=recordOpen(runtime),auth=sessions(runtime);
  const roster=[{id:'source-t1',name:'معلم أول',roles:['معلم']},{id:'source-t2',name:'معلم ثان',roles:['معلم']},{id:'source-cover',name:'معلم انتظار',roles:['معلم']}];
  await stage.write({id:m},{revision:0,expectedAccount:m,payload:{schema:1,school:'مدرسة اصطناعية',director:'مدير المدرسة',year:'١٤٤٨',staff:roster,events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
  for(const [i,account] of [t1,t2,cover].entries())await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,roster[i].id,account,m]);
  const assets=require('../server-development/start.cjs').assets();
  server=serve(record,auth,assets,{legacyStage:stage,staffLedger:staff,studentStore:student,notificationInbox:require('../server-development/notification-inbox.cjs').open(runtime),allowInsecureDevelopment:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const tokens=new Map();for(const id of [m,t1,t2,cover,foreign])tokens.set(id,await auth.issue(id));
  const req=async(account,route,body)=>fetch(url+'/api/signing/'+route,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+tokens.get(account),'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  await student.profile({id:m},s1,'Synthetic student one',1,'أ');
  await student.profile({id:m},s2,'Synthetic student two',2,'أ');
  for(const [grade,teacher] of [[1,t1],[2,t2]])await student.timetable({id:m},grade,'أ',0,'2027-02-01',[{period:1,start:420,end:465,subject:'Synthetic',teacher}]);
  browser=await engine.launch();
  const manager=await browser.newPage({...devices['iPhone 13']});
  await manager.context().addCookies([{name:'hani_session',value:tokens.get(m),url}]);
  await manager.addInitScript(()=>{window.confirm=()=>true;});
  await manager.goto(url+'/hani-staff-ledger.html?daily=1&v5=1&date='+fixtureDay);
  await manager.locator('#staffArchiveNew').click();await manager.locator('#batchTeachers input[value="'+t1+'"]').waitFor();
  await manager.locator('#batchTeachers input[value="'+t1+'"]').check();
  await manager.locator('#batchTeachers input[value="'+t2+'"]').check();await manager.locator('#waitingPlanRows select').nth(1).waitFor({timeout:25000});
  async function checkPad(page){
   const pad=page.locator('#batchInk');await pad.scrollIntoViewIfNeeded();
   const d=await pad.evaluate(el=>{const b=el.getBoundingClientRect();return {width:b.width,height:b.height,left:b.left,right:b.right,viewport:document.documentElement.clientWidth,touch:getComputedStyle(el).touchAction,tag:el.dataset.haniSignaturePad}});
   assert.ok(d.width>=220&&d.height>=259&&d.left>=-1&&d.right<=d.viewport+1,JSON.stringify(d));
   assert.equal(d.touch,'none');assert.equal(d.tag,'1');
   return pad;
  }
  const second=await browser.newPage(process.env.HANI_TEST_BROWSER==='chromium'?{viewport:{width:1280,height:800}}:{viewport:{width:1180,height:820},isMobile:true,hasTouch:true});
  await second.context().addCookies([{name:'hani_session',value:tokens.get(m),url}]);await second.goto(url+'/hani-staff-ledger.html?daily=1&v5=1&date='+fixtureDay);await second.locator('#staffArchiveNew').click();await second.locator('#batchTeachers input[value="'+t1+'"]').waitFor();await checkPad(second);await second.close();
  const canvas=await checkPad(manager);
  const beforeStrokeScroll=await manager.evaluate(()=>scrollY);
  const bounds=await canvas.boundingBox();assert.ok(bounds);
  await manager.mouse.move(bounds.x+bounds.width*.2,bounds.y+bounds.height*.3);await manager.mouse.down();
  await manager.mouse.move(bounds.x+bounds.width*.6,bounds.y+bounds.height*.6,{steps:8});await manager.mouse.up();assert.equal(await manager.evaluate(()=>scrollY),beforeStrokeScroll);
  await manager.locator('#batchSave').click();
  await manager.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('إرسال 2 إفادات'));
  const log1=await staff.list({id:m},t1,fixtureDay,fixtureDay), log2=await staff.list({id:m},t2,fixtureDay,fixtureDay);
  assert.equal(log1.events.length,1);assert.equal(log2.events.length,1);
  const r1=log1.events[0].draft.id,r2=log2.events[0].draft.id;
  for(const [teacher,id,other] of [[t1,r1,r2],[t2,r2,r1]]){
    const state=await record.read({id:m},id);assert.equal(state.slots[0].signedBy,m);
    assert.deepEqual(state.accountability,{schema:1,approvalContract:'classified-signature-v2',teacher,teacherName:teacher===t1?roster[0].name:roster[1].name,from:fixtureDay,to:fixtureDay});
    const inbox=await (await req(teacher,'notification-inbox')).json();
    assert.ok(inbox.items.some(x=>x.id===id&&x.kind==='signature-request'));
    assert.ok(!inbox.items.some(x=>x.id===other));
  }
  assert.equal(await manager.locator('#batchReceipts a').count(),2);
  assert.equal(await manager.locator('#batchTeachers input:checked').count(),0);
  const waiting=await student.waitingReport({id:m},fixtureDay);
  const rows=Array.isArray(waiting)?waiting:waiting.jobs??waiting.rows;
  assert.ok(Array.isArray(rows)&&rows.length===2,'two distinct class waiting rows');
  assert.ok(rows.every(w=>![t1,t2].includes(w.cover)),'no absent teacher is assigned to coverage');
  assert.equal(new Set(rows.map(w=>w.cover)).size,2,'no simultaneous cover conflict');
  for(const teacher of [t1,t2]){
   const log=await staff.list({id:m},teacher,fixtureDay,fixtureDay);
   assert.equal(log.events.length,1);assert.equal(log.waiting.length,1);assert.equal(log.events[0].draft.total,2);
  }
  assert.equal((await req(t1,'staff-ledger?teacher='+encodeURIComponent(t2)+'&from='+fixtureDay+'&to='+fixtureDay)).status,403);
  // Actual teacher portal, not a mocked renderer or UI: optional text is retained, ink
  // is sent with that actor's session and the manager sees the saved response.
  const teacher=await browser.newPage({...devices['iPhone 13']});
  await teacher.goto(url+'/hani-sequential-ui.html');
  await teacher.locator('#token').fill(tokens.get(t1));
  await teacher.locator('#record').fill(r1);await teacher.locator('#open').click();
  await teacher.locator('#accountability-reply').waitFor({state:'visible'});await teacher.locator('#source-preview[data-pdf-thumbnail=actual] img').waitFor({timeout:30000});
  assert.equal(await teacher.locator('[data-record="'+r2+'"]').count(),0);
  await teacher.locator('#accountability-reply').fill('Synthetic teacher explanation');
  const pad=teacher.locator('#pad');await pad.evaluate(c=>c.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));await teacher.waitForFunction(()=>{const c=document.querySelector('#pad'),r=c.getBoundingClientRect();return document.elementFromPoint(r.x+r.width*.35,r.y+r.height*.4)===c&&document.elementFromPoint(r.x+r.width*.65,r.y+r.height*.6)===c});const b=await pad.boundingBox();assert.ok(b);
  await teacher.mouse.move(b.x+b.width*.35,b.y+b.height*.4);await teacher.mouse.down();
  await teacher.mouse.move(b.x+b.width*.65,b.y+b.height*.6,{steps:8});await teacher.mouse.up();assert.ok(await pad.evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)),'actual visible canvas has ink before submit');
  const signing=teacher.waitForResponse(r=>r.url().endsWith('/records/'+r1+'/sign')&&r.request().method()==='POST');await teacher.locator('#sign').click();let signedResponse;try{signedResponse=await signing}catch(e){throw Error(e.message+' teacher status '+await teacher.locator('#status').textContent()+' canvas '+JSON.stringify(await pad.evaluate(c=>({rect:c.getBoundingClientRect().toJSON(),size:[c.width,c.height],ink:c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)}))))}assert.equal(signedResponse.status(),200,await signedResponse.text());
  const signed=await record.read({id:m},r1);assert.equal(signed.accountability.reply,'Synthetic teacher explanation');assert.equal(signed.slots[1].signedBy,t1);
  const managerInbox=await (await req(m,'notification-inbox')).json();
  assert.ok(managerInbox.items.some(x=>x.id===r1&&x.kind==='signature-approval'));
  const noDecision=await req(m,'records/'+r1+'/approve',{version:signed.version});assert.equal(noDecision.status,400);
  const approved=await req(m,'records/'+r1+'/approve',{version:signed.version,decision:{accepted:true,classification:'إجازة مرضية',ink:{version:1,strokes:[{width:.025,points:[[.1,.7],[.8,.2]]}]}}});
  assert.equal(approved.status,200);const final=await approved.json();assert.ok(final.approval);
  assert.equal(final.accountability.decision,'قبول العذر — إجازة مرضية');
  const pdf=await req(m,'records/'+r1+'/pdf?version='+final.version);assert.equal(pdf.status,200);assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
  assert.equal((await req(foreign,'records/'+r1+'/pdf?version='+final.version)).status,404);
  const ledger=await staff.list({id:m},t1,fixtureDay,fixtureDay);
  assert.equal(ledger.events[0].draft.id,r1);assert.equal(ledger.events[0].draft.approved,true);
  await manager.goto(url+'/hani-staff-ledger.html?portal=1&v5=1&view=ledger&date='+fixtureDay);
  await manager.locator('#teacher').selectOption(t1);
  await manager.locator('#load').click();
  await manager.waitForFunction(id=>[...document.querySelectorAll('#rows a')].some(a=>a.href.includes(encodeURIComponent(id))),r1);
  assert.ok((await manager.locator('#rows').textContent()).includes('معتمدة'));
  const before=(await pool.query('SELECT count(*)::int AS n FROM hani_sign_records WHERE school=$1',[school])).rows[0].n;
  await manager.locator('#dayLedgerLink').click();
  await manager.waitForFunction(()=>document.querySelector('#dayLedgerTitle')?.hidden===false);
  const canonicalLogs=await Promise.all([t1,t2].map(id=>staff.list({id:m},id,fixtureDay,fixtureDay)));
  const expectedByTeacher=new Map([t1,t2].map((id,i)=>{
   const log=canonicalLogs[i];assert.equal(log.events.length,1);assert.equal(log.waiting.length,1);
   assert.equal(log.waiting[0].original,id);assert.ok(log.waiting[0].draft?.id,'published waiting has canonical document');
   return [id,{absence:log.events[0].draft.id,waiting:log.waiting[0].draft.id}];
  }));
  assert.deepEqual([...expectedByTeacher.values()].map(x=>x.absence),[r1,r2]);
  const allExpected=[...expectedByTeacher.values()].flatMap(x=>[x.absence,x.waiting]);
  assert.equal(new Set(allExpected).size,4,'two distinct accountabilities and two distinct waiting originals');
  const recordIds=links=>links.map(a=>new URL(a.href).searchParams.get('record'));
  await manager.waitForFunction(expected=>{const ids=[...document.querySelectorAll('#rows a')].map(a=>new URL(a.href).searchParams.get('record')).sort();return ids.length===expected.length&&ids.every((id,i)=>id===expected[i]);},[...allExpected].sort());
  assert.equal(await manager.locator('#rows a').count(),4);
  assert.deepEqual((await manager.locator('#rows a').evaluateAll(recordIds)).sort(),allExpected.sort());
  assert.equal(await manager.locator('#rows [data-teacher]').count(),2,'each absent teacher is grouped once');
  const metrics=await manager.locator('#rows').evaluate(g=>({columns:getComputedStyle(g).gridTemplateColumns.split(' ').length,scroll:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth,cards:[...g.querySelectorAll('[data-teacher]')].map(c=>({width:c.offsetWidth,height:c.offsetHeight,shadow:getComputedStyle(c).boxShadow}))}));
  assert.ok(metrics.columns===1||metrics.columns===2,JSON.stringify(metrics));assert.ok(metrics.scroll<=metrics.viewport+2,JSON.stringify(metrics));assert.ok(metrics.cards.every(c=>c.width>=200&&c.shadow!=='none'),JSON.stringify(metrics));assert.ok(Math.abs(metrics.cards[0].width-metrics.cards[1].width)<=2,JSON.stringify(metrics));
  for(const [id,expected] of expectedByTeacher){
   const group=manager.locator('#rows [data-teacher="'+id+'"]');
   assert.equal(await group.count(),1);
   assert.deepEqual(await group.locator(':scope > a').evaluateAll(recordIds),[expected.absence]);
   assert.equal(await group.locator('.day-teacher-waiting > p').count(),1,'each waiting slot is grouped under its own absent teacher');
   assert.deepEqual(await group.locator('.day-teacher-waiting a').evaluateAll(recordIds),[expected.waiting]);
  }
  assert.equal(await manager.locator('#rows .day-teacher-waiting > p').count(),2,'same canonical waiting slots displayed once');
  assert.equal(await manager.locator('#teacherLabel').isVisible(),false);
  assert.equal(await manager.locator('#toLabel').isVisible(),false);
  assert.ok((await manager.locator('#dayLedgerTitle').textContent()).includes('هـ'));
  await manager.locator('#from').fill('2027-02-08');
  await manager.locator('#from').dispatchEvent('change');
  assert.ok((await manager.locator('#teacherLedgerLink').getAttribute('href')).includes('date=2027-02-08'));
  await manager.locator('#load').click();
  await manager.waitForFunction(()=>document.querySelector('#rows').textContent.includes('لا توجد وقائع غياب'));
  assert.equal(await manager.locator('#rows [data-teacher]').count(),0);
  await manager.locator('#from').fill(fixtureDay);
  await manager.locator('#load').click();
  await manager.waitForFunction(()=>document.querySelectorAll('#rows [data-teacher]').length===2);
  assert.ok((await manager.locator('#teacherLedgerLink').getAttribute('href')).includes('date='+fixtureDay));
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_sign_records WHERE school=$1',[school])).rows[0].n,before,'changing dates/viewing never creates a new canonical file');

  console.log('V5_ACTUAL_ABSENCE_SIGNATURE_COMFORTABLE_NO_SCROLL_PASS');
  console.log('V5_STAFF_DAY_CANONICAL_RECORDS_WAITING_NO_DUPLICATE_PASS_'+(process.env.HANI_TEST_BROWSER||'webkit'));
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));if(runtime)await runtime.end();await pool.end();}
});
