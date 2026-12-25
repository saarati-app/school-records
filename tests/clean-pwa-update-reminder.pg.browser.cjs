'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const recordsOpen=require('../server-development/sequential-store.cjs').open,termOpen=require('../server-development/academic-terms.cjs').open,stageOpen=require('../server-development/legacy-stage.cjs').open,studentOpen=require('../server-development/student-store.cjs').open,staffOpen=require('../server-development/staff-ledger.cjs').open;
const notificationOpen=require('../server-development/notification-inbox.cjs').open,pushOpen=require('../server-development/push-notifications.cjs').open;
const ink={version:1,strokes:[{width:.012,points:[[.1,.2],[.5,.6],[.85,.3]]}]};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
test('production-like restricted reminder receipts, foreground teacher update and bounded release retry',{timeout:240000},async()=>{
 const db=new URL(process.env.CLEAN_PWA_UPDATE_DB);assert.equal(db.pathname,'/hani_clean_pwa_update');assert.equal(db.username,'hani_test');assert.ok(['127.0.0.1','localhost'].includes(db.hostname)||(process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres'));
 const root=path.join(__dirname,'..'),pool=new Pool({connectionString:db.href});let appPool,server,browsers=[];
 try{
 for(const f of ['schema.sql','sessions.sql','account-login-name.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql','daily-device.sql','notification-receipts.sql','school-notices.sql','teacher-portfolio.sql','academic-terms.sql','student-day-closure.sql','manager-identity.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
 await pool.query(fs.readFileSync(path.join(root,'drafts/staff-reconciliation/staff-evidence-schema.sql'),'utf8'));
 // Reproduce the exact deployed receipt privilege boundary. Other test tables
 // are disposable and still enforce the actual HTTP role/account/school checks.
 await pool.query("CREATE ROLE hani_pwa_app LOGIN PASSWORD 'isolated_application_test'; GRANT USAGE ON SCHEMA public TO hani_pwa_app; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO hani_pwa_app; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hani_pwa_app; REVOKE ALL ON hani_notification_receipts,hani_staff_account_bindings FROM hani_pwa_app; GRANT SELECT,INSERT,UPDATE(opened_at,completed_at) ON hani_notification_receipts TO hani_pwa_app; GRANT SELECT,INSERT ON hani_staff_account_bindings TO hani_pwa_app");
 const limited=new URL(db);limited.username='hani_pwa_app';limited.password='isolated_application_test';appPool=new Pool({connectionString:limited.href});
 assert.equal((await appPool.query("SELECT has_column_privilege(current_user,'hani_notification_receipts','observed_at','UPDATE') AS forbidden,has_column_privilege(current_user,'hani_notification_receipts','opened_at','UPDATE') AS allowed")).rows[0].forbidden,false);
 assert.equal((await appPool.query("SELECT has_column_privilege(current_user,'hani_notification_receipts','opened_at','UPDATE') AS allowed")).rows[0].allowed,true);
 await assert.rejects(()=>appPool.query('UPDATE hani_notification_receipts SET observed_at=now() WHERE false'),e=>e.code==='42501');
 const ownerAuth=sessions(pool),ownerTerms=termOpen(pool),ownerStage=stageOpen(pool),ownerStudents=studentOpen(pool),ownerStaff=staffOpen(pool,{boundRoster:true});
 const auth=sessions(appPool),terms=termOpen(appPool),stage=stageOpen(appPool),students=studentOpen(appPool),records=recordsOpen(appPool,{paperAttendance:true,paperBoundRoster:true}),staff=staffOpen(appPool,{boundRoster:true}),inbox=notificationOpen(appPool);
 const gen='2'.repeat(40),makeAssets=(n)=>require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:sha('fixture'+n).slice(0,40),HANI_PILOT_RELEASE_NUMBER:String(n),HANI_CLEAN_GENERATION:gen,HANI_PILOT_DEPLOYED_AT:'2028-01-01T00:00:00Z'}),assets=makeAssets(946);
 const pushed=[],transport={generateVAPIDKeys:()=>({publicKey:'synthetic-public',privateKey:'synthetic-private'}),sendNotification:async(s,p)=>pushed.push({endpoint:s.endpoint,...JSON.parse(p)})};
 const push=pushOpen(appPool,{inbox,transport,clean:true});server=serve(records,auth,assets,{cleanCutover:true,cleanGeneration:gen,academicTerms:terms,legacyStage:stage,studentStore:students,staffLedger:staff,paperAttendance:true,loginNames:true,allowInsecureDevelopment:true,notificationInbox:inbox,push});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port,api=origin+'/api/signing';
 const day=new Date(Date.now()+10800000);day.setUTCDate(day.getUTCDate()-1);while(day.getUTCDay()>4)day.setUTCDate(day.getUTCDate()-1);const date=day.toISOString().slice(0,10),from=new Date(+day-30*86400000).toISOString().slice(0,10),to=new Date(+day+30*86400000).toISOString().slice(0,10);
 for(const [engine,opts,key] of [[chromium,{viewport:{width:1280,height:800}},'desktop'],[webkit,{...devices['iPad Mini']},'ipad'],[webkit,{...devices['iPhone 13']},'iphone']]){
  Object.assign(assets,makeAssets(946));
  const browser=await engine.launch();browsers.push(browser);const school='pwa-'+key,m={id:school+'-manager',role:'manager',school},pass='SyntheticFixture218!';
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager')",[m.id,school]);await ownerAuth.provision(m.id,pass);await ownerTerms.save(m,{expectedAccount:m.id,academicYear:'1450',semester:1,from,to,expectedRevision:0,reviewed:true});
  await ownerStage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة تجريبية',director:'مدير تجريبي',year:'١٤٥٠',staff:[{id:'source-1',name:'معلم غائب',roles:['معلم']},{id:'source-2',name:'معلم انتظار',roles:['معلم']}],events:[],meetings:[],duties:[],letters:[],students:[],plans:{},archives:[],late:[],serial:1}});
  const absent=(await ownerStage.bindTeacher(m,{revision:(await ownerStage.read(m)).revision,expectedAccount:m.id,source:'source-1',generate:true,loginName:school+'-absent',password:pass})).target;
  const t={id:(await ownerStage.bindTeacher(m,{revision:(await ownerStage.read(m)).revision,expectedAccount:m.id,source:'source-2',generate:true,loginName:school+'-cover',password:pass})).target,school,role:'teacher'};
  const pupil=school+'-pupil';await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'student')",[pupil,school]);await ownerStudents.profile(m,pupil,'طالب تجريبي',1,'أ');await ownerStudents.timetable(m,1,'أ',new Date(date+'T12:00:00Z').getUTCDay(),from,[{period:1,start:420,end:455,subject:'علوم',teacher:absent}]);
  const evt={key:'ui-absence-'+sha(JSON.stringify(['staff-absence-ui-v1',m.id,absent,date,date])),teacher:absent,kind:'absence',from:date,to:date,note:''};
  const plan=await ownerStaff.waitingPlan(m,{expectedAccount:m.id,createDrafts:true,events:[evt],choices:{}});await ownerStaff.batchAbsence(m,{expectedAccount:m.id,createDrafts:true,events:plan.events,waitingPlan:{fingerprint:plan.fingerprint,choices:{}},ink});
  const waiting=(await pool.query("SELECT id,version,state FROM hani_sign_records WHERE school=$1 AND id LIKE 'waiting-%'",[school])).rows.find(x=>x.state.slots.some(s=>s.role==='teacher'&&s.account===t.id));assert.ok(waiting,'real waiting assignment to teacher');const slot=waiting.state.slots.find(s=>s.account===t.id);
  const token=await ownerAuth.issue(t.id),headers={Authorization:'Bearer '+token,'x-hani-role':'teacher','x-hani-academic-year':'1450','x-hani-semester':'1','x-hani-clean-client':'1','x-hani-clean-generation':gen,'x-hani-notification-state':'1'};
  async function get(endpoint){const r=await fetch(api+'/'+endpoint,{headers});assert.equal(r.status,200,await r.clone().text());return r.json()}
  const summary0=await get('notification-summary');assert.equal(summary0.unfinishedCount,1);assert.equal(summary0.newCount,1);assert.equal(summary0.newKeys.length,1);const initialKey=summary0.newKeys[0];
  const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();const sub={endpoint:'https://web.push.apple.com/test-'+key,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}};
  await push.subscribe(t,{expectedAccount:t.id,subscription:sub});await push.tick();assert.equal(pushed.filter(x=>x.endpoint===sub.endpoint&&x.kind==='inbox').length,1);
  async function login(role,account){const c=await browser.newContext(opts),p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('response',r=>{if(r.url().includes('/api/signing/')&&r.status()>=400)errs.push(r.url().split('/api/signing/')[1]+':'+r.status())});await p.goto(origin+'/clean-v5/index.html?role='+role);await p.locator('input[name=username]').fill(account);await p.locator('input[name=password]').fill(pass);const logged=p.waitForResponse(r=>r.url().endsWith('/role-login')&&r.request().method()==='POST');await p.getByRole('button',{name:'دخول',exact:true}).click();const result=await logged;assert.equal(result.status(),200,await result.text());try{await p.locator('[data-view=home]').waitFor({timeout:15000})}catch(e){throw Error('login '+role+' BODY='+await p.locator('body').innerText()+' ERR='+JSON.stringify(errs)+' '+e.message)}return {c,p}}
  const mp=await login('manager',m.id),tp=await login('teacher',school+'-cover'),p=tp.p,manager=mp.p;
  await p.locator('#bell[data-unread="true"]').waitFor();assert.equal(await p.locator('#bell-count').textContent(),'1');
  await p.locator('#bell').click();const card=p.locator('[data-record-id="'+waiting.id+'"]');await card.waitFor();
  const opened=p.waitForResponse(r=>r.url().endsWith('/notification-opened')&&r.request().method()==='POST');await card.locator('.clean-task-open').click();assert.equal((await opened).status(),200);
  await p.locator('[data-route=home]').click();await p.locator('[data-view=home]').waitFor();await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await p.locator('#bell[data-unread="false"]').waitFor({timeout:22000});
  const receipt=(await pool.query('SELECT notification_id,observed_at,opened_at FROM hani_notification_receipts WHERE account=$1',[t.id])).rows[0];assert.ok(receipt.opened_at);
  await manager.locator('[data-manager-work=outgoing]').click();const outgoing=manager.locator('[data-record-id="'+waiting.id+'"]');await outgoing.waitFor();
  const reminded=manager.waitForResponse(r=>r.url().endsWith('/staff-ledger/remind')&&r.request().method()==='POST');await outgoing.getByRole('button',{name:'تذكير',exact:true}).click();const rr=await reminded,rrBody=await rr.json();assert.equal(rr.status(),200,JSON.stringify(rrBody));assert.equal(rrBody.duplicate,false);
  // Foreground app's normal poll must show new cue without user refresh, even
  // though this stable task remains one unfinished record.
  await p.locator('#bell[data-unread="true"]').waitFor({timeout:22000});await p.locator('#notice').filter({hasText:'لديك إشعار أو تذكير جديد في الجرس.'}).waitFor();assert.equal(await p.locator('#bell-count').textContent(),'1');
  const summary=await get('notification-summary');assert.equal(summary.unfinishedCount,1);assert.equal(summary.newCount,1);assert.notEqual(summary.newKeys[0],initialKey);const reopened=(await pool.query('SELECT notification_id,observed_at,opened_at FROM hani_notification_receipts WHERE account=$1',[t.id])).rows;assert.equal(reopened.length,1);assert.equal(reopened[0].notification_id,receipt.notification_id);assert.equal(+reopened[0].observed_at,+receipt.observed_at);assert.equal(reopened[0].opened_at,null);
  await push.tick();assert.equal(pushed.filter(x=>x.endpoint===sub.endpoint&&x.kind==='inbox').length,2);
  const dup=await staff.remind(m,{expectedAccount:m.id,record:waiting.id,version:waiting.version,slot:slot.id});assert.equal(dup.duplicate,true);await push.tick();assert.equal(pushed.filter(x=>x.endpoint===sub.endpoint&&x.kind==='inbox').length,2);
  // Let the cooldown elapsed in this disposable fixture only. A genuine
  // new reminder while the receipt is already unread changes its newKey,
  // creates no additional task or receipt, and pushes once more.
  await pool.query("UPDATE hani_sign_audit SET at=now()-interval '2 minutes' WHERE school=$1 AND record=$2 AND action=$3",[school,waiting.id,'remind:'+slot.id]);
  const secondReminder=await staff.remind(m,{expectedAccount:m.id,record:waiting.id,version:waiting.version,slot:slot.id});assert.equal(secondReminder.duplicate,false);const secondSummary=await get('notification-summary');assert.equal(secondSummary.unfinishedCount,1);assert.equal(secondSummary.newCount,1);assert.notEqual(secondSummary.newKeys[0],summary.newKeys[0]);assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_notification_receipts WHERE account=$1',[t.id])).rows[0].n,1);await push.tick();assert.equal(pushed.filter(x=>x.endpoint===sub.endpoint&&x.kind==='inbox').length,3);
  console.log('CLEAN_REPEAT_WHILE_UNREAD_COOLDOWN_STABLE_TASK_PASS',key);
  console.log('CLEAN_RESTRICTED_RECEIPTS_REAL_REMINDER_FOREGROUND_AND_PUSH_CUE_PASS',key);
  // Preserve a signed-in teacher and a draft during discovery of a new release.
  await p.locator('#bell').click();await p.locator('[data-record-id="'+waiting.id+'"]').locator('.clean-task-open').click();const pad=p.locator('canvas.clean-task-ink');await pad.waitFor();const box=await pad.boundingBox();await p.mouse.move(box.x+20,box.y+20);await p.mouse.down();await p.mouse.move(box.x+100,box.y+65);await p.mouse.up();await p.locator('.clean-task-ink-hint[hidden]').waitFor({state:'attached'});
  Object.assign(assets,makeAssets(949));await p.locator('#refresh').click();await p.locator('#release-label').filter({hasText:'تحديث متاح V5.949'}).waitFor();assert.equal(await p.locator('html').getAttribute('data-release-number'),'946');assert.equal(await pad.count(),1);
  p.once('dialog',d=>d.accept());await p.locator('[data-route=home]').click();await p.locator('html[data-release-number="949"]').waitFor({timeout:25000});await p.locator('[data-view=home]').waitFor();assert.equal(await p.locator('input[name=username]').count(),0);
  // Simulate a slow read on home exactly as a PWA foreground/manual check. A
  // harmless GET must no longer block a verified release change.
  let held=false,releaseRead,seenRead;const seen=new Promise(r=>seenRead=r),hold=new Promise(r=>releaseRead=r);
  await p.route('**/api/signing/notification-summary',async route=>{if(!held){held=true;seenRead();await hold;try{await route.continue()}catch{}}else await route.continue()});
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await Promise.race([seen,new Promise((_,reject)=>setTimeout(()=>reject(Error('poll did not begin')),18000))]);
  Object.assign(assets,makeAssets(950));await p.locator('#refresh').click();await p.locator('html[data-release-number="950"]').waitFor({timeout:12000});releaseRead();await p.unroute('**/api/signing/notification-summary');await p.locator('[data-view=home]').waitFor();
  const marker=await p.evaluate(()=>window.fixtureSameDocument='same-document');await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await p.locator('#refresh').click();await p.waitForTimeout(1200);assert.equal(await p.evaluate(()=>window.fixtureSameDocument),marker);assert.equal(await p.locator('html').getAttribute('data-release-number'),'950');
  console.log('CLEAN_SAFE_RELEASE_HOME_READ_DIRTY_FOREGROUND_NO_RELOAD_LOOP_PASS',key);
  if(key==='desktop'){
   let navs=0;p.on('request',r=>{if(r.isNavigationRequest()&&r.frame()===p.mainFrame())navs++});
   // Manifest newer than an intermediary still serving the previous shell.
   assets['/clean-v5/release.json']=makeAssets(951)['/clean-v5/release.json'];await p.locator('#refresh').click();await p.waitForTimeout(22000);assert.equal(await p.locator('html').getAttribute('data-release-number'),'950');assert.ok(navs>=1&&navs<=2,'strictly bounded stale-index reloads: '+navs);
   await p.locator('#release-label').filter({hasText:'اضغط التحديث لإعادة المحاولة'}).waitFor({timeout:15000});Object.assign(assets,makeAssets(951));await p.locator('#refresh').click();await p.locator('html[data-release-number="951"]').waitFor({timeout:20000});await p.locator('[data-view=home]').waitFor();console.log('CLEAN_STALE_INDEX_RETRY_BOUNDED_AND_SESSION_RETAINED_PASS');
  }
  await tp.c.close();await mp.c.close();await browser.close();browsers.pop();
 }
 }finally{for(const b of browsers)await b.close().catch(()=>{});if(server)await new Promise(r=>server.close(r));await appPool?.end();await pool.end()}
});
test('worker keeps one stable role notification tag but requests repeat push alert',async()=>{const handlers={},shown=[],self={location:{origin:'https://fixture.invalid'},addEventListener:(k,f)=>handlers[k]=f,registration:{showNotification:async(title,opts)=>shown.push({title,opts})}};require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../clean-v5/worker.js'),'utf8'),{self,URL});for(let i=0;i<2;i++){let pending;handlers.push({data:{json:()=>({role:'teacher',kind:'inbox'})},waitUntil:p=>pending=p});await pending;}assert.equal(shown.length,2);assert.equal(shown[0].opts.tag,shown[1].opts.tag);assert.equal(shown[1].opts.renotify,true);assert.equal(shown[1].opts.data.role,'teacher');console.log('CLEAN_WORKER_REPEAT_STABLE_NOTIF_TAG_PASS')});
