'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{hostedV5BootText}=require('../v5-original/boot492.js');
const shellPaths=['/hani-offline.html','/hani-offline-shell.js','/hani-offline-queue.js','/hani-offline-workspace.js','/ink496.js'];
function worker(){
 const handlers={},stored=new Map(),requests=[],deleted=[];
 let online=true,invalid=false,status=200,maintenance=false;
 const scope='https://school.example';
 const reply=(url,options)=>{
  requests.push({url:String(url?.url||url),options});
  if(!online)throw Error('offline');
  const path=new URL(String(url?.url||url)).pathname;
  if(shellPaths.includes(path))return new Response('STATIC '+path,{headers:{'Content-Type':path.endsWith('.html')?'text/html':'text/javascript','X-Hani-Offline-Static':invalid?'0':'1'}});
  return new Response('PRIVATE server response',{status,headers:maintenance?{'X-Hani-Maintenance':'1'}:{}});
 };
 const cache={put:async(k,v)=>stored.set(k,v),match:async k=>stored.get(k)?.clone()};
 const caches={open:async()=>cache,delete:async name=>{deleted.push(name);if(name==='hani-offline-public-shell-v7')stored.clear();},keys:async()=>['school-web-4.9.9.9','unrelated','hani-offline-public-shell-v3','hani-offline-public-shell-v4','hani-offline-public-shell-v5','hani-offline-public-shell-v6','hani-offline-public-shell-v7']};
 const self={location:{origin:scope},addEventListener:(e,fn)=>handlers[e]=fn,skipWaiting:async()=>{},clients:{claim:async()=>{}}};
 vm.runInNewContext(fs.readFileSync('hani-push-worker.js','utf8'),{URL,Response,self,caches,fetch:async(...a)=>reply(...a)});
 return {stored,requests,deleted,online:v=>online=v,invalid:v=>invalid=v,status:v=>status=v,maintenance:v=>maintenance=v,dispatch:(name,arg={})=>{let pending;handlers[name]({...arg,waitUntil:p=>pending=p,respondWith:p=>pending=p});return pending;},request:(path,method='GET',mode='navigate',headers={})=>({url:new URL(path,scope).href,method,mode,headers:new Headers(headers)})};
}
test('offline worker caches exact public shell only, fails closed on untagged response',async()=>{
 const w=worker();await w.dispatch('install');assert.equal(w.stored.size,5);
 assert.deepEqual([...w.stored.keys()].map(u=>new URL(u).pathname),shellPaths);
 assert.ok(w.requests.every(r=>r.options.credentials==='omit'&&r.options.redirect==='error'));
 await w.dispatch('activate');assert.deepEqual(w.deleted,['school-web-4.9.9.9','hani-offline-public-shell-v3','hani-offline-public-shell-v4','hani-offline-public-shell-v5']);
 const bad=worker();bad.invalid(true);await assert.rejects(bad.dispatch('install'),/Invalid public/);assert.equal(bad.stored.size,0);
});
test('all portal navigations are network-first; failures use static shell only; API, credentials, file and POST are never intercepted',async()=>{
 const w=worker();await w.dispatch('install');
 for(const path of ['/','/hani-parent-day.html','/hani-teacher-followup.html','/api/signing/v5/index.html','/api/signing/v5-original/index.html']){
  assert.match(await (await w.dispatch('fetch',{request:w.request(path)})).text(),/PRIVATE/);
  assert.equal(w.stored.size,5);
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
 assert.equal(w.stored.size,5);
});
test('hosted V5 legacy offline worker is retired without rewriting its raw asset on disk',()=>{
 const body=fs.readFileSync('v5-original/index.html');
 const modified=hostedV5BootText(body.toString(),'/api/signing/v5-original/index.html');
 assert.match(body.toString(),/register\('\.\/sw\.js'/);
 assert.doesNotMatch(modified,/register\('\.\/sw\.js'/);
 assert.match(modified,/register\('\/hani-push-worker\.js\?offline=7'/);
 assert.doesNotMatch(modified,/if\(!navigator.onLine\)\{location.href='\/hani-offline.html'/);assert.match(modified,/HaniOfflinePrepare.show\(offlineButton19\)/);
 assert.equal(hostedV5BootText(body.toString(),'/index.html'),body.toString());assert.throws(()=>hostedV5BootText('let ready19=false,','/api/signing/v5-original/index.html'));
});
