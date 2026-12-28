'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{randomUUID,createHash}=require('node:crypto'),{chromium}=require('playwright');
const base=path.join(__dirname,'..'),{serve,sessions}=require('../server-development/sequential-http.cjs');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlS4AAAAASUVORK5CYII=','base64'),h=b=>createHash('sha256').update(b).digest('hex');
test('Clean V5 opt-in second term manager approval and scoped portfolio; annual review, history and role fence',{timeout:180000},async()=>{
 const dsn=new URL(process.env.HANI_SECOND_TERM_PILOT_DB);assert.equal(dsn.pathname,'/hani_second_term_pilot');assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.username,'hani_test');
 const pool=new Pool({connectionString:dsn.href}),contexts=[];let server,offServer,browser;
 try{
 for(const name of ['schema','sessions','account-login-name','student-schema','manager-identity','legacy-stage','staff-account-binding','teacher-portfolio','director-portfolio','academic-terms'])await pool.query(fs.readFileSync(path.join(base,'server-development',name+'.sql'),'utf8'));
 const m={id:'second-manager',role:'manager',school:'second-pilot'},t={id:'second-teacher',role:'teacher',school:m.school},other={id:'second-other-teacher',role:'teacher',school:m.school},p={id:'second-parent',role:'parent',school:m.school},s={id:'second-supervisor',role:'supervisor',school:m.school},foreign={id:'second-foreign',role:'teacher',school:'foreign-second'};
 for(const a of [m,t,other,p,s,foreign])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[a.id,a.school,a.role]);
 const terms=require('../server-development/academic-terms.cjs').open(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),teacher=require('../server-development/teacher-portfolio.cjs').open(pool,{boundRoster:true}),director=require('../server-development/director-portfolio.cjs').open(pool,{boundRoster:true}),auth=sessions(pool),store=require('../server-development/sequential-store.cjs').open(pool);
 await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار الفصلين',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'fixture-t',name:'معلم تجريبي'},{id:'fixture-other',name:'معلم خاص آخر'}],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
 await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4),($1,$5,$6,$4)',[m.school,'fixture-t',t.id,m.id,'fixture-other',other.id]);
 const config=(semester,from,to,expectedRevision=0,a=m)=>({expectedAccount:a.id,academicYear:'1448',semester,from,to,expectedRevision,reviewed:true});
 const first=await terms.save(m,config(1,'2026-08-23','2027-01-06'));const old=await store.create(m,'first-preserved','First term record',[{id:'manager',role:'manager',account:m.id}],null,null,undefined,first);
 const stageBefore=await stage.read(m);
 const oldRecord=(await pool.query("SELECT version,state FROM hani_sign_records WHERE id='first-preserved'")).rows[0];
 const generation='2'.repeat(40),assets=require('../server-development/start.cjs').cleanPublicAssets(base,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'564',HANI_CLEAN_GENERATION:generation,HANI_PILOT_DEPLOYED_AT:'2026-12-28T00:00:00Z'});
 const options={cleanCutover:true,cleanGeneration:generation,academicTerms:terms,legacyStage:stage,teacherPortfolio:teacher,directorPortfolio:director,allowInsecureDevelopment:true,accountAdmin:require('../server-development/account-admin.cjs').open(pool)};
 const launchServer=async opts=>{const srv=serve(store,auth,assets,opts);await new Promise((r,j)=>{srv.once('error',j);srv.listen(0,'127.0.0.1',r)});return srv};
 server=await launchServer({...options,secondTermPortfolio:true});offServer=await launchServer(options);
 const origin='http://127.0.0.1:'+server.address().port,offOrigin='http://127.0.0.1:'+offServer.address().port;
 const tokens=new Map();for(const a of [m,t,other,p,s,foreign])tokens.set(a.id,await auth.issue(a.id));
 const call=async(a,url,method='GET',data,extra={},where=origin)=>fetch(where+'/api/signing/'+url,{method,headers:{Authorization:'Bearer '+tokens.get(a.id),'X-Hani-Role':a.role,'X-Hani-Clean-Client':'1','X-Hani-Clean-Generation':generation,...(data?{'Content-Type':'application/json'}:{}),...extra},...(data?{body:JSON.stringify(data)}:{})});
 const scoped=(n)=>({academicYear:'1448',semester:String(n)}),q=(n,extra={})=>new URLSearchParams({...scoped(n),...extra}).toString();
 const make=(a,title,sub=1)=>({id:randomUUID(),expectedAccount:a.id,year:'2026-2027',category:1,subcategory:sub,title,file:{name:'synthetic-only.png',type:'image/png',data:PNG.toString('base64')}});
 const expect=async(r,status)=>{assert.equal(r.status,status,(await r.clone().text()).slice(0,500));return r};
 assert.equal((await (await call(m,'academic-terms','GET',undefined,{},offOrigin)).json()).secondTermPortfolio,undefined);
 await expect(await call(m,'academic-terms','POST',config(2,'2027-01-10','2027-06-24'),{},offOrigin),409);
 await expect(await call(t,'teacher-portfolio?'+q(2,{year:'2026-2027'}),'GET'),409);
 await expect(await call(t,'teacher-portfolio?'+q(2),'POST',make(t,'Rejected premature evidence')),409);
 await expect(await call(t,'academic-terms','POST',config(2,'2027-01-10','2027-06-24',0,t)),403);
 await expect(await call(m,'academic-terms','POST',config(2,'2026-08-01','2026-08-20')),409);
 await expect(await call(m,'academic-terms','POST',config(2,'2027-01-03','2027-06-24')),409);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const open=async a=>{const c=await browser.newContext({viewport:{width:1280,height:800}});contexts.push(c);await c.addCookies([{name:'hani_session_'+a.role,value:tokens.get(a.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await c.newPage();page.on('pageerror',e=>console.error('PAGE_ERROR',e.message));await page.clock.setFixedTime(new Date('2026-12-28T12:00:00+03:00'));await page.goto(origin+'/clean-v5/index.html?role='+a.role);await page.locator('[data-view=home]').waitFor();return page};
 const mp=await open(m),tp=await open(t);
 async function settings(){await mp.getByRole('button',{name:'الإعدادات',exact:true}).click();await mp.getByRole('button',{name:/الفترات الدراسية/}).click();await mp.getByRole('combobox',{name:'الفصل الدراسي المراد اعتماده'}).selectOption('2');}
 async function pick(label,date){await mp.getByRole('button',{name:label+' — اختيار التاريخ الهجري'}).click();const cal=mp.locator('dialog.school-hijri-calendar[open]'),target=cal.locator('[data-date="'+date+'"]');await cal.waitFor();for(let i=0;i<8&&!await target.count();i++)await cal.getByRole('button',{name:'الشهر التالي'}).click();await target.click();await cal.waitFor({state:'detached'});}
 await settings();
 assert.equal(await mp.getByRole('button',{name:'بداية الفصل — اختيار التاريخ الهجري'}).getAttribute('data-date'),'');
 assert.equal(await mp.getByRole('button',{name:'نهاية الفصل — اختيار التاريخ الهجري'}).getAttribute('data-date'),'');
 await pick('بداية الفصل','2027-01-10');await pick('نهاية الفصل','2027-06-24');
 mp.once('dialog',d=>d.accept());await mp.getByRole('button',{name:'اعتماد الفصل الدراسي الثاني',exact:true}).click();await mp.getByRole('button',{name:/الفترات الدراسية/}).waitFor();
 let scopes=(await terms.list(m)).terms;assert.deepEqual(scopes.map(x=>[x.semester,x.from,x.to,x.revision]),[[1,first.from,first.to,first.revision],[2,'2027-01-10','2027-06-24',1]]);
 assert.equal((await stage.read(m)).revision,stageBefore.revision);
 // A later date edit is a normal reviewed revision, not a global term switch.
 await mp.getByRole('button',{name:/الفترات الدراسية/}).click();await mp.getByRole('combobox',{name:'الفصل الدراسي المراد اعتماده'}).selectOption('2');
 await pick('نهاية الفصل','2027-06-23');mp.once('dialog',d=>d.accept());await mp.getByRole('button',{name:'اعتماد الفصل الدراسي الثاني',exact:true}).click();await mp.getByRole('button',{name:/الفترات الدراسية/}).waitFor();
 scopes=(await terms.list(m)).terms;assert.deepEqual(scopes.map(x=>[x.semester,x.from,x.to,x.revision]),[[1,first.from,first.to,first.revision],[2,'2027-01-10','2027-06-23',2]]);
 await expect(await call(m,'academic-terms','POST',config(2,'2027-01-10','2027-06-22',1)),409);
 assert.deepEqual((await pool.query("SELECT version,state FROM hani_sign_records WHERE id='first-preserved'")).rows[0],oldRecord);
 await mp.getByRole('button',{name:'⌂ الرئيسية',exact:true}).click();assert.match(await mp.locator('[data-view=home]').innerText(),/الفصل الدراسي الأول/);
 await tp.getByRole('button',{name:/ملف الإنجاز الشواهد/}).click();
 const selector=tp.getByRole('combobox',{name:'فصل ملف الإنجاز'});await selector.waitFor();assert.equal(await selector.inputValue(),'1');
 async function upload(page,title){
  await page.getByRole('button',{name:'إضافة شاهد',exact:true}).click();
  const cat=page.locator('details[data-category="1"]');await cat.locator('summary').click();await cat.locator('[data-subcategory="1"] button.portfolio-add').click();
  const upload=page.locator('dialog.portfolio-upload[open]');await upload.getByRole('textbox',{name:'عنوان الشاهد'}).fill(title);await upload.locator('input[type=file]').setInputFiles({name:'synthetic-only.png',mimeType:'image/png',buffer:PNG});await upload.getByRole('button',{name:'رفع الشاهد'}).click();await upload.waitFor({state:'detached'});await page.getByRole('button',{name:'الرجوع لملف الإنجاز'}).click();
 }
 await upload(tp,'اختبار وهمي الفصل الأول ١٢٣٤٥٦٧٨٩٠');
 await selector.selectOption('2');await tp.getByText('أنت في ملف إنجاز الفصل الثاني فقط.',{exact:false}).waitFor();
 await upload(tp,'اختبار وهمي الفصل الثاني');
 await selector.waitFor();assert.equal(await selector.inputValue(),'2');
 const t1=await (await expect(await call(t,'teacher-portfolio?'+q(1,{year:'2026-2027'})),200)).json(),t2=await (await expect(await call(t,'teacher-portfolio?'+q(2,{year:'2026-2027'})),200)).json();
 assert.equal(t1.rows.length,1);assert.equal(t2.rows.length,1);assert.equal(t1.rows[0].academicScope.semester,1);assert.equal(t2.rows[0].academicScope.semester,2);assert.equal(t1.rows[0].sha256,t2.rows[0].sha256);assert.notEqual(t1.rows[0].id,t2.rows[0].id);
 await expect(await call(t,'teacher-portfolio/files/'+t1.rows[0].id+'?'+q(2,{year:'2026-2027'})),404);await expect(await call(t,'teacher-portfolio/files/'+t2.rows[0].id+'?'+q(2,{year:'2026-2027'})),200);await expect(await call(other,'teacher-portfolio/files/'+t2.rows[0].id+'?'+q(2,{year:'2026-2027'})),404);
 await expect(await call(t,'teacher-portfolio?'+q(2,{year:'2027-2028'})),409);await expect(await call(t,'teacher-portfolio?'+q(2),'POST',{...make(t,'wrong year'),year:'2027-2028'}),409);
 await expect(await call(t,'teacher-portfolio?'+q(2,{year:'2026-2027',teacher:other.id})),404);await expect(await call(foreign,'teacher-portfolio?'+q(2,{year:'2026-2027'})),409);
 for(const actor of [p,s])await expect(await call(actor,'teacher-portfolio?'+q(2,{year:'2026-2027'})),403);
 await expect(await call(t,'teacher-portfolio?'+q(2,{year:'2026-2027'}),'GET',undefined,{'X-Hani-Academic-Year':'1448','X-Hani-Semester':'1'}),409);
 await expect(await call(m,'records?'+q(2)),409);await expect(await call(m,'records?'+q(2),'POST',{id:'forbidden-new-record',body:'No',slots:[]}),409);
 await expect(await call(m,'records/first-preserved?'+q(1)),200);
 await tp.locator('[data-portfolio-action=annual-review]').click();const review=tp.locator('dialog[data-annual-review][open]');await review.getByText('تم اعتماد نطاق الفصلين.',{exact:false}).waitFor();
 assert.match(await review.innerText(),/١ شاهدًا فريدًا، ١ نسخة متطابقة/);assert.equal(await review.locator('input[type=checkbox]').count(),1);assert.ok(!(await review.innerText()).includes('١٢٣٤٥٦٧٨٩٠'));
 await review.getByRole('button',{name:'معاينة الاختيار'}).click();await review.getByRole('heading',{name:'معاينة الاختيار — ليست إصدارًا رسميًا'}).waitFor();assert.match(await review.innerText(),/الفصل الأول · الفصل الثاني/);assert.equal(await review.locator('a,iframe,img,input[type=file]').count(),0);await review.getByRole('button',{name:'إغلاق'}).click();
 // Semester-specific PDF preview through the authenticated entry, not an annual issue.
 await tp.getByRole('button',{name:'عرض ملف الإنجاز الكامل',exact:true}).click();await tp.getByText(/عدد الصفحات:/).waitFor({timeout:90000});assert.ok(await tp.locator('[data-pdf-page]').count()>0);
 const pdf=await expect(await call(t,'teacher-portfolio/pdf?'+q(2,{year:'2026-2027',teacher:t.id})),200);assert.match(pdf.headers.get('content-type'),/application\/pdf/);const bytes=Buffer.from(await pdf.arrayBuffer());assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
 await mp.getByRole('button',{name:/ملفات أخرى/}).click();await mp.getByRole('button',{name:/ملف الإنجاز/}).first().click();
 const managerTerm=mp.getByRole('combobox',{name:'فصل ملف الإنجاز'});await managerTerm.waitFor();assert.equal(await managerTerm.inputValue(),'1');
 await managerTerm.selectOption('2');await mp.getByText('أنت في ملف إنجاز الفصل الثاني فقط.',{exact:false}).waitFor();await upload(mp,'شاهد المدير الوهمي للفصل الثاني');
 assert.equal(await managerTerm.inputValue(),'2');
 const directorRows=await (await expect(await call(m,'director-portfolio?'+q(2,{year:'2026-2027'})),200)).json();assert.equal(directorRows.rows.filter(r=>!r.automatic).length,1);const directorEvidence=directorRows.rows.find(r=>!r.automatic);
 await expect(await call(m,'director-portfolio/files/'+directorEvidence.id+'?'+q(2,{year:'2026-2027'})),200);
 await expect(await call(m,'director-portfolio/files/'+directorEvidence.id+'?'+q(1,{year:'2026-2027'})),404);
 await expect(await call(t,'director-portfolio?'+q(2,{year:'2026-2027'})),403);
 const dr=await (await expect(await call(m,'annual-portfolio?'+q(1)),200)).json();assert.equal(dr.counts.unique,1);assert.deepEqual(dr.evidence[0].provenance,[2]);assert.ok(!JSON.stringify(dr).includes('اختبار وهمي الفصل'));
 await mp.locator('[data-portfolio-action=annual-review]').click();const directorReview=mp.locator('dialog[data-annual-review][open]');await directorReview.getByText('تم اعتماد نطاق الفصلين.',{exact:false}).waitFor();assert.equal(await directorReview.locator('input[type=checkbox]').count(),1);await directorReview.getByRole('button',{name:'معاينة الاختيار'}).click();await directorReview.getByRole('heading',{name:'معاينة الاختيار — ليست إصدارًا رسميًا'}).waitFor();assert.ok((await directorReview.innerText()).includes('شاهد المدير الوهمي للفصل الثاني'));await directorReview.getByRole('button',{name:'إغلاق'}).click();
 await mp.getByRole('button',{name:'عرض ملف الإنجاز الكامل',exact:true}).click();await mp.getByText(/عدد الصفحات:/).waitFor({timeout:90000});assert.ok(await mp.locator('[data-pdf-page]').count()>0);
 const annual=await (await expect(await call(t,'annual-portfolio?'+q(1)),200)).json();assert.equal(annual.bothReviewed,true);assert.deepEqual(annual.evidence[0].provenance,[1,2]);assert.equal(annual.officialIssuance,false);assert.equal(annual.attachmentPreview,false);assert.equal(annual.counts.duplicates,1);assert.equal(annual.counts.unique,1);assert.ok(!JSON.stringify(annual).includes(t1.rows[0].id));assert.ok(!JSON.stringify(annual).includes('١٢٣٤٥٦٧٨٩٠'));
 assert.deepEqual((await pool.query("SELECT version,state FROM hani_sign_records WHERE id='first-preserved'")).rows[0],oldRecord);assert.equal((await stage.read(m)).revision,stageBefore.revision);
 console.log('SECOND_TERM_PILOT_REAL_CHROMIUM_PG_PASS',JSON.stringify({scopes:scopes.map(x=>[x.semester,x.from,x.to,x.revision]),portfolio:{first:t1.rows.length,second:t2.rows.length,pdfBytes:bytes.length,digest:h(bytes),annual:annual.counts,director:dr.counts},roleFence:true,firstPreserved:true,globalTermUnchanged:true}));
 }finally{for(const c of contexts)await c.close();if(browser)await browser.close();for(const srv of [server,offServer])if(srv)await new Promise(r=>srv.close(r));await pool.end();}
});
