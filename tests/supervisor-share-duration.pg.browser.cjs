'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium}=require('playwright');
const root=path.join(__dirname,'..'),src=(f)=>fs.readFileSync(path.join(root,'server-development',f),'utf8'),{serve,sessions}=require('../server-development/sequential-http.cjs');
test('exact old cause and new real manager UI, duration and server expiry/revocation',{timeout:120000},async()=>{
 const dsn=new URL(process.env.HANI_SUPERVISOR_TEST_DB);assert.equal(dsn.protocol,'postgresql:');assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.pathname,'/hani_supervisor_share_recovery');assert.equal(dsn.username,'hani_test');const pool=new Pool({connectionString:dsn.href});let server,browser;
 const m={id:'fixture-manager',school:'synthetic-school'},other={id:'fixture-foreign-manager',school:'synthetic-foreign'},named='fixture-personal-supervisor',password='SyntheticReport-test-2026';
 const baseline=process.env.HANI_SUPERVISOR_BASELINE;assert.ok(baseline&&path.isAbsolute(baseline));
 try{
 assert.equal((await pool.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='public'")).rows[0].n,0);
 for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','academic-terms.sql','account-login-name.sql','student-schema.sql','staff-account-binding.sql','student-period-workflow.sql','student-period-replay.sql','student-day-closure.sql','notification-receipts.sql'])await pool.query(src(f));
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager'),($3,$4,'manager'),($5,$2,'supervisor'),('fixture-teacher',$2,'teacher')",[m.id,m.school,other.id,other.school,named]);
 const oldAuth=require(path.join(baseline,'server-development/sequential-http.cjs')).sessions(pool),oldAccounts=require(path.join(baseline,'server-development/account-admin.cjs')).open(pool);
 await oldAuth.provision(m.id,password);await oldAuth.provision(other.id,password);await oldAuth.provision(named,password);await oldAuth.provision('fixture-teacher',password);
 const old1=await oldAccounts.change(m,{action:'shared-supervisor',expectedManager:m.id,enabled:true}),oldSession=await oldAuth.login(old1.account,old1.code,true);
 const m1=await oldAuth.login(m.id,password,true),m2=await oldAuth.login(m.id,password,true);await oldAuth.revoke(m1);assert.equal((await oldAuth.verify(oldSession)).id,old1.account);assert.equal((await oldAuth.verify(m2)).id,m.id);
 const old2=await oldAccounts.change(m,{action:'shared-supervisor',expectedManager:m.id,enabled:true});await assert.rejects(oldAuth.verify(oldSession),{status:401});await assert.rejects(oldAuth.login(old1.account,old1.code,true),{status:401});const old2Session=await oldAuth.login(old2.account,old2.code,true);
 console.log('BASELINE_REPRO: manager re-login kept independent QR session; explicit QR rotation revoked old code/session. Previous credential had no expiry metadata; only session 24h.');
 // Named supervisor old generation intentionally deleted credentials; reprovision for migration scope.
 await oldAuth.provision(named,password);const namedSession=await oldAuth.login(named,password,true);
 const before=(await pool.query("SELECT account,salt,secret_hash FROM hani_sign_credentials ORDER BY account")).rows;
 await pool.query(src('supervisor-share-duration.sql'));assert.deepEqual((await pool.query("SELECT account,salt,secret_hash FROM hani_sign_credentials ORDER BY account")).rows,before);
 const auth=sessions(pool),accounts=require('../server-development/account-admin.cjs').open(pool),records=require('../server-development/sequential-store.cjs').open(pool),terms=require('../server-development/academic-terms.cjs').open(pool),stage=require('../server-development/legacy-stage.cjs').open(pool);
 assert.equal((await auth.sharedSupervisorStatus(m)).duration,'legacy');assert.equal((await auth.sharedSupervisorStatus(m)).legacy,true);assert.equal((await auth.verify(await auth.login(old2.account,old2.code,true))).id,old2.account);assert.equal((await auth.verify(old2Session)).id,old2.account);
 await terms.save(m,{expectedAccount:m.id,academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07',reviewed:true,expectedRevision:0});await stage.write(m,{expectedAccount:m.id,revision:0,payload:{schema:1,school:'مدرسة تجريبية',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[],students:[],events:[],letters:[],meetings:[],duties:[]}});
 const raw=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'a455e8c9c7cd0d064309be51b445571877260934',HANI_PILOT_RELEASE_NUMBER:'568',HANI_PILOT_DEPLOYED_AT:'2026-12-29T00:00:00Z'});
 server=serve(records,auth,raw,{accountAdmin:accounts,legacyStage:stage,academicTerms:terms,loginNames:true,ownerDashboard:{allowed:async()=>true},allowInsecureDevelopment:true});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.HANI_TEST_CHROMIUM,args:['--no-sandbox']});
 const mc=await browser.newContext(),sc=await browser.newContext(),s2=await browser.newContext(),manager=await mc.newPage(),supervisor=await sc.newPage(),supervisor2=await s2.newPage();manager.on('dialog',d=>d.accept());
 const route='/clean-v5/index.html?role=manager';await manager.goto(origin+route);await manager.locator('[name=username]').fill(m.id);await manager.locator('[name=password]').fill(password);await manager.getByRole('button',{name:'دخول',exact:true}).click();await manager.locator('[data-view=home]').waitFor();
 async function status(c){const res=await c.request.get(origin+'/api/signing/supervisor-access?shared=1',{headers:{'x-hani-role':'manager'}});assert.equal(res.status(),200);return res.json();}
 async function settings(){await manager.goto(origin+route+'&view=settings-supervisor');await manager.locator('[data-supervisor-status]').waitFor();}
 await settings();await manager.waitForFunction(()=>document.querySelector('[data-supervisor-status]')?.textContent.includes('الرابط مفعّل'));
 const picker=manager.getByLabel('مدة صلاحية رابط المشرف',{exact:true}),issue=manager.getByRole('button',{name:'تفعيل بوابة المشرف وإنشاء رمز QR',exact:true}),link=manager.getByLabel('رابط خاص بالمشرف',{exact:true});
 assert.deepEqual(await picker.locator('option').evaluateAll(xs=>xs.map(x=>x.value)),['1h','2h','3h','24h','manual']);assert.equal(await picker.inputValue(),'1h');
 for(const [v,h] of [['1h',1],['2h',2],['3h',3],['24h',24]]){await picker.selectOption(v);await issue.click();await link.waitFor({state:'visible'});const s=await status(mc);assert.equal(s.duration,v);assert.equal(Date.parse(s.expiresAt)-Date.parse(s.issuedAt),h*3600000);assert.equal('code' in s,false);}
 await picker.selectOption('1h');await issue.click();await link.waitFor({state:'visible'});const qr=await link.inputValue();assert.match(qr,/#supervisor=/);
 await supervisor.goto(qr);await supervisor.locator('[data-view=home]').waitFor();await supervisor2.goto(qr);await supervisor2.locator('[data-view=home]').waitFor();assert.equal(await supervisor.evaluate(()=>location.hash),'');
 const qrActor=old2.account;
 const response=await mc.request.post(origin+'/api/signing/role-login',{headers:{'x-hani-role':'manager','content-type':'application/json'},data:{account:m.id,password,expectedRole:'manager'}});assert.equal(response.status(),200);
 for(const c of [sc,s2]){const x=await c.request.get(origin+'/api/signing/me',{headers:{'x-hani-role':'supervisor'}});assert.equal(x.status(),200);assert.equal((await x.json()).id,qrActor);}
 await manager.reload();await manager.locator('[data-supervisor-status]').waitFor();assert.match(await manager.locator('[data-supervisor-status]').innerText(),/مفعّل/);assert.equal(await link.isVisible(),false);
 assert.equal((await status(mc)).duration,'1h');
 // The existing same-school scope and read-only permission are unchanged.
 const write=await sc.request.post(origin+'/api/signing/account-admin',{headers:{'x-hani-role':'supervisor'},data:{action:'shared-supervisor',expectedManager:qrActor,enabled:false}});assert.equal(write.status(),403);
 const otherAuth=await auth.login(other.id,password,true);const cross=await fetch(origin+'/api/signing/supervisor-access',{method:'POST',headers:{authorization:'Bearer '+otherAuth,'content-type':'application/json'},body:JSON.stringify({account:qrActor,enabled:false})});assert.equal(cross.status,403);
 // Advance fixture time by changing paired timestamps; session must not remain live.
 await pool.query("UPDATE hani_sign_credentials SET shared_issued_at=now()-interval '2 hours',shared_expires_at=now()-interval '1 hour' WHERE account=$1",[qrActor]);
 for(const c of [sc,s2])assert.equal((await c.request.get(origin+'/api/signing/me',{headers:{'x-hani-role':'supervisor'}})).status(),401);
 const code=new URLSearchParams(new URL(qr).hash.slice(1)).get('code');await assert.rejects(auth.login(qrActor,code,true),{status:401});assert.equal((await status(mc)).state,'expired');
 await manager.reload();await manager.getByText('انتهت صلاحية الرابط',{exact:true}).waitFor();await picker.selectOption('manual');await manager.getByText(/تنبيه: هذا الرابط يبقى صالحًا/).waitFor();
 await assert.rejects(accounts.change(m,{action:'shared-supervisor-duration',expectedManager:m.id,enabled:true,duration:'manual'}),{status:400});
 await issue.click();await link.waitFor({state:'visible'});const permanent=await link.inputValue();assert.equal((await status(mc)).duration,'manual');assert.equal((await status(mc)).expiresAt,null);
 await supervisor.goto(permanent);await supervisor.locator('[data-view=home]').waitFor();await pool.query("UPDATE hani_sign_credentials SET shared_issued_at=now()-interval '30 days' WHERE account=$1",[qrActor]);assert.equal((await sc.request.get(origin+'/api/signing/me',{headers:{'x-hani-role':'supervisor'}})).status(),200);
 await manager.getByRole('button',{name:'إغلاق بوابة المشرف',exact:true}).click();await manager.getByText('بوابة المشرف مغلقة',{exact:true}).waitFor();assert.equal((await status(mc)).state,'closed');assert.equal((await sc.request.get(origin+'/api/signing/me',{headers:{'x-hani-role':'supervisor'}})).status(),401);const last=new URLSearchParams(new URL(permanent).hash.slice(1)).get('code');await assert.rejects(auth.login(qrActor,last,true),{status:401});assert.equal((await auth.verify(namedSession)).id,named);
 const historic=await accounts.change(m,{action:'shared-supervisor',expectedManager:m.id,enabled:true});assert.equal(historic.duration,'1h');await assert.rejects(auth.verify(namedSession),{status:401});assert.equal((await auth.verify(await auth.login(historic.account,historic.code,true))).id,qrActor);
 console.log('SUPERVISOR_QR_SYNTHETIC_REAL_APP_UI_DURATIONS_MANAGER_RELOGIN_TWO_INDEPENDENT_CONTEXTS_EXPIRY_REVOKE_ROLE_SCOPE_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end();}
});
