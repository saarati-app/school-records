'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {normalize,teacherColors,legacyAssignmentSuggestions}=require('../server-development/v5-timetable-reference.cjs');
const {open}=require('../server-development/legacy-stage.cjs');
const accounts=['manager','teacher-a','teacher-b','teacher-c','teacher-d'].map(id=>({id,role:id==='manager'?'manager':'teacher'}));
function reference(assignments,other='A'){
 const days=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'];
 const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 let p=0;const periods=Array.from({length:9},(_,i)=>{const kind=i===0?'assembly':i===4?'break':'lesson';return {slot:i+1,kind,period:kind==='lesson'?++p:null,label:kind,start:fmt(390+i*30),end:fmt(390+(i+1)*30)};});
 const lessons=k=>Array.from({length:5},()=>[null,k,null,null,null,null,null,null,null]);
 return {schema:'hani-timetable-preparation-v2',days,periods,subjects:{A:{name:'رياضيات',short:'رياضيات',color:'#123',ink:'#fff'},B:{name:'علوم',short:'علوم',color:'#abc',ink:'#000'}},grades:[{grade:1,label:'أول',lessons:lessons('A')},{grade:5,label:'خامس',lessons:lessons(other)}],assignments};
}
test('same-subject shared classes allowed, true conflicts rejected, consistent teacher colors across roster order',()=>{
 const a=[{account:'teacher-a',grade:1,key:'A'},{account:'teacher-a',grade:5,key:'A'}];
 assert.deepEqual(normalize(reference(a),accounts).assignments,a);
 assert.throws(()=>normalize(reference([a[0],{account:'teacher-a',grade:5,key:'B'}],'B'),accounts),{status:409});
 const ordered=teacherColors(accounts),reverse=teacherColors([...accounts].reverse());
 assert.equal(new Set(ordered.values()).size,accounts.length);assert.deepEqual([...ordered],[...reverse]);
 assert.ok([...ordered.values()].every(x=>/^#[0-9a-f]{6}$/.test(x)));
});
test('raw local teacher can be atomically registered and linked to an explicitly selected account without overwriting central schedule',async()=>{
 let stage={revision:7,payload:{schema:1,staff:[{id:'existing-source',name:'معلم سابق'}],events:[{id:'event'}],v5TimetableReference:{marker:'preserve'},v5ApprovedTimetableReference:{marker:'approved-preserve'}}},bindings=[],generated=[],histories=[];
 const c={release(){},async query(sql,args=[]){
  if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return {rows:[]};
  if(sql.startsWith('SELECT id,school FROM hani_sign_accounts'))return {rows:[{id:'manager',school:'synthetic'}],rowCount:1};
  if(sql.startsWith('SELECT revision,payload FROM hani_legacy_stage'))return {rows:[structuredClone(stage)],rowCount:1};
  if(sql.startsWith('UPDATE hani_legacy_stage')){stage={revision:stage.revision+1,payload:JSON.parse(args[1])};return {rows:[{revision:stage.revision}],rowCount:1};}
  if(sql.startsWith('INSERT INTO hani_legacy_stage_history')){histories.push(args);return {rowCount:1,rows:[]};}
  if(sql.startsWith('SELECT id FROM hani_sign_accounts'))return {rows:[{id:args[0]}],rowCount:1};
  if(sql.startsWith('SELECT source_staff_id AS source,account AS target'))return {rows:bindings.filter(x=>x.source===args[1]||x.target===args[2]),rowCount:0};
  if(sql.startsWith('SELECT 1 FROM hani_staff_account_bindings'))return {rowCount:bindings.some(x=>x.source===args[1])?1:0,rows:[]};
  if(sql.startsWith('INSERT INTO hani_sign_accounts')){generated.push(args[0]);return {rowCount:1};}
  if(sql.startsWith('INSERT INTO hani_sign_credentials'))return {rowCount:1};
  if(sql.startsWith('INSERT INTO hani_staff_account_bindings')){bindings.push({source:args[1],target:args[2]});return {rowCount:1};}
  throw Error('Unexpected query: '+sql);
 }};
 const api=open({connect:async()=>c}),actor={id:'manager'};
 const r=await api.bindTeacher(actor,{expectedAccount:'manager',revision:7,source:'local-uuid',profileName:'معلم تجريبي',target:'teacher-a'});
 assert.equal(r.target,'teacher-a');assert.deepEqual(stage.payload.staff,[{id:'existing-source',name:'معلم سابق'},{id:'local-uuid',name:'معلم تجريبي'}]);
 assert.deepEqual(stage.payload.v5TimetableReference,{marker:'preserve'});assert.deepEqual(stage.payload.v5ApprovedTimetableReference,{marker:'approved-preserve'});assert.deepEqual(stage.payload.events,[{id:'event'}]);
 const g=await api.bindTeacher(actor,{expectedAccount:'manager',revision:8,source:'new-uuid',profileName:'معلم جديد تجريبي',generate:true});
 assert.equal(g.generated,true);assert.ok(g.password.length>=8);assert.equal(generated.length,1);
 await assert.rejects(()=>api.bindTeacher(actor,{expectedAccount:'manager',revision:9,source:'new-uuid',generate:true}),{status:409});assert.equal(generated.length,1);
 assert.equal(histories.length,2);assert.equal(bindings.length,2);
});
test('timetable editor boot validates exact binding and provides return to teacher settings; owner gate protects registration',()=>{
 const raw=fs.readFileSync(require.resolve('../v5-original/settings39.js'),'utf8'),timetable=fs.readFileSync(require.resolve('../hani-v5-timetable.html'),'utf8'),http=fs.readFileSync(require.resolve('../server-development/sequential-http.cjs'),'utf8');
 assert.ok(raw.includes("sourceStaff='+encodeURIComponent(source)"));assert.ok(raw.includes('profileName:String(profile.name)'));assert.ok(raw.includes("staffSettings"));assert.ok(timetable.includes("x.source===sourceStaff&&x.active===true")&&timetable.includes("boundAccount=matches[0].target")&&timetable.includes("select.disabled=!!boundAccount")&&timetable.includes("profileMatrix"));assert.ok(timetable.includes("new Set(items.map(a=>a.key)).size>1"));assert.ok(http.includes("input?.profileName!==undefined&&(!options.ownerDashboard||!await options.ownerDashboard.allowed(a))"));
});

test('legacy saved teacher assignment suggestions use exact source binding and occurring subject/grade only',()=>{
 const ref=reference([{account:'teacher-b',grade:5,key:'B'}],'B');
 const payload={year:'1448',sem12:1,staff:[{id:'src-a',name:'same'},{id:'src-b',name:'same'}],schedule20:{'1448|1':{assign:{'src-a':{'رياضيات':[1],'علوم':[5,1]},'src-b':{'غير معروف':[1]}}}}};
 const links=[{source_staff_id:'src-a',account:'teacher-a'},{source_staff_id:'src-b',account:'teacher-b'}];
 const r=legacyAssignmentSuggestions(payload,ref,accounts,links);
 assert.deepEqual(r.items,[{account:'teacher-a',grade:1,key:'A',conflict:false},{account:'teacher-a',grade:5,key:'B',conflict:true}]);
 assert.equal(r.unresolved,2);assert.equal(legacyAssignmentSuggestions({...payload,v5LegacyAssignmentImport:{accounts:['teacher-a']}},ref,accounts,links).items.length,0);
 assert.equal(legacyAssignmentSuggestions({...payload,rawRetiredStaff2026:[{id:'src-a'}]},ref,accounts,links).items.length,0);
});
