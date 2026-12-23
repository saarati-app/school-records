'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium,webkit}=require('playwright');
const files=['hani-offline.html','hani-offline-shell.js','hani-offline-queue.js','hani-offline-workspace.js','ink496.js'];
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f));
const raw='/api/signing/v5-original/index.html';
const html=role=>'<!doctype html><html dir="rtl"><head><meta charset="UTF-8"></head><body><section id="home"><h1>سجلاتي المدرسية</h1><input id="retained" value="unsaved"></section>'+ (role==='manager'?'<div class="nav"></div><script>window.schoolStorage492={};</script>':'') +'<script src="/hani-view-guard.js"></script><script src="/hani-offline-queue.js"></script></body></html>';
for(const [engineName,engine] of [['Chromium',chromium],['WebKit',webkit]])test(engineName+' cold offline route, role-aware prepared records, real encrypted vault and logout',async()=>{
 const browser=await engine.launch({headless:true,...(engineName==='Chromium'?{args:['--no-sandbox']}: {})});
 try{
 for(const entryRole of ['manager','teacher','parent','manager-empty']){const role=entryRole==='manager-empty'?'manager':entryRole,empty=entryRole==='manager-empty';
  const actor={id:'fixture-'+role,school:'test-school',role};let logout=false,unexpectedPosts=0,timetableCalls=0;
  const profile={name:'طالب تجريبي خاص',grade:1,section:'أ'};
  const state={student:'student1',profile,slots:[{teacher:actor.id,period:1,subject:'رياضيات',status:'present'}]};
  const timetableReference=()=>{const kinds=['assembly','lesson','lesson','lesson','break','lesson','lesson','lesson','lesson'];let n=0;const fmt=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');const periods=kinds.map((kind,i)=>({slot:i+1,kind,period:kind==='lesson'?++n:null,label:kind==='lesson'?'الحصة '+n:kind==='assembly'?'الطابور':'الفسحة',start:fmt(410+i*30),end:fmt(440+i*30)}));const own=role==='teacher',ownId=own?actor.id:'teacher1',a=['A','B'];const subjects=own?{A:{name:'رياضيات',short:'رياضيات',color:'#c6e4ff',ink:'#111111'}}:{A:{name:'رياضيات',short:'رياضيات',color:'#c6e4ff',ink:'#111111'},B:{name:'علوم خاصة',short:'علوم أخرى',color:'#ffdfab',ink:'#111111'}};const grades=[{grade:1,label:'الصف الأول',lessons:Array.from({length:5},()=>[null,'A',own?null:'B',null,null,null,null,null,null])},{grade:2,label:'الصف الثاني',lessons:Array.from({length:5},()=>[null,'A',null,null,null,null,null,null,null])}];const assignments=[{grade:1,key:'A',account:ownId},{grade:2,key:'A',account:ownId},...(!own?[{grade:1,key:'B',account:'teacher2'}]:[])];return {schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects,grades,assignments,...(!own?{originalPdf:'PRIVATE_PDF_EXCLUDED'}:{})};};
  const workflow={offlineReplay:true,items:role==='parent'?[{id:'notice1',student:'student1',studentName:profile.name,period:1,status:'parent-notified',fields:{attendanceStatus:'absent',note:'إفادة خاصة'}}]:[]};
  const server=http.createServer((req,res)=>{
   const u=new URL(req.url,'http://localhost');if(req.method==='POST'&&!['/api/signing/logout','/api/signing/login'].includes(u.pathname))unexpectedPosts++;const json=(v,code=200)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(v))};
   if(files.includes(u.pathname.slice(1))){const f=u.pathname.slice(1),type=f.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8';res.writeHead(200,{'content-type':type,'X-Hani-Offline-Static':'1','X-Hani-Offline-Static-Version':'10','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});return res.end(read(f));}
   if(u.pathname==='/hani-push-worker.js'&&u.searchParams.get('offline')==='9'){res.writeHead(200,{'content-type':'text/javascript'});return res.end("self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{if(new URL(e.request.url).pathname==='/hani-offline-workspace.js')e.respondWith(new Response('OLD PUBLIC SCRIPT',{headers:{'Content-Type':'text/javascript','X-Hani-Offline-Static':'1'}}));});self.addEventListener('message',e=>{if(!e.ports?.[0])return;e.waitUntil((async()=>{const c=await caches.open('hani-offline-public-shell-v9');if(e.data==='seed-prior'){for(const p of ['/hani-offline.html','/hani-offline-shell.js','/hani-offline-queue.js','/hani-offline-workspace.js','/ink496.js']){const address=new URL(p,self.location.origin).href,r=await fetch(address,{credentials:'omit',cache:'no-store'}),h=new Headers(r.headers);h.set('X-Hani-Offline-Static-Version','9');await c.put(address,new Response(await r.arrayBuffer(),{headers:h}));}}e.ports[0].postMessage((await c.keys()).length)})());});");}
   if(['/hani-push-worker.js','/hani-view-guard.js'].includes(u.pathname)){res.writeHead(200,{'content-type':'text/javascript'});return res.end(read(u.pathname.slice(1)));}
   if(u.pathname==='/api/signing/me')return logout?json({},401):json(actor);
   if(u.pathname==='/api/signing/project-owner/access')return role==='manager'?json({allowed:true,nativeV5:true}):json({},403);
   if(u.pathname==='/api/signing/v5-timetable-reference'){timetableCalls++;if(role==='parent')return json({},403);const reference=timetableReference();return json({actor:actor.id,revision:6,reference,approvedReference:role==='teacher'?reference:null,approvedEffective:'2026-12-20',accounts:role==='teacher'?[{id:actor.id,role:'teacher',name:'معلم الحصص الخاص',color:'#aadddd'}]:[{id:'teacher1',role:'teacher',name:'معلم الحصص الخاص',color:'#aadddd'},{id:'teacher2',role:'teacher',name:'معلم آخر خاص',color:'#ddaaaa'}]});}
   if(u.pathname==='/api/signing/logout'){logout=true;return json({ok:true});}if(u.pathname==='/api/signing/login'){actor.id='different-actor';return json({ok:true});}
   if(u.pathname==='/api/signing/attendance/period-workflow')return req.method==='GET'?json(workflow):json({},409);
   if(u.pathname==='/api/signing/attendance')return json(empty?[]:[{state,version:1}]);
   if(u.pathname==='/api/signing/attendance/lessons')return json([{grade:1,section:'أ',period:1,subject:'رياضيات',students:[{student:'student1',name:profile.name,version:1,status:'present'}]}]);
   if(u.pathname==='/api/signing/offline/records')return json({offlineReplay:true,role,teachers:[{account:'teacher1',displayName:'معلم تجريبي خاص'}],records:[]});
   if(u.pathname==='/healthz')return json({ok:true});
   if([raw,'/hani-portal.html'].includes(u.pathname)){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html(role));}
   return json({},404);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,origin='http://127.0.0.1:'+port;
  const context=await browser.newContext({viewport:{width:role==='parent'?390:1024,height:768},serviceWorkers:'allow',hasTouch:true});
  try{
   const page=await context.newPage(),goOffline=async()=>{if(engineName==='WebKit'){await new Promise(r=>{server.close(r);server.closeAllConnections()});await page.evaluate(()=>window.dispatchEvent(new Event('offline')));}else await context.setOffline(true);},goOnline=async()=>{if(engineName==='WebKit'){await new Promise(r=>server.listen(port,'127.0.0.1',r));await page.evaluate(()=>window.dispatchEvent(new Event('online')));}else await context.setOffline(false);},entry=role==='manager'?raw:'/hani-portal.html';await page.goto(origin+entry);
   await page.evaluate(async account=>{
    const q=HaniOfflineQueue;await q.prepareDevice();if(account.role==='manager'){const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('school-records-durable-492',1);r.onupgradeneeded=()=>r.result.createObjectStore('snapshots');r.onsuccess=()=>resolve(r.result);r.onerror=reject});const stamp=owner=>new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite'),st=tx.objectStore('snapshots');st.put({owner,revision:1},'central-sync-base-v1');st.put({rev:1,json:JSON.stringify({schema:1,staff:[{id:'teacher1',name:'معلم محلي خاص'}],events:[]})},'current');tx.oncomplete=resolve;tx.onerror=reject});await stamp({...account,id:'different-owner'});const original=IDBObjectStore.prototype.get,seen=[];IDBObjectStore.prototype.get=function(key){if(this.name==='snapshots')seen.push(key);return original.call(this,key)};let denied=false;try{await q.captureOwnerDrafts()}catch{denied=true}finally{IDBObjectStore.prototype.get=original}if(!denied||seen.includes('current'))throw Error('raw snapshot accessed before exact owner stamp');await stamp(account);db.close();}localStorage.removeItem('hani-offline-device-prepared-v1');await q.capture(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date()));q.lock();
    const reg=await navigator.serviceWorker.register('/hani-push-worker.js?offline=9',{scope:'/',updateViaCache:'none'});await navigator.serviceWorker.ready;
    const count=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('v8 seed timeout')),10000),channel=new MessageChannel();channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data)};reg.active.postMessage('seed-prior',[channel.port2])});if(count!==5)throw Error('old worker cache fixture incomplete');
   },actor);
   // Verify persistence in the genuine legacy worker after a normal navigation, before requesting upgrade.
   await page.reload({waitUntil:'domcontentloaded'});
   const beforeUpgrade=await page.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('v8 read timeout')),10000),channel=new MessageChannel();channel.port1.onmessage=e=>{clearTimeout(timer);resolve({count:e.data,active:reg.active.scriptURL})};reg.active.postMessage('prior-count',[channel.port2]);})});
   assert.ok(beforeUpgrade.active.endsWith('?offline=9')&&beforeUpgrade.count===5,JSON.stringify(beforeUpgrade));
   await page.evaluate(()=>localStorage.setItem('hani-offline-device-prepared-v1','1'));await page.reload({waitUntil:'domcontentloaded'});
   let evidence;for(let attempt=0;attempt<120;attempt++){evidence=await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration('/'),c=await caches.open('hani-offline-public-shell-v10'),v8=await caches.open('hani-offline-public-shell-v9');return {active:r?.active?.scriptURL||'',controller:!!navigator.serviceWorker.controller,current:(await c.keys()).length,prior:(await v8.keys()).length};});if(evidence.active.endsWith('?offline=10')&&evidence.controller&&evidence.current===5&&evidence.prior===5)break;await page.waitForTimeout(250);}assert.ok(evidence.active.endsWith('?offline=10')&&evidence.controller&&evidence.current===5&&evidence.prior===5,JSON.stringify(evidence));assert.equal(unexpectedPosts,0);assert.equal(actor.id,'fixture-'+role);assert.equal(logout,false);
   assert.equal(await page.evaluate(async()=> (await (await caches.open('hani-offline-public-shell-v9')).keys()).length),5);
   const cached=await page.evaluate(async()=>{const c=await caches.open('hani-offline-public-shell-v10');return (await c.keys()).map(r=>new URL(r.url).pathname).sort()});
   assert.deepEqual(cached,[...files].map(f=>'/'+f).sort());
   if(role!=='parent'){for(let i=0;i<80&&timetableCalls===0;i++)await page.waitForTimeout(100);assert.ok(timetableCalls>0,'already-prepared timetable was not fetched');await page.waitForTimeout(750);}else assert.equal(timetableCalls,0);
   await goOffline();
   await page.locator('#hani-network-notice').waitFor({state:'visible'});
   assert.equal(page.url(),origin+entry);assert.equal(await page.locator('#retained').inputValue(),'unsaved');
   await page.reload({waitUntil:'domcontentloaded'});assert.equal(page.url(),origin+entry);
   await page.locator('#offlineNav').waitFor({state:'visible'});await page.locator('#dailyTiles .tile').first().waitFor();
   assert.equal(await page.locator('html').getAttribute('data-hani-network'),'offline');
   assert.equal(await page.locator('#offlineNav button').count(),3);
   assert.match(await page.locator('#offlineRole').textContent(),new RegExp(role==='manager'?'مدير المدرسة':role==='teacher'?'بوابة المعلم':'بوابة ولي الأمر'));
   const layout=await page.locator('main').evaluate(m=>({w:m.getBoundingClientRect().width,body:window.innerWidth,overflow:document.documentElement.scrollWidth}));assert.ok(layout.w>=layout.body*.95&&layout.overflow<=layout.body+1,JSON.stringify(layout));
   assert.equal(await page.locator('#offlineWorkspace').isVisible(),false);
   if(role!=='parent'){const tile=page.locator('#dailyTiles [data-offline-tile=timetable]');assert.equal(await tile.getAttribute('aria-disabled'),null);await tile.click();await page.locator('#offlineTimetableGrid').waitFor();assert.match(await page.locator('#offlineTimetableGrid').innerText(),/رياضيات/);const saved=await page.evaluate(()=>HaniOfflineQueue.timetable());assert.equal(saved.reference,undefined);assert.ok(!JSON.stringify(saved).includes('PRIVATE_PDF_EXCLUDED'));if(role==='manager'){await page.locator('#offlineTimetable select[aria-label="طريقة عرض الجدول"]').selectOption('teachersAll');assert.match(await page.locator('#offlineTimetableGrid').innerText(),/الصف الأول \/ الصف الثاني/);assert.match(await page.locator('#offlineTimetableGrid').innerText(),/معلم آخر خاص/);}else{assert.doesNotMatch(await page.locator('#offlineTimetableGrid').innerText(),/معلم آخر خاص|علوم أخرى/);assert.equal(saved.roster.length,1);}assert.equal(await page.locator('#offlineTimetable button').count(),0);await page.locator('#offlineNav [data-view=home]').click();assert.equal(await page.locator('#offlineTimetableGrid').count(),0);}else assert.equal(await page.locator('#dailyTiles [data-offline-tile=timetable]').count(),0);
   if(empty){assert.equal(await page.locator('#dailyTiles [data-offline-tile=attendance]').getAttribute('aria-disabled'),'true');await page.locator('#dailyTiles [data-offline-tile=signatures]').click();await page.locator('#offlineRequestTeacher').selectOption('teacher1');await page.locator('#offlineRequestBody').fill('طلب توقيع معلم دون وجود حضور طلاب');await page.locator('#offlineRequestQueue').click();}else{
   await page.locator('#dailyTiles [data-offline-tile=attendance]').click();await page.locator('#offlineRows article').first().waitFor();
   assert.match(await page.locator('#offlineRows article').first().innerText(),/طالب تجريبي خاص/);
   if(role==='manager')await page.locator('#offlineRows article select').first().selectOption('absent');
   if(role==='parent')await page.locator('#offlineRows article textarea').first().fill('رد محلي');
   await page.getByRole('button',{name:'حفظ محلي دون اتصال',exact:true}).click();}
   await page.waitForFunction(()=>document.querySelector('#homeQueueCount')?.textContent.includes('1'));
   await page.locator('#offlineNav [data-view=home]').click();
   assert.equal(await page.locator('#offlineWorkspace').isVisible(),false);
   await page.locator('#dailyTiles [data-offline-tile=operations]').click();
   await page.locator('#records li').first().waitFor();
   assert.match(await page.locator('#queueCounts').textContent(),/بانتظار الإرسال: 1/);
   await page.locator('#offlineBack').click();await page.locator('#dailyTiles').waitFor();
   await page.locator('#offlineNav [data-view=favorites]').click();assert.equal(await page.locator('#favoriteTiles .tile').first().isVisible(),true);
   await page.locator('#offlineNav [data-view=settings]').click();await page.locator('#lock').waitFor();
   if(empty){await page.evaluate(async()=>{const d=await new Promise((resolve,reject)=>{const r=indexedDB.open('hani-private-offline-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=reject});await new Promise((resolve,reject)=>{const tx=d.transaction('vault','readwrite'),st=tx.objectStore('vault'),r=st.get('device-trust');r.onsuccess=()=>st.put({...r.result,until:Date.now()-1},'device-trust');tx.oncomplete=resolve;tx.onerror=reject});d.close()});}else{await goOnline();await page.evaluate(path=>fetch(path,{method:'POST'}),role==='teacher'?'/api/signing/login':'/api/signing/logout');await page.locator('#queue').waitFor({state:'hidden'});assert.equal(await page.locator('#offlineRows').count(),0);await goOffline();}
   await page.reload({waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelector('#state')?.textContent.includes('غير مجهز'));
   assert.equal(await page.locator('#offlineNav').isVisible(),false);assert.equal(await page.locator('#dailyTiles .tile').count(),0);assert.equal(await page.getByText(profile.name,{exact:true}).count(),0);
  }finally{await context.close();await new Promise(r=>server.close(r));}
 }
 }finally{await browser.close();}
});
