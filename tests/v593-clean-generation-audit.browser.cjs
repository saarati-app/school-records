'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {withReleaseSwitch,OLD,NEW}=require('./v593-clean-generation-fixture.cjs');
test('Chromium cold standalone and lab panes never execute a newer shell from stale HTML', {timeout:60000},()=>withReleaseSwitch(async({url,switchRelease})=>{
 const {chromium}=require('playwright');const browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({serviceWorkers:'block'});
  await ctx.addCookies([{name:'hani_session_manager',value:'a'.repeat(64),url}]);
  const pages=await Promise.all([ctx.newPage(),ctx.newPage()]);let requested=0,releaseOldRequests;const hold=new Promise(r=>releaseOldRequests=r);
  const results=[];
  for(const p of pages){p.on('response',r=>{if(r.url().includes('app.js?release='+OLD))results.push({code:r.status(),release:r.headers()['x-hani-clean-release']||null});});
   await p.route('**/app.js?release='+OLD,async route=>{requested++;await hold;await route.continue();});
  }
  const loads=[pages[0].goto(url+'/clean-v5/index.html?role=manager'),pages[1].goto(url+'/clean-v5/portal-lab/pane/t1/clean-v5/index.html?role=teacher')];
  const deadline=Date.now()+10000;while(requested!==2&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));assert.equal(requested,2,'Both stale HTML shells requested old app');
  switchRelease();releaseOldRequests();await Promise.all(loads);
  assert.deepEqual(results,[{code:409,release:null},{code:409,release:null}]);
  for(const p of pages){assert.equal(await p.locator('html').getAttribute('data-release'),OLD);assert.equal(await p.locator('#app').count(),1);assert.equal(await p.locator('#view').count(),1);assert.equal(await p.locator('.view-surface').count(),0);assert.equal(await p.locator('#shell-header').isVisible(),false);}
  console.log('BROWSER_ATOMIC_STALE_STANDALONE_AND_LAB_PASS',results.length);
  await ctx.close();
 }finally{await browser.close();}
}));
test('Chromium lazy school module pins QR to the same release during cutover', {timeout:60000},()=>withReleaseSwitch(async({url,switchRelease})=>{
 const {chromium}=require('playwright'),browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({serviceWorkers:'block'}),p=await ctx.newPage();
  await p.goto(url+'/clean-v5/index.html');await p.locator('.role-entry').waitFor();
  let qrRequest,releaseQR;const hold=new Promise(r=>releaseQR=r),responses=[];
  await p.route('**/qr.js*',async route=>{qrRequest=route.request().url();await hold;await route.continue();});
  p.on('response',r=>{if(new URL(r.url()).pathname==='/clean-v5/qr.js')responses.push({status:r.status(),release:r.headers()['x-hani-clean-release']||null});});
  const imported=p.evaluate(async old=>{try{await import('/clean-v5/school.js?release='+old);return true;}catch{return false;}},OLD);
  const deadline=Date.now()+10000;while(!qrRequest&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
  assert.ok(qrRequest,'lazy school module requested QR');switchRelease();releaseQR();
  assert.equal(new URL(qrRequest).searchParams.get('release'),OLD);
  assert.equal(await imported,false);assert.deepEqual(responses,[{status:409,release:null}]);
  assert.equal(await p.locator('#app').count(),1);assert.equal(await p.locator('#view').count(),1);
  console.log('BROWSER_ATOMIC_LAZY_QR_PASS');await ctx.close();
 }finally{await browser.close();}
}));
