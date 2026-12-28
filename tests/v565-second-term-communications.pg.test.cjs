'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg');
const {serve,sessions}=require('../server-development/sequential-http.cjs');
test('authenticated pilot notices and student messages retain privacy, exact term, publish dates and originals',{timeout:90000},async()=>{
 const db=new URL(process.env.HANI_COMMUNICATION_TERM_DB);assert.equal(db.pathname,'/hani_communication_term');assert.equal(db.username,'hani_test');assert.ok(db.hostname==='127.0.0.1'||process.env.GITHUB_ACTIONS==='true'&&db.hostname==='postgres');
 const pool=new Pool({connectionString:db.href}),auth=sessions(pool),terms=require('../server-development/academic-terms.cjs').open(pool),students=require('../server-development/student-store.cjs').open(pool),records=require('../server-development/sequential-store.cjs').open(pool);
 let server,clock=new Date('2026-12-24T10:00:00+03:00');const notices=require('../server-development/school-notices.cjs').open(pool,{clock:()=>clock}),generation='a'.repeat(40),school='comm-school',date1='2026-12-24',date2='2027-01-17',gap='2027-01-10',pass='SyntheticComm!234';
 const m={id:'comm-m',role:'manager'},t={id:'comm-t',role:'teacher'},p={id:'comm-p',role:'parent'},foreign={id:'comm-f',role:'teacher'},foreignManager={id:'comm-fm',role:'manager'},other={id:'comm-o',role:'parent'},supervisor={id:'comm-s',role:'supervisor'},student={id:'comm-student',role:'student'};
 const ranges=[{academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'},{academicYear:'1448',semester:2,from:'2027-01-17',to:'2027-06-24'}];
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','student-schema.sql','student-period-workflow.sql','daily-device.sql','school-notices.sql','academic-terms.sql'])await pool.query(fs.readFileSync(path.join(__dirname,'../server-development',f),'utf8'));
  for(const x of [m,t,p,foreign,foreignManager,other,supervisor,student]){await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[x.id,[foreign,foreignManager].includes(x)?'foreign-school':school,x.role]);if(x!==student)await auth.provision(x.id,pass);}
  for(const r of ranges)for(const manager of [m,foreignManager])await terms.save(manager,{...r,expectedAccount:manager.id,expectedRevision:0,reviewed:true});
  await students.profile(m,student.id,'Synthetic pupil',1,'A');
  for(const date of [date1,date2])await students.create(m,student.id,date,[{period:1,start:420,end:455,subject:'Science',teacher:t.id}]);
  await pool.query('INSERT INTO hani_sign_parent_links(school,student,parent,approved_by) VALUES($1,$2,$3,$4)',[school,student.id,p.id,m.id]);
  server=serve(records,auth,null,{cleanCutover:true,secondTermPortfolio:true,secondTermRecords:true,cleanGeneration:generation,allowInsecureDevelopment:true,academicTerms:terms,schoolNotices:notices,studentStore:students});
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});const url='http://127.0.0.1:'+server.address().port+'/api/signing/';
  const cookies=new Map();for(const a of [m,t,p,other,foreign,foreignManager,supervisor]){const r=await fetch(url+'role-login',{method:'POST',headers:{'content-type':'application/json','x-hani-role':a.role,'x-hani-clean-client':'1','x-hani-clean-generation':generation},body:JSON.stringify({account:a.id,password:pass,expectedRole:a.role})});assert.equal(r.status,200,await r.clone().text());cookies.set(a.id,r.headers.get('set-cookie').split(';')[0]);}
  const call=async(a,sem,route,body,want=200)=>{const h={'x-hani-role':a.role,'x-hani-academic-year':'1448','x-hani-semester':String(sem),'x-hani-clean-client':'1','x-hani-clean-generation':generation,'cookie':cookies.get(a.id)};const res=await fetch(url+route,body===undefined?{headers:h}:{method:'POST',headers:{...h,'content-type':'application/json'},body:JSON.stringify(body)});assert.equal(res.status,want,route+' '+a.role+' term '+sem+' '+(await res.clone().text()).slice(0,500));return res;};
  const get=async(a,sem,route)=>(await call(a,sem,route)).json(),post=async(a,sem,route,body,want=200)=>(await call(a,sem,route,body,want)).json();
  const bytes=Buffer.from('%PDF-1.4\n synthetic communications attachment\n%%EOF'),attachment={name:'synthetic.pdf',type:'application/pdf',data:bytes.toString('base64')};
  const input=(title,date)=>({title,body:'Synthetic notice',from:date,through:date,audienceTeacher:true,audienceParent:true,published:true,attachments:[attachment]});
  const n1=await post(m,1,'school-notices',input('First notice',date1)),n2=await post(m,2,'school-notices',input('Second notice',date2));
  const file=(n)=>'school-notices/files/'+n.id+'/'+n.attachments[0].id;
  assert.deepEqual((await get(m,1,'school-notices')).items.map(x=>x.id),[n1.id]);assert.deepEqual((await get(m,2,'school-notices')).items.map(x=>x.id),[n2.id]);
  assert.deepEqual((await get(t,1,'school-notices')).items.map(x=>x.id),[n1.id]);assert.deepEqual((await get(t,2,'school-notices')).items,[]);assert.deepEqual((await get(p,2,'school-notices')).items,[]);
  await call(m,2,file(n1),undefined,404);await call(t,2,file(n1),undefined,404);assert.deepEqual(Buffer.from(await (await call(t,1,file(n1))).arrayBuffer()),bytes);
  await call(m,1,'school-notices',input('Crossed notice',date2),409);await call(m,2,'school-notices',{...input('Crossed range',date2),from:gap},409);
  await call(m,2,'school-notices',{...input('Moved old notice',date2),id:n1.id,revision:n1.revision},409);
  await call(m,1,'school-notices',{...input('Date moved',date2),id:n1.id,revision:n1.revision},409);
  await call(t,2,'school-notices',input('Forbidden teacher',date2),403);await call(supervisor,2,'school-notices',undefined,403);
  // Scope and publication timing remain independent. Both are mandatory for recipients.
  clock=new Date(date2+'T10:00:00+03:00');assert.deepEqual((await get(t,1,'school-notices')).items,[]);assert.deepEqual((await get(t,2,'school-notices')).items.map(x=>x.id),[n2.id]);assert.deepEqual((await get(p,2,'school-notices')).items.map(x=>x.id),[n2.id]);assert.deepEqual((await get(foreign,2,'school-notices')).items,[]);await call(foreign,2,file(n2),undefined,404);assert.deepEqual(Buffer.from(await (await call(p,2,file(n2))).arrayBuffer()),bytes);
  await call(t,1,file(n2),undefined,404);await call(m,1,file(n2),undefined,404);
  await call(m,2,'school-notices',{...input('Gap',gap),id:n2.id,revision:n2.revision},409);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_school_notices WHERE school=$1',[school])).rows[0].n,2);
  console.log('NOTICES_REAL_SESSIONS_TERM_PRIVACY_AND_PUBLISH_TIME_PASS');
  // Messages use the original student-day even when a reply supplies no date.
  const message=(date,body)=>({student:student.id,date,period:1,recipient:p.id,body,attachments:[attachment]});
  const a=await post(t,1,'attendance/messages',message(date1,'First message'),201),bPayload={...message(date2,'Second message'),requestId:'11111111-1111-4111-8111-111111111111'},b=await post(t,2,'attendance/messages',bPayload,201);assert.equal((await post(t,2,'attendance/messages',bPayload,201)).id,b.id);
  await call(t,2,'attendance/messages',message(date1,'Crossed message'),409);await call(t,1,'attendance/messages',message(gap,'Gap message'),409);
  await call(m,2,'attendance/message-decision',{id:a.id,decision:'approved'},409);await call(m,1,'attendance/message-decision',{id:b.id,decision:'approved'},409);
  await call(t,2,'attendance/message-decision',{id:b.id,decision:'approved'},403);
  assert.equal((await get(p,2,'attendance/messages')).length,0);
  await post(m,1,'attendance/message-decision',{id:a.id,decision:'approved'});await post(m,2,'attendance/message-decision',{id:b.id,decision:'approved'});
  assert.deepEqual((await get(p,1,'attendance/messages')).map(x=>x.id),[a.id]);const pm2=await get(p,2,'attendance/messages');assert.deepEqual(pm2.map(x=>x.id),[b.id]);assert.equal(pm2[0].day,date2);assert.deepEqual(await get(other,2,'attendance/messages'),[]);
  const msgFile='attendance/message-file/'+b.id+'/'+pm2[0].attachments[0].id;
  await call(other,2,msgFile,undefined,404);await call(foreign,2,msgFile,undefined,404);await call(p,1,msgFile,undefined,409);assert.deepEqual(Buffer.from(await (await call(p,2,msgFile)).arrayBuffer()),bytes);
  await call(p,1,'attendance/message-seen',{id:b.id},409);assert.equal((await get(p,2,'attendance/messages'))[0].seen_at,null);await post(p,2,'attendance/message-seen',{id:b.id});assert.ok((await get(p,2,'attendance/messages'))[0].seen_at);
  await call(p,2,'attendance/messages',{replyTo:a.id,body:'Wrong term reply'},409);
  const reply=await post(p,2,'attendance/messages',{replyTo:b.id,body:'Synthetic reply'},201);assert.equal(reply.reply_to,b.id);assert.equal(reply.day,date2);await call(m,1,'attendance/message-decision',{id:reply.id,decision:'approved'},409);await post(m,2,'attendance/message-decision',{id:reply.id,decision:'approved'});
  assert.deepEqual(new Set((await get(t,2,'attendance/messages')).map(x=>x.id)),new Set([b.id,reply.id]));assert.deepEqual((await get(t,1,'attendance/messages')).map(x=>x.id),[a.id]);
  const targets=await get(t,2,'attendance/message-targets?date='+date2);assert.equal(targets.length,1);await call(t,1,'attendance/message-targets?date='+date2,undefined,409);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_student_messages WHERE school=$1',[school])).rows[0].n,3);
  // A school manager cannot move a notice already stored inside approved bounds. The final-day notice alone prevents shrinking the end.
  await post(m,2,'school-notices',input('Boundary notice',ranges[1].to));
  await assert.rejects(terms.save(m,{...ranges[1],to:'2027-06-23',expectedAccount:m.id,expectedRevision:1,reviewed:true}),{status:409});
  assert.equal((await terms.resolve(m,ranges[1])).to,ranges[1].to);
  console.log('MESSAGES_REAL_SESSIONS_CANONICAL_DATE_SCOPE_AND_RECIPIENT_PRIVACY_PASS');
 }finally{if(server){server.closeAllConnections?.();await new Promise(r=>server.close(r));}await pool.end();}
});
