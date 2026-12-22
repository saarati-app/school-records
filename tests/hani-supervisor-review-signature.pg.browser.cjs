'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID,createHash}=require('node:crypto'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{PDFDocument}=require('pdf-lib');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/sequential-store.cjs'),reviews=require('../server-development/supervisor-reviews.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const ink={version:1,strokes:[{width:0.012,points:[[0.15,0.2],[0.5,0.6],[0.85,0.3]]}]};
test('authorized supervisor optional handwritten review binds exact version; exported copy adds review while original stays immutable',{timeout:120000},async()=>{
 const url=new URL(process.env.HANI_SUPERVISOR_REVIEW_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_supervisor_review');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href}),root=path.join(__dirname,'..'),store=open(pool),service=reviews.open(pool),auth=sessions(pool);let server,windows,apple;
 const m={id:'review-manager'},t={id:'review-teacher'},s={id:'supervisor-shared-fixture'},other={id:'review-other'},foreign={id:'review-foreign'};
 try{
  for(const f of ['schema.sql','sessions.sql','supervisor-reviews.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  await pool.query(fs.readFileSync(path.join(root,'server-development','supervisor-reviews.sql'),'utf8')); // idempotent
  await pool.query("CREATE ROLE hani LOGIN; GRANT SELECT, INSERT ON public.hani_sign_supervisor_reviews TO hani");
  const grants=(await pool.query("SELECT has_table_privilege('hani','hani_sign_supervisor_reviews','SELECT') AS r,has_table_privilege('hani','hani_sign_supervisor_reviews','INSERT') AS i,has_table_privilege('hani','hani_sign_supervisor_reviews','UPDATE') AS u,has_table_privilege('hani','hani_sign_supervisor_reviews','DELETE') AS d")).rows[0];assert.deepEqual(grants,{r:true,i:true,u:false,d:false});
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('review-manager','review-school','manager'),('review-teacher','review-school','teacher'),('supervisor-shared-fixture','review-school','supervisor'),('review-other','review-school','supervisor'),('review-foreign','other-school','supervisor')");
  const id='review-approved';await store.create(m,id,'مستند تجريبي معتمد',[{id:'manager',account:m.id,role:'manager'},{id:'teacher',account:t.id,role:'teacher'}]);
  await store.change(m,id,1,'sign',{slot:'manager',ink,method:'remote'});await store.change(t,id,2,'sign',{slot:'teacher',ink,method:'remote'});const approved=await store.change(m,id,3,'approve');
  await store.grant(m,id,s.id,true);const original=await store.pdf(m,id),before=await store.read(m,id),version=approved.version;
  const assets={};for(const f of ['hani-sequential-ui.html','hani-sequential-ui.js','ink496.js','hani-visual-status.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  server=serve(store,auth,assets,{supervisorReviews:service,allowInsecureDevelopment:true});await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const origin='http://127.0.0.1:'+server.address().port,entry=origin+'/hani-sequential-ui.html?portal=1&v5=1&record='+id;
  windows=await chromium.launch();apple=await webkit.launch();
  const page=async(browser,actor,device)=>{const ctx=await browser.newContext(device?{...devices[device]}:{viewport:{width:1280,height:800}});await ctx.addCookies([{name:'hani_session',value:await auth.issue(actor.id),url:origin,httpOnly:true,sameSite:'Strict'}]);return ctx.newPage()};
  const manager=await page(windows,m),supervisor=await page(apple,s,'iPhone 13'),denied=await page(apple,other,'iPad Mini'),teacher=await page(windows,t),outsider=await page(windows,foreign);
  await manager.goto(entry);await manager.locator('#document').waitFor({state:'visible'});await supervisor.goto(entry);await supervisor.locator('#supervisor-review-form').waitFor({state:'visible'});
  assert.equal(await supervisor.locator('#approve').isVisible(),false);assert.equal(await supervisor.locator('#sign-area').isVisible(),false);
  assert.equal(await manager.locator('#supervisor-review-area').isVisible(),false);
  await supervisor.locator('#supervisor-review-name').fill('مشرف تجريبي أول');const pad=supervisor.locator('#supervisor-review-pad');await pad.scrollIntoViewIfNeeded();const box=await pad.boundingBox();await supervisor.mouse.move(box.x+box.width*.2,box.y+box.height*.3);await supervisor.mouse.down();await supervisor.mouse.move(box.x+box.width*.75,box.y+box.height*.6,{steps:12});await supervisor.mouse.up();
  await supervisor.locator('#supervisor-review-save').click();
  const wait=async(p,sel,text)=>p.waitForFunction(([s,v])=>document.querySelector(s)?.textContent.includes(v),[sel,text],{timeout:25000});
  await wait(supervisor,'#supervisor-review-list','مشرف تجريبي أول');await wait(manager,'#supervisor-review-list','مشرف تجريبي أول');
  assert.equal(await manager.locator('#supervisor-review-form').isVisible(),false);
  const v=(await service.list(m,id)).rows[0];assert.equal(v.actor,s.id);assert.equal(v.version,version);assert.equal(v.archiveDigest,sha(original));assert.deepEqual(await store.read(m,id),before);assert.deepEqual(await store.pdf(m,id),original);
  const endpoint=origin+'/api/signing/records/'+id+'/supervisor-reviews';const download=await supervisor.request.get(endpoint+'/'+v.id+'/pdf');assert.equal(download.status(),200);const combinedBytes=await download.body(),reviewed=await PDFDocument.load(combinedBytes),old=await PDFDocument.load(original);const evidence=process.env.HANI_SUPERVISOR_REVIEW_ARTIFACTS;if(evidence){fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,'original-synthetic.pdf'),original);fs.writeFileSync(path.join(evidence,'reviewed-synthetic.pdf'),combinedBytes)}assert.equal(reviewed.getPageCount(),old.getPageCount()+1);assert.deepEqual(await store.pdf(m,id),original);
  const post=(page,body)=>page.request.post(endpoint,{data:body});
  const second={requestId:randomUUID(),version,expectedAccount:s.id,name:'مشرف تجريبي ثان',ink};assert.equal((await post(supervisor,second)).status(),200);assert.equal((await post(supervisor,second)).status(),200);assert.equal((await service.list(m,id)).rows.length,2);
  assert.equal((await post(supervisor,{...second,requestId:randomUUID()})).status(),409);
  assert.equal((await denied.request.get(endpoint)).status(),404);assert.equal((await outsider.request.get(endpoint)).status(),404);assert.equal((await teacher.request.get(endpoint)).status(),403);assert.equal((await post(manager,{...second,expectedAccount:m.id,requestId:randomUUID()})).status(),403);
  assert.equal((await denied.request.get(endpoint+'/'+v.id+'/pdf')).status(),404);
  // A different authorized supervisor's cookie cannot expose that person's review in
  // a stale open page that still belongs to the first supervisor.
  await store.grant(m,id,other.id,true);await service.sign(other,id,{requestId:randomUUID(),version,expectedAccount:other.id,name:'مشرف مختلف تماماً',ink});
  const stale=await page(apple,s,'iPad Mini');await stale.goto(entry);await wait(stale,'#supervisor-review-list','مشرف تجريبي أول');
  await stale.context().addCookies([{name:'hani_session',value:await auth.issue(other.id),url:origin,httpOnly:true,sameSite:'Strict'}]);await stale.evaluate(()=>window.dispatchEvent(new Event('online')));
  await stale.waitForFunction(()=>document.querySelector('#document')?.hidden===true,undefined,{timeout:20000});
  assert.doesNotMatch(await stale.locator('#supervisor-review-list').innerText(),/مشرف مختلف تماماً/);
  const pending='review-pending';await store.create(m,pending,'مستند غير معتمد',[{id:'manager',account:m.id,role:'manager'}]);await store.grant(m,pending,s.id,true);
  const pendingReview=await service.sign(s,pending,{requestId:randomUUID(),version:1,expectedAccount:s.id,name:'مشرف تجريبي أول',ink});assert.equal(pendingReview.archiveDigest,null);
  await store.change(m,pending,1,'edit',{body:'مستند تغير بعد الاطلاع'});await assert.rejects(service.sign(s,pending,{requestId:randomUUID(),version:1,expectedAccount:s.id,name:'مشرف تجريبي ثالث',ink}),{status:409});
  const history=await service.list(m,pending);assert.equal(history.recordVersion,2);assert.equal(history.rows[0].version,1);assert.equal((await PDFDocument.load(await service.pdf(m,pending,pendingReview.id))).getPageCount(),1);
  const cancelled=await store.change(m,pending,2,'cancel',{reason:'إلغاء تجريبي'});await assert.rejects(service.sign(s,pending,{requestId:randomUUID(),version:cancelled.version,expectedAccount:s.id,name:'مشرف آخر',ink}),{status:409});assert.equal((await service.list(m,pending)).rows.length,1);
  await store.grant(m,id,s.id,false);assert.equal((await supervisor.request.get(endpoint)).status(),404);assert.equal((await supervisor.request.get(endpoint+'/'+v.id+'/pdf')).status(),404);await supervisor.waitForFunction(()=>document.querySelector('#supervisor-review-area')?.hidden===true,undefined,{timeout:20000});assert.equal((await service.list(m,id)).rows.length,3);
  console.log('HANI_SUPERVISOR_OPTIONAL_EXACT_VERSION_REVIEW_IMMUTABLE_PDF_SCOPE_PASS');
 }finally{if(windows)await windows.close();if(apple)await apple.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}await pool.end()}
});