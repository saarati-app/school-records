'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../hani-staff-ledger.js'),'utf8');
const body=source.slice(source.indexOf('async function loadDay(){'),source.indexOf('}function showWaiting(')+1);
class Node{
 constructor(tag=''){this.tag=tag;this.children=[];this.dataset={};this.textContent='';this.hidden=true}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 querySelector(tag){return this.all(x=>x.tag===tag)[0]||null}
 all(test){const out=[];for(const el of this.children)if(el instanceof Node){if(test(el))out.push(el);out.push(...el.all(test))}return out}
}
test('daily view includes absence only, existing IDs only, joint waiting classes grouped once under their absent teacher and date preserved',async()=>{
 const day='2027-02-07',nodes=new Map(),requests=[];
 const $=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)};
 $('from').value=day;$('teacher').options=['t1','t2','t3','cover'].map(value=>({value}));
 for(const [name,value] of [['dayLedgerLink','day'],['teacherLedgerLink','ledger']])$(name).href='https://school.example/hani-staff-ledger.html?view='+value+'&date=2026-12-22';
 const document={createElement:t=>new Node(t),createDocumentFragment:()=>new Node('fragment'),createTextNode:t=>t};
 const e=(teacher,kind,id)=>({teacher,kind,event_key:'event-'+id,from:day,to:day,draft:{id,approved:false,signed:1,total:2}});
 const a=e('t1','absence','a1'),b=e('t2','absence','a2'),l=e('t3','late','l3');
 const wait=(original,grade,reference,id)=>({date:day,period:1,grade,section:'أ',reference,subject:'رياضيات',original,cover:'cover',draft:{id,approved:true,signed:2,total:2}});
 const w1=wait('t1',1,'joint','w1'),w2=wait('t1',2,'joint','w2'),w3=wait('t2',5,'single','w3');
 const data={t1:{events:[a],waiting:[w1,w2]},t2:{events:[b],waiting:[w3]},t3:{events:[l],waiting:[]},cover:{events:[],waiting:[w1,w2,w3]}};
 const req=async(route,body)=>{requests.push([route,body]);const q=new URLSearchParams(route.split('?')[1]);return q.get('from')===day?data[q.get('teacher')]:{events:[],waiting:[]}};
 const env={$: $,URL,URLSearchParams,document,location:{href:'https://school.example/hani-staff-ledger.html'},owner:{role:'manager'},check:async()=>{},req,waitingOnly:false,nameOf:x=>x,labels:{absence:'غياب'},hijri:x=>x,notice:()=>{},Intl};
 await vm.runInNewContext(body+';loadDay()',env);
 const all=predicate=>$('rows').all(predicate),groups=all(x=>x.dataset.teacher);assert.deepEqual(groups.map(g=>g.dataset.teacher),['t1','t2']);
 for(const [g,ids] of [[groups[0],['a1','w1','w2']],[groups[1],['a2','w3']]])assert.deepEqual(g.all(x=>x.tag==='a').map(x=>new URL(x.href,env.location.href).searchParams.get('record')),ids);
 assert.equal(groups[0].all(x=>x.className==='day-teacher-waiting')[0].all(x=>x.tag==='p').length,1);
 assert.equal(all(x=>x.tag==='a').length,5);assert.ok(requests.every(([,post])=>post===undefined));
 assert.match($('teacherLedgerLink').href,/date=2027-02-07/);
 $('from').value='2027-02-08';await vm.runInNewContext(body+';loadDay()',env);
 assert.equal(all(x=>x.dataset.teacher).length,0);assert.match($('teacherLedgerLink').href,/date=2027-02-08/);
 assert.ok(requests.every(([,post])=>post===undefined));
});
