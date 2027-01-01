'use strict';
// Observed control shape only, no official site requests, no actual staff data.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {reportAction}=require('../extension/worker.js');
const origin='https://hather-ui.moe.gov.sa';
const routes=['/app-users-work-report','/Leaves-report'];
const from='2026-12-20',to='2027-01-01';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.TEST_BROWSER||'/tmp/chromium-hodoor',headless:true,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin||!routes.includes(u.pathname))return route.abort();
  const attendance=u.pathname===routes[0];
  return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body>
  <header><button aria-haspopup="menu">التقارير</button><button aria-haspopup="true">الحساب</button></header>
  <main><h1>${attendance?'الحضور والانصراف لجميع الموظفين':'الاستئذانات'}</h1>
  <mat-date-range-input><input type="text" value="1/1/2027"><input type="text" value="1/1/2027"></mat-date-range-input>
  <div><button id="view">عرض التقرير</button><button id="popup" aria-haspopup="menu" aria-expanded="false"><mat-icon>download</mat-icon>${attendance?'':'تصدير'}</button></div>
  <div id="list" role="menu" hidden>
   <button role="menuitem" id="partial">تصدير Excel <mat-icon>format_align_left</mat-icon></button>
   <button role="menuitem" id="all">تصدير الكل Excel <mat-icon>format_align_left</mat-icon></button>
   <button role="menuitem">تصدير الكل PDF <mat-icon>picture_as_pdf</mat-icon></button>
  </div><script>
  window.events=[];
  for(const input of document.querySelectorAll('input'))input.addEventListener('change',()=>events.push(input.value));
  view.onclick=()=>events.push('view');
  popup.onclick=()=>{events.push('menu');popup.setAttribute('aria-expanded','true');list.hidden=false};
  partial.onclick=()=>events.push('WRONG');
  document.querySelector('#all').onclick=()=>events.push('all');
  </script></main></body></html>`});
 });
 const page=await context.newPage();
 for(const path of routes){
  await page.goto(origin+path);
  const run=action=>page.evaluate(([fn,p,f,t,a])=>(0,eval)('('+fn+')')(p,f,t,a),[reportAction.toString(),path,from,to,action]);
  assert.equal(await run('view'),false,'wrong dates cannot display');
  assert.equal(await run('set'),true);
  assert.deepEqual(await page.locator('input').evaluateAll(xs=>xs.map(x=>x.value)),['12/20/2026','1/1/2027']);
  await page.locator('input').first().evaluate(x=>x.setAttribute('aria-invalid','true'));
  assert.equal(await run('view'),false,'invalid date must not display');
  await page.locator('input').first().evaluate(x=>x.removeAttribute('aria-invalid'));
  assert.equal(await run('view'),true);
  assert.equal(await run('export'),false,'hidden export item must not click');
  assert.equal(await run('export-menu'),true);
  assert.equal(await run('export'),true);
  assert.deepEqual(await page.evaluate(()=>window.events),['12/20/2026','1/1/2027','view','menu','all']);
  await page.evaluate(()=>document.querySelector('#list').append(document.querySelector('#all').cloneNode(true)));
  assert.equal(await run('export'),false,'ambiguous export must not click');
 }
 console.log('Actual Chromium fixture: both observed report control shapes, year-crossing dates, full spreadsheet menu, ambiguity fail-closed PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
