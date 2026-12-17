const {test,expect,chromium}=require('@playwright/test');const fs=require('node:fs'),path=require('node:path');const layout=fs.readFileSync(path.join(process.env.GITHUB_WORKSPACE,'layout4987.js'),'utf8');const home=layout.slice(layout.indexOf('function home(){'),layout.indexOf('function favoritesPage(){'));test('favorite folder and independent tiles preserve launch targets',async()=>{const browser=await chromium.launch();try{const page=await browser.newPage();await page.setContent('<main id="app"><div class="grid"></div></main>');const result=await page.evaluate(home=>{const app=document.querySelector('main'),db={favoriteMode4987:'tiles'},prefs=()=>[{id:'r:ledger',label:'سجل'},{id:'r:waiting',label:'انتظار'}],button=(s,fn)=>{const b=document.createElement('button');b.onclick=fn;return b},go=()=>{},launch=id=>window.chosen=id;eval(home+';home()');app.querySelector('[data-favorite-tile="r:waiting"]').click();const tiles=app.querySelectorAll('[data-favorite-tile]').length;app.querySelector('.grid').replaceChildren();db.favoriteMode4987='folder';eval(home+';home()');return {tiles,chosen:window.chosen,folder:!!app.querySelector('#favorites4987'),remaining:app.querySelectorAll('[data-favorite-tile]').length}},home);expect(result).toEqual({tiles:2,chosen:'r:waiting',folder:true,remaining:0});}finally{await browser.close()}});

test('standalone local V5 preview loads original boot in Chromium without external network',async()=>{
 test.setTimeout(90000);
 const launch=require(path.join(process.env.GITHUB_WORKSPACE,'server-development/start.cjs'));
 let app,browser;
 try{
  app=await launch.start({HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',HANI_LEGACY_PREVIEW:'1',PORT:'0'});
  const base='http://127.0.0.1:'+app.server.address().port;
  browser=await chromium.launch();
  const page=await browser.newPage({serviceWorkers:'block'});
  const failed=[],errors=[];
  await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(!r.url().startsWith(base+'/')||r.status()<400)return;const pathname=new URL(r.url()).pathname;if(pathname==='/api/signing/me'&&r.status()===401&&r.request().method()==='GET')return;failed.push(pathname+':'+r.status())});
  const response=await page.goto(base+'/legacy-v5.html');
  expect(response.status()).toBe(200);
  await expect.poll(()=>page.evaluate(()=>Boolean(window.schoolDataRepository&&window.schoolStorage492?.state?.revision)),{timeout:45000}).toBe(true);
  await expect.poll(()=>page.evaluate(()=>document.querySelectorAll('script[data-school-boot]').length),{timeout:10000}).toBeGreaterThan(0);
  expect(await page.evaluate(()=>window.SCHOOL_CLOUD||{})).toEqual({});
  const unauthenticated=await page.evaluate(async()=> (await fetch('/api/signing/me',{credentials:'same-origin',cache:'no-store'})).status);
  expect(unauthenticated).toBe(401);
  expect(errors).toEqual([]);
  expect(failed).toEqual([]);
 }finally{if(browser)await browser.close();if(app)await app.close()}
});

test('all 76 legacy catalog PDFs are served intact only in local preview',async()=>{
 test.setTimeout(90000);
 const root=process.env.GITHUB_WORKSPACE,launch=require(path.join(root,'server-development/start.cjs'));
 const config={HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',PORT:'0'};
 const files=Array.from({length:38},(_,i)=>String(i+1).padStart(2,'0')).flatMap(n=>['templates-v6/'+n+'.pdf','templates4985/identity-'+n+'.pdf']);
 let app,browser;
 try{
  app=await launch.start({...config,HANI_LEGACY_PREVIEW:'1'});
  let base='http://127.0.0.1:'+app.server.address().port;
  browser=await chromium.launch();
  const page=await browser.newPage({serviceWorkers:'block'});
  await page.goto(base+'/legacy-v5.html');
  const results=await page.evaluate(async files=>Promise.all(files.map(async file=>{const r=await fetch('/'+file);const bytes=new Uint8Array(await r.arrayBuffer());const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');return {file,status:r.status,type:r.headers.get('content-type'),magic:String.fromCharCode(...bytes.slice(0,5)),hash}})),files);
  for(const r of results){expect(r.status,r.file).toBe(200);expect(r.type).toBe('application/pdf');expect(r.magic).toBe('%PDF-');expect(r.hash).toBe(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,r.file))).digest('hex'))}
  expect((await fetch(base+'/templates-v6/39.pdf')).status).not.toBe(200);
  expect((await fetch(base+'/server-development/schema.sql')).status).not.toBe(200);
  await browser.close();browser=null;await app.close();app=null;
  app=await launch.start(config);base='http://127.0.0.1:'+app.server.address().port;
  for(const file of files)expect((await fetch(base+'/'+file)).status).not.toBe(200);
 }finally{if(browser)await browser.close();if(app)await app.close()}
});

test('legacy preview reads central manager cookie without importing local data and reflects logout',async()=>{
 const root=process.env.GITHUB_WORKSPACE,launch=require(path.join(root,'server-development/start.cjs')),auth=require(path.join(root,'server-development/sequential-http.cjs')).sessions;
 let app,browser;
 try{
 app=await launch.start({HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',HANI_LEGACY_PREVIEW:'1',PORT:'0'});
 const base='http://127.0.0.1:'+app.server.address().port;
 browser=await chromium.launch();const context=await browser.newContext({serviceWorkers:'block'});const page=await context.newPage();
 await page.goto(base+'/legacy-v5.html');const bar=page.locator('aside[aria-label="الجلسة المركزية"]');
 await expect(bar).toContainText('البيانات غير متزامنة');
 const token=await auth(app.pool).issue('m');
 await context.addCookies([{name:'hani_session',value:token,domain:'127.0.0.1',path:'/api/signing',httpOnly:true,sameSite:'Strict'}]);
 await page.reload();await expect(bar).toContainText('جلسة المدير المركزية متصلة');
 expect(await page.evaluate(()=>document.cookie)).not.toContain(token);
 const logout=await page.evaluate(async()=> (await fetch('/api/signing/logout',{method:'POST',credentials:'same-origin'})).status);
 expect(logout).toBe(200);await page.reload();await expect(bar).toContainText('البيانات غير متزامنة');
 expect(launch.assets()['/legacy-session-preview.js']).toBeUndefined();
 }finally{if(browser)await browser.close();if(app)await app.close()}
});
