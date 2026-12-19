'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{openEvidence}=require('./staff-evidence-store.cjs'),{open}=require('./hodoor-store.cjs'),{normalize,project}=require('./staff-evidence-contract.cjs');
// Synthetic image only, no real employee identity or source document.
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
const base={type:'fares',teacher:'ev-t1',from:'2026-12-13',to:'2026-12-13',kind:'sick',externalState:'approved'};
const m={id:'ev-m1'},other={id:'ev-m2'};
test('evidence contract rejects invalid dates and media, ignores forged IDs and hashes; no OCR or automatic decision',()=>{
 const e=normalize({...base,id:'forged',fileDigest:'forged',state:'reviewed'},image);
 assert.match(e.id,/^evidence-[a-f0-9]{64}$/);assert.match(e.fileDigest,/^[a-f0-9]{64}$/);assert.equal(e.state,undefined);
 assert.throws(()=>normalize({...base,to:'2026-02-30'},image),x=>x.status===400);
 assert.throws(()=>normalize(base,Buffer.from('fake attachment')),x=>x.status===400);
 assert.throws(()=>normalize({type:'paper',teacher:'ev-t1',day:'2026-12-13',arrival:'12:00',departure:'09:00'},image),x=>x.status===400);
 assert.throws(()=>normalize({type:'calendar',teacher:'ev-t1',from:base.from,to:base.to,kind:'official',scope:'all'},image),x=>x.status===400);
 assert.deepEqual(project([{...e,state:'draft'}]),{fares:[],paper:[],calendar:[],manual:[]});
});
test('actual PostgreSQL: explicit review, source integrity, school isolation, duplicate import, review/revoke, audit trail',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('ev-m1','ev-school-a','manager'),('ev-m2','ev-school-b','manager'),('ev-t1','ev-school-a','teacher'),('ev-t2','ev-school-b','teacher')");
  const s=openEvidence(pool),h=open(pool);
  const o={mapping:{teacher:0,day:1,state:2},teacherMap:{One:'ev-t1'},statusMap:{absent:'absent'},fileDigest:'d'.repeat(64),worksheetIndex:1,dateFormat:'iso',rows:['13','14','15','16','17'].map(x=>['One','2026-12-'+x,'absent'])};
  await h.commit(m,o);
  const at=(r,day)=>r.rows.find(x=>x.day==='2026-12-'+day);
  const report=()=>s.summary(m,'2026-12-13','2026-12-19');
  const review=async e=>s.decide(m,e.id,{action:'review',revision:e.revision,confirmed:true,reviewedDigest:e.fileDigest,checkedPaperSignatures:true,reason:'Synthetic document reviewed'});
  await assert.rejects(s.create({id:'ev-t1'},base,image),e=>e.status===403);
  await assert.rejects(s.create(other,base,image),e=>e.status===400);
  await assert.rejects(s.create(null,base,image),e=>e.status===401);
  const f=await s.create(m,{...base,state:'reviewed'},image);assert.equal(f.state,'draft');assert.equal(f.created,true);assert.equal(f.source_bytes,undefined);
  assert.equal((await s.create(m,base,image)).created,false);
  assert.equal(at(await report(),'13').status,'unresolved-absence');
  assert.deepEqual((await s.source(m,f.id)).bytes,image);
  await assert.rejects(s.source(other,f.id),e=>e.status===404);
  await assert.rejects(s.get(other,f.id),e=>e.status===404);
  await assert.rejects(s.decide(other,f.id,{action:'review',revision:1,confirmed:true,reviewedDigest:f.fileDigest,reason:'synthetic'}),e=>e.status===404);
  await assert.rejects(s.decide(m,f.id,{action:'review',revision:1,confirmed:false,reason:'synthetic'}),e=>e.status===400);
  await assert.rejects(s.decide(m,f.id,{action:'review',revision:1,confirmed:true,reviewedDigest:'0'.repeat(64),reason:'synthetic'}),e=>e.status===409);
  const approved=await review(f);assert.equal(approved.revision,2);assert.equal(at(await report(),'13').status,'sick');
  await assert.rejects(review(f),e=>e.status===409);
  const paper=await s.create(m,{type:'paper',teacher:'ev-t1',day:'2026-12-14',arrival:'06:45',departure:'10:26'},image);
  await assert.rejects(s.decide(m,paper.id,{action:'review',revision:1,confirmed:true,reviewedDigest:paper.fileDigest,reason:'synthetic'}),e=>e.status===400);
  await review(paper);assert.equal(at(await report(),'14').status,'paper-attendance');
  const students=await s.create(m,{type:'calendar',from:'2026-12-15',to:'2026-12-15',kind:'suspension',scope:'students'},image);await review(students);assert.equal(at(await report(),'15').status,'unresolved-absence');
  const staff=await s.create(m,{type:'calendar',from:'2026-12-16',to:'2026-12-16',kind:'suspension',scope:'all'},image);await review(staff);const contested=at(await report(),'16');assert.equal(contested.status,'review');assert.equal(contested.excluded,true);assert.equal(contested.countAbsence,false);
  const manual=await s.create(m,{type:'manual',teacher:'ev-t1',from:'2026-12-17',to:'2026-12-17',kind:'absence'},image);
  assert.equal((await report()).totals.countedAbsence,0);await review(manual);assert.equal((await report()).totals.countedAbsence,1);
  await s.decide(m,approved.id,{action:'revoke',revision:2,confirmed:true,reason:'Synthetic correction'});assert.equal(at(await report(),'13').status,'unresolved-absence');
  const pending=await s.create(m,{...base,externalState:'pending'},image);await review(pending);assert.equal(at(await report(),'13').status,'unresolved-absence');
  const rejected=await s.create(m,{...base,externalState:'rejected'},image);await s.decide(m,rejected.id,{action:'reject',revision:1,confirmed:true,reason:'Synthetic rejection'});assert.equal(at(await report(),'13').status,'unresolved-absence');
  assert.equal((await s.list(other,base.from,'2026-12-19')).length,0);
  assert.equal((await s.summary(other,base.from,'2026-12-19')).totals.countedAbsence,0);
  const audited=(await pool.query('SELECT action,revision FROM hani_staff_evidence_audit WHERE school=$1 AND evidence=$2 ORDER BY revision',['ev-school-a',f.id])).rows;
  assert.deepEqual(audited,[{action:'create',revision:1},{action:'review',revision:2},{action:'revoke',revision:3}]);
  assert.equal((await report()).complete,false);
 }finally{await pool.end()}
});
