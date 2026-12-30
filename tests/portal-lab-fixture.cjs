'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const S=path.join(__dirname,'../server-development'),load=n=>require(path.join(S,n+'.cjs'));
const SCHOOL='hani-portal-lab-synthetic', MANAGER='lab-manager';
const release='f2197b9e0bdda8f7e212f2c216c584b6c8ac2850';
const ink={version:1,legacy:false,strokes:[{width:.014,points:[[.1,.45],[.25,.2],[.4,.65],[.78,.3]]}]};
const schemas=['schema','sessions','supervisor-share-duration','account-login-name','legacy-stage','staff-account-binding','student-schema','student-period-workflow','student-period-replay','daily-device','notification-receipts','school-notices','teacher-portfolio','academic-terms','student-day-closure','manager-identity','supervisor-reviews','director-portfolio','school-authority','school-authority-coverage','authority-review','student-official-identity'];
async function bootstrap(pool){
 const db=(await pool.query('SELECT current_database() AS db')).rows[0].db;if(db!=='hani_portal_lab')throw Error('Dedicated lab database required');
 const tables=(await pool.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='public'")).rows[0].n;
 const auth=load('sequential-http').sessions(pool),stage=load('legacy-stage').open(pool),accounts=load('account-admin').open(pool),terms=load('academic-terms').open(pool),identity=load('manager-identity').open(pool),students=load('student-store').open(pool,{boundRoster:true,requireApprovalStamp:true});
 if(!tables){
  for(const f of schemas)await pool.query(fs.readFileSync(path.join(S,f+'.sql'),'utf8'));
  await pool.query(fs.readFileSync(path.join(__dirname,'../drafts/staff-reconciliation/staff-evidence-schema.sql'),'utf8'));
  const m={id:MANAGER,role:'manager',school:SCHOOL}; await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$2,'manager')",[m.id,m.school]); await auth.provision(m.id,'SyntheticLabFixture2026A!');
  await terms.save(m,{expectedAccount:m.id,academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07',expectedRevision:0,reviewed:true});
  await identity.save(m,{expectedAccount:m.id,revision:0,signature:ink,stamp:null});
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة المختبر التجريبية',director:'مدير تجريبي',year:'١٤٤٨',staff:[{id:'lab-staff-1',name:'معلم تجريبي أول',roles:['معلم']},{id:'lab-staff-2',name:'معلم تجريبي ثانٍ',roles:['معلم','وكيل المدرسة']},{id:'lab-staff-3',name:'معلم تجريبي ثالث',roles:['معلم']},{id:'lab-staff-4',name:'معلم تجريبي رابع',roles:['معلم']}],events:[],meetings:[],duties:[],letters:[],students:[],plans:{},archives:[],late:[],serial:1}});
  const teachers=[]; for(let i=1;i<=4;i++){ const b=await stage.bindTeacher(m,{revision:(await stage.read(m)).revision,expectedAccount:m.id,source:'lab-staff-'+i,generate:true,loginName:'lab-teacher-'+i,password:'SyntheticLabFixture2026A!'}); teachers.push(b.target); }
  const parent='lab-parent',pupil='lab-pupil';await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ($1,$3,'parent'),($2,$3,'student')",[parent,pupil,SCHOOL]);await auth.provision(parent,'SyntheticLabFixture2026A!');await students.profile(m,pupil,'طالب تجريبي',1,'أ');
  await pool.query('INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES($1,$2,$3,$4)',[parent,pupil,SCHOOL,m.id]);
  for(let weekday=0;weekday<5;weekday++){let rows=['لغتي','رياضيات','علوم','لغتي'].map((subject,i)=>({period:i+1,start:420+i*45,end:460+i*45,subject,teacher:teachers[(i+weekday)%4]}));await students.timetable(m,1,'أ',weekday,'2026-08-23',rows);}
  const supervisor=await accounts.change(m,{action:'shared-supervisor',expectedManager:m.id,enabled:true});
  await pool.query('CREATE TABLE lab_identity_slots(slot text PRIMARY KEY, account text NOT NULL REFERENCES hani_sign_accounts(id))');
  for(const [slot,account] of Object.entries({manager:m.id,t1:teachers[0],t2:teachers[1],t3:teachers[2],t4:teachers[3],parent,supervisor:supervisor.account}))await pool.query('INSERT INTO lab_identity_slots VALUES($1,$2)',[slot,account]);
 }
 const bad=(await pool.query('SELECT count(*)::int AS n FROM hani_sign_accounts WHERE school<>$1',[SCHOOL])).rows[0].n;if(bad)throw Error('Non-lab account found, refusing');
 const list=(await pool.query('SELECT s.slot,a.id,a.role FROM lab_identity_slots s JOIN hani_sign_accounts a ON s.account=a.id WHERE a.school=$1',[SCHOOL])).rows; if(list.length!==7)throw Error('Lab seed incomplete');
 const roster=Object.fromEntries(list.map(x=>[x.slot,{id:x.id,role:x.role,school:SCHOOL}]));
 const officialIdentity=load('student-official-identity').open(pool);await officialIdentity.ready();
 const staffLedger=load('staff-ledger').open(pool,{boundRoster:true,numbering:true,requireApprovalStamp:true,authorityEnabled:true});const authority=load('school-authority-runtime').open(pool,{adapters:load('school-authority-adapters').open(pool,{studentStore:students,staffLedger})});
 const assets=load('start').cleanPublicAssets(path.join(__dirname,'..'),{HANI_PILOT_RELEASE_SHA:release,HANI_PILOT_RELEASE_NUMBER:'54',HANI_CLEAN_GENERATION:release,HANI_PILOT_DEPLOYED_AT:'2026-12-26T11:44:08Z'});
 const records=load('sequential-store').open(pool,{paperAttendance:true,appreciation:true,paperBoundRoster:true,numbering:true,offlineReplay:true,requireApprovalStamp:true,paperAuthority:true,documentAuthority:true});
 const options={cleanCutover:true,cleanGeneration:release,academicTerms:terms,legacyStage:stage,accountAdmin:accounts,studentStore:students,staffLedger,paperAttendance:true,appreciation:true,loginNames:true,allowInsecureDevelopment:true,officialIdentity,managerIdentity:identity,teacherPortfolio:load('teacher-portfolio').open(pool,{boundRoster:true}),directorPortfolio:load('director-portfolio').open(pool,{boundRoster:true}),schoolNotices:load('school-notices').open(pool),supervisorReviews:load('supervisor-reviews').open(pool),notificationInbox:load('notification-inbox').open(pool),numbers:load('document-numbers').open(pool),schoolAuthority:authority,authorityReview:load('authority-review').open(pool),cleanReminders:async a=>{const now=new Date();return {...await load('clean-reminders').forActor(pool,a,now),daily:await load('clean-daily-work').forActor(pool,a,now)};}};
 const qr=await accounts.change({id:MANAGER,school:SCHOOL,role:'manager'},{action:'shared-supervisor',expectedManager:MANAGER,enabled:true});return {auth,assets,records,options,roster,students,qr};
}
module.exports={bootstrap,release};
