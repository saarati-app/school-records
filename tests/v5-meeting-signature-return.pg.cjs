'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{PDFDocument}=require('pdf-lib'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/sequential-store.cjs'),inbox=require('../server-development/notification-inbox.cjs');
const catalog=require('../hani-v6-catalog.json');
test('meeting and committee identity PDFs follow real two-teacher sequential notification, approval and durable archive', {timeout:120000},async()=>{
 const db=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(db.hostname)&&db.pathname==='/hani_test'&&db.username==='hani_test');
 const pool=new Pool({connectionString:db.href}),store=open(pool),auth=sessions(pool);let server;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('meeting-ci-m','meeting-ci','manager'),('meeting-ci-t1','meeting-ci','teacher'),('meeting-ci-t2','meeting-ci','teacher'),('meeting-ci-foreign','other-meeting-ci','teacher')");
  const actors=Object.fromEntries(await Promise.all(['m','t1','t2','foreign'].map(async key=>[key,await auth.issue('meeting-ci-'+key)])));
  server=serve(store,auth,{}, {notificationInbox:inbox.open(pool),allowInsecureDevelopment:true});
  await new Promise((y,n)=>{server.once('error',n);server.listen(0,'127.0.0.1',y)});const url='http://127.0.0.1:'+server.address().port+'/api/signing';
  const call=(who,p,b)=>fetch(url+p,{method:b?'POST':'GET',headers:{Authorization:'Bearer '+actors[who],...(b?{'Content-Type':'application/json'}:{})},body:b?JSON.stringify(b):undefined});
  async function json(who,path,b){const r=await call(who,path,b);assert.ok(r.ok,'request '+path+' status '+r.status);return r.json()}
  const has=async(who,id,kind)=>(await json(who,'/notification-inbox')).items.some(x=>x.id===id&&x.kind===kind);
  const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]},signed=[];
  for(const tid of ['t12','t24']){
   const title=catalog.find(x=>x.id===tid).title,id='v5-meeting-'+createHash('sha256').update('isolated-'+tid).digest('hex'),route='/records/'+id;
   const body=[title,'المدرسة: مدرسة اختبار','رئيس الاجتماع: مدير اختبار','التاريخ: 2026-12-22','رقم الاجتماع: 1','الفصل والفترة: الأول','المكان: الإدارة','الوقت: 08:00','جدول الأعمال:\nموضوع اختبار','التوصيات المقترحة:\nتوصية اختبار','القرارات المعتمدة:\nقرار اختبار','موعد الاجتماع القادم: —','الحاضرون:\nمعلم أول — معلم\nمعلم ثان — معلم'].join('\n');
   let rec=await json('m','/records',{id,body,slots:[{id:'first',role:'teacher',account:'meeting-ci-t1'},{id:'second',role:'teacher',account:'meeting-ci-t2'},{id:'final',role:'manager',account:'meeting-ci-m'}]});
   assert.equal(await has('t1',id,'signature-request'),true);assert.equal(await has('t2',id,'signature-request'),false);assert.equal(await has('foreign',id,'signature-request'),false);
   const preview=await call('t1',route+'/preview-pdf?version='+rec.version);assert.equal(preview.status,200);const draftPdf=await PDFDocument.load(Buffer.from(await preview.arrayBuffer()));assert.match(draftPdf.getSubject(),/Unapproved preview identity/);assert.ok(draftPdf.getPageCount()>=2);assert.ok(!(await call('foreign',route+'/preview-pdf?version='+rec.version)).ok);assert.ok(!(await call('foreign',route)).ok);assert.ok(!(await call('t2',route+'/sign',{version:rec.version,slot:'second',ink,method:'remote',size:1})).ok);assert.ok(!(await call('m',route+'/pdf')).ok);
   rec=await json('t1',route+'/sign',{version:rec.version,slot:'first',ink,method:'remote',size:1});
   assert.equal(await has('t1',id,'signature-request'),false);assert.equal(await has('t2',id,'signature-request'),true);assert.equal((await call('t2',route+'/preview-pdf?version='+(rec.version-1))).status,409);const nextPreview=await call('t2',route+'/preview-pdf?version='+rec.version);assert.equal(nextPreview.status,200);
   rec=await json('t2',route+'/sign',{version:rec.version,slot:'second',ink,method:'remote',size:1});
   assert.equal(await has('m',id,'signature-request'),true);
   rec=await json('m',route+'/sign',{version:rec.version,slot:'final',ink,method:'remote',size:1});
   assert.equal(await has('m',id,'signature-approval'),true);assert.ok(!(await call('t1',route+'/approve',{version:rec.version})).ok);
   rec=await json('m',route+'/approve',{version:rec.version});assert.ok(rec.approval);assert.equal(await has('m',id,'signature-approval'),false);
   assert.deepEqual(rec.slots.map(x=>x.signedBy),['meeting-ci-t1','meeting-ci-t2','meeting-ci-m']);
   const pdfRes=await call('m',route+'/pdf');assert.equal(pdfRes.status,200);const bytes=Buffer.from(await pdfRes.arrayBuffer());const doc=await PDFDocument.load(bytes);
   assert.equal(doc.getTitle(),title);assert.equal(doc.getForm().getFields().length,0);assert.ok(doc.getPageCount()>=2);assert.ok(doc.getSubject().includes(rec.approval.digest));
   const again=await call('m',route+'/pdf');assert.deepEqual(Buffer.from(await again.arrayBuffer()),bytes);assert.ok(!(await call('foreign',route+'/pdf')).ok);signed.push(id);
  }
  const entries=await json('m','/archive');for(const id of signed)assert.ok(entries.some(x=>x.record===id&&x.bytes>1000));
  console.log('V5_MEETING_COMMITTEE_TWO_TEACHER_RETURN_IDENTITY_ARCHIVE_PASS');
 }finally{if(server)await new Promise(y=>server.close(y));await pool.end()}
});
