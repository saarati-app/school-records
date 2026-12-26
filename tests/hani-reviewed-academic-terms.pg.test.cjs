'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {serve,sessions}=require('../server-development/sequential-http.cjs'),recordsOpen=require('../server-development/sequential-store.cjs').open,staffOpen=require('../server-development/staff-ledger.cjs').open,studentOpen=require('../server-development/student-store.cjs').open,termOpen=require('../server-development/academic-terms.cjs').open,policy=require('../server-development/sequential-policy.cjs');
test('reviewed school years/semesters isolate central dated and explicit native records without changing original approvals',{timeout:180000},async()=>{
 const db=new URL(process.env.HANI_TERM_DB);assert.equal(db.pathname,'/hani_terms');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),terms=termOpen(pool),records=recordsOpen(pool),staff=staffOpen(pool),students=studentOpen(pool),root=path.join(__dirname,'..');let server;
 try{
 for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','student-schema.sql','student-period-workflow.sql','daily-device.sql','school-notices.sql','teacher-portfolio.sql','academic-terms.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
 const school='term-school',m={id:'term-manager'},teacher={id:'term-teacher'},cross={id:'term-cross'},pupil={id:'term-student'},other={id:'other-manager'};
 for(const [id,s,role] of [[m.id,school,'manager'],[teacher.id,school,'teacher'],[cross.id,school,'teacher'],[pupil.id,school,'student'],[other.id,'other-school','manager']])await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,s,role]);
 const assets=require('../server-development/start.cjs').assets();
 server=serve(records,auth,assets,{staffLedger:staff,studentStore:students,academicTerms:terms,schoolNotices:require('../server-development/school-notices.cjs').open(pool,{clock:()=>new Date('2027-01-10T12:00:00Z')}),teacherPortfolio:require('../server-development/teacher-portfolio.cjs').open(pool),allowInsecureDevelopment:true});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const origin='http://127.0.0.1:'+server.address().port;
 const headers=async(who,role)=>({cookie:'hani_session_'+role+'='+await auth.issue(who.id),'x-hani-role':role}),managerHeaders=await headers(m,'manager'),teacherHeaders=await headers(teacher,'teacher'),otherHeaders=await headers(other,'manager');
 const scoped=(semester,h=managerHeaders)=>({...h,'x-hani-academic-year':'1448','x-hani-semester':String(semester)});
 const call=async(p,h=managerHeaders,b,expected=200)=>{const r=await fetch(origin+'/api/signing/'+p,b===undefined?{headers:h}:{method:'POST',headers:{...h,'content-type':'application/json'},body:JSON.stringify(b)});assert.equal(r.status,expected,(await r.clone().text()).slice(0,1000));return r};
 const get=async(p,h)=> (await call(p,h)).json();
 await call('staff-ledger/archive',scoped(1),undefined,409);
 const config=(semester,from,to,revision=0)=>({expectedAccount:m.id,academicYear:'١٤٤٨',semester,from,to,expectedRevision:revision,reviewed:true});
 const term1=config(1,'2026-08-23','2027-01-07'),term2=config(2,'2027-01-17','2027-06-24'),d1='2026-12-24',d2='2027-01-18',gap='2027-01-10';
 await call('academic-terms',teacherHeaders,{...term1,expectedAccount:teacher.id},403);
 await call('academic-terms',managerHeaders,{...term1,reviewed:false},400);
 assert.equal((await (await call('academic-terms',managerHeaders,term1)).json()).revision,1);
 await call('academic-terms',managerHeaders,{...term2,from:'2027-01-06'},409);
 // Only term one is reviewed. A forged term two header cannot create a
 // new scoped document, notice or portfolio object. Exact authorized reads
 // remain possible in the legacy shell, but writes require a reviewed term.
 const ink={version:1,strokes:[{points:[[.1,.1],[.5,.6]],width:.02}]},slots=[{id:'manager',account:m.id,role:'manager'},{id:'teacher',account:teacher.id,role:'teacher'}];
 const one=await (await call('records',scoped(1),{id:'scoped-one',body:'Term one document',slots},201)).json();
 await call('records',scoped(2),{id:'scoped-two',body:'Term two document',slots},409);
 const inactive=await terms.resolve(m,{academicYear:'1448',semester:2},{requireDates:false});assert.equal(inactive.revision,0);
 await assert.rejects(()=>records.create(m,'direct-disabled','Direct inactive term',slots,null,null,undefined,inactive),{status:409});
 const disabledNotice={title:'Disabled second term notice',body:'Synthetic only',audienceTeacher:true,audienceParent:false,published:true,from:d2,through:d2};
 await call('school-notices',scoped(2),disabledNotice,409);
 const disabledEvidence={expectedAccount:teacher.id,id:'44444444-4444-4444-8444-444444444444',year:'2026-2027',category:1,subcategory:1,title:'Disabled second term evidence',file:{name:'disabled.png',type:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2sAAAAASUVORK5CYII='}};
 await call('teacher-portfolio',scoped(2,teacherHeaders),disabledEvidence,409);
 const txClient=await pool.connect();try{await txClient.query('BEGIN');await assert.rejects(()=>require('../server-development/academic-terms.cjs').tagObject(txClient,{...m,school,role:'manager'},'notice','55555555-5555-4555-8555-555555555555',inactive),{status:409});await txClient.query('ROLLBACK');}finally{txClient.release();}
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_sign_records WHERE school=$1 AND id IN ('scoped-two','direct-disabled')",[school])).rows[0].n,0);
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_school_notices WHERE school=$1 AND title=$2",[school,disabledNotice.title])).rows[0].n,0);
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_teacher_portfolio_evidence WHERE school=$1 AND id=$2",[school,disabledEvidence.id])).rows[0].n,0);
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM hani_academic_object_scope WHERE school=$1",[school])).rows[0].n,0);
 assert.equal((await get('records/scoped-one',scoped(2))).id,one.id);
 await call('records/'+one.id+'/sign',scoped(2),{version:one.version,slot:'manager',ink,method:'remote'},409);
 assert.equal((await records.read(m,one.id)).version,one.version);
 let firstApproved=await (await call('records/'+one.id+'/sign',scoped(1),{version:one.version,slot:'manager',ink,method:'remote'})).json();
 await call('records/'+one.id+'/sign',scoped(2,teacherHeaders),{version:firstApproved.version,slot:'teacher',ink,method:'remote'},409);
 assert.equal((await records.read(m,one.id)).version,firstApproved.version);
 firstApproved=await (await call('records/'+one.id+'/sign',scoped(1,teacherHeaders),{version:firstApproved.version,slot:'teacher',ink,method:'remote'})).json();
 await call('records/'+one.id+'/approve',scoped(2),{version:firstApproved.version},409);
 assert.equal((await records.read(m,one.id)).version,firstApproved.version);
 firstApproved=await (await call('records/'+one.id+'/approve',scoped(1),{version:firstApproved.version})).json();assert.ok(policy.verify(firstApproved));const firstDigest=createHash('sha256').update(await records.pdf(m,one.id,firstApproved.version)).digest('hex');
 assert.equal((await get('academic-terms')).terms.length,1);
 // Explicit manager confirmation activates second only in this disposable test.
 await call('academic-terms',managerHeaders,term2);
 assert.equal(createHash('sha256').update(await records.pdf(m,one.id,firstApproved.version)).digest('hex'),firstDigest);
 console.log('HANI_FIRST_TERM_ONLY_NEW_SCOPED_WRITE_GATE_PASS');
 assert.equal((await get('academic-terms')).terms.length,2);assert.equal((await get('academic-terms',otherHeaders)).terms.length,0);
 // Clean exact-record boundary checks the authoritative term even when a second term is reviewed.
 const checkedFirst=await terms.resolve(m,{academicYear:'1448',semester:1}),checkedSecond=await terms.resolve(m,{academicYear:'1448',semester:2});
 assert.equal(await records.assertAcademicScope(m,one.id,checkedFirst),true);
 assert.equal(await records.assertAcademicScope(teacher,one.id,checkedFirst),true);
 await assert.rejects(()=>records.assertAcademicScope(m,one.id,checkedSecond),{status:404});
 await assert.rejects(()=>records.assertAcademicScope(teacher,one.id,checkedSecond),{status:404});
 assert.equal(createHash('sha256').update(await records.pdf(m,one.id,firstApproved.version)).digest('hex'),firstDigest);
 await call('staff-ledger/archive?academicYear=1448&semester=2',scoped(1),undefined,409);
 await call('staff-ledger/archive',{...managerHeaders,'x-hani-academic-year':'1448'},undefined,400);
 const event=(key,date,kind='late')=>({key,teacher:teacher.id,kind,from:date,to:date,note:key});
 const staleScope=await terms.resolve(m,{academicYear:'1448',semester:1});await call('academic-terms',managerHeaders,{...term1,from:'2026-08-22',expectedRevision:1});
 await assert.rejects(()=>staff.add(m,event('stale-boundary',d1),staleScope),{status:409});
 await assert.rejects(()=>students.create(m,pupil.id,d1,[{period:1,start:420,end:455,subject:'علوم',teacher:teacher.id}],staleScope),{status:409});
 await call('staff-ledger',scoped(1),event('late-one',d1));await call('staff-ledger',scoped(2),event('late-two',d2));
 await call('staff-ledger',scoped(1),event('wrong-scope',d2),409);await call('staff-ledger',scoped(2),event('gap-event',gap),409);
 await pool.query("INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES($1,'historic-cross',$2,'absence','2027-01-06','2027-01-19','historic fixture',$3)",[school,cross.id,m.id]);
 const first=await get('staff-ledger/archive',scoped(1)),second=await get('staff-ledger/archive',scoped(2));
 assert.deepEqual(first.roster.find(t=>t.id===teacher.id).allEvents.map(e=>e.event_key),['late-one']);assert.deepEqual(second.roster.find(t=>t.id===teacher.id).allEvents.map(e=>e.event_key),['late-two']);
 assert.equal(first.unclassifiedCrossing,1);assert.equal(second.unclassifiedCrossing,1);assert.ok(!first.roster.some(t=>t.allEvents.some(e=>e.event_key==='historic-cross')));
 assert.ok((await get('staff-ledger/archive')).roster.some(t=>t.allEvents.some(e=>e.event_key==='historic-cross')));const staffReview=await get('staff-ledger/unclassified');assert.deepEqual(staffReview.roster.flatMap(t=>t.allEvents.map(e=>e.event_key)),['historic-cross']);
 const grouped=await call('staff-ledger/archive.pdf?kind=cumulative&teacher='+teacher.id+'&expectedAccount='+m.id+'&academicYear=1448&semester=1',managerHeaders);assert.match(grouped.headers.get('content-type'),/application\/pdf/);
 await call('staff-ledger/archive.pdf?kind=day&date='+d2+'&expectedAccount='+m.id,scoped(1),undefined,409);
 const periods=[{period:1,start:420,end:455,subject:'علوم',teacher:teacher.id}];await students.profile(m,pupil.id,'طالب تجريبي',1,'A');
 await call('attendance/'+pupil.id+'/'+d1,scoped(1),{periods},201);await call('attendance/'+pupil.id+'/'+d2,scoped(2),{periods},201);
 await call('attendance/'+pupil.id+'/'+gap,scoped(1),{periods},409);
 const stats1=await get('attendance/statistics?from='+term1.from+'&to='+term1.to,scoped(1)),stats2=await get('attendance/statistics?from='+term2.from+'&to='+term2.to,scoped(2));
 assert.equal(stats1.total?.studentDays??stats1.totals?.studentDays,1);assert.equal(stats2.total?.studentDays??stats2.totals?.studentDays,1);
 await call('attendance/statistics?from='+term1.from+'&to='+term2.to,scoped(1),undefined,409);
 await call('attendance?date='+d2,scoped(1),undefined,409);
 await call('attendance/daily.pdf?date='+d2+'&expectedAccount='+m.id,scoped(1),undefined,409);
 await students.create(m,pupil.id,gap,periods); // preserved historical unscoped record, not assigned by guessing
 const studentReview=await get('academic-terms/unclassified-student-days');assert.deepEqual(studentReview.dates.map(x=>({date:x.date,studentDays:x.studentDays})),[{date:gap,studentDays:1}]);assert.ok(studentReview.dates[0].previewPath.includes('date='+gap)&&!studentReview.dates[0].previewPath.includes('semester'));await call('academic-terms/unclassified-student-days',teacherHeaders,undefined,403);
 assert.equal((await get('attendance/statistics?from='+term1.from+'&to='+term1.to,scoped(1))).totals.studentDays,1);assert.equal((await get('attendance/statistics?from='+term2.from+'&to='+term2.to,scoped(2))).totals.studentDays,1);
 await call('academic-terms',managerHeaders,{...term1,to:'2026-12-23',expectedRevision:2},409);
 const two=await (await call('records',scoped(2),{id:'scoped-two',body:'Term two document',slots},201)).json();
 const old=await (await call('records',managerHeaders,{id:'unclassified-old',body:'Old unclassified document',slots},201)).json();
 assert.deepEqual(one.academicScope,{academicYear:'1448',semester:1});assert.deepEqual(two.academicScope,{academicYear:'1448',semester:2});assert.equal(old.academicScope,undefined);
 assert.deepEqual((await get('records',scoped(1))).map(r=>r.id),['scoped-one']);assert.deepEqual((await get('records',scoped(2))).map(r=>r.id),['scoped-two']);
 // Exact pending task access remains possible independently of the viewing term.
 assert.equal((await get('records/scoped-one',scoped(2))).id,one.id);
 const signed=await records.read(m,one.id);assert.ok(policy.verify(signed));const original=await records.pdf(m,one.id,signed.version),digest=createHash('sha256').update(original).digest('hex');assert.equal(digest,firstDigest);
 assert.equal((await get('archive',scoped(1))).some(r=>r.record===one.id),true);assert.equal((await get('archive',scoped(2))).some(r=>r.record===one.id),false);assert.equal(createHash('sha256').update(await records.pdf(m,one.id,signed.version)).digest('hex'),digest);
 // Exact semantic links for pre-existing native records, not guessed from title/date.
 const nativeRef=require('../server-development/document-numbers.cjs').nativeRef,ref1=nativeRef(m,'meetings','raw-one'),ref2=nativeRef(m,'meetings','raw-two');
 const raw={year:'١٤٤٨',sem12:2,meetings:[{id:'raw-two'}],semStore12:{1:{meetings:[{id:'raw-one',transactionNumber:'101'}]}}};
 await pool.query('INSERT INTO hani_legacy_stage(school,revision,payload,updated_by) VALUES($1,1,$2::jsonb,$3)',[school,JSON.stringify(raw),m.id]);
 for(const [ref,no] of [[ref1,'101'],[ref2,'102']]){const state=policy.create({...m,school,role:'manager'},ref,'historical native source',slots);state.transactionNumber=no;await pool.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[ref,school,state.version,JSON.stringify(state)]);await pool.query('INSERT INTO hani_document_numbers(school,reference,number,creator) VALUES($1,$2,$3,$4)',[school,ref,no,m.id]);}
 assert.ok((await get('records',scoped(1))).some(x=>x.id===ref1));assert.ok(!(await get('records',scoped(2))).some(x=>x.id===ref1));assert.ok((await get('records',scoped(2))).some(x=>x.id===ref2));
 assert.equal((await get('records',scoped(1))).some(x=>x.id===old.id),false);assert.equal((await get('records')).some(x=>x.id===old.id),true);assert.deepEqual((await get('academic-terms/unclassified-records')).map(x=>x.id),[old.id]);await call('academic-terms/unclassified-records',teacherHeaders,undefined,403);
 let oldApproved=await records.change(m,old.id,old.version,'sign',{slot:'manager',ink,method:'remote'});oldApproved=await records.change(teacher,old.id,oldApproved.version,'sign',{slot:'teacher',ink,method:'remote'});oldApproved=await records.change(m,old.id,oldApproved.version,'approve',{});assert.ok(policy.verify(oldApproved));assert.deepEqual((await get('academic-terms/unclassified-archive')).map(x=>x.record),[old.id]);
 // Duplicate exact native source across semantic buckets is unclassified,
 // never attributed to either term.
 await pool.query("UPDATE hani_legacy_stage SET payload=$2::jsonb WHERE school=$1",[school,JSON.stringify({...raw,meetings:[...raw.meetings,{id:'raw-one',transactionNumber:'101'}]})]);
 assert.ok(!(await get('records',scoped(1))).some(x=>x.id===ref1));assert.ok(!(await get('records',scoped(2))).some(x=>x.id===ref1));assert.ok((await get('academic-terms/unclassified-records')).some(x=>x.id===ref1));
 // A malformed duplicate of the active semantic bucket must also fail closed;
 // exact explicit immutable tags remain classified even if raw data is corrupt.
 const duplicateActive={...raw,semStore12:{...raw.semStore12,2:{meetings:[{id:'raw-two',transactionNumber:'102'}]}}};
 await pool.query("UPDATE hani_legacy_stage SET payload=$2::jsonb WHERE school=$1",[school,JSON.stringify(duplicateActive)]);
 assert.ok((await get('records',scoped(1))).some(x=>x.id===ref1));assert.ok(!(await get('records',scoped(2))).some(x=>x.id===ref2));assert.ok((await get('academic-terms/unclassified-records')).some(x=>x.id===ref2));assert.ok((await get('records',scoped(1))).some(x=>x.id===one.id));
 const synthetic=await records.read(m,ref2),reviewedSecond=await terms.resolve(m,{academicYear:'1448',semester:2}),cx=await pool.connect();try{await cx.query('BEGIN');await assert.rejects(()=>require('../server-development/academic-terms.cjs').tagNewRecord(cx,{...m,school,role:'manager'},synthetic,reviewedSecond),{status:409});assert.equal(synthetic.academicScope,undefined);await cx.query('ROLLBACK');}finally{cx.release();}
 // Notice visibility is independent of the manager's explicit semantic term.
 const noticeInput=(title,from,through)=>({title,body:'Synthetic announcement',audienceTeacher:true,audienceParent:false,published:true,from,through});
 const n1=await (await call('school-notices',scoped(1),noticeInput('Term 1 announcement',gap,d2))).json(),n2=await (await call('school-notices',scoped(2),noticeInput('Term 2 announcement',gap,d2))).json(),legacyNotice=await (await call('school-notices',managerHeaders,noticeInput('Legacy within term',d1,d1))).json(),unknownNotice=await (await call('school-notices',managerHeaders,noticeInput('Legacy crossing break',gap,d2))).json();
 assert.deepEqual(n1.academicScope,{academicYear:'1448',semester:1});assert.deepEqual(n2.academicScope,{academicYear:'1448',semester:2});
 assert.deepEqual(new Set((await get('school-notices',scoped(1))).items.map(x=>x.id)),new Set([n1.id,legacyNotice.id]));assert.deepEqual((await get('school-notices',scoped(2))).items.map(x=>x.id),[n2.id]);assert.deepEqual((await get('school-notices?unclassified=1')).items.map(x=>x.id),[unknownNotice.id]);
 assert.deepEqual(new Set((await get('school-notices',scoped(2,teacherHeaders))).items.map(x=>x.id)),new Set([n1.id,n2.id,unknownNotice.id])); // active visibility unaffected by selected term
 await call('school-notices',scoped(2),{...noticeInput('Wrong term edit',gap,d2),id:n1.id,revision:n1.revision},409);
 // Annual source remains one set, term visibility slices tags and exposes
 // shared annual evidence once, with no duplicate object or storage.
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2sAAAAASUVORK5CYII=',upload=(id,title)=>({expectedAccount:teacher.id,id,year:'2026-2027',category:1,subcategory:1,title,file:{name:title+'.png',type:'image/png',data:png}});
 const annual=upload('11111111-1111-4111-8111-111111111111','Annual'),p1=upload('22222222-2222-4222-8222-222222222222','First'),p2=upload('33333333-3333-4333-8333-333333333333','Second');
 await call('teacher-portfolio',teacherHeaders,annual);await call('teacher-portfolio',scoped(1,teacherHeaders),p1);await call('teacher-portfolio',scoped(2,teacherHeaders),p2);await call('teacher-portfolio',scoped(2,teacherHeaders),p1,409);
 const portfolioUrl='teacher-portfolio?teacher='+teacher.id+'&year=2026-2027',pf1=await get(portfolioUrl,scoped(1)),pf2=await get(portfolioUrl,scoped(2)),allPortfolio=await get(portfolioUrl);
 assert.deepEqual(pf1.rows.map(r=>r.id),[p1.id]);assert.deepEqual(pf2.rows.map(r=>r.id),[p2.id]);assert.deepEqual(pf1.sharedRows.map(r=>r.id),[annual.id]);assert.deepEqual(pf2.sharedRows.map(r=>r.id),[annual.id]);assert.equal(allPortfolio.rows.length,3);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_academic_object_scope WHERE school=$1',[school])).rows[0].n,4);
 console.log('HANI_EXACT_REVIEWED_TERM_FILTER_NATIVE_TAG_AND_LEDGER_PRESERVATION_PASS');
 }finally{if(server)await new Promise(r=>server.close(r));await pool.end();}
});
