'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),root=path.join(__dirname,'..');
const ink={version:1,strokes:[{width:.015,points:[[.1,.2],[.5,.5],[.85,.3]]}]};
const otherInk={version:1,strokes:[{width:.019,points:[[.2,.7],[.3,.3],[.9,.8]]}]};
const digest=b=>createHash('sha256').update(b).digest('hex');
const next=(day,n)=>new Date(Date.parse(day)+86400000*n).toISOString().slice(0,10);
test('actual student delegated workspace is same-session, exclusive, revocable and guardian-scoped',{timeout:300000},async()=>{
 const db=new URL(process.env.HANI_DAY_SEAL_DB);assert.equal(db.pathname,'/hani_day_seal');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),records=require('../server-development/sequential-store.cjs').open(pool,{numbering:true,requireApprovalStamp:true}),stage=require('../server-development/legacy-stage.cjs').open(pool),students=require('../server-development/student-store.cjs').open(pool,{boundRoster:true,requireApprovalStamp:true}),terms=require('../server-development/academic-terms.cjs').open(pool),identity=require('../server-development/manager-identity.cjs').open(pool);
 const adapter=require('../server-development/student-attendance-authority.cjs').open(students);let server,chrome,safari;
 try{
  for(const f of ['schema.sql','sessions.sql','account-login-name.sql','legacy-stage.sql','staff-account-binding.sql','student-schema.sql','student-period-workflow.sql','student-period-replay.sql','daily-device.sql','notification-receipts.sql','academic-terms.sql','student-day-closure.sql','manager-identity.sql','school-authority.sql','school-authority-coverage.sql','student-official-identity.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  const R=require('../server-development/school-authority-runtime.cjs'),schoolAuthority=R.open(pool,{adapters:[adapter]});await R.ready(pool,{required:false,capabilities:schoolAuthority.capabilities});
  const officialIdentity=require('../server-development/student-official-identity.cjs').open(pool);await officialIdentity.ready();
  const generation='2'.repeat(40),assets=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'1'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'954',HANI_CLEAN_GENERATION:generation,HANI_PILOT_DEPLOYED_AT:'2026-12-24T00:00:00Z'});
  server=serve(records,auth,assets,{cleanCutover:true,cleanGeneration:generation,allowInsecureDevelopment:true,academicTerms:terms,legacyStage:stage,managerIdentity:identity,studentStore:students,officialIdentity,schoolAuthority,staffLedger:require('../server-development/staff-ledger.cjs').open(pool,{boundRoster:true}),accountAdmin:require('../server-development/account-admin.cjs').open(pool),notificationInbox:require('../server-development/notification-inbox.cjs').open(pool)});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;chrome=await chromium.launch();safari=await webkit.launch();
  const today=(await pool.query("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date::text AS d")).rows[0].d;let date=today;while(new Date(date+'T12:00:00Z').getUTCDay()>4)date=next(date,-1);const weekday=new Date(date+'T12:00:00Z').getUTCDay();
  for(const [engine,opts,key,mode] of [[chrome,{viewport:{width:1180,height:820}},'desktop','acting'],[safari,{...devices['iPad Mini'],viewport:{width:1024,height:768}},'ipad','responsibility'],[safari,{...devices['iPhone 13']},'iphone','acting']]){
   const school='student-authority-'+key,m={id:school+'-manager',role:'manager',school},t={id:school+'-teacher',role:'teacher',school},p={id:school+'-parent',role:'parent',school},p2={id:school+'-other-parent',role:'parent',school},a={id:school+'-a',role:'student',school},b={id:school+'-b',role:'student',school},pass='SyntheticProof1234';
   for(const x of [m,t,p,p2,a,b]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[x.id,x.school,x.role]);if(x.role!=='student')await auth.provision(x.id,pass);}
   const termInput={expectedAccount:m.id,reviewed:true,expectedRevision:0,academicYear:'1448',semester:1,from:next(date,-20),to:next(today,25)};await terms.save(m,termInput);const scope=await terms.resolve(m,{academicYear:'1448',semester:1});
   await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار',director:'مدير الاختبار',year:'١٤٤٨',staff:[{id:'source',name:'معلم الاختبار المكلف',roles:['معلم']}],events:[],students:[],letters:[],meetings:[],duties:[]}});await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'source',t.id,m.id]);
   await students.profile(m,a.id,'طالب Alpha تجريبي',1,'A');await students.profile(m,b.id,'طالب Beta تجريبي',1,'A');await students.timetable(m,1,'A',weekday,next(date,-7),[{period:1,start:420,end:455,subject:'علوم',teacher:m.id}]);for(const [pupil,parent] of [[a,p],[b,p2]])await pool.query('INSERT INTO hani_sign_parent_links(school,student,parent,approved_by) VALUES($1,$2,$3,$4)',[school,pupil.id,parent.id,m.id]);await students.prepare(m,date,scope);
   const ctx=await engine.newContext(opts);
   try{
    await ctx.addCookies([{name:'hani_session_manager',value:await auth.issue(m.id),url:origin,httpOnly:true,sameSite:'Strict'},{name:'hani_session_teacher',value:await auth.issue(t.id),url:origin,httpOnly:true,sameSite:'Strict'},{name:'hani_session_parent',value:await auth.issue(p.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();await page.goto(origin+'/clean-v5/index.html?role=teacher');const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=87;c.height=83;const x=c.getContext('2d');x.strokeStyle='#24559a';x.lineWidth=4;x.strokeRect(5,5,77,73);return c.toDataURL('image/png').split(',')[1]});const seal=await identity.save(m,{expectedAccount:m.id,revision:0,signature:otherInk,stamp:{type:'image/png',data:png}});
    const headers=(x,g=null)=>({'X-Hani-Role':x.role,'X-Hani-Clean-Client':'1','X-Hani-Clean-Generation':generation,'X-Hani-Expected-Account':x.id,'X-Hani-Academic-Year':'1448','X-Hani-Semester':'1',...(g?{'X-Hani-Authority-Grant':g}:{})}),base=origin+'/api/signing/',prefix='authority-workspace/student-attendance/';
    const method=(x,path,b,g=null)=>b===undefined?page.request.get(base+path,{headers:headers(x,g)}):page.request.post(base+path,{headers:headers(x,g),data:b});
    async function ok(res,status=200){assert.equal(res.status(),status,await res.text());return res.json()}
    const requested={expectedAccount:m.id,mode,teacherAccount:t.id,roleLabel:'معلم',from:today,to:next(today,3),scopes:[mode==='acting'?{kind:'module',module:'student-attendance',key:'student-attendance',actions:['read','fill','issue']}:{kind:'record',module:'student-attendance',key:'day:'+date,actions:['read','fill','issue']}],reason:'اختبار التفويض',academicYear:'1448',semester:1,termRevision:scope.revision};
    const grant=(await ok(await method(m,'authority-grants',requested),201)).grant;const listed=await ok(await method(t,'my-authority'));assert.ok(listed.grants.some(g=>g.id===grant.id&&g.targets.some(x=>x.module==='student-attendance')));
    await page.goto(origin+'/clean-v5/index.html?role=teacher&view=authority-workspace&authorityMode='+mode);
    const workspaceCard=page.locator('[data-authority-scope^="student-attendance|"]');await workspaceCard.waitFor({timeout:30000});await workspaceCard.click();
    await page.getByRole('heading',{name:'سجل غياب الطلاب',exact:true}).waitFor({timeout:30000});
    await page.getByText('طالب Alpha تجريبي',{exact:true}).waitFor({timeout:30000});assert.equal(await page.getByRole('button',{name:'إغلاق كشف اليوم وحفظه',exact:true}).isVisible(),true);
    assert.equal(await page.getByRole('button',{name:'سجل أداء الطلاب',exact:true}).count(),0);
    
    const block=await method(m,'attendance/prepare',{date,expectedAccount:m.id});assert.equal(block.status(),409,await block.text());
    const unset=await method(t,prefix+'list?date='+date);assert.ok([400,403].includes(unset.status()));if(mode==='responsibility'){const out=await method(t,prefix+'list?date='+next(date,-7),undefined,grant.id);assert.equal(out.status(),403,await out.text());}
    const wrong=await method(p,prefix+'list?date='+date,undefined,grant.id);assert.equal(wrong.status(),403);
    const outside={id:school+'-outside',school:school+'-outside-school',role:'teacher'};await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)",[outside.id,outside.school,outside.role]);await auth.provision(outside.id,pass);const outToken=await auth.issue(outside.id);
    const cross=await page.request.get(base+prefix+'list?date='+date,{headers:{...headers(outside,grant.id),Authorization:'Bearer '+outToken}});assert.ok([403,409].includes(cross.status()),await cross.text());
    const list=await ok(await method(t,prefix+'list?date='+date,undefined,grant.id));assert.equal(list.length,2);
    const status=await ok(await method(t,prefix+'status?date='+date,undefined,grant.id));assert.equal(status.authoritySealRevision,seal.revision);assert.equal(status.authority.actorName,'معلم الاختبار المكلف');assert.ok(!JSON.stringify(status).includes(png)&&!JSON.stringify(status).includes(JSON.stringify(otherInk)));
    assert.equal((await method(t,'manager-identity',undefined,grant.id)).status(),403);
    const managerStatus=await ok(await method(m,'attendance/day-archive?date='+date));assert.equal(managerStatus.permissions.fill,false);assert.equal(managerStatus.permissions.issue,false);
    const row=list.find(x=>x.state.student===a.id);
    await ok(await method(t,prefix+'day',{expectedAccount:t.id,student:a.id,date,version:row.version,status:'absent'},grant.id));
    assert.equal((await method(t,prefix+'day',{expectedAccount:m.id,student:b.id,date,version:1,status:'absent'},grant.id)).status(),400);
    await ok(await method(t,prefix+'workflow',{action:'absence-evidence',expectedAccount:t.id,date,student:a.id,body:'Manual synthetic absence evidence',attachments:[]},grant.id));
    const versions=(await ok(await method(t,prefix+'list?date='+date,undefined,grant.id))).map(x=>[x.state.student,x.version]);const close={action:'close',expectedAccount:t.id,date,expectedRevision:0,versions,ink,stampRevision:seal.revision};
    assert.equal((await method(t,prefix+'archive',{...close,stamp:{type:'image/png',data:png}},grant.id)).status(),400);
    // Exercise actual delegated signing dialog in each engine; refresh exact changes via page route.
    const workspaceURL=page.url();await page.goto(workspaceURL);await page.getByRole('button',{name:'إغلاق كشف اليوم وحفظه',exact:true}).waitFor({timeout:30000});
    await page.getByRole('button',{name:'إغلاق كشف اليوم وحفظه',exact:true}).click();const dlg=page.locator('dialog.school-day-seal-dialog');await dlg.waitFor();assert.equal(await dlg.getByRole('button',{name:'استخدام توقيعي المحفوظ',exact:true}).count(),0);
    await dlg.getByRole('button',{name:'استخدام ختم المدرسة المحفوظ',exact:true}).click();const sig=dlg.locator('canvas');await sig.scrollIntoViewIfNeeded();await sig.evaluate(c=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const bounds=await sig.boundingBox();assert.ok(bounds);assert.equal(await sig.evaluate(c=>{const r=c.getBoundingClientRect();return document.elementFromPoint(r.left+r.width*.4,r.top+r.height*.4)===c;}),true,'signature pad must be visible to pointer after scrolling');await page.mouse.move(bounds.x+bounds.width*.2,bounds.y+bounds.height*.3);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width*.45,bounds.y+bounds.height*.65,{steps:5});await page.mouse.move(bounds.x+bounds.width*.8,bounds.y+bounds.height*.3,{steps:5});await page.mouse.up();
    const closeBtn=dlg.getByRole('button',{name:'توقيع وختم وحفظ الكشف',exact:true});await closeBtn.waitFor();await page.waitForFunction(()=>{const d=document.querySelector('dialog.school-day-seal-dialog');return [...(d?.querySelectorAll('button')||[])].some(b=>b.textContent==='توقيع وختم وحفظ الكشف'&&!b.disabled)},{},{timeout:8000});assert.equal(await closeBtn.isEnabled(),true);
    const posted=page.waitForResponse(x=>x.url().endsWith(prefix+'archive')&&x.request().method()==='POST');await closeBtn.click();const closeResp=await posted;assert.equal(closeResp.status(),200,await closeResp.text());await page.getByText('الكشف مغلق ومعتمد',{exact:true}).waitFor({timeout:30000});
    const snap=(await pool.query('SELECT snapshot,pdf,byte_digest,closed_by FROM hani_student_day_archive WHERE school=$1 AND day=$2 AND revision=1',[school,date])).rows[0];assert.equal(snap.closed_by,t.id);assert.equal(snap.snapshot.directorProof.authority.actorAccount,t.id);assert.equal(snap.snapshot.directorProof.authority.mode,mode);assert.equal(snap.snapshot.directorProof.authority.action,'issue');assert.equal(snap.snapshot.directorProof.authority.school,school);assert.equal(snap.snapshot.directorProof.authority.target.key,'day:'+date);assert.equal(snap.snapshot.directorProof.seal.account,m.id);assert.ok(snap.snapshot.directorProof.ink?.strokes?.length);assert.equal(snap.byte_digest,digest(snap.pdf));assert.notDeepEqual(snap.snapshot.directorProof.ink,otherInk);const html=require('../server-development/v5-student-register-pdf.cjs').registerHtml({school:snap.snapshot.school,from:date,to:date,students:snap.snapshot.students,evidence:[],closedRevision:1,directorProof:snap.snapshot.directorProof});assert.ok(html.includes('معلم الاختبار المكلف'));assert.equal(html.includes('عنه معلم'),mode==='acting');assert.equal(html.includes('المسؤول المكلّف بالسجل'),mode==='responsibility');assert.match(execFileSync('pdfimages',['-list','-'],{input:snap.pdf,encoding:'utf8'}),/\bimage\s+87\s+83\s/);
    assert.equal((await pool.query("SELECT actor FROM hani_student_audit WHERE school=$1 AND student=$2 AND action LIKE 'delegated:%' ORDER BY id DESC LIMIT 1",[school,a.id])).rows[0].actor,t.id);
    const pdf=await method(t,prefix+'archive.pdf?date='+date+'&revision=1',undefined,grant.id);assert.equal(pdf.status(),200,await pdf.text());assert.equal(digest(await pdf.body()),snap.byte_digest);await page.getByRole('button',{name:'فتح الكشف الرسمي',exact:true}).click();await page.locator('dialog[open]').waitFor({timeout:30000});assert.equal(await page.getByRole('button',{name:'حفظ الملف',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'طباعة',exact:true}).count(),0);
    await assert.rejects(students.parentDayPdf(p,date,a.id),e=>e.status===404||e.status===409);await ok(await method(t,prefix+'archive',{action:'send',date,expectedAccount:t.id,expectedRevision:1,student:a.id},grant.id));
    const one=await students.parentDayPdf(p,date,a.id),txt=execFileSync('pdftotext',['-','-'],{input:one,encoding:'utf8'});assert.ok(txt.includes('Alpha')&&!txt.includes('Beta'));await assert.rejects(students.parentDayPdf(p2,date,a.id),e=>[403,404,409].includes(e.status));
    const parentBefore=await ok(await method(p,'attendance/parent-day?date='+date));assert.equal(parentBefore.find(x=>x.student===a.id).dailyRelease.revision,1);
    const parentInboxBefore=await ok(await method(p,'notification-timeline'));assert.ok(parentInboxBefore.items.some(x=>x.kind==='daily-absence'));
    await ok(await method(m,'authority-grants/'+grant.id+'/revoke',{expectedAccount:m.id,revision:grant.revision}));
    assert.equal((await method(t,prefix+'list?date='+date,undefined,grant.id)).status(),403);
    assert.equal((await method(t,prefix+'archive',{action:'reopen',expectedAccount:t.id,date,expectedRevision:1},grant.id)).status(),403);
    const expired=require('node:crypto').randomUUID();await pool.query("INSERT INTO hani_school_authority_grants(id,school,issuer,grantee,role_label,mode,academic_year,semester,term_revision,from_day,to_day,scopes,reason) SELECT $1,school,issuer,grantee,role_label,mode,academic_year,semester,term_revision,$2,$2,scopes,'expired fixture' FROM hani_school_authority_grants WHERE id=$3",[expired,next(today,-1),grant.id]);
    assert.equal((await method(t,prefix+'list?date='+date,undefined,expired)).status(),403);
    await ok(await method(p,'attendance/absence-seen',{student:a.id,date}));
    await ok(await method(p,'attendance/absence-reply',{student:a.id,date,body:'Synthetic parent absence reason',attachments:[]}));
    await ok(await method(m,'attendance/absence-decision',{student:a.id,date,parent:p.id,decision:'approved',reason:''}));
    const activeHistory=await ok(await method(m,'attendance/period-workflow/history?student='+a.id+'&from='+date+'&to='+date));
    assert.ok(activeHistory.days[0].evidence.some(x=>x.kind==='absence-evidence'));
    assert.ok(activeHistory.days[0].parentEvidence.some(x=>x.body==='Synthetic parent absence reason'));

    // Deterministic interleaving: the parent reads the still-closed revision,
    // then a genuine concurrent manager HTTP reopen commits before the PDF row read.
    let raceReopened=false;
    const racedStore=require('../server-development/student-store.cjs').open({connect:async()=>{const raw=await pool.connect();return {release:()=>raw.release(),query:async(sql,args)=>{const result=await raw.query(sql,args);if(!raceReopened&&typeof sql==='string'&&sql.startsWith('SELECT revision,closed_at,reopened_at FROM hani_student_day_archive')){raceReopened=true;await ok(await method(m,'attendance/day-archive',{action:'reopen',expectedAccount:m.id,date,expectedRevision:1}));}return result;}};}},{boundRoster:true,requireApprovalStamp:true});
    await assert.rejects(racedStore.parentDayPdf(p,date,a.id),e=>e.status===404);
    assert.equal(raceReopened,true);
    assert.equal(digest(await students.dayArchivePdf(m,date,1,scope)),snap.byte_digest);
    assert.equal(await students.dayArchivePdf(m,date,null,scope),null);
    const beforeHttp=await ok(await method(p,'attendance/parent-day?date='+date));assert.equal(beforeHttp.find(x=>x.student===a.id).dailyRelease,null);
    assert.equal((await method(p,'attendance/parent-daily.pdf?date='+date+'&student='+a.id+'&expectedAccount='+p.id)).status(),404);
    const inbox=await ok(await method(p,'notification-timeline'));assert.equal(inbox.items.some(x=>x.kind==='daily-absence'),false);
    const reopenedParent=(await students.parentDay(p,date)).find(x=>x.student===a.id);assert.equal(reopenedParent.dailyRelease,null);assert.equal(reopenedParent.dayDecision,null);assert.ok(reopenedParent.slots.every(x=>x.status==='unrecorded'));assert.equal(reopenedParent.events.some(x=>x.kind==='daily-absence'),false);
    assert.equal((await students.parentAlerts(p,date,date)).some(x=>x.kind==='daily-absence'),false);
    assert.equal((await students.events(p,a.id,date)).some(x=>x.kind==='daily-absence'),false);
    assert.equal((await students.read(p,a.id,date)).state.dailyRelease,undefined);
    await assert.rejects(students.parentDayPdf(p,date,a.id),e=>e.status===404);
    await assert.rejects(students.absenceSeen(p,a.id,date),e=>e.status===404);
    assert.equal((await require('../server-development/notification-inbox.cjs').open(pool).list(p)).items.some(x=>x.kind==='daily-absence'),false);
    const currentStudent=await students.read(m,a.id,date);
    await ok(await method(m,'attendance/'+a.id+'/'+date+'/day',{version:currentStudent.version,status:'present'}));
    const correctedHistory=await ok(await method(m,'attendance/period-workflow/history?student='+a.id+'&from='+date+'&to='+date));
    assert.equal(correctedHistory.days[0].evidence.some(x=>x.kind==='absence-evidence'),false);
    assert.equal(correctedHistory.days[0].parentEvidence.length,0);
    assert.equal(correctedHistory.days[0].slots.every(x=>x.status==='present'),true);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_student_period_work WHERE school=$1 AND student=$2 AND day=$3 AND kind='absence-evidence'",[school,a.id,date])).rows[0].n,1);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_absence_replies WHERE school=$1 AND student=$2 AND day=$3 AND status='approved'",[school,a.id,date])).rows[0].n,1);
    assert.equal(digest(await students.dayArchivePdf(m,date,1,scope)),snap.byte_digest);

    // Real application roster routes: create, edit and deactivate each return to the list.
    await page.goto(origin+'/clean-v5/index.html?role=manager&view=students');
    await page.getByRole('button',{name:'إضافة طالب',exact:true}).click();
    await page.getByLabel('الاسم',{exact:true}).fill('Student Draft '+key);
    await page.getByLabel('الشعبة',{exact:true}).fill('A');
    const unexpected=[];const answerDialog=d=>{unexpected.push(d.message());void d.accept();};page.on('dialog',answerDialog);
    await page.getByRole('button',{name:'حفظ الطالب',exact:true}).click();
    await page.getByRole('heading',{name:'الطلاب وأولياء أمورهم',exact:true}).waitFor();
    await page.getByRole('button',{name:new RegExp('Student Draft '+key)}).click();
    await page.getByLabel('الاسم',{exact:true}).fill('Student Edited '+key);
    await page.getByRole('button',{name:'حفظ الطالب',exact:true}).click();
    await page.getByRole('heading',{name:'الطلاب وأولياء أمورهم',exact:true}).waitFor();
    assert.equal(unexpected.length,0,'saving must not prompt an unrelated abandon confirmation');
    await page.getByRole('button',{name:new RegExp('Student Edited '+key)}).click();
    await page.getByLabel('اسم المستخدم',{exact:true}).fill('parent-roster-'+key);
    await page.getByLabel('كلمة المرور',{exact:true}).fill('SyntheticParent1234');
    await page.getByRole('button',{name:'إنشاء حساب ولي الأمر',exact:true}).click();
    await page.getByRole('heading',{name:'الطلاب وأولياء أمورهم',exact:true}).waitFor();
    await page.getByRole('button',{name:new RegExp('Student Edited '+key)}).click();
    await page.getByLabel('اسم المستخدم',{exact:true}).fill('parent-roster-new-'+key);
    await page.getByRole('button',{name:'تغيير اسم المستخدم',exact:true}).click();
    await page.getByRole('heading',{name:'الطلاب وأولياء أمورهم',exact:true}).waitFor();
    await page.getByRole('button',{name:new RegExp('Student Edited '+key)}).click();
    await page.getByLabel('رقم الهوية (اختياري)',{exact:true}).fill('1000000000');
    await page.getByRole('button',{name:'حفظ الهوية',exact:true}).click();
    await page.getByRole('heading',{name:'الطلاب وأولياء أمورهم',exact:true}).waitFor();
    assert.equal(unexpected.length,0,'parent account and identity saves require no abandon prompt');
    await page.getByRole('button',{name:new RegExp('Student Edited '+key)}).click();
    await page.getByText('مسجلة — لا تُعرض هنا',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('رقم الهوية الجديد (للاستبدال فقط)',{exact:true}).inputValue(),'');
    await page.getByRole('button',{name:'إزالة الطالب من القائمة النشطة',exact:true}).click();
    await page.getByRole('heading',{name:'الطلاب وأولياء أمورهم',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:new RegExp('Student Edited '+key)}).count(),0);
    assert.equal(unexpected.length,1,'deactivation asks only the intended confirmation');page.off('dialog',answerDialog);
    console.log('HANI_STUDENT_AUTHORITY_HTTP_PASS',key,mode);
   }finally{await ctx.close();}
  }
 }finally{await chrome?.close();await safari?.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
