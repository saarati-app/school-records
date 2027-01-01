'use strict';
// Genuine clean V5 server, login sessions, PG and browser. Synthetic test data only.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{chromium}=require('playwright');
const root=path.join(__dirname,'../../../..'),r=p=>require(path.join(root,p));
async function open(pool,tmp,manager,teacher,other,{approved=false}={}){
 const {serve,sessions}=r('server-development/sequential-http.cjs');
 const auth=sessions(pool),records=r('server-development/sequential-store.cjs').open(pool);
 const terms=r('server-development/academic-terms.cjs').open(pool),staff=r('server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),stage=r('server-development/legacy-stage.cjs').open(pool),accounts=r('server-development/account-admin.cjs').open(pool),students=r('server-development/student-store.cjs').open(pool,{boundRoster:true});
 const assets=r('server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'4ccc17016492697dee4d1b2e48b48d792c2900a1',HANI_PILOT_RELEASE_NUMBER:'590',HANI_PILOT_DEPLOYED_AT:'2026-12-31T00:00:00Z',...(approved?{HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_CODED_UI:'ENABLE_VERIFIED_CODED_UI_V1'}:{HANI_STAFF_RECONCILIATION_SYNTHETIC:'ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW'})});
 if(!approved)for(const name of ['staff-reconciliation.html','staff-reconciliation.js'])assets['/'+name]={type:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'drafts/staff-reconciliation',name))};
 let tls;
 if(approved){
  const {execFileSync}=require('node:child_process'),key=path.join(tmp,'key.pem'),cert=path.join(tmp,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',key,'-out',cert,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
  tls={key:fs.readFileSync(key),cert:fs.readFileSync(cert)};
 }
 const server=serve(records,auth,assets,{academicTerms:terms,staffLedger:staff,studentStore:students,legacyStage:stage,accountAdmin:accounts,notificationInbox:r('server-development/notification-inbox.cjs').open(pool),staffReconciliation:r('drafts/staff-reconciliation/staff-evidence-http.cjs').openHttp(pool,approved?{approvedCoded:true}:{}),managerIdentity:r('server-development/manager-identity.cjs').open(pool),ownerDashboard:{allowed:async a=>a.id===manager.id},allowInsecureDevelopment:!approved,...(tls?{tls,cleanCutover:true,cleanGeneration:'4ccc17016492697dee4d1b2e48b48d792c2900a1'}:{})});
 const oldHome=process.env.HOME,oldProfile=process.env.USERPROFILE;
 process.env.HOME=process.env.USERPROFILE=tmp;
 assert.equal(require('node:os').homedir(),tmp);
 if(!approved)process.env.HANI_LOCAL_ACCEPTANCE=process.env.HANI_STAFF_RECONCILIATION_PREVIEW='1';
 let browser;
 const origin=approved?'https://127.0.0.1:55442':'http://127.0.0.1:8443', contexts=[];
 const close=async()=>{await browser?.close();server.closeAllConnections?.();if(server.listening)await new Promise(ok=>server.close(ok));process.env.HOME=oldHome;if(oldProfile===undefined)delete process.env.USERPROFILE;else process.env.USERPROFILE=oldProfile};
 try {
  await new Promise((ok,no)=>server.once('error',no).listen(approved?55442:8443,'127.0.0.1',ok));
  browser=await chromium.launch({executablePath:process.env.TEST_BROWSER||'/tmp/chromium-hodoor',headless:true,args:['--no-sandbox']});
  async function newPage(account,role){
   const token=await auth.issue(account.id),context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
   await context.addCookies([{name:'hani_session_'+role,value:token,url:origin,httpOnly:true,secure:approved,sameSite:'Strict'},{name:'hani_session',value:token,url:origin,httpOnly:true,secure:approved,sameSite:'Strict'}]);
   await context.route('**/*',async route=>{
    try{const r=route.request(),u=new URL(r.url());if(u.origin!==origin)return route.abort();
    if(!approved)return route.continue();
    // Only this disposable fixture origin; actual TLS request validates the
    // temporary local CA. Browser itself does not bypass a certificate warning.
    const headers=await r.allHeaders();headers.host=u.host;delete headers['accept-encoding'];
    const result=await new Promise((ok,no)=>{const q=require('node:https').request(u,{method:r.method(),headers,ca:tls.cert},res=>{const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>ok({status:res.statusCode,headers:Object.fromEntries(Object.entries(res.headers).filter(([k,v])=>typeof v==='string'&&!['transfer-encoding','content-encoding','content-length','connection'].includes(k))),body:Buffer.concat(chunks)}))});q.on('error',no);if(r.postDataBuffer())q.write(r.postDataBuffer());q.end()});
    return await route.fulfill(result);
    }catch(e){await route.abort().catch(()=>{});if(!/closed|disposed|Target page/i.test(String(e)))console.log('FIXTURE_ROUTE_ERROR',e.message)}
   });
   const page=await context.newPage();contexts.push(context);page.setDefaultTimeout(10000);
   page.on('pageerror',e=>console.log('BROWSER_PAGE_ERROR',e.message));
   page.on('response',async resp=>{if(resp.status()>=400&&new URL(resp.url()).pathname.startsWith('/api/signing'))console.log('BROWSER_HTTP',resp.status(),new URL(resp.url()).pathname,(await resp.text().catch(()=>'' )).slice(0,180))});
   return page;
  }
  const m=await newPage(manager,'manager'),t=await newPage(teacher,'teacher'),o=await newPage(other,'teacher');
  const route=(role,view,params='')=>origin+'/clean-v5/index.html?role='+role+'&view='+view+params;
  async function inReport(page,role){await page.goto(route(role,'hodoor','&mode=cumulative'),{waitUntil:'domcontentloaded'});await page.locator('.hodoor-cards').waitFor().catch(async e=>{console.log('REPORT_FIXTURE_STATE',role,await page.title(),(await page.locator('body').innerText()).slice(0,1800));throw e});if(role==='manager')await page.getByLabel('اختر المعلم').selectOption(teacher.id);await page.waitForFunction(()=>document.querySelector('.hodoor-cards'));await page.getByLabel('السنة المالية').selectOption('2026');await page.locator('.hodoor-cards').waitFor()}
  async function draw(page){const canvas=page.locator('canvas.clean-task-ink');assert.equal(await canvas.count(),1);await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox();assert(b&&b.width>60);await page.mouse.move(b.x+b.width*.18,b.y+b.height*.25);await page.mouse.down();await page.mouse.move(b.x+b.width*.5,b.y+b.height*.65,{steps:8});await page.mouse.move(b.x+b.width*.8,b.y+b.height*.3,{steps:8});await page.mouse.up()}
  async function signed(page,button,endpoint){
   const tile=page.locator('.clean-task-pdf').first();await tile.waitFor();
   if(await tile.getAttribute('data-actual-pdf')!=='true'){
    await tile.evaluate(x=>x.scrollIntoView({block:'center'}));await tile.click();const dialog=page.locator('dialog.pdf-reader[open]');await dialog.waitFor();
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
