'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{hostedV5BootText}=require('../v5-original/boot492.js');
const previousPaths=['/hani-offline.html','/hani-offline-shell.js','/hani-offline-queue.js','/hani-offline-workspace.js','/ink496.js'];const shellPaths=[...previousPaths,'/hani-native-records.js','/hani-native-records-frame.html'];
function worker(){
 const handlers={},stored=new Map(),prior=new Map(),prior10=new Map(),requests=[],deleted=[];
 let online=true,invalid=false,status=200,maintenance=false,hanging=false,hangingBody=false,bodyReads=0;
 const scope='https://school.example';
 const reply=(url,options)=>{
  requests.push({url:String(url?.url||url),options});
  if(!online)throw Error('offline');if(hanging)return new Promise(()=>{});
  const path=new URL(String(url?.url||url)).pathname;
  if(shellPaths.includes(path)){const response=new Response('STATIC '+path,{headers:{'Content-Type':path.endsWith('.html')?'text/html':'text/javascript','X-Hani-Offline-Static':invalid?'0':'1','X-Hani-Offline-Static-Version':'11'}});if(hangingBody){response.clone=()=>{bodyReads++;return {arrayBuffer:()=>new Promise(()=>{})}};}return response;}
  const response=new Response('PRIVATE server response',{status,headers:maintenance?{'X-Hani-Maintenance':'1'}:{}});if(hangingBody){response.clone=()=>{bodyReads++;return {arrayBuffer:()=>new Promise(()=>{})}};}return response;
 };
 const adapter=map=>({put:async(k,v)=>map.set(k,v),match:async k=>map.get(k)?.clone()});const cache=adapter(stored);
 const caches={open:async(name)=>name==='hani-offline-public-shell-v11'?cache:name==='hani-offline-public-shell-v10'?adapter(prior10):name==='hani-offline-public-shell-v9'?adapter(prior):adapter(new Map()),delete:async name=>{deleted.push(name);if(name==='hani-offline-public-shell-v11')stored.clear();},keys:async()=>[...(stored.size?['hani-offline-public-shell-v11']:[]),'school-web-4.9.9.9','unrelated','hani-offline-public-shell-v3','hani-offline-public-shell-v4','hani-offline-public-shell-v5','hani-offline-public-shell-v6','hani-offline-public-shell-v7','hani-offline-public-shell-v9']};
 const self={location:{origin:scope},addEventListener:(e,fn)=>handlers[e]=fn,skipWaiting:async()=>{},clients:{claim:async()=>{}}};
 vm.runInNewContext(fs.readFileSync('hani-push-worker.js','utf8'),{URL,Response,AbortController,self,caches,setTimeout:(fn,ms)=>setTimeout(fn,ms===5000?50:100),clearTimeout,fetch:async(...a)=>reply(...a)});
 return {stored,prior,prior10,requests,deleted,online:v=>online=v,invalid:v=>invalid=v,status:v=>status=v,maintenance:v=>maintenance=v,hanging:v=>hanging=v,hangingBody:v=>hangingBody=v,bodyReads:()=>bodyReads,dispatch:(name,arg={})=>{let pending;handlers[name]({...arg,waitUntil:p=>pending=p,respondWith:p=>pending=p});return pending;},request:(path,method='GET',mode='navigate',headers={})=>({url:new URL(path,scope).href,method,mode,headers:new Headers(headers)})};
}
async function prepare(w){let response;await w.dispatch('message',{data:{type:'hani-offline-prepare-public'},ports:[{postMessage:r=>response=r}]});return response}
test('worker activates independently and caches only exact-version public assets on explicit preparation',async()=>{
 const w=worker();await w.dispatch('install');await w.dispatch('activate');assert.equal(w.stored.size,0);assert.equal(w.requests.length,0);assert.deepEqual(w.deleted,[]);
 assert.equal((await prepare(w)).ok,true);assert.equal(w.stored.size,7);
 assert.deepEqual([...w.stored.keys()].map(u=>new URL(u).pathname),shellPaths);
 assert.ok(w.requests.every(r=>r.options.credentials==='omit'&&r.options.redirect==='error'));
 const bad=worker();bad.invalid(true);await bad.dispatch('install');await bad.dispatch('activate');assert.equal((await prepare(bad)).ok,false);assert.equal(bad.stored.size,0);
});
test('all portal navigations are network-first; failures use static shell only; API, credentials, file and POST are never intercepted',async()=>{
 const w=worker();await w.dispatch('install');assert.equal((await prepare(w)).ok,true);
 for(const path of ['/','/hani-parent-day.html','/hani-teacher-followup.html','/api/signing/v5/index.html','/api/signing/v5-original/index.html']){
  assert.match(await (await w.dispatch('fetch',{request:w.request(path)})).text(),/PRIVATE/);
  assert.equal(w.stored.size,7);
 }
 w.status(403);assert.equal((await w.dispatch('fetch',{request:w.request('/api/signing/v5/index.html')})).status,403);
 w.status(503);assert.equal((await w.dispatch('fetch',{request:w.request('/api/signing/v5/index.html')})).status,503);w.maintenance(true);assert.match(await (await w.dispatch('fetch',{request:w.request('/api/signing/v5/index.html')})).text(),/^STATIC \/hani-offline.html$/);w.maintenance(false);
 w.online(false);
 for(const path of ['/','/hani-parent-day.html','/hani-teacher-followup.html','/api/signing/v5/index.html','/api/signing/v5-original/index.html'])assert.match(await (await w.dispatch('fetch',{request:w.request(path)})).text(),/^STATIC \/hani-offline.html$/);
 for(const path of ['/api/signing/me','/api/signing/records','/api/signing/anything.pdf','/api/signing/v5/templates4985/identity-01.pdf','/api/signing/v5/index.html?token=secret']) {
  const p=w.dispatch('fetch',{request:w.request(path,'GET','cors')});assert.equal(p,undefined);
 }
 assert.equal(w.dispatch('fetch',{request:w.request('/','POST')}),undefined);
 assert.equal(w.dispatch('fetch',{request:w.request('/','GET','navigate',{Authorization:'Bearer secret'})}),undefined);
 assert.equal(w.dispatch('fetch',{request:w.request('https://other.example/')}),undefined);
 assert.equal(w.stored.size,7);
});
test('partial v11 never displaces a complete verified v9 public fallback',async()=>{const w=worker();for(const p of previousPaths)w.prior.set(new URL(p,'https://school.example').href,new Response('PREVIOUS '+p,{headers:{'Content-Type':p.endsWith('.html')?'text/html':'text/javascript','X-Hani-Offline-Static':'1','X-Hani-Offline-Static-Version':'9'}}));w.stored.set('https://school.example/hani-offline.html',new Response('PARTIAL',{headers:{'Content-Type':'text/html','X-Hani-Offline-Static':'1','X-Hani-Offline-Static-Version':'11'}}));w.online(false);const result=await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')});assert.match(await result.text(),/^PREVIOUS \/hani-offline.html$/);assert.equal(w.prior.size,5);});
test('hosted V5 legacy offline worker is retired without rewriting its raw asset on disk',()=>{
 const body=fs.readFileSync('v5-original/index.html');
 const modified=hostedV5BootText(body.toString(),'/api/signing/v5-original/index.html');
 assert.match(body.toString(),/register\('\.\/sw\.js'/);
 assert.doesNotMatch(modified,/register\('\.\/sw\.js'/);
 assert.match(modified,/register\('\/hani-push-worker\.js\?offline=11'/);
 assert.doesNotMatch(modified,/if\(!navigator.onLine\)\{location.href='\/hani-offline.html'/);assert.match(modified,/HaniOfflinePrepare.show\(offlineButton19\)/);
 assert.equal(hostedV5BootText(body.toString(),'/index.html'),body.toString());assert.throws(()=>hostedV5BootText('let ready19=false,','/api/signing/v5-original/index.html'));
});

test('v11 partial retains all seven exact public v10 resources including the native frame',async()=>{const w=worker();for(const p of shellPaths)w.prior10.set(new URL(p,'https://school.example').href,new Response('V10 '+p,{headers:{'Content-Type':p.endsWith('.html')?'text/html':'text/javascript','X-Hani-Offline-Static':'1','X-Hani-Offline-Static-Version':'10'}}));w.online(false);assert.match(await (await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')})).text(),/^V10 \/hani-offline.html$/);assert.match(await (await w.dispatch('fetch',{request:w.request('/hani-native-records-frame.html','GET','cors')})).text(),/^V10 \/hani-native-records-frame.html$/);assert.equal(w.prior10.size,7);});

test('a missing optional native asset never breaks a complete exact-version queue shell',async()=>{const w=worker();assert.equal((await prepare(w)).ok,true);w.stored.delete('https://school.example/hani-native-records-frame.html');w.online(false);assert.match(await (await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')})).text(),/^STATIC \/hani-offline.html$/);assert.equal((await w.dispatch('fetch',{request:w.request('/hani-native-records-frame.html','GET','cors')})).type,'error');w.stored.delete('https://school.example/hani-offline-queue.js');assert.equal((await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')})).type,'error');});

test('worker confirms exact complete public cache without reading private storage',async()=>{const w=worker();let r;await w.dispatch('message',{data:{type:'hani-offline-public-status'},ports:[{postMessage:x=>r=x}]});assert.equal(r.ok,false);assert.equal((await prepare(w)).ok,true);await w.dispatch('message',{data:{type:'hani-offline-public-status'},ports:[{postMessage:x=>r=x}]});assert.equal(r.ok,true);assert.equal(r.cacheVersion,'hani-offline-public-shell-v11');});

test('failed public content refresh leaves prior verified v11 shell intact; next prepare uses fresh bytes',async()=>{const w=worker();for(const p of shellPaths)w.stored.set(new URL(p,'https://school.example').href,new Response('OLD '+p,{headers:{'Content-Type':p.endsWith('.html')?'text/html':'text/javascript','X-Hani-Offline-Static':'1','X-Hani-Offline-Static-Version':'11'}}));w.invalid(true);assert.equal((await prepare(w)).ok,false);assert.equal(w.stored.size,7);w.online(false);assert.match(await (await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')})).text(),/^OLD/);w.online(true);w.invalid(false);assert.equal((await prepare(w)).ok,true);w.online(false);assert.match(await (await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')})).text(),/^STATIC/);});

test('hung navigation GET uses only the verified public fallback within bounded wait; private API is not intercepted',async()=>{const w=worker();assert.equal((await prepare(w)).ok,true);w.hanging(true);assert.match(await (await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')})).text(),/^STATIC \/hani-offline.html$/);assert.match(await (await w.dispatch('fetch',{request:w.request('/hani-offline-queue.js','GET','cors')})).text(),/^STATIC \/hani-offline-queue.js$/);assert.equal(w.dispatch('fetch',{request:w.request('/api/signing/me','GET','cors')}),undefined);assert.equal(w.stored.size,7);});

test('public shell headers with stalled body use verified public fallback; protected body is never buffered',async()=>{const w=worker();assert.equal((await prepare(w)).ok,true);w.hangingBody(true);const html=await w.dispatch('fetch',{request:w.request('/hani-offline.html')});assert.match(await html.text(),/^STATIC \/hani-offline.html$/);const js=await w.dispatch('fetch',{request:w.request('/hani-offline-queue.js','GET','cors')});assert.match(await js.text(),/^STATIC \/hani-offline-queue.js$/);assert.equal(w.bodyReads(),2);const privateResponse=await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')});assert.match(await privateResponse.text(),/^PRIVATE/);assert.equal(w.bodyReads(),2);w.status(403);assert.equal((await w.dispatch('fetch',{request:w.request('/api/signing/v5-original/index.html')})).status,403);assert.equal(w.bodyReads(),2);assert.equal(w.stored.size,7);});

test('public preparation rejects a stalled body without replacing verified prior cache',async()=>{const w=worker();assert.equal((await prepare(w)).ok,true);w.hangingBody(true);assert.equal((await prepare(w)).ok,false);assert.equal(w.stored.size,7);w.online(false);const fallback=await w.dispatch('fetch',{request:w.request('/hani-offline.html')});assert.match(await fallback.text(),/^STATIC \/hani-offline.html$/);});
