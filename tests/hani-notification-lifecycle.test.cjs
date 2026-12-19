'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {open}=require('../server-development/notification-inbox.cjs');
const source=fs.readFileSync(path.join(__dirname,'../hani-notification-inbox.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
  function node(){return {textContent:'',children:[],attributes:{},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},setAttribute(k,v){this.attributes[k]=v}}}
  const elements={status:node(),items:node(),refresh:node()}, win={},doc={},calls=[];
  const navigator={onLine:true};
  let timeout;
  let identity={id:'parent-a',role:'parent',school:'school-a'}, data=[{kind:'period-absence',date:'2026-12-19',student:'١٢٣٤٥٦٧٨٩٠',period:'2'}], interval, intercept;
  const document={hidden:false,getElementById:k=>elements[k],createElement:node,addEventListener:(k,f)=>doc[k]=f};
  const window={addEventListener:(k,f)=>win[k]=f,setInterval:f=>{interval=f},setTimeout:f=>{timeout=f;return 1},clearTimeout(){}};
  const fetch=async(url,options)=>{calls.push({url,options});if(intercept){const v=await intercept(url,options);if(v)return v}return {ok:true,json:async()=>url.endsWith('/me')?{...identity}:{items:data}}};
  vm.runInNewContext(source,{window,document,navigator,AbortController,fetch});
  return {elements,window:win,doc,document,navigator,calls,poll:()=>interval(),timeout:()=>timeout(),setIdentity:v=>identity=v,setData:v=>data=v,setIntercept:v=>intercept=v};
}
test('visible inbox polls, hides national-number-shaped identifiers, clears on offline and reloads on connection',async()=>{
  const f=fixture();await tick();
  assert.equal(f.elements.items.children.length,1);
  assert.match(f.elements.items.children[0].textContent,/الطالب/);
  assert.doesNotMatch(f.elements.items.children[0].textContent,/١٢٣٤٥٦٧٨٩٠/);
  assert.ok(f.calls.every(x=>x.options.cache==='no-store'&&x.options.credentials==='same-origin'));
  f.setData([]);await f.poll();assert.equal(f.elements.items.children.length,0);
  f.setData([{kind:'message',student:'opaque-id',date:'2026-12-19'}]);await f.poll();assert.equal(f.elements.items.children.length,1);
  f.navigator.onLine=false;f.window.offline();assert.equal(f.elements.items.children.length,0);
  f.navigator.onLine=true;await f.window.online();assert.equal(f.elements.items.children.length,1);
  f.document.hidden=true;f.doc.visibilitychange();assert.equal(f.elements.items.children.length,0);
  const before=f.calls.length;await f.poll();assert.equal(f.calls.length,before);
  f.document.hidden=false;await f.doc.visibilitychange();await tick();assert.equal(f.elements.items.children.length,1);
});
test('late stale response after pagehide cannot restore sensitive cards',async()=>{
  const f=fixture();await tick();
  let release,signal;f.setIntercept((url,options)=>url.endsWith('/notification-inbox')?new Promise(r=>{release=r;signal=options.signal}):null);
  const load=f.poll();await tick();assert.ok(release);
  f.window.pagehide();assert.equal(signal.aborted,true);assert.equal(f.elements.items.children.length,0);
  release({ok:true,json:async()=>({items:[{kind:'message',student:'stale',date:'2026-12-19'}]})});
  await load;assert.equal(f.elements.items.children.length,0);
});
test('change of authenticated account/school during read fails closed',async()=>{
  const f=fixture();await tick();
  f.setIntercept(async url=>{if(url.endsWith('/notification-inbox'))f.setIdentity({id:'parent-a',role:'parent',school:'other'});return null});
  await f.poll();assert.equal(f.elements.items.children.length,0);assert.match(f.elements.status.textContent,/تعذر/);
});
test('server removes only national-number-shaped student identifiers and preserves opaque synthetic IDs',async()=>{
  const c={release(){},async query(sql){if(sql.includes('SELECT id,school,role'))return {rowCount:1,rows:[{id:'parent-a',school:'school-a',role:'parent'}]};
    if(sql.includes('FROM hani_student_events'))return {rows:['1234567890','١٢٣٤٥٦٧٨٩٠','۱۲۳۴۵۶۷۸۹۰','opaque-id'].map(student=>({student,kind:'period-absence',period:'2'}))};return {rows:[]}}};
  const result=await open({connect:async()=>c}).list({id:'parent-a'});
  assert.equal(result.items.length,4);
  for(const item of result.items.slice(0,3)){assert.equal(Object.hasOwn(item,'student'),false);assert.equal(item.studentLabel,'الطالب')}
  assert.equal(result.items[3].student,'opaque-id');
  assert.equal(result.externalDelivery,false);
});

test('request timeout clears stale cards and aborts the read',async()=>{
  const f=fixture();await tick();
  let release,signal;f.setIntercept((url,options)=>url.endsWith('/notification-inbox')?new Promise(r=>{release=r;signal=options.signal}):null);
  const load=f.poll();await tick();f.timeout();assert.equal(signal.aborted,true);assert.equal(f.elements.items.children.length,0);assert.match(f.elements.status.textContent,/مهلة/);
  release({ok:true,json:async()=>({items:[{kind:'message',student:'stale'}]})});await load;assert.equal(f.elements.items.children.length,0);
});
