'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const jsQR=require('jsqr');
const {Pool}=require('pg'),{webkit}=require('playwright'),{serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/sequential-store.cjs'),admin=require('../server-development/account-admin.cjs');
test('manager generated shared QR link works in two supervisor WebKit sessions and close revokes access',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),root=path.join(__dirname,'..');let server,browser;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('qr-browser-manager','qr-browser-school','manager')");
  await auth.provision('qr-browser-manager','isolated-qr-browser-password');
  const assets={};for(const f of ['hani-account-admin.html','hani-account-admin.js','hani-portal.html','hani-portal.js','hani-visual-status.js','hani-qr.js'])assets['/'+f]={type:f.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,f))};
  server=serve(open(pool),auth,assets,{accountAdmin:admin.open(pool),allowInsecureDevelopment:true});await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const url='http://127.0.0.1:'+server.address().port;
  browser=await webkit.launch();
  const c=await browser.newContext({viewport:{width:820,height:1180},hasTouch:true}),m=await c.newPage();
  await m.goto(url+'/hani-portal.html');await m.locator('#account').fill('qr-browser-manager');await m.locator('#password').fill('isolated-qr-browser-password');await m.locator('#enter').click();await m.locator('#home').waitFor({state:'visible'});
  await m.getByRole('link',{name:'إدارة الحسابات والصلاحيات'}).click();await m.locator('#panel').waitFor({state:'visible'});
  m.once('dialog',d=>d.accept());await m.locator('#openShared').click();await m.locator('#sharedBox').waitFor({state:'visible'});
  const link=await m.locator('#sharedLink').inputValue(),u=new URL(link);assert.equal(u.origin,url);assert.ok(new URLSearchParams(u.hash.slice(1)).get('code'));
  const pixels=await m.locator('#sharedQr').evaluate(c=>({width:c.width,height:c.height,rgba:Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data)}));
  const decoded=jsQR(Uint8ClampedArray.from(pixels.rgba),pixels.width,pixels.height,{inversionAttempts:'dontInvert'});assert.ok(decoded,'Canvas QR must be machine-readable');assert.equal(decoded.data,link,'Decoded QR must contain exact generated link');
  const enter=async()=>{const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),p=await c.newPage();await p.goto(decoded.data);assert.equal(new URL(p.url()).hash,'');await p.locator('#home').waitFor({state:'visible'});const me=await p.evaluate(async()=>await (await fetch('/api/signing/me')).json());assert.equal(me.role,'supervisor');assert.equal(await p.locator('a[href="/hani-account-admin.html"]').count(),0);assert.equal(await p.evaluate(async()=> (await fetch('/api/signing/account-admin')).status),403);return p};
  const one=await enter(),two=await enter();
  m.once('dialog',d=>d.accept());await m.locator('#closeShared').click();await m.locator('#status').filter({hasText:'تم إغلاق البوابة وإلغاء جلسات المشرفين'}).waitFor();
  for(const p of [one,two])assert.equal(await p.evaluate(async()=> (await fetch('/api/signing/me')).status),401);
  const third=await (await browser.newContext()).newPage();await third.goto(link);await third.locator('#status').filter({hasText:'تعذر تسجيل الدخول'}).waitFor();assert.equal(await third.evaluate(async()=> (await fetch('/api/signing/me')).status),401);
  console.log('V5_SHARED_SUPERVISOR_QR_DECODE_EXACT_AND_SESSION_REVOCATION_WEBKIT_PASS');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});
