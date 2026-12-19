'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg'),{webkit,devices}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/legacy-stage.cjs');
test('two device sessions notice a newer V5 snapshot without replacing a local draft',async()=>{
 const db=new URL(process.env.HANI_TEST_DB);assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/hani_test');
 const pool=new Pool({connectionString:db.href}),iPad='legacy-tablet-m',iPhone='legacy-phone-m';let server,browser;
 const seed={schema:1,staff:[],events:[]},bridge=fs.readFileSync(path.resolve(__dirname,'../server-development/legacy-session-preview.js'));
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,'legacy-fixture','manager'),($2,'legacy-fixture','manager')",[iPad,iPhone]);
  const auth=sessions(pool),stage=open(pool);
  const wrapper='<meta charset=utf-8><body><script>window.fixture='+JSON.stringify(seed)+';window.schoolStorage492={idle:async()=>{},verify:async()=>{},readInitial:()=>structuredClone(window.fixture),state:{revision:1}};</script><script src="/legacy-session-preview.js"></script>';
  server=serve({},auth,{'/preview.html':{type:'text/html; charset=utf-8',body:wrapper},'/legacy-session-preview.js':{type:'text/javascript; charset=utf-8',body:bridge}},{legacyStage:stage,allowInsecureDevelopment:true});
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes)});
  const url='http://127.0.0.1:'+server.address().port;browser=await webkit.launch();
  async function page(id,device){
   const ctx=await browser.newContext({...devices[device]});
   await ctx.addCookies([{name:'hani_session',value:await auth.issue(id),url,httpOnly:true,sameSite:'Strict'}]);
   const p=await ctx.newPage();await p.goto(url+'/preview.html');
   await p.getByRole('button',{name:'تحقق من النسخة المركزية'}).waitFor();return p;
  }
  const a=await page(iPad,'iPad Mini'),b=await page(iPhone,'iPhone 13');
  await b.evaluate(()=>window.fixture.events.push({id:'unsent-iphone'}));
  await a.evaluate(()=>window.fixture.events.push({id:'saved-ipad'}));
  await a.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'}).click();
  await a.getByRole('status').filter({hasText:'تم حفظ النسخة التجريبية المركزية'}).waitFor();
  await b.bringToFront();
  await b.getByRole('button',{name:'تحقق من النسخة المركزية'}).click();
  await b.getByRole('status').filter({hasText:'لم تُستبدل النسخة المحلية'}).waitFor();
  assert.equal(await b.getByRole('button',{name:'حفظ نسخة تجريبية مركزية'}).isDisabled(),true);
  assert.deepEqual(await b.evaluate(()=>window.fixture.events),[{id:'unsent-iphone'}]);
  const result=await stage.read({id:iPhone});
  assert.equal(result.revision,1);assert.deepEqual(result.payload.events,[{id:'saved-ipad'}]);
  console.log('HANI_V5_2_SESSIONS_REMOTE_AWARE_NO_OVERWRITE_OK');
 }finally{if(browser)await browser.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});
