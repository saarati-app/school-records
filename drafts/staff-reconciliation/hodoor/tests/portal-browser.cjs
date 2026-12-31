'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-portal-'));
 let browser;
 try{
  for(const name of ['hodoor-report.js','hodoor-report.css'])fs.copyFileSync(path.join(__dirname,'../portal',name),path.join(tmp,name));
  fs.writeFileSync(path.join(tmp,'fixture.html'),`<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><link rel="stylesheet" href="./hodoor-report.css"><main></main><script type="module">
  import {mount} from './hodoor-report.js';
  let status='not-reported',revision=0,role='teacher';const calls=[],opened=[];
  const api=async(p,b)=>{if(p==='roster')return{teachers:[{id:'t1',label:'معلم وهمي'}]};if(p==='learning-portal'){calls.push({role,b});status=b.status;revision++;return{revision,status}}if(p.startsWith('draft?')){calls.push({role,b});return{id:b.id,created:true}}
   const verified=status==='verified';return{label:'معلم وهمي',counts:{absenceDays:1,unreferencedAbsenceDays:verified?0:1,acceptedMinutes:0,rejectedMinutes:0},absenceReport:[{day:'2027-01-03',نوع:'غياب',rawStatus:'غياب',مرجع:verified?['بوابة التعلم']:[],learningPortal:status,learningPortalState:status,learningPortalRevision:revision,نتيجة:verified?'موثق':'بلا مرجع',red:!verified}],timeReport:[],proposals:role==='manager'?[{body:'واقعة تجريبية',partial:true,id:'hodoor-'+ 'a'.repeat(64),version:'b'.repeat(64)}]:[],financial:{year:'2027',reviewedUnacceptedMinutes:0}}}
  window.harness={calls,opened,open:async r=>{role=r;return mount(document.querySelector('main'),{me:{role},hodoorSynthetic:true,api,openRecord:id=>opened.push(id)})}};
  </script></html>`);
  browser=await chromium.launch({executablePath:process.env.TEST_BROWSER||'/usr/bin/chromium',headless:true,args:['--allow-file-access-from-files','--disable-background-networking','--disable-sync']});
  const page=await browser.newPage();await page.context().route(/^https?:/,r=>r.abort());
  await page.goto('file://'+path.join(tmp,'fixture.html'));await page.waitForFunction(()=>!!window.harness);
  await page.evaluate(()=>harness.open('teacher'));assert.equal(await page.locator('tr.hodoor-missing').count(),1);
  await page.getByRole('button',{name:'تم الرفع',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('tr.hodoor-missing td:nth-child(4)').textContent.includes('reported'));
  assert.equal(await page.locator('tr.hodoor-missing').count(),1);
  let calls=await page.evaluate(()=>harness.calls);assert.equal(calls[0].b.teacher,undefined);assert.equal(calls[0].b.revision,0);
  await page.evaluate(()=>harness.open('manager'));await page.getByRole('textbox',{name:'مرجع التحقق'}).fill('مرجع وهمي');
  await page.getByRole('button',{name:'تم التحقق',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('tr.hodoor-linked'));
  calls=await page.evaluate(()=>harness.calls);assert.equal(calls[1].b.teacher,'t1');assert.equal(calls[1].b.revision,1);
  await page.getByRole('button',{name:'مراجعة وإنشاء مسودة المساءلة'}).click();
  await page.waitForFunction(()=>harness.opened.length===1);
  assert.equal((await page.evaluate(()=>harness.calls))[2].b.version,'b'.repeat(64));
  await page.evaluate(()=>harness.open('teacher'));assert.equal(await page.getByRole('button',{name:'تم الرفع',exact:true}).count(),0);
  assert.equal(await page.locator('tr.hodoor-linked').count(),1);
  console.log('Teacher yes/no, manager verification, version, role and row colors passed in actual Chromium, with synthetic API double.');
 }finally{await browser?.close();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
