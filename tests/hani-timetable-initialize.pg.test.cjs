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
 // Exercise the same protected COPY parser and selected layout-only restore used
 // by the runtime hook. Fake source includes old school data and assignments;
 // neither is allowed to appear in the new stage.
 const restore=require('../server-development/clean-timetable-restore.cjs');
 const encode=v=>v===null?'\\N':String(v).replace(/\\/g,'\\\\').replace(/\t/g,'\\t').replace(/\n/g,'\\n').replace(/\r/g,'\\r');
 const oldData={...payload,school:'OLD SCHOOL MUST NOT RESTORE',events:[{oldOnly:'sensitive fixture'}],v5TimetableReference:{...reference,assignments:[{account:'old-teacher-not-present',grade:3,key:'B'}],originalPdf:'old fixture data not restored'}};
 const line=[school3,8,JSON.stringify(oldData),'retired-manager','2028-01-01'].map(encode).join('\t');
 const exportText='-- only a harmless sample of a table dump\nCOPY public.hani_legacy_stage (school, revision, payload, updated_by, updated_at) FROM stdin;\n'+line+'\n\\.\n';
 const {assignments,...layout}=require('../server-development/v5-timetable-reference.cjs').normalize(reference,[]);
 const digest=restore.layoutDigest(layout);
 assert.throws(()=>restore.selectLayout(oldData,'0'.repeat(64)),{restoreCode:'SOURCE_MISMATCH'});
 assert.throws(()=>restore.extractPayload(exportText+'COPY public.other (school, payload) FROM stdin;\n','fixture-empty'),{restoreCode:'DUMP_INVALID'});
 await assert.rejects(()=>restore.apply(pool,{text:exportText,expected:'0'.repeat(64),owner:m3,school:school3}),{restoreCode:'SOURCE_MISMATCH'});
 assert.equal((await stage.read({id:m3})).revision,0);
 assert.equal(await restore.apply(pool,{text:exportText,expected:digest,owner:m3,school:school3}),'RESTORED_LAYOUT_ONLY');
 const empty=await stage.read({id:m3});assert.equal(empty.revision,1);assert.equal(empty.payload.school,undefined);assert.deepEqual(empty.payload.events,[]);assert.deepEqual(empty.payload.staff,[]);assert.deepEqual(empty.payload.v5TimetableReference.assignments,[]);assert.equal(empty.payload.v5TimetableReference.originalPdf,undefined);
 assert.equal(await restore.apply(pool,{text:exportText,expected:digest,owner:m3,school:school3}),'SKIPPED_EXISTING');
 console.log('HANI_PRIVATE_TIMETABLE_INIT_ONLY_ATOMIC_EMPTY_PRESERVES_STAFF_NO_PUBLISH_PASS');
 }finally{if(server)await new Promise(r=>server.close(r));await pool.end();}
});
