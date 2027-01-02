'use strict';
// Actual Chromium exercises the generated hosted UI against an explicitly
// disposable fake origin; no network, files, identities or school records.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const {assets}=require('../../../../server-development/clean-v5-assets.cjs');
const {approvedPeriod}=require('../extension/period.js');
const root=path.resolve(__dirname,'../../../..'),origin='https://hodoor-period-fixture.invalid',gen='a'.repeat(40),digest='b'.repeat(64);
const release=assets(root,{HANI_PILOT_RELEASE_SHA:gen,HANI_PILOT_RELEASE_NUMBER:'593',HANI_PILOT_DEPLOYED_AT:'2027-01-02T02:00:00Z',HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_CODED_UI:'ENABLE_VERIFIED_CODED_UI_V1'});
const api='/api/signing/staff-reconciliation/hodoor/',me={id:'fixture-manager',role:'manager'},ready=(checkpoint,now)=>({ready:true,mode:'approved-coded',...checkpoint,recommendedPeriod:approvedPeriod(null,checkpoint,new Date(now))});
test('coded intake displays the official recommended range, refreshes after each committed batch, never reveals raw inputs', {timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:768,height:1024}});
  let status=ready({termFrom:'2027-01-01',latestDay:'2027-01-08',pendingDay:'2026-12-01'},'2027-01-10T06:00Z'),review=false,statusReads=0,commits=0,previewCalls=0;const writes=[];
  await ctx.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());if(u.origin!==origin)return route.abort();
   const a=release[u.pathname];if(a)return route.fulfill({status:200,contentType:a.type,body:a.body});
   const json=(value,code=200)=>route.fulfill({status:code,contentType:'application/json',body:JSON.stringify(value)});
   if(u.pathname==='/api/signing/me')return json(me);
   if(u.pathname===api+'coded-status'&&request.method()==='GET'){statusReads++;return json(status);}
   if(u.pathname===api+'coded-pair/preview'){writes.push(u.pathname);previewCalls++;return json({reviewToken:'c'.repeat(64),count:2,teachers:1,from:'2027-01-03',to:'2027-01-04',changedSources:[],requiresReview:review});}
   if(u.pathname===api+'coded-pair/commit'){writes.push(u.pathname);commits++;status=ready({termFrom:'2027-01-01',latestDay:'2027-01-09',pendingDay:commits===1?null:'2026-12-05'},'2027-01-10T06:00Z');return json({duplicate:false,changes:2});}
   return json({error:'fixture route unavailable'},404);
  });
  const page=await ctx.newPage();await page.goto(origin+'/clean-v5/hodoor-intake.html');
  const dates=page.locator('#hodoorRecommendedPeriod'),raw=page.locator('#hodoorRawFiles'),receipt=page.locator('#hodoorReceipt');
  await page.locator('#hodoorReceipt[data-ready=yes]').waitFor();
  await dates.waitFor();assert.equal(await dates.getAttribute('data-from'),'2026-12-01');assert.equal(await dates.getAttribute('data-to'),'2027-01-09');
  assert.ok((await dates.innerText()).includes('الفترة المقترحة للاستيراد اليدوي'));
  assert.equal(await raw.isVisible(),false);assert.equal(await page.locator('#hodoorReceive').isVisible(),false);
  const inject=()=>page.evaluate(d=>document.querySelector('#hodoorReceipt').dispatchEvent(new CustomEvent('hodoor-coded',{detail:JSON.stringify({digest:d})})),digest);
  const before=statusReads;await inject();await page.waitForFunction(()=>document.querySelector('#hodoorRecommendedPeriod').dataset.from==='2027-01-03');
  assert.ok(statusReads>before);assert.equal(commits,1);assert.equal(previewCalls,1);
  review=true;await inject();await page.locator('#hodoorCommitBox').waitFor();assert.equal(commits,1);
  await page.locator('#hodoorConfirm').check();await page.locator('#hodoorCommit').click();await page.waitForFunction(()=>document.querySelector('#hodoorRecommendedPeriod').dataset.from==='2026-12-05');
  assert.equal(commits,2);assert.equal(previewCalls,2);assert.equal(writes.length,4);
  const scenarios=[
   [{latestDay:'2027-01-08'},'2027-01-10T06:00Z','2027-01-03','2027-01-09'],
   [{latestDay:'2027-01-04'},'2027-01-04T21:01Z','2027-01-03','2027-01-04'],
   [{latestDay:'2027-01-06'},'2027-01-07T06:00Z','2027-01-04','2027-01-06'],
   [{termFrom:'2027-01-08'},'2027-01-10T06:00Z','2027-01-08','2027-01-09']
  ];for(const [checkpoint,now,from,to] of scenarios){status=ready(checkpoint,now);await page.reload();await page.waitForFunction(([from,to])=>{const d=document.querySelector('#hodoorRecommendedPeriod').dataset;return d.from===from&&d.to===to},[from,to]);assert.equal(await raw.isVisible(),false);}
  status={ready:true,mode:'approved-coded',recommendedPeriod:null};await page.reload();await dates.waitFor();
  assert.equal(await dates.getAttribute('data-from'),null);assert.match(await dates.innerText(),/لا توجد فترة آمنة مقترحة/);assert.equal(await raw.isVisible(),false);
  status={ready:false};await page.reload();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('غير جاهز'));assert.equal(await dates.isVisible(),false);assert.equal(await raw.isVisible(),false);
  assert.equal(await receipt.getAttribute('data-ready'),null);assert.equal(writes.length,4);
  console.log('ACTUAL_CHROMIUM_CODED_INTAKE_RECOMMENDATION_AND_REFRESH_PASS',JSON.stringify({scenarioCount:7,commits,statusReads,rawUploadVisible:false}));await ctx.close();
 }finally{await browser.close();}
});
