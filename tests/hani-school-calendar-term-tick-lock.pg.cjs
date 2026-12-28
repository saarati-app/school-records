'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg');
test('concurrent actual reviewed term revision and automatic attendance tick serialize term before calendar without deadlock',{timeout:20000},async testContext=>{
 const dsn=new URL(process.env.HANI_CALENDAR_TICK_DB);assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.username,'hani_test');assert.equal(dsn.pathname,'/hani_calendar_tick_test');
 const pool=new Pool({connectionString:dsn.href,statement_timeout:8000,application_name:'calendar-tick-synthetic'}),root=path.join(__dirname,'..');let blocker;
 const school='calendar-tick-fixture',m={id:'calendar-tick-manager',school,role:'manager'},terms=require('../server-development/academic-terms.cjs').open(pool),stage=require('../server-development/legacy-stage.cjs').open(pool),store=require('../server-development/student-store.cjs').open(pool,{reviewedCalendar:true,reviewedTerms:true});
 const wait=async(n)=>{for(let k=0;k<100;k++){const r=await pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND wait_event='advisory' AND query LIKE '%academic-terms%'");if(r.rows[0].n>=n)return; // some driver versions only show the parameterized statement
 const x=await pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND wait_event='advisory' AND query LIKE '%hashtextextended%'");if(x.rows[0].n>=n)return;await new Promise(r=>setTimeout(r,20));}throw Error('Expected blocked transactions not observed');};
 try{
  for(const f of ['schema','sessions','legacy-stage','staff-account-binding','academic-terms','student-schema','student-period-workflow','daily-device','school-calendar','migrations/project-owner-grant'])await pool.query(fs.readFileSync(path.join(root,'server-development',f+'.sql'),'utf8'));
  await pool.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[m.id,school,m.role]);await pool.query("INSERT INTO hani_project_owner_grant(singleton,account,school,enabled) VALUES(true,$1,$2,true)",[m.id,school]);
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة اختبار التزامن',director:'مدير تجريبي',year:'١٤٤٨',staff:[],students:[],events:[],letters:[],meetings:[],duties:[]}});
  // The tick's clock is deterministic within this disposable test process only.
  testContext.mock.method(Date,'now',()=>Date.parse('2026-12-28T10:30:00+03:00'));const today=new Date(Date.now()+10800000).toISOString().slice(0,10);assert.equal(today,'2026-12-28');
  const add=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+86400000*n).toISOString().slice(0,10),first={expectedAccount:m.id,academicYear:'1448',semester:1,from:add(today,-10),to:add(today,1),expectedRevision:0,reviewed:true};
  await terms.save(m,first);await terms.save(m,{expectedAccount:m.id,academicYear:'1448',semester:2,from:add(today,5),to:add(today,25),expectedRevision:0,reviewed:true});
  blocker=await pool.connect();await blocker.query('BEGIN');await blocker.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['academic-terms:'+school]);
  const mutation=terms.save(m,{...first,to:add(today,2),expectedRevision:1});await wait(1);
  const tick=store.periodWorkflowTick();await wait(2);
  const probe=await blocker.query('SELECT pg_try_advisory_xact_lock(hashtext($1),193822) AS ok',[school]);assert.equal(probe.rows[0].ok,true,'auto tick must not hold calendar while blocked on reviewed term');
  await blocker.query('COMMIT');blocker.release();blocker=null;const result=await Promise.allSettled([mutation,tick]);assert.deepEqual(result.map(x=>x.status),['fulfilled','fulfilled'],JSON.stringify(result));assert.equal(result[0].value.revision,2);assert.equal((await terms.resolve(m,{academicYear:'1448',semester:1})).to,add(today,2));
  console.log('CALENDAR_REAL_TERM_MUTATION_AUTOMATIC_TICK_LOCK_ORDER_PASS');
 }finally{if(blocker){await blocker.query('ROLLBACK').catch(()=>{});blocker.release()}await pool.end();}
});
