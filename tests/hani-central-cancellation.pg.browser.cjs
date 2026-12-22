'use strict';
const {PDFDocument}=require('pdf-lib');
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),storeOpen=require('../server-development/sequential-store.cjs').open,stageOpen=require('../server-development/legacy-stage.cjs').open,notificationOpen=require('../server-development/notification-inbox.cjs').open,{nativeRef}=require('../server-development/document-numbers.cjs');
test('central manager cancels draft, retires pending inbox, keeps native record number and signed archive', {timeout:120000},async()=>{
 const url=new URL(process.env.HANI_CANCELLATION_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_cancellation');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,browsers=[];
 try{
 for(const name of ['schema','sessions','student-schema','legacy-stage','daily-device'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',name+'.sql'),'utf8'));
 const school='cancel-fixture',m={id:'cancel-m'},t={id:'cancel-t'},foreign={id:'cancel-foreign'};
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('cancel-m','cancel-fixture','manager'),('cancel-t','cancel-fixture','teacher'),('cancel-second','cancel-fixture','manager'),('cancel-foreign','other-cancel','manager')");
 const auth=sessions(pool),store=storeOpen(pool,{numbering:true}),stage=stageOpen(pool,{numbering:true}),inbox=notificationOpen(pool);
 const actors=Object.fromEntries(await Promise.all([m,t,foreign].map(async a=>[a.id,await auth.issue(a.id)])));
 const seed={schema:1,staff:[],events:[],meetings:[{id:'raw-meeting',title:'اجتماع اصطناعي',number:1}],letters:[{id:'raw-letter',title:'تكليف تجريبي',assignment:true}],duties:[]};
 await stage.write(m,{revision:0,expectedAccount:m.id,payload:seed});
 const nr=nativeRef(m,'meetings','raw-meeting'),sl=[{id:'teacher',account:t.id,role:'teacher'},{id:'manager',account:m.id,role:'manager'}];
 const generic=await store.create(m,'generic-draft','طلب توقيع للاختبار',sl),ink={version:1,strokes:[{width:.02,points:[[.15,.2],[.21,.3],[.35,.4]]}]};
 assert.equal((await inbox.list(t)).items.some(x=>x.id===generic.id),true);
 const assets={};for(const file of ['hani-sequential-ui.html','hani-sequential-ui.js','ink496.js','hani-visual-status.js','hani-view-guard.js'])assets['/'+file]={type:file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',file))};
 server=serve(store,auth,assets,{notificationInbox:inbox,allowInsecureDevelopment:true});await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const origin='http://127.0.0.1:'+server.address().port;
 const call=(a,p,b)=>fetch(origin+'/api/signing'+p,{method:b?'POST':'GET',headers:{Authorization:'Bearer '+actors[a.id],...(b?{'Content-Type':'application/json'}:{})},body:b?JSON.stringify(b):undefined});
 assert.equal((await call(t,'/records/'+generic.id+'/cancel',{version:1,reason:'forbidden'})).status,403);assert.equal((await call(foreign,'/records/'+generic.id+'/cancel',{version:1,reason:'other school'})).status,404);
 const win=await chromium.launch(),ipad=await webkit.launch();browsers=[win,ipad];
 const contexts=await Promise.all([win.newContext(),ipad.newContext()]);for(const [i,a] of [m,t].entries())await contexts[i].addCookies([{name:'hani_session',value:actors[a.id],url:origin,httpOnly:true}]);
 const [manager,teacher]=await Promise.all(contexts.map(c=>c.newPage()));
 const entry=origin+'/hani-sequential-ui.html?portal=1&record='+generic.id;await Promise.all([manager.goto(entry),teacher.goto(entry)]);
 await manager.locator('#cancel-area').waitFor({state:'visible'});await teacher.locator('#sign-area').waitFor({state:'visible'});assert.equal(await teacher.locator('#cancel-area').isVisible(),false);
 manager.on('dialog',d=>d.accept());await manager.locator('#cancel-reason').fill('أرسل بالخطأ');await manager.locator('#cancel-record').click();await manager.locator('#state').filter({hasText:'ملغى'}).waitFor();await teacher.locator('#state').filter({hasText:'ملغى'}).waitFor({timeout:20000});assert.equal(await teacher.locator('#sign-area').isVisible(),false);
 assert.equal((await inbox.list(t)).items.some(x=>x.id===generic.id),false);const cancelled=(await store.read(m,generic.id));assert.equal(cancelled.cancelled.by,m.id);assert.equal(cancelled.transactionNumber,generic.transactionNumber);assert.equal((await call(t,'/records/'+generic.id+'/sign',{version:cancelled.version,slot:'teacher',ink,method:'remote'})).status,409);assert.equal((await call(m,'/records/'+generic.id+'/approve',{version:cancelled.version})).status,409);
 assert.equal((await pool.query("SELECT count(*)::int n FROM hani_sign_audit WHERE record=$1 AND action='cancel'",[generic.id])).rows[0].n,1);
 let native=await store.create(m,nr,'محضر اجتماع تجريبي\nرقم الاجتماع: 1',sl);const number=native.transactionNumber;
 native=await store.change(t,nr,native.version,'sign',{slot:'teacher',ink,method:'remote'});
 assert.equal((await call(m,'/records/'+nr+'/cancel',{version:native.version-1,reason:'قديم'})).status,409);
 const nativeCancelled=await store.change(m,nr,native.version,'cancel',{reason:'خطأ في الاجتماع'});
 assert.deepEqual(nativeCancelled.slots,native.slots);assert.equal(nativeCancelled.transactionNumber,number);
 let snapshot=await stage.read(m);assert.equal(snapshot.payload.meetings[0].cancelled2026.record,nr);assert.equal(snapshot.payload.meetings[0].transactionNumber,number);
 await stage.write(m,{revision:snapshot.revision,expectedAccount:m.id,payload:{...snapshot.payload,meetings:[]}});
 snapshot=await stage.read(m);assert.equal(snapshot.payload.meetings[0].cancelled2026.record,nr);
 // Native assignment source and signatures remain intact, while its raw
 // counterpart and immutable number are marked canceled in the same commit.
 const letterRef=nativeRef(m,'letters','raw-letter'),letterSource=await PDFDocument.create();letterSource.addPage([595,842]);const source={pdf:Buffer.from(await letterSource.save()).toString('base64'),positions:[{slot:'manager',page:1,x:.1,y:.7,w:.2,h:.05},{slot:'teacher',page:1,x:.5,y:.7,w:.2,h:.05}]};
 let letter=await store.create(m,letterRef,'تكليف معلم بالقيام بأعمال مدير المدرسة\nتكليف تجريبي',[{id:'manager',account:m.id,role:'manager'},{id:'teacher',account:t.id,role:'teacher'}],source);
 letter=await store.change(m,letter.id,letter.version,'sign',{slot:'manager',ink,method:'remote'});
 const letterCancelled=await store.change(m,letter.id,letter.version,'cancel',{reason:'ألغي التكليف قبل الاعتماد'});
 assert.deepEqual(letterCancelled.source,letter.source);assert.deepEqual(letterCancelled.slots,letter.slots);
 assert.equal((await stage.read(m)).payload.letters[0].cancelled2026.record,letterRef);assert.equal((await stage.read(m)).payload.letters[0].transactionNumber,letter.transactionNumber);
 // The letter cancellation advanced the central raw snapshot in its
 // transaction. A stale browser revision must fail; refresh and retry.
 await assert.rejects(()=>stage.write({id:'cancel-second'},{revision:snapshot.revision,expectedAccount:'cancel-second',payload:{...snapshot.payload,meetings:[]}}),e=>e.status===409);
 snapshot=await stage.read(m);
 await stage.write({id:'cancel-second'},{revision:snapshot.revision,expectedAccount:'cancel-second',payload:{...snapshot.payload,meetings:[],letters:[]}});

 snapshot=await stage.read(m);assert.equal(snapshot.payload.meetings[0].transactionNumber,number);assert.equal(snapshot.payload.letters[0].transactionNumber,letter.transactionNumber);assert.equal(snapshot.payload.letters[0].cancelled2026.record,letterRef);
 let approved=await store.create(m,'approved-history','مستند معتمد تجريبي',[{id:'manager',account:m.id,role:'manager'}]);
 approved=await store.change(m,approved.id,approved.version,'sign',{slot:'manager',ink,method:'in-person'});approved=await store.change(m,approved.id,approved.version,'approve',{});
 const pdf=await store.pdf(m,approved.id);assert.equal((await call(m,'/records/'+approved.id+'/cancel',{version:approved.version,reason:'لا يحذف'})).status,409);
 const reopened=await store.change(m,approved.id,approved.version,'reopen',{reason:'تصحيح مستند جديد'});
 const archivedCancel=await store.change(m,approved.id,reopened.version,'cancel',{reason:'إلغاء النسخة المفتوحة'});assert.equal(archivedCancel.history[0].snapshot.version,approved.version);
 assert.deepEqual(await store.pdf(m,approved.id,approved.version),pdf);
 assert.equal((await call(m,'/records/'+approved.id+'/preview-pdf?version='+archivedCancel.version)).status,409);
 console.log('HANI_CENTRAL_CANCELLATION_MANAGER_TEACHER_INBOX_NATIVE_NUMBER_ARCHIVE_PASS');
 }finally{for(const b of browsers)await b.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
