'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{PDFDocument,StandardFonts}=require('pdf-lib'),{randomUUID,createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const base=path.join(__dirname,'..'),{serve,sessions}=require('../server-development/sequential-http.cjs'),{renderPortfolio}=require('../server-development/teacher-portfolio-pdf.cjs'),catalog=require('../server-development/teacher-portfolio-catalog.cjs');
test('real private portfolio PDF contains actual evidence pages and exact authorized teacher/term scope',{timeout:120000},async()=>{
 const db=new URL(process.env.HANI_PORTFOLIO_PDF_DB);assert.equal(db.pathname,'/hani_portfolio_pdf');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),academicTerms=require('../server-development/academic-terms.cjs').open(pool);let restricted,server;
 try {
 for(const f of ['schema.sql','sessions.sql','account-login-name.sql','legacy-stage.sql','staff-account-binding.sql','teacher-portfolio.sql','academic-terms.sql'])await pool.query(fs.readFileSync(path.join(base,'server-development',f),'utf8'));
 await pool.query("CREATE ROLE hani_portfolio_pdf_reader LOGIN PASSWORD 'synthetic_pdf_reader'; GRANT USAGE ON SCHEMA public TO hani_portfolio_pdf_reader; GRANT SELECT, UPDATE ON hani_sign_accounts,hani_academic_terms TO hani_portfolio_pdf_reader; GRANT SELECT ON hani_legacy_stage TO hani_portfolio_pdf_reader; GRANT SELECT, INSERT ON hani_staff_account_bindings,hani_academic_object_scope,hani_teacher_portfolio_evidence TO hani_portfolio_pdf_reader");
 const restrictedUrl=new URL(db);restrictedUrl.username='hani_portfolio_pdf_reader';restrictedUrl.password='synthetic_pdf_reader';restricted=new Pool({connectionString:restrictedUrl.href});
 const teacherPortfolio=require('../server-development/teacher-portfolio.cjs').open(restricted,{boundRoster:true}),records=require('../server-development/sequential-store.cjs').open(pool);
 const school='synthetic-portfolio-pdf',m={id:'pdf-manager'},t={id:'pdf-teacher'},o={id:'pdf-other-teacher'},f={id:'pdf-foreign-teacher'},fm={id:'pdf-foreign-manager'},p={id:'pdf-parent'},s={id:'pdf-supervisor'};
 for(const [a,sc,role] of [[m,school,'manager'],[t,school,'teacher'],[o,school,'teacher'],[f,'other-school','teacher'],[fm,'other-school','manager'],[p,school,'parent'],[s,school,'supervisor']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[a.id,sc,role]);
 await academicTerms.save(m,{expectedAccount:m.id,reviewed:true,expectedRevision:0,academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'});
 const scope=await academicTerms.resolve(m,{academicYear:'1448',semester:1},{requireDates:true});
 await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة الاختبار',director:'مدير الاختبار',year:'١٤٤٨',staff:[{id:'raw-t',name:'معلم تجريبي'},{id:'raw-o',name:'معلم آخر'}],events:[],students:[],letters:[],meetings:[],duties:[],plans:{},archives:[],late:[],serial:1}});
 await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4),($1,$5,$6,$4)',[school,'raw-t',t.id,m.id,'raw-o',o.id]);
 const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);for(const marker of ['FIXTURE_EVIDENCE_A_PAGE_1','FIXTURE_EVIDENCE_A_PAGE_2'])source.addPage([595,842]).drawText(marker,{font,x:60,y:700,size:23});
 const pdf=Buffer.from(await source.save()),png=execFileSync('/usr/bin/python3',['-c','from PIL import Image, ImageDraw; import sys; im=Image.new("RGB",(320,180),"#cbe4d7"); d=ImageDraw.Draw(im); d.rectangle((20,20,300,160),outline="#145440",width=6); d.text((60,75),"SYNTHETIC IMAGE WITNESS",fill="#145440"); im.save(sys.stdout.buffer,format="PNG")']);
 const jpeg=execFileSync('/usr/bin/python3',['-c','from PIL import Image, ImageDraw; import sys; im=Image.new("RGB",(80,160),"red"); ImageDraw.Draw(im).rectangle((0,80,79,159),fill="blue"); exif=Image.Exif(); exif[274]=6; im.save(sys.stdout.buffer,format="JPEG",exif=exif,quality=95)']);
 const upload=async(actor,category,subcategory,title,name,mime,bytes,selected)=>teacherPortfolio.upload(actor,{id:randomUUID(),expectedAccount:actor.id,year:'2026-2027',category,subcategory,title,file:{name,type:mime,data:bytes.toString('base64')}},selected);
 const a=await upload(t,1,1,'شاهد متابعة الدوام','fixture.pdf','application/pdf',pdf,scope),b=await upload(t,2,1,'شاهد التدريب','fixture.png','image/png',png,null),c=await upload(t,2,1,'شاهد صورة هاتف','iphone.jpg','image/jpeg',jpeg,scope);
 assert.equal(catalog.length,11);assert.equal(catalog.reduce((n,g)=>n+g.length-1,0),75);
 server=serve(records,auth,null,{academicTerms,legacyStage:stage,teacherPortfolio,allowInsecureDevelopment:true});await new Promise((res,rej)=>{server.once('error',rej);server.listen(0,'127.0.0.1',res)});
 const origin='http://127.0.0.1:'+server.address().port, route='/api/signing/teacher-portfolio/pdf?year=2026-2027',req=async(actor,role,suffix='',scoped=true)=>fetch(origin+route+suffix,{headers:{Cookie:'hani_session_'+role+'='+await auth.issue(actor.id),'X-Hani-Role':role,...(scoped?{'X-Hani-Academic-Year':'1448','X-Hani-Semester':'1'}:{})}});
 const response=await req(t,'teacher');assert.equal(response.status,200,await response.clone().text().catch(()=>''));assert.match(response.headers.get('content-type'),/application\/pdf/);assert.match(response.headers.get('cache-control'),/no-store/);
 const bytes=Buffer.from(await response.arrayBuffer()),doc=await PDFDocument.load(bytes);assert.equal(doc.getPageCount(),19);
 const dir=path.join(base,'test-artifacts','portfolio-pdf');fs.mkdirSync(dir,{recursive:true});const sample=path.join(dir,'teacher-complete.pdf');fs.writeFileSync(sample,bytes);
 const text=execFileSync('pdftotext',['-layout',sample,'-'],{encoding:'utf8'});assert.match(text,/FIXTURE_EVIDENCE_A_PAGE_1/);assert.match(text,/FIXTURE_EVIDENCE_A_PAGE_2/);assert.ok(text.indexOf('FIXTURE_EVIDENCE_A_PAGE_1')<text.indexOf('FIXTURE_EVIDENCE_A_PAGE_2'));
 assert.match(execFileSync('pdfimages',['-list',sample],{encoding:'utf8'}),/\b320\s+180\b/);
 for(const [page,name] of [[1,'cover'],[4,'populated-heading']])execFileSync('pdftoppm',['-f',String(page),'-l',String(page),'-r','110','-png',sample,path.join(dir,name)]);
 execFileSync('pdftoppm',['-f','10','-l','10','-r','72','-png',sample,path.join(dir,'orientation')]);
 const oriented=fs.readdirSync(dir).find(n=>/^orientation-.*\.png$/.test(n));assert.ok(oriented);
 execFileSync('/usr/bin/python3',['-c','from PIL import Image; import sys; im=Image.open(sys.argv[1]).convert("RGB"); pts=[(x,y) for y in range(im.height) for x in range(im.width) if max(im.getpixel((x,y)))-min(im.getpixel((x,y)))>130]; xs=[x for x,y in pts]; ys=[y for x,y in pts]; assert max(xs)-min(xs)>(max(ys)-min(ys))*1.8; mid=im.height//2; left=im.getpixel((min(xs)+30,mid)); right=im.getpixel((max(xs)-30,mid)); assert left[2]>180 and left[0]<60 and right[0]>180 and right[2]<60',(path.join(dir,oriented))]);
 const manager=await req(m,'manager','&teacher='+t.id);assert.equal(manager.status,200);assert.equal((await PDFDocument.load(await manager.arrayBuffer())).getPageCount(),19);
 const empty=await req(m,'manager','&teacher='+o.id);assert.equal(empty.status,200);assert.equal((await PDFDocument.load(await empty.arrayBuffer())).getPageCount(),13);
 assert.equal((await req(m,'manager')).status,400);
 assert.equal((await req(t,'teacher','&teacher='+o.id)).status,404);
 assert.equal((await req(m,'manager','&teacher='+f.id)).status,404);
 assert.equal((await req(fm,'manager','&teacher='+t.id,false)).status,404);
 assert.equal((await req(f,'teacher','&teacher='+t.id,false)).status,404);
 assert.equal((await req(p,'parent','&teacher='+t.id,false)).status,403);
 assert.equal((await req(s,'supervisor','&teacher='+t.id,false)).status,403);
 assert.equal((await fetch(origin+route)).status,401);
 for(const [r,original] of [[a,pdf],[b,png],[c,jpeg]]){const preserved=await teacherPortfolio.file(t,r.id);assert.deepEqual(preserved.content,original);assert.equal(preserved.sha256,createHash('sha256').update(original).digest('hex'))}
 assert.equal((await teacherPortfolio.list(t,null,'2026-2027',scope)).rows.length,2);assert.equal((await teacherPortfolio.list(t,null,'2026-2027',scope)).sharedRows.length,1);
 await assert.rejects(renderPortfolio({title:'ملف الاختبار',ownerName:'معلم تجريبي',schoolName:'مدرسة الاختبار',year:'2026-2027',catalog,rows:[{category:1,subcategory:1,title:'شاهد تالف',mime:'application/pdf',content:Buffer.from('%PDF-invalid')}]}),{status:422});
 }finally{if(server)await new Promise(r=>server.close(r));await restricted?.end();await pool.end()}
});