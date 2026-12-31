'use strict';
// Isolated browser harness: genuine V5 import assets + pair handler. Session,
// unrelated views, Edge downloads and Windows registration are test doubles.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const chromium=process.env.HODOOR_DOM_TEST==='1'?require('./pair-dom.cjs'):require('playwright').chromium;
const {endpoint}=require('../server/pair.cjs');
process.env.HANI_LOCAL_ACCEPTANCE=process.env.HANI_STAFF_RECONCILIATION_PREVIEW='1';
const receive=require('../../staff-evidence-http.cjs').openHttp(null);
const {issue}=require('../server/drop.cjs'),{validate}=require('../windows/host.cjs');
const {update}=require('../extension/worker.js');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'pair-'));
process.env.HOME=process.env.USERPROFILE=home;
assert.equal(os.homedir(),home);
const fixture=arg=>execFileSync(process.platform==='win32'?'python.exe':'python3',[path.join(__dirname,'pair-fixture.py'),home,arg],{encoding:'utf8'});
const downloads=path.join(home,'Downloads'),a=path.join(downloads,'attendance.xlsx'),p=path.join(downloads,'permissions.xlsx');
const manager={id:'acceptance-manager',role:'manager'};
let role='manager',requests=0,browser;
const server=http.createServer(async(req,res)=>{
 try{
  if(['/staff-reconciliation.html','/staff-reconciliation.js'].includes(req.url)){
   res.setHeader('Content-Type',req.url.endsWith('.js')?'application/javascript':'text/html; charset=utf-8');
   return res.end(fs.readFileSync(path.join(__dirname,'../..',req.url)));
  }
  res.setHeader('Content-Type','application/json');
  if(req.url===endpoint){requests++;return await receive(req,res,manager,{profile:async()=>({...manager,role})})}
  res.end(JSON.stringify(req.url.endsWith('/me')?manager:req.url.includes('/summary?')?{totals:{},rows:[]}:[]));
 }catch(e){res.statusCode=e.status||500;res.end(JSON.stringify({error:e.message}))}
});
(async()=>{
 try{
  fixture('make');
  await new Promise((ok,no)=>server.once('error',no).listen(8443,'127.0.0.1',ok));
  browser=await chromium.launch({executablePath:process.env.TEST_BROWSER||'/usr/bin/chromium',headless:true});
  const page=await browser.newPage();page.setDefaultTimeout(6000);
  page.on('pageerror',e=>console.error(e.message));
  const url='http://127.0.0.1:8443/staff-reconciliation.html';
  await page.goto(url);
  const slot=page.locator('#hodoorReceipt[data-ready=yes]');
  await slot.waitFor();
  let listener,ticket,badge;
  const tabs=new Map(),files=[];
  global.chrome={
   storage:{local:{get:async()=>({period:{from:'2026-12-31',to:'2026-12-31'}})}},
   tabs:{query:async()=>[{id:9,url}],update:async()=>{},create:async({url})=>{
    const t={id:tabs.size+files.length+1,url,status:'complete'};tabs.set(t.id,t);return t},
    get:async id=>id===9?{url,status:'complete'}:tabs.get(id),remove:async id=>tabs.delete(id)},
   action:{setBadgeText:async x=>badge=x.text,setTitle:async()=>{}},
   scripting:{executeScript:async({func,args,target})=>{
    if(target.tabId===9)return [{result:await page.evaluate(func,args?.[0])}];
    if(args[3]==='export'){
     const filename=files.length?p:a;
     const file={id:files.length+1,filename,referrer:tabs.get(target.tabId).url,url:'https://hather-ui.moe.gov.sa/download',state:'complete',exists:true,danger:'safe',fileSize:fs.statSync(filename).size,startTime:new Date().toISOString()};
     files.push(file);listener(file);
    }
    return [{result:true}];
   }},
   downloads:{onCreated:{addListener:f=>listener=f,removeListener:()=>listener=null},search:async({id})=>files.filter(f=>f.id===id)},
   runtime:{sendNativeMessage:async(_,req)=>{
    if(req.action==='ready')return {ready:true};
    validate(req,downloads);const result=issue(req);ticket=result.ticket;return result;
   }}
  };
  await update({url:'https://hather-ui.moe.gov.sa/dashboard'});
  console.log(await slot.textContent());
  assert.equal(badge,'✓');assert.equal(await slot.count(),1);assert.equal(requests,1);
  const receipt=await slot.getAttribute('data-receipt');assert.match(receipt,/^[a-f0-9]{64}$/);
  const post=t=>page.evaluate(async ([endpoint,ticket])=>(await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket})})).status,[endpoint,t]);
  assert.equal(await post(ticket),422);
  role='teacher';assert.equal(await post(ticket),403);role='manager';
  process.env.HANI_LOCAL_ACCEPTANCE='0';assert.equal(await post(ticket),404);process.env.HANI_LOCAL_ACCEPTANCE='1';
  const manual=async(f1,f2)=>{
   await page.locator('#hodoorFile').setInputFiles(f1);
   await page.locator('#hodoorPermissions').setInputFiles(f2);
   await page.locator('#hodoorReceive').click();
   await page.waitForFunction(()=>!document.querySelector('#hodoorReceive').disabled);
  };
  await manual(a,p);
  assert.equal(await slot.getAttribute('data-receipt'),receipt);
  assert.equal(await slot.getAttribute('data-duplicate'),'true');
  console.log(await slot.textContent());
  for(const [f1,f2] of [[a,[]],[p,a],[path.join(downloads,'invalid.xlsx'),p]]){
   await manual(f1,f2);assert.equal(await slot.getAttribute('data-error'),'true');assert.equal(await slot.getAttribute('data-receipt'),null);
  }
  await manual(path.join(downloads,'next.xlsx'),p);
  assert.equal(await slot.getAttribute('data-duplicate'),'false');
  console.log(fixture('check'));
 }finally{
  await browser?.close();server.close();fs.rmSync(home,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
