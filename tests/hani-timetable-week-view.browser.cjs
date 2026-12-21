'use strict';
const { chromium }=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const files=path.resolve(__dirname,'..');
const days=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'];
const fixture={schema:'hani-timetable-preparation-v2',days,periods:[{slot:1,kind:'assembly',period:null,start:'06:45',end:'07:00'},{slot:2,kind:'lesson',period:1,start:'07:00',end:'07:35'},{slot:3,kind:'break',period:null,start:'07:35',end:'07:45'},{slot:4,kind:'lesson',period:2,start:'07:45',end:'08:20'}],grades:[1,2,3,4].map(grade=>({grade,lessons:Array.from({length:5},()=>[null,'a',null,'b'])})),subjects:{a:{name:'رياضيات'},b:{name:'علوم'}}};
const classes=[1,2,3,4].map(grade=>({grade,section:'A'}));
const teachers=[{id:'T1',role:'teacher'},{id:'T2',role:'teacher'}];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/api/signing')){res.setHeader('Content-Type','application/json');const p=url.pathname.split('/api/signing')[1];let data=p==='/me'?{id:'M',role:'manager'}:p==='/attendance/timetable-directory'?{classes,teachers}:p==='/legacy-stage/bindings'?{staff:[{id:'S1',name:'Synthetic A'}],bindings:[{active:true,source:'S1',target:'T1'}]}:p==='/attendance/timetable'?{effective:'2026-12-21',periods:[{period:1,start:420,end:455,subject:'رياضيات',teacher:'T1'}]}:null;res.end(JSON.stringify(data));return}
 const file=url.pathname.slice(1);if(file==='hani-visual-status.js'){res.setHeader('Content-Type','text/javascript');res.end('');return}
 if(!['hani-timetable.html','hani-timetable.js','hani-timetable-view.js','hani-timetable-view.css'].includes(file)){res.writeHead(404).end();return}
 res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');res.end(fs.readFileSync(path.join(files,file)));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hani-week-'));
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/hani-timetable.html?portal=1');await page.locator('#portal').waitFor({state:'visible'});
  await page.locator('#draftFile').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await page.locator('#draftImport').click();await page.locator('#draftInfo').filter({hasText:'40'}).waitFor();
  await page.locator('#draftTeacher').selectOption('T1');await page.locator('#assignSubject').click();await page.locator('#viewDraftWeek').click();
  await page.locator('#tvPreview').waitFor({state:'visible'});assert.equal(await page.locator('.tv-card').count(),4);
  assert.equal(await page.locator('.tv-time').first().innerText(),'07:00\n07:35');
  await page.locator('#tvMode').selectOption('teacher');await page.locator('#tvTeacher').selectOption('T1');assert.equal(await page.locator('.tv-card').count(),1);assert.equal(await page.locator('.tv-lesson').count(),5);
  await page.locator('#tvMode').selectOption('class');await page.locator('#tvFrame').scrollIntoViewIfNeeded();const box=await page.locator('#tvFrame').boundingBox();
  const cdp=await page.context().newCDPSession(page);const y=Math.max(20,Math.min(700,box.y+60)),x=Math.max(80,box.x+100);
  const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  await send('touchStart',[{x:x-25,y,id:1},{x:x+25,y,id:2}]);await send('touchMove',[{x:x-45,y,id:1},{x:x+45,y,id:2}]);await send('touchEnd',[]);
  assert.ok(Number(await page.locator('#tvSheet').evaluate(e=>getComputedStyle(e).zoom))>1.2,'two-touch zoom changes only grid');
  assert.equal(await page.evaluate(()=>visualViewport.scale),1);
  await page.locator('#tvReset').click();assert.equal(await page.locator('#tvSheet').evaluate(e=>getComputedStyle(e).zoom),'1');
  await page.locator('#tvLayout').selectOption('4');assert.equal(await page.locator('.tv-page').count(),1);
  const pdf=path.join(tmp,'four.pdf');await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});
  const info=execFileSync('pdfinfo',[pdf],{encoding:'utf8'});assert.match(info,/Pages:\s+1\b/);assert.match(info,/Page size:\s+84[12](?:\.\d+)? x 59[45](?:\.\d+)? pts/);
  await page.locator('#tvLayout').selectOption('1');await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});assert.match(execFileSync('pdfinfo',[pdf],{encoding:'utf8'}),/Pages:\s+4\b/);
  await page.locator('#viewApprovedWeek').click();await page.locator('#tvInfo').filter({hasText:'الجداول المعتمدة'}).waitFor();assert.equal(await page.locator('.tv-card').count(),4);
  await page.locator('#grade').selectOption('2');assert.equal(await page.locator('#tvPreview').isVisible(),false);assert.deepEqual(errors,[]);
  console.log('TIMETABLE_WEEK_BROWSER_PINCH_PRINT_PASS');
 }finally{if(browser)await browser.close();server.close();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
