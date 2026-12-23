'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), {chromium,webkit}=require('playwright');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const timetable=read('hani-v5-timetable.html').replace('</body>','<script defer src="/hani-view-guard.js"></script></body>');
const guard=read('hani-view-guard.js'), calendar=read('v5-original/calendar5000.js');
const rawPath='/api/signing/v5-original/index.html', origin='https://synthetic.invalid';
const fixture='<!doctype html><html dir="rtl"><head><meta charset="UTF-8"></head><body><header><h1>سجلاتي المدرسية</h1></header><div id="app"><button onclick="go(\'schedule\')">الجدول الدراسي</button><input id="retained" value="draft"></div><nav class="nav"></nav><script>let route="home",draw=()=>{},go=(r)=>{route=r};window.identityToken={};window.schoolLocalViewOpen=v=>{document.querySelectorAll("dialog[open]").forEach(d=>d.close());go(v);return true};window.schoolLocalViewBack=()=>false;</script><script src="/calendar5000.js"></script><script defer src="/hani-view-guard.js"></script></body></html>';
const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods:[{slot:1,kind:'lesson',period:1,label:'الحصة الأولى',start:'07:00',end:'07:35'}],subjects:{A:{name:'رياضيات',short:'رياضيات',color:'#c6e4ff',ink:'#111111'}},grades:[{grade:1,label:'الصف الأول',lessons:Array.from({length:5},()=>['A'])}],assignments:[{account:'teacher1',grade:1,key:'A'}]};
for(const [name,engine] of [['Chromium',chromium],['WebKit',webkit]])test(name+' actual timetable Home/Back keeps authorized raw document; revoked session remains blocked',async()=>{
 const browser=await engine.launch({headless:true,...(name==='Chromium'?{args:['--no-sandbox']}: {})});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
  let revoked=false,native=true,actor={id:'owner',school:'school-synthetic',role:'manager'},mainNavigations=0,portalRequests=0,rawRequests=0,meRequests=0;
  page.on('framenavigated',f=>{if(f===page.mainFrame())mainNavigations++});
  await page.route(origin+'/**',async r=>{
   const url=new URL(r.request().url());
   switch(url.pathname){
    case rawPath:rawRequests++;return r.fulfill({contentType:'text/html',body:fixture,headers:{'content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"}});
    case '/calendar5000.js':return r.fulfill({contentType:'application/javascript',body:calendar});
    case '/hani-view-guard.js':return r.fulfill({contentType:'application/javascript',body:guard});
    case '/hani-v5-timetable.html':return r.fulfill({contentType:'text/html',body:timetable});
    case '/api/signing/me':meRequests++;return revoked?r.fulfill({status:401,json:{}}):r.fulfill({json:actor});
    case '/api/signing/project-owner/access':return r.fulfill({json:{allowed:native,nativeV5:native}});
    case '/api/signing/v5-timetable-reference':return r.fulfill({json:{actor:'owner',revision:1,reference,accounts:[{id:'teacher1',role:'teacher',name:'معلم تجريبي'}],approvedSections:{},approvedEffective:'2026-12-20'}});
    case '/hani-portal.html':portalRequests++;return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html><head><meta charset="UTF-8"></head><body><h1 id="login-screen">تسجيل الدخول</h1></body></html>'});
    case '/healthz':return r.fulfill({json:{ok:true}});
    default:return r.fulfill({status:404,json:{}});
   }
  });
  await page.goto(origin+rawPath);
  await page.locator('.hani-bottom-nav [data-hani-destination=home]').waitFor();
  await page.locator('#retained').fill('keep my unsaved value');
  await page.evaluate(()=>window.identityToken.retained=true);
  const navs=mainNavigations;
  async function open(){
   await page.getByRole('button',{name:'الجدول الدراسي',exact:true}).click();
   const panel=page.locator('#hani-timetable-panel[open]');
   await panel.waitFor();
   const frame=page.frameLocator('#hani-timetable-panel iframe');
   await frame.locator('#view .all-table tbody tr').first().waitFor();
   await frame.locator('.hani-bottom-nav [data-hani-destination=home]').waitFor();
   assert.equal(await page.locator('body>.nav').getAttribute('inert'),'');
   assert.equal(await page.locator('body').evaluate(b=>b.style.position),'fixed');
   assert.equal(await panel.locator('.hani-modal-back').isVisible(),false);
   return frame;
  }
  let frame=await open();
  await frame.locator('.hani-bottom-nav [data-hani-destination=home]').click();
  await page.locator('#hani-timetable-panel').waitFor({state:'detached'});
  assert.equal(page.url(),origin+rawPath);
  assert.equal(await page.locator('#retained').inputValue(),'keep my unsaved value');
  assert.equal(await page.evaluate(()=>window.identityToken.retained),true);
  assert.equal(mainNavigations,navs);assert.equal(rawRequests,1);assert.equal(portalRequests,0);
  assert.equal(await page.locator('body>.nav').getAttribute('inert'),null);
  frame=await open();
  await frame.locator('.hani-floating-back').click();
  await page.locator('#hani-timetable-panel').waitFor({state:'detached'});
  assert.equal(mainNavigations,navs);assert.equal(portalRequests,0);assert.equal(rawRequests,1);
  frame=await open();
  revoked=true;
  await frame.locator('.hani-bottom-nav [data-hani-destination=home]').click();
  await page.waitForURL(origin+'/hani-portal.html');
  await page.locator('#login-screen').waitFor();assert.equal(await page.locator('#login-screen').textContent(),'تسجيل الدخول');
  assert.equal(portalRequests,1);assert.equal(rawRequests,1);assert.ok(meRequests>=8);
 }finally{await browser.close();}
});
