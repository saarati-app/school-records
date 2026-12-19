'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),{serve,sessions}=require('../../server-development/sequential-http.cjs'),{openHttp}=require('./staff-evidence-http.cjs'),ExcelJS=require('exceljs');
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
test('central authenticated HTTP integration: opt-in only; roles, scope, review, source download and XLSX flow',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});let server,disabled;
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('http-m1','http-school-a','manager'),('http-m2','http-school-b','manager'),('http-t1','http-school-a','teacher'),('http-parent','http-school-a','parent'),('http-supervisor','http-school-a','supervisor')");
  const auth=sessions(pool),tokens={};for(const id of ['http-m1','http-m2','http-t1','http-parent','http-supervisor'])tokens[id]=await auth.issue(id);
  const start=async flag=>{const s=serve({},auth,null,{allowInsecureDevelopment:true,...(flag?{staffReconciliation:openHttp(pool)}:{})});await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve)});return s};
  server=await start(true);disabled=await start(false);
  const root='http://127.0.0.1:'+server.address().port,base='/api/signing/staff-reconciliation',period='?from=2026-12-13&to=2026-12-19';
  const req=(path,who='http-m1',body,headers={})=>fetch(root+base+path,{method:body===undefined?'GET':'POST',headers:{...(who?{Authorization:'Bearer '+tokens[who]}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.equal((await fetch('http://127.0.0.1:'+disabled.address().port+base+'/summary'+period,{headers:{Authorization:'Bearer '+tokens['http-m1']}})).status,404);
  assert.equal((await req('/summary'+period,null)).status,401);
  for(const role of ['http-t1','http-parent','http-supervisor'])assert.equal((await req('/summary'+period,role)).status,403);
  const ev={type:'fares',teacher:'http-t1',from:'2026-12-13',to:'2026-12-13',kind:'sick',externalState:'approved'},payload={evidence:ev,file:image.toString('base64')};
  assert.equal((await req('/evidence','http-m1',payload,{Origin:'https://foreign.example'})).status,403);
  assert.equal((await req('/evidence','http-m1',payload,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await req('/evidence','http-m1',{...payload,file:'!!!'})).status,400);
  const created=await req('/evidence','http-m1',payload);assert.equal(created.status,201);const e=await created.json();assert.equal(e.state,'draft');
  assert.equal((await req('/evidence/'+e.id,'http-m2')).status,404);
  assert.equal((await req('/evidence/'+e.id+'/source','http-m2')).status,404);
  const src=await req('/evidence/'+e.id+'/source');assert.equal(src.status,200);assert.match(src.headers.get('content-disposition'),/^attachment;/);assert.equal(src.headers.get('x-content-type-options'),'nosniff');assert.equal(src.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await src.arrayBuffer()),image);
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Synthetic');sheet.addRow(['Teacher','Day','Status']);sheet.addRow(['One','2026-12-13','Absent']);
  const file=Buffer.from(await book.xlsx.writeBuffer()).toString('base64'),options={worksheet:'Synthetic',mapping:{teacher:0,day:1,state:2},teacherMap:{One:'http-t1'},statusMap:{Absent:'absent'},dateFormat:'iso'};
  assert.equal((await req('/hodoor/sheets','http-m1',{file})).status,200);
  const columns=await (await req('/hodoor/columns','http-m1',{file,options})).json();assert.deepEqual(columns,{header:['Teacher','Day','Status'],rows:1});
  assert.equal((await req('/hodoor/columns','http-t1',{file,options})).status,403);
  assert.deepEqual(await (await req('/hodoor/values','http-m1',{file,options})).json(),{teachers:['One'],states:['Absent']});
  assert.equal((await req('/hodoor/values','http-m1',{file,options:{...options,mapping:{teacher:0,day:0,state:2}}})).status,400);
  const pre=await (await req('/hodoor/preview','http-m1',{file,options})).json();
  assert.equal((await req('/hodoor/commit','http-m1',{file,options})).status,409);
  assert.equal((await req('/hodoor/commit','http-m1',{file,options:{...options,reviewToken:pre.reviewToken}})).status,200);
  assert.equal((await req('/transfer-preview'+period,'http-t1')).status,403);
  const proposal=await (await req('/transfer-preview'+period)).json();assert.equal(proposal.readOnly,true);assert.equal(proposal.items[0].state,'unresolved');
  const before=await (await req('/summary'+period)).json();assert.equal(before.rows[0].status,'unresolved-absence');
  const decision={action:'review',revision:e.revision,reviewedDigest:e.fileDigest,confirmed:true,reason:'Synthetic review'};
  assert.equal((await req('/evidence/'+e.id+'/decision','http-m1',decision)).status,200);
  const after=await (await req('/summary'+period)).json();assert.equal(after.rows[0].status,'sick');assert.equal(after.complete,false);
  assert.equal((await req('/evidence/'+e.id+'/decision','http-m1',decision)).status,409);
  assert.deepEqual(await (await req('/evidence'+period,'http-m2')).json(),[]);
  await auth.revoke(tokens['http-m1']);assert.equal((await req('/summary'+period)).status,401);
 }finally{for(const s of [server,disabled])if(s)await new Promise(r=>s.close(r));await pool.end()}
});

test('ledger transfer is a read-only proposal; unresolved or pending evidence never qualifies; no duplicate or cross-school leakage',async()=>{
 const pool=new Pool({connectionString:process.env.HANI_DRAFT_DB});
 try{
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('transfer-m','transfer-a','manager'),('transfer-t','transfer-a','teacher'),('transfer-other','transfer-b','manager')");
  const e=require('./staff-evidence-store.cjs').openEvidence(pool),h=require('./hodoor-store.cjs').open(pool),actor={id:'transfer-m'},teacher='transfer-t';
  await h.commit(actor,{mapping:{teacher:0,day:1,state:2},teacherMap:{One:teacher},statusMap:{Absent:'absent'},fileDigest:'b'.repeat(64),worksheetIndex:1,dateFormat:'iso',rows:[['One','2026-12-13','Absent'],['One','2026-12-14','Absent'],['One','2026-12-15','Absent'],['One','2026-12-16','Absent']]});
  const decision=await e.create(actor,{type:'manual',teacher,from:'2026-12-13',to:'2026-12-15',kind:'absence'},image);
  await e.decide(actor,decision.id,{action:'review',revision:decision.revision,reviewedDigest:decision.fileDigest,confirmed:true,reason:'Test only'});
  await e.create(actor,{type:'fares',teacher,from:'2026-12-14',to:'2026-12-14',kind:'sick',externalState:'pending'},image);
  await pool.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES ('transfer-a','prior', 'transfer-t','absence','2026-12-15','2026-12-15','Synthetic','transfer-m')");
  const p=await e.transferPreview(actor,'2026-12-13','2026-12-16');
  assert.deepEqual(p.items.map(x=>[x.day,x.state]),[['2026-12-13','candidate'],['2026-12-14','pending-evidence'],['2026-12-15','existing-ledger'],['2026-12-16','unresolved']]);assert.equal(p.transferEnabled,false);assert.equal(p.readOnly,true);assert.equal(p.items[0].decisions[0].id,decision.id);
  assert.deepEqual((await e.transferPreview({id:'transfer-other'},'2026-12-13','2026-12-16')).items,[]);
  await assert.rejects(e.transferPreview({id:teacher},'2026-12-13','2026-12-16'),x=>x.status===403);
  assert.equal(Number((await pool.query("SELECT count(*) FROM hani_staff_ledger WHERE school='transfer-a'")).rows[0].count),1);
  assert.equal(Number((await pool.query("SELECT count(*) FROM hani_sign_records WHERE school='transfer-a'")).rows[0].count),0);
  const rev=await e.get(actor,decision.id);await e.decide(actor,decision.id,{action:'revoke',revision:rev.revision,confirmed:true,reason:'Test revocation'});assert.equal((await e.transferPreview(actor,'2026-12-13','2026-12-13')).items[0].state,'unresolved');
 }finally{await pool.end()}
});
