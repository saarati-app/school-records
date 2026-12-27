'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),dsn=process.env.HANI_CENTRAL_LETTER_DB;
test('frozen raw V5 transform guards issuance and prints canonical letter number and numeric Hijri date',()=>{
 const raw=fs.readFileSync(path.join(root,'v5-original/index.html'),'utf8'),html=require('../server-development/native-letter-surface.cjs').apply(raw);
 assert.match(html,/لا يصدر خطاب دون الرقم المركزي/);
 assert.match(html,/header4955=\['الرقم: '\+ar\(d\.transactionNumber\|\|d\.number\),'التاريخ: '\+hij\(d\.date\)/);
 assert.match(html,/\(d\.transactionNumber\|\|d\.number\)\+'\.pdf'/);
 assert.match(html,/hij=d=>\{try.*?month:'2-digit'.*?timeZone:'Asia\/Riyadh'.*?p\.day\+'-'\+p\.month\+'-'\+p\.year/);
 assert.equal(require('../server-development/document-numbers.cjs').riyadhDay(new Date('2026-12-22T21:00:00Z')),'2026-12-23');
});
test('different devices submit concurrent original letters and retry same letter without renumbering',{skip:!dsn},async()=>{
 const addr=new URL(dsn);assert.ok(addr.hostname==='127.0.0.1'&&addr.pathname==='/hani_letters_test');
 const {Pool}=require('pg'),pool=new Pool({connectionString:dsn}),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),{serve,sessions}=require('../server-development/sequential-http.cjs');let server;
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','daily-device.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('owner','synthetic','manager'),('other','other','manager'),('fixture-teacher','synthetic','teacher')");
  const auth=sessions(pool),device1=await auth.issue('owner'),device2=await auth.issue('owner'),outsider=await auth.issue('other');
  server=serve(require('../server-development/sequential-store.cjs').open(pool,{numbering:true}),auth,null,{allowInsecureDevelopment:true,legacyStage:stage,legacyOwnerOnly:true,ownerDashboard:{allowed:async a=>a.id==='owner'}});
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(0,'127.0.0.1',res);});
  const url='http://127.0.0.1:'+server.address().port+'/api/signing/legacy-stage/letter';
  const letter=id=>({id,assignment:false,title:'Synthetic letter',recipient:'Fixture',body:'Fixture content'});
  const change=(token,id,edit={})=>fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({expectedAccount:'owner',letter:{...letter(id),...edit}})});
  const rs=await Promise.all([change(device1,'alpha'),change(device2,'beta')]);assert.ok(rs.every(x=>x.status===200));
  const result=await Promise.all(rs.map(x=>x.json()));assert.deepEqual(result.map(x=>x.number).sort(),['1','2']);
  assert.ok(result.every(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date)));
  const again=await change(device2,'alpha');assert.deepEqual(await again.json(),result[0]);
  assert.equal((await change(device2,'alpha',{title:'Changed'})).status,409);
  assert.equal((await change(outsider,'foreign')).status,403);
  assert.equal((await (await change(device2,'gamma')).json()).number,'3');
  const prior=await stage.read({id:'owner'});assert.equal(prior.payload.letters.length,3);
  await stage.write({id:'owner'},{revision:prior.revision,payload:{schema:1,staff:[],events:[]}});
  assert.equal((await stage.read({id:'owner'})).payload.letters.length,3);
  // Native assignment + central source share one serial; partial PDF contains
  // only actual collected ink and final archive is immutable.
  const issued=await (await change(device1,'assignment-1',{assignment:true,title:'تكليف معلم',recipient:'Fixture',teacher:'fixture-staff',reason:'Training',from:'2026-12-23',to:'2026-12-24'})).json();
  assert.equal(issued.number,'4');
  const id=require('../server-development/document-numbers.cjs').nativeRef({id:'owner'},'letters','assignment-1');
  const {PDFDocument}=require('pdf-lib'),pdf=await PDFDocument.create();pdf.addPage([595,842]).drawText('SOURCE-POSITIONED-LETTER-123',{x:50,y:760});const bytes=Buffer.from(await pdf.save());
  const api=url.replace('/legacy-stage/letter',''), teacher=await auth.issue('fixture-teacher');
  const call=(token,suffix,input)=>fetch(api+suffix,{method:input===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(input!==undefined?{body:JSON.stringify(input)}:{})});
  const source={pdf:bytes.toString('base64'),positions:[{slot:'manager',page:1,x:.52,y:.55,w:.25,h:.05},{slot:'teacher',page:1,x:.48,y:.75,w:.30,h:.05}]};
  const cr=await call(device1,'/records',{id,body:'تكليف معلم بالقيام بأعمال مدير المدرسة\nSynthetic',slots:[{id:'manager',role:'manager',account:'owner'},{id:'teacher',role:'teacher',account:'fixture-teacher'}],source});assert.equal(cr.status,201);let rec=await cr.json();assert.equal(rec.transactionNumber,issued.number);
  const ink={version:1,strokes:[{width:.012,points:[[.1,.1],[.5,.5],[.9,.2]]}]};
  const sign=(token,slot)=>call(token,'/records/'+id+'/sign',{version:rec.version,slot,ink,method:'remote',size:1});
  assert.equal((await sign(teacher,'teacher')).status,409);
  const m=await sign(device1,'manager');assert.equal(m.status,200);rec=await m.json();
  const preview=await call(teacher,'/records/'+id+'/preview-pdf?version='+rec.version);assert.equal(preview.status,200);const previewBytes=Buffer.from(await preview.arrayBuffer());assert.notDeepEqual(previewBytes,bytes);assert.equal((await PDFDocument.load(previewBytes)).getPageCount(),1);
  assert.equal((await call(outsider,'/records/'+id+'/preview-pdf?version='+rec.version)).status,404);
  const t=await sign(teacher,'teacher');assert.equal(t.status,200);rec=await t.json();
  const ar=await call(device1,'/records/'+id+'/approve',{version:rec.version});assert.equal(ar.status,200);rec=await ar.json();assert.ok(rec.approval);
  const a1=await call(device1,'/records/'+id+'/pdf?version='+rec.version),a2=await call(teacher,'/records/'+id+'/pdf?version='+rec.version);assert.ok(a1.ok&&a2.ok);const b1=Buffer.from(await a1.arrayBuffer()),b2=Buffer.from(await a2.arrayBuffer());assert.deepEqual(b1,b2);await require('./assert-positioned-blue-pdf.cjs').assertPositionedBluePdf(bytes,b1,rec);assert.notDeepEqual(b1,bytes);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_document_numbers WHERE school=$1 AND reference=$2',['synthetic',id])).rows[0].n,1);
  console.log('HANI_NATIVE_ASSIGNMENT_CANONICAL_SIGNING_PDF_ARCHIVE_PASS');

 }finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await pool.end();}
});
