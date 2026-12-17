'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
function setup({response,hit=null}={}){
 const handlers={},writes=[];
 const cache={match:async()=>hit,put:async(k,v)=>writes.push([k,v])};
 const self={registration:{scope:'https://example.test/school-records/'},addEventListener:(name,fn)=>handlers[name]=fn};
 vm.runInNewContext(source,{self,URL,Request,caches:{open:async()=>cache},fetch:async()=>response||new Response('ok')});
 function request(p,opts={}){let pending;handlers.fetch({request:{url:new URL(p,self.registration.scope).href,method:'GET',headers:new Headers(),mode:'cors',...opts},respondWith:p=>pending=p});return pending}
 return {request,writes};
}
test('central API requests bypass legacy service worker',()=>{const s=setup();assert.equal(s.request('api/signing/me'),undefined);assert.equal(s.request('/api/signing/me'),undefined)});
test('authenticated asset requests bypass cache',()=>{const s=setup();assert.equal(s.request('index.html',{headers:new Headers({Authorization:'Bearer synthetic'})}),undefined)});
test('cross-origin requests bypass cache',()=>{const s=setup();assert.equal(s.request('https://other.test/index.html'),undefined)});
test('mutating requests bypass cache',()=>{const s=setup();assert.equal(s.request('index.html',{method:'POST'}),undefined)});
for(const directive of ['private','no-store','public, no-store'])test('response '+directive+' is not stored',async()=>{const s=setup({response:new Response('synthetic',{headers:{'Cache-Control':directive}})});assert.equal(await (await s.request('index.html')).text(),'synthetic');assert.equal(s.writes.length,0)});
test('public assets remain cacheable',async()=>{const s=setup();await s.request('index.html');assert.equal(s.writes.length,1)});
test('normal navigation refreshes public shell',async()=>{const s=setup();await s.request('index.html',{mode:'navigate'});assert.equal(s.writes.length,1)});
