'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium}=require('playwright'),{bootstrap}=require('./portal-lab-fixture.cjs');
const {serve}=require('../server-development/sequential-http.cjs'),{attach}=require('../server-development/portal-lab.cjs');
const pass='SyntheticLabFixture2026A!',base='/clean-v5/portal-lab/',slots=['t1','t2','t3','t4','parent','supervisor'];
const role=s=>s.startsWith('t')?'teacher':s;
const api=(s,route)=>base+'pane/'+s+'/api/signing/'+route;
const headers=s=>({'X-Hani-Role':role(s),'X-Hani-Clean-Client':'1','content-type':'application/json'});
const home='[data-view=home]';
test('portal lab pane-local Back does not traverse another pane', {timeout:120000},async()=>{
 const cfg=new URL(process.env.LAB_DATABASE_URL);assert.equal(cfg.pathname,'/hani_portal_lab');assert.equal(cfg.hostname,'127.0.0.1');
 const pool=new Pool({connectionString:cfg.href,max:7});let server,browser;
 const launch=async(f,port=0)=>{server=serve(f.records,f.auth,f.assets,f.options);attach(server,{auth:f.auth,pool,assets:f.assets,allowInsecure:true});await new Promise((r,j)=>{server.once('error',j);server.listen(port,'127.0.0.1',r)});return server.address().port;};
 const close=async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));server=null;}};
 try{
  const f=await bootstrap(pool);await f.options.academicTerms.save(f.roster.manager,{expectedAccount:f.roster.manager.id,academicYear:'1448',semester:2,from:'2027-01-10',to:'2027-06-24',expectedRevision:0,reviewed:true});f.options.secondTermRecords=true;f.options.secondTermPortfolio=true;await pool.query(fs.readFileSync(path.join(__dirname,'../server-development/curriculum-library.sql'),'utf8'));f.options.curriculumLibrary=require('../server-development/curriculum-library.cjs').open(pool);const port=await launch(f),url='http://127.0.0.1:'+port;
  browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM,args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:1180,height:820}}),mgr=await ctx.newPage(),lab=await ctx.newPage();
  await mgr.goto(url+'/clean-v5/index.html?role=manager');await mgr.getByLabel('اسم المستخدم').fill('lab-manager');await mgr.getByLabel('كلمة المرور').fill(pass);await mgr.locator('form button[type=submit]').click();await mgr.locator(home).waitFor({timeout:30000});
  await lab.goto(url+base);await lab.getByRole('heading',{name:'مختبر البوابات'}).waitFor();
  for(const s of slots){const account=s==='supervisor'?f.qr.account:s==='parent'?'lab-parent':'lab-teacher-'+s.slice(1),password=s==='supervisor'?f.qr.code:pass;const r=await ctx.request.post(url+api(s,'role-login'),{headers:headers(s),data:{account,password,expectedRole:role(s)}});assert.equal(r.status(),200,await r.text());}
  const assertPanes=async()=>{for(const s of slots){const r=await ctx.request.get(url+api(s,'me'));assert.equal(r.status(),200,s);assert.equal((await r.json()).id,f.roster[s].id,s);}const m=await ctx.request.get(url+'/api/signing/me',{headers:{'X-Hani-Role':'manager'}});assert.equal((await m.json()).id,f.roster.manager.id);};
  await assertPanes();
  await lab.reload();await lab.getByRole('button',{name:'جميع البوابات'}).click();
  const frame=s=>lab.locator('[data-slot='+s+'] iframe').contentFrame();
  const pane1=frame('t1'),pane3=frame('t3'),parent=frame('parent'),supervisor=frame('supervisor');
  for(const s of slots){await lab.locator('[data-slot='+s+'] iframe').scrollIntoViewIfNeeded();await frame(s).locator(home).waitFor();}
  const route=(p,name)=>p.locator('[data-view='+name+']');
  const open=async(p,name)=>{await p.locator('[data-folder-route='+name+']').first().click();await route(p,name).waitFor()};
  const back=async(p,name)=>{await p.locator('#section-back').click();await route(p,name).waitFor({timeout:4000})};
  const selected=async(p,semester)=>assert.equal(await p.locator('#academic-scope-selector').inputValue(),semester);
  // Reproduce actual reported Books -> Back with another pane's newer history.
  await open(pane1,'curriculum-library');await pane3.locator('#academic-scope-selector').selectOption('2');await pane3.locator('#academic-scope-selector:enabled').waitFor();await selected(pane3,'2');await open(pane3,'messages');
  await back(pane1,'home');assert.equal(await route(pane3,'messages').isVisible(),true);await selected(pane1,'1');await selected(pane3,'2');
  console.log('PANE_CURRICULUM_BACK_OTHER_TERM_UNCHANGED_PASS');
  // Multiple local back levels while parent and supervisor navigate afterward.
  await open(pane1,'teacher-work');await open(pane1,'teacher-archive');await open(parent,'parent-records');await open(supervisor,'guides');
  await back(pane1,'teacher-work');await back(pane1,'home');
  assert.equal(await route(pane3,'messages').isVisible(),true);assert.equal(await route(parent,'parent-records').isVisible(),true);assert.equal(await route(supervisor,'guides').isVisible(),true);
  await back(parent,'home');await back(supervisor,'home');await back(pane3,'home');await selected(pane3,'2');await selected(pane1,'1');
  // Old term's trail must not survive switching scopes; fresh navigation/back works.
  await open(pane1,'teacher-work');await open(pane1,'teacher-archive');await pane1.locator('#academic-scope-selector').selectOption('2');await pane1.locator('#academic-scope-selector:enabled').waitFor();await route(pane1,'home').waitFor();await selected(pane1,'2');
  await open(pane1,'curriculum-library');await back(pane1,'home');await selected(pane1,'2');assert.equal(await pane1.locator('#section-back').isVisible(),false);
  await assertPanes();console.log('PANE_NESTED_BACK_PARENT_SUPERVISOR_TERM_SCOPE_AND_SESSION_PASS');

 }finally{if(browser)await browser.close();await close();await pool.end();}
});
