'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../hani-portal.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(role='parent'){
 const nodes=new Map(),events={},docEvents={},requests=[];
 const newNode=()=>({hidden:true,value:'',textContent:'',children:[],append(...x){this.children.push(...x)},prepend(x){this.children.unshift(x)},replaceChildren(...x){this.children=x},setAttribute(){},getAttribute(){return this.href}});
 const node=id=>{if(!nodes.has(id))nodes.set(id,newNode());return nodes.get(id)};
 let actor={id:'synthetic-account',role,school:'school'},count=3,interceptor,poll;
 const document={hidden:false,getElementById:node,createElement:newNode,createTextNode:String,addEventListener:(k,f)=>docEvents[k]=f};
 const window={addEventListener:(k,f)=>events[k]=f,setInterval:f=>{poll=f}};
 const location={href:'https://acceptance.example.test/hani-portal.html',search:'',hash:'',pathname:'/hani-portal.html'};
 const fetch=async url=>{requests.push(url);if(interceptor){const x=await interceptor(url);if(x)return x}
 return {ok:true,json:async()=>url.endsWith('/me')?{...actor}:url.endsWith('/notification-summary')?{count}:url.endsWith('/supervisor-access')?[]:{mode:'central'}}};
 vm.runInNewContext(source,{URL,URLSearchParams,location,history:{replaceState(){}},fetch,document,window});
 const nav=()=>node('links').children.find(x=>x.href==='/hani-notification-inbox.html');
 return {nav,requests,events,docEvents,document,poll:()=>poll(),setCount:n=>count=n,setActor:a=>actor=a,intercept:f=>interceptor=f};
}
test('authorized portal shows count of available notices, polls and hides it offline',async()=>{
 const f=fixture();await tick();assert.match(f.nav().textContent,/3 إشعارًا/);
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
