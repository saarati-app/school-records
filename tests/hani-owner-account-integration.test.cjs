'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg'),{webkit}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const account=require('../server-development/account-admin.cjs');
const dashboard=require('../server-development/project-owner-dashboard.cjs');

test('one ordinary authenticated session exposes only its independently granted owner and roster views',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);
 assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),root=path.join(__dirname,'..');
 const owner='combined-exclusive',school='combined-school',shared='combined-shared',teacher='combined-teacher',other='combined-other';
 const ownerDashboard=dashboard.open({pool,env:{HANI_PROJECT_OWNER_ACCOUNT:owner,HANI_PROJECT_OWNER_SCHOOL:school},readiness:async()=>true,fetcher:async()=>{throw Error('fixture upstream offline')}});
 const assets={};for(const asset of ['owner-project.html','owner-project.js'])assets['/api/signing/'+asset]={type:asset.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8',body:fs.readFileSync(path.join(root,asset))};
 let server,browser;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$5,'manager'),($2,$5,'manager'),($3,$5,'teacher'),($4,'combined-other-school','manager')",[owner,shared,teacher,other,school]);
  server=serve({},auth,assets,{ownerDashboard,accountAdmin:account.open(pool),allowInsecureDevelopment:true});
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});
  const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch();
  async function session(id){
   const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
   await ctx.addCookies([{name:'hani_session',value:await auth.issue(id),url,httpOnly:true,sameSite:'Strict'}]);
   return ctx;
  }
  const owned=await session(owner),common=await session(shared),staff=await session(teacher),outside=await session(other);
  const access=async c=>(await (await c.request.get(url+'/api/signing/project-owner/access')).json()).allowed;
  assert.equal(await access(owned),false);
  await pool.query(fs.readFileSync(path.join(root,'server-development/migrations/project-owner-grant.sql'),'utf8'));
  assert.equal(await access(owned),false);
  await pool.query('INSERT INTO hani_project_owner_grant(account,school,enabled) VALUES ($1,$2,true)',[owner,school]);
  assert.equal(await access(owned),true);
  for(const c of [common,staff,outside]){
   assert.equal(await access(c),false);
   for(const endpoint of ['owner-project.html','owner-project.js','project-owner/dashboard'])assert.equal((await c.request.get(url+'/api/signing/'+endpoint)).status(),403,endpoint);
  }
  for(const [ctx,id,expected] of [[owned,owner,[owner,shared,teacher]],[common,shared,[owner,shared,teacher]],[outside,other,[other]]]){
   const response=await ctx.request.get(url+'/api/signing/account-admin');
   assert.equal(response.status(),200);const roster=await response.json();
   assert.equal(roster.manager,id);assert.deepEqual(roster.accounts.map(a=>a.id).sort(),expected.sort());
  }
  assert.equal((await staff.request.get(url+'/api/signing/account-admin')).status(),403);
  const page=await owned.newPage(),res=await page.goto(url+'/api/signing/owner-project.html');
  assert.equal(res.status(),200);assert.equal(res.headers()['cache-control'],'no-store');
  const state=await owned.request.get(url+'/api/signing/project-owner/dashboard');
  assert.equal(state.status(),200);const data=await state.json();
  assert.equal(data.sourceStatus,'unavailable');assert.equal(data.snapshot,null);
  await pool.query('UPDATE hani_project_owner_grant SET enabled=false');
  assert.equal(await access(owned),false);
  assert.equal((await owned.request.get(url+'/api/signing/project-owner/dashboard')).status(),403);
  assert.equal((await owned.request.get(url+'/api/signing/account-admin')).status(),200);
  console.log('HANI_OWNER_ACCOUNT_BOUNDARIES_INTEGRATED_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});
