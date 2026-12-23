'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs'),accountOpen=require('../server-development/account-admin.cjs').open;
test('actual owner teacher profile controls exact account, revokes sessions and archives only unused bound duplicate across devices',{timeout:120000},async()=>{
 const url=new URL(process.env.HANI_TEACHER_ACCOUNT_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_teacher_account');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server;const browsers=[];
 try{
 for(const name of ['schema','sessions','student-schema','legacy-stage','migrations/project-owner-grant','account-login-name','account-recovery','account-recovery-rate','staff-account-binding','daily-device','student-period-workflow','student-period-replay','school-notices','teacher-portfolio','supervisor-reviews'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',name+'.sql'),'utf8'));
 for(const name of ['hodoor-schema','staff-evidence-schema'])await pool.query(fs.readFileSync(path.join(__dirname,'../drafts/staff-reconciliation',name+'.sql'),'utf8'));
 assert.equal((await pool.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='public'")).rows[0].n,38);
 const auth=sessions(pool),stage=stageOpen(pool),accounts=accountOpen(pool),owner={id:'owner-profile'},school='synthetic-profile';
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('owner-profile','synthetic-profile','manager'),('nonowner-profile','synthetic-profile','manager'),('keep-account','synthetic-profile','teacher'),('extra-account','synthetic-profile','teacher'),('foreign-account','foreign-profile','teacher')");
 await pool.query("UPDATE hani_sign_accounts SET login_name='extra-login' WHERE id='extra-account'");
 const keep={id:'keep',name:'معلم مرتبط بسجل',roles:['معلم']},extra={id:'extra',name:'معلم زائد',roles:['معلم']};
 const seed={schema:1,school:'مدرسة اصطناعية',director:'مدير المدرسة',year:'١٤٤٨',staff:[keep,extra],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
 await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
 await pool.query("INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES ($1,'keep','keep-account',$2),($1,'extra','extra-account',$2)",[school,owner.id]);
 await pool.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES($1,'protected-ledger','keep-account','absence','2026-12-20','2026-12-20','synthetic',$2)",[school,owner.id]);
 const raw=originalV5Assets(),assets={...raw};for(const file of ['hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js'])assets['/'+file]={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',file))};
 server=serve(signOpen(pool),auth,assets,{legacyStage:stage,accountAdmin:accounts,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(raw)),legacyOwnerOnly:true,allowInsecureDevelopment:true});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 const nonownerToken=await auth.issue('nonowner-profile'),ownerToken=await auth.issue(owner.id);
 const retireBody={action:'retire',expectedAccount:owner.id,revision:1,source:'extra',target:'extra-account',profileName:extra.name,deviceProfile:extra};
 const call=(token,body)=>fetch(origin+'/api/signing/legacy-stage/bindings',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await call(nonownerToken,{...retireBody,expectedAccount:'nonowner-profile'})).status,403);
 assert.equal((await call(ownerToken,{...retireBody,revision:0})).status,409);
 assert.equal((await call(ownerToken,{...retireBody,target:'keep-account'})).status,409);
 assert.equal((await call(ownerToken,{...retireBody,deviceProfile:{...extra,legacy:{temporary_password:'SYNTHETIC-MUST-NOT-ARCHIVE'}}})).status,409);
 const badArchive=(await stage.read(owner)).payload;assert.equal(badArchive.rawRetiredStaff2026,undefined);assert.ok(!JSON.stringify(badArchive).includes('SYNTHETIC-MUST-NOT-ARCHIVE'));
 assert.equal((await pool.query("SELECT active FROM hani_sign_accounts WHERE id='extra-account'")).rows[0].active,true);

 assert.equal((await call(ownerToken,{...retireBody,source:'keep',target:'keep-account',profileName:keep.name,deviceProfile:keep})).status,409,'protected ledger prevents roster retirement');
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
 await card.getByRole('button',{name:'حذف المعلم الزائد من القائمة وأرشفة حسابه'}).waitFor();await a.locator('[data-raw-delete-staff2026="extra"]').click();
 await a.locator('#retiredStaff2026').waitFor();await b.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===1&&db.rawRetiredStaff2026?.some(x=>x.id==='extra'),undefined,{timeout:25000});
 const result=await stage.read(owner);assert.deepEqual(result.payload.staff.map(x=>x.id),['keep']);assert.deepEqual(result.payload.rawRetiredStaff2026[0].profile,extra);
 assert.equal(result.payload.rawRetiredStaff2026[0].account,'extra-account');
 assert.equal((await pool.query("SELECT active FROM hani_sign_accounts WHERE id='extra-account'")).rows[0].active,false);
 assert.equal((await pool.query("SELECT active FROM hani_sign_accounts WHERE id='keep-account'")).rows[0].active,true);
 assert.equal((await pool.query("SELECT count(*)::int n FROM hani_staff_account_bindings WHERE school=$1",[school])).rows[0].n,2);
 assert.equal((await pool.query("SELECT count(*)::int n FROM hani_staff_ledger WHERE event_key='protected-ledger'")).rows[0].n,1);
 await assert.rejects(()=>auth.verify(oldSession),{status:401});await assert.rejects(()=>accounts.change(owner,{action:'enable',id:'extra-account',expectedManager:owner.id}),{status:409});
 // Stale devices cannot resurrect teacher or erase server archive metadata.
 await assert.rejects(()=>stage.write(owner,{revision:result.revision,expectedAccount:owner.id,payload:{...seed}}),{status:409});
 const fresh=await stage.read(owner);assert.equal(fresh.payload.rawRetiredStaff2026.length,1);
 assert.ok(!JSON.stringify(fresh.payload).includes('Synthetic123!'),'password never stored in raw snapshot');
 await a.reload();await a.waitForFunction(()=>db.staff.length===1&&db.rawRetiredStaff2026?.length===1);
 console.log('HANI_TEACHER_PROFILE_ACCOUNT_STATUS_RESET_REVOKE_SAFE_BOUND_ARCHIVE_BIDIRECTIONAL_PASS');
 }finally{for(const b of browsers)await b.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
