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
  page.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400)failed.push(new URL(r.url()).pathname)});
  const response=await page.goto(base+'/legacy-v5.html');
  expect(response.status()).toBe(200);
  await expect.poll(()=>page.evaluate(()=>Boolean(window.schoolDataRepository&&window.schoolStorage492?.state?.revision)),{timeout:45000}).toBe(true);
  await expect.poll(()=>page.evaluate(()=>document.querySelectorAll('script[data-school-boot]').length),{timeout:10000}).toBeGreaterThan(0);
  expect(await page.evaluate(()=>window.SCHOOL_CLOUD||{})).toEqual({});
  expect(errors).toEqual([]);
  expect(failed).toEqual([]);
 }finally{if(browser)await browser.close();if(app)await app.close()}
});
