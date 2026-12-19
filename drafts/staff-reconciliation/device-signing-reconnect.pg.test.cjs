'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg'),{webkit}=require('playwright');
const {serve,sessions}=require('../../server-development/sequential-http.cjs');
const {open}=require('../../server-development/sequential-store.cjs');

test('independent WebKit sessions keep unsent paper time and ink offline, refuse stale save, and consume one server signature',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let browser,server;
 const manager='sync-paper-m',teacher='acceptance-teacher-3',school='sync-paper-synthetic',date='2026-12-15';
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$3,'manager'),($2,$3,'teacher')",[manager,teacher,school]);
  const auth=sessions(pool),store=open(pool,{paperAttendance:true}),root=path.resolve(__dirname,'../..'),assets={};
  for(const f of ['hani-sequential-ui.html','hani-sequential-ui.js','hani-visual-status.js','ink496.js']){
   assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  }
  server=serve(store,auth,assets,{allowInsecureDevelopment:true,paperAttendance:true});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const url='http://127.0.0.1:'+server.address().port, r=await store.createPaperAttendance({id:manager},{teacher,date});
  browser=await webkit.launch({headless:true});
  const enter=async viewport=>{
   const context=await browser.newContext({viewport,hasTouch:true});
   await context.addCookies([{name:'hani_session',value:await auth.issue(teacher),url,httpOnly:true,sameSite:'Strict'}]);
   const page=await context.newPage();await page.goto(url+'/hani-sequential-ui.html?portal=1&record='+r.id);
   await page.locator('#paper-time').waitFor();return {context,page};
  };
  const a=await enter({width:390,height:844}),b=await enter({width:820,height:1180});
  const ink=async p=>{
   await p.bringToFront();const pad=p.locator('#pad');await pad.scrollIntoViewIfNeeded();const area=await pad.boundingBox();assert.ok(area);
   await p.mouse.move(area.x+area.width*.22,area.y+area.height*.22);await p.mouse.down();await p.mouse.move(area.x+area.width*.64,area.y+area.height*.60,{steps:7});await p.mouse.up();
  };
  const text=(p,id,s)=>p.waitForFunction(({id,s})=>document.getElementById(id)?.textContent.includes(s),{id,s});
  let posts=0;a.page.on('request',q=>{if(q.method()==='POST'&&q.url().endsWith('/'+r.id+'/sign'))posts++});
  await a.page.locator('#paper-time').fill('06:47');await ink(a.page);
  await a.context.setOffline(true);
  await text(a.page,'connection-status','الاتصال بالخادم متوقف');
  await a.page.locator('#sign').click();
  assert.equal(posts,0);assert.equal((await store.read({id:manager},r.id)).version,1);
  assert.equal(await a.page.locator('#paper-time').inputValue(),'06:47');
  await a.context.setOffline(false);await a.page.locator('#connection-status').waitFor({state:'hidden'});
  assert.equal(await a.page.locator('#paper-time').inputValue(),'06:47');
  assert.equal(await a.page.locator('#sync-notice').isVisible(),false);
  assert.equal(posts,0);
  await a.context.setOffline(true);await text(a.page,'connection-status','الاتصال بالخادم متوقف');

  await b.page.locator('#paper-time').fill('06:46');await ink(b.page);await b.page.locator('#sign').click();
  await text(b.page,'status','تم حفظ التوقيع في الخادم');assert.equal((await store.read({id:manager},r.id)).version,2);
  await a.page.bringToFront();await a.context.setOffline(false);
  await a.page.locator('#sync-notice').waitFor({state:'visible',timeout:15000});
  await text(a.page,'sync-notice','المسودة هنا لم تُرسل تلقائيًا');
  assert.equal(await a.page.locator('#paper-time').inputValue(),'06:47');
  assert.equal(await a.page.locator('#pad').evaluate(canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((value,index)=>index%4===3&&value>0)),true);
  await a.page.locator('#sign').click();await text(a.page,'status','أعد تحميله قبل الحفظ');
  assert.equal(posts,0);assert.equal((await store.read({id:manager},r.id)).version,2);

  a.page.once('dialog',d=>d.dismiss());await a.page.locator('#sync-reload').click();
  assert.equal(await a.page.locator('#paper-time').inputValue(),'06:47');
  a.page.once('dialog',d=>d.accept());await a.page.locator('#sync-reload').click();
  await text(a.page,'paper-time-label','الانصراف');
  assert.equal(await a.page.locator('#paper-time').inputValue(),'');
  assert.match(await a.page.locator('#paper-attendance-saved').innerText(),/06:46/);
  assert.equal(posts,0);assert.equal((await store.read({id:manager},r.id)).version,2);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_sign_audit WHERE record=$1 AND action='sign'",[r.id])).rows[0].n,1);
  console.log('HANI_DUAL_DEVICE_RECONNECT_UNSENT_DRAFT_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
