'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg'),{webkit}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const {open}=require('../server-development/account-admin.cjs');
test('manager explicitly retires selected teacher, retains account and revokes access, can restore',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);
 assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),root=path.join(__dirname,'..');
 let server,browser;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('retire-manager-a','retire-school-a','manager'),('retire-teacher-a','retire-school-a','teacher'),('retire-teacher-b','retire-school-a','teacher'),('retire-manager-b','retire-school-b','manager'),('retire-foreign-teacher','retire-school-b','teacher')");
  await auth.issue('retire-teacher-a');
  const assets={};for(const f of ['hani-account-admin.html','hani-account-admin.js','hani-visual-status.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  server=serve({},auth,assets,{accountAdmin:open(pool),allowInsecureDevelopment:true});await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});
  const url='http://127.0.0.1:'+server.address().port;browser=await webkit.launch();const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  await c.addCookies([{name:'hani_session',value:await auth.issue('retire-manager-a'),url,httpOnly:true,sameSite:'Strict'}]);
  const page=await c.newPage();await page.goto(url+'/hani-account-admin.html');
  const row=page.locator('#rows article').filter({hasText:'retire-teacher-a'});await row.waitFor();
  assert.equal(await page.getByText('retire-foreign-teacher',{exact:false}).count(),0);
  let posts=0;page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/account-admin'))posts++});
  page.once('dialog',d=>d.dismiss());await row.getByRole('button',{name:'إزالة من المعلمين النشطين'}).click();
  await page.locator('#status').filter({hasText:'تم إلغاء الإجراء'}).waitFor();assert.equal(posts,0);
  page.once('dialog',async d=>{assert.match(d.message(),/retire-teacher-a/);await d.accept();});await row.getByRole('button',{name:'إزالة من المعلمين النشطين'}).click();
  await page.locator('#status').filter({hasText:'تم إيقاف الحساب'}).waitFor();
  assert.equal(await row.count(),0);assert.equal(await page.locator('#rows article').filter({hasText:'retire-teacher-b'}).count(),1);
  const q=await pool.query("SELECT id,active FROM hani_sign_accounts WHERE id IN ('retire-teacher-a','retire-teacher-b','retire-foreign-teacher') ORDER BY id");
  assert.deepEqual(q.rows.map(x=>[x.id,x.active]),[['retire-foreign-teacher',true],['retire-teacher-a',false],['retire-teacher-b',true]]);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_sign_sessions WHERE account='retire-teacher-a'")).rows[0].n,0);
  await page.locator('#retiredDetails summary').click();const archived=page.locator('#retiredRows article').filter({hasText:'retire-teacher-a'});await archived.getByRole('button',{name:'اختيار'}).click();
  await page.locator('#enable').click();await page.locator('#status').filter({hasText:'تم تفعيل الحساب'}).waitFor();await row.waitFor();assert.equal(posts,2);
  console.log('V5_TEACHER_RETIRE_RESTORE_MANAGER_POSTGRES_WEBKIT_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end();}
});
