'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../hani-portal.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(role='parent',pathname='/hani-portal.html',firstInterceptor=null){
 const nodes=new Map(),events={},docEvents={},requests=[];
 const newNode=()=>({hidden:true,value:'',textContent:'',children:[],append(...x){this.children.push(...x)},prepend(x){this.children.unshift(x)},replaceChildren(...x){this.children=x},setAttribute(){},querySelector(){return null},getAttribute(){return this.href}});
 const node=id=>{if(!nodes.has(id))nodes.set(id,newNode());return nodes.get(id)};
 let actor={id:'synthetic-account',role,school:'school'},count=3,interceptor=firstInterceptor,poll,redirect;
 const document={body:{dataset:{}},hidden:false,getElementById:node,createElement:newNode,createTextNode:String,addEventListener:(k,f)=>docEvents[k]=f};
 let tabRole=null;const window={HaniRoleSession:{get role(){return tabRole},setActor:a=>{tabRole=a.role}},addEventListener:(k,f)=>events[k]=f,setInterval:f=>{poll=f}};
 const location={href:'https://acceptance.example.test/hani-portal.html',search:'',hash:'',pathname,replace:x=>redirect=x};
 const fetch=async url=>{requests.push(url);if(interceptor){const x=await interceptor(url);if(x)return x}
 return {ok:true,json:async()=>url.endsWith('/me')?{...actor}:url.endsWith('/notification-summary')?{count}:url.endsWith('/supervisor-access')?[]:{mode:'central'}}};
 vm.runInNewContext(source,{URL,URLSearchParams,location,history:{replaceState(){}},fetch,document,window});
 const nav=()=>node('links').children.find(x=>new URL(x.href||'/',location.href).pathname==='/hani-notification-inbox.html');
 return {nav,node,tabRole:()=>tabRole,redirect:()=>redirect,requests,events,docEvents,document,poll:()=>poll(),setCount:n=>count=n,setActor:a=>actor=a,intercept:f=>interceptor=f};
}
test('authorized portal shows count of available notices, polls and hides it offline',async()=>{
 const f=fixture();await tick();assert.equal(f.tabRole(),'parent');assert.match(f.nav().textContent,/3 إشعارًا/);
 f.setCount(0);await f.poll();assert.equal(f.nav().textContent,'مركز الإشعارات');
 f.setCount(5);await f.poll();assert.match(f.nav().textContent,/5 إشعارًا/);f.events.offline();assert.equal(f.nav().textContent,'مركز الإشعارات');
});
test('supervisor and student portals never fetch or show the notice summary',async()=>{
 for(const role of ['supervisor','student']){const f=fixture(role);await tick();assert.equal(f.nav(),undefined);assert.ok(!f.requests.some(x=>x.endsWith('/notification-summary')))}
});
test('session and school change during summary read clears the count',async()=>{
 const f=fixture();await tick();assert.match(f.nav().textContent,/3/);
 f.intercept(async url=>{if(url.endsWith('/notification-summary'))f.setActor({id:'synthetic-account',role:'parent',school:'other'});return null});
 await f.poll();assert.equal(f.nav().textContent,'مركز الإشعارات');
});

test('owner route waits for authorization and goes directly to raw V5, with no login flash',async()=>{
 let resolveAccess;const access=new Promise(r=>resolveAccess=r);
 const f=fixture('manager','/',async url=>url.endsWith('/project-owner/access')?access:null);
 await tick();assert.equal(f.node('login').hidden,true);assert.equal(f.redirect(),undefined);
 resolveAccess({ok:true,json:async()=>({allowed:true,nativeV5:true})});await tick();
 assert.equal(f.redirect(),'/api/signing/v5-original/index.html');assert.equal(f.node('login').hidden,true);
});
test('temporary connection failure is not a logout; true unauthorized response shows login',async()=>{
 const f=fixture();await tick();assert.equal(f.node('home').hidden,false);
 f.intercept(async url=>{if(url.endsWith('/me'))throw Error('temporary network');return null;});
 await f.events.focus();assert.equal(f.node('login').hidden,true);assert.match(f.node('status').textContent,/تعذر الاتصال/);
 f.intercept(async url=>url.endsWith('/me')?{ok:false,status:401,json:async()=>({error:'Unauthorized'})}:null);
 await f.events.focus();assert.equal(f.node('login').hidden,false);assert.equal(f.node('home').hidden,true);
});
