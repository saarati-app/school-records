'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),fs=require('node:fs'),path=require('node:path'),{sessions,serve}=require('../server-development/sequential-http.cjs'),{open}=require('../server-development/legacy-stage.cjs');
test('one-time timetable restore preserves the current school and never overwrites a draft or canonical timetable', {timeout:60000}, async()=>{
 const db=new URL(process.env.HANI_INIT_TIMETABLE_DB);assert.equal(db.pathname,'/hani_timetable_initialize');assert.equal(db.username,'hani_test');assert.ok(['127.0.0.1','localhost'].includes(db.hostname)||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),root=path.join(__dirname,'..'),stage=open(pool),auth=sessions(pool);
 let server;
 try{
 for(const file of ['schema','sessions','student-schema','legacy-stage','staff-account-binding'])await pool.query(fs.readFileSync(path.join(root,'server-development',file+'.sql'),'utf8'));
 const school='fixture-initialize',canonicalSchool='fixture-canonical',m='fixture-init-manager',t='fixture-init-teacher',m2='fixture-other-manager',m3='fixture-empty-manager',school3='fixture-empty';
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$5,'manager'),($2,$5,'teacher'),($3,$6,'manager'),($4,$7,'manager')",[m,t,m2,m3,school,canonicalSchool,school3]);
 const payload={schema:1,school:'مدرسة اختبار',director:'مدير اختبار',staff:[{id:'source-teacher',name:'معلم اختبار'}],events:[],meetings:[],letters:[],duties:[],students:[]};
 await stage.write({id:m},{expectedAccount:m,revision:0,payload});
 await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'source-teacher',t,m]);
 const before=await stage.read({id:m});
 // Independent canonical-only school has no staged timetable.
 await pool.query("INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,1,'A',0,'2028-01-02',$2::jsonb,$3)",[canonicalSchool,JSON.stringify([{period:1,subject:'علوم',start:'08:00',end:'08:30',teacher:null}]),m2]);
 const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 let n=0;
 const periods=Array.from({length:9},(_,i)=>{const kind=i===0?'assembly':i===4?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++n:null,label:kind,start:fmt(420+i*30),end:fmt(420+(i+1)*30)};});
 const reference={schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods,subjects:{A:{name:'رياضيات',short:'رياضيات',color:'#123',ink:'#fff'},B:{name:'علوم',short:'علوم',color:'#abc',ink:'#000'}},grades:[{grade:3,label:'ثالث',lessons:Array.from({length:5},()=>[null,'A','B',null,null,null,null,null,null])}],assignments:[]};
 server=serve(require('../server-development/sequential-store.cjs').open(pool),auth,{}, {legacyStage:stage,ownerDashboard:{allowed:async a=>[m,m2,m3].includes(a.id)},allowInsecureDevelopment:true});
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port+'/api/signing/v5-timetable-reference';
 const token=await auth.issue(m),teacherToken=await auth.issue(t),otherToken=await auth.issue(m2),emptyToken=await auth.issue(m3);
 const call=(token,b)=>fetch(origin,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(b?{method:'POST',body:JSON.stringify(b)}:{})});
 const req={expectedAccount:m,revision:before.revision,initializeOnly:true,reference};
 assert.equal((await call(teacherToken,req)).status,403);
 const assigned={...req,reference:{...reference,assignments:[{account:t,grade:3,key:'A'}]}};assert.equal((await call(token,assigned)).status,400);
 const canonicalDenied=await call(otherToken,{...req,expectedAccount:m2,revision:0});assert.equal(canonicalDenied.status,409);assert.equal((await stage.read({id:m2})).revision,0);
 const [a,b]=await Promise.all([call(token,req),call(token,req)]);assert.deepEqual([a.status,b.status].sort(),[200,409]);
 const staged=await stage.read({id:m});assert.equal(staged.revision,before.revision+1);
 const {v5TimetableReference,...remainder}=staged.payload;assert.deepEqual(remainder,before.payload);assert.deepEqual(v5TimetableReference.grades,reference.grades);assert.deepEqual(v5TimetableReference.assignments,[]);assert.deepEqual(v5TimetableReference.periods,periods.map(p=>({slot:p.slot,kind:p.kind,period:p.period,label:p.label,start:p.start,end:p.end})));
 assert.equal((await pool.query('SELECT count(*)::int n FROM hani_staff_account_bindings WHERE school=$1',[school])).rows[0].n,1);
 assert.equal((await pool.query('SELECT count(*)::int n FROM hani_class_timetable WHERE school=$1',[school])).rows[0].n,0);
 const visible=await (await call(token)).json();assert.equal(visible.draftPending,true);assert.equal(visible.approvedEffective,null);assert.deepEqual(visible.reference.grades,reference.grades);
 assert.equal((await call(token,{...req,revision:staged.revision})).status,409);
 // A truly empty new school can also initialize without installing any staff or attendance data.
 const empty=await call(emptyToken,{...req,expectedAccount:m3,revision:0});assert.equal(empty.status,200);assert.equal((await stage.read({id:m3})).revision,1);
 console.log('HANI_PRIVATE_TIMETABLE_INIT_ONLY_ATOMIC_EMPTY_PRESERVES_STAFF_NO_PUBLISH_PASS');
 }finally{if(server)await new Promise(r=>server.close(r));await pool.end();}
});
