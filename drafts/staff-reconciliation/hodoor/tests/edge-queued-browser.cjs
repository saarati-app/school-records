'use strict';
// Real Chromium DOM and browser download event, but only a local intercepted
// fixture: no official site connection, employee data, login, or native host.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {queueAction,download}=require('../extension/worker.js');
const base='https://hather-ui.moe.gov.sa',qpath='/exported-reports',routes=['/app-users-work-report','/Leaves-report'],names=['الحضور والانصراف لجميع الموظفين','الاستئذانات'];
const from='2026-12-28',to='2026-12-31';
const stamp=d=>`${d.getMonth()+1}/${d.getDate()}/${String(d.getFullYear()).slice(2)} ${d.getHours()%12||12}:${String(d.getMinutes()).padStart(2,'0')} ${d.getHours()<12?'AM':'PM'}`;
const fresh=()=>stamp(new Date()),old=stamp(new Date(Date.now()-3600000));
const meta=(kind,status='تم التصدير',requested=fresh(),modified=requested,format='اكسل')=>({kind,status,requested,modified,format});
const htmlQueue=`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body><button id="refresh">تحديث</button><table><thead><tr>${['نوع التقرير','حالة التقرير','نوع ملف التصدير','تاريخ الطلب','تاريخ التعديل','تحميل'].map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody></tbody></table><script>
 window.drawRows=(rows)=>{const tb=document.querySelector('tbody');tb.replaceChildren();for(const r of rows){const tr=document.createElement('tr');for(const k of ['kind','status','format','requested','modified']){const td=document.createElement('td');td.textContent=r[k];tr.append(td)}const td=document.createElement('td');if(r.status==='تم التصدير'){const a=document.createElement('a');a.textContent='تحميل';a.onclick=()=>{window.onQueueClick(r.kind);const a2=document.createElement('a');a2.href=URL.createObjectURL(new Blob(['synthetic spreadsheet fixture'],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));a2.download=r.kind+' (${from}_${to}).xlsx';a2.click();};td.append(a);if(r.duplicateLink)td.append(a.cloneNode(true));}tr.append(td);tb.append(tr)}};
 document.querySelector('#refresh').onclick=async()=>window.drawRows(await window.queueRefresh());
 window.queueSnapshot().then(window.drawRows);
 </script></body></html>`;
const htmlReport=i=>`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body>
 <mat-checkbox><input type="checkbox" checked><span>كل الجهات</span></mat-checkbox><mat-checkbox><input type="checkbox" checked><span>كل الموظفين</span></mat-checkbox><mat-radio-button><input type="radio" checked><span>تفصيلي</span></mat-radio-button>
 <mat-date-range-input><input value="1/1/2027"><input value="1/1/2027"></mat-date-range-input><div><button>عرض التقرير</button><button id="menu" aria-haspopup="menu" aria-expanded="false"><mat-icon>download</mat-icon>تصدير</button></div><div id="list" hidden><button role="menuitem" id="export">تصدير الكل Excel</button></div><script>
 document.querySelector('#menu').onclick=()=>{document.querySelector('#list').hidden=false;document.querySelector('#menu').setAttribute('aria-expanded','true')};document.querySelector('#export').onclick=()=>{window.requestExport(${i});};
 </script></body></html>`;
(async()=>{const browser=await chromium.launch({executablePath:process.env.TEST_BROWSER||'/tmp/chromium-hodoor',headless:true,args:['--no-sandbox']});let context;try{
 context=await browser.newContext({acceptDownloads:true,serviceWorkers:'block'});let rows=[meta(names[0],'تم التصدير',old),meta(names[1],'تم التصدير',old)],refreshes=0,requests=[],clicks=[];
 await context.exposeBinding('queueSnapshot',()=>rows);await context.exposeBinding('queueRefresh',()=>{if(++refreshes%2===0)rows=rows.map(r=>r.status==='قيد التصدير'?{...r,status:'تم التصدير',modified:fresh()}:r);return rows;});
 await context.exposeBinding('requestExport',(_,i)=>{requests.push(i);rows.unshift(meta(names[i],'قيد التصدير'));});await context.exposeBinding('onQueueClick',(_,kind)=>clicks.push(kind));
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();return routes.includes(u.pathname)||u.pathname===qpath?r.fulfill({contentType:'text/html; charset=utf-8',body:u.pathname===qpath?htmlQueue:htmlReport(routes.indexOf(u.pathname))}):r.abort();});
 // Real DOM checks reject wrong report, format, stale request, same-minute
 // ambiguity, duplicate link, and invalid download target without clicking.
 const page=await context.newPage();await page.goto(base+qpath);await page.locator('tbody tr').first().waitFor();
 const run=(action,request)=>page.evaluate(([fn,a,r])=>(0,eval)('('+fn+')')(a,r),[queueAction.toString(),action,request]);
 const draw=rs=>page.evaluate(r=>window.drawRows(r),rs),baseline=(await run('snapshot')).keys;
 const req={kind:names[0],baseline,started:Date.now(),now:Date.now()};
 await draw([...rows,meta(names[1]),meta(names[0],'تم التصدير',fresh(),fresh(),'PDF')]);assert.equal((await run('inspect',req)).state,'waiting');
 await draw([...rows,meta(names[0],'قيد التصدير')]);assert.equal((await run('inspect',req)).state,'waiting');
 await draw([...rows,meta(names[0]),meta(names[0])]);assert.equal((await run('inspect',req)).state,'ambiguous');
 await draw([...rows,{...meta(names[0]),duplicateLink:true}]);assert.equal((await run('inspect',req)).state,'unverified');
 await draw([...rows,meta(names[0])]);const ready=await run('inspect',req);assert.equal(ready.state,'ready');assert.equal((await run('download',{...req,key:'wrong'})).state,'unverified');
 await page.locator('tbody tr').last().locator('a').evaluate(a=>a.setAttribute('href','https://other.invalid/'));assert.equal((await run('download',{...req,key:ready.key})).state,'unverified');assert.equal(clicks.length,0);await page.close();
 // Exercise the production worker's real queue controller with browser API
 // adapters. The only downloaded bytes are the fixture blob above.
 let listener=null,id=0,downloads=new Map(),tabs=new Map();
 global.chrome={tabs:{create:async({url})=>{const page=await context.newPage(),tid=++id;tabs.set(tid,page);page.on('download',async d=>{const did=++id,item={id:did,referrer:page.url(),url:d.url(),filename:d.suggestedFilename(),state:'in_progress',startTime:new Date().toISOString(),danger:'safe',exists:true,fileSize:28};downloads.set(did,item);listener?.(item);await d.path();item.state='complete';});await page.goto(url);return {id:tid,url,status:'complete'};},get:async tid=>({id:tid,url:tabs.get(tid).url(),status:'complete'}),remove:async tid=>{const p=tabs.get(tid);tabs.delete(tid);await p.close();}},scripting:{executeScript:async({target,func,args})=>[{result:await tabs.get(target.tabId).evaluate(([fn,args])=>(0,eval)('('+fn+')')(...args),[func.toString(),args])}]},downloads:{onCreated:{addListener:f=>listener=f,removeListener:()=>listener=null},search:async({id})=>[downloads.get(id)]}};
 const a=await download(routes[0],from,to),p=await download(routes[1],from,to);assert.notEqual(a,p);assert(a.includes('('+from+'_'+to+')'));assert(p.includes('('+from+'_'+to+')'));assert.deepEqual(requests,[0,1]);assert.deepEqual(clicks,names);assert.equal(tabs.size,0);assert.equal(listener,null);console.log('Actual Chromium queued report pair: old rows ignored, exact new types and times matched, pending polled, each clicked once, official blob origins and filenames verified; mismatch/ambiguity fail closed PASS');
 }finally{delete global.chrome;if(context)await context.close();await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
