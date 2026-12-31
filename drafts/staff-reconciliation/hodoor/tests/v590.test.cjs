'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../server/reconcile.cjs'), {read}=require('../server/v590.cjs');
const school='hani-acceptance-synthetic', day='2027-01-03';
function prepare(role='teacher',options={}){
 const actor={id:role==='teacher'?'t1':'mgr',role,school},sqls=[];
 const store=core.ingest(core.newStore(),{attendance:[{teacher:'t1',day,state:'present',arrival:'07:15',departure:'11:33'}]}).store;
 const approval={effective:day,reference:{schema:'hani-timetable-preparation-v2',periods:[{kind:'assembly',start:'06:45',end:'07:00'},{kind:'lesson',start:'07:00',end:'11:33'}],grades:[{lessons:Array.from({length:5},()=>[null,'S'])}]}};
 const c={release(){},async query(sql,args){
  sqls.push(sql);let rows=[];
  if(sql.includes('current_database()'))rows=options.foreign?[]:[actor];
  else if(sql.startsWith('SELECT id,school'))rows=[actor];
  else if(sql.includes('LATERAL'))rows=[{id:'t1',label:'معلم تجريبي'}];
  else if(sql.startsWith('SELECT id FROM'))rows=[{id:'t1'}];
  else if(sql.includes('FROM hani_academic_terms')){assert.deepEqual(args,[school,'1448',1]);rows=[{termFrom:'2026-12-01',termTo:'2027-02-01'}]}
  else if(sql.startsWith('SELECT r.record_key'))rows=[...store.observations].map(([record_key,payload])=>({record_key,payload,source_type:'attendance'}));
  else if(sql.includes('v5ApprovedTimetableReference'))rows=[{approval}];
  else if(sql.includes('hani_staff_evidence'))rows=[];
  else if(sql.includes('hani_school_calendar_events'))rows=options.closed?[{state:'active',from_day:day,to_day:day,day_mode:'holiday',kind:'official',nonworking:true}]:[];
  else if(!/^(BEGIN|COMMIT|ROLLBACK|SELECT event_key)/.test(sql))throw Error('Unexpected SQL');
  return {rows,rowCount:rows.length}
 }};
 return {sqls,run:(query='',kind='report',method='GET')=>read({connect:async()=>c},{method,url:'/api/signing/staff-reconciliation/hodoor/'+kind+'?financialYear=2027'+query,headers:{'x-hani-academic-year':'1448','x-hani-semester':'1'}},actor,kind)};
}
test('V5 reviewed term, annual scope, bound label and approved school time',async()=>{
 const f=prepare(),r=await f.run();assert.equal(r.label,'معلم تجريبي');assert.equal(r.timeReport[0].incidents[0].مدة,30);
 assert(!JSON.stringify(r).includes('t1'));assert.equal(f.sqls.at(-1),'COMMIT');
 assert.equal((await prepare('teacher',{closed:true}).run()).timeReport.length,0);
});
test('V5 denies other teachers, foreign DBs, parent, writes and duplicate selectors',async()=>{
 for(const promise of [prepare().run('&teacher=t2'),prepare().run('','roster'),prepare('parent').run(),prepare('manager',{foreign:true}).run(),prepare().run('','report','POST'),prepare().run('&financialYear=2026')])await assert.rejects(promise);
});
test('manager uses only bound teachers',async()=>{
 const f=prepare('manager');assert.equal((await f.run('','roster')).teachers.length,1);
 assert.equal((await f.run('&teacher=t1')).timeReport.length,1);await assert.rejects(f.run('&teacher=t2'));
});
