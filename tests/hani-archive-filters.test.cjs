'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('archive filters server-scoped categories and references and resets across account changes',async()=>{
 const file=path.join(__dirname,'..','hani-archive.js'),els=new Map();
 const node=(tag)=>({tag,children:[],dataset:{},value:'',textContent:'',
  append(...args){for(const item of args){this.children.push(item);if(this.tag==='select'&&this.children.length===1)this.value=item.value}},
  replaceChildren(...args){this.children=[];if(this.tag==='select')this.value='';this.append(...args)}});
 const document={createElement:node,createTextNode:text=>({text}),getElementById:id=>{if(!els.has(id))els.set(id,node(['year','kind'].includes(id)?'select':'div'));return els.get(id)}};
 const el=id=>document.getElementById(id),rows=[{category:'appreciation',created_at:'2026-12-16T00:00:00Z',record:'appreciation-example',version:3,filename:'appreciation-example-v3.pdf',bytes:100},{category:'paper-attendance',created_at:'2025-12-16T00:00:00Z',record:'paper-example',version:2,filename:'paper-example-v2.pdf',bytes:200}];
 let me={id:'manager-fixture',school:'one',role:'manager'};
 let wanted=null;const fetch=async url=>({ok:true,json:async()=>url.endsWith('/me')?{...me}:rows});
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{document,window:{addEventListener(){},HaniPdfPreview:{fetchBytes:async url=>{wanted=url;return new Uint8Array([37,80,68,70,45])},openBytes:async()=>({close(){}})}},navigator:{},fetch,Date,Intl,encodeURIComponent});
 await new Promise(r=>setImmediate(r));
 assert.deepEqual(el('rows').children.map(a=>a.dataset.category),['appreciation','paper-attendance']);
 el('kind').value='appreciation';el('kind').onchange();
 assert.equal(el('rows').children.length,1);
 assert.match(el('rows').children[0].textContent,/شهادة شكر/);
 await el('rows').children[0].children.find(x=>x.tag==='button').onclick();assert.match(wanted,/appreciation-example\/pdf\?version=3/);
 el('reference').value='EXAMPLE';el('reference').oninput();assert.equal(el('rows').children.length,1);
 await el('refresh').onclick();assert.equal(el('kind').value,'appreciation');assert.equal(el('reference').value,'EXAMPLE');
 el('year').value='2025';el('year').onchange();assert.equal(el('rows').children.length,0);
 me={...me,id:'second-manager'};await el('refresh').onclick();
 assert.equal(el('kind').value,'');assert.equal(el('reference').value,'');assert.equal(el('rows').children.length,2);
});
