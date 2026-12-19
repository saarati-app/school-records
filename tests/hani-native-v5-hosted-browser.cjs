'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{webkit}=require('playwright'),{hostedV5Assets}=require('../server-development/start.cjs'),{serve}=require('../server-development/sequential-http.cjs');
test('native V5 assets boot in owner-only synthetic route on iPad and iPhone WebKit without cloud configuration',{timeout:90000},async()=>{
 const assets=hostedV5Assets(),owner={id:'synthetic-owner',role:'manager',school:'synthetic'};
 const auth={verify:async t=>{if(t!=='a'.repeat(64))throw Object.assign(Error('Unauthorized'),{status:401});return owner},profile:async a=>a};
 const ownerDashboard={allowed:async a=>a.id===owner.id},legacyStage={read:async()=>({revision:0,payload:null}),preview:async()=>({revision:0,inventory:null})};
 const server=serve({},auth,assets,{ownerDashboard,ownerProtectedAssets:new Set(Object.keys(assets)),legacyOwnerOnly:true,legacyStage,allowInsecureDevelopment:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{browser=await webkit.launch();const origin='http://127.0.0.1:'+server.address().port;
 for(const viewport of [{width:1024,height:768},{width:390,height:844}]){
  const context=await browser.newContext({viewport});await context.addCookies([{name:'hani_session',value:'a'.repeat(64),url:origin+'/api/signing',httpOnly:true}]);const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));const response=await page.goto(origin+'/api/signing/v5/index.html');assert.equal(response.status(),200);await page.waitForFunction(()=>window.schoolStorage492?.state?.verified===true&&!!document.getElementById('app'),{timeout:25000});assert.match(await page.title(),/5\.0\.0\.0/);assert.equal(await page.evaluate(()=>Object.keys(window.SCHOOL_CLOUD||{}).length),0);assert.equal(await page.evaluate(()=>localStorage.getItem('school-web-v1')),null);assert.deepEqual(errors,[]);await context.close();
 }
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});
