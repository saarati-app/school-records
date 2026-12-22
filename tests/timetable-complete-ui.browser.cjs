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
 assert.equal(await page.locator('#ttSetup').getAttribute('open'),null);assert.equal(await page.locator('.tv-unified col').count(),36);assert.equal(await page.locator('.tv-time span').first().evaluate(e=>getComputedStyle(e).whiteSpace),'nowrap');assert.equal(await page.locator('#approvedLoad summary').count(),1);
 await page.locator('[data-tt-mode=unified-teacher]').click();
 assert.equal(await page.locator('[data-tt-mode=unified-teacher]').getAttribute('aria-pressed'),'true');
 assert.ok((await page.locator('.tv-unified').innerText()).includes('synthetic-teacher'));assert.ok(!(await page.locator('.tv-unified').innerText()).includes('synthetic-manager'));
 await page.locator('#ttSetup summary').click();timetable.clear();
 await page.locator('#draftFile').setInputFiles({name:'synthetic.html',mimeType:'text/html',buffer:Buffer.from('<!doctype html><script>const D='+JSON.stringify(sample)+';throw Error("must not run")</script>')});
 await page.locator('#draftImport').click();await page.waitForFunction(()=>document.querySelector('#tvInfo')?.textContent.includes('مسودة خاصة'));
 assert.equal(await page.locator('#tvMode').inputValue(),'unified-class');assert.equal(await page.locator('.tv-unified tbody tr').count(),2);
 assert.equal(await page.locator('.tv-unified tbody td').count(),40);assert.equal(await page.locator('.tv-unified tbody td.tv-break').count(),20);
 assert.equal(await page.locator('.tv-unified tbody td').nth(1).evaluate(e=>e.style.backgroundColor),'rgb(153, 204, 255)');
 assert.equal(posts.length,0);assert.equal(await page.locator('#rows select').first().inputValue(),'');assert.equal(await page.locator('#assignmentRows tr').count(),4);await page.locator('#assignMatrix summary').click();await page.locator('#assignmentRows select').first().selectOption('synthetic-teacher');await page.waitForFunction(()=>document.querySelector('#draftLoad').textContent.includes('5 حصة'));assert.equal(posts.length,0);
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
 assert.equal(await page.locator('.tv-unified tbody tr').count(),2);assert.ok((await page.locator('#tvInfo').textContent()).includes('1 من 10'));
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
 const wsBegin=bridge.indexOf(' const workspacePaths=new Set('),wsEnd=bridge.indexOf(" window.addEventListener('message'",wsBegin);assert.ok(wsBegin>=0&&wsEnd>wsBegin);
 const returnPage=await browser.newPage();let portalRequests=0;
 await returnPage.route('https://return.synthetic/**',r=>{const p=new URL(r.request().url()).pathname;if(p==='/hani-portal.html')portalRequests++;return r.fulfill({contentType:'text/html',body:p==='/hani-timetable.html'?'<main><a href="/hani-portal.html">العودة للبوابة</a></main>':'<main><button id="anchor">Open</button></main>'})});
 await returnPage.goto('https://return.synthetic/');
 await returnPage.evaluate(block=>{new Function('account','sameAccount',block+';window.openTestWorkspace=openCentralWorkspace;')('synthetic-manager',async()=>true);window.openTestWorkspace('الجدول','/hani-timetable.html',document.querySelector('#anchor'))},bridge.slice(wsBegin,wsEnd));
 const returnFrame=returnPage.frameLocator('iframe');await returnFrame.getByRole('link',{name:'العودة إلى سجلاتي'}).click();await returnPage.locator('dialog').waitFor({state:'detached'});assert.equal(portalRequests,0);assert.equal(await returnPage.locator('#anchor').evaluate(e=>document.activeElement===e),true);await returnPage.close();
 const profileBegin=bridge.indexOf(' function mountStaffProfileAssignments('),profileEnd=bridge.indexOf(' function mountDailyLinks(){',profileBegin);assert.ok(profileBegin>=0&&profileEnd>profileBegin);
 const profile=await browser.newPage();await profile.setContent('<main><section class="panel"><h3>جدول المعلم</h3><table><tr><td>8</td></tr></table></section><div class="panel"><button data-go="assign20">Old assignment</button></div></main>');
 await profile.evaluate(code=>{const root=document.querySelector('main'),draft={id:'synthetic-local'},db={staff:[{id:'synthetic-local'}]},account='synthetic-manager',route='staffForm';const pnode=(tag,t)=>{const n=document.createElement(tag);n.textContent=t||'';return n},pbutton=(t,fn)=>{const b=pnode('button',t);b.onclick=fn;return b},sameAccount=async()=>true,todayISO=()=> '2026-01-01';const ledgerJson=async path=>path==='legacy-stage/bindings'?{bindings:[{source:'synthetic-local',target:'synthetic-teacher',active:true}]}:path==='attendance/timetable-directory'?{teachers:[{id:'synthetic-teacher',role:'teacher'}],classes:[{grade:3,section:'A'}]}:{periods:[{teacher:'synthetic-teacher',subject:'Synthetic A'},{teacher:'synthetic-teacher',subject:'Synthetic B'}]};const showTeacherBindings=()=>{},openCentralWorkspace=(title,url)=>{document.body.dataset.opened=url};new Function('root','draft','db','account','route','pnode','pbutton','sameAccount','todayISO','ledgerJson','showTeacherBindings','openCentralWorkspace',code+';mountStaffProfileAssignments(root)')(root,draft,db,account,route,pnode,pbutton,sameAccount,todayISO,ledgerJson,showTeacherBindings,openCentralWorkspace);},bridge.slice(profileBegin,profileEnd));
 await profile.waitForFunction(()=>document.querySelector('[data-central-profile-assign] p')?.textContent.includes('10 حصة'));assert.equal(await profile.locator('[data-central-profile-assign] li').count(),2);assert.equal(await profile.locator('section.panel').first().evaluate(e=>e.hidden),true);await profile.getByRole('button',{name:'إسناد المواد والفصول / فتح الجدول'}).click();assert.ok((await profile.locator('body').getAttribute('data-opened')).includes('teacher=synthetic-teacher'));await profile.close();
 assert.deepEqual(errors,[]);console.log('TIMETABLE_DEFAULT_UNIFIED_TOOLBAR_PRIVATE_IMPORT_A4_PASS');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

