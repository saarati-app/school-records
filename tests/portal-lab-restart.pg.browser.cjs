'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{chromium}=require('playwright'),{bootstrap}=require('./portal-lab-fixture.cjs');
const {serve}=require('../server-development/sequential-http.cjs'),{attach}=require('../server-development/portal-lab.cjs');
const pass='SyntheticLabFixture2026A!',base='/clean-v5/portal-lab/',slots=['t1','t2','t3','t4','parent','supervisor'];
const role=s=>s.startsWith('t')?'teacher':s;
const api=(s,route)=>base+'pane/'+s+'/api/signing/'+route;
const headers=s=>({'X-Hani-Role':role(s),'X-Hani-Clean-Client':'1','content-type':'application/json'});
const home='[data-view=home]';
test('all six independently authenticated panes survive page reload and actual server restart; no cross-pane or manager replay', {timeout:120000},async()=>{
 const cfg=new URL(process.env.LAB_DATABASE_URL);assert.equal(cfg.pathname,'/hani_portal_lab');assert.equal(cfg.hostname,'127.0.0.1');
 const pool=new Pool({connectionString:cfg.href,max:7});let server,browser;
 const launch=async(f,port=0)=>{server=serve(f.records,f.auth,f.assets,f.options);attach(server,{auth:f.auth,pool,assets:f.assets,allowInsecure:true});await new Promise((r,j)=>{server.once('error',j);server.listen(port,'127.0.0.1',r)});return server.address().port;};
 const close=async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));server=null;}};
 try{
  const f=await bootstrap(pool);const port=await launch(f),url='http://127.0.0.1:'+port;
  browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM,args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:1180,height:820}}),mgr=await ctx.newPage(),lab=await ctx.newPage();
  await mgr.goto(url+'/clean-v5/index.html?role=manager');await mgr.getByLabel('اسم المستخدم').fill('lab-manager');await mgr.getByLabel('كلمة المرور').fill(pass);await mgr.locator('form button[type=submit]').click();await mgr.locator(home).waitFor({timeout:30000});
  await lab.goto(url+base);await lab.getByRole('heading',{name:'مختبر البوابات'}).waitFor();
  for(const s of slots){const account=s==='supervisor'?f.qr.account:s==='parent'?'lab-parent':'lab-teacher-'+s.slice(1),password=s==='supervisor'?f.qr.code:pass;const r=await ctx.request.post(url+api(s,'role-login'),{headers:headers(s),data:{account,password,expectedRole:role(s)}});assert.equal(r.status(),200,await r.text());}
  const assertPanes=async()=>{for(const s of slots){const r=await ctx.request.get(url+api(s,'me'));assert.equal(r.status(),200,s);assert.equal((await r.json()).id,f.roster[s].id,s);}const m=await ctx.request.get(url+'/api/signing/me',{headers:{'X-Hani-Role':'manager'}});assert.equal((await m.json()).id,f.roster.manager.id);};
  await assertPanes();
  const all=await ctx.cookies();for(const s of slots){const c=all.find(x=>x.name==='hani_lab_nonce_'+s);assert.ok(c.httpOnly&&c.sameSite==='Strict'&&c.path===base+'pane/'+s+'/');assert.match(c.value,/^[a-f0-9]{64}$/);assert.ok(c.expires>Date.now()/1000&&c.expires<Date.now()/1000+86405);}
  await lab.reload();await lab.getByRole('button',{name:'جميع البوابات'}).click();for(const s of slots){const frame=lab.locator('[data-slot='+s+'] iframe');await frame.scrollIntoViewIfNeeded();await frame.contentFrame().locator(home).waitFor({timeout:30000});}await assertPanes();
  await close();await launch(f,port);await lab.reload();await lab.getByRole('button',{name:'جميع البوابات'}).click();for(const s of slots){const frame=lab.locator('[data-slot='+s+'] iframe');await frame.scrollIntoViewIfNeeded();await frame.contentFrame().locator(home).waitFor({timeout:30000});}await assertPanes();
  const t1=all.find(c=>c.name==='hani_lab_nonce_t1'),t2=all.find(c=>c.name==='hani_lab_nonce_t2');
  const c2=await browser.newContext();await c2.addCookies([all.find(c=>c.name==='hani_session_manager'),{...t2,value:t1.value}]);assert.equal((await c2.request.get(url+api('t2','me'))).status(),401);await c2.close();
  const c3=await browser.newContext();await c3.addCookies([t1]);assert.equal((await c3.request.get(url+api('t1','me'))).status(),401);await c3.close();
  const c4=await browser.newContext();const newManager=await f.auth.login('lab-manager',pass,true);await c4.addCookies([{...all.find(c=>c.name==='hani_session_manager'),value:newManager},t1]);assert.equal((await c4.request.get(url+api('t1','me'))).status(),401);await c4.close();
  assert.equal((await ctx.request.get(url+api('t2','me'),{headers:{'X-Hani-Expected-Account':f.roster.t1.id}})).status(),409);
  const stop=await ctx.request.post(url+api('t1','role-logout'),{headers:headers('t1'),data:{}});assert.equal(stop.status(),200);assert.equal((await ctx.request.get(url+api('t1','me'))).status(),401);assert.equal((await ctx.request.get(url+api('t2','me'))).status(),200);
  const oldReplay=await browser.newContext();await oldReplay.addCookies([all.find(c=>c.name==='hani_session_manager'),t1]);assert.equal((await oldReplay.request.get(url+api('t1','me'))).status(),401);await oldReplay.close();
  const managerCookie=all.find(c=>c.name==='hani_session_manager').value;
  // An actual expired database session cannot be resurrected by its cookie.
  const crypto=require('node:crypto'),t3=all.find(c=>c.name==='hani_lab_nonce_t3'),bound=crypto.createHmac('sha256',Buffer.from(managerCookie,'hex')).update('hani-portal-lab-v1\0t3\0'+t3.value).digest('hex');
  const expired=await pool.query('UPDATE hani_sign_sessions SET expires=now()-interval \'1 minute\' WHERE token_hash=$1',[crypto.createHash('sha256').update(bound).digest('hex')]);assert.equal(expired.rowCount,1);assert.equal((await ctx.request.get(url+api('t3','me'))).status(),401);assert.equal((await ctx.request.get(url+api('t2','me'))).status(),200);
  await f.auth.supervisorAccess({id:f.roster.manager.id},{account:f.roster.supervisor.id,enabled:false});assert.equal((await ctx.request.get(url+api('supervisor','me'))).status(),401);assert.equal((await ctx.request.get(url+api('t2','me'))).status(),200);
  await f.auth.revoke(managerCookie);assert.equal((await ctx.request.get(url+api('t2','me'))).status(),401);
  console.log('V582_LAB_SIX_PANES_RELOAD_RESTART_COOKIE_SCOPE_REPLAY_REVOKE_PASS');await ctx.close();
 }finally{if(browser)await browser.close();await close();await pool.end();}
});
