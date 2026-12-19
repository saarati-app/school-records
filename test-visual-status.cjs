'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const [width,height] of [[390,844],[820,1180],[1280,800]]){
   const page=await browser.newPage({viewport:{width,height}});
   await page.setContent('<html lang="ar" dir="rtl"><head></head><body><main><h1>متابعة تجريبية</h1><div style="height:1600px"></div><output id="status" role="status"></output></main></body></html>');
   await page.addScriptTag({path:path.join(__dirname,'hani-visual-status.js')});
   for(const [kind,text] of [['info','تحديث العرض'],['pending','لم يحفظ في الخادم'],['error','فشل الحفظ'],['success','تم حفظ السجل في الخادم']]){
    await page.evaluate(([kind,text])=>window.HaniVisualStatus.show(document.getElementById('status'),text,kind),[kind,text]);
    const host=page.locator('.hani-visual-status');
    assert.equal(await host.count(),1);assert.equal(await host.getAttribute('data-kind'),kind);assert.equal(await page.locator('#status').textContent(),text);assert.equal(await page.locator('#status').getAttribute('aria-live'),kind==='error'?'assertive':'polite');
    await page.evaluate(()=>window.scrollTo(0,500));
    const rect=await host.boundingBox();assert(rect&&rect.y>=0&&rect.y<20&&rect.width<=width,JSON.stringify(rect));
    await page.getByRole('button',{name:'إخفاء التنبيه'}).click();assert.equal(await host.isVisible(),false);
   }
   await page.evaluate(()=>window.HaniVisualStatus.show(document.getElementById('status'),'<img src=x onerror=alert(1)>','invalid'));
   assert.equal(await page.locator('.hani-visual-status').getAttribute('data-kind'),'info');assert.equal(await page.locator('#status img').count(),0);
   assert.equal(await page.locator('#status').count(),1);
   await page.emulateMedia({media:'print'});assert.equal(await page.locator('.hani-visual-status').isVisible(),false);
   await page.close();
  }
  // Check all seven pages load the shared helper before their controllers and retain original status.
  for(const name of ['hani-portal','hani-attendance-ui','hani-sequential-ui','hani-messages','hani-teacher-followup','hani-parent-day','hani-notification-inbox']){
   const html=fs.readFileSync(path.join(__dirname,name+'.html'),'utf8');
   assert(html.indexOf('/hani-visual-status.js')>=0&&html.indexOf('/hani-visual-status.js')<html.indexOf('/'+name+'.js'));
   const page=await browser.newPage();await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));
   assert.equal(await page.locator('main #status').count(),1,name);
   await page.addScriptTag({path:path.join(__dirname,'hani-visual-status.js')});
   await page.evaluate(()=>window.HaniVisualStatus.show(document.getElementById('status'),'اختبار واجهة','pending'));
   assert.equal(await page.locator('.hani-visual-status').isVisible(),true,name);
   await page.close();
  }
  console.log('HANI_VISUAL_STATUS_BROWSER_CONTRACT_OK 3 viewport sizes, 7 pages, 4 states');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
