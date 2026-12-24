'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{createHash,randomUUID}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),signOpen=require('../server-development/sequential-store.cjs').open,stageOpen=require('../server-development/legacy-stage.cjs').open,staffOpen=require('../server-development/staff-ledger.cjs').open,inboxOpen=require('../server-development/notification-inbox.cjs').open;
const ink={version:1,strokes:[{width:.015,points:[[.15,.2],[.5,.7]]}]};
const sha=x=>createHash('sha256').update(x).digest('hex');
test('manager edits existing exact absence and meeting, retains snapshots and archives, resets signers and notifications', {timeout:180000},async()=>{
 const db=new URL(process.env.HANI_REISSUE_DB);assert.equal(db.pathname,'/hani_reissue');assert.equal(db.username,'hani_test');assert.ok(['localhost','127.0.0.1'].includes(db.hostname)||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href});let server,browsers=[];
 try{
 for(const f of ['schema','sessions','student-schema','legacy-stage','daily-device','staff-account-binding','notification-receipts'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',f+'.sql'),'utf8'));
 const school='revision-fixture',m={id:'review-m'},t={id:'review-t'},foreign={id:'review-other'};
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('review-m','revision-fixture','manager'),('review-t','revision-fixture','teacher'),('review-other','other-revision','manager')");
 const auth=sessions(pool),store=signOpen(pool,{numbering:true}),stage=stageOpen(pool,{numbering:true}),staff=staffOpen(pool,{numbering:true,boundRoster:true}),inbox=inboxOpen(pool);
 const tokens=Object.fromEntries(await Promise.all([m,t,foreign].map(async x=>[x.id,await auth.issue(x.id)])));
 const meeting={id:'fixture-meeting',title:'اجتماع الاختبارات النهائية',date:'2027-02-07',period:0,number:1,place:'مقر المدرسة',agenda:'محور سابق',recommendations4991:'توصية قديمة',decisions:'قرار سابق',people:[{id:'source-t',name:'معلم تجريبي',role:'معلم'}],review4991:true};
 const seed={schema:1,school:'مدرسة تجريبية',director:'مدير تجريبي',staff:[{id:'source-t',name:'معلم تجريبي'}],events:[],meetings:[meeting],duties:[],letters:[]};
 await stage.write(m,{revision:0,expectedAccount:m.id,payload:seed});
 await pool.query("INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,'source-t',$2,$3)",[school,t.id,m.id]);
 const batch=await staff.batchAbsence(m,{createDrafts:true,events:[{key:'absence-a',kind:'absence',teacher:t.id,from:'2027-02-07',to:'2027-02-07',note:'واقعة أصلية'}]});
 let r=await store.read(m,batch.results[0].draft.id);
 const id=r.id,num=r.transactionNumber, ledgerBefore=await pool.query('SELECT * FROM hani_staff_ledger WHERE school=$1',[school]);
 const first=await store.change(m,id,r.version,'sign',{slot:'manager',ink,method:'remote'});
 // Open the original teacher notification and complete a signed approved version.
 let notice=(await inbox.timeline(t)).items.find(x=>x.id===id);assert.ok(notice);await inbox.opened(t,{account:t.id,notificationId:notice.notificationId});
 r=await store.change(t,id,first.version,'sign',{slot:'teacher',ink,reply:'الإفادة الأصلية',method:'remote'});
 r=await store.change(m,id,r.version,'approve',{decision:'القرار الأصلي'});
 const old=r,oldPDF=await store.pdf(m,id,old.version);assert.ok(oldPDF.subarray(0,5).equals(Buffer.from('%PDF-')));
 const assets=require('../server-development/start.cjs').assets();server=serve(store,auth,assets,{notificationInbox:inbox,legacyStage:stage,staffLedger:staff,allowInsecureDevelopment:true,loginNames:true});
 await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const origin='http://127.0.0.1:'+server.address().port;
 const call=(a,p,b)=>fetch(origin+'/api/signing/records/'+p,{method:b?'POST':'GET',headers:{Authorization:'Bearer '+tokens[a.id],...(b?{'Content-Type':'application/json'}:{})},body:b?JSON.stringify(b):undefined});
 const endpoint=id+'/reissue';assert.equal((await call(t,endpoint)).status,403);assert.equal((await call(foreign,endpoint)).status,404);
 const win=await chromium.launch(),ipad=await webkit.launch();browsers=[win,ipad];
 const ctx=await win.newContext({viewport:{width:390,height:844}});await ctx.addCookies([{name:'hani_session_manager',value:tokens[m.id],url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();
 await page.goto(origin+'/hani-sequential-ui.html?portal=1&role=manager&record='+id);await page.locator('#record-reissue-link').waitFor();const href=await page.locator('#record-reissue-link').getAttribute('href');assert.match(href,new RegExp('hani-record-revision.html.*record='+id));await page.goto(new URL(href,origin).href);await page.locator('#field-correctionNote').waitFor();
 await page.locator('#field-correctionNote').fill('الإيضاح المصحح في المساءلة');await page.locator('#reason').fill('تصحيح نص المساءلة');
 const response=page.waitForResponse(x=>x.url().endsWith('/'+endpoint)&&x.request().method()==='POST');await page.locator('#submit').click();const result=await response;assert.equal(result.status(),200);r=await result.json();await page.locator('#record').waitFor();assert.equal(r.id,id);assert.equal(r.transactionNumber,num);assert.equal(r.approval,null);assert.ok(r.slots.every(x=>!x.ink));assert.deepEqual(r.history[0].snapshot.slots,old.slots);assert.equal(r.history[0].snapshot.accountability.reply,'الإفادة الأصلية');
 assert.deepEqual(await store.pdf(m,id,old.version),oldPDF);assert.deepEqual((await pool.query('SELECT * FROM hani_staff_ledger WHERE school=$1',[school])).rows,ledgerBefore.rows);
 assert.equal((await call(t,id+'/sign',{version:old.version,slot:'teacher',ink,reply:'قديم'})).status,409);
 // Same UUID / expected version is an idempotent replay, no duplicate revision.
 const request=result.request().postDataJSON();const replay=await call(m,endpoint,request);assert.equal(replay.status,200);assert.equal((await replay.json()).version,r.version);assert.equal((await call(m,endpoint,{...request,reason:'different'})).status,409);
 assert.equal((await store.teacherTasks(t)).find(x=>x.record===id).state,'awaiting');
 r=await store.change(m,id,r.version,'sign',{slot:'manager',ink,method:'in-person'});
 assert.equal((await store.teacherTasks(t)).find(x=>x.record===id).state,'pending');
 notice=(await inbox.timeline(t)).items.find(x=>x.id===id);assert.ok(notice);assert.equal(notice.state,'new');
 const teacher=await ipad.newContext({...devices['iPhone 13']});await teacher.addCookies([{name:'hani_session_teacher',value:tokens[t.id],url:origin,httpOnly:true,sameSite:'Strict'}]);const p=await teacher.newPage();await p.goto(origin+'/hani-sequential-ui.html?portal=1&role=teacher&record='+id);
 await p.locator('#sign-area').waitFor();assert.equal(await p.locator('#record-reissue-link').isVisible(),false);const pad=p.locator('#pad');await pad.scrollIntoViewIfNeeded();const box=await pad.boundingBox();assert.ok(box.width>100&&box.height>60);
 // Actual teacher signs the corrected record using browser ink and response.
 await p.locator('#accountability-reply').fill('إفادة بعد التصحيح');await pad.scrollIntoViewIfNeeded();const signedBox=await pad.boundingBox();await p.mouse.move(signedBox.x+signedBox.width*.22,signedBox.y+signedBox.height*.22);await p.mouse.down();await p.mouse.move(signedBox.x+signedBox.width*.68,signedBox.y+signedBox.height*.7,{steps:6});await p.mouse.up();const teacherResponse=p.waitForResponse(x=>x.url().endsWith('/'+id+'/sign')&&x.request().method()==='POST');await p.locator('#sign').click();const teacherResult=await teacherResponse;assert.equal(teacherResult.status(),200);r=await teacherResult.json();assert.equal(r.slots[1].signedBy,t.id);assert.ok(r.slots[1].ink.strokes.length);
 r=await store.change(m,id,r.version,'approve',{decision:'قرار جديد'});assert.equal(r.accountability.correctionNote,'الإيضاح المصحح في المساءلة');assert.equal(r.accountability.reply,'إفادة بعد التصحيح');assert.notEqual(r.approval.digest,old.approval.digest);
 const newPDF=await store.pdf(m,id,r.version);assert.ok(newPDF.subarray(0,5).equals(Buffer.from('%PDF-')));assert.notDeepEqual(newPDF,oldPDF);
 assert.ok(require('../server-development/accountability-pdf.cjs').formHtml(r).includes('الإيضاح المصحح في المساءلة'));assert.deepEqual(await store.pdf(m,id,old.version),oldPDF);await teacher.close();await ctx.close();
 // Actual meeting from the authoritative raw stage: content-only correction syncs
 // the raw record and retains exact signing purposes, a pending signed snapshot.
 const mid='v5-meeting-'+sha(m.id+'\n'+meeting.id),marker='محضر الاجتماع العام — قالب الهوية 13 SHA256:'+sha(fs.readFileSync(path.join(__dirname,'../templates4985/identity-13.pdf')));
 const body=[meeting.title,'المدرسة: مدرسة تجريبية','رئيس الاجتماع: مدير تجريبي','التاريخ: '+meeting.date,'رقم الاجتماع: 1','الفصل والفترة: الأول / الأولى','المكان: '+meeting.place,'الوقت: —','جدول الأعمال:\n'+meeting.agenda,'التوصيات المقترحة:\n'+meeting.recommendations4991,'القرارات المعتمدة:\n'+meeting.decisions+'\n'+marker,'موعد الاجتماع القادم: —','مسار التوقيعات: حضور / اعتماد المدير','الحاضرون:\nمعلم تجريبي — معلم'].join('\n');
 let meet=await store.create(m,mid,body,[{id:'attendance-1',account:t.id,role:'teacher'},{id:'manager',account:m.id,role:'manager'}]);meet=await store.change(t,mid,meet.version,'sign',{slot:'attendance-1',ink,method:'remote'});const signed=meet;
 const mc=await call(m,mid+'/reissue',{version:meet.version,expectedAccount:m.id,requestId:randomUUID(),reason:'صحح المحور دون المساس بالحضور',fields:{agenda:'محور جديد',recommendations:'توصيات جديدة',decisions:'قرارات حديثة'}});assert.equal(mc.status,200,await mc.clone().text());meet=await mc.json();assert.ok(meet.slots.every(x=>!x.ink));assert.equal(meet.history[0].snapshot.slots[0].signedBy,t.id);assert.deepEqual(meet.history[0].snapshot.slots,signed.slots);assert.ok(meet.body.includes(marker));assert.equal((await stage.read(m)).payload.meetings[0].agenda,'محور جديد');assert.equal((await store.teacherTasks(t)).find(x=>x.record===mid).state,'pending');
 // An unrelated stale raw payload cannot replace the corrected canonical meeting.
 let snap=await stage.read(m);await stage.write(m,{revision:snap.revision,expectedAccount:m.id,payload:{...snap.payload,meetings:[meeting]}});snap=await stage.read(m);assert.equal(snap.payload.meetings[0].agenda,'محور جديد');
 meet=await store.change(t,mid,meet.version,'sign',{slot:'attendance-1',ink});meet=await store.change(m,mid,meet.version,'sign',{slot:'manager',ink});meet=await store.change(m,mid,meet.version,'approve',{});const pdf=await store.pdf(m,mid,meet.version);assert.ok(pdf.subarray(0,5).equals(Buffer.from('%PDF-')));
 console.log('HANI_REISSUE_ACTUAL_UI_EXACT_APPROVED_PDF_PENDING_SNAPSHOT_SIGNER_RESET_NOTICE_PASS');
 }finally{for(const b of browsers)await b.close();if(server)await new Promise(y=>server.close(y));await pool.end()}
});