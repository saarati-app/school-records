'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),open=require('../server-development/sequential-store.cjs').open;
const {renderHtml}=require('../server-development/accountability-pdf.cjs'),{meetingHtml}=require('../server-development/v5-meeting-pdf.cjs');
const ink={version:1,strokes:[{width:.02,points:[[.1,.2],[.8,.6]]}]};
test('official meeting approval persists exact archived PDF while two real preview renders occupy the renderer',{timeout:90000},async()=>{
 const url=new URL(process.env.HANI_RAW_SYNC_TEST_DB);assert.ok(url.hostname==='127.0.0.1'||url.hostname==='localhost'||process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres');assert.equal(url.pathname,'/hani_raw_sync');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href}),store=open(pool),auth=sessions(pool),manager={id:'contention-m'},teacher={id:'contention-t'};let server;
 try{
 for(const file of ['schema.sql','sessions.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',file),'utf8'));
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,'contention','manager'),($2,'contention','teacher')",[manager.id,teacher.id]);
 const id='v5-meeting-'+createHash('sha256').update('contention-synthetic').digest('hex');
 const body=['اجتماع الاختبارات النهائية','المدرسة: مدرسة اختبار','رئيس الاجتماع: مدير الاختبار','التاريخ: 2026-12-24','رقم الاجتماع: 1','الفصل والفترة: الأول / الأولى','المكان: المدرسة','الوقت: 09:00','جدول الأعمال:','موضوع تجريبي','التوصيات المقترحة:','توصية تجريبية','القرارات المعتمدة:','قرار تجريبي','موعد الاجتماع القادم: —','الحاضرون:','معلم اختبار'].join('\n');
 let record=await store.create(manager,id,body,[{id:'teacher',account:teacher.id,role:'teacher'},{id:'manager',account:manager.id,role:'manager'}]);
 record=await store.change(teacher,id,record.version,'sign',{slot:'teacher',ink,method:'remote',size:1});record=await store.change(manager,id,record.version,'sign',{slot:'manager',ink,method:'remote',size:1});
 server=serve(store,auth,null,{allowInsecureDevelopment:true});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});const origin='http://127.0.0.1:'+server.address().port,token=await auth.issue(manager.id),call=(route,body)=>fetch(origin+'/api/signing/records/'+id+route,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 const html=meetingHtml(record,{preview:true}),occupy=Promise.all([renderHtml(html),renderHtml(html)]);occupy.catch(()=>{});
 const answer=await call('/approve',{version:record.version});assert.equal(answer.status,200,'Approval under real contention; '+(answer.ok?'':await answer.text()));
 for(const bytes of await occupy)assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
 const approved=await answer.json();assert.ok(approved.approval.digest);const pdf=Buffer.from(await (await call('/pdf')).arrayBuffer());assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.equal(createHash('sha256').update(pdf).digest('hex'),(await pool.query('SELECT byte_digest FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,approved.version])).rows[0].byte_digest);assert.deepEqual(Buffer.from(await (await call('/pdf')).arrayBuffer()),pdf);
 console.log('HANI_HTTP_REAL_RENDER_CONTENTION_ARCHIVE_PASS');
 const stage=require('../server-development/legacy-stage.cjs').open(pool),staff=require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true});
 await stage.write(manager,{revision:0,expectedAccount:manager.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير الاختبار',staff:[{id:'raw-t',name:'معلم الاختبار'}],events:[],students:[],letters:[],meetings:[],duties:[]}});
 await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',['contention','raw-t',teacher.id,manager.id]);
 const date='2026-12-24',batch=await staff.batchAbsence(manager,{events:[{key:'fixture-absence',teacher:teacher.id,kind:'absence',from:date,to:date,note:''}],createDrafts:true});const absentId=batch.results[0].draft.id;
 let absent=await store.change(manager,absentId,1,'sign',{slot:'manager',ink,method:'remote',size:1});absent=await store.change(teacher,absentId,absent.version,'sign',{slot:'teacher',ink,method:'remote',size:1,reply:'إفادة تجريبية'});
 const formHtml=require('../server-development/accountability-pdf.cjs').formHtml,absencePreview=formHtml(absent,{preview:true}),occupiedAbsence=Promise.all([renderHtml(absencePreview),renderHtml(absencePreview)]);occupiedAbsence.catch(()=>{});
 const absentCall=(route,body)=>fetch(origin+'/api/signing/records/'+absentId+route,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 const decision=await absentCall('/approve',{version:absent.version,decision:{accepted:true,classification:'إجازة مرضية',ink}});assert.equal(decision.status,200,'Official absence approval during previews: '+(decision.ok?'':await decision.text()));
 for(const bytes of await occupiedAbsence)assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
 const approvedAbsence=await decision.json();assert.ok(approvedAbsence.approval.digest);const absencePdf=Buffer.from(await (await absentCall('/pdf')).arrayBuffer());assert.equal(absencePdf.subarray(0,5).toString(),'%PDF-');assert.equal(createHash('sha256').update(absencePdf).digest('hex'),(await pool.query('SELECT byte_digest FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[absentId,approvedAbsence.version])).rows[0].byte_digest);assert.deepEqual(Buffer.from(await (await absentCall('/pdf')).arrayBuffer()),absencePdf);
 console.log('HANI_HTTP_REAL_ABSENCE_APPROVAL_CONTENTION_ARCHIVE_PASS');
 }finally{if(server)await new Promise(r=>server.close(r));await pool.end()}
});
