'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {serve}=require('../server-development/sequential-http.cjs');
const first={academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-07'},second={academicYear:'1448',semester:2,from:'2027-01-17',to:'2027-06-24'};
const rows=[{id:'first',academicScope:first},{id:'second',academicScope:second}];
const {sameTerm,filterRecords}=require('../server-development/academic-terms.cjs');
test('clean-only API selects reviewed term for task, inbox, exact record and rejects activation',async()=>{
 const seen=[],scoped=(scope)=>rows.filter(r=>sameTerm(r.academicScope,scope));
 const auth={verify:async()=>({id:'fixture'}),profile:async()=>({id:'fixture',school:'fixture-school',role:'teacher'})};
 const store={teacherTasks:async(a,s)=>scoped(s),assertAcademicScope:async(a,id,s)=>{seen.push(['exact',id,s]);if(!scoped(s).some(r=>r.id===id))throw Object.assign(Error('Not found'),{status:404});},read:async(a,id)=>rows.find(r=>r.id===id),pdf:async()=>Buffer.from('%PDF-test')};
 const options={cleanCutover:true,academicTerms:{list:async()=>({terms:[first,second]}),resolve:async(a,s)=>sameTerm(first,s)?first:second,save:async()=>{throw Error('Second term write must not be reached');}},allowInsecureDevelopment:true,notificationInbox:{timeline:async(a,o)=>({items:scoped(o.academicScope)}),summary:async(a,o)=>({count:scoped(o.academicScope).length}),opened:async(a,b,o)=>({items:scoped(o.academicScope)})},studentStore:{teacherPeriodTasks:async(a,s)=>[{id:'period'+s.semester}]}};
 const srv=serve(store,auth,null,options);await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+srv.address().port+'/api/signing/';
 const call=(p,term=1,b)=>fetch(url+p,{headers:{Authorization:'Bearer '+'a'.repeat(64),'x-hani-clean-client':'1','x-hani-academic-year':'1448','x-hani-semester':String(term),...(b?{'content-type':'application/json'}:{})},...(b?{method:'POST',body:JSON.stringify(b)}:{})});
 try{
 for(const term of [1,2]){
 const which=term===1?'first':'second',other=term===1?'second':'first';
 assert.deepEqual((await (await call('teacher-tasks',term)).json()).items.map(x=>x.id),[which,'period'+term]);
 assert.deepEqual((await (await call('notification-timeline',term)).json()).items.map(x=>x.id),[which]);
 assert.equal((await (await call('notification-summary',term)).json()).count,1);
 assert.equal((await call('records/'+which,term)).status,200);
 assert.equal((await call('records/'+other,term)).status,404);
 assert.equal((await call('records/'+other+'/pdf?version=1',term)).status,404);
 assert.equal((await call('records/'+other+'/sign',term,{version:1})).status,404);
 }
 assert.equal((await call('academic-terms',1,{semester:2})).status,409);
 const defaultTasks=await fetch(url+'teacher-tasks',{headers:{Authorization:'Bearer '+'a'.repeat(64)}});assert.deepEqual((await defaultTasks.json()).items.map(x=>x.id),['first','period1']);
 assert.ok(seen.some(r=>r[1]==='second'&&r[2].semester===1));
 }finally{srv.closeAllConnections();await new Promise(r=>srv.close(r));}
});
test('record classification preserves explicit immutable terms and exact dated boundaries',async()=>{
 const data=[...rows,{id:'dated1',accountability:{schema:1,from:first.to,to:first.to}},{id:'dated2',waitingDuty:{schema:1,date:second.from}},{id:'cross',accountability:{schema:1,from:first.to,to:second.from}},{id:'untagged'}];
 const c={query:async()=>{throw Error('unexpected DB lookup')}},a={role:'teacher',school:'fixture'};
 assert.deepEqual((await filterRecords(c,a,first,data)).map(r=>r.id),['first','dated1']);
 assert.deepEqual((await filterRecords(c,a,second,data)).map(r=>r.id),['second','dated2']);
});
test('inbox current and receipt history remain in selected term, including pending count and mark-open',async()=>{
 const {identity}=require('../server-development/notification-state.cjs'),{open}=require('../server-development/notification-inbox.cjs');
 const actor={id:'teacher',school:'fixture-school',role:'teacher'};
 const a1={id:'first',slot:'teacher',kind:'signature-request'},a2={id:'second',slot:'teacher',kind:'signature-request'};
 const m1={id:'m1',date:first.to,kind:'message'},m2={id:'m2',date:second.from,kind:'message'};
 const timeless={id:'notice',kind:'message'};const all=[a1,a2,m1,m2,timeless];
 const receipts=all.map(item=>({notification_id:identity(item),item,opened_at:null,completed_at:null,observed_at:new Date('2026-12-20')}));
 const query=async(sql,args)=>{
 if(sql.includes('SELECT id,school,role'))return {rowCount:1,rows:[actor]};
 if(sql.includes('SELECT id,version,state'))return {rows:[]};
 if(sql.includes('SELECT m.id,m.student'))return {rows:[m1,m2,timeless]};
 if(sql.includes('SELECT r.id,r.version,next_slot'))return {rows:[a1,a2]};
 if(sql.includes('SELECT state FROM hani_sign_records'))return {rows:rows.map(state=>({state}))};
 if(sql.includes('to_regclass(\'public.hani_notification_receipts\')'))return {rows:[{ready:true}]};
 if(sql.includes('SELECT * FROM (SELECT notification_id'))return {rows:receipts.map(x=>({...x}))};
 return {rows:[],rowCount:0};
 };
 const inbox=open({connect:async()=>({query,release(){}})});
 const ids=x=>x.items.map(r=>r.id).sort();
 for(const [scope,signature,message,other] of [[first,a1,m1,a2],[second,a2,m2,a1]]){
 const current=await inbox.list(actor,{academicScope:scope,summary:true,timeline:true});
 assert.deepEqual(ids(current),[signature.id,message.id,timeless.id].sort());
 assert.equal(current.unfinishedCount,3);assert.equal(current.legacyCount,3);
 assert.deepEqual(await inbox.summary(actor,{academicScope:scope}),{count:3,unfinishedCount:3,channel:'internal',externalDelivery:false});
 await assert.rejects(()=>inbox.opened(actor,{account:actor.id,notificationId:identity(other)},{academicScope:scope,summary:true}),{status:404});
 }
});
