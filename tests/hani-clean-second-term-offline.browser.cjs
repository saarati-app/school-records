'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
test('real Chromium encrypted second-term queue is invisible to another term/account; replay and stale/transient state remain exact',{timeout:30000},async()=>{
 const js=fs.readFileSync(path.join(__dirname,'..','clean-v5','offline.js'));
 const server=http.createServer((req,res)=>{if(req.url==='/offline.js'){res.setHeader('Content-Type','text/javascript');return res.end(js);}res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Offline test</title>')});let browser;
 try{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 browser=await chromium.launch();const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/');
 const proof=await page.evaluate(async()=>{
  const m=await import('/offline.js'),actor={id:'test-manager',school:'test-school',role:'manager'},other={...actor,id:'other-manager'},g='a'.repeat(40),one={academicYear:'1450',semester:1,from:'2028-08-15',to:'2029-01-07',revision:1},two={academicYear:'1450',semester:2,from:'2029-01-15',to:'2029-06-01',revision:1};
  const payload=(key,day)=>({expectedAccount:actor.id,events:[{kind:'absence',teacher:'teacher-fixture',key,from:day,to:day,note:'PRIVATE_FIXTURE_'+key}],waitingPlan:{fingerprint:'b'.repeat(64),choices:{}},ink:{version:1,legacy:false,strokes:[{width:.01,points:[[.1,.1],[.6,.6]]}]}});
  const p1=payload('term-one','2028-09-01'),p2=payload('term-two','2029-02-01'),a=await m.enqueue(actor,one,g,p1),b=await m.enqueue(actor,two,g,p2),duplicate=await m.enqueue(actor,two,g,p2);
  const scoped1=await m.list(actor,one),scoped2=await m.list(actor,two),foreign=await m.list(other,two),total=await m.list(actor);
  let wrongDiscard=false;try{await m.discard(actor,a.queueId,two)}catch{wrongDiscard=true;}
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('hani-clean-absence-queue-v1');r.onsuccess=()=>resolve(r.result);r.onerror=reject});
  const raw=await new Promise((resolve,reject)=>{const r=db.transaction('jobs').objectStore('jobs').get(b.queueId);r.onsuccess=()=>resolve(r.result);r.onerror=reject;});db.close();
  const sent=[];const result2=await m.replay(actor,two,g,async x=>sent.push(x));const remaining=await m.list(actor,one);
  const transient=await m.replay(actor,one,g,async()=>{throw Error('term switched while waiting')});const preserved=(await m.list(actor,one))[0];
  const result1=await m.replay(actor,one,g,async x=>sent.push(x));
  await m.enqueue(actor,one,g,p1);await m.enqueue(actor,two,g,p2);
  const selectedStale={...two,revision:2},stale=await m.replay(actor,selectedStale,g,async()=>{throw Error('must not send')});const oneStays=(await m.list(actor,one))[0],twoReview=(await m.list(actor,two))[0];
  let badDay=false;try{await m.enqueue(actor,two,g,p1)}catch{badDay=true;}
  return {distinct:a.queueId!==b.queueId,dedupe:duplicate.queueId===b.queueId,term1:scoped1.length===1&&scoped1[0].id===a.queueId,term2:scoped2.length===1&&scoped2[0].id===b.queueId,total:total.length,foreign:foreign.length,wrongDiscard,encrypted:raw.cipher instanceof ArrayBuffer&&!JSON.stringify(raw).includes('PRIVATE_FIXTURE')&&!Object.hasOwn(raw,'term'),only2:result2.sent===1&&result2.review===0&&remaining.length===1&&remaining[0].status==='pending',transient:transient.sent===0&&transient.review===0&&preserved.status==='pending',only1:result1.sent===1&&result1.review===0,exact:JSON.stringify(sent)===JSON.stringify([p2,p1]),stale:stale.sent===0&&stale.review===1&&oneStays.status==='pending'&&twoReview.status==='review',badDay};
 });
 assert.deepEqual(proof,{distinct:true,dedupe:true,term1:true,term2:true,total:2,foreign:0,wrongDiscard:true,encrypted:true,only2:true,transient:true,only1:true,exact:true,stale:true,badDay:true});
 console.log('HANI_SECOND_TERM_REAL_INDEXEDDB_OFFLINE_SCOPED_REPLAY_PASS',JSON.stringify(proof));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
