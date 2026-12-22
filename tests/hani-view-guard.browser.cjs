'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{webkit,chromium}=require('playwright');
test('fixed bottom navigation, direct owner raw home, one-step back and nested modal restore',async()=>{
 const script=fs.readFileSync(path.join(__dirname,'../hani-view-guard.js'));let owner=true,actor={id:'owner',school:'s',role:'manager'};
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/api/signing/me'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(actor));}
 if(u.pathname==='/api/signing/project-owner/access'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({allowed:owner,nativeV5:owner}));}
 if(u.pathname==='/hani-view-guard.js'){res.setHeader('Content-Type','text/javascript');return res.end(script);}
 res.setHeader('Content-Type','text/html;charset=utf-8');res.end('<!doctype html><html><head></head><body style="height:2500px"><main><a id="next" href="/hani-test-b.html">Next</a><a id="backRaw" href="/api/signing/v5-original/index.html">رجوع إلى سجلاتي</a><button id="bg">Background</button><dialog id="a"><button id="openB">Nested</button><div style="height:250px;overflow:auto"><p style="height:900px">Long</p></div></dialog><dialog id="b">Nested content</dialog></main><script>document.querySelector("#openB").onclick=()=>document.querySelector("#b").showModal()</script><script src="/hani-view-guard.js"></script></body></html>')});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
 try{browser=process.env.HANI_NAV_CHROMIUM_EXECUTABLE?await chromium.launch({executablePath:process.env.HANI_NAV_CHROMIUM_EXECUTABLE,args:['--no-sandbox']}):await webkit.launch();
 const p=await browser.newPage({viewport:{width:820,height:700},hasTouch:true});await p.goto(url+'/hani-test-a.html');await p.locator('.hani-bottom-nav').waitFor({state:'visible'});assert.equal(await p.locator('#backRaw').isVisible(),false);assert.equal(await p.locator('.hani-bottom-nav button').count(),3);
 assert.deepEqual(await p.locator('.hani-bottom-nav button').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label'))),['الرئيسية','المفضلة','الإعدادات']);
 const nav=await p.locator('.hani-bottom-nav').boundingBox();assert.ok(nav.y+nav.height>=699&&nav.y>=620);
 await p.evaluate(()=>{scrollTo(0,400);document.getElementById('a').showModal()});await p.waitForFunction(()=>document.body.style.position==='fixed');assert.equal(await p.locator('#bg').evaluate(e=>e.hasAttribute('inert')),true);await p.locator('#openB').click();await p.waitForFunction(()=>document.querySelector('#b .hani-modal-back'));await p.locator('#b .hani-modal-back').click();await p.waitForFunction(()=>!document.getElementById('b').open&&document.body.style.position==='fixed');await p.locator('#a .hani-modal-back').click();await p.waitForFunction(()=>!document.getElementById('a').open&&document.body.style.position!=='fixed');assert.equal(await p.evaluate(()=>Math.round(scrollY)),400);assert.equal(await p.locator('#bg').evaluate(e=>e.hasAttribute('inert')),false);await p.locator('#next').click();await p.waitForURL('**/hani-test-b.html');await p.locator('.hani-floating-back').click();await p.waitForURL('**/hani-test-a.html');
 await p.getByRole('button',{name:'المفضلة'}).click();await p.waitForURL('**/api/signing/v5-original/index.html?nav=favorites');
 await p.goto(url+'/hani-test-a.html');await p.getByRole('button',{name:'الرئيسية'}).click();await p.waitForURL('**/api/signing/v5-original/index.html');
 owner=false;actor={id:'teacher',school:'s',role:'teacher'};await p.goto(url+'/hani-test-a.html');await p.getByRole('button',{name:'الإعدادات'}).click();await p.waitForURL('**/hani-portal.html#settings');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});
