'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const source=path.resolve(__dirname,'..');
const sample={schema:'hani-timetable-preparation-v2',days:['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'],periods:[{slot:1,kind:'assembly',period:null,start:'06:40',end:'07:00'},{slot:2,kind:'lesson',period:1,start:'07:00',end:'07:35'},{slot:3,kind:'break',period:null,start:'07:35',end:'07:45'},{slot:4,kind:'lesson',period:2,start:'07:45',end:'08:20'}],subjects:{A:{name:'Synthetic A',short:'A',color:'#99ccff'},B:{name:'Synthetic B',short:'B',color:'#ffee99'}},grades:[3,4].map(grade=>({grade,lessons:Array.from({length:5},()=>[null,'A',null,'B'])}))};
const {decodeTimetableFile,parsePrivateTimetable}=require('../hani-timetable.js');
assert.deepEqual(decodeTimetableFile('<!doctype html><script>const D='+JSON.stringify(sample)+';throw Error("never execute")</script>'),sample);
assert.throws(()=>decodeTimetableFile('<html><script>const D={invalid:1}</script>'));
assert.equal(parsePrivateTimetable(sample).count,20);
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 let posts=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 const directory={teachers:[{id:'synthetic-manager',role:'manager'},{id:'synthetic-teacher',role:'teacher'}],classes:[{grade:3,section:'A'},{grade:4,section:'A'}]};
 const timetable=new Map([['3:0',{effective:'2026-12-01',periods:[{period:1,start:420,end:455,subject:'Synthetic A',teacher:'synthetic-teacher'}]}]]);
 await page.route('https://synthetic.invalid/**',async r=>{
 const u=new URL(r.request().url()),p=u.pathname, q=u.searchParams,method=r.request().method();
 const body=(json,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(json)});
 if(p==='/hani-timetable.html'||p==='/hani-timetable.js')return r.fulfill({contentType:p.endsWith('.js')?'application/javascript':'text/html',body:fs.readFileSync(path.join(source,p.slice(1)))});
 if(p==='/hani-visual-status.js')return r.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(source,p.slice(1)))});
 if(p==='/api/signing/me')return body({id:'synthetic-manager',role:'manager'});
 if(p==='/api/signing/attendance/timetable-directory')return body(directory);
 if(p==='/api/signing/legacy-stage/bindings')return body({staff:[],bindings:[]});
 if(p==='/api/signing/attendance/timetable'){
  if(method==='POST'){const v=r.request().postDataJSON();posts.push(v);timetable.set(v.grade+':'+v.weekday,{effective:v.effective,periods:v.periods});return body({ok:true});}
  return body(timetable.get(q.get('grade')+':'+q.get('weekday'))||null);
 } return body({},404);
 });
 try{
 await page.goto('https://synthetic.invalid/hani-timetable.html?portal=1');
 await page.locator('#portal').waitFor({state:'visible'});
 await page.locator('.tv-unified tbody tr').waitFor();
 await page.locator('.hani-visual-status').waitFor({state:'hidden'});assert.equal(await page.locator('#status').textContent(),'');
 assert.equal(await page.locator('[data-tt-mode=unified-class]').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#ttSetup').getAttribute('open'),null);
 await page.locator('[data-tt-mode=unified-teacher]').click();
 assert.equal(await page.locator('[data-tt-mode=unified-teacher]').getAttribute('aria-pressed'),'true');
 assert.ok((await page.locator('.tv-unified').innerText()).includes('synthetic-teacher'));
 await page.locator('#ttSetup summary').click();timetable.clear();
 await page.locator('#draftFile').setInputFiles({name:'synthetic.html',mimeType:'text/html',buffer:Buffer.from('<!doctype html><script>const D='+JSON.stringify(sample)+';throw Error("must not run")</script>')});
 await page.locator('#draftImport').click();await page.waitForFunction(()=>document.querySelector('#tvInfo')?.textContent.includes('مسودة خاصة'));
 assert.equal(await page.locator('#tvMode').inputValue(),'unified-class');assert.equal(await page.locator('.tv-unified tbody tr').count(),2);
 assert.equal(await page.locator('.tv-unified tbody td').count(),40);assert.equal(await page.locator('.tv-unified tbody td.tv-break').count(),20);
 assert.equal(await page.locator('.tv-unified tbody td').nth(1).evaluate(e=>e.style.backgroundColor),'rgb(153, 204, 255)');
 assert.equal(posts.length,0);assert.equal(await page.locator('#rows select').first().inputValue(),'');
 await page.locator('[data-tt-mode=class]').click();await page.locator('#tvClass').selectOption({label:'الصف 3 / A'});
 assert.equal(await page.locator('.tv-card').count(),1);assert.equal(await page.locator('.tv-card tbody tr').count(),5);
 await page.locator('#draftSubject').selectOption('Synthetic A');await page.locator('#draftTeacher').selectOption('synthetic-teacher');await page.locator('#assignSubject').click();
 await page.locator('#draftSubject').selectOption('Synthetic B');await page.locator('#draftTeacher').selectOption('synthetic-teacher');await page.locator('#assignSubject').click();
 await page.locator('#viewDraftWeek').click();await page.locator('[data-tt-mode=unified-teacher]').click();
 assert.ok(await page.locator('.tv-unified').innerText().then(s=>s.includes('الصف 3 / A')));
 assert.equal(posts.length,0);
 await page.locator('#save').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('تم اعتماد نسخة الجدول'));
 assert.equal(posts.length,1);assert.equal(posts[0].periods.length,2);assert.ok(posts[0].periods.every(p=>p.teacher==='synthetic-teacher'));
 await page.locator('#viewApprovedWeek').click();await page.waitForFunction(()=>document.querySelector('#tvInfo')?.textContent.includes('الجداول المعتمدة'));await page.locator('[data-tt-mode=unified-class]').click();await page.locator('.tv-unified').waitFor();
 assert.equal(await page.locator('.tv-unified tbody tr').count(),1);
 await page.locator('.hani-visual-status').waitFor({state:'hidden'});assert.equal(await page.locator('#status').textContent(),'');
 await page.evaluate(()=>{const o=document.querySelector('#status');HaniVisualStatus.show(o,'synthetic failure','error');HaniVisualStatus.clearPending(o);});assert.equal(await page.locator('.hani-visual-status').getAttribute('data-kind'),'error');assert.equal(await page.locator('#status').textContent(),'synthetic failure');
 if(process.env.TEST_PDF)await page.pdf({path:process.env.TEST_PDF,preferCSSPageSize:true,printBackground:true});
 await page.locator('#ttExport summary').click();const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#tvPdf').click()]);const pdf=fs.readFileSync(await download.path());assert.equal(pdf.subarray(0,8).toString(),'%PDF-1.4');assert.ok(pdf.includes(Buffer.from('/MediaBox [0 0 841.89 595.276]')));
 // Evaluate actual hosted routing block with a deliberately stale legacy DOM, without any account details.
 const bridge=fs.readFileSync(path.join(source,'server-development/legacy-session-preview.js'),'utf8');
 const begin=bridge.indexOf(" if(['schedule','tables20','assign20','edit20'].includes(route))"),end=bridge.indexOf(" const rows=route===",begin);
 assert.ok(begin>=0&&end>begin);
 for(const route of ['schedule','tables20','assign20','edit20']){
  const legacy=await browser.newPage();await legacy.setContent('<main id="app"><img src="weekly32.png"><button>Old PDF</button></main>');
  await legacy.evaluate(({route,block})=>{const root=document.querySelector('#app'),centralTiles=[['timetable','Central timetable']];const pnode=(tag,t)=>{const e=document.createElement(tag);e.textContent=t||'';return e};const nativeTile=t=>{const b=pnode('button',t[1]);b.onclick=()=>document.body.dataset.launched=t[0];return b};new Function('route','root','centralTiles','pnode','nativeTile',block)(route,root,centralTiles,pnode,nativeTile);},{route,block:bridge.slice(begin,end)});
  assert.equal(await legacy.locator('#app img').count(),0);await legacy.getByRole('button',{name:'Central timetable'}).click();assert.equal(await legacy.locator('body').getAttribute('data-launched'),'timetable');await legacy.close();
 }
 assert.deepEqual(errors,[]);console.log('TIMETABLE_DEFAULT_UNIFIED_TOOLBAR_PRIVATE_IMPORT_A4_PASS');
 // Visual-only reproduction of the archived V6 UI. No live school data,
 // account, API or hosting is accessed. The timetable itself is synthetic.
 const subjects={A:{name:'لغتي',short:'لغتي',color:'#b9dcf6'},B:{name:'الرياضيات',short:'رياضيات',color:'#d2d3f7'},C:{name:'العلوم',short:'علوم',color:'#c8e9c1'},D:{name:'الدراسات الإسلامية',short:'إسلامية',color:'#ffedab'},E:{name:'اللغة الإنجليزية',short:'إنجليزي',color:'#f8c6bd'}};
 let lesson=0;const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 const periods=Array.from({length:9},(_,i)=>{const kind=i===0?'assembly':i===4?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++lesson:null,start:fmt(390+i*30),end:fmt(390+(i+1)*30)};});
 const keys=Object.keys(subjects),rich={schema:sample.schema,days:sample.days,periods,subjects,grades:[1,2,5,6].map((grade,gi)=>({grade,lessons:Array.from({length:5},(_,d)=>periods.map((p,i)=>p.kind==='lesson'?keys[(gi+d+i)%keys.length]:null))}))};
 await page.locator('#ttSetup').evaluate(e=>e.open=true);
 await page.locator('#draftFile').setInputFiles({name:'v6-synthetic-timetable.html',mimeType:'text/html',buffer:Buffer.from('<!doctype html><script>const D='+JSON.stringify(rich)+';</script>')});await page.locator('#draftImport').click();await page.waitForFunction(()=>document.querySelectorAll('.tv-unified tbody tr').length===4);
 await page.locator('#ttSetup').evaluate(e=>e.open=false);
 await page.setViewportSize({width:1180,height:820});await page.locator('[data-tt-mode=unified-teacher]').click();await page.locator('[data-tt-mode=unified-class]').click();
 await page.evaluate(()=>{const h=document.createElement('div');h.textContent='واجهة V6 المؤرشفة — بيانات تجريبية للمقارنة فقط';h.style.cssText='color:#16483e;background:#fff2d3;border:1px solid #e0cca0;padding:7px;text-align:center;font-weight:bold';document.querySelector('main')?.prepend(h);window.scrollTo(0,0)});await page.waitForTimeout(300);
 await page.screenshot({path:'V6-unified-classes-ipad.png',fullPage:true});console.log('ARCHIVED_V6_TIMETABLE_SCREENSHOT_OK');

 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
