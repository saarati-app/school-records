'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),https=require('node:https'),crypto=require('node:crypto');
const {maintenance}=require('../server-development/deploy-maintenance.cjs');
test('maintenance offers auto-refresh only to HTML navigation, API writes get 503 without fake success',async()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'hani-maintenance-'));let s;
 try{
  cp.execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',path.join(d,'key'),'-out',path.join(d,'cert')],{stdio:'ignore'});
  const cert=fs.readFileSync(path.join(d,'cert'));s=maintenance({cert,key:fs.readFileSync(path.join(d,'key'))});await new Promise(r=>s.listen(0,'127.0.0.1',r));
  const req=(url,method='GET',accept='text/html')=>new Promise((r,j)=>{const q=https.request({hostname:'127.0.0.1',port:s.address().port,path:url,method,ca:cert,headers:{Accept:accept}},res=>{let body='';res.setEncoding('utf8');res.on('data',v=>body+=v);res.on('end',()=>r({status:res.statusCode,headers:res.headers,body}));});q.on('error',j);q.end(method==='POST'?'synthetic-private-payload':undefined)});
  const page=await req('/api/signing/v5-original/index.html');assert.equal(page.status,503);assert.equal(page.headers['x-hani-maintenance'],'1');assert.equal(page.headers['retry-after'],'8');assert.match(page.body,/http-equiv="refresh"/);assert.match(page.body,/جارٍ تحديث/);
  const post=await req('/api/signing/attendance','POST');assert.equal(post.status,503);assert.equal(JSON.parse(post.body).maintenance,true);assert.doesNotMatch(post.body,/synthetic-private-payload|http-equiv/);
  assert.equal(JSON.parse((await req('/readyz','GET','application/json')).body).maintenance,true);
 }finally{if(s)await new Promise(r=>s.close(r));fs.rmSync(d,{recursive:true,force:true});}
});
test('grouped streaming checks keep exact per-table SHA256 including empty tables and UTF-8',()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'hani-digest-'));try{
  const a='{"name":"اختبار","new":"a\\nb"}\n{"name":"other"}\n',hash=x=>crypto.createHash('sha256').update(x).digest('hex')+'\n';
  cp.execFileSync('python3',[path.join(__dirname,'../deploy/stream-table-digests.py'),d,'fixture','first','empty'],{input:'HANI_TABLE_BEGIN first\n'+a+'HANI_TABLE_BEGIN empty\n'});
  assert.equal(fs.readFileSync(path.join(d,'fixture.first'),'utf8'),hash(a));assert.equal(fs.readFileSync(path.join(d,'fixture.empty'),'utf8'),hash(''));
  assert.throws(()=>cp.execFileSync('python3',[path.join(__dirname,'../deploy/stream-table-digests.py'),d,'bad','first','empty'],{input:'HANI_TABLE_BEGIN first\n'+a,stdio:['pipe','ignore','ignore']}));
 }finally{fs.rmSync(d,{recursive:true,force:true});}
});
