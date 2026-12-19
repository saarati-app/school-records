'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Pool}=require('pg');
const {webkit}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
const {open:openStudentStore}=require('../server-development/student-store.cjs');
const ownerDashboard=require('../server-development/project-owner-dashboard.cjs');

test('school approval and recipient attachment access stay separate from the exclusive owner grant',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);
 assert.ok(db.hostname==='127.0.0.1'&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href});
 const owner='fixture-owner',teacher='fixture-teacher',student='fixture-student',parent='fixture-parent',other='fixture-other-school',school='fixture-school';
 const date='2026-12-23',bytes=Buffer.from('%PDF-1.7\nsynthetic fixture');
 const auth=sessions(pool),studentStore=openStudentStore(pool);
 const dashboard=ownerDashboard.open({pool,env:{HANI_PROJECT_OWNER_ACCOUNT:owner,HANI_PROJECT_OWNER_SCHOOL:school}});
 const assets={};
 for(const file of ['hani-messages.html','hani-messages.js','hani-visual-status.js']){
  assets['/'+file]={type:file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',file))};
 }
 let browser,server;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$6,'manager'),($2,$6,'teacher'),($3,$6,'student'),($4,$6,'parent'),($5,'other-school','manager')",[owner,teacher,student,parent,other,school]);
  await pool.query('INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES ($1,$2,$3,$4)',[parent,student,school,owner]);
  await pool.query('INSERT INTO hani_project_owner_grant(account,school,enabled) VALUES ($1,$2,true)',[owner,school]);
  await studentStore.create({id:owner},student,date,[{period:1,start:420,end:465,teacher}]);
  const msg=await studentStore.sendMessage({id:teacher},{student,date,period:1,recipient:parent,body:'Synthetic approval fixture',attachments:[{name:'fixture.pdf',type:'application/pdf',data:bytes.toString('base64')}]});
  const file=(await studentStore.messages({id:owner})).find(x=>x.id===msg.id).attachments[0];
  server=serve({},auth,assets,{ownerDashboard:dashboard,studentStore,allowInsecureDevelopment:true});
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});
  const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch();
  async function context(id){
   const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,acceptDownloads:true});
   await ctx.addCookies([{name:'hani_session',value:await auth.issue(id),url,httpOnly:true,sameSite:'Strict'}]);
   return ctx;
  }
  const manager=await context(owner),guardian=await context(parent),outside=await context(other);
  const ownerAccess=async ctx=>(await (await ctx.request.get(url+'/api/signing/project-owner/access')).json()).allowed;
  const fileUrl=url+'/api/signing/attendance/message-file/'+msg.id+'/'+file.id;
  assert.equal(await ownerAccess(manager),true);
  assert.equal(await ownerAccess(guardian),false);
  assert.equal(await ownerAccess(outside),false);
  assert.equal((await guardian.request.get(fileUrl)).status(),404);
  const review=await manager.newPage();
  await review.goto(url+'/hani-messages.html?portal=1');
  await review.getByRole('button',{name:'قبول وإرسال'}).click();
  await review.getByText('تم اعتماد الرسالة',{exact:true}).waitFor();
  assert.equal((await outside.request.get(fileUrl)).status(),404);
  const portal=await guardian.newPage();
  await portal.goto(url+'/hani-messages.html?portal=1');
  await portal.getByRole('button',{name:'فتح الرسالة',exact:true}).click();
  await portal.getByRole('button',{name:'فتح المرفق: fixture.pdf',exact:true}).click();
  await portal.getByRole('link',{name:'حفظ الملف',exact:true}).waitFor();
  const response=await guardian.request.get(fileUrl);
  assert.equal(response.status(),200);
  assert.equal(response.headers()['cache-control'],'no-store');
  assert.deepEqual(await response.body(),bytes);
  await pool.query('UPDATE hani_project_owner_grant SET enabled=false WHERE account=$1',[owner]);
  assert.equal(await ownerAccess(manager),false);
  assert.equal((await manager.request.get(fileUrl)).status(),200);
  await pool.query('DELETE FROM hani_sign_parent_links WHERE parent=$1 AND school=$2',[parent,school]);
  assert.equal((await guardian.request.get(fileUrl)).status(),404);
  console.log('HANI_PERMISSIONS_RELEASE_BROWSER_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});
