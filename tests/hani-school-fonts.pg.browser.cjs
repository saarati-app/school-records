'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{chromium}=require('playwright'),{bootstrap}=require('./portal-lab-fixture.cjs');
const {serve}=require('../server-development/sequential-http.cjs'),{attach}=require('../server-development/portal-lab.cjs');
const pass='SyntheticLabFixture2026A!',base='/clean-v5/portal-lab/',slots=['t1','t2','t3','t4','parent','supervisor'];
const role=s=>s.startsWith('t')?'teacher':s;
const api=(s,route)=>base+'pane/'+s+'/api/signing/'+route;
const headers=s=>({'X-Hani-Role':role(s),'X-Hani-Clean-Client':'1','content-type':'application/json'});
const home='[data-view=home]';
test('Bundled Arabic school fonts load in actual standalone and pane-local portal layouts', {timeout:240000},async()=>{
 const cfg=new URL(process.env.LAB_DATABASE_URL);assert.equal(cfg.pathname,'/hani_portal_lab');assert.ok(['127.0.0.1','postgres'].includes(cfg.hostname));
 const pool=new Pool({connectionString:cfg.href,max:7});let server,browser;
 const launch=async(f,port=0)=>{server=serve(f.records,f.auth,f.assets,f.options);attach(server,{auth:f.auth,pool,assets:f.assets,allowInsecure:true});await new Promise((r,j)=>{server.once('error',j);server.listen(port,'127.0.0.1',r)});return server.address().port;};
 const close=async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));server=null;}};
 try{
  const f=await bootstrap(pool);const port=await launch(f),url='http://127.0.0.1:'+port;
  browser=await chromium.launch({executablePath:process.env.HANI_CHROMIUM,args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:1180,height:820}}),mgr=await ctx.newPage(),lab=await ctx.newPage();
  await mgr.goto(url+'/clean-v5/index.html?role=manager');await mgr.getByLabel('اسم المستخدم').fill('lab-manager');await mgr.getByLabel('كلمة المرور').fill(pass);await mgr.locator('form button[type=submit]').click();await mgr.locator(home).waitFor({timeout:30000});
  await lab.goto(url+base);await lab.getByRole('heading',{name:'مختبر البوابات'}).waitFor();
  for(const s of slots){const account=s==='supervisor'?f.qr.account:s==='parent'?'lab-parent':'lab-teacher-'+s.slice(1),password=s==='supervisor'?f.qr.code:pass;const r=await ctx.request.post(url+api(s,'role-login'),{headers:headers(s),data:{account,password,expectedRole:role(s)}});assert.equal(r.status(),200,await r.text());}
  const assertPanes=async()=>{for(const s of slots){const r=await ctx.request.get(url+api(s,'me'));assert.equal(r.status(),200,s);assert.equal((await r.json()).id,f.roster[s].id,s);}const m=await ctx.request.get(url+'/api/signing/me',{headers:{'X-Hani-Role':'manager'}});assert.equal((await m.json()).id,f.roster.manager.id);};
  await assertPanes();
  const check=async(p,tag)=>{await p.locator('body[data-hani-font=ready]').waitFor({timeout:20000});const faces=await p.evaluate(()=>({loaded:[...document.fonts].map(x=>[x.family,x.weight,x.status]),computed:getComputedStyle(document.body).fontFamily,width:document.documentElement.scrollWidth,viewport:innerWidth,visibility:getComputedStyle(document.body).visibility}));assert.ok(['400','700'].every(w=>faces.loaded.some(x=>x[0].replace(/["']/g,'')==='Noto Naskh Arabic'&&x[1]===w&&x[2]==='loaded')),JSON.stringify(faces));assert.equal(faces.visibility,'visible');assert.match(faces.computed,/Noto Naskh Arabic/);assert.ok(faces.width<=faces.viewport+1,JSON.stringify(faces)); console.log('FONT_BROWSER_ACTUAL_LOADED',tag,JSON.stringify(faces));};
  const response=await ctx.request.get(url+'/clean-v5/fonts/NotoNaskhArabic-Regular.ttf');assert.equal(response.status(),200);assert.match(response.headers()['content-type'],/^font\/ttf/);assert.equal(require('node:crypto').createHash('sha256').update(await response.body()).digest('hex'),'8c67eaa2f0086872628fc3f7f760386f83c8be5c5e9a1ba3a38891237b2ac7cb');
  await check(mgr,'manager-desktop');const cdp=await ctx.newCDPSession(mgr);await cdp.send('DOM.enable');await cdp.send('CSS.enable');const {root}=await cdp.send('DOM.getDocument');const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'[data-view=home] h1'});const platform=(await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts;assert.ok(platform.some(x=>x.familyName==='Noto Naskh Arabic'&&x.isCustomFont&&x.glyphCount>3),JSON.stringify(platform));console.log('FONT_ACTUAL_ARABIC_GLYPH_CUSTOM_FACE_PASS',JSON.stringify(platform));
  await lab.reload();await check(lab,'portal-lab');await lab.getByRole('button',{name:'جميع البوابات'}).click();
  for(const s of slots){const frame=lab.locator('[data-slot='+s+'] iframe');await frame.scrollIntoViewIfNeeded();const t=lab.frames().find(f=>f.url().includes('/pane/'+s+'/'));await frame.contentFrame().locator(home).waitFor({timeout:30000});const actual=lab.frames().find(f=>f.url().includes('/pane/'+s+'/'))||t;assert.ok(actual,s);await check(actual,s+'-lab-pane');}
  await assertPanes();
  for(const view of ['records','records-daily','records-weekly','records-monthly','records-annual','records-general','absence-folder','tasks','other-files']){await mgr.goto(url+'/clean-v5/index.html?role=manager&view='+view);await mgr.locator('[data-view="'+view+'"]').waitFor({timeout:30000});await check(mgr,'record-'+view);assert.equal(await mgr.locator('#app').count(),1);assert.equal(await mgr.locator('#view').count(),1);}
  await mgr.goto(url+'/clean-v5/index.html?role=manager');await mgr.locator(home).waitFor({timeout:30000});
  await mgr.setViewportSize({width:390,height:844});await check(mgr,'manager-mobile');
  const alerts=await ctx.request.get(url+api('t1','me'));assert.equal(alerts.status(),200);await ctx.close();
 }finally{if(browser)await browser.close();await close();await pool.end();}
});
