'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{randomUUID,createHash}=require('node:crypto'),{PDFDocument}=require('pdf-lib');
const root=path.join(__dirname,'..'),clean=require('../server-development/clean-documents.cjs'),policy=require('../server-development/sequential-policy.cjs');
const ink={version:1,strokes:[{width:.014,points:[[.12,.15],[.45,.55],[.88,.2]]}]},hash=x=>createHash('sha256').update(x).digest('hex');
test('current weekly aggregate and portfolio use exact canonical row versions; approved originals remain immutable',{timeout:120000},async()=>{
 const dsn=new URL(process.env.HANI_CLEAN_DOC_DB);assert.equal(dsn.pathname,'/hani_weekly_source');assert.ok(['127.0.0.1','localhost'].includes(dsn.hostname)||process.env.GITHUB_ACTIONS==='true'&&dsn.hostname==='postgres');
 const pool=new Pool({connectionString:dsn.href}),school='weekly-single-source-fixture',m={id:'weekly-source-owner',school,role:'manager'},t={id:'weekly-source-teacher',school,role:'teacher'},student='weekly-source-student';
 try{
 for(const n of ['schema','sessions','student-schema','legacy-stage','staff-account-binding','daily-device','academic-terms','manager-identity','director-portfolio'])await pool.query(fs.readFileSync(path.join(root,'server-development',n+'.sql'),'utf8'));
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$4,'manager'),($2,$4,'teacher'),($3,$4,'student')",[m.id,t.id,student,school]);
 const auth=require('../server-development/sequential-http.cjs').sessions(pool),store=require('../server-development/sequential-store.cjs').open(pool,{numbering:true}),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),terms=require('../server-development/academic-terms.cjs').open(pool);
 await auth.provision(t.id,'FixtureTeacher-Weekly123');await terms.save(m,{academicYear:'1448',semester:1,from:'2026-08-01',to:'2027-01-31',expectedAccount:m.id,expectedRevision:0,reviewed:true});
 await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'weekly-source-staff',name:'معلم تجريبي',roles:['معلم']}],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
 await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'weekly-source-staff',t.id,m.id]);
 await pool.query('INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES($1,$2,$3,1,$4)',[school,student,'طالب اختبار','أ']);
 await pool.query('INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,1,$2,1,$3,$4::jsonb,$5)',[school,'أ','2026-08-01',JSON.stringify([{period:1,subject:'علوم',teacher:'weekly-source-staff',start:'07:00',end:'07:45'}]),m.id]);
 const scope=await terms.resolve(m,{academicYear:'1448',semester:1}),portfolio=require('../server-development/director-portfolio.cjs').open(pool,{boundRoster:true});
 const fields={date:'2026-12-24',teacher:t.id,student,subject:'علوم',homeworkCount:3,checks:[true,true,false,true,true],notes:'متابعة تجريبية'};
 const sign=async(a,r,slot)=>store.change(a,r.id,r.version,'sign',{slot,ink,method:'remote',size:1},scope),active=async()=> (await clean.weeklyRows(pool,m,{teacher:t.id,scope})).rows,listed=async()=> (await portfolio.list(m,'2026-2027',scope)).rows;
 let r=await store.cleanCreate(m,{expectedAccount:m.id,requestId:randomUUID(),kind:'weekly',fields},scope);
 r=await store.cleanPublish(m,r.id,{expectedAccount:m.id,version:r.version},scope);r=await sign(t,r,'teacher-1');assert.ok(policy.verify(r));const oldRow=r,oldRowPDF=await store.pdf(m,r.id,r.version);
 let footer=await store.cleanWeeklyFooter(m,{expectedAccount:m.id,requestId:randomUUID(),teacher:t.id},scope);footer=await sign(m,footer,'manager');const original=await store.pdf(m,footer.id,footer.version);assert.ok(policy.verify(footer));assert.equal((await PDFDocument.load(original)).getPageCount(),1);
 assert.ok((await listed()).some(x=>x.sha256===hash(original)));assert.deepEqual((await active()).map(x=>[x.id,x.version]),[[r.id,r.version]]);
 r=await store.cleanModify(m,r.id,{expectedAccount:m.id,version:r.version,action:'edit',reason:'تصحيح متابعة تجريبية',requestId:randomUUID(),fields:{...fields,notes:'متابعة مصححة'}},scope);
 assert.ok(!(await listed()).some(x=>x.sha256===hash(original)));assert.deepEqual(await store.pdf(m,footer.id,footer.version),original);assert.deepEqual(await store.pdf(m,oldRow.id,oldRow.version),oldRowPDF);
 if(!r.cleanDocument.published)r=await store.cleanPublish(m,r.id,{expectedAccount:m.id,version:r.version},scope);
 r=await sign(t,r,'teacher-1');const revisedPDF=await store.pdf(m,r.id,r.version);assert.ok((await listed()).some(x=>x.sha256===hash(revisedPDF)));
 let current=await store.cleanWeeklyFooter(m,{expectedAccount:m.id,requestId:randomUUID(),teacher:t.id},scope);current=await sign(m,current,'manager');const currentPDF=await store.pdf(m,current.id,current.version);assert.ok((await listed()).some(x=>x.sha256===hash(currentPDF)));
 const canceled=await store.cleanModify(m,r.id,{expectedAccount:m.id,version:r.version,action:'cancel',reason:'إلغاء تجريبي'},scope);assert.ok(canceled.cancelled);
 assert.equal((await active()).length,0);assert.ok(!(await listed()).some(x=>[hash(original),hash(currentPDF),hash(revisedPDF)].includes(x.sha256)));assert.deepEqual(await store.pdf(m,current.id,current.version),currentPDF);assert.deepEqual(await store.pdf(m,footer.id,footer.version),original);assert.deepEqual(await store.pdf(m,r.id,r.version),revisedPDF);
 console.log('HANI_WEEKLY_SINGLE_SOURCE_REISSUE_CANCEL_CURRENT_AGGREGATE_PORTFOLIO_AND_IMMUTABLE_PDF_PASS');
 }finally{await pool.end();}
});
