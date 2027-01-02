'use strict';
// A cold first-paint regression with a deliberately slow font response. This
// fixture serves the released HTML/CSS/loader; auth/records JS is not invoked.
const {test}=require('node:test'), assert=require('node:assert/strict'),{chromium}=require('playwright'), http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const routes=[
 '/clean-v5/index.html?role=manager','/clean-v5/index.html?role=teacher','/clean-v5/index.html?role=parent','/clean-v5/index.html?role=supervisor',
 '/clean-v5/portal-lab/','/clean-v5/portal-lab/pane/t1/clean-v5/index.html?role=teacher','/clean-v5/portal-lab/pane/parent/clean-v5/index.html?role=parent','/clean-v5/portal-lab/pane/supervisor/clean-v5/index.html?role=supervisor','/clean-v5/landing.html','/clean-v5/hodoor-intake.html'
];
test('All shell entry points wait for both school font faces before painting', {timeout:120000}, async()=>{
 const mime=p=>p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':p.endsWith('.ttf')?'font/ttf':'text/html; charset=utf-8';
 const assets=require('../server-development/clean-v5-assets.cjs').assets(root,{
 HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'592',HANI_PILOT_DEPLOYED_AT:'2027-01-02T00:00:00Z',
 HANI_HODOOR_CODED_UI:'ENABLE_VERIFIED_CODED_UI_V1',HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1'
 });
 assert.ok(assets['/clean-v5/typography-ready.js']?.cleanStatic);
 assert.match(assets['/clean-v5/index.html'].body.toString(),/data-release="1{40}"/);
 assert.match(assets['/clean-v5/hodoor-intake.html'].body.toString(),/data-hani-font="pending"/);
 assert.doesNotMatch(assets['/clean-v5/hodoor-intake.html'].body.toString(),/<style>body\{font-family:/);
 let fontHold=null,releaseFonts=null,failFont=false;
 const server=http.createServer(async(req,res)=>{
  const parsed=new URL(req.url,'http://127.0.0.1');
  let p=parsed.pathname;
  if(!p.startsWith('/clean-v5/portal-lab/')&&require('../server-development/clean-cutover.cjs').handle(req,res,parsed,assets,'1'.repeat(40)))return;
  const pane=p.match(/^\/clean-v5\/portal-lab\/pane\/[a-z0-9]+(\/clean-v5\/.*)$/);
  if(pane)p=pane[1];
  let file=p.startsWith('/clean-v5/portal-lab/')?path.join(root,'server-development/portal-lab-static',p.endsWith('/')?'index.html':path.basename(p)):path.join(root,p);
  if(p.endsWith('/app.js')||p.endsWith('/lab.js')||p.endsWith('/hodoor-intake.js')){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end('// UI shell only, no authentication or records');}
  if(!assets[p]&&(!fs.existsSync(file)||!fs.statSync(file).isFile())){res.writeHead(404);return res.end();}
  if(p.endsWith('.ttf')){if(fontHold)await fontHold;if(failFont){res.writeHead(404);return res.end();}}
  res.writeHead(200,{'Content-Type':assets[p]?.type||mime(file),'Cache-Control':'no-store'});let bytes=assets[p]?.body||fs.readFileSync(file);if(pane&&p.endsWith('/index.html')){const prefix=req.url.split('/clean-v5/index.html')[0];bytes=Buffer.from(bytes.toString().replaceAll('/clean-v5/app.css',prefix+'/clean-v5/app.css').replaceAll('/clean-v5/app.js',prefix+'/clean-v5/app.js'));}res.end(bytes);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM||undefined,args:['--no-sandbox']});
  const base='http://127.0.0.1:'+server.address().port;
  const old=await fetch(base+'/hani-portal.html',{redirect:'manual'});assert.equal(old.status,410);
  const retired=await fetch(base+'/api/signing/v5-original/teacher.html',{redirect:'manual'});assert.equal(retired.status,410);
  const landing=await fetch(base+'/',{redirect:'manual'});assert.equal(landing.status,303);assert.equal(landing.headers.get('location'),'/clean-v5/landing.html');
  // Slow beyond CSS font-display:block's ordinary fallback window.
  for(const route of routes){
   fontHold=new Promise(r=>{releaseFonts=r;});
   const ctx=await browser.newContext(),p=await ctx.newPage();
   // Do not wait for DOMContentLoaded while intentionally withholding the font
   // response; cold preloads can consume the browser's per-origin connections.
   await p.goto(base+route,{waitUntil:'commit'});
   await p.waitForFunction(()=>document.body?.dataset.haniFont==='pending'&&getComputedStyle(document.body).visibility==='hidden',{},{timeout:10000});
   await delay(3300);
   const before=await p.evaluate(()=>({phase:document.body.dataset.haniFont,visibility:getComputedStyle(document.body).visibility}));
   assert.deepEqual(before,{phase:'pending',visibility:'hidden'},route);
   releaseFonts();fontHold=null;
   await p.waitForFunction(()=>document.body.dataset.haniFont==='ready',{},{timeout:15000});
   const state=await p.evaluate(()=>({visibility:getComputedStyle(document.body).visibility,faces:[...document.fonts].filter(f=>f.family.replace(/["']/g,'')==='Noto Naskh Arabic').map(f=>[f.weight,f.status]).sort(),family:getComputedStyle(document.body).fontFamily}));
   assert.equal(state.visibility,'visible');assert.deepEqual(state.faces,[['400','loaded'],['700','loaded']]);assert.match(state.family,/Noto Naskh Arabic/);
   console.log('FIRST_PAINT_APPROVED_FONT',route);
   await ctx.close();
  }
  failFont=true;
  const failing=await browser.newPage();
  await failing.goto(base+routes[0],{waitUntil:'domcontentloaded'});
  await failing.locator('#hani-font-error').waitFor();
  assert.equal(await failing.locator('body').getAttribute('data-hani-font'),'failed');
  assert.equal(await failing.locator('#app').evaluate(e=>getComputedStyle(e).visibility),'hidden');assert.equal(await failing.locator('#hani-font-error').evaluate(e=>getComputedStyle(e).visibility),'visible');
  console.log('FAILURE_NEVER_PAINTS_OLD_UI');
 }finally{releaseFonts?.();if(browser)await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
});
