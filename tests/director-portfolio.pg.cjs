'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{PDFDocument}=require('pdf-lib'),{randomUUID,createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),policy=require('../server-development/sequential-policy.cjs'),{serve,sessions}=require('../server-development/sequential-http.cjs');
const ink={version:1,strokes:[{width:.014,points:[[.12,.15],[.45,.55],[.88,.2]]}]};
const hash=b=>createHash('sha256').update(b).digest('hex');
test('director own account, exact scoped signed evidence, immutable upload and least privileges',{timeout:120000},async()=>{
 const dsn=process.env.HANI_DIRECTOR_PORTFOLIO_DB;assert.ok(dsn);const u=new URL(dsn);assert.equal(u.pathname,'/hani_director_portfolio');assert.ok(['localhost','127.0.0.1'].includes(u.hostname)||(process.env.GITHUB_ACTIONS==='true'&&u.hostname==='postgres'));const pool=new Pool({connectionString:dsn});let server,least;
 try{
 for(const n of ['schema','sessions','legacy-stage','staff-account-binding','academic-terms','director-portfolio'])await pool.query(fs.readFileSync(path.join(root,'server-development',n+'.sql'),'utf8'));
 const a={id:'director-one',school:'fixture-school',role:'manager'},b={id:'director-two',school:'fixture-school',role:'manager'},other={id:'director-foreign',school:'other-school',role:'manager'},t={id:'teacher-one',school:'fixture-school',role:'teacher'};
 for(const x of [a,b,other,t])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[x.id,x.school,x.role]);
 const stage=require('../server-development/legacy-stage.cjs').open(pool),terms=require('../server-development/academic-terms.cjs').open(pool);
 for(const x of [a,other]){await stage.write(x,{revision:0,expectedAccount:x.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});await terms.save(x,{academicYear:'1448',semester:1,from:'2026-08-01',to:'2027-01-07',expectedAccount:x.id,expectedRevision:0,reviewed:true})}
 const scope=await terms.resolve(a,{academicYear:'1448',semester:1});
 const doc=await PDFDocument.create();doc.addPage();const bytes=Buffer.from(await doc.save());
 async function record(actor,id,approved=true,semester=1,templateId=39){let r=policy.create(actor,id,'Synthetic source',[{id:'manager',account:actor.id,role:'manager'}]);r.cleanDocument={schema:1,kind:'meeting',title:'اجتماع مدونة السلوك الوظيفي',date:'2026-12-24',school:'مدرسة اختبار',director:'مدير تجريبي',participants:[{slot:'manager',account:actor.id,role:'manager',name:'مدير تجريبي',purpose:'توقيع'}],completion:'all-signatures',issuer:actor.id,fields:{templateId}};r.academicScope={academicYear:'1448',semester};if(approved){r=policy.sign(actor,r,r.version,'manager',ink);assert.ok(policy.verify(r));}await pool.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4)',[r.id,r.school,r.version,JSON.stringify(r)]);if(approved)await pool.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[r.id,r.version,r.approval.digest,hash(bytes),bytes]);return r}
 await record(a,'correct');await record(b,'same-school-other');await record(other,'other-school');await record(a,'draft',false);await record(a,'other-term',true,2);
 await pool.query("CREATE ROLE hani_director_fixture LOGIN PASSWORD 'director_fixture_only' NOSUPERUSER NOCREATEDB NOCREATEROLE");
 await pool.query('GRANT USAGE ON SCHEMA public TO hani_director_fixture; GRANT SELECT, UPDATE ON hani_sign_accounts,hani_academic_terms TO hani_director_fixture; GRANT SELECT ON hani_legacy_stage,hani_staff_account_bindings,hani_sign_records,hani_sign_pdf_archive TO hani_director_fixture; GRANT SELECT, INSERT ON hani_director_portfolio_evidence TO hani_director_fixture');
 const url=new URL(dsn);url.username='hani_director_fixture';url.password='director_fixture_only';least=new Pool({connectionString:url.href});const svc=require('../server-development/director-portfolio.cjs').open(least,{boundRoster:true}),auth=sessions(pool),store=require('../server-development/sequential-store.cjs').open(pool);
 const summary=await svc.list(a,'2026-2027',scope);assert.equal(summary.catalog.length,19);assert.equal(summary.catalog.reduce((n,c)=>n+c.length-1,0),93);assert.equal(summary.rows.length,1);assert.equal(summary.rows[0].automatic,true);assert.deepEqual([summary.rows[0].category,summary.rows[0].subcategory],[1,4]);assert.deepEqual((await svc.file(a,summary.rows[0].id,'2026-2027',scope)).content,bytes);
 const manual={id:randomUUID(),expectedAccount:a.id,year:'2026-2027',category:1,subcategory:1,title:'شاهد تجريبي',file:{name:'fixture.pdf',type:'application/pdf',data:bytes.toString('base64')}};
 const saved=await svc.upload(a,manual,scope);assert.equal(saved.automatic,false);assert.equal((await svc.upload(a,manual,scope)).id,saved.id);assert.deepEqual((await svc.file(a,saved.id,'2026-2027',scope)).content,bytes);
 await assert.rejects(()=>svc.file(b,saved.id,'2026-2027',scope),e=>e.status===404);
 await assert.rejects(()=>svc.list(t,'2026-2027',scope),e=>e.status===403);
 await assert.rejects(()=>svc.upload(t,{...manual,expectedAccount:t.id},scope),e=>e.status===403);
 await assert.rejects(()=>least.query('DELETE FROM hani_director_portfolio_evidence'),e=>e.code==='42501');
 await assert.rejects(()=>least.query('UPDATE hani_director_portfolio_evidence SET title=title'),e=>e.code==='42501');
 server=serve(store,auth,{}, {academicTerms:terms,directorPortfolio:svc,allowInsecureDevelopment:true});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const port=server.address().port,tok=await auth.issue(a.id),teacherTok=await auth.issue(t.id);const call=(p,token=tok)=>fetch('http://127.0.0.1:'+port+'/api/signing/'+p,{headers:{Authorization:'Bearer '+token,'x-hani-academic-year':'1448','x-hani-semester':'1'}});
 const response=await call('director-portfolio?year=2026-2027');assert.equal(response.status,200);assert.equal((await response.json()).rows.length,2);
 assert.equal((await call('director-portfolio?year=2026-2027',teacherTok)).status,403);const auto=await call('director-portfolio/files/'+summary.rows[0].id+'?year=2026-2027');assert.equal(auto.status,200);assert.deepEqual(Buffer.from(await auto.arrayBuffer()),bytes);
 await pool.query("UPDATE hani_sign_pdf_archive SET byte_digest=$1 WHERE record='correct'",['0'.repeat(64)]);await assert.rejects(()=>svc.file(a,summary.rows[0].id,'2026-2027',scope),e=>e.status===409);
 console.log('HANI_DIRECTOR_PORTFOLIO_SCOPE_AND_APPROVED_ARCHIVE_VERIFIED');
 }finally{if(server)await new Promise(r=>server.close(r));if(least)await least.end();await pool.end()}
});
