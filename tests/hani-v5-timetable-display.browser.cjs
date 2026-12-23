'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const html=fs.readFileSync(path.resolve(__dirname,'../hani-v5-timetable.html'));
const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');let n=0;
const periods=Array.from({length:8},(_,i)=>{const kind=i===3?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++n:null,label:kind==='lesson'?'الحصة '+n:'فسحة',start:fmt(420+i*30),end:fmt(420+(i+1)*30)};});
const colors=['#c6e4ff','#ffdfab','#d0ebcf','#ecccc9'],keys=['A','B','C','D'],subjects=Object.fromEntries(keys.map((k,i)=>[k,{name:['رياضيات','علوم','لغتي','قرآن'][i],short:['رياضيات','علوم','لغتي','قرآن'][i],color:colors[i],ink:'#111111'}]));
const accounts=keys.map((k,i)=>({id:'synthetic-'+k,role:'teacher',name:'معلم تجريبي '+(i+1),color:colors[i]}));
const allAccounts=[...accounts,{id:'acceptance-manager',role:'manager',name:'acceptance-manager'},{id:'private-owner',role:'manager',name:'مدير المدرسة'},{id:'unbound-teacher',role:'teacher',name:'unbound-teacher'}];
const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects,grades:keys.map((k,i)=>({grade:[1,2,5,6][i],label:'الصف '+[1,2,5,6][i],lessons:Array.from({length:5},()=>{const subject=i===1?'A':k;return [subject,subject,subject,null,subject,subject,subject,subject]})})),assignments:keys.map((k,i)=>({account:accounts[i].id,grade:[1,2,5,6][i],key:i===1?'A':k}))};
(async()=>{const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox']});try{
 for(const viewport of [{width:390,height:844},{width:1024,height:768},{width:1194,height:834}]){
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let currentAccounts=allAccounts,revision=1;
  await page.route('https://synthetic.invalid/**',async r=>{const url=new URL(r.request().url());if(url.pathname==='/hani-v5-timetable.html')return r.fulfill({contentType:'text/html',body:html});if(url.pathname==='/api/signing/v5-timetable-reference')return r.fulfill({json:{actor:'synthetic-owner',revision,reference,accounts:currentAccounts,approvedSections:{},approvedEffective:'2026-12-20'}});return r.fulfill({status:404,json:{}})});
  await page.goto('https://synthetic.invalid/hani-v5-timetable.html');await page.locator('#view .all-table tbody tr').first().waitFor();
  assert.equal(await page.locator('[data-mode=classesAll]').getAttribute('class'),'active');
  assert.equal(await page.locator('#view tbody tr').count(),4);assert.equal(await page.locator('#legend').isVisible(),false);assert.equal(await page.locator('#backRaw').isVisible(),false);assert.match(await page.locator('#view tbody').innerText(),/رياضيات/);
  assert.equal(await page.locator('#teacherSelect').count(),0);
  const classShades=await page.locator('#view tbody tr').evaluateAll(rows=>rows.map(r=>({label:r.querySelector('td').textContent,color:r.querySelector('td').style.background,title:r.querySelector('td').title})));assert.equal(classShades[0].label,classShades[1].label);assert.notEqual(classShades[0].color,classShades[1].color);assert.match(classShades[0].title,/معلم تجريبي 1/);assert.match(classShades[1].title,/معلم تجريبي 2/);assert.equal(new Set(classShades.map(x=>x.color)).size,4);
  const metrics=await page.locator('#view').evaluate(v=>({w:v.clientWidth,tableWidth:v.querySelector('table').getBoundingClientRect().width,tableHeight:v.querySelector('table').getBoundingClientRect().height,viewHeight:v.clientHeight,windowWidth:innerWidth,pageWidth:document.documentElement.scrollWidth,remaining:Math.max(145,(window.visualViewport?.height||innerHeight)-v.getBoundingClientRect().top-(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hani-bottom-nav-height'))||68)-16)}));
  assert.ok(Math.abs(metrics.w-metrics.tableWidth)<=2,JSON.stringify(metrics));assert.ok(metrics.w>=metrics.windowWidth*.95,JSON.stringify(metrics));assert.ok(metrics.tableHeight<=metrics.viewHeight+2);assert.ok(metrics.viewHeight>=metrics.remaining-5,JSON.stringify(metrics));assert.ok(metrics.pageWidth<=metrics.windowWidth+1);
  await page.locator('[data-mode=teachersAll]').click();assert.equal(await page.locator('#view tbody tr').count(),4);assert.equal(await page.locator('#view .teacher-cell').count(),140);assert.equal(await page.locator('#legend').isVisible(),false);
  assert.doesNotMatch(await page.locator('#view tbody').innerText(),/acceptance-manager|private-owner|unbound-teacher|مدير المدرسة/);
  const shades=await page.locator('#view tbody tr').evaluateAll(rows=>rows.map(r=>r.querySelector('td.teacher-cell').style.background));assert.equal(new Set(shades).size,4);assert.deepEqual(shades,classShades.map(x=>x.color));
  await page.locator('#view').hover();await page.keyboard.down('Control');await page.mouse.wheel(0,-240);await page.keyboard.up('Control');
  await page.waitForTimeout(150);assert.ok(await page.locator('#view').evaluate(v=>v.scrollWidth>v.clientWidth));
  await page.locator('[data-mode=classesAll]').click();assert.equal(await page.locator('#view tbody tr').count(),4);assert.equal(await page.locator('#legend').isVisible(),false);
  await page.locator('[data-mode=classOne]').click();assert.equal(await page.locator('#legend').isVisible(),false);assert.match(await page.locator('#view tbody').innerText(),/رياضيات/);
  await page.locator('[data-mode=teacherOne]').click();assert.ok(await page.locator('#teacherSelect').isVisible());assert.equal(await page.locator('#teacherSelect option').count(),4);assert.equal(await page.locator('#teacherSubject').count(),0);assert.equal(await page.locator('#addAssignment').count(),0);assert.equal(await page.locator('#importBox').isVisible(),false);assert.equal(await page.locator('#legend').isVisible(),false);
  currentAccounts=[...allAccounts,{id:'new-bound-teacher',role:'teacher',name:'معلم جديد',color:'#cceedd'}];revision=2;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForFunction(()=>document.querySelectorAll('#teacherSelect option').length===5);
  await page.locator('[data-mode=teachersAll]').click();
  const output=process.env.HANI_TIMETABLE_DISPLAY_ARTIFACTS;if(output){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,'synthetic-unified-teachers-'+viewport.width+'.png'),fullPage:true})}
  await page.locator('#print').click();assert.equal(await page.locator('#exportPanel').evaluate(e=>e.open),true);assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).position),'fixed');
  await page.locator('#generatePdf').click();await page.locator('#downloadPdf').waitFor();assert.match(await page.locator('#downloadPdf').getAttribute('href'),/^blob:/);
  await page.locator('#closeExport').click();assert.equal(await page.locator('#exportPanel').isVisible(),false);assert.notEqual(await page.locator('body').evaluate(e=>getComputedStyle(e).position),'fixed');assert.deepEqual(errors,[]);await page.close();
 }
 console.log('TIMETABLE_FULL_VIEW_DEFAULT_CLASSES_TEACHER_SCOPE_REFRESH_ZOOM_PDF_PASS');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
