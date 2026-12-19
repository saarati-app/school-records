'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{open}=require('./hodoor-store.cjs');
const base={mapping:{teacher:0,day:1,state:2},teacherMap:{One:'t1'},statusMap:{absent:'absent',present:'present'},fileDigest:'a'.repeat(64),worksheetIndex:1,dateFormat:'iso'};
const row=['One','2026-12-13','absent'];
test('actual PostgreSQL: scope, validation, idempotent imports, cross-file conflicts and rollback',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('m1','school-a','manager'),('m2','school-b','manager'),('t1','school-a','teacher'),('t2','school-b','teacher')");
  const store=open(pool),m={id:'m1'},other={id:'m2'};
  await assert.rejects(store.preview({id:'t1'},{...base,rows:[row]}),e=>e.status===403);
  await assert.rejects(store.preview(m,{...base,teacherMap:{One:'t2'},rows:[row]}),e=>e.status===400);
  await assert.rejects(store.commit(m,{...base,rows:[row,['Unknown','2026-12-13','present']]}),e=>e.status===409);
  assert.deepEqual(await store.list(m,'2026-12-13','2026-12-13'),[]);
  assert.equal((await store.commit(m,{...base,rows:[row,row]})).newObservations,1);
  assert.equal((await store.commit(m,{...base,rows:[row,row]})).newProvenance,0);
  const again=await store.commit(m,{...base,rows:[row],fileDigest:'b'.repeat(64)});assert.equal(again.newObservations,0);assert.equal(again.newProvenance,1);
  assert.deepEqual(await store.list(other,'2026-12-13','2026-12-13'),[]);
  assert.equal((await store.list(m,'2026-12-13','2026-12-13')).length,1);
  const conflicting={...base,rows:[['One','2026-12-13','present']],fileDigest:'c'.repeat(64)};
  const checked=await store.preview(m,conflicting);assert.equal(checked.requiresReview,true);assert.equal(checked.crossFileIssues.length,1);assert.deepEqual(checked.crossFileIssues[0].previous,['absent']);
  await assert.rejects(store.commit(m,conflicting),e=>e.status===409);
  await assert.rejects(store.commit(m,conflicting,{acknowledgeConflicts:true}),e=>e.status===409);
  await assert.rejects(store.commit(m,conflicting,{acknowledgeConflicts:true,reviewToken:'0'.repeat(64)}),e=>e.status===409);
  assert.equal((await store.commit(m,conflicting,{acknowledgeConflicts:true,reviewToken:checked.reviewToken})).requiresReview,true);
  assert.equal((await store.list(m,'2026-12-13','2026-12-13')).length,2);
  const remap={...base,rows:[['One','2026-12-14','absent']]};await assert.rejects(store.commit(m,remap),e=>e.status===409);
  assert.equal((await store.list(m,'2026-12-13','2026-12-14')).length,2);
  const sameWorkbookOtherSheet=await store.commit(m,{...base,worksheetIndex:2,rows:[['One','2026-12-14','absent']]});assert.equal(sameWorkbookOtherSheet.newObservations,1);assert.equal(sameWorkbookOtherSheet.newProvenance,1);
  const audit=await pool.query("SELECT count(*)::int AS n FROM hani_hodoor_import_audit WHERE school='school-a'");assert.equal(audit.rows[0].n,5)
 }finally{await pool.end()}
});

test('authenticated XLSX boundary recomputes provenance, requires current preview even without conflicts, rejects stale and unauthorized requests',async()=>{
 const ExcelJS=require('exceljs'),{openWorkbookService}=require('./hodoor-workbook-service.cjs'),{createHash}=require('node:crypto');
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('m3','school-c','manager'),('m4','school-d','manager'),('t3','school-c','teacher'),('t4','school-d','teacher')");
  const workbook=async day=>{const w=new ExcelJS.Workbook(),s=w.addWorksheet('Synthetic');s.addRow(['Name','Day','State']);s.addRow(['One',day,'Absent']);return Buffer.from(await w.xlsx.writeBuffer())};
  const bytes=await workbook('2026-12-13'),changed=await workbook('2026-12-14'),service=openWorkbookService(pool),manager={id:'m3'};
  const options={worksheet:'Synthetic',mapping:{teacher:0,day:1,state:2},teacherMap:{One:'t3'},statusMap:{Absent:'absent'},dateFormat:'iso',fileDigest:'0'.repeat(64),worksheetIndex:9,rows:[['One','2026-12-18','Absent']]};
  await assert.rejects(service.sheets({id:'t3'},bytes),e=>e.status===403);
  await assert.rejects(service.preview(null,bytes,options),e=>e.status===401);
  await assert.rejects(service.preview({id:'m4'},bytes,options),e=>e.status===400);
  await assert.rejects(service.sheets(manager,Buffer.from('bad')),e=>e.status===400);
  assert.equal((await service.sheets(manager,bytes)).sheets[0].name,'Synthetic');
  const p=await service.preview(manager,bytes,options);assert.equal(p.events[0].day,'2026-12-13');
  assert.equal(p.provenance[0].fileDigest,createHash('sha256').update(bytes).digest('hex'));assert.equal(p.provenance[0].worksheetIndex,1);
  await assert.rejects(service.commit(manager,bytes,options),e=>e.status===409);
  await assert.rejects(service.commit(manager,changed,{...options,reviewToken:p.reviewToken}),e=>e.status===409);
  assert.deepEqual(await service.list(manager,'2026-12-13','2026-12-19'),[]);
  assert.equal((await service.commit(manager,bytes,{...options,reviewToken:p.reviewToken})).newObservations,1);
  const repeated=await service.preview(manager,bytes,options);
  assert.equal((await service.commit(manager,bytes,{...options,reviewToken:repeated.reviewToken})).newObservations,0);
  assert.equal((await service.list(manager,'2026-12-13','2026-12-19')).length,1);
  assert.deepEqual(await service.list({id:'m4'},'2026-12-13','2026-12-19'),[]);
 }finally{await pool.end()}
});
