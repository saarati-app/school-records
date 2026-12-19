'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {webkit}=require('playwright');
const root=path.join(__dirname,'..');
test('iPhone WebKit hides attachments and drafts offline and drops a preview from an expired client view',async()=>{
 let actor={id:'synthetic-a',role:'parent'},pending,previewStarted,posts=0;
 const preview=new Promise(y=>{previewStarted=y});
 const a={id:'message-a',student:'synthetic-pupil-a',day:'2026-12-19',period:1,sender:'teacher',recipient:'synthetic-a',body:'First fixture',status:'approved',seen_at:'2026-12-19T12:00:00Z',attachments:[{id:'fixture-pdf',mime:'application/pdf',name:'fixture.pdf'}]};
 const b={...a,id:'message-b',student:'synthetic-pupil-b',recipient:'synthetic-b',attachments:[]};
 let browser;
 const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(['/hani-messages.html','/hani-messages.js','/hani-visual-status.js'].includes(p)){
   res.setHeader('Content-Type',p.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');return res.end(fs.readFileSync(root+p));
  }
  if(req.method==='POST')posts++;
  if(p.includes('/message-file/')){pending=res;previewStarted();return;}
  res.setHeader('Content-Type','application/json');
  if(p.endsWith('/me'))return res.end(JSON.stringify(actor));
  if(p.endsWith('/messages'))return res.end(JSON.stringify(actor.id===a.recipient?[a]:[b]));
  res.statusCode=404;res.end('{}');
 });
 try{
  await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});
  browser=await webkit.launch();const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  const page=await ctx.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/hani-messages.html?portal=1');
  await page.getByText(/synthetic-pupil-a/).waitFor();await page.locator('textarea[data-reply]').fill('private fixture draft');
  await page.getByRole('button',{name:'فتح المرفق: fixture.pdf'}).click();await preview;
  actor={id:'synthetic-b',role:'parent'};
  pending.end('%PDF-fixture');
  await page.locator('#portal').waitFor({state:'hidden'});
  assert.equal(await page.locator('#messages textarea').count(),0);
  assert.equal(await page.locator('[data-preview]').count(),0);
  // Re-enter with the new synthetic session, then lose connectivity.
  await page.reload();await page.getByText(/synthetic-pupil-b/).waitFor();
  await ctx.setOffline(true);await page.locator('#portal').waitFor({state:'hidden'});
  assert.equal(await page.locator('#messages article').count(),0);
  await ctx.setOffline(false);await page.getByText(/synthetic-pupil-b/).waitFor();
  assert.equal(posts,0);
  console.log('HANI_MESSAGE_ATTACHMENT_PRIVACY_WEBKIT_OK');
 }finally{pending?.end();if(browser)await browser.close();await new Promise(y=>server.close(y))}
});
