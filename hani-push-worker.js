'use strict';
// Only explicit public shell code is cached. Never store navigated HTML, API
// payloads, credentials, or attachments; never replay a request in this worker.
const CACHE='hani-offline-public-shell-v11',PREVIOUS=['hani-offline-public-shell-v10','hani-offline-public-shell-v9','hani-offline-public-shell-v8'];
const SHELL='/hani-offline.html';
const PREVIOUS_STATIC=[SHELL,'/hani-offline-shell.js','/hani-offline-queue.js','/hani-offline-workspace.js','/ink496.js'];
const STATIC=new Set([...PREVIOUS_STATIC,'/hani-native-records.js','/hani-native-records-frame.html']);
const NAV=new Set(['/','/hani-portal.html','/hani-sequential-ui.html','/hani-attendance-ui.html','/hani-teacher-followup.html','/hani-parent-day.html','/hani-messages.html','/hani-student-history.html','/hani-student-statistics.html','/hani-student-communications.html','/hani-timetable.html','/hani-notification-inbox.html','/hani-staff-ledger.html','/hani-archive.html','/hani-account-admin.html','/hani-account-recovery.html','/hani-v5-timetable.html','/hani-appreciation.html','/hani-school-notices.html','/hani-teacher-portfolio.html','/api/signing/v5/index.html','/api/signing/v5-original/index.html']);
const address=path=>new URL(path,self.location.origin).href;
const staticOK=(path,res,current=true)=>!!res?.ok&&!res.redirected&&res.headers.get('X-Hani-Offline-Static')==='1'&&(!current||res.headers.get('X-Hani-Offline-Static-Version')==='11')&&(res.headers.get('Content-Type')||'').startsWith(path.endsWith('.html')?'text/html':'text/javascript');
let preparation=null,refreshed=false; // worker-script revision validates fresh public bytes including bounded public body after integrated signed replay and encrypted archive
async function prepare(){
 if(preparation)return preparation;
 const p=(async()=>{const responses=await Promise.all([...STATIC].map(async path=>{
  const controller=new AbortController();let timer,res;try{res=await Promise.race([(async()=>{const r=await fetch(address(path),{credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});if(!staticOK(path,r))throw Error('Invalid versioned public offline resource: '+path);await r.clone().arrayBuffer();return r;})(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Public preparation network timeout: '+path))},11000)})]);}finally{clearTimeout(timer)}
  return [path,res];}));
  // Keep the freshly fetched approved public bytes for one bounded repair.
  // Only the current code cache is recreated; prior complete caches and all
  // private encrypted data are untouched.
  const write=async()=>{const cache=await caches.open(CACHE);for(const [path,res] of responses)await cache.put(address(path),res.clone());for(const path of STATIC)if(!staticOK(path,await cache.match(address(path))))throw Error('Public offline cache incomplete: '+path);};
  const oldCache=await caches.open(CACHE),old=await Promise.all([...STATIC].map(async path=>[path,await oldCache.match(address(path))]));const complete=old.every(([path,res])=>staticOK(path,res));
  const restore=async()=>{if(complete)for(const [path,res] of old)await oldCache.put(address(path),res.clone());};
  try{await write()}catch(e){if(!complete){await caches.delete(CACHE);await write();}else{await restore();try{await write()}catch(err){await restore();throw err;}}}refreshed=true;
 })();
 preparation=p;try{await p}finally{if(preparation===p)preparation=null}
}
// Installing/activating a worker must never wait for the public asset network,
// CacheStorage cleanup or a previous tab. Preparation verifies those separately.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>{e.waitUntil(Promise.race([Promise.resolve().then(()=>self.clients.claim()).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,2500))]));e.waitUntil(Promise.race([(async()=>{try{if((await caches.keys()).includes(CACHE))await prepare()}catch{}})(),new Promise(resolve=>setTimeout(resolve,2500))]));});
async function publicFallback(path){
 // A partial new cache is not usable; keep a verified prior public shell for
 // already prepared devices while the new release's assets are being saved.
 for(const name of [CACHE,...PREVIOUS]){try{const paths=name===CACHE||name.endsWith('-v10')?[...STATIC]:PREVIOUS_STATIC;if(!paths.includes(path))continue;const cache=await caches.open(name),all=await Promise.all(paths.map(p=>cache.match(address(p))));
  if(paths.every((p,i)=>staticOK(p,all[i],name===CACHE)&&all[i].headers.get('X-Hani-Offline-Static-Version')===name.split('-v').at(-1)))return all[paths.indexOf(path)];}catch{}}
 // If an optional native viewer asset was evicted after verified preparation,
 // preserve the complete exact-version core shell and existing encrypted queue.
 // Never substitute a partial core or a protected response.
 if(PREVIOUS_STATIC.includes(path))for(const name of [CACHE,...PREVIOUS]){try{const c=await caches.open(name),all=await Promise.all(PREVIOUS_STATIC.map(p=>c.match(address(p)))),version=name.split('-v').at(-1);if(PREVIOUS_STATIC.every((p,i)=>staticOK(p,all[i],false)&&all[i].headers.get('X-Hani-Offline-Static-Version')===version))return all[PREVIOUS_STATIC.indexOf(path)];}catch{}}
 return null;
}
// Observe only explicit authentication transitions, without intercepting or
// replaying the network request or accessing its body. Preserve queued data.
async function suspendTrustedDevice(role){let changed=false;
 const d=await new Promise((resolve,reject)=>{const r=indexedDB.open('hani-private-offline-v1',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('vault'))r.result.createObjectStore('vault')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 try{await new Promise((resolve,reject)=>{const tx=d.transaction('vault','readwrite');const s=tx.objectStore('vault'),get=s.get('device-trust');get.onsuccess=()=>{const trust=get.result;if(role&&role!=='manager'&&(!trust?.role||trust.role!==role))return;if(role==='manager'&&trust?.role&&trust.role!=='manager')return;s.put({enabled:false,until:0,epoch:crypto.randomUUID(),role:trust?.role},'device-trust');changed=true;};tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);})}finally{d.close()}
 if(changed)for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true}))client.postMessage({type:'hani-offline-device-locked',role});
}
// The browser may leave a service-worker network request unresolved when it
// switches offline during a reload. A bounded GET can fall back only to the
// verified public shell; never cache or return a private response on failure.
async function boundedNetwork(request,publicPath=null){
 if(self.navigator?.onLine===false)throw Error('Offline');
 const controller=new AbortController();let timer;
 try{return await Promise.race([(async()=>{const response=await fetch(request,{signal:controller.signal});if(publicPath&&response.status===200&&staticOK(publicPath,response)){await response.clone().arrayBuffer();}return response;})(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Public navigation network timeout'))},5000)})]);}
 finally{clearTimeout(timer)}
}
self.addEventListener('fetch',e=>{
 const request=e.request,u=new URL(request.url);
 if(request.method==='POST'&&u.origin===self.location.origin&&u.pathname==='/api/signing/multi-login'){e.respondWith((async()=>{const response=await fetch(request);if(response.ok){try{const role=(await response.clone().json()).role;if(role)await suspendTrustedDevice(role)}catch{}}return response})());return;}if(request.method==='POST'&&u.origin===self.location.origin&&['/api/signing/role-login','/api/signing/role-logout'].includes(u.pathname)){e.respondWith((async()=>{const response=await fetch(request);if(response.ok)await suspendTrustedDevice(request.headers.get('X-Hani-Role')).catch(()=>{});return response})());return;}if(request.method==='POST'&&u.origin===self.location.origin&&['/api/signing/login','/api/signing/logout'].includes(u.pathname)){e.waitUntil(suspendTrustedDevice(request.headers.get('X-Hani-Role')).catch(()=>{}));return;}
 if(request.method!=='GET'||u.origin!==self.location.origin||request.headers.has('Authorization'))return;
 const navigate=request.mode==='navigate';
 const staticPath=STATIC.has(u.pathname)&&!u.search;
 if(!staticPath&&!(navigate&&NAV.has(u.pathname)))return;
 e.respondWith((async()=>{
  // Requests are always sent normally first, including authentication checks.
  // A 401, 403 or 500 is NEVER replaced by a local authenticated page.
  try{const response=await boundedNetwork(request,staticPath?u.pathname:null);if(response.status!==503||response.headers.get('X-Hani-Maintenance')!=='1')return response;}catch{}
  const result=await publicFallback(staticPath?u.pathname:SHELL);
  return result||Response.error();
 })());
});
self.addEventListener('message',e=>{
 if(e.data?.type==='hani-offline-cache-version'&&e.ports?.[0])e.ports[0].postMessage({cacheVersion:CACHE});
 if(e.data?.type==='hani-offline-activate')e.waitUntil(self.skipWaiting());
 if(e.data?.type==='hani-offline-public-status'&&e.ports?.[0])e.waitUntil((async()=>{try{const c=await caches.open(CACHE),paths=[...STATIC],all=await Promise.all(paths.map(p=>c.match(address(p))));e.ports[0].postMessage({ok:refreshed&&paths.every((p,i)=>staticOK(p,all[i])),cacheVersion:CACHE,missing:paths.filter((p,i)=>!staticOK(p,all[i]))});}catch{e.ports[0].postMessage({ok:false,cacheVersion:CACHE});}})());
 if(e.data?.type==='hani-offline-prepare-public'&&e.ports?.[0])e.waitUntil(prepare().then(()=>e.ports[0].postMessage({ok:true,cacheVersion:CACHE}),err=>e.ports[0].postMessage({ok:false,error:String(err?.message||'prepare unavailable').slice(0,180)})));
});
self.addEventListener('push',e=>{let kind='inbox',role=null;try{const p=e.data?.json(),k=p?.kind;if(k==='tasks'||k==='test')kind=k;if(['manager','teacher','parent'].includes(p?.role))role=p.role}catch{}e.waitUntil(self.registration.showNotification('منظومتي المدرسية',{body:kind==='tasks'?'لديك مهام مدرسية مستحقة اليوم':kind==='test'?'تم تفعيل إشعارات الجهاز — رسالة اختبار':'لديك إشعار أو معاملة بحاجة إلى المتابعة',tag:'hani-'+kind,renotify:true,data:{kind,role}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const role=e.notification.data?.role,valid=['manager','teacher','parent'].includes(role),target=new URL(valid?'/hani-portal.html':'/',self.location.origin);target.searchParams.set('push',e.notification.data?.kind==='tasks'?'tasks':'inbox');if(valid)target.searchParams.set('role',role);const url=target.href;const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const existing=valid&&windows.find(c=>{const u=new URL(c.url);return u.origin===self.location.origin&&(u.searchParams.get('role')===role||role==='manager'&&u.pathname.startsWith('/api/signing/v5-original/'))});if(existing){await existing.navigate(url);await existing.focus()}else await self.clients.openWindow(url)})())});
