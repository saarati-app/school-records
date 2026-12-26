'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),{Pool}=require('pg'),{chromium,webkit,devices}=require('playwright');
const root=path.join(__dirname,'..'),reminders=require('../server-development/clean-reminders.cjs'),{serve,sessions}=require('../server-development/sequential-http.cjs');
const reminder=(id,target,frequency,start,more={})=>({id,target,frequency,start,...more});
test('clean reminder recurrence uses Riyadh day and Hijri monthly, rejects malformed routes and opens a fresh occurrence',()=>{
 const now=new Date('2031-01-07T07:00:00+03:00'),h=reminders.hijriParts('2031-01-07');
 const rows=[reminder('weekly',{name:'weekly',params:{id:'old-private-id',date:'2030-12-31'}},'weekly','2031-01-01',{weekday:2}),reminder('monthly',{name:'letters'},'monthly','2031-01-01',{day:h.day}),reminder('daily',{name:'absence-new'},'daily','2031-01-01'),reminder('exact',{name:'meetings'},'date','2031-01-07'),reminder('future',{name:'weekly'},'daily','2031-01-08'),reminder('invalid',{name:'https://evil.invalid'},'daily','2031-01-01'),reminder('weekday',{name:'weekly'},'weekly','2031-01-01',{weekday:1})];
 const p=reminders.project(rows,now,{weekly:{label:'المتابعة الأسبوعية الخاصة'}});assert.equal(p.items[0].name,'المتابعة الأسبوعية الخاصة');assert.deepEqual(p.items.map(x=>x.id),['weekly','monthly','daily','exact']);assert.deepEqual(p.items[0].route,{name:'weekly',params:{new:true,date:'2031-01-07'}});assert.deepEqual(reminders.pushTarget([p.items[0]]),{view:'weekly',date:'2031-01-07'});assert.deepEqual(reminders.pushTarget(p.items),{view:'reminders'});assert.ok(!JSON.stringify(reminders.pushTarget([p.items[0]])).includes('private'));assert.equal(reminders.dayAt(new Date('2031-01-06T21:01:00Z')),'2031-01-07');
});
test('term-start reminders use only reviewed school boundaries, exact meeting params, current year and persisted removal',()=>{
 const terms=[{academicYear:'1451',semester:1,from:'2030-01-07',to:'2030-06-01'},{academicYear:'1452',semester:1,from:'2031-01-07',to:'2031-06-01'},{academicYear:'1452',semester:2,from:'2031-07-07',to:'2031-11-01'}];
 const roles={name:'meeting',params:{templateId:'14',roleName:'وكيل المدرسة'}},r=reminder('role-first',roles,'term-start','2030-01-01',{title:'وصف الوكيل'}),k=JSON.stringify([roles.name,Object.entries(roles.params).sort()]);
 const rows=reminders.withDefaults([r],false);assert.equal(rows.length,6);assert.deepEqual(reminders.project(rows,new Date('2031-01-06T08:00:00+03:00'),null,terms).items,[]);
 const first=reminders.project(rows,new Date('2031-01-07T08:00:00+03:00'),null,terms,{[k]:{label:'التكليف الإداري'}}).items;
 assert.equal(first.length,6);assert.equal(first[0].name,'التكليف الإداري');assert.deepEqual(first[0].route,roles);assert.equal(first.find(x=>x.id==='term-start-15').route.params.templateId,'15');
 assert.equal(reminders.project(rows,new Date('2031-07-07T08:00:00+03:00'),null,terms).items.length,6);
 assert.equal(reminders.project(rows,new Date('2031-07-07T08:00:00+03:00'),null,terms.slice(0,2)).items.length,0);
 assert.equal(reminders.project(rows,new Date('2030-01-07T08:00:00+03:00'),null,terms).items.length,0);
 assert.equal(reminders.withDefaults([],true).length,0);
 const bad=reminder('bad',{name:'meeting',params:{templateId:'13'}},'term-start','2030-01-01');assert.equal(reminders.project([bad],new Date('2031-01-07T08:00:00+03:00'),null,terms).items.length,0);
});
test('worker dispatches a validated weekly reminder into the same app or exact direct entry URL',async()=>{
 const events={},notifications=[],messages=[],windows=[],opened=[];const self={location:{origin:'https://fixture.invalid'},addEventListener:(k,v)=>events[k]=v,registration:{showNotification:async(title,opts)=>notifications.push({title,opts})},clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'clean-v5/worker.js'),'utf8'),{self,location:self.location,URL,Date,Promise,Set,Number,String,JSON,fetch:async()=>{throw Error('not invoked')},Response});
 const call=async(name,data)=>{let promise;events[name]({...data,waitUntil:p=>promise=p});await promise;};
 await call('push',{data:{json:()=>({kind:'clean-reminder',role:'manager',view:'weekly',date:'2031-01-07',name:'private'})}});const n=notifications[0];assert.equal(n.title,'منظومتي المدرسية');assert.ok(!JSON.stringify(n).includes('private'));assert.equal(n.opts.data.view,'weekly');
 await call('notificationclick',{notification:{data:n.opts.data,close(){}}});assert.equal(opened[0],'https://fixture.invalid/clean-v5/index.html?role=manager&view=weekly&new=true&date=2031-01-07');
 windows.push({url:'https://fixture.invalid/clean-v5/index.html?role=manager',postMessage:x=>messages.push(x),focus:async()=>{}});
 await call('notificationclick',{notification:{data:n.opts.data,close(){}}});assert.equal(opened.length,1);assert.equal(messages[0].view,'weekly');assert.equal(messages[0].date,'2031-01-07');
 await call('push',{data:{json:()=>({kind:'clean-reminder',role:'manager',view:'weekly',date:'2031-02-30'})}});assert.equal(notifications.at(-1).opts.data.view,'reminders');
});
test('clean manager reminders: real PG scope, simulated push dedup and actual weekly author form without a document navigation',{timeout:160000},async()=>{
 const db=new URL(process.env.HANI_CLEAN_REMINDERS_DB);assert.equal(db.pathname,'/hani_clean_reminders');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),academicTerms=require('../server-development/academic-terms.cjs').open(pool),store=require('../server-development/sequential-store.cjs').open(pool,{numbering:true});let now=new Date('2031-01-06T12:00:00+03:00'),server,browsers=[];
 try{
 for(const f of ['schema.sql','sessions.sql','student-schema.sql','legacy-stage.sql','staff-account-binding.sql','daily-device.sql','academic-terms.sql','notification-receipts.sql','student-day-closure.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
 const A={id:'clean-reminder-manager-a'},B={id:'clean-reminder-manager-b'},T={id:'clean-reminder-teacher'},P={id:'clean-reminder-parent'};
 for(const [actor,school,role] of [[A,'fixture-a','manager'],[B,'fixture-b','manager'],[T,'fixture-a','teacher'],[P,'fixture-a','parent']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[actor.id,school,role]);
 const payload=rs=>({schema:1,school:'مدرسة اختبار',director:'مدير اختبار',year:'١٤٥٢',staff:[],events:[],students:[],letters:[],meetings:[],duties:[],plans:{},archives:[],late:[],serial:1,cleanPreferences:{favorites:[],organizer:{},reminders:rs}});
 const first=reminder('weekly-a',{name:'weekly',params:{id:'previous-unrelated',date:'2030-12-31'}},'weekly','2031-01-01',{weekday:2});
 const future=reminder('weekly-future',{name:'letters'},'date','2031-01-08');
 await stage.write(A,{revision:0,expectedAccount:A.id,payload:payload([first,future])});
 await stage.write(B,{revision:0,expectedAccount:B.id,payload:payload([reminder('foreign',{name:'letters'},'daily','2031-01-01')])});
 for(const m of [A,B])await academicTerms.save(m,{expectedAccount:m.id,reviewed:true,expectedRevision:0,academicYear:'1452',semester:1,from:'2030-08-01',to:'2031-02-01'});
 const delivered=[],transport={generateVAPIDKeys:()=>({publicKey:'fixture-pub',privateKey:'fixture-priv'}),sendNotification:async(sub,p)=>delivered.push({sub:sub.endpoint,p:JSON.parse(p)})};
 const emptyInbox={summary:async()=>({count:0}),timeline:async()=>({items:[]}),list:async()=>({items:[]})},push=require('../server-development/push-notifications.cjs').open(pool,{inbox:emptyInbox,transport,clock:()=>now,clean:true});
 const sub=tag=>{const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();return {subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/'+tag,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}}};};
 await push.subscribe(A,sub('only-a'));await push.subscribe(T,sub('only-teacher'));delivered.length=0;
 const assets=require('../server-development/start.cjs').cleanPublicAssets(root,{HANI_PILOT_RELEASE_SHA:'3'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'911',HANI_PILOT_DEPLOYED_AT:'2031-01-01T00:00:00Z'});
 server=serve(store,auth,assets,{academicTerms,legacyStage:stage,legacyOwnerOnly:true,ownerDashboard:{allowed:async a=>[A.id,B.id].includes(a.id)},notificationInbox:emptyInbox,cleanReminders:async a=>({...await reminders.forActor(pool,a,now),daily:await require('../server-development/clean-daily-work.cjs').forActor(pool,a,now)}),allowInsecureDevelopment:true});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 const get=async(a,role)=>fetch(origin+'/api/signing/clean-reminders',{headers:{cookie:'hani_session_'+role+'='+await auth.issue(a.id),'X-Hani-Role':role,'X-Hani-Expected-Account':a.id}});
 assert.deepEqual((await (await get(A,'manager')).json()).items,[]);assert.equal((await get(T,'teacher')).status,403);assert.equal((await get(P,'parent')).status,403);
 for(const [engine,device] of [[chromium,null],[webkit,'iPad Mini']]){
  now=new Date('2031-01-06T12:00:00+03:00');const browser=await engine.launch();browsers.push(browser);const context=await browser.newContext(device?{...devices[device]}:{viewport:{width:1250,height:850}});await context.addCookies([{name:'hani_session_manager',value:await auth.issue(A.id),url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await context.newPage();await page.goto(origin+'/clean-v5/index.html?role=manager');await page.locator('[data-view=home]').waitFor();let docs=0;page.on('request',r=>{if(r.isNavigationRequest()&&r.frame()===page.mainFrame())docs++;});await page.locator('[data-manager-work=daily][data-task-count="2"]').waitFor({timeout:23000});
  now=new Date('2031-01-07T07:00:00+03:00');await page.locator('[data-manager-work=daily][data-task-count="3"]').waitFor({timeout:23000});await page.locator('[data-manager-work=daily]').click();await page.locator('[data-view=daily-work] [data-reminder=weekly-a]').waitFor();
  await page.locator('[data-view=daily-work] [data-reminder=weekly-a] .daily-work-open').click();const pick=page.getByRole('button',{name:'تاريخ المتابعة للأسبوع — اختيار التاريخ الهجري',exact:true});await pick.waitFor();assert.match((await pick.locator('.school-date-number').innerText()).replace(/[\u2066\u2069]/g,''),/١٤٥٢\/٠٩\/١٣/);assert.equal(await pick.locator('.school-date-number').evaluate(el=>getComputedStyle(el).direction),'ltr');assert.match(await page.locator('[data-view=weekly]').innerText(),/٢٠٣١\/٠١\/٠٧/);assert.ok(page.url().includes('new=true')&&page.url().includes('date=2031-01-07'));assert.equal(docs,0);
  await context.close();
 }
 // Notification clicked while the manager's session has expired: preserve
 // its exact route through the real clean login without a page redirect.
 await auth.provision(A.id,'Synthetic-Reminder!123');const signedOut=await browsers[0].newContext();const login=await signedOut.newPage();await login.goto(origin+'/clean-v5/index.html?role=manager');await login.locator('input[name=username]').waitFor();await login.evaluate(()=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'hani-clean-notification',kind:'clean-reminder',role:'manager',view:'weekly',date:'2031-01-07'}})));assert.ok(login.url().includes('view=weekly')&&login.url().includes('new=true'));await login.locator('input[name=username]').fill(A.id);await login.locator('input[name=password]').fill('Synthetic-Reminder!123');await login.getByRole('button',{name:'دخول',exact:true}).click();await login.getByLabel('تاريخ المتابعة للأسبوع',{exact:true}).waitFor();assert.ok(login.url().includes('date=2031-01-07'));await signedOut.close();
 now=new Date('2031-01-07T06:44:00+03:00');await pool.query('UPDATE hani_push_devices SET next_at=now()');await push.tick();assert.equal(delivered.length,0);
 now=new Date('2031-01-07T06:45:00+03:00');await pool.query('UPDATE hani_push_devices SET next_at=now()');await push.tick();assert.equal(delivered.length,1);assert.ok(delivered[0].sub.endsWith('only-a'));assert.deepEqual(delivered[0].p,{kind:'clean-reminder',role:'manager',view:'weekly',date:'2031-01-07'});
 await pool.query('UPDATE hani_push_devices SET next_at=now()');await push.tick();assert.equal(delivered.length,1);
 const scoped=await (await get(A,'manager')).json();assert.equal(scoped.items.length,1);assert.equal(scoped.items[0].id,'weekly-a');assert.equal(Object.hasOwn(scoped.items[0],'deliveryKey'),false);assert.equal((await (await get(B,'manager')).json()).items[0].id,'foreign');
 const snapshot=await stage.read(A);await stage.write(A,{revision:snapshot.revision,expectedAccount:A.id,payload:{...snapshot.payload,cleanPreferences:{...snapshot.payload.cleanPreferences,reminders:[...snapshot.payload.cleanPreferences.reminders,reminder('second',{name:'weekly'},'date','2031-01-08')]}}});
 now=new Date('2031-01-08T07:00:00+03:00');await pool.query('UPDATE hani_push_devices SET next_at=now()');await push.tick();assert.equal(delivered.length,2);assert.deepEqual(delivered[1].p,{kind:'clean-reminder',role:'manager',view:'reminders'});
 console.log('HANI_CLEAN_REMINDERS_ACTUAL_PG_PUSH_DEDUP_DIRECT_WEEKLY_AUTHOR_AND_SCOPE_PASS');
 }finally{for(const b of browsers)await b.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await pool.end();}
});
