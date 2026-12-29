'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{PDFDocument}=require('pdf-lib'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),digest=b=>createHash('sha256').update(b).digest('hex'),termsModule=require('../server-development/academic-terms.cjs'),policy=require('../server-development/sequential-policy.cjs');
const ink={version:1,legacy:false,strokes:[{width:0.02,points:[[0.1,0.2],[0.5,0.6],[0.8,0.3]]}]};
test('recovered exam control actual isolated PostgreSQL signed chain and official identity boundary',{timeout:180000},async()=>{
 const dsn=new URL(process.env.HANI_EXAM_RECORDS_RECOVERY_DB||'http://invalid');assert.equal(dsn.protocol,'postgresql:');assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.username,'hani_test');assert.equal(dsn.pathname,'/hani_exam_control_records_recovery');
 const original=fs.readFileSync(process.env.HANI_EXAM_ORIGINAL_PDF),pool=new Pool({connectionString:dsn.href,max:4});
 const school='exam-records-recovery-fixture',m={id:'rec-manager',school,role:'manager'},t1={id:'rec-teacher-1',school,role:'teacher'},t2={id:'rec-teacher-2',school,role:'teacher'},t3={id:'rec-teacher-3',school,role:'teacher'},supervisor={id:'rec-supervisor',school,role:'supervisor'},parent={id:'rec-parent',school,role:'parent'},other={id:'rec-other',school:'exam-records-other-fixture',role:'manager'};
 try{
  // Require pristine disposable DB. No production or shared URL accepted.
  assert.equal((await pool.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'")).rows[0].n,0);
  for(const f of ['schema','sessions','account-login-name','legacy-stage','staff-account-binding','student-schema','academic-terms','daily-device','notification-receipts','manager-identity','student-official-identity','exam-control'])await pool.query(fs.readFileSync(path.join(root,'server-development',f+'.sql'),'utf8'));
  const auth=require('../server-development/sequential-http.cjs').sessions(pool),terms=termsModule.open(pool),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),store=require('../server-development/sequential-store.cjs').open(pool,{numbering:true}),svc=require('../server-development/exam-control.cjs').open(pool,{today:()=> '2027-01-06'});
  for(const a of [m,t1,t2,t3,supervisor,parent,other]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[a.id,a.school,a.role]);await auth.provision(a.id,'SyntheticExamRecovery12345');}
  for(const a of [m,other])for(const [semester,from,to] of [[1,'2026-08-23','2027-01-06'],[2,'2027-01-10','2027-06-24']])await terms.save(a,{expectedAccount:a.id,academicYear:'1448',semester,from,to,expectedRevision:0,reviewed:true});
  const scope=await terms.resolve(m,{academicYear:'1448',semester:1}),second=await terms.resolve(m,{academicYear:'1448',semester:2}),foreign=await terms.resolve(other,{academicYear:'1448',semester:1});
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة تجريبية',director:'مدير تجريبي',year:'١٤٤٨',sem12:1,staff:[{id:'raw-t1',name:'معلم تجريبي أ',roles:['معلم']},{id:'raw-t2',name:'معلم تجريبي ب',roles:['معلم']},{id:'raw-t3',name:'معلم تجريبي ج',roles:['معلم']}],students:[],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
  for(const [raw,t] of [['raw-t1',t1],['raw-t2',t2],['raw-t3',t3]])await pool.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,raw,t.id,m.id]);
  const pupils=[1,1,2,2,5,6].map((grade,i)=>({id:'rec-student-'+(i+1),name:'طالب تجريبي '+(i+1),grade}));
  for(const p of pupils){await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'student')",[p.id,school]);await pool.query("INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES($1,$2,$3,$4,'أ')",[school,p.id,p.name,p.grade]);}
  // Real original bytes enter the service from blank; no hardcoded schedule.
  assert.equal((await svc.list(m,scope)).schedules.length,0);
  const file={name:'original-schedule.pdf',type:'application/pdf',data:original.toString('base64')};
  const preview=await svc.preview(m,scope,{expectedAccount:m.id,round:'first',file});
  assert.equal(preview.sourceSha256,digest(original));assert.equal(preview.rows.length,5);assert.equal(preview.rows.reduce((n,r)=>n+r.subjects.length,0),12);assert.equal(preview.rows.reduce((n,r)=>n+r.subjects.filter(s=>s.central).length,0),6);
  assert.equal((await svc.list(m,scope)).schedules.length,0);
  await svc.approve(m,scope,{expectedAccount:m.id,round:'first',file,reviewed:true,sourceSha256:preview.sourceSha256,expectedRevision:0});
  assert.equal(digest((await svc.source(m,scope,'first')).bytes),digest(original));
  const src=await svc.setup(m,scope,'first');assert.equal(src.setup,null);
  const conf={head:t3.id,observer:t2.id,audit:t3.id,committees:[{number:'9',room:'قاعة تجريبية',students:src.students.map(s=>s.id),monitor:t1.id,overrides:[]}],assignments:src.entries.map(e=>({entry:e.id,questionTeacher:e.central?null:t1.id,corrector:t1.id,reviewer:t2.id,recorder:t3.id}))};
  const initial=await svc.saveSetup(m,scope,'first',{expectedAccount:m.id,scheduleRevision:src.scheduleRevision,expectedRevision:0,config:conf});assert.equal(initial.projection.envelopes.length,12);
  const period=initial.projection.daily.find(r=>r.committees.some(cm=>cm.exams.some(e=>e.grade===1&&e.count===2))),cm=period.committees[0],exam=cm.exams.find(e=>e.grade===1),pupil=exam.students[0];
  const base={expectedAccount:m.id,scheduleRevision:initial.scheduleRevision,setupRevision:initial.setup.revision,date:period.date,stampRevision:null};
  const issue=async (action,b={})=>svc.issue(m,scope,'first',{...base,action,...b});
  const created=async (action,b={})=>{const result=await issue(action,b),current=result.issuedRecords.filter(r=>r.examKind===action&&!r.approved&&!r.cancelled);assert.equal(current.length,1,JSON.stringify(current));return current[0];};
  const read=(id)=>store.read(m,id);
  const signAll=async(ref)=>{let r=await read(ref.id);for(const s of r.slots){const who=[m,t1,t2,t3].find(x=>x.id===s.account);assert.ok(who);r=await store.change(who,r.id,r.version,'sign',{slot:s.id,ink,method:'remote',size:1},scope);}assert.ok(r.approval);assert.ok(policy.verify(r));const archive=await pool.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,r.version]);assert.equal(archive.rowCount,1);assert.equal(archive.rows[0].approval_digest,r.approval.digest);assert.equal(archive.rows[0].byte_digest,digest(archive.rows[0].pdf));assert.ok((await PDFDocument.load(archive.rows[0].pdf)).getPageCount()>=1);return r;};
  const assignment=await issue('assignments');assert.equal(assignment.issuedRecords.filter(r=>r.examKind==='assignment').length,3);
  const assigned=assignment.issuedRecords.find(r=>r.teacher===t1.id);await assert.rejects(store.read(t1,assigned.id),e=>[403,404].includes(e.status));const signedAssignment=await signAll(assigned);assert.ok((await store.read(t1,signedAssignment.id)).approval);
  assert.ok(signedAssignment.cleanDocument.fields.tasks.some(x=>x.code.startsWith('question:')));
  assert.equal((await issue('assignments')).issuedRecords.filter(r=>r.examKind==='assignment').length,3);
  const meeting=(await issue('meeting',{meetingKind:'preparation',agenda:'جدول أعمال تجريبي',recommendations:'توصية تجريبية',decisions:'قرار تجريبي',place:'مكتب المدير',attendees:[t1.id,t2.id]})).issuedRecords.find(r=>r.examKind==='meeting');await signAll(meeting);
  const rawAttendance={student:pupil.id,date:period.date,dayDecision:'absent',slots:[]};
  await pool.query('INSERT INTO hani_student_days(school,student,day,version,state) VALUES($1,$2,$3,1,$4::jsonb)',[school,pupil.id,period.date,JSON.stringify(rawAttendance)]);
  const readAttendance=async()=>JSON.stringify((await pool.query('SELECT state,version FROM hani_student_days WHERE school=$1 AND student=$2 AND day=$3',[school,pupil.id,period.date])).rows[0]),before=await readAttendance();
  const target={slot:period.date+'T'+period.start,committee:cm.number,entry:exam.entry,student:pupil.id,attendanceVersion:1,reviewed:true,reason:'واقعة اختبار تجريبية'};
  await assert.rejects(issue('absence',{...target,attendanceVersion:0}),e=>e.status===409);
  const absence=await signAll(await created('absence',target));assert.equal(await readAttendance(),before);
  const n=t=>Number(t.split(':')[0])*60+Number(t.split(':')[1]),clock=x=>String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0'),start=n(period.start),end=n(period.end);
  await assert.rejects(issue('late',{...target,actualTime:clock(start+15),admissionDecision:'admitted',anyStudentExited:true}),e=>e.status===409);
  await assert.rejects(issue('late',{...target,actualTime:clock(start+15),admissionDecision:'admitted',anyStudentExited:false}),e=>e.status===409);
  const late=await signAll(await created('late',{...target,actualTime:clock(start+15),admissionDecision:'not-admitted',anyStudentExited:false}));assert.ok(late.approval);
  const commonNoor={...target,gradeType:'exam',previousMark:10,correctedMark:12,maximumMark:20,reviewDecision:'recommend',evidenceReference:'مرجع تجريبي',committeeMembers:[{role:'subject',account:t2.id}]};
  const grad=await signAll(await created('grade-adjustment',commonNoor));assert.equal(grad.slots.length,2);assert.ok(await store.read(t2,grad.id));for(const who of [t1,parent,supervisor,other])await assert.rejects(store.read(who,grad.id),e=>[403,404].includes(e.status));
  const {previousMark,gradeType,...excuseCommon}=commonNoor;
  const excuse=await signAll(await created('excused-absence',{...excuseCommon,excuseDecision:'accepted',excuseReference:'قرار عذر تجريبي',excuseDate:period.date,committeeMembers:[{role:'subject',account:t2.id},{role:'counselor',account:t3.id}]}));assert.equal(excuse.cleanDocument.fields.excuse.absenceRecord,absence.id);assert.equal(excuse.slots.length,3);
  // Explicit identity export; no identifier copied to source record or signed bytes.
  await pool.query('INSERT INTO hani_student_official_identity(school,student,civil_id,updated_by) VALUES($1,$2,$3,$4)',[school,pupil.id,'1000000001',m.id]);
  const req={expectedAccount:m.id,version:grad.version,confirmOfficialIdentityExport:true};await assert.rejects(svc.noorIdentity(t2,scope,grad.id,{...req,expectedAccount:t2.id}),e=>[403,409].includes(e.status));await assert.rejects(svc.noorIdentity(m,second,grad.id,req),e=>e.status===409);
  const identityPdf=await svc.noorIdentity(m,scope,grad.id,req);assert.ok((await PDFDocument.load(identityPdf)).getPageCount()>0);assert.ok(!JSON.stringify(grad).includes('1000000001'));assert.equal((await pool.query("SELECT count(*)::int n FROM hani_sign_audit WHERE record=$1 AND action='export-exam-noor-private-identity'",[grad.id])).rows[0].n,1);
  await assert.rejects(store.cleanModify(m,absence.id,{expectedAccount:m.id,version:absence.version,action:'cancel',reason:'اختبار الإلغاء'},scope),e=>e.status===409);
  const handover=(await issue('handover',{operation:'return',slot:target.slot,committee:target.committee,actualTime:clock(end+10),notes:'غاب طالب حسب الواقعة',counts:cm.exams.map(e=>({entry:e.entry,actual:e.entry===exam.entry?e.count-1:e.count}))})).issuedRecords.find(r=>r.examKind==='handover');const returned=await signAll(handover);
  const physicalBase={slot:target.slot,committee:cm.number,entry:exam.entry,reviewed:true,actualCount:exam.count-1,absentCount:1,missingCount:0,notes:''};
  await assert.rejects(issue('physical',{...physicalBase,physicalStage:'review',actualTime:clock(end+30),returnTime:clock(end+35)}),e=>e.status===409);
  const phases=[['opening',start-15,start-10],['observation',start,end],['receipt',end,end+5],['correct',end+15,end+20],['review',end+25,end+30],['audit',end+35,end+40],['record',end+45,end+50],['director',end+55,end+60]];
  for(const [physicalStage,from,to] of phases){const extra=physicalStage==='opening'?{actualCount:exam.count,absentCount:0,sealIntact:true}:physicalStage==='receipt'?{studentReceipts:exam.students.map(x=>({student:x.id,status:x.id===pupil.id?'absent':'received',exitTime:x.id===pupil.id?'':clock(end),note:''}))}:{};const rec=await signAll(await created('physical',{...physicalBase,physicalStage,actualTime:clock(from),returnTime:clock(to),...extra}));assert.equal(rec.cleanDocument.fields.stage,physicalStage);}
  assert.equal((await svc.setup(m,scope,'first')).projection.physicalStages.length,8);assert.equal(await readAttendance(),before);
  await assert.rejects(store.cleanModify(m,returned.id,{expectedAccount:m.id,version:returned.version,action:'cancel',reason:'اختبار الإلغاء'},scope),e=>e.status===409);
  assert.equal((await svc.list(other,foreign)).schedules.length,0);assert.equal((await svc.list(m,second)).schedules.length,0);await assert.rejects(svc.list(t1,scope),e=>e.status===403);
  assert.ok((await PDFDocument.load(await svc.documents(m,scope,'first','plans'))).getPageCount()>0);
  console.log('EXAM_RECOVERY_ORIGINAL_PDF_ACTUAL_PG_SIGNED_ASSIGNMENTS_MEETING_ABSENCE_LATE_NOOR_PRIVATE_IDENTITY_PHYSICAL8_ARCHIVE_SOURCE_UNCHANGED_SCOPE_PASS');
 }finally{await pool.end();}
});
