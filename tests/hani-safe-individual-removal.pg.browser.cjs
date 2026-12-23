'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{chromium,webkit}=require('playwright');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),stageOpen=require('../server-development/legacy-stage.cjs').open,signOpen=require('../server-development/sequential-store.cjs').open,{originalV5Assets}=require('../server-development/original-v5-assets.cjs'),accountOpen=require('../server-development/account-admin.cjs').open,studentOpen=require('../server-development/student-store.cjs').open;
test('manager removes exact unbound duplicate, protects binding, edits central student, retires with historical data', {timeout:120000},async()=>{
 const url=new URL(process.env.HANI_REMOVAL_TEST_DB);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)||(process.env.GITHUB_ACTIONS==='true'&&url.hostname==='postgres'));assert.equal(url.pathname,'/hani_removal');assert.equal(url.username,'hani_test');
 const pool=new Pool({connectionString:url.href});let server;const browsers=[];
 try{
 for(const name of ['schema','sessions','student-schema','legacy-stage','staff-account-binding','student-period-workflow','student-period-replay'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',name+'.sql'),'utf8'));
 const auth=sessions(pool),stage=stageOpen(pool),accounts=accountOpen(pool),students=studentOpen(pool),owner={id:'removal-owner'},school='synthetic-removal';
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('removal-owner','synthetic-removal','manager'), ('bound-teacher','synthetic-removal','teacher'), ('other-owner','other-removal','manager')");
 const staff=[{id:'keep',name:'معلم محفوظ',roles:['معلم']},{id:'duplicate',name:'معلم مضاف بالخطأ',roles:['معلم']}];
 const seed={schema:1,school:'مدرسة اصطناعية',director:'مدير المدرسة',year:'١٤٤٨',staff,events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true};
 await stage.write(owner,{revision:0,expectedAccount:owner.id,payload:seed});
 await pool.query("INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES ($1,'keep','bound-teacher',$2)",[school,owner.id]);
 // The binding writer holds the same stage row lock. An existing binding
 // added at the unchanged snapshot revision must block stale deletion.
 await assert.rejects(()=>stage.write(owner,{revision:1,expectedAccount:owner.id,payload:{...seed,staff:[staff[1]]}}),e=>e.status===409&&/bound/.test(e.message));
 assert.equal((await stage.read(owner)).revision,1);
 const raw=originalV5Assets(),assets={...raw};for(const file of ['hani-attendance-ui.html','hani-attendance-ui.js','hani-view-guard.js','hani-push-client.js','hani-visual-status.js','hani-push-worker.js'])assets['/'+file]={type:file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'..',file))};
 server=serve(signOpen(pool),auth,assets,{legacyStage:stage,studentStore:students,accountAdmin:accounts,ownerDashboard:{allowed:async a=>a.id===owner.id},ownerProtectedAssets:new Set(Object.keys(raw)),legacyOwnerOnly:true,allowInsecureDevelopment:true});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 const win=await chromium.launch(),ipad=await webkit.launch();browsers.push(win,ipad);
 const contexts=await Promise.all([win.newContext({viewport:{width:1280,height:800}}),ipad.newContext({viewport:{width:1024,height:768}})]);
 for(const c of contexts)await c.addCookies([{name:'hani_session',value:await auth.issue(owner.id),url:origin,httpOnly:true,sameSite:'Strict'}]);
 const [a,b]=await Promise.all(contexts.map(c=>c.newPage()));
 const entry=origin+'/api/signing/v5-original/index.html';await Promise.all([a.goto(entry),b.goto(entry)]);
 for(const page of [a,b])await page.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===2);
 await a.locator('button[data-hani-destination="settings"]').click();await a.locator('#app [data-go="staff"]').click();
 let alertText='',cancelBound=true,confirmationText='';let confirmationCount=0;a.on('dialog',async d=>{if(d.type()==='alert'){alertText=d.message();await d.dismiss()}else{confirmationText=d.message();confirmationCount++;if(cancelBound){cancelBound=false;await d.dismiss()}else await d.accept()}});
 await a.locator('[data-raw-delete-staff2026="keep"]').click();for(let i=0;i<50&&!confirmationText;i++)await new Promise(r=>setTimeout(r,100));assert.match(confirmationText,/bound-teacher/);assert.match(confirmationText,/حساب بوابته/);assert.equal(confirmationCount,1);assert.equal((await stage.read(owner)).payload.staff.length,2);
 await a.locator('[data-raw-delete-staff2026="duplicate"]').click();
 await b.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===1,undefined,{timeout:25000});
 assert.deepEqual((await stage.read(owner)).payload.staff.map(x=>x.id),['keep']);
 assert.ok((await stage.read(owner)).payload.rawRetiredStaff2026.some(x=>x.id==='duplicate'&&x.account===null));
 // The reported iPad circumstance: an independently created same-name row
 // never reached the server. Removing it uses its own immutable ID only.
 await b.evaluate(async()=>{db.staff.push({id:'ipad-local-duplicate',name:'معلم محفوظ',roles:['معلم']});await save();draw();});
 await b.locator('button[data-hani-destination="settings"]').click();await b.locator('#app [data-go="staff"]').click();
 b.on('dialog',async d=>d.type()==='confirm'?d.accept():d.dismiss());await b.locator('[data-raw-delete-staff2026="ipad-local-duplicate"]').click();
 await b.waitForFunction(()=>db.staff.length===1&&!db.staff.some(x=>x.id==='ipad-local-duplicate'));
 assert.deepEqual((await stage.read(owner)).payload.staff.map(x=>x.id),['keep']);
 const beforeBound=await auth.issue('bound-teacher');confirmationCount=0;confirmationText='';await a.locator('[data-raw-delete-staff2026="keep"]').click();
 await b.waitForFunction(()=>typeof db!=='undefined'&&db.staff.length===0&&db.rawRetiredStaff2026?.some(x=>x.id==='keep'),undefined,{timeout:25000});
 assert.match(confirmationText,/bound-teacher/);assert.equal(confirmationCount,1);assert.equal(alertText,'');
 assert.equal((await stage.read(owner)).payload.rawRetiredStaff2026.find(x=>x.id==='keep').account,'bound-teacher');await assert.rejects(()=>auth.verify(beforeBound),{status:401});
 await a.goto(origin+'/hani-attendance-ui.html?portal=1&daily=1&date=2026-12-20');
 await a.locator('#attendance').waitFor({state:'visible'});await a.locator('#central-student-roster summary').click();
 await a.locator('#new-student-name').fill('طالب تجريبي');await a.locator('#register-student').click();await a.locator('#status').filter({hasText:'تم حفظ الطالب'}).waitFor();
 await a.locator('#manage-students').click();await a.locator('#managed-students').getByText('طالب تجريبي').waitFor();
 const id=(await accounts.list(owner)).students[0].id;
 await a.locator('#managed-students').getByRole('button',{name:'تعديل'}).click();await a.locator('#new-student-name').fill('طالب مصحح');await a.locator('#register-student').click();await a.locator('#managed-students').getByText('طالب مصحح').waitFor();
 assert.equal((await accounts.list(owner)).students[0].name,'طالب مصحح');
 await students.create(owner,id,'2026-12-20',[{period:1,start:420,end:455,teacher:owner.id}]);
 await a.locator('#managed-students').getByRole('button',{name:'حذف من الطلاب النشطين'}).click();
 await a.locator('#managed-students').getByText('لا يوجد طلاب نشطون').waitFor();
 assert.equal((await accounts.list(owner)).students.length,0);assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_student_days WHERE student=$1',[id])).rows[0].n,1);
 assert.equal((await pool.query('SELECT active FROM hani_sign_accounts WHERE id=$1',[id])).rows[0].active,false);
 console.log('HANI_MANAGER_ONE_CONFIRMATION_BOUND_DELETE_EXACT_ID_BIDIRECTIONAL_STUDENT_RETIRE_HISTORY_PASS');
 }finally{for(const b of browsers)await b.close();if(server)await new Promise(r=>server.close(r));await pool.end()}
});
