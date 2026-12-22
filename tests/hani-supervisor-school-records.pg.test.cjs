'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{Pool}=require('pg'),{PDFDocument}=require('pdf-lib'),{open}=require('../server-development/sequential-store.cjs');
test('official PDF school default, manager school and single account exclusions, archive access, no cross-school or role expansion',{timeout:60000},async()=>{
 const url=new URL(process.env.HANI_TEST_DB);assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&url.pathname==='/hani_test'&&url.username==='hani_test');
 const pool=new Pool({connectionString:url.href});try{
  await pool.query(fs.readFileSync(require('node:path').join(__dirname,'../server-development/schema.sql'),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('over-m','over-school','manager'),('over-t','over-school','teacher'),('over-s1','over-school','supervisor'),('over-s2','over-school','supervisor'),('over-other','other-school','supervisor')");
  const s=open(pool),m={id:'over-m'},t={id:'over-t'},a={id:'over-s1'},b={id:'over-s2'},x={id:'over-other'};
  const doc=await PDFDocument.create();doc.addPage();const image=Buffer.from(await doc.save()).toString('base64'),id='oversight-school-record';
  let r=await s.create(m,id,'محضر اختبار',[{id:'manager',role:'manager',account:m.id}],{pdf:image,templateId:'t12',positions:[{slot:'manager',page:1,x:.1,y:.6,w:.2,h:.1}]});
  assert.equal((await s.list(a))[0].title,'محضر اختبار');assert.equal((await s.read(b,id)).id,id);await assert.rejects(s.read(x,id),{status:404});await assert.rejects(s.read(t,id),{status:404});
  await assert.rejects(s.supervisorVisibility(a,id,'hidden'),{status:403});await assert.rejects(s.grant(a,id,b.id,false),{status:403});
  const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};
  r=await s.change(m,id,r.version,'sign',{slot:'manager',ink,method:'remote',size:1});r=await s.change(m,id,r.version,'approve',{});
  assert.equal((await s.pdf(a,id)).subarray(0,5).toString(),'%PDF-');assert.equal((await s.archiveIndex(a)).some(q=>q.record===id),true);
  await s.grant(m,id,a.id,false);await assert.rejects(s.pdf(a,id),{status:404});assert.equal((await s.archiveIndex(a)).some(q=>q.record===id),false);assert.equal((await s.read(b,id)).id,id);
  await s.supervisorVisibility(m,id,'hidden');await assert.rejects(s.read(b,id),{status:404});await s.grant(m,id,a.id,true);assert.equal((await s.read(a,id)).id,id);await assert.rejects(s.read(b,id),{status:404});
  await s.supervisorVisibility(m,id,'school');assert.equal((await s.read(b,id)).id,id);assert.equal((await s.read(a,id)).approval.digest,r.approval.digest);
 }finally{await pool.end();}
});
