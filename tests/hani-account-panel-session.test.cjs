'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('blurred or disconnected account panel clears credentials and never displays a stale roster',async()=>{
 const items=new Map(),win=new Map(),doc=new Map(),counts={get:0,post:0};
 const node=()=>({value:'',children:[],hidden:false,replaceChildren(...x){this.children=x},append(...x){this.children.push(...x)}});
 const get=id=>{if(!items.has(id))items.set(id,node());return items.get(id)};
 const document={hidden:false,createElement:node,getElementById:get,addEventListener:(name,fn)=>doc.set(name,fn)};
 const window={addEventListener:(name,fn)=>win.set(name,fn)},navigator={onLine:true};
 let actor={id:'old-synthetic',role:'manager',school:'sandbox-1'},hold,seen;
 const delayed=new Promise(r=>hold=r),requestSeen=new Promise(r=>seen=r);
 const response=data=>({ok:true,json:async()=>data});
 const fetch=async (p,o)=>{
  if(p.endsWith('/me'))return response({...actor});
  if(o.method==='POST'){counts.post++;return response({ok:true})}
  if(++counts.get===1){seen();await delayed;return response([{id:'old-staff',role:'teacher',active:true}])}
  return response({manager:actor.id,accounts:[{id:'new-staff',role:'teacher',active:true}]});
 };
 vm.runInNewContext(fs.readFileSync('hani-account-admin.js','utf8'),{fetch,window,document,navigator,confirm:()=>true});
 await requestSeen;
 get('password').value='synthetic-secret';get('id').value='old-staff';
 document.hidden=true;doc.get('visibilitychange')();hold();
 await new Promise(r=>setImmediate(r));
 assert.equal(get('panel').hidden,true);assert.equal(get('password').value,'');assert.equal(get('id').value,'');assert.equal(get('rows').children.length,0);
 actor={id:'new-synthetic',role:'manager',school:'sandbox-2'};
 document.hidden=false;doc.get('visibilitychange')();
 await new Promise(r=>setImmediate(r));
 assert.equal(get('panel').hidden,false);assert.match(get('rows').children[0].textContent,/new-staff/);
 navigator.onLine=false;win.get('offline')();
 assert.equal(get('panel').hidden,true);assert.equal(get('rows').children.length,0);assert.equal(counts.post,0);
 navigator.onLine=true;win.get('online')();await new Promise(r=>setImmediate(r));
 assert.equal(get('panel').hidden,false);assert.equal(counts.post,0);
});

test('a roster returned by another manager is not displayed',async()=>{
 const fields=new Map();
 const el=id=>{if(!fields.has(id))fields.set(id,{value:'',children:[],replaceChildren(){this.children=[]},append(x){this.children.push(x)}});return fields.get(id)};
 const document={hidden:false,getElementById:el,addEventListener(){},createElement:()=>({})};
 const window={addEventListener(){}},navigator={onLine:true};
 const fetch=async p=>({ok:true,json:async()=>p.endsWith('/me')?{id:'manager-a',role:'manager'}:{manager:'manager-b',accounts:[{id:'private-b'}]}});
 vm.runInNewContext(fs.readFileSync('hani-account-admin.js','utf8'),{fetch,window,document,navigator});
 await new Promise(r=>setImmediate(r));
 assert.equal(el('panel').hidden,true);assert.deepEqual(el('rows').children,[]);
});
