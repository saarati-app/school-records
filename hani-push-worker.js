'use strict';
// Only explicit public shell code is cached. Never store navigated HTML, API
// payloads, credentials, or attachments; never replay a request in this worker.
const CACHE='hani-offline-public-shell-v7';
const SHELL='/hani-offline.html';
const STATIC=new Set([SHELL,'/hani-offline-shell.js','/hani-offline-queue.js','/hani-offline-workspace.js','/ink496.js']);
const NAV=new Set(['/','/hani-portal.html','/hani-sequential-ui.html','/hani-attendance-ui.html','/hani-teacher-followup.html','/hani-parent-day.html','/hani-messages.html','/hani-student-history.html','/hani-student-statistics.html','/hani-student-communications.html','/hani-timetable.html','/hani-notification-inbox.html','/hani-staff-ledger.html','/hani-archive.html','/hani-account-admin.html','/hani-account-recovery.html','/hani-v5-timetable.html','/hani-appreciation.html','/hani-school-notices.html','/hani-teacher-portfolio.html','/api/signing/v5/index.html','/api/signing/v5-original/index.html']);
const address=path=>new URL(path,self.location.origin).href;
async function prepare(){
 const cache=await caches.open(CACHE);
 try{
  const responses=await Promise.all([...STATIC].map(async path=>{
   const res=await fetch(address(path),{credentials:'omit',cache:'no-store',redirect:'error'});
   const contentType=res.headers.get('Content-Type')||'';
   if(!res.ok||res.redirected||res.headers.get('X-Hani-Offline-Static')!=='1'||(path===SHELL?!contentType.startsWith('text/html'):!contentType.startsWith('text/javascript')))throw Error('Invalid public offline resource');
   return [path,res];
  }));
  for(const [path,res] of responses)await cache.put(address(path),res);
 }catch(error){await caches.delete(CACHE);throw error}
}
self.addEventListener('install',e=>e.waitUntil((async()=>{await prepare();await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 // Remove only historical project cache names known to contain old raw UI.
 const obsolete=new Set(['school-web-hani-v6-library-3','school-web-4.9.9.9']);
 for(const name of await caches.keys())if(obsolete.has(name)||(name.startsWith('hani-offline-public-shell-')&&name!==CACHE&&name!=='hani-offline-public-shell-v6'))await caches.delete(name);
 await self.clients.claim();
})()));
// Observe only explicit authentication transitions, without intercepting or
// replaying the network request or accessing its body. Preserve queued data.
async function suspendTrustedDevice(){
 const d=await new Promise((resolve,reject)=>{const r=indexedDB.open('hani-private-offline-v1',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('vault'))r.result.createObjectStore('vault')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 try{await new Promise((resolve,reject)=>{const tx=d.transaction('vault','readwrite');tx.objectStore('vault').put({enabled:false,until:0,epoch:crypto.randomUUID()},'device-trust');tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);})}finally{d.close()}
 for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true}))client.postMessage({type:'hani-offline-device-locked'});
}
self.addEventListener('fetch',e=>{
 const request=e.request,u=new URL(request.url);
 if(request.method==='POST'&&u.origin===self.location.origin&&['/api/signing/login','/api/signing/logout'].includes(u.pathname)){e.waitUntil(suspendTrustedDevice().catch(()=>{}));return;}
 if(request.method!=='GET'||u.origin!==self.location.origin||request.headers.has('Authorization'))return;
 const navigate=request.mode==='navigate';
 const staticPath=STATIC.has(u.pathname)&&!u.search;
 if(!staticPath&&!(navigate&&NAV.has(u.pathname)))return;
 e.respondWith((async()=>{
  // Requests are always sent normally first, including authentication checks.
  // A 401, 403 or 500 is NEVER replaced by a local authenticated page.
  try{const response=await fetch(request);if(response.status!==503||response.headers.get('X-Hani-Maintenance')!=='1')return response;}catch{}
  const cache=await caches.open(CACHE);
  const result=await cache.match(address(staticPath?u.pathname:SHELL));
  return result||Response.error();
 })());
});
self.addEventListener('message',e=>{if(e.data?.type==='hani-offline-cache-version'&&e.ports?.[0])e.ports[0].postMessage({cacheVersion:CACHE})});
self.addEventListener('push',e=>{let kind='inbox';try{const k=e.data?.json()?.kind;if(k==='tasks'||k==='test')kind=k}catch{}e.waitUntil(self.registration.showNotification('سجلاتي المدرسية',{body:kind==='tasks'?'لديك مهام مدرسية مستحقة اليوم':kind==='test'?'تم تفعيل إشعارات الجهاز — رسالة اختبار':'لديك إشعار أو معاملة بحاجة إلى المتابعة',tag:'hani-'+kind,renotify:true,data:{kind}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const url=new URL(e.notification.data?.kind==='tasks'?'/?push=tasks':'/?push=inbox',self.location.origin).href;const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const existing=windows.find(c=>new URL(c.url).origin===self.location.origin);if(existing){await existing.navigate(url);await existing.focus()}else await self.clients.openWindow(url)})())});
