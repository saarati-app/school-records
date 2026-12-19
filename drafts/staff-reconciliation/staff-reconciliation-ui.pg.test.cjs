'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{webkit}=require('playwright');
const {serve,sessions}=require('../../server-development/sequential-http.cjs'),{openHttp}=require('./staff-evidence-http.cjs'),{open}=require('./hodoor-store.cjs');
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
test('isolated WebKit manager UI at iPhone and iPad viewport: default Hijri, red unresolved row, review, role denial',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let browser,server;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('ui-phone-m','ui-phone','manager'),('ui-phone-t','ui-phone','teacher'),('ui-pad-m','ui-pad','manager'),('ui-pad-t','ui-pad','teacher')");
  const auth=sessions(pool),store=open(pool),assets={};for(const f of ['staff-reconciliation.html','staff-reconciliation.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,f))};
  server=serve({},auth,assets,{allowInsecureDevelopment:true,staffReconciliation:openHttp(pool),staffLedger:require('../../server-development/staff-ledger.cjs').open(pool)});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch({headless:true});
  for(const [suffix,viewport] of [['phone',{width:390,height:844}],['pad',{width:820,height:1180}]]){
   const manager='ui-'+suffix+'-m',teacher='ui-'+suffix+'-t';await store.commit({id:manager},{mapping:{teacher:0,day:1,state:2},teacherMap:{One:teacher},statusMap:{Absent:'absent'},fileDigest:'a'.repeat(64),worksheetIndex:1,dateFormat:'iso',rows:[['One','2026-12-13','Absent']]});
   const context=await browser.newContext({viewport,hasTouch:true});await context.addCookies([{name:'hani_session',value:await auth.issue(manager),url,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();await page.goto(url+'/staff-reconciliation.html');await page.locator('#panel').waitFor({state:'visible'});await page.waitForFunction(()=>document.getElementById('status').textContent==='تم عرض التقرير');
   assert.equal(await page.locator('#calendar').inputValue(),'hijri');assert.equal(await page.locator('#reportCalendar').inputValue(),'hijri');
   await page.locator('#reportCalendar').selectOption('gregorian');await page.locator('#reportFrom').fill('2026-12-13');await page.locator('#reportTo').fill('2026-12-13');await page.locator('#load').click();await page.locator('#rows tr.review').waitFor();assert.match(await page.locator('#rows').innerText(),/غياب غير معالج/);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2));
   await page.locator('#calendar').selectOption('gregorian');await page.locator('#from').fill('2026-12-13');await page.locator('#to').fill('2026-12-13');await page.locator('#kind').selectOption('sick');await page.locator('#external').selectOption('approved');await page.locator('#file').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:image});await page.locator('#create').click();const draft=page.locator('article[data-state="draft"]');await draft.waitFor();assert.match(await page.locator('#rows').innerText(),/غياب غير معالج/);
   await draft.getByRole('textbox',{name:'سبب القرار'}).fill('مراجعة مستند وهمي');await draft.getByRole('checkbox').check();await draft.getByRole('button',{name:'اعتماد المراجعة'}).click();await page.locator('article[data-state="reviewed"]').waitFor();assert.match(await page.locator('#rows').innerText(),/مرضية/);assert.equal(await page.locator('#rows tr.review').count(),0);
   await context.close();
  }
  const context=await browser.newContext();await context.addCookies([{name:'hani_session',value:await auth.issue('ui-phone-t'),url,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();await page.goto(url+'/staff-reconciliation.html');await page.waitForFunction(()=>document.getElementById('status').textContent.includes('للمدير فقط'));assert.equal(await page.locator('#panel').isVisible(),false);await context.close();
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
