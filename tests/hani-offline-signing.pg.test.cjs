'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{readFileSync}=require('node:fs'),path=require('node:path');
const dsn=process.env.HANI_OFFLINE_SIGNING_DB;
test('offline manager request and personal teacher signature/reply commit once, with immutable scoped receipts',{skip:!dsn},async()=>{
 const uri=new URL(dsn);assert.ok(['127.0.0.1','localhost'].includes(uri.hostname)&&uri.pathname==='/hani_offline_signing');
 const {Pool}=require('pg'),{open}=require('../server-development/sequential-store.cjs'),{serve,sessions}=require('../server-development/sequential-http.cjs'),policy=require('../server-development/sequential-policy.cjs');
 const pool=new Pool({connectionString:dsn}),s=open(pool,{numbering:true,paperBoundRoster:true,offlineReplay:true}),school='offline-signing-fixture',m='fixture-manager',t='fixture-teacher',u='fixture-other-teacher',unbound='fixture-unbound',foreigner='fixture-foreign';let server;
 const replay=(actor,role,key=randomUUID())=>({key,actor,school,role});
 const ink={version:1,strokes:[{width:.01,points:[[.1,.1],[.4,.4],[.8,.2]]}]};
 const count=async()=>Number((await pool.query('SELECT count(*) AS n FROM hani_student_period_replay WHERE school=$1',[school])).rows[0].n);
 const rows=async()=>Number((await pool.query("SELECT count(*) AS n FROM hani_sign_records WHERE school=$1 AND id LIKE 'offline-request-%'",[school])).rows[0].n);
 try{
  for(const f of ['schema.sql','sessions.sql','student-schema.sql','legacy-stage.sql','staff-account-binding.sql','daily-device.sql','student-period-replay.sql'])await pool.query(readFileSync(path.join(__dirname,'../server-development',f),'utf8'));
  for(const [id,scope,role] of [[m,school,'manager'],[t,school,'teacher'],[u,school,'teacher'],[unbound,school,'teacher'],[foreigner,'foreign-school','teacher']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,scope,role]);
  await pool.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2,$3)',[school,JSON.stringify({staff:[{id:'local-t',name:'معلم تجريبي'},{id:'local-u',name:'معلم آخر'}]}),m]);
  for(const [id,account] of [['local-t',t],['local-u',u]])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,id,account,m]);
  const auth=sessions(pool),tokens=Object.fromEntries(await Promise.all([m,t,u,unbound,foreigner].map(async id=>[id,await auth.issue(id)])));
  server=serve(s,auth,null,{allowInsecureDevelopment:true});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const base='http://127.0.0.1:'+server.address().port+'/api/signing';
  const call=async(actor,suffix,input)=>fetch(base+suffix,{method:input===undefined?'GET':'POST',headers:{Authorization:'Bearer '+tokens[actor],'Content-Type':'application/json'},...(input===undefined?{}:{body:JSON.stringify(input)})});
  assert.deepEqual((await (await call(m,'/offline/records')).json()).teachers.map(x=>x.account),[t,u]);
  assert.deepEqual((await (await call(unbound,'/offline/records')).json()).records,[]);
  const key=randomUUID(),id='offline-request-'+key,body={id,body:'اقرأ التعليمات ثم وقّع هنا',slots:[{id:'teacher',account:t,role:'teacher'}],replay:replay(m,'manager',key)};
  assert.equal((await call(m,'/records',{...body,replay:{...body.replay,school:'foreign'}})).status,403);
  assert.equal((await call(u,'/records',body)).status,403);
  assert.equal((await call(m,'/records',{...body,templateId:'a'})).status,400);
  const wrongKey=randomUUID();assert.equal((await call(m,'/records',{...body,id:'offline-request-'+wrongKey,slots:[{id:'teacher',account:unbound,role:'teacher'}],replay:replay(m,'manager',wrongKey)})).status,403);
  assert.equal(await count(),0);assert.equal(await rows(),0);
  const created=await Promise.all([call(m,'/records',body),call(m,'/records',{replay:body.replay,slots:body.slots,body:body.body,id})]);assert.ok(created.every(x=>x.status===201));
  const receipts=await Promise.all(created.map(x=>x.json()));assert.equal(receipts.filter(x=>x.replayed).length,1);assert.ok(receipts.every(x=>x.operationKey===key));assert.equal(await count(),1);assert.equal(await rows(),1);
  assert.equal((await call(m,'/records',{...body,body:'غير مطابق'})).status,409);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_document_numbers WHERE school=$1 AND reference=$2',[school,id])).rows[0].n,1);
  const target=(await (await call(t,'/offline/records')).json()).records;assert.equal(target.length,1);assert.equal(target[0].id,id);assert.equal(target[0].version,1);assert.equal(target[0].slot,'teacher');assert.equal(target[0].accountability,null);
  for(const other of [u,unbound,foreigner])assert.equal((await (await call(other,'/offline/records')).json()).records.length,0);
  if(process.env.HANI_TEST_FULL_REQUEST_PDF==='1'){const r=await call(t,'/records/'+id+'/preview-pdf?version=1');assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/application\/pdf/);const bytes=Buffer.from(await r.arrayBuffer());assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.ok((await require('pdf-lib').PDFDocument.load(bytes)).getPageCount()>=1);assert.equal((await call(u,'/records/'+id+'/preview-pdf?version=1')).status,404);assert.equal((await call(t,'/records/'+id+'/preview-pdf?version=2')).status,409);assert.equal((await (await call(t,'/records/'+id)).json()).version,1);}

  const sig={version:1,slot:'teacher',ink,method:'remote',size:1,replay:replay(t,'teacher')};
  assert.equal((await call(u,'/records/'+id+'/sign',{...sig,replay:replay(u,'teacher')})).status,404);
  assert.equal((await call(t,'/records/'+id+'/sign',{...sig,replay:{...sig.replay,actor:u}})).status,403);
  assert.equal((await call(t,'/records/'+id+'/sign',{...sig,method:'proxy'})).status,403);
  assert.equal((await call(t,'/records/'+id+'/sign',{...sig,version:2})).status,409);
  assert.equal((await call(t,'/records/'+id+'/sign',{...sig,reply:'لن يتم حفظ هذه الإفادة'})).status,400);
  assert.equal(await count(),1);
  const signed=await Promise.all([call(t,'/records/'+id+'/sign',sig),call(t,'/records/'+id+'/sign',sig)]);assert.ok(signed.every(x=>x.ok));const acks=await Promise.all(signed.map(x=>x.json()));assert.equal(acks.filter(x=>x.replayed).length,1);assert.ok(acks.every(x=>x.operationKey===sig.replay.key));assert.equal(await count(),2);
  const record=(await (await call(m,'/records/'+id)).json());assert.equal(record.version,2);assert.equal(record.slots[0].signedBy,t);assert.equal(record.approval,null);
  assert.equal((await call(t,'/records/'+id+'/sign',{...sig,size:.9})).status,409);
  assert.equal((await (await call(t,'/offline/records')).json()).records.length,0);
  assert.equal((await call(m,'/records/'+id+'/approve',{version:2,replay:replay(m,'manager')})).status,403);
  // Preserve the existing accountability reply and attachments, not generic text.
  const aid='fixture-accountability',structured=policy.create({id:m,school,role:'manager'},aid,'مساءلة غياب معلم تجريبي',[{id:'manager',account:m,role:'manager'},{id:'teacher',account:t,role:'teacher'}],null,null,{schema:1,teacher:t,from:'2026-12-20',to:'2026-12-21',teacherName:'معلم تجريبي',managerName:'مدير تجريبي'});
  await pool.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4)',[aid,school,structured.version,JSON.stringify(structured)]);
  const managerSign=await call(m,'/records/'+aid+'/sign',{version:1,slot:'manager',ink,method:'remote',size:1});assert.equal(managerSign.status,200);
  const entries=(await (await call(t,'/offline/records')).json()).records;assert.equal(entries.length,1);assert.equal(entries[0].accountability.from,'2026-12-20');assert.equal(entries[0].version,2);
  const evidence=await require('pdf-lib').PDFDocument.create();evidence.addPage([595,842]);const data=Buffer.from(await evidence.save()).toString('base64');
  const answer={version:2,slot:'teacher',ink,method:'remote',size:1,reply:'هذه إفادة تجريبية محفوظة',replyAttachments:[{name:'fixture.pdf',type:'application/pdf',data}],replay:replay(t,'teacher')};
  // Unlinking blocks pending replay (transaction rolls back receipt), but does not erase it locally.
  await pool.query('DELETE FROM hani_staff_account_bindings WHERE school=$1 AND account=$2',[school,t]);assert.equal((await call(t,'/records/'+aid+'/sign',answer)).status,403);assert.equal(await count(),2);
  await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'local-t',t,m]);
  const sent=await call(t,'/records/'+aid+'/sign',answer);assert.equal(sent.status,200);assert.equal((await sent.json()).operationKey,answer.replay.key);
  const again=await call(t,'/records/'+aid+'/sign',answer);assert.equal((await again.json()).replayed,true);
  const saved=(await (await call(m,'/records/'+aid)).json());assert.equal(saved.accountability.reply,answer.reply);assert.equal(saved.accountability.attachments.length,1);assert.equal(saved.accountability.attachments[0].data,data);assert.equal(saved.version,3);assert.equal(saved.approval,null);assert.equal(await count(),3);
  const audit=(await pool.query('SELECT action,count(*)::int AS n FROM hani_sign_audit WHERE school=$1 AND record=$2 GROUP BY action',[school,id])).rows;assert.deepEqual(Object.fromEntries(audit.map(x=>[x.action,x.n])),{create:1,sign:1});
  if(process.env.HANI_TEST_FULL_REQUEST_PDF==='1'){const approval=await call(m,'/records/'+id+'/approve',{version:2});assert.equal(approval.status,200,await approval.clone().text());const approved=await approval.json();assert.equal(approved.version,3);assert.ok(policy.verify(approved));const archive=await call(m,'/records/'+id+'/pdf?version=3'),preview=await call(m,'/records/'+id+'/preview-pdf?version=3');assert.equal(archive.status,200);assert.equal(preview.status,200);const bytes=Buffer.from(await archive.arrayBuffer());assert.deepEqual(Buffer.from(await preview.arrayBuffer()),bytes);assert.ok((await require('pdf-lib').PDFDocument.load(bytes)).getPageCount()>=2);assert.equal((await call(foreigner,'/records/'+id+'/preview-pdf?version=3')).status,404);}

  // Versioned source preview is the actual full source, including previous ink.
  const sourceDoc=await require('pdf-lib').PDFDocument.create();sourceDoc.addPage([595,842]);sourceDoc.addPage([595,842]);const sourceBytes=Buffer.from(await sourceDoc.save());
  const sourceId='fixture-source-preview',src={pdf:sourceBytes.toString('base64'),positions:[{slot:'manager',page:1,x:.1,y:.1,w:.3,h:.12},{slot:'teacher',page:2,x:.1,y:.1,w:.3,h:.12}]};
  const sourceCreated=await call(m,'/records',{id:sourceId,body:'المستند الفعلي من صفحتين',slots:[{id:'manager',account:m,role:'manager'},{id:'teacher',account:t,role:'teacher'}],source:src});assert.equal(sourceCreated.status,201);
  const beforeSign=await call(m,'/records/'+sourceId+'/preview-pdf?version=1');assert.equal(beforeSign.status,200);assert.equal((await require('pdf-lib').PDFDocument.load(await beforeSign.arrayBuffer())).getPageCount(),2);
  const sourceSigned=await call(m,'/records/'+sourceId+'/sign',{version:1,slot:'manager',ink,method:'remote',size:1});assert.equal(sourceSigned.status,200);
  assert.equal((await call(t,'/records/'+sourceId+'/preview-pdf?version=1')).status,409);
  assert.equal((await call(u,'/records/'+sourceId+'/preview-pdf?version=2')).status,404);
  assert.equal((await call(foreigner,'/records/'+sourceId+'/preview-pdf?version=2')).status,404);
  const sourcePreview=await call(t,'/records/'+sourceId+'/preview-pdf?version=2');assert.equal(sourcePreview.status,200);assert.match(sourcePreview.headers.get('content-type'),/application\/pdf/);
  const actualPdf=Buffer.from(await sourcePreview.arrayBuffer());assert.equal((await require('pdf-lib').PDFDocument.load(actualPdf)).getPageCount(),2);
  assert.notDeepEqual(actualPdf,sourceBytes);assert.equal((await (await call(m,'/records/'+sourceId)).json()).version,2);
  const plain=require('../server-development/plain-request-preview.cjs').requestHtml({id:'offline-request-'+key,body:'<b>اسم المعلم</b>\nكل النص',version:1,slots:[]});
  assert.match(plain,/&lt;b&gt;اسم المعلم&lt;\/b&gt;/);assert.match(plain,/كل النص/);assert.throws(()=>require('../server-development/plain-request-preview.cjs').requestHtml({id:'offline-request-'+key,body:'نص',version:1,paperAttendance:{schema:1}}));
  const disabled=open(pool,{paperBoundRoster:true});await assert.rejects(disabled.offlineRecords({id:m}),{status:403});
  console.log('HANI_OFFLINE_SIGNING_BOUND_SCOPE_EXACT_REPLAY_ACCOUNTABILITY_PASS');
 }finally{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await pool.end()}
});
