'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {target,mount}=require('../hani-central-link.js');
const cfg={enabled:true,environment:'acceptance',origin:'https://acceptance.example.test'};
test('disabled by default',()=>{for(const c of [undefined,{}, {...cfg,enabled:false},{...cfg,environment:'production'}])assert.equal(target(c),null)});
test('acceptance portal and approved routes',()=>{assert.equal(target(cfg),'https://acceptance.example.test/hani-portal.html');assert.equal(target(cfg,'hani-attendance-ui.html'),'https://acceptance.example.test/hani-attendance-ui.html')});
for(const origin of ['http://acceptance.example.test','https://user:pass@example.test','https://example.test/path','https://example.test/?token=x','https://example.test/#x','https://school.github.io','not a url'])test('reject origin '+origin,()=>assert.equal(target({...cfg,origin}),null));
test('reject unapproved routes',()=>{for(const page of ['../admin','https://evil.test','api/signing/me','hani-portal.html?x=1'])assert.equal(target(cfg,page),null)});
test('mount only enabled safe link',()=>{const host={hidden:true,replaceChildren(a){this.child=a}},doc={getElementById:()=>host,createElement:()=>({})};assert.equal(mount(doc,{}),false);assert.equal(host.hidden,true);assert.equal(mount(doc,cfg),true);assert.equal(host.child.href,target(cfg));assert.equal(host.child.rel,'noopener noreferrer');assert.equal(host.hidden,false)});

const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const boot=fs.readFileSync(path.join(__dirname,'../boot492.js'),'utf8');
async function bootFixture(config,{missingApp=false,loadFailure=false}={}){
 const scripts=[],nodes=[],state={removed:false,failed:false};
 const app={before(el){nodes.push(el)}};
 const doc={baseURI:'https://example.test/school-records/',body:{append(){}},head:{append(s){scripts.push(s);if(!loadFailure)s.onload?.()}},querySelectorAll:()=>[],getElementById:id=>id==='app'?(missingApp?null:app):nodes.find(n=>n.id===id),createElement:tag=>({tag,style:{},remove(){state.removed=true},replaceChildren(a){this.child=a}})};
 const win={HANI_CENTRAL_CONFIG:config,HaniCentralLink:{target,mount},schoolStorage492:{start:async()=>{},foundationScope:async()=>({}),state:{revision:1},fail(){state.failed=true}},SchoolFoundation:{context:()=>({}),repository:()=>({})},addEventListener(){},removeEventListener(){}};
 await vm.runInNewContext(boot,{document:doc,window:win,URL,Error});
 return {scripts,nodes,state};
}
test('V5 boot unchanged with absent or disabled configuration',async()=>{for(const config of [undefined,{...cfg,enabled:false}]){const r=await bootFixture(config);assert.equal(r.scripts.length,0);assert.equal(r.nodes.length,0);assert.equal(r.state.removed,true);assert.equal(r.state.failed,false)}});
test('V5 mounts acceptance navigation after storage initialization',async()=>{const r=await bootFixture(cfg);assert.equal(r.scripts[0].src,'https://example.test/school-records/hani-central-link.js');assert.equal(r.nodes[0].child.href,target(cfg));assert.equal(r.nodes[0].hidden,false);assert.equal(r.state.removed,true)});
test('invalid acceptance origin leaves V5 interface unchanged',async()=>{const r=await bootFixture({...cfg,origin:'http://example.test'});assert.equal(r.nodes.length,0);assert.equal(r.state.removed,true)});
test('missing mount point does not prevent V5 boot',async()=>{const r=await bootFixture(cfg,{missingApp:true});assert.equal(r.nodes.length,0);assert.equal(r.state.failed,false);assert.equal(r.state.removed,true)});
test('bridge load failure does not block V5 boot',async()=>{const r=await bootFixture(cfg,{loadFailure:true});assert.equal(r.nodes.length,0);assert.equal(r.state.failed,false);assert.equal(r.state.removed,true)});

test('central HTTP boundary exposes readiness without school data and protects session routes',async()=>{
 const {serve}=require('../server-development/sequential-http.cjs');
 let verifies=0,ready=true;
 const auth={async verify(){verifies++;throw Object.assign(Error('Unauthorized'),{status:401})}};
 const server=serve({},auth,{'/hani-portal.html':{type:'text/html; charset=utf-8',body:'<html>synthetic acceptance</html>'}},{allowInsecureDevelopment:true,readiness:async()=>{if(!ready)throw Error('not ready')}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 try{
  const base='http://127.0.0.1:'+server.address().port;
  for(const endpoint of ['/healthz','/readyz']){
   const response=await fetch(base+endpoint);assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true});assert.equal(response.headers.get('cache-control'),'no-store');
  }
  assert.equal(verifies,0);
  ready=false;assert.equal((await fetch(base+'/readyz')).status,503);
  const portal=await fetch(base+'/hani-portal.html');assert.equal(portal.status,200);assert.equal(portal.headers.get('cache-control'),'no-store');
  const me=await fetch(base+'/api/signing/me');assert.equal(me.status,401);assert.equal(me.headers.get('cache-control'),'no-store');assert.equal(verifies,1);
 }finally{await new Promise(resolve=>server.close(resolve))}
});

test('V5 module entries route through login and contain only approved module names',()=>{const {entry,modules}=require('../hani-central-link.js');assert.equal(entry(cfg,'hani-attendance-ui.html'),'https://acceptance.example.test/hani-portal.html?module=hani-attendance-ui.html');assert.equal(entry(cfg,'../admin'),null);assert.equal(modules(cfg).length,8);assert.equal(modules({...cfg,enabled:false}).length,0);assert.equal(target({...cfg,origin:'https://school.github.io.'}),null)});
