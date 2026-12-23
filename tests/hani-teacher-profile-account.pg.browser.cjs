'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs'),accountOpen=require('../server-development/account-admin.cjs').open;
test('actual owner teacher profile controls exact account, revokes sessions and retires referenced same-name teacher and preserves approved history across devices',{timeout:120000},async()=>{
 const url=new URL(process.env.HANI_TEACHER_ACCOUNT_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_teacher_account');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server,runtime;const browsers=[];
 try{
 for(const name of ['schema','sessions','student-schema','legacy-stage','migrations/project-owner-grant','account-login-name','account-recovery','account-recovery-rate','staff-account-binding','daily-device','student-period-workflow','student-period-replay','school-notices','teacher-portfolio','supervisor-reviews'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',name+'.sql'),'utf8'));
 for(const name of ['hodoor-schema','staff-evidence-schema'])await pool.query(fs.readFileSync(path.join(__dirname,'../drafts/staff-reconciliation',name+'.sql'),'utf8'));
 assert.equal((await pool.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='public'")).rows[0].n,38);
 // Run the application with an actual non-superuser. Mirror the deployed
 // append-only staff-binding grants; fixture administration uses the owner pool.
 await pool.query("CREATE ROLE hani_runtime_fixture LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'synthetic_role_fixture'");
 await pool.query("GRANT USAGE ON SCHEMA public TO hani_runtime_fixture; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hani_runtime_fixture; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hani_runtime_fixture; REVOKE UPDATE, DELETE ON hani_staff_account_bindings FROM hani_runtime_fixture");
 const runtimeUrl=new URL(url.href);runtimeUrl.username='hani_runtime_fixture';runtimeUrl.password='synthetic_role_fixture';runtime=new Pool({connectionString:runtimeUrl.href});
 const permissions=(await runtime.query("SELECT current_user AS who,has_table_privilege(current_user,'hani_staff_account_bindings','SELECT') AS can_read,has_table_privilege(current_user,'hani_staff_account_bindings','INSERT') AS can_insert,has_table_privilege(current_user,'hani_staff_account_bindings','UPDATE') AS can_update,has_table_privilege(current_user,'hani_staff_account_bindings','DELETE') AS can_delete")).rows[0];
 assert.deepEqual(permissions,{who:'hani_runtime_fixture',can_read:true,can_insert:true,can_update:false,can_delete:false});
 await assert.rejects(()=>runtime.query("SELECT account FROM hani_staff_account_bindings WHERE source_staff_id='not-present' FOR UPDATE"),{code:'42501'});
 await assert.rejects(()=>runtime.query("SELECT account FROM hani_staff_account_bindings WHERE source_staff_id='not-present' FOR SHARE"),{code:'42501'});
 const auth=sessions(runtime),stage=stageOpen(runtime),accounts=accountOpen(runtime),sign=signOpen(runtime),students=require('../server-development/student-store.cjs').open(runtime),owner={id:'owner-profile'},school='synthetic-profile';
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('owner-profile','synthetic-profile','manager'),('nonowner-profile','synthetic-profile','manager'),('keep-account','synthetic-profile','teacher'),('extra-account','synthetic-profile','teacher'),('foreign-account','foreign-profile','teacher'),('student-retirement','synthetic-profile','student')");
 await pool.query("UPDATE hani_sign_accounts SET login_name='extra-login' WHERE id='extra-account'");
 const keep={id:'keep',name:'معلم متشابه',roles:['معلم']},extra={id:'extra',name:'معلم متشابه',roles:['معلم','وكيل المدرسة']};
 const history={id:'retired-history',absent:'extra',date:'2026-12-20',status:'غياب',notes:'سجل سابق محفوظ',rows:[]};const periods=[{period:1,teacher:'extra-account',subject:'علوم',start:420,end:455}];
 const seed={schema:1,school:'مدرسة اصطناعية',director:'مدير المدرسة',year:'١٤٤٨',staff:[keep,extra],events:[history],late:[],letters:[],meetings:[],duties:[],plans:{extra:[[{subject:'علوم',grades:[1]}]],keep:[[{subject:'لغتي',grades:[2]}]]},schedule20:{scope:{assign:{extra:{علوم:[1]},keep:{لغتي:[2]}},history:[{id:'history-schedule',assign:{extra:{علوم:[1]}}}]}},v5TimetableReference:{assignments:[{account:'extra-account',grade:1,key:'SCI'},{account:'keep-account',grade:2,key:'ARB'}],grades:[{grade:1,lessons:[['SCI']]}],periods:[{period:1}],days:['الأحد'],subjects:{SCI:{name:'علوم'}}},serial:1,archives:[],lastSync:null,dirty:true};
 await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
 await pool.query("INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES ($1,'keep','keep-account',$2),($1,'extra','extra-account',$2)",[school,owner.id]);
 await pool.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES($1,'protected-ledger','keep-account','absence','2026-12-20','2026-12-20','synthetic',$2),($1,'retired-ledger','extra-account','absence','2026-12-20','2026-12-20','synthetic previous',$2)",[school,owner.id]);
 await pool.query("INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,1,'أ',0,'2026-12-20',$2::jsonb,$3)",[school,JSON.stringify(periods),owner.id]);await students.profile(owner,'student-retirement','طالب تجريبي',1,'أ');
 const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};let doc=await sign.create(owner,'retirement-approved','Synthetic signed history',[{id:'teacher',account:'extra-account',role:'teacher'}]);doc=await sign.change({id:'extra-account'},doc.id,doc.version,'sign',{slot:'teacher',ink,method:'remote',size:1});doc=await sign.change(owner,doc.id,doc.version,'approve',{});const pdfBefore=Buffer.from(await sign.pdf(owner,doc.id));assert.equal(pdfBefore.subarray(0,5).toString(),'%PDF-');
 const raw=originalV5Assets(undefined,{retirementHistory:true}),assets={...raw};const entryAsset=assets['/api/signing/v5-original/index.html'];assets['/api/signing/v5-original/index.html']={...entryAsset,body:Buffer.from(require('../server-development/hosted-app-surface.cjs').apply(entryAsset.body.toString('utf8')))};assets['/api/signing/owner-project.html']={type:'text/html; charset=utf-8',body:'<html>Legacy project dashboard fixture</html>'};for(const file of ['hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js','hani-password-visibility.js'])assets['/'+file]={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',file))};
 server=serve(sign,auth,assets,{legacyStage:stage,accountAdmin:accounts,loginNames:true,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(raw)),legacyOwnerOnly:true,allowInsecureDevelopment:true});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 const nonownerToken=await auth.issue('nonowner-profile'),ownerToken=await auth.issue(owner.id);const legacyRoute=await fetch(origin+'/api/signing/owner-project.html',{redirect:'manual',headers:{cookie:'hani_session='+ownerToken}});assert.equal(legacyRoute.status,302);assert.equal(legacyRoute.headers.get('location'),'/api/signing/v5-original/index.html');assert.equal((await fetch(origin+'/api/signing/owner-project.html',{redirect:'manual',headers:{cookie:'hani_session='+nonownerToken}})).status,403);
 const retireBody={action:'retire',expectedAccount:owner.id,revision:1,source:'extra',target:'extra-account',profileName:extra.name,deviceProfile:extra};
 const call=(token,body)=>fetch(origin+'/api/signing/legacy-stage/bindings',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await call(nonownerToken,{...retireBody,expectedAccount:'nonowner-profile'})).status,403);
 assert.equal((await call(ownerToken,{...retireBody,revision:0})).status,409);
 assert.equal((await call(ownerToken,{...retireBody,target:'keep-account'})).status,409);
 assert.equal((await call(ownerToken,{...retireBody,deviceProfile:{...extra,legacy:{temporary_password:'SYNTHETIC-MUST-NOT-ARCHIVE'}}})).status,409);
 const badArchive=(await stage.read(owner)).payload;assert.equal(badArchive.rawRetiredStaff2026,undefined);assert.ok(!JSON.stringify(badArchive).includes('SYNTHETIC-MUST-NOT-ARCHIVE'));
 assert.equal((await pool.query("SELECT active FROM hani_sign_accounts WHERE id='extra-account'")).rows[0].active,true);

 await assert.rejects(()=>accounts.change(owner,{action:'disable',id:'keep-account',expectedManager:owner.id,expectedSource:'extra'}),{status:409});
 const win=await chromium.launch(),ipad=await webkit.launch();browsers.push(win,ipad);
 const contexts=await Promise.all([win.newContext({viewport:{width:1280,height:800}}),ipad.newContext({viewport:{width:1024,height:768}})]);
 for(const c of contexts)await c.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
 const [a,b]=await Promise.all(contexts.map(c=>c.newPage()));
 const entry=origin+'/api/signing/v5-original/index.html';await Promise.all([a.goto(entry),b.goto(entry)]);
 for(const page of [a,b])await page.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===2);
 for(const page of [a,b]){await page.locator('button[data-hani-destination="settings"]').click();await page.locator('#app [data-go="staff"]').click();page.on('dialog',async d=>d.type()==='confirm'?d.accept():d.dismiss());}
 // Browser profile is the actual raw V5 teacher entry; no navigation to account-admin page.
 await a.locator('#app [data-act="staffEdit"][data-id="extra"]').click();
 const card=a.locator('#centralTeacherSchedule');await card.getByText('اسم المستخدم: extra-login',{exact:true}).waitFor();await card.getByText(/حالة حساب البوابة: نشط/).waitFor();
 const prior=await auth.issue('extra-account');
 await card.getByLabel('كلمة مرور المعلم الجديدة').fill('Synthetic123!');
 await card.getByRole('button',{name:'تعيين كلمة مرور جديدة'}).click();await card.getByText(/تم تعيين كلمة المرور الجديدة/).waitFor();
 await assert.rejects(()=>auth.verify(prior),{status:401});assert.equal((await auth.verify(await auth.login('extra-login','Synthetic123!',true))).id,'extra-account');
 const second=await auth.issue('extra-account');await card.getByRole('button',{name:'إيقاف حساب البوابة'}).click();await card.getByText(/حالة حساب البوابة: موقوف/).waitFor();
 await assert.rejects(()=>auth.verify(second),{status:401});assert.equal((await pool.query("SELECT active FROM hani_sign_accounts WHERE id='extra-account'")).rows[0].active,false);
 await card.getByRole('button',{name:'إعادة تفعيل حساب البوابة'}).click();await card.getByText(/حالة حساب البوابة: نشط/).waitFor();
 assert.equal((await pool.query("SELECT active FROM hani_sign_accounts WHERE id='extra-account'")).rows[0].active,true);assert.equal(new URL(a.url()).pathname,'/api/signing/v5-original/index.html');
 const oldSession=await auth.issue('extra-account');
 await card.getByRole('button',{name:'حذف المعلم وحساب البوابة',exact:true}).waitFor();assert.equal(await a.locator('[data-raw-delete-staff2026="extra"]').count(),1);
 // Force unrelated central sync to win once just before the atomic retirement POST.
 let changedRevision=false;await a.route('**/api/signing/legacy-stage/bindings',async r=>{if(!changedRevision&&r.request().method()==='POST'&&r.request().postDataJSON().action==='retire'){changedRevision=true;const fresh=await stage.read(owner);await stage.write(owner,{revision:fresh.revision,expectedAccount:owner.id,payload:{...fresh.payload,unrelatedSyncFixture:'preserved'}})}await r.continue()});
 let deletionConfirmations=0,vacancyAlert='';const capture=d=>{if(d.type()==='confirm'&&/حذف المعلم/.test(d.message())){deletionConfirmations++;assert.match(d.message(),/extra-login/);assert.match(d.message(),/إلغاء جلساته/)}if(d.type()==='alert'&&d.message().includes('الشواغر'))vacancyAlert=d.message()};a.on('dialog',capture);await a.locator('[data-raw-delete-staff2026="extra"]').click();
 await a.locator('#retiredStaff2026').waitFor();await b.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===1&&db.rawRetiredStaff2026?.some(x=>x.id==='extra'),undefined,{timeout:25000});
 const result=await stage.read(owner);a.off('dialog',capture);await a.unroute('**/api/signing/legacy-stage/bindings');assert.equal(changedRevision,true);assert.equal(deletionConfirmations,1);assert.equal(result.payload.unrelatedSyncFixture,'preserved');assert.deepEqual(result.payload.staff.map(x=>x.id),['keep']);assert.deepEqual(result.payload.rawRetiredStaff2026[0].profile,extra);
 assert.equal(result.payload.rawRetiredStaff2026[0].account,'extra-account');
 assert.deepEqual(result.payload.events,[history]);assert.equal(result.payload.plans.extra,undefined);assert.ok(result.payload.plans.keep);assert.equal(result.payload.schedule20.scope.assign.extra,undefined);assert.ok(result.payload.schedule20.scope.history[0].assign.extra);assert.deepEqual(result.payload.v5TimetableReference.assignments,[{account:'keep-account',grade:2,key:'ARB'}]);assert.match(vacancyAlert,/وكيل المدرسة/);assert.match(vacancyAlert,/علوم/);assert.match(vacancyAlert,/الحصة 1/);await a.locator('[data-retirement-vacancies="extra"]').getByText(/وكيل المدرسة/).waitFor();
 assert.equal(await a.evaluate(()=>name('extra')),extra.name);assert.equal(await b.evaluate(()=>name('extra')),extra.name);assert.equal(await a.locator('[data-act="staffEdit"][data-id="extra"]').count(),0);assert.deepEqual(Buffer.from(await sign.pdf(owner,doc.id)),pdfBefore);
 const p=await pool.query("SELECT periods FROM hani_class_timetable WHERE school=$1",[school]);assert.deepEqual(p.rows[0].periods,periods);const prepared=await students.prepare(owner,'2027-01-03');assert.deepEqual(prepared.missing,['student-retirement']);assert.ok(prepared.vacancies.some(v=>v.subject==='علوم'&&v.period===1));assert.equal((await pool.query("SELECT count(*)::int n FROM hani_staff_ledger WHERE event_key='retired-ledger'")).rows[0].n,1);
 assert.equal((await pool.query("SELECT active FROM hani_sign_accounts WHERE id='extra-account'")).rows[0].active,false);
 assert.equal((await pool.query("SELECT active FROM hani_sign_accounts WHERE id='keep-account'")).rows[0].active,true);
 assert.equal((await pool.query("SELECT count(*)::int n FROM hani_staff_account_bindings WHERE school=$1",[school])).rows[0].n,2);
 assert.equal((await pool.query("SELECT count(*)::int n FROM hani_staff_ledger WHERE event_key='protected-ledger'")).rows[0].n,1);
 await assert.rejects(()=>auth.verify(oldSession),{status:401});await assert.rejects(()=>accounts.change(owner,{action:'enable',id:'extra-account',expectedManager:owner.id}),{status:409});
 // Stale devices cannot resurrect teacher or erase server archive metadata.
 await assert.rejects(()=>stage.write(owner,{revision:result.revision,expectedAccount:owner.id,payload:{...seed}}),{status:409});
 const fresh=await stage.read(owner);assert.equal(fresh.payload.rawRetiredStaff2026.length,1);await assert.rejects(()=>stage.write(owner,{revision:fresh.revision,expectedAccount:owner.id,payload:{...fresh.payload,plans:{...fresh.payload.plans,extra:[[{subject:'علوم',grades:[1]}]]}}}),{status:409});await assert.rejects(()=>stage.write(owner,{revision:fresh.revision,expectedAccount:owner.id,payload:{...fresh.payload,events:[...fresh.payload.events,{id:'stale-new-event',absent:'extra'}]}}),{status:409});
 assert.ok(!JSON.stringify(fresh.payload).includes('Synthetic123!'),'password never stored in raw snapshot');
 await a.reload();await a.waitForFunction(()=>db.staff.length===1&&db.rawRetiredStaff2026?.length===1);

 // Manager chooses a phone-style login and digits-only password for an exact, newly synced staff record.
 const old=await stage.read(owner),added={id:'chosen-profile',name:'معلم اختبار حساب مختار',roles:['معلم']};
 await stage.write(owner,{revision:old.revision,expectedAccount:owner.id,payload:{...old.payload,staff:[...old.payload.staff,added]}});
 await a.waitForFunction(()=>db.staff.some(x=>x.id==='chosen-profile'),undefined,{timeout:30000});
 await a.evaluate(()=>{draft=null;go('staff')});await a.locator('[data-act="staffEdit"][data-id="chosen-profile"]').click();const chosen=a.locator('#centralTeacherSchedule');
 await chosen.getByText(/لا يوجد حساب بوابة مرتبط/).waitFor();assert.ok(await a.evaluate(()=>!!(document.getElementById('editor').compareDocumentPosition(document.getElementById('centralTeacherSchedule'))&Node.DOCUMENT_POSITION_FOLLOWING)));
 await chosen.getByLabel('اسم المستخدم للحساب الجديد').fill('0501239876');await chosen.getByLabel('كلمة المرور للحساب الجديد').fill('58310497');
 const chosenInput=chosen.getByLabel('كلمة المرور للحساب الجديد');const wrapper=chosenInput.locator('xpath=ancestor::*[@data-hani-password-wrapper][1]');const reveal=wrapper.locator('[data-hani-password-toggle]');await reveal.waitFor();assert.equal(await chosenInput.getAttribute('type'),'password');await reveal.click();assert.equal(await chosenInput.getAttribute('type'),'text');assert.equal(await chosenInput.inputValue(),'58310497');await reveal.click();assert.equal(await chosenInput.getAttribute('type'),'password');assert.equal(await chosenInput.inputValue(),'58310497');console.log('HANI_DYNAMIC_TEACHER_PASSWORD_VISIBILITY_INPUT_ONLY_PASS');
 const waitCreate=a.waitForResponse(r=>r.url().endsWith('/api/signing/legacy-stage/bindings')&&r.request().method()==='POST');await chosen.getByRole('button',{name:'إنشاء الحساب وربطه بالمعلم'}).click();const response=await waitCreate;assert.equal(response.status(),200);const created=await response.json();assert.equal(created.source,added.id);assert.equal(created.loginName,'0501239876');assert.equal(Object.hasOwn(created,'password'),false);assert.notEqual(created.target,'0501239876');
 await chosen.getByText('اسم المستخدم: 0501239876',{exact:true}).waitFor();const chosenID=created.target;const active=await auth.issue(chosenID);assert.equal((await auth.verify(await auth.login('0501239876','58310497',true))).id,chosenID);
 await chosen.getByLabel('اسم مستخدم المعلم الجديد').fill('new-teacher.alias');await chosen.getByRole('button',{name:'تغيير اسم المستخدم'}).click();await chosen.getByText('اسم المستخدم: new-teacher.alias',{exact:true}).waitFor();await assert.rejects(()=>auth.verify(active),{status:401});
 assert.equal((await auth.verify(await auth.login('new-teacher.alias','58310497',true))).id,chosenID);await assert.rejects(()=>auth.login('0501239876','58310497',true),{status:401});
 const linked=(await pool.query('SELECT account FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2',[school,added.id])).rows[0];assert.equal(linked.account,chosenID);
 await assert.rejects(()=>accounts.change(owner,{action:'username',id:chosenID,expectedManager:owner.id,expectedSource:added.id,expectedLogin:'0501239876',loginName:'stale-name'}),{status:409});
 const teacher=await auth.verify(await auth.login('new-teacher.alias','58310497',true));await auth.changePassword(teacher,{expectedAccount:chosenID,password:'58310497',newPassword:'orchidlamp'});
 assert.equal((await auth.verify(await auth.login('new-teacher.alias','orchidlamp',true))).id,chosenID);assert.ok(!JSON.stringify((await stage.read(owner)).payload).includes('58310497'));
 // A teacher with no portal account and no tasks must also be deletable from
 // the real roster UI under the same restricted database role.
 // Leave the chosen teacher edit form before another device changes the roster.
 await a.evaluate(()=>{draft=null;go('staff')});
 const latest=await stage.read(owner),unbound={id:'unbound-extra',name:'معلم بلا بوابة',roles:['معلم']};
 await stage.write(owner,{revision:latest.revision,expectedAccount:owner.id,payload:{...latest.payload,staff:[...latest.payload.staff,unbound]}});
 await a.waitForFunction(()=>db.staff.some(x=>x.id==='unbound-extra'),undefined,{timeout:30000});
 const unboundResponse=a.waitForResponse(r=>r.url().endsWith('/api/signing/legacy-stage/bindings')&&r.request().method()==='POST'&&r.request().postDataJSON().action==='retire');
 await a.locator('[data-raw-delete-staff2026="unbound-extra"]').click();
 assert.equal((await unboundResponse).status(),200);
 await a.waitForFunction(()=>!db.staff.some(x=>x.id==='unbound-extra')&&db.rawRetiredStaff2026.some(x=>x.id==='unbound-extra'));
 const last=await stage.read(owner);assert.equal(last.payload.rawRetiredStaff2026.find(x=>x.id==='unbound-extra').account,null);
 assert.deepEqual(last.payload.staff.map(x=>x.id).sort(),['chosen-profile','keep']);
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_staff_account_bindings WHERE source_staff_id='unbound-extra'")).rows[0].n,0);
 assert.deepEqual(Buffer.from(await sign.pdf(owner,doc.id)),pdfBefore);
 console.log('HANI_RESTRICTED_MRFQY_BINDINGS_BOUND_AND_UNBOUND_RETIRE_PASS');
 console.log('HANI_CHOSEN_USERNAME_PASSWORD_ACCOUNT_ID_AND_SELF_CHANGE_PASS');
 console.log('HANI_TEACHER_TRANSFER_HISTORY_PDF_BYTES_VACANCIES_ONE_CONFIRMATION_BIDIRECTIONAL_PASS');
 }finally{for(const b of browsers)await b.close();if(server)await new Promise(r=>server.close(r));if(runtime)await runtime.end();await pool.end()}
});
