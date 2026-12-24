'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{chromium}=require('playwright');
const pages=['hani-staff-ledger','hani-student-history','hani-student-statistics','hani-timetable','hani-account-admin','hani-archive'];
const permitted=new Set([...pages.flatMap(p=>[p+'.html',p+'.js']),'hani-visual-status.js','hani-portal.html','hani-portal.js','hani-qr.js','hani-password-visibility.js','ink496.js']);
const server=http.createServer((req,res)=>{const name=req.url.split('?')[0].slice(1);if(!permitted.has(name)){res.writeHead(404).end();return}res.setHeader('Content-Type',name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');res.end(fs.readFileSync(path.join(__dirname,name)))});
async function waitKind(page,kind){await page.locator('.hani-visual-status[data-kind="'+kind+'"]').waitFor({state:'visible'})}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.HANI_CHROMIUM?{executablePath:process.env.HANI_CHROMIUM,args:['--no-sandbox']}: {})});
 try{
  for(const [width,height] of [[390,844],[820,1180],[1280,800]])for(const name of pages){
   const page=await browser.newPage({viewport:{width,height}});
   await page.route('**/api/**',r=>r.fulfill({status:401,json:{error:'test'}}));
   await page.goto(base+'/'+name+'.html',{waitUntil:'networkidle'});await page.evaluate(()=>window.HaniVisualStatus.show(document.getElementById('status'),'اختبار','pending'));await waitKind(page,'pending');
   const box=await page.locator('.hani-visual-status').boundingBox();assert(box.width<=width&&box.y>=0,name);
   await page.evaluate(()=>window.HaniVisualStatus.show(document.getElementById('status'),'فشل','error'));await waitKind(page,'error');assert.equal(await page.locator('#status').getAttribute('aria-live'),'assertive');
   await page.getByRole('button',{name:'إخفاء التنبيه'}).click();assert.equal(await page.locator('.hani-visual-status').isVisible(),false);await page.getByRole('button',{name:'إعادة عرض الخطأ'}).click();await waitKind(page,'error');await page.evaluate(()=>window.HaniVisualStatus.show(document.getElementById('status'),'تم','success'));assert.equal(await page.locator('.hani-visual-reopen').isVisible(),false);
   await page.close();
  }
  // Exercise controller itself: hold save response, then reject, then acknowledge.
  const page=await browser.newPage();let release,answer=500,calls=0;
  await page.route('**/api/signing/**',async route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(p.endsWith('/me'))return route.fulfill({json:{id:'manager-test',role:'manager'}});
   if(p.endsWith('/account-admin')&&route.request().method()==='GET')return route.fulfill({json:{manager:'manager-test',accounts:[]}});
   if(p.endsWith('/account-admin')&&route.request().method()==='POST'){
    assert.equal(route.request().postDataJSON().expectedManager,'manager-test');
    calls++;await new Promise(resolve=>{release=resolve});return route.fulfill({status:answer,json:{}});
   }
   return route.fulfill({status:404,json:{}});
  });
  await page.goto(base+'/hani-account-admin.html');await waitKind(page,'success');
  for(const status of [500,200]){
   answer=status;await page.locator('#id').fill('teacher-test');await page.locator('#password').fill('synthetic-only');if(status===200){await page.locator('#role').selectOption('parent');const eye=page.locator('[data-hani-password-toggle][aria-controls="password"]');await eye.click();assert.equal(await page.locator('#password').getAttribute('type'),'text');assert.equal(await page.locator('#password').inputValue(),'synthetic-only');await eye.click();assert.equal(await page.locator('#password').getAttribute('type'),'password');}await page.locator('#create').click();
   await waitKind(page,'pending');assert.equal(await page.locator('.hani-visual-status[data-kind=success]').count(),0);
   for(let i=0;!release&&i<50;i++)await new Promise(r=>setTimeout(r,20));
   assert(release);release();release=null;await waitKind(page,status===200?'success':'error');
   if(status===500){await page.reload();await waitKind(page,'success')}
   else assert.equal(await page.locator('#status').textContent(),'تم إنشاء الحساب');
  }
  assert.equal(calls,2);await page.close();
  // A guest opening Safari is not an error; preserve typing during background session checks.
  const login=await browser.newPage();let signedIn=false,failLogin=true,releaseLogin;
  await login.route('**/api/signing/**',async route=>{
   const p=new URL(route.request().url()).pathname;
   if(p.endsWith('/me'))return route.fulfill(signedIn?{json:{id:'test-teacher',role:'teacher'}}:{status:401,json:{error:'Unauthorized'}});
   if(p.endsWith('/login')){await new Promise(resolve=>{releaseLogin=resolve});if(failLogin)return route.fulfill({status:401,json:{error:'Unauthorized'}});signedIn=true;return route.fulfill({json:{ok:true}})}
   return route.fulfill({status:404,json:{}});
  });
  await login.goto(base+'/hani-portal.html',{waitUntil:'networkidle'});assert.equal(await login.locator('#status').textContent(),'');assert.equal(await login.locator('#login').isVisible(),true);
  await login.locator('#account').fill('test-teacher');await login.locator('#password').fill('synthetic-pass');
  await login.evaluate(()=>window.dispatchEvent(new Event('focus')));await login.waitForTimeout(250);
  assert.equal(await login.locator('#password').inputValue(),'synthetic-pass');
  const eye=login.locator('[data-hani-password-toggle][aria-controls="password"]');
  await eye.waitFor();assert.equal(await login.locator('#password').getAttribute('type'),'password');
  assert.equal(await eye.getAttribute('aria-label'),'إظهار كلمة المرور');
  await eye.click();assert.equal(await login.locator('#password').getAttribute('type'),'text');assert.equal(await login.locator('#password').inputValue(),'synthetic-pass');assert.equal(await eye.getAttribute('aria-label'),'إخفاء كلمة المرور');
  await eye.click();assert.equal(await login.locator('#password').getAttribute('type'),'password');
  assert.equal(await login.locator('#password').getAttribute('autocomplete'),'current-password');console.log('HANI_PASSWORD_VISIBILITY_GUEST_AND_PARENT_INPUT_ONLY_PASS');
  for(const rejected of [true,false]){
   failLogin=rejected;await login.locator('#password').fill('synthetic-pass');await login.locator('#enter').click();await waitKind(login,'pending');
   for(let i=0;!releaseLogin&&i<50;i++)await new Promise(r=>setTimeout(r,20));assert(releaseLogin);releaseLogin();releaseLogin=null;
   await waitKind(login,rejected?'error':'success');
  }
  assert.equal(await login.locator('#home').isVisible(),true);await login.close();
  console.log('HANI_PORTAL_GUEST_LOGIN_FLOW_OK');
  fs.mkdirSync(path.join(__dirname,'portal-visual-evidence'),{recursive:true});
  for(const [kind,width,height] of [['phone',390,844],['tablet',820,1180],['landscape',1180,820],['desktop',1440,900]]){
   const visual=await browser.newPage({viewport:{width,height}});let authed=false;
   await visual.route('**/api/signing/**',r=>r.fulfill(authed?{json:{id:'test-teacher',role:'teacher'}}:{status:401,json:{error:'Unauthorized'}}));
   await visual.goto(base+'/hani-portal.html',{waitUntil:'networkidle'});
   assert(await visual.locator('#login').isVisible());
   assert.equal(await visual.locator('#status').textContent(),'');
   for(const sel of ['.site-header','#login','#account','#password','#enter']){
    const box=await visual.locator(sel).boundingBox();assert(box&&box.x>=0&&box.x+box.width<=width+1,kind+' '+sel);
   }
   assert(await visual.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),kind);
   await visual.screenshot({path:path.join(__dirname,'portal-visual-evidence',kind+'-login.png'),fullPage:true});
   authed=true;await visual.reload({waitUntil:'networkidle'});assert(await visual.locator('#home').isVisible());
   assert.equal(await visual.locator('#links a').count(),5);assert.equal(await visual.locator('#links a:visible').count(),0);assert.equal(await visual.locator('#links .teacher-folder').count(),4);assert(await visual.getByRole('link',{name:'مركز الإشعارات',exact:true}).isVisible());
   const tiles=await visual.locator('#links .teacher-folder').evaluateAll(nodes=>nodes.map(el=>({font:parseFloat(getComputedStyle(el).fontSize),height:el.getBoundingClientRect().height,inside:el.scrollWidth<=el.clientWidth+1})));assert(tiles.every(x=>x.font>=16&&x.height>=140&&x.inside),kind+' folder tile');
   for(const [folder,names] of [['work',['سجل غيابي الشخصي والتراكمي']],['lessons',['جدولي الدراسي','حصصي ومتابعة الطلاب']],['communications',['المراسلات','السجلات والتوقيعات']]]){await visual.locator('[data-teacher-folder="'+folder+'"]').click();for(const name of names)assert(await visual.getByRole('link',{name,exact:true}).isVisible(),kind+' accessible '+name);await visual.evaluate(()=>window.HaniPortalView.show('home'));}await visual.locator('[data-teacher-folder=portfolio]').click();assert.match(await visual.locator('[data-teacher-folder-item=portfolio]').textContent(),/غير مفعّل/);await visual.evaluate(()=>window.HaniPortalView.show('home'));
   assert.equal(await visual.locator('body').evaluate(el=>getComputedStyle(el).userSelect),'none');
   if(await visual.locator('.hani-visual-status').isVisible())await visual.getByRole('button',{name:'إخفاء التنبيه'}).click();
   assert(await visual.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),kind+' home');
   await visual.screenshot({path:path.join(__dirname,'portal-visual-evidence',kind+'-home.png'),fullPage:true});
   await visual.close();
  }
  console.log('HANI_PREMIUM_PORTAL_RESPONSIVE_OK 4 viewports login and dashboard');
  console.log('HANI_EXPANDED_STATUS_OK 6 pages x 3 viewports; controller pending, rejected and acknowledged');
 }finally{await browser.close()}
})().finally(()=>server.close()).catch(e=>{console.error(e);process.exitCode=1});
