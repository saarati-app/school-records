'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const html=fs.readFileSync(path.resolve(__dirname,'../hani-v5-timetable.html'));
const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');let n=0;
const periods=Array.from({length:8},(_,i)=>{const kind=i===3?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++n:null,label:kind==='lesson'?'الحصة '+n:'فسحة',start:fmt(420+i*30),end:fmt(420+(i+1)*30)};});
const colors=['#c6e4ff','#ffdfab','#d0ebcf','#ecccc9'],keys=['A','B','C','D'],subjects=Object.fromEntries(keys.map((k,i)=>[k,{name:['رياضيات','علوم','لغتي','قرآن'][i],short:['رياضيات','علوم','لغتي','قرآن'][i],color:colors[i],ink:'#111111'}]));
const accounts=keys.map((k,i)=>({id:'synthetic-'+k,role:'teacher',name:'معلم تجريبي '+(i+1),color:colors[i]}));
const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects,grades:keys.map((k,i)=>({grade:[1,2,5,6][i],label:'الصف '+[1,2,5,6][i],lessons:Array.from({length:5},()=>[k,k,k,null,k,k,k,k])})),assignments:keys.map((k,i)=>({account:accounts[i].id,grade:[1,2,5,6][i],key:k}))};
(async()=>{const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox']});try{
 for(const viewport of [{width:390,height:844},{width:1024,height:768}]){
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://synthetic.invalid/**',async r=>{const url=new URL(r.request().url());if(url.pathname==='/hani-v5-timetable.html')return r.fulfill({contentType:'text/html',body:html});if(url.pathname==='/api/signing/v5-timetable-reference')return r.fulfill({json:{actor:'synthetic-owner',revision:1,reference,accounts,approvedSections:{},approvedEffective:'2026-12-20'}});return r.fulfill({status:404,json:{}})});
  await page.goto('https://synthetic.invalid/hani-v5-timetable.html');await page.locator('#view .teacher-cell').first().waitFor();
  assert.equal(await page.locator('[data-mode=teachersAll]').getAttribute('class'),'active');
  assert.equal(await page.locator('#view tbody tr').count(),4);assert.equal(await page.locator('#view .teacher-cell').count(),140);
  assert.equal(await page.locator('#legend').isVisible(),true);assert.match(await page.locator('#legend').innerText(),/معلم تجريبي/);assert.doesNotMatch(await page.locator('#legend').innerText(),/رياضيات/);assert.equal(await page.locator('#teacherSelect').count(),0);
  const metrics=await page.locator('#view').evaluate(v=>({w:v.clientWidth,tableWidth:v.querySelector('table').getBoundingClientRect().width,tableHeight:v.querySelector('table').getBoundingClientRect().height,viewHeight:v.clientHeight,windowWidth:innerWidth,pageWidth:document.documentElement.scrollWidth}));
  assert.ok(Math.abs(metrics.w-metrics.tableWidth)<=2,JSON.stringify(metrics));assert.ok(metrics.w>=metrics.windowWidth*.95,JSON.stringify(metrics));assert.ok(metrics.tableHeight<=metrics.viewHeight+2);assert.ok(metrics.pageWidth<=metrics.windowWidth+1);
  const shades=await page.locator('#view tbody tr').evaluateAll(rows=>rows.map(r=>r.querySelector('td.teacher-cell').style.background));assert.equal(new Set(shades).size,4);
  await page.locator('#view').hover();await page.keyboard.down('Control');await page.mouse.wheel(0,-240);await page.keyboard.up('Control');
  await page.waitForTimeout(150);assert.ok(await page.locator('#view').evaluate(v=>v.scrollWidth>v.clientWidth));
  await page.locator('[data-mode=classesAll]').click();assert.equal(await page.locator('#view tbody tr').count(),4);assert.equal(await page.locator('#legend').isVisible(),false);
  await page.locator('[data-mode=teacherOne]').click();assert.ok(await page.locator('#teacherSelect').isVisible());assert.ok(await page.locator('#teacherSubject').isVisible());assert.equal(await page.locator('#legend').isVisible(),true);
  await page.locator('[data-mode=teachersAll]').click();
  const output=process.env.HANI_TIMETABLE_DISPLAY_ARTIFACTS;if(output){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,'synthetic-unified-teachers-'+viewport.width+'.png'),fullPage:true})}
  await page.locator('#print').click();assert.equal(await page.locator('#exportPanel').evaluate(e=>e.open),true);assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).position),'fixed');
  await page.locator('#generatePdf').click();await page.locator('#downloadPdf').waitFor();assert.match(await page.locator('#downloadPdf').getAttribute('href'),/^blob:/);
  await page.locator('#closeExport').click();assert.equal(await page.locator('#exportPanel').isVisible(),false);assert.notEqual(await page.locator('body').evaluate(e=>getComputedStyle(e).position),'fixed');assert.deepEqual(errors,[]);await page.close();
 }
 console.log('TIMETABLE_WIDTH_DEFAULT_TEACHERS_ZOOM_COLORS_AND_EXPORT_LOCK_PASS');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
