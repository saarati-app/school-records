'use strict';
// Explicit disposable, fresh local PostgreSQL acceptance fixture ONLY.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{Pool}=require('pg');
const url=new URL(process.env.HODOOR_TEST_DATABASE_URL||'http://invalid');
if(process.env.HODOOR_TEST_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||url.pathname!=='/hani_acceptance')throw Error('Fresh local acceptance DB required');
const {read,createDraft}=require('../server/v590.cjs'),{readReceipt,openReceiptImport}=require('../server/receipt-import.cjs');
const policy=require('../../../../server-development/sequential-policy.cjs');
const day='2026-12-31',school='hani-acceptance-synthetic',manager={id:'acceptance-manager'},teacher={id:'acceptance-teacher'},other={id:'acceptance-teacher-2'};
const req=(method,who=teacher.id)=>({method,url:'/api/signing/staff-reconciliation/hodoor/'+(method==='GET'?'report':'draft')+'?financialYear=2026&teacher='+who,headers:{'x-hani-academic-year':'1448','x-hani-semester':'1'}});
const personal={method:'GET',url:'/api/signing/staff-reconciliation/hodoor/report?financialYear=2026',headers:req('GET').headers};
(async()=>{
 const pool=new Pool({connectionString:url.href}),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-central-pg-'));
 try{
  const db=await pool.query("SELECT current_database() AS name,(SELECT count(*) FROM hani_sign_accounts WHERE school<>$1) AS foreign,(SELECT count(*) FROM hani_sign_records) AS docs",( [school]));
  assert.equal(db.rows[0].name,'hani_acceptance');assert.equal(Number(db.rows[0].foreign),0);assert.equal(Number(db.rows[0].docs),0);
  const staff=[{id:'synthetic-1',name:'معلم تجريبي أول'},{id:'synthetic-2',name:'معلم تجريبي ثان'}];
  const approval={effective:'2026-12-01',reference:{schema:'hani-timetable-preparation-v2',periods:[{kind:'assembly',start:'06:45',end:'07:00'},{kind:'lesson',start:'07:00',end:'11:33'}],grades:[{lessons:Array.from({length:5},()=>[null,'S'])}]}};
  await pool.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2,$3)',[school,{staff,v5ApprovedTimetableReference:approval},manager.id]);
  for(const [i,a] of [teacher,other].entries()){await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,staff[i].id,a.id,manager.id]);await pool.query('INSERT INTO hani_hodoor_v2_binding(school,code,teacher) VALUES($1,$2,$3)',[school,i+1,a.id])}
  await pool.query('INSERT INTO hani_academic_terms(school,academic_year,semester,from_day,to_day,revision,reviewed_by) VALUES($1,$2,1,$3,$4,1,$5)',[school,'1448','2026-12-01','2027-02-01',manager.id]);
  const dir=path.join(tmp,'.hani-hodoor-acceptance');fs.mkdirSync(dir);execFileSync('python3',[path.join(__dirname,'pair-fixture.py'),tmp,'make']);
  const a=fs.readFileSync(path.join(tmp,'Downloads','attendance.xlsx')).toString('base64'),p=fs.readFileSync(path.join(tmp,'Downloads','permissions.xlsx')).toString('base64');
  const receipt=JSON.parse(execFileSync('python3',['-I','-B',path.join(__dirname,'../server/pair.py'),dir],{input:JSON.stringify({attendance:a,permissions:p}),encoding:'utf8'}));
  const importer=openReceiptImport(pool,{read:id=>readReceipt(id,dir)}),preview=await importer.preview(manager,receipt.id);
  assert.equal(preview.count,3);assert.equal((await importer.commit(manager,receipt.id,preview.reviewToken)).changes,3);
  assert.equal((await importer.commit(manager,receipt.id,preview.reviewToken)).duplicate,true);
  const r=await read(pool,req('GET'),manager,'report');assert.equal(r.label,staff[0].name);
  const prop=r.proposals.find(x=>x.partial&&x.body.includes('تأخر صباحي'));assert(prop);
  const draft=await createDraft(pool,req('POST'),manager,{id:prop.id,version:prop.version});assert.equal(draft.created,true);
  assert.equal((await createDraft(pool,req('POST'),manager,{id:prop.id,version:prop.version})).created,false);
  const store=require('../../../../server-development/sequential-store.cjs').open(pool);
  const mine=await store.managerTasks(manager);assert(mine.some(x=>x.id===draft.id&&x.group==='mine'));
  await assert.rejects(store.read(teacher,draft.id),/Not found/);await assert.rejects(store.read(other,draft.id),/Not found/);
  const ink={version:1,strokes:[{width:0.02,points:[[0,0],[0.5,0.5],[1,0.1]]}]};
  const first=await store.change(manager,draft.id,1,'sign',{slot:'manager',ink,method:'remote',size:1});
  assert.equal((await store.read(teacher,draft.id)).version,2);await assert.rejects(store.read(other,draft.id),/Not found/);
  const pending=await store.teacherTasks(teacher);assert(pending.some(x=>x.record===draft.id&&x.state==='pending'));
  const second=await store.change(teacher,draft.id,first.version,'sign',{slot:'teacher',ink,method:'remote',size:1,reply:'إفادة اختبار وهمية'});
  assert((await store.managerTasks(manager)).some(x=>x.id===draft.id&&x.group==='mine'));assert((await store.teacherTasks(teacher)).some(x=>x.record===draft.id&&x.state==='awaiting'));
  const final=await store.change(manager,draft.id,second.version,'approve',{decision:{accepted:false,reason:'قرار اختبار وهمي',ink}});
  assert(policy.verify(final));const approved=await store.pdf(manager,draft.id,final.version);assert.equal(approved.subarray(0,4).toString(),'%PDF');
  const after=await read(pool,personal,teacher,'report');assert.equal(after.counts.rejectedMinutes,15);
  assert.equal((await pool.query('SELECT count(*) FROM hani_hodoor_v2_review')).rows[0].count,'1');
  assert.equal((await pool.query('SELECT count(*) FROM hani_sign_pdf_archive')).rows[0].count,'1');
  assert.equal((await pool.query('SELECT count(*) FROM hani_staff_ledger')).rows[0].count,'0');
  assert.equal((await pool.query('SELECT count(*) FROM hani_sign_records')).rows[0].count,'1');
  console.log('Actual PostgreSQL + two Excel files + cumulative receipt + central task/role isolation + two personal test signatures + final director test decision + archived PDF + 15 minutes passed.');
 }finally{await pool.end();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
