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

test('isolated central legacy staging rejects unauthorized access and stale writes, preserves snapshots after restart',async()=>{
 test.setTimeout(90000);
 const root=process.env.GITHUB_WORKSPACE,launch=require(path.join(root,'server-development/start.cjs')),auth=require(path.join(root,'server-development/sequential-http.cjs')).sessions;
 const config={HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',HANI_LEGACY_PREVIEW:'1',HANI_LEGACY_STAGE:'1',PORT:'0'};
 const {Pool}=require('pg');const setup=new Pool({connectionString:process.env.HANI_TEST_DB});let app;
 const suffix=require('node:crypto').randomUUID(),school='stage-'+suffix,manager='m-'+suffix,teacher='t-'+suffix,other='o-'+suffix;
 try{
 await setup.query(fs.readFileSync(path.join(root,'server-development/legacy-stage.sql'),'utf8'));
 await setup.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'manager'),($3,$2,'teacher'),($4,$5,'manager')",[manager,school,teacher,other,school+'-other']);
 app=await launch.start(config);let base='http://127.0.0.1:'+app.server.address().port;const sessions=auth(app.pool),m=await sessions.issue(manager),t=await sessions.issue(teacher),o=await sessions.issue(other);
 const call=async(token,data)=>{const r=await fetch(base+'/api/signing/legacy-stage',{method:data?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});return {status:r.status,data:await r.json()}};
 expect((await call(null)).status).toBe(401);expect((await call(t)).status).toBe(403);expect((await call(t,{revision:0,payload:{x:1}})).status).toBe(403);
 expect((await call(m)).data).toEqual({revision:0,payload:null});
 expect((await call(m,{revision:0,payload:{draft:'synthetic'}})).status).toBe(400);
 expect((await call(m,{revision:0,payload:{schema:1,staff:[],events:[],draft:'synthetic'}})).data).toEqual({revision:1});
 expect((await call(o)).data).toEqual({revision:0,payload:null});
 const race=await Promise.all([call(m,{revision:1,payload:{schema:1,staff:[],events:[],draft:'a'}}),call(m,{revision:1,payload:{schema:1,staff:[],events:[],draft:'b'}})]);expect(race.map(x=>x.status).sort()).toEqual([200,409]);
 const saved=await call(m);expect(saved.data.revision).toBe(2);
 await app.close();app=null;app=await launch.start(config);base='http://127.0.0.1:'+app.server.address().port;expect(await call(m)).toEqual(saved);
 await app.close();app=null;app=await launch.start({...config,HANI_LEGACY_STAGE:'0'});base='http://127.0.0.1:'+app.server.address().port;expect((await call(m)).status).toBe(404);
 }finally{if(app)await app.close();await setup.query('DELETE FROM hani_legacy_stage WHERE school=$1',[school]).catch(()=>{});await setup.query('DELETE FROM hani_sign_sessions WHERE account=ANY($1::text[])',[[manager,teacher,other]]);await setup.query('DELETE FROM hani_sign_accounts WHERE id=ANY($1::text[])',[[manager,teacher,other]]);await setup.end()}
});

test('V5 confirmed local snapshot can be manually staged with central session',async()=>{test.setTimeout(90000);const root=process.env.GITHUB_WORKSPACE,launch=require(path.join(root,'server-development/start.cjs')),auth=require(path.join(root,'server-development/sequential-http.cjs')).sessions;let app,browser;const {Pool}=require('pg'),pool=new Pool({connectionString:process.env.HANI_TEST_DB}),id='stage-ui-'+require('node:crypto').randomUUID();try{await pool.query(fs.readFileSync(path.join(root,'server-development/legacy-stage.sql'),'utf8'));await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$1,'manager')",[id]);app=await launch.start({HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',HANI_LEGACY_PREVIEW:'1',HANI_LEGACY_STAGE:'1',PORT:'0'});const base='http://127.0.0.1:'+app.server.address().port;browser=await chromium.launch();const context=await browser.newContext({serviceWorkers:'block'});await context.addCookies([{name:'hani_session',value:await auth(app.pool).issue(id),domain:'127.0.0.1',path:'/api/signing',httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();await page.goto(base+'/legacy-v5.html');await expect.poll(()=>page.evaluate(()=>Boolean(window.schoolStorage492?.state?.revision))).toBe(true);const local=await page.evaluate(()=>window.schoolStorage492.readInitial());await page.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'}).click();await expect(page.locator('aside[aria-label="الجلسة المركزية"]')).toContainText('تم حفظ النسخة التجريبية المركزية');const q=await pool.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[id]);expect(q.rows[0]).toEqual({revision:1,payload:local});}finally{if(browser)await browser.close();if(app)await app.close();await pool.query('DELETE FROM hani_legacy_stage WHERE school=$1',[id]);await pool.query('DELETE FROM hani_sign_sessions WHERE account=$1',[id]);await pool.query('DELETE FROM hani_sign_accounts WHERE id=$1',[id]);await pool.end()}});

test('second V5 device cannot overwrite differing central snapshot and can download it without local mutation',async()=>{
 test.setTimeout(90000);const root=process.env.GITHUB_WORKSPACE,launch=require(path.join(root,'server-development/start.cjs')),auth=require(path.join(root,'server-development/sequential-http.cjs')).sessions;
 const {Pool}=require('pg'),pool=new Pool({connectionString:process.env.HANI_TEST_DB}),id='stage-read-'+require('node:crypto').randomUUID();let app,browser;
 try{
 await pool.query(fs.readFileSync(path.join(root,'server-development/legacy-stage.sql'),'utf8'));await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$1,'manager')",[id]);
 app=await launch.start({HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',HANI_LEGACY_PREVIEW:'1',HANI_LEGACY_STAGE:'1',PORT:'0'});const base='http://127.0.0.1:'+app.server.address().port,token=await auth(app.pool).issue(id);
 const payload={schema:1,staff:[],events:[],syntheticMarker:'central-only'};const seed=await fetch(base+'/api/signing/legacy-stage',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({revision:0,payload})});expect(seed.status).toBe(200);
 browser=await chromium.launch();const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:true});await context.addCookies([{name:'hani_session',value:token,domain:'127.0.0.1',path:'/api/signing',httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();await page.goto(base+'/legacy-v5.html');
 await expect.poll(()=>page.evaluate(()=>Boolean(window.schoolStorage492?.state?.revision))).toBe(true);const original=await page.evaluate(()=>window.schoolStorage492.readInitial());const save=page.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'});await expect(save).toBeVisible();await expect(save).toBeDisabled();await expect(page.locator('aside[aria-label="الجلسة المركزية"]')).toContainText('الحفظ محظور');
 const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'تنزيل النسخة المركزية'}).click();const downloaded=await downloadPromise;expect(downloaded.suggestedFilename()).toBe('School-Central-Stage-1.json');expect(JSON.parse(fs.readFileSync(await downloaded.path(),'utf8'))).toEqual(payload);
 expect(await page.evaluate(()=>window.schoolStorage492.readInitial())).toEqual(original);expect((await pool.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[id])).rows[0]).toEqual({revision:1,payload});
 await page.reload();await expect(save).toBeVisible();await expect(save).toBeDisabled();
 await page.getByRole('button',{name:'استعادة النسخة المركزية محليًا'}).click({trial:true});await Promise.all([page.waitForEvent('dialog').then(async dialog=>{expect(dialog.type()).toBe('confirm');await dialog.dismiss()}),page.getByRole('button',{name:'استعادة النسخة المركزية محليًا'}).click()]);await expect.poll(()=>page.evaluate(()=>window.schoolStorage492.readInitial())).toEqual(original);
 const restored={...original,syntheticRestoreMarker:'central-restored'};
 const update=await fetch(base+'/api/signing/legacy-stage',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({revision:1,payload:restored})});expect(update.status).toBe(200);
 await page.reload();await expect.poll(()=>page.evaluate(()=>Boolean(window.schoolStorage492?.state?.revision))).toBe(true);
 const restoreButton=page.getByRole('button',{name:'استعادة النسخة المركزية محليًا'});await expect(restoreButton).toBeEnabled();await Promise.all([page.waitForEvent('dialog').then(async dialog=>{expect(dialog.type()).toBe('confirm');await dialog.accept()}),restoreButton.click()]);
 await expect.poll(()=>page.evaluate(()=>window.schoolStorage492?.readInitial()?.syntheticRestoreMarker)).toBe('central-restored');
 expect(await page.evaluate(()=>window.schoolStorage492.readInitial())).toEqual(restored);
 const backups=await page.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('school-records-durable-492',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});try{return await new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readonly'),store=tx.objectStore('snapshots'),keys=store.getAllKeys(),rows=store.getAll();tx.oncomplete=()=>resolve(keys.result.map((key,i)=>({key,row:rows.result[i]})).filter(x=>String(x.key).startsWith('central-restore-backup-')));tx.onerror=()=>reject(tx.error)})}finally{db.close()}});
 expect(backups.some(x=>JSON.stringify(JSON.parse(x.row.json))===JSON.stringify(original))).toBe(true);
 expect(backups.some(x=>x.row.owner===id)).toBe(true);
 const rollback=page.getByRole('button',{name:'استعادة النسخة المحلية السابقة'});await expect(rollback).toBeEnabled();
 await Promise.all([page.waitForEvent('dialog').then(d=>d.dismiss()),rollback.click()]);
 expect(await page.evaluate(()=>window.schoolStorage492.readInitial())).toEqual(restored);
 await Promise.all([page.waitForEvent('dialog').then(d=>d.accept()),rollback.click()]);
 await expect.poll(()=>page.evaluate(()=>window.schoolStorage492?.readInitial())).toEqual(original);
 expect((await pool.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1',[id])).rows[0]).toEqual({revision:2,payload:restored});




 }finally{if(browser)await browser.close();if(app)await app.close();await pool.query('DELETE FROM hani_legacy_stage WHERE school=$1',[id]);await pool.query('DELETE FROM hani_sign_sessions WHERE account=$1',[id]);await pool.query('DELETE FROM hani_sign_accounts WHERE id=$1',[id]);await pool.end()}
});

test('central portal renders only role-specific navigation and clears expired sessions on focus',async()=>{
 const root=process.env.GITHUB_WORKSPACE,browser=await chromium.launch();
 try{
 const page=await browser.newPage();let role='manager',valid=true;
 await page.route('https://portal.test/**',async route=>{
 const p=new URL(route.request().url()).pathname;
 if(p==='/hani-portal.html')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(root,'hani-portal.html'),'utf8')});
 if(p==='/hani-portal.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,'hani-portal.js'),'utf8')});
 if(p==='/api/signing/me')return route.fulfill({status:valid?200:401,contentType:'application/json',body:JSON.stringify(valid?{id:'fixture',role}:{error:'Unauthorized'})});
 return route.fulfill({status:404,body:''});
 });
 const expected={manager:['hani-attendance-ui','hani-messages','hani-student-communications','hani-sequential-ui','hani-student-history','hani-student-statistics','hani-timetable','hani-notification-inbox','hani-account-admin','hani-staff-ledger','hani-archive'],teacher:['hani-v5-timetable','hani-teacher-followup','hani-messages','hani-sequential-ui','hani-staff-ledger'],parent:['hani-parent-day','hani-student-communications','hani-messages','hani-sequential-ui'],supervisor:['hani-sequential-ui','hani-archive'],student:['hani-sequential-ui']};
 for(const [r,modules] of Object.entries(expected)){role=r;await page.goto('https://portal.test/hani-portal.html');await expect(page.locator('#links a')).toHaveCount(modules.length);const actual=await page.locator('#links a').evaluateAll(nodes=>nodes.map(a=>new URL(a.href).pathname.slice(1).replace(/\.html$/,'')).sort());expect(actual).toEqual([...modules].sort());await expect(page.locator('#favoriteControls input')).toHaveCount(modules.length);if(r==='parent')await expect(page.locator('#teacherBell')).toBeVisible();if(r==='teacher'){await expect(page.locator('#links .teacher-folder')).toHaveCount(4);await expect(page.locator('#links a:visible')).toHaveCount(0);await expect(page.locator('#teacherBell')).toBeVisible();expect(new URL(await page.locator('#teacherBell').getAttribute('href'),'https://portal.test').pathname).toBe('/hani-notification-inbox.html');for(const [folder,names] of [['work',['hani-staff-ledger']],['lessons',['hani-v5-timetable','hani-teacher-followup']],['communications',['hani-messages','hani-sequential-ui']]]){await page.locator('[data-teacher-folder="'+folder+'"]').click();const visible=await page.locator('#links a:visible').evaluateAll(links=>links.map(a=>new URL(a.href).pathname.slice(1).replace(/\.html$/,'')).sort());expect(visible).toEqual([...names].sort());await page.evaluate(()=>window.HaniPortalView.show('home'));}await page.locator('[data-teacher-folder=portfolio]').click();await expect(page.locator('[data-teacher-folder-item=portfolio]')).toHaveText('ملف الإنجاز غير مفعّل لهذا الحساب.');valid=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('#home')).toBeHidden();await expect(page.locator('#links .teacher-folder')).toHaveCount(0);await expect(page.locator('#teacherBell')).toHaveCount(0);await expect(page.locator('#links a')).toHaveCount(0);await expect(page.locator('#favoriteControls input')).toHaveCount(0);await expect(page.locator('#login')).toBeVisible();valid=true;}}

 valid=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('#home')).toBeHidden();await expect(page.locator('#links a')).toHaveCount(0);await expect(page.locator('#favoriteControls input')).toHaveCount(0);await expect(page.locator('#login')).toBeVisible();
 }finally{await browser.close()}
});

test('manager supervisor invitation is school scoped and revocable',async()=>{
 const root=process.env.GITHUB_WORKSPACE,launch=require(path.join(root,'server-development/start.cjs')),auth=require(path.join(root,'server-development/sequential-http.cjs')).sessions;
 const {Pool}=require('pg'),pool=new Pool({connectionString:process.env.HANI_TEST_DB}),suffix=require('node:crypto').randomUUID(),ids=['mgr-','sup-','other-','teacher-'].map(x=>x+suffix);let app;
 try{
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$1,'manager'),($2,$1,'supervisor'),($3,$3,'supervisor'),($4,$1,'teacher')",ids);
 app=await launch.start({HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',PORT:'0'});
 const base='http://127.0.0.1:'+app.server.address().port,session=auth(app.pool),manager=await session.issue(ids[0]),teacher=await session.issue(ids[3]);
 const req=async(path,token,data)=>{const r=await fetch(base+'/api/signing/'+path,{method:data?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')}};
 expect((await req('supervisor-access',manager)).body).toEqual([{id:ids[1]}]);
 expect((await req('supervisor-access',teacher,{account:ids[1],enabled:true})).status).toBe(403);
 expect((await req('supervisor-access',manager,{account:ids[2],enabled:true})).status).toBe(403);
 const grant=await req('supervisor-access',manager,{account:ids[1],enabled:true});expect(grant.status).toBe(200);
 const login=await req('login',null,{account:ids[1],password:grant.body.code});expect(login.status).toBe(200);
 const token=login.cookie.match(/hani_session=([0-9a-f]{64})/)[1];
 expect((await req('me',token)).body.role).toBe('supervisor');
 expect((await req('supervisor-access',manager,{account:ids[1],enabled:false})).status).toBe(200);
 expect((await req('me',token)).status).toBe(401);
 expect((await req('login',null,{account:ids[1],password:grant.body.code})).status).toBe(401);
 }finally{if(app)await app.close();await pool.query('DELETE FROM hani_sign_sessions WHERE account=ANY($1::text[])',[ids]);await pool.query('DELETE FROM hani_sign_credentials WHERE account=ANY($1::text[])',[ids]);await pool.query('DELETE FROM hani_sign_accounts WHERE id=ANY($1::text[])',[ids]);await pool.end()}
});

test('local QR encoder creates reference-compatible QR matrix and canvas without network',async()=>{const root=process.env.GITHUB_WORKSPACE,qr=require(path.join(root,'hani-qr.js')),crypto=require('node:crypto');const m=qr.matrix('https://school.test/hani-portal.html#supervisor=fixture&code=synthetic');expect(m.length).toBe(57);expect(m.every(row=>row.length===57&&row.every(x=>x===0||x===1))).toBe(true);expect(m[0].slice(0,7)).toEqual([1,1,1,1,1,1,1]);expect(m[3].slice(0,7)).toEqual([1,0,1,1,1,0,1]);expect(crypto.createHash('sha256').update(m.flat().join('')).digest('hex')).toBe('cd984ddb296f6c623d2803ebd107fc21d270d924f3a24e7ccaf194de2546dc19');for(const [extra,hash] of [[300,'82368e3724ba1e08b71b8d99b2408ade45dc7d6e75ddf8a861fdb03fa4b75cab'],[900,'06a718486d95c0f7b786dc753d8bf12ba7d1c20558e0aa67249697d35005d0e5'],[1800,'002838b2baec0def39d73ba7ae30b157c6625a80d29f47a61941cc3be9cf5647']])expect(crypto.createHash('sha256').update(qr.matrix('https://school.test/hani-portal.html#supervisor=fixture&code=synthetic'+'x'.repeat(extra)).flat().join('')).digest('hex')).toBe(hash);const browser=await chromium.launch();try{const page=await browser.newPage();await page.setContent('<canvas id="qr"></canvas>');await page.addScriptTag({path:path.join(root,'hani-qr.js')});expect(await page.evaluate(()=>{const c=document.querySelector('canvas');haniQr.draw(c,'https://school.test/hani-portal.html');return c.width>0&&c.getContext('2d').getImageData(0,0,1,1).data[0]===255})).toBe(true)}finally{await browser.close()}});

test('legacy opt-in automatic save only uploads a changed confirmed snapshot',async()=>{
 const root=process.env.GITHUB_WORKSPACE,browser=await chromium.launch();try{
 const page=await browser.newPage();let revision=0,payload=null,writes=0;
 await page.route('https://sync.test/**',async route=>{
 const u=new URL(route.request().url());let response;
 if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'});
 if(u.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:'window.fixture={schema:1,staff:[],events:[]};window.schoolStorage492={idle:async()=>{},verify:async()=>({revision:1}),readInitial:()=>structuredClone(window.fixture),state:{revision:1}};'});
 if(u.pathname==='/bridge.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,'server-development/legacy-session-preview.js'),'utf8')});
 if(u.pathname.endsWith('/me'))response={id:'fixture-manager',role:'manager'};
 else if(u.pathname.endsWith('/legacy-stage/preview'))response={revision,inventory:payload?{verified:true}:null};
 else if(u.pathname.endsWith('/legacy-stage')){if(route.request().method()==='POST'){const b=route.request().postDataJSON();if(b.revision!==revision)return route.fulfill({status:409,contentType:'application/json',body:'{}'});payload=b.payload;revision++;writes++;response={revision};}else response={revision,payload};}
 else return route.fulfill({status:404,body:''});
 return route.fulfill({contentType:'application/json',body:JSON.stringify(response)});
 });
 await page.goto('https://sync.test/');await page.evaluate(()=>{document.body.replaceChildren()});await page.addScriptTag({content:'window.fixture={schema:1,staff:[],events:[]};window.schoolStorage492={idle:async()=>{},verify:async()=>({revision:1}),readInitial:()=>structuredClone(window.fixture),state:{revision:1}};'});await page.addScriptTag({path:path.join(root,'server-development/legacy-session-preview.js')});const toggle=page.getByRole('button',{name:'تفعيل الحفظ التلقائي التجريبي'});await expect(toggle).toBeEnabled();expect(writes).toBe(0);await toggle.click();await expect.poll(()=>writes).toBe(1);await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForTimeout(250);expect(writes).toBe(1);
 await page.evaluate(()=>{window.fixture.synthetic='changed';window.dispatchEvent(new Event('online'))});await expect.poll(()=>writes).toBe(2);expect(payload.synthetic).toBe('changed');
 await page.context().setOffline(true);
 await page.evaluate(()=>{window.fixture.synthetic='offline-change';window.dispatchEvent(new Event('online'))});
 await page.waitForTimeout(300);expect(writes).toBe(2);
 await page.context().setOffline(false);await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect.poll(()=>writes).toBe(3);expect(payload.synthetic).toBe('offline-change');

 await page.getByRole('button',{name:'إيقاف الحفظ التلقائي التجريبي'}).click();await page.evaluate(()=>{window.fixture.synthetic='not-uploaded';window.dispatchEvent(new Event('online'))});await page.waitForTimeout(250);expect(writes).toBe(3);
 revision++;payload={schema:1,staff:[],events:[],synthetic:'remote-change'};await page.evaluate(()=>window.dispatchEvent(new Event('online')));await expect(page.getByText(/توجد نسخة مركزية أحدث.*لم تُستبدل النسخة المحلية/)).toBeVisible();await expect(page.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'})).toBeDisabled();expect(writes).toBe(3);expect(await page.evaluate(()=>window.fixture.synthetic)).toBe('not-uploaded');
 }finally{await browser.close()}
});

test('V5 responsive favorite tiles and editable selection on phone and tablet',async()=>{
 const {webkit,devices}=require('@playwright/test');
 const launch=require(path.join(process.env.GITHUB_WORKSPACE,'server-development/start.cjs'));
 let app,browser;
 try{
 app=await launch.start({HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',HANI_LEGACY_PREVIEW:'1',PORT:'0'});
 const base='http://127.0.0.1:'+app.server.address().port;
 browser=await webkit.launch();
 for(const device of ['iPhone 13','iPad Mini']){
 const page=await browser.newPage({...devices[device],serviceWorkers:'block'});
 try{
 await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 await page.goto(base+'/legacy-v5.html');
 await expect.poll(()=>page.evaluate(()=>Boolean(window.schoolStorage492?.state?.revision)),{timeout:45000}).toBe(true);
 const tile=page.locator('#favorites4987');
 await expect(tile).toBeVisible();
 const info=await tile.evaluate(el=>({height:el.getBoundingClientRect().height,font:parseFloat(getComputedStyle(el.querySelector('b')).fontSize),selection:getComputedStyle(el).getPropertyValue('user-select')||getComputedStyle(el).getPropertyValue('-webkit-user-select'),inside:el.getBoundingClientRect().right<=innerWidth+1&&el.getBoundingClientRect().left>=-1}));
 expect(info.height).toBeGreaterThanOrEqual(95);expect(info.font).toBeGreaterThanOrEqual(16);expect(info.selection).toBe('none');expect(info.inside).toBe(true);
 expect(await page.evaluate(()=>{const input=document.createElement('input');document.querySelector('#app').append(input);const value=getComputedStyle(input).getPropertyValue('user-select')||getComputedStyle(input).getPropertyValue('-webkit-user-select');input.remove();return value})).toBe('text');
 const dates=await page.evaluate(()=>{const d=window.schoolDate4991.dateDisplay('2026-12-16','gregory');return d.replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x))});
 expect(dates.split('-').map(Number)).toEqual([2026,12,16]);
 await page.screenshot({path:test.info().outputPath(device.replace(/ /g,'-')+'.png')});
 await tile.scrollIntoViewIfNeeded();
 await tile.screenshot({path:test.info().outputPath(device.replace(/ /g,'-')+'-favorite.png')});
 await page.screenshot({path:test.info().outputPath(device.replace(/ /g,'-')+'-full.png'),fullPage:true});

 }finally{await page.close()}
 }
 }finally{if(browser)await browser.close();if(app)await app.close()}
});

test('local V5 navigation is offered only to the manager and never in central runtime',async()=>{
 const root=process.env.GITHUB_WORKSPACE,launch=require(path.join(root,'server-development/start.cjs'));
 expect(JSON.parse(launch.assets()['/hani-runtime.json'].body)).toEqual({mode:'central',legacyPreview:false});
 expect(launch.assets()['/legacy-v5.html']).toBeUndefined();
 expect(JSON.parse(launch.legacyAssets()['/hani-runtime.json'].body)).toEqual({mode:'local-acceptance',legacyPreview:true});
 const browser=await chromium.launch();try{
 const page=await browser.newPage();let role='manager',legacy=true;
 await page.route('https://navigation.test/**',async route=>{
 const p=new URL(route.request().url()).pathname;
 if(p==='/hani-portal.html'||p==='/hani-portal.js'||p==='/hani-qr.js')return route.fulfill({contentType:p.endsWith('.html')?'text/html':'text/javascript',body:fs.readFileSync(path.join(root,p.slice(1)))});
 if(p==='/api/signing/me')return route.fulfill({json:{id:'fixture',role}});
 if(p==='/hani-runtime.json')return route.fulfill({json:{mode:legacy?'local-acceptance':'central',legacyPreview:legacy}});
 if(p==='/api/signing/supervisor-access')return route.fulfill({json:[]});
 return route.fulfill({status:404,body:''});
 });
 for(const [r,l,count] of [['manager',true,1],['manager',false,0],['teacher',true,0],['parent',true,0],['supervisor',true,0],['student',true,0]]){
 role=r;legacy=l;const runtimeCheck=r==='manager'?page.waitForResponse(res=>new URL(res.url()).pathname==='/hani-runtime.json'):Promise.resolve();await page.goto('https://navigation.test/hani-portal.html');
 await expect(page.locator('#home')).toBeVisible();await expect(page.locator('#login')).toBeHidden();await runtimeCheck;
 await expect(page.locator('#links a[href="/legacy-v5.html"]')).toHaveCount(count);
 }
 }finally{await browser.close()}
});

test('guarded V5 acceptance denies anonymous and non-manager direct access and revokes access on logout',async()=>{
 const root=process.env.GITHUB_WORKSPACE,launch=require(path.join(root,'server-development/start.cjs')),auth=require(path.join(root,'server-development/sequential-http.cjs')).sessions;
 const {Pool}=require('pg'),pool=new Pool({connectionString:process.env.HANI_TEST_DB}),suffix=require('node:crypto').randomUUID(),ids=['manager','teacher','parent','supervisor','student'].map(r=>r+'-'+suffix);
 let app;
 try{
 for(let i=0;i<ids.length;i++)await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[ids[i],ids[0],['manager','teacher','parent','supervisor','student'][i]]);
 await expect(launch.start({HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_GUARDED_PREVIEW:'1',PORT:'0'})).rejects.toThrow('Guarded preview requires local acceptance');
 app=await launch.start({HANI_DATABASE_URL:process.env.HANI_TEST_DB,HANI_LOCAL_ACCEPTANCE:'1',HANI_LEGACY_PREVIEW:'1',HANI_GUARDED_PREVIEW:'1',PORT:'0'});
 const base='http://127.0.0.1:'+app.server.address().port,sessions=auth(app.pool);
 const paths=['/legacy-v5.html','/legacy-session-preview.js','/templates-v6/01.pdf'];
 for(const p of paths)expect((await fetch(base+p)).status).toBe(401);
 for(const id of ids.slice(1)){const token=await sessions.issue(id);for(const p of paths)expect((await fetch(base+p,{headers:{Cookie:'hani_session='+token}})).status).toBe(403)}
 await sessions.provision(ids[0],'synthetic-test-password');
 const login=await fetch(base+'/api/signing/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({account:ids[0],password:'synthetic-test-password'})});
 expect(login.status).toBe(200);const cookie=login.headers.get('set-cookie');expect(cookie).toContain('Path=/;');const header={Cookie:cookie.split(';')[0]};
 for(const p of paths)expect((await fetch(base+p,{headers:header})).status).toBe(200);
 expect((await fetch(base+'/api/signing/logout',{method:'POST',headers:header})).status).toBe(200);
 for(const p of paths)expect((await fetch(base+p,{headers:header})).status).toBe(401);
 }finally{if(app)await app.close();await pool.query('DELETE FROM hani_sign_sessions WHERE account=ANY($1::text[])',[ids]);await pool.query('DELETE FROM hani_sign_credentials WHERE account=ANY($1::text[])',[ids]);await pool.query('DELETE FROM hani_sign_accounts WHERE id=ANY($1::text[])',[ids]);await pool.end()}
});
