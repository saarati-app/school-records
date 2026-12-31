'use strict';
// Genuine clean V5 server, login sessions, PG and browser. Synthetic test data only.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{chromium}=require('playwright');
const root=path.join(__dirname,'../../../..'),r=p=>require(path.join(root,p));
async function open(pool,tmp,manager,teacher,other){
 const {serve,sessions}=r('server-development/sequential-http.cjs');
 const auth=sessions(pool),records=r('server-development/sequential-store.cjs').open(pool);
 const terms=r('server-development/academic-terms.cjs').open(pool),staff=r('server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),stage=r('server-development/legacy-stage.cjs').open(pool),accounts=r('server-development/account-admin.cjs').open(pool),students=r('server-development/student-store.cjs').open(pool,{boundRoster:true});
 const assets=r('server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'4ccc17016492697dee4d1b2e48b48d792c2900a1',HANI_PILOT_RELEASE_NUMBER:'590',HANI_PILOT_DEPLOYED_AT:'2026-12-31T00:00:00Z',HANI_STAFF_RECONCILIATION_SYNTHETIC:'ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW'});
 for(const name of ['staff-reconciliation.html','staff-reconciliation.js'])assets['/'+name]={type:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'drafts/staff-reconciliation',name))};
 const server=serve(records,auth,assets,{academicTerms:terms,staffLedger:staff,studentStore:students,legacyStage:stage,accountAdmin:accounts,notificationInbox:r('server-development/notification-inbox.cjs').open(pool),staffReconciliation:r('drafts/staff-reconciliation/staff-evidence-http.cjs').openHttp(pool),ownerDashboard:{allowed:async a=>a.id===manager.id},allowInsecureDevelopment:true});
 const oldHome=process.env.HOME,oldProfile=process.env.USERPROFILE;
 process.env.HOME=process.env.USERPROFILE=tmp;
 assert.equal(require('node:os').homedir(),tmp);
 process.env.HANI_LOCAL_ACCEPTANCE=process.env.HANI_STAFF_RECONCILIATION_PREVIEW='1';
 let browser;
 const origin='http://127.0.0.1:8443', contexts=[];
 const close=async()=>{await browser?.close();server.closeAllConnections?.();if(server.listening)await new Promise(ok=>server.close(ok));process.env.HOME=oldHome;if(oldProfile===undefined)delete process.env.USERPROFILE;else process.env.USERPROFILE=oldProfile};
 try {
  await new Promise((ok,no)=>server.once('error',no).listen(8443,'127.0.0.1',ok));
  browser=await chromium.launch({executablePath:process.env.TEST_BROWSER||'/tmp/chromium-hodoor',headless:true,args:['--no-sandbox']});
  async function newPage(account,role){
   const token=await auth.issue(account.id),context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
   await context.addCookies([{name:'hani_session_'+role,value:token,url:origin,httpOnly:true,sameSite:'Strict'},{name:'hani_session',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   const page=await context.newPage();contexts.push(context);page.setDefaultTimeout(10000);
   page.on('pageerror',e=>console.log('BROWSER_PAGE_ERROR',e.message));
   page.on('response',async resp=>{if(resp.status()>=400&&new URL(resp.url()).pathname.startsWith('/api/signing'))console.log('BROWSER_HTTP',resp.status(),new URL(resp.url()).pathname,(await resp.text().catch(()=>'' )).slice(0,180))});
   return page;
  }
  const m=await newPage(manager,'manager'),t=await newPage(teacher,'teacher'),o=await newPage(other,'teacher');
  const route=(role,view,params='')=>origin+'/clean-v5/index.html?role='+role+'&view='+view+params;
  async function inReport(page,role){await page.goto(route(role,'hodoor','&mode=cumulative'),{waitUntil:'domcontentloaded'});await page.locator('.hodoor-cards').waitFor();if(role==='manager')await page.getByLabel('اختر المعلم').selectOption(teacher.id);await page.waitForFunction(()=>document.querySelector('.hodoor-cards'));await page.getByLabel('السنة المالية').selectOption('2026');await page.locator('.hodoor-cards').waitFor()}
  async function draw(page){const canvas=page.locator('canvas.clean-task-ink');assert.equal(await canvas.count(),1);await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox();assert(b&&b.width>60);await page.mouse.move(b.x+b.width*.18,b.y+b.height*.25);await page.mouse.down();await page.mouse.move(b.x+b.width*.5,b.y+b.height*.65,{steps:8});await page.mouse.move(b.x+b.width*.8,b.y+b.height*.3,{steps:8});await page.mouse.up()}
  async function signed(page,button,endpoint){
   const tile=page.locator('.clean-task-pdf').first();await tile.waitFor();
   if(await tile.getAttribute('data-actual-pdf')!=='true'){
    await tile.click();const dialog=page.locator('dialog.pdf-reader[open]');await dialog.waitFor();
    await page.waitForFunction(()=>document.querySelector('.clean-task-pdf')?.dataset.actualPdf==='true');
    await dialog.getByRole('button',{name:'رجوع',exact:true}).click();await dialog.waitFor({state:'detached'});
   }
   await draw(page);
   const answer=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(endpoint));
   await page.getByRole('button',{name:button,exact:true}).click();const response=await answer;
   assert.equal(response.status(),200,await response.text());
   return response.json();
  }
  return {m,t,o,route,inReport,close,origin,signed};
 }catch(e){await close();throw e}
}
module.exports={open};
