'use strict';
// Run against synthetic HTTP only. Chromium locally; WebKit when installed in CI.
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium,webkit,devices}=require('playwright');
test('notification page at mobile viewport reconnects without leaking numeric identity or stale sessions',async()=>{
  const root=path.join(__dirname,'..');
  const files=new Map(['/hani-notification-inbox.html','/hani-notification-inbox.js'].map(p=>[p,fs.readFileSync(root+p)]));
  let identity={id:'parent-a',role:'parent',school:'synthetic'},items=[{kind:'period-absence',student:'1234567890',date:'2026-12-19',period:'2'}],changeOnRead=false;
  let server=http.createServer((req,res)=>{
    const p=req.url;
    if(files.has(p)){res.setHeader('Content-Type',p.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');return res.end(files.get(p))}
    if(p==='/hani-visual-status.js'){res.setHeader('Content-Type','text/javascript');return res.end('')}
    if(p==='/api/signing/me'||p==='/api/signing/notification-inbox'){
      res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
      if(p.endsWith('/me'))return res.end(JSON.stringify(identity));
      if(changeOnRead)identity={id:'parent-b',role:'parent',school:'synthetic'};
      return res.end(JSON.stringify({items,externalDelivery:false}));
    }
    res.statusCode=404;res.end();
  });
  let browser,context;
  try{
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    browser=process.env.HANI_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.HANI_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
    const device=devices['iPhone 13']; const {defaultBrowserType,...viewport}=device;
    context=await browser.newContext(viewport);
    const page=await context.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port+'/hani-notification-inbox.html');
    await page.waitForFunction(()=>document.querySelectorAll('#items article').length===1);
    assert.match(await page.locator('#items').textContent(),/الطالب/);
    assert.doesNotMatch(await page.locator('#items').textContent(),/1234567890/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await context.setOffline(true);
    await page.waitForFunction(()=>document.querySelectorAll('#items article').length===0);
    await context.setOffline(false);
    await page.waitForFunction(()=>document.querySelectorAll('#items article').length===1);
    changeOnRead=true;await page.locator('#refresh').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('تعذر'));
    assert.equal(await page.locator('#items article').count(),0);
  }finally{await context?.close();await browser?.close();await new Promise(r=>server.close(r))}
});
