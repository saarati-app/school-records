'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium,webkit}=require('playwright');
const assets=new Set(['hani-offline.html','hani-offline-shell.js','hani-offline-queue.js','hani-offline-workspace.js','ink496.js','hani-push-worker.js']);
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])test(name+' returning role: encrypted snapshot, offline reload, retry same operation and account switch', {timeout:90000},async()=>{
 let id='synthetic-owner',posted=[],lost=true,resultVersion=1;const committed=new Map();const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const f=u.pathname.slice(1);if(u.pathname==='/hani-portal.html'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><button id=haniOfflinePrepareButton>تجهيز العمل دون إنترنت</button><script src=/hani-offline-queue.js></script>')}if(assets.has(f)){res.setHeader('Content-Type',f.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');if(f!=='hani-push-worker.js')res.setHeader('X-Hani-Offline-Static','1');return res.end(fs.readFileSync(path.join(__dirname,'..',f)))}
 res.setHeader('Content-Type','application/json');if(u.pathname==='/api/signing/me')return res.end(JSON.stringify({id,school:'synthetic-school',role:'manager'}));if(u.pathname==='/api/signing/logout'&&req.method==='POST')return res.end(JSON.stringify({ok:true}));
 if(u.pathname==='/api/signing/attendance')return res.end(JSON.stringify([{version:1,state:{student:'synthetic-child',profile:{name:'PRIVATE_STUDENT_FIXTURE',grade:1,section:'A'},slots:[{teacher:'synthetic-owner',period:1,status:'unrecorded',subject:'علوم'},{teacher:'synthetic-owner',period:2,status:'unrecorded',subject:'رياضيات'},{teacher:'other',period:3,status:'unrecorded',subject:'لغتي'}]}}]));
 if(u.pathname==='/api/signing/attendance/period-workflow'&&req.method==='GET')return res.end(JSON.stringify({items:[],alerts:[],offlineReplay:true}));
 if(u.pathname==='/api/signing/attendance/period-workflow'&&req.method==='POST'){let d='';req.on('data',x=>d+=x);req.on('end',()=>{const b=JSON.parse(d);posted.push(b);const key=b.replay.key;if(!committed.has(key)){assert.equal(b.version,resultVersion);committed.set(key,++resultVersion);}if(lost){lost=false;res.statusCode=503;return res.end(JSON.stringify({error:'acknowledgment temporarily unavailable after commit'}));}return res.end(JSON.stringify({replayed:true,operationKey:key,version:committed.get(key)}))});return}
 res.statusCode=404;res.end('{}')});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,url='http://127.0.0.1:'+port;let browser;
 try{browser=await engine.launch();const context=await browser.newContext(),p=await context.newPage();await p.goto(url+'/hani-portal.html');
 const pass='synthetic-local-secret';assert.equal(await p.evaluate(()=>!!navigator.locks&&!!crypto.subtle),true);
 await p.locator('#haniOfflinePrepareButton').click();
 await p.locator('#haniOfflineLocalPass').waitFor({state:'hidden'});
 await p.waitForFunction(()=>document.getElementById('haniOfflinePrepareButton').dataset.offlineReady==='true');
 assert.equal(new URL(p.url()).pathname,'/hani-portal.html','online preparation never leaves the current page');
 await p.getByRole('button',{name:'تم',exact:true}).click();await p.locator('.hani-offline-preparation').waitFor({state:'detached'});assert.equal(await p.locator('.hani-offline-preparation').count(),0);
 assert.equal(await p.evaluate(()=>HaniOfflineQueue.hasVault()),true);
 await p.evaluate(()=>HaniOfflineQueue.unlockDevice());
 assert.equal((await p.evaluate(()=>HaniOfflineQueue.snapshot())).rows.length,2);
 await p.evaluate(()=>HaniOfflineQueue.lock());await p.goto(url+'/hani-offline.html');
 const stored=await p.evaluate(()=>new Promise((resolve,reject)=>{const q=indexedDB.open('hani-private-offline-v1',1);q.onsuccess=()=>{const db=q.result,r=db.transaction('vault').objectStore('vault').get('only');r.onsuccess=()=>{resolve({keys:Object.keys(r.result).sort(),raw:JSON.stringify(r.result),extractable:r.result.key?.extractable,algorithm:r.result.key?.algorithm?.name});db.close()};r.onerror=reject};q.onerror=reject}));
 assert.deepEqual(stored.keys,['cipher','iv','key','mode']);assert.equal(stored.extractable,false);assert.equal(stored.algorithm,'AES-GCM');assert.ok(!stored.raw.includes('PRIVATE_STUDENT_FIXTURE'));
 assert.ok(await p.evaluate(async()=>{await navigator.serviceWorker.ready;return !!(await (await caches.open('hani-offline-public-shell-v4')).match(location.origin+'/hani-offline.html'))}));
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller);if(name==='webkit'){await new Promise(r=>{server.close(r);server.closeAllConnections()});}else await context.setOffline(true);await p.reload();await p.locator('#passphrase').waitFor({state:'hidden'});await p.locator('#offlineWorkspace article').first().waitFor();assert.match(await p.locator('#offlineWorkspace').textContent(),/PRIVATE_STUDENT_FIXTURE/);
 await p.locator('#offlineWorkspace article').nth(0).locator('select').selectOption('absent');await p.locator('#offlineWorkspace article').nth(0).getByRole('button',{name:'حفظ محلي دون اتصال'}).click();await p.waitForFunction(()=>document.querySelectorAll('#offlineWorkspace article')[0].textContent.includes('لم يُرسل'));await p.locator('#offlineWorkspace article').nth(1).locator('select').selectOption('present');await p.locator('#offlineWorkspace article').nth(1).getByRole('button',{name:'حفظ محلي دون اتصال'}).click();await p.waitForFunction(()=>document.querySelectorAll('#offlineWorkspace article')[1].textContent.includes('لم يُرسل'));assert.equal(posted.length,0);
 id='different-account';if(name==='webkit'){await new Promise(r=>server.listen(port,'127.0.0.1',r));}else await context.setOffline(false);await p.evaluate(()=>window.dispatchEvent(new Event('online')));await new Promise(r=>setTimeout(r,400));assert.equal(posted.length,0);
 await p.locator('#queue').waitFor({state:'hidden'});id='synthetic-owner';await p.locator('#unlock').click();await p.waitForFunction(()=>!document.getElementById('sync').disabled);assert.equal(posted.length,1);await p.locator('#sync').click();await p.waitForFunction(()=>document.getElementById('records').textContent.includes('أكد الخادم'));await p.waitForFunction(()=>!document.getElementById('sync').disabled);assert.equal(posted.length,3);assert.equal(posted[0].replay.key,posted[1].replay.key);assert.equal(posted[1].student,'synthetic-child');assert.equal(posted[1].status,'absent');assert.equal(posted[2].period,2);assert.equal(posted[2].version,2);assert.notEqual(posted[2].replay.key,posted[1].replay.key);assert.equal(committed.size,2,'one committed side effect per operation key');assert.equal(resultVersion,3);
 // Logout is observed without intercepting its request. A trusted device
 // does not expose the previous account snapshot after an offline reload.
 await p.evaluate(()=>fetch('/api/signing/logout',{method:'POST'}));
 await p.locator('#queue').waitFor({state:'hidden'});
 if(name==='webkit'){await new Promise(r=>{server.close(r);server.closeAllConnections()});}else await context.setOffline(true);
 await p.reload();await p.waitForFunction(()=>document.getElementById('state').textContent.includes('الجهاز غير مجهز'));assert.equal(await p.locator('#queue').isVisible(),false);
 if(name==='webkit'){await new Promise(r=>server.listen(port,'127.0.0.1',r));}else await context.setOffline(false);
 // Legacy migration retains a pre-existing encrypted pending operation,
 // rejects an incorrect phrase and never re-enrolls over a queued draft.
 const legacy=await browser.newContext(), lp=await legacy.newPage();await lp.goto(url+'/hani-portal.html');
 const result=await lp.evaluate(async({pass,day})=>{const q=HaniOfflineQueue;await q.enroll(pass);await q.capture(day);const key=await q.enqueue({action:'mark',date:day,student:'synthetic-child',version:1,period:1,status:'absent'});q.lock();let wrong=false;try{await q.prepareDevice('wrong-legacy-phrase')}catch{wrong=true}const oldMode=await q.mode();await q.prepareDevice(pass);const mode=await q.mode(),items=(await q.list()).items;return {wrong,oldMode,mode,key,items};},{pass,day});
 assert.equal(result.wrong,true);assert.equal(result.oldMode,'legacy');assert.equal(result.mode,'device');assert.equal(result.items.length,1);assert.equal(result.items[0].id,result.key);assert.equal(result.items[0].state,'pending');assert.equal(posted.length,3);
 console.log('HANI_OFFLINE_ONE_TAP_DEVICE_KEY_MIGRATION_LOGOUT_PASS',name);

 }finally{if(browser)await browser.close();if(server.listening)await new Promise(r=>server.close(r))}
});
