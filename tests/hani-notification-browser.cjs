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
test('portal tile displays available notification count without receiving notice contents',async()=>{
  const root=path.join(__dirname,'..'),files=new Map(['/hani-portal.html','/hani-portal.js','/hani-role-session.js'].map(p=>[p,fs.readFileSync(root+p)]));
  let count=4,requests=0;
  const server=http.createServer((req,res)=>{
    const p=new URL(req.url,'http://127.0.0.1').pathname;if(files.has(p)){res.setHeader('Content-Type',p.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');return res.end(p.endsWith('.html')?files.get(p).toString('utf8').replace(/<head(?:\s[^>]*)?>/i,x=>x+'<script src="/hani-role-session.js"></script>'):files.get(p))}
    if(['/hani-visual-status.js','/hani-qr.js'].includes(req.url)){res.setHeader('Content-Type','text/javascript');return res.end('')}
    if(req.url==='/api/signing/me'||req.url==='/api/signing/notification-summary'){
      if(req.headers['x-hani-role']!=='parent'){res.statusCode=401;return res.end(JSON.stringify({error:'Wrong role'}))}
      res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
      if(req.url.endsWith('/me'))return res.end(JSON.stringify({id:'synthetic-parent',school:'synthetic-school',role:'parent'}));
      requests++;return res.end(JSON.stringify({count,channel:'internal',externalDelivery:false}));
    }
    res.statusCode=404;return res.end();
  });
  let browser,context;
  try{
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    browser=process.env.HANI_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.HANI_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
    const {defaultBrowserType,...viewport}=devices['iPhone 13'];context=await browser.newContext(viewport);
    const page=await context.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/hani-portal.html?role=parent');
    const tile=page.locator('a[href^="/hani-notification-inbox.html"]');
    await page.waitForFunction(()=>document.querySelector('a[href^="/hani-notification-inbox.html"]')?.textContent.includes('4 إشعارًا'));
    assert.ok(requests>=1);assert.equal(await tile.getAttribute('aria-label'),await tile.textContent());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    count=2;await context.setOffline(true);await page.waitForFunction(()=>document.querySelector('a[href^="/hani-notification-inbox.html"]')?.textContent==='مركز الإشعارات');
    await context.setOffline(false);await page.waitForFunction(()=>document.querySelector('a[href^="/hani-notification-inbox.html"]')?.textContent.includes('2 إشعارًا'));
    const links=await page.locator('#links a').evaluateAll(xs=>xs.map(x=>({path:new URL(x.href).pathname,role:new URL(x.href).searchParams.get('role'),portal:new URL(x.href).searchParams.get('portal')})));assert.deepEqual(links.map(x=>x.path).sort(),['/hani-parent-day.html','/hani-student-communications.html','/hani-messages.html','/hani-sequential-ui.html','/hani-notification-inbox.html'].sort());assert.ok(links.every(x=>x.role==='parent'));assert.ok(links.filter(x=>x.path!=='/hani-notification-inbox.html').every(x=>x.portal==='1'));
  }finally{await context?.close();await browser?.close();await new Promise(r=>server.close(r))}
});
