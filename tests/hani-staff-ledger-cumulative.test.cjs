'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
const context={module:{exports:{}},require:id=>id==='node:crypto'?require(id):id==='./reviewed-calendar.cjs'?{}:id==='./student-store.cjs'?{open(){return {prepareTx(){throw Error('duplicate must not run waiting')}}}}:(()=>{throw Error('Unexpected dependency '+id)})(),Date,Set,Map,Object,Number,JSON,Error};
vm.runInNewContext(fs.readFileSync(path.join(root,'server-development/staff-ledger.cjs'),'utf8'),context);
const {open,cumulative}=context.module.exports;
test('cumulative date range clips overlap, deduplicates and excludes weekend absence days',()=>{
 const events=[{kind:'absence',from:'2026-12-17',to:'2026-12-21'},{kind:'absence',from:'2026-12-20',to:'2026-12-21',calendarConflict:true},{kind:'late',from:'2026-12-20',to:'2026-12-20'},{kind:'late',from:'2026-12-20',to:'2026-12-20'},{kind:'early-leave',from:'2026-12-21',to:'2026-12-21'}];
 const r=cumulative(events,[{},{}],'2026-12-18','2026-12-21');
 assert.deepEqual(JSON.parse(JSON.stringify(r)),{absenceDays:2,lateDays:1,earlyLeaveDays:1,waitingLessons:2,calendarConflicts:1});
});
function db(){
 const original={event_key:'old-key',teacher:'synthetic-t',kind:'absence',from:'2026-12-20',to:'2026-12-20',note:'synthetic'};
 const calls=[];
 const c={release(){},async query(sql,args){
 calls.push(sql);
 if(['BEGIN','COMMIT','ROLLBACK'].includes(sql)||sql.includes('pg_advisory_xact_lock'))return {rowCount:0,rows:[]};
 if(sql.includes('SELECT id,school,role FROM hani_sign_accounts'))return {rowCount:1,rows:[{id:'m',school:'s',role:'manager'}]};
 if(sql.includes('SELECT id FROM hani_sign_accounts'))return {rowCount:1,rows:[{id:'synthetic-t'}]};
 if(sql.includes('SELECT teacher,kind,from_day'))return {rowCount:0,rows:[]};
 if(sql.includes('SELECT event_key,from_day'))return {rowCount:1,rows:[original]};
 if(sql.includes('SELECT teacher,from_day')){assert.equal(args[1],'old-key');return {rowCount:1,rows:[original]}}
 if(sql.includes('SELECT state FROM hani_sign_records'))return {rowCount:0,rows:[]};
 throw Error('Unexpected work: '+sql);
 }};
 return {ledger:open({connect:async()=>c}),calls};
}
test('a second event key for identical absence is idempotent, no new insert or waiting',async()=>{
 const {ledger,calls}=db();
 const r=await ledger.add({id:'m'},{key:'new-key',teacher:'synthetic-t',kind:'absence',from:'2026-12-20',to:'2026-12-20',note:'synthetic'});
 assert.equal(r.key,'old-key');assert.equal(r.created,false);assert.equal(r.waiting.length,0);
 assert.ok(calls.every(sql=>!sql.startsWith('INSERT')));
});
test('overlapping absence range is refused rather than counted twice',async()=>{
 const {ledger,calls}=db();
 await assert.rejects(ledger.add({id:'m'},{key:'new-key',teacher:'synthetic-t',kind:'absence',from:'2026-12-20',to:'2026-12-21',note:'synthetic'}),{status:409});
 assert.ok(calls.every(sql=>!sql.startsWith('INSERT')));
});
test('waiting for recorded absence avoids busy/full/absent teachers and falls back to manager',()=>{
 const {plan}=require('../server-development/waiting-planner.cjs');
 const date='2026-12-20',slot={period:1,start:420,end:455,subject:'synthetic',teacher:'absent'};
 const full=Array.from({length:24},(_,i)=>({date:'2026-12-'+String(1+Math.floor(i/8)).padStart(2,'0'),periods:[{teacher:'full',start:420+(i%8)*40,end:450+(i%8)*40}]}));
 const staff=[{id:'absent',role:'teacher'},{id:'also-absent',role:'teacher'},{id:'busy',role:'teacher'},{id:'full',role:'teacher'},{id:'m',role:'manager'}];
 const states=[{date,state:{profile:{grade:3,section:'synthetic'},slots:[slot]}},{date,state:{profile:{grade:4,section:'synthetic'},slots:[{...slot,teacher:'busy'}]}}];
 const result=plan({staff,absent:['absent','also-absent'],states,weekly:full,manager:'m',date});
 assert.equal(result.jobs.length,1);assert.equal(result.jobs[0].cover,'m');assert.equal(result.unassigned.length,0);
});
