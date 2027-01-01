'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pair,allowed,update,reportAction,filenamePeriod}=require('../extension/worker.js');
const {validate}=require('../windows/host.cjs');
const base='https://hather-ui.moe.gov.sa',route='/app-users-work-report';
function file(referrer,id){
 return {id,referrer,url:base+'/download',filename:'test'+id+'.xlsx',state:'complete',danger:'safe',exists:true,startTime:new Date().toISOString(),fileSize:1000};
}
test('origin and report-bound fresh XLSX downloads only',()=>{
 const x=file(base+route,1);
 assert(allowed(base+'/dashboard'));assert(!allowed(base+'.example.com/dashboard'));assert(pair(x,route,0));
 for(const change of [{state:'in_progress'},{referrer:base+'/Leaves-report'},{filename:'book.xlsm'},{fileSize:9000000},{finalUrl:'https://example.org/'},{url:'file:///tmp/test'},{danger:'uncommon'}])assert(!pair({...x,...change},route,0));
 assert(!pair(x,route,Date.now()+5000));assert(filenamePeriod('C:\\Downloads\\حضور (2026-12-28_2026-12-31).xlsx','2026-12-28','2026-12-31'));assert(!filenamePeriod('حضور (2026-12-27_2026-12-31).xlsx','2026-12-28','2026-12-31'));assert(!filenamePeriod('حضور (2026-12-28_2026-12-31) (2026-12-27_2026-12-31).xlsx','2026-12-28','2026-12-31'));assert(!filenamePeriod('test.xlsx','2026-12-28','2026-12-31'));
});
test('native host rejects mixed directories, duplicate files and invalid period',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-'));
 try{
 const request={action:'import',attendance:path.join(dir,'a.xlsx'),permissions:path.join(dir,'p.xlsx'),from:'2027-01-01',to:'2027-01-31'};
 for(const f of [request.attendance,request.permissions])fs.writeFileSync(f,'fixture');
 assert.equal(validate(request,dir).length,2);
 for(const patch of [{from:'2027-01-32'},{permissions:request.attendance},{attendance:path.join(os.tmpdir(),'x.xlsx')}])assert.throws(()=>validate({...request,...patch},dir));
 }finally{fs.rmSync(dir,{recursive:true})}
});
test('changed or ambiguous report controls fail closed',()=>{
 const button={innerText:'Excel',getClientRects:()=>[1],getAttribute:()=>null,click(){throw Error('ambiguous click')}};
 global.location={origin:base,pathname:route};
 global.document={querySelectorAll:q=>q.startsWith('input')?[{...button,value:'a'},{...button,value:'b'}]:[button,button],querySelector:()=>null};
 try{assert(!reportAction(route,'a','b','export'));assert(!reportAction(route,'a','c','view'))}
 finally{delete global.document;delete global.location}
});
test('single synthetic click pairs two unique reports and calls local host once',async()=>{
 const tabs=new Map(),files=[],sent=[],badges=[];
 let listener,nextId=0;
 global.chrome={
  tabs:{query:async()=>[{id:10,url:'http://127.0.0.1:8443/staff-reconciliation.html'}],update:async()=>{},create:async({url})=>{const id=++nextId;tabs.set(id,{id,url,status:'complete'});return tabs.get(id)},get:async id=>id===10?{url:'http://127.0.0.1:8443/staff-reconciliation.html',status:'complete'}:tabs.get(id),remove:async id=>tabs.delete(id)},
  scripting:{executeScript:async({args,target})=>{
   if(target.tabId===10)return [{result:args?{id:'a'.repeat(64),duplicate:false}:true}];
   if(args[0]==='snapshot')return [{result:{keys:[]}}];if(args[0]==='refresh')return [{result:true}];if(args[3]==='export'){const f=file(tabs.get(target.tabId).url,target.tabId);f.filename='test'+(files.length+1)+'('+args[1]+'_'+args[2]+').xlsx';files.push(f);listener(f)}return [{result:true}]}},
  action:{setBadgeText:async({text})=>badges.push(text),setTitle:async()=>{}},
  downloads:{onCreated:{addListener:f=>listener=f,removeListener:()=>listener=null},search:async({id})=>[files.find(f=>f.id===id)]},
  runtime:{sendNativeMessage:async(_,msg)=>{sent.push(msg);return {ready:true,ok:true,ticket:'f'.repeat(64)}}}
 };
 try{
 const tab={url:base+'/dashboard'};
 await Promise.all([update(tab),update(tab)]);
 assert.deepEqual(sent.map(m=>m.action),['ready','import']);assert.equal(sent[1].attendance,'test1('+sent[1].from+'_'+sent[1].to+').xlsx');assert.equal(sent[1].permissions,'test2('+sent[1].from+'_'+sent[1].to+').xlsx');
 assert.equal(tabs.size,0);assert.equal(listener,null);assert.equal(badges.at(-1),'✓');
 }finally{delete global.chrome}
});

test('unavailable intake fails before any download or native import',async()=>{
 let reportTabs=0,nativeImports=0,status;
 global.chrome={
  tabs:{query:async()=>[{id:10,url:'http://127.0.0.1:8443/staff-reconciliation.html'}],get:async()=>({url:'http://127.0.0.1:8443/unavailable',status:'complete'}),create:async()=>{reportTabs++;throw Error('unexpected report')}},
  action:{setBadgeText:async({text})=>status=text,setTitle:async()=>{}},
  runtime:{sendNativeMessage:async(_,r)=>{if(r.action==='import')nativeImports++;return {ready:true}}}
 };
 try{await update({url:base+'/dashboard'});assert.equal(reportTabs,0);assert.equal(nativeImports,0);assert.equal(status,'!')}finally{delete global.chrome}
});
