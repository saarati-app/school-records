const CACHE='school-web-2.7';
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon.png','./supervisor-qr.png','./portal-config.js','./records-bridge27.js'];
const urls=ASSETS.map(p=>new URL(p,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(urls.map(u=>new Request(u,{cache:'reload'})));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{await self.clients.claim();for(const k of await caches.keys())if(k.startsWith('school-web-')&&k!==CACHE)await caches.delete(k)})()));
self.addEventListener('message',e=>{if(e.data==='OFFLINE_CHECK')e.waitUntil((async()=>{try{const c=await caches.open(CACHE);const matches=await Promise.all(urls.map(u=>c.match(u)));e.ports[0]?.postMessage({ready:matches.every(Boolean),version:'2.7'})}catch{e.ports[0]?.postMessage({ready:false,version:'2.7'})}})())});
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url),scope=new URL(self.registration.scope);if(r.method!=='GET'||u.origin!==scope.origin)return;const key=new URL(u.pathname,u.origin).href;const isMain=r.mode==='navigate'&&(key===urls[0]||key===urls[1]);if(!isMain&&!urls.includes(key))return;e.respondWith((async()=>{const c=await caches.open(CACHE);const hit=await c.match(isMain?urls[1]:key);if(hit)return hit;return fetch(r)})())});
