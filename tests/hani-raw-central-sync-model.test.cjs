'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{merge,partialRosterMerge,identityIssues,equivalent,retireProjection,retiredRecordRefs,describeConflicts}=require('../v5-original/raw-central-sync-model.js');
const seed={schema:1,school:'مدرستي',director:'مدير المدرسة',staff:[],events:[],serial:1};
test('fresh raw V5 hydrates server-only timetable and awarded teacher data without replacing central payload',()=>{
 const server={...seed,school:'مدرسة اختبار',staff:[{id:'a',name:'معلم اصطناعي',subjects:['رياضيات']}],v5TimetableReference:{version:1}};
 const result=merge(null,seed,server);assert.deepEqual(result.conflicts,[]);assert.equal(result.payload.school,server.school);assert.ok(equivalent(result.payload,server));
});
test('Windows teacher roster enriches minimal linked ID and adds new IDs; existing server timetable preserved',()=>{
 const server={...seed,staff:[{id:'a',name:'معلم اصطناعي'}],v5TimetableReference:{version:1}};
 const local={...seed,staff:[{id:'a',name:'معلم اصطناعي',subjects:['رياضيات']},{id:'b',name:'معلم اختبار ثان',subjects:['علوم']}]};
 const r=merge(null,local,server);assert.deepEqual(r.conflicts,[]);assert.deepEqual(r.payload.staff.map(x=>[x.id,x.subjects]),[['a',['رياضيات']],['b',['علوم']]]);assert.equal(r.payload.v5TimetableReference.version,1);
 assert.equal(local.staff.length,2);assert.equal(server.staff.length,1);
});
test('three way merges disjoint changes while refusing conflicting updates and duplicate identities',()=>{
 const base={...seed,staff:[{id:'a',name:'معلم اختبار',subjects:['علوم'],phone:'1'}]};
 const local={...base,staff:[{...base.staff[0],subjects:['رياضيات']}]};
 const remote={...base,staff:[{...base.staff[0],phone:'2'}],v5ApprovedTimetableReference:{version:2}};
 const merged=merge(base,local,remote);assert.deepEqual(merged.conflicts,[]);assert.equal(merged.payload.staff[0].phone,'2');assert.deepEqual(merged.payload.staff[0].subjects,['رياضيات']);
 const conflicting=merge(base,local,{...base,staff:[{...base.staff[0],subjects:['لغتي']}]});assert.equal(conflicting.payload,null);assert.ok(conflicting.conflicts.length);
 const dup=merge(null,{...seed,staff:[{id:'x',name:'نفس المعلم'}]},{...seed,staff:[{id:'y',name:'نفس المعلم'}]});assert.equal(dup.payload,null);assert.ok(dup.conflicts.includes('staff.identity'));
});
test('deletion propagates only if other copy untouched; concurrent same record update is preserved for review',()=>{
 const base={...seed,events:[{id:'event',note:'one'}]},local={...base,events:[]},remote=structuredClone(base);
 assert.deepEqual(merge(base,local,remote).payload.events,[]);
 const r=merge(base,local,{...base,events:[{id:'event',note:'two'}]});assert.equal(r.payload,null);
});

test('partial roster sync brings four teachers to both devices while preserving unrelated conflicting data',()=>{
 const base={...seed,school:'fixture',staff:[{id:'a',name:'First'},{id:'b',name:'Second'}]},local={...base,school:'Windows copy',staff:[...base.staff,{id:'c',name:'Third'},{id:'d',name:'Fourth'}]},remote={...base,school:'iPad copy'};
 assert.ok(merge(base,local,remote).conflicts.length);
 const p=partialRosterMerge(base,local,remote);
 assert.equal(p.changed,true);assert.equal(p.local.school,'Windows copy');assert.equal(p.remote.school,'iPad copy');assert.equal(p.remote.staff.length,4);assert.equal(remote.staff.length,2);
 const b={...base,staff:p.rosterBase};assert.equal(merge(b,p.local,p.remote).payload,null);
 const deleted={...p.remote,staff:p.remote.staff.filter(x=>x.id!=='d')};
 assert.equal(partialRosterMerge(b,p.local,deleted,p.rosterBase).changed,false);
});
test('canonical remote IDs are visible locally, but local same-name and civil-ID duplicates never upload',()=>{
 const local={...seed,staff:[{id:'a',name:'Same  Name'},{id:'c',name:'Civil local',civilId:'١٢٣٤'},{id:'safe',name:'Independent'}]};
 const remote={...seed,staff:[{id:'b',name:'Same Name'},{id:'d',name:'Civil remote',civilId:'1234'}]};
 const p=partialRosterMerge(null,local,remote);
 assert.deepEqual(p.remote.staff.map(x=>x.id),['b','d','safe']);assert.deepEqual(p.local.staff.map(x=>x.id),['a','c','safe','b','d']);assert.deepEqual(p.rosterBase.map(x=>x.id),['safe','b','d']);
 assert.ok(merge(null,p.local,p.remote,p.rosterBase).conflicts.length);
});
test('first-contact partial roster baseline never resurrects a subsequently deleted teacher',()=>{
 const local={...seed,school:'Local',staff:[{id:'a',name:'Teacher A'}]},remote={...seed,school:'Remote'};
 const p=partialRosterMerge(null,local,remote);const removed={...p.remote,staff:[]};
 assert.equal(partialRosterMerge(null,p.local,removed,p.rosterBase).changed,false);
 const recovered=merge(null,{...p.local,school:'Same'}, {...removed,school:'Same'}, p.rosterBase);
 assert.deepEqual(recovered.conflicts,[]);assert.equal(recovered.payload.staff.length,0);
});

test('unresolved duplicate on one device does not block independent edits to already-shared teachers or additions in both directions',()=>{
 const shared=[{id:'a',name:'Shared A',subject:'Old A'},{id:'b',name:'Shared B',subject:'Old B'}];
 const base={...seed,staff:shared},duplicateLocal={id:'ipad-majed',name:'ماجــد\u200f',roles:['معلم']},duplicateRemote={id:'windows-majed',name:'مَاجد',roles:['معلم','وكيل']};
 const local={...base,school:'iPad copy',staff:[{...shared[0],subject:'iPad edit'},shared[1],duplicateLocal,{id:'ipad-new',name:'iPad independent'}]};
 const remote={...base,school:'Windows copy',staff:[shared[0],{...shared[1],subject:'Windows edit'},duplicateRemote,{id:'win-new',name:'Windows independent'}]};
 assert.equal(merge(base,local,remote).payload,null);
 const p=partialRosterMerge(base,local,remote);assert.equal(p.changed,true);
 for(const copy of [p.local,p.remote]){assert.equal(copy.staff.find(x=>x.id==='a').subject,'iPad edit');assert.equal(copy.staff.find(x=>x.id==='b').subject,'Windows edit');assert.ok(copy.staff.some(x=>x.id==='ipad-new'));assert.ok(copy.staff.some(x=>x.id==='win-new'))}
 assert.equal(p.local.staff.some(x=>x.id==='windows-majed'),true);assert.equal(p.local.staff.some(x=>x.id==='ipad-majed'),true);assert.equal(p.remote.staff.some(x=>x.id==='ipad-majed'),false);
 assert.ok(p.issues.some(x=>x.type==='identity'&&x.ids.includes('ipad-majed')&&x.ids.includes('windows-majed')));
 const next=partialRosterMerge({...base,staff:p.rosterBase},{...p.local,staff:p.local.staff.filter(x=>x.id!=='ipad-majed')},p.remote,p.rosterBase);
 assert.equal(next.local.staff.some(x=>x.id==='windows-majed'),true);assert.equal(next.local.staff.some(x=>x.id==='ipad-majed'),false);assert.equal(next.remote.staff.some(x=>x.id==='windows-majed'),true);
});
test('same-id conflicting edits stay on each device while other safe edits flow',()=>{
 const base={...seed,staff:[{id:'a',name:'A',subject:'base'},{id:'b',name:'B',subject:'base'}]};
 const local={...base,staff:[{...base.staff[0],subject:'local'},{...base.staff[1],subject:'safe'}]},remote={...base,staff:[{...base.staff[0],subject:'remote'},base.staff[1]]};
 const p=partialRosterMerge(base,local,remote);
 assert.equal(p.local.staff[0].subject,'local');assert.equal(p.remote.staff[0].subject,'remote');assert.equal(p.remote.staff[1].subject,'safe');
 assert.equal(p.rosterBase[0].subject,'base');assert.ok(p.issues.some(x=>x.type==='fields'&&x.ids.includes('a')));
});
test('normalized Arabic invisible marks and duplicate identifiers cannot claim full sync',()=>{
 const staff=[{id:'a',name:'ماجــد\u200f'},{id:'b',name:'مَاجد'}];const sameBoth={...seed,staff};
 assert.equal(merge(null,sameBoth,sameBoth).payload,null);
 assert.ok(identityIssues(sameBoth,sameBoth).length);
});

test('server retirement removes only untouched acknowledged copies and preserves unrelated local edits',()=>{
 const keep={id:'keep',name:'معلم محفوظ'},extra={id:'extra',name:'معلم زائد'};
 const base={...seed,staff:[keep,extra]},archive={id:'extra',account:'extra-account',profile:extra,deviceProfile:extra};
 const remote={...base,staff:[keep],rawRetiredStaff2026:[archive]};
 const stale={...base,school:'local school edit'};
 const synced=merge(base,stale,remote);assert.deepEqual(synced.conflicts,[]);assert.deepEqual(synced.payload.staff,[keep]);assert.equal(synced.payload.school,'local school edit');assert.deepEqual(synced.payload.rawRetiredStaff2026,[archive]);
 const localEdited={...base,staff:[keep,{...extra,role:'new local edit'}]};
 assert.equal(merge(base,localEdited,remote).payload,null);
 const partial=partialRosterMerge(base,localEdited,remote);assert.ok(partial.issues.some(x=>x.type==='retired'));assert.ok(partial.local.staff.some(x=>x.id==='extra'));assert.deepEqual(partial.remote.staff,[keep]);
 const localRef={...base,events:[{id:'new-event',teacher:'extra'}]};assert.equal(merge(base,localRef,remote).payload,null);
 const conflicted=partialRosterMerge(base,{...base,school:'my edit'},{...remote,school:'remote edit'});assert.deepEqual(conflicted.local.staff,[keep]);assert.deepEqual(conflicted.remote.staff,[keep]);
});

test('copying a central same-name identity into local view never revives acknowledged deletion',()=>{const canonical={id:'remote-id',name:'Same name'},duplicate={id:'local-id',name:'Same name'},remote={...seed,staff:[canonical]},base={...seed,staff:[canonical]},local={...seed,staff:[duplicate]};const p=partialRosterMerge(base,local,remote);assert.deepEqual(p.local.staff,[duplicate]);assert.deepEqual(p.remote.staff,[canonical]);});

test('retire assigned teacher by exact stable identity, preserving history and same-name roster',()=>{
 const keep={id:'keep',name:'اسم متشابه',roles:['معلم']},departed={id:'departed',name:'اسم متشابه',roles:['وكيل المدرسة','معلم']},event={id:'history-absence',absent:'departed'};
 const approved={reference:{assignments:[{account:'departed-account',grade:2,key:'SCI'}]},effective:'2026-12-20'};
 const base={...seed,staff:[keep,departed],events:[event],plans:{keep:[[{subject:'لغتي',grades:[1]}]],departed:[[{subject:'علوم',grades:[2]}]]},schedule20:{scope:{assign:{departed:{علوم:[2]}},history:[{assign:{departed:{علوم:[2]}}}]}},v5TimetableReference:{assignments:[{account:'departed-account',grade:2,key:'SCI'},{account:'keep-account',grade:1,key:'LANG'}],subjects:{SCI:{name:'علوم'}},grades:[{grade:2,lessons:[['SCI']]}],periods:[{period:1}],days:['الأحد']},v5ApprovedTimetableReference:approved};
 const p=retireProjection(base,'departed','departed-account');assert.deepEqual(p.payload.staff,[keep]);assert.deepEqual(p.payload.events,[event]);assert.deepEqual(p.payload.v5ApprovedTimetableReference,approved);assert.ok(p.payload.plans.keep);assert.equal(p.payload.plans.departed,undefined);assert.equal(p.payload.schedule20.scope.assign.departed,undefined);assert.ok(p.payload.schedule20.scope.history[0].assign.departed);assert.ok(p.vacancies.some(x=>x.kind==='duty'&&x.role==='وكيل المدرسة'));assert.ok(p.vacancies.some(x=>x.grade===2&&x.period===1&&x.subject==='علوم'));assert.deepEqual(p.payload.v5TimetableReference.assignments,[{account:'keep-account',grade:1,key:'LANG'}]);
 const archive={id:'departed',account:'departed-account',profile:departed,deviceProfile:departed,vacancies:p.vacancies};const remote={...p.payload,rawRetiredStaff2026:[archive]};
 assert.deepEqual([...retiredRecordRefs(remote,'departed','departed-account')],['events:history-absence']);
 const merged=merge(base,{...base,school:'local school edit'},remote);assert.deepEqual(merged.conflicts,[]);assert.deepEqual(merged.payload.staff,[keep]);assert.deepEqual(merged.payload.events,[event]);assert.equal(merged.payload.plans.departed,undefined);assert.equal(merged.payload.school,'local school edit');
 assert.equal(merge(base,{...base,events:[event,{id:'unsynced-new',absent:'departed'}]},remote).payload,null);
});

test('conflict review groups actual affected records and fields without exposing raw values or identifiers',()=>{const local={events:[{id:'secret-event-id',date:'2026-12-23',note:'local hidden note'}],letters:[{id:'secret-letter',title:'خطاب اختبار',number:2,body:'private content'}]},remote={...local,events:[{...local.events[0],note:'remote hidden note'}]};const details=describeConflicts(['events[secret-event-id].note','events[secret-event-id].date','letters[secret-letter].body','settings.hiddenSecret'],local,remote);assert.equal(details.length,3);assert.deepEqual(details[0].fields,['الملاحظات','التاريخ']);assert.equal(details[0].record,'2026-12-23');assert.match(details[1].record,/خطاب اختبار/);assert.doesNotMatch(JSON.stringify(details),/secret-event-id|secret-letter|local hidden note|remote hidden note|private content|hiddenSecret/);});

test('exact roster/schedule conflict choices affect only selected fields and retain distinct identity safeguards',()=>{const m=require('../v5-original/raw-central-sync-model.js'),base={...seed,staff:[{id:'a',name:'A',roles:['معلم'],subject:'base'},{id:'b',name:'B'}],schedule20:{scope:{assign:{a:{لغتي:[1]},b:{علوم:[5]}}}}},local=structuredClone(base),remote=structuredClone(base);local.staff[0].subject='local';local.staff[0].roles=['معلم','وكيل'];remote.staff[0].subject='remote';remote.staff[0].roles=['معلم','مرشد'];local.schedule20.scope.assign.a.لغتي=[2];remote.schedule20.scope.assign.a.لغتي=[6];const result=m.merge(base,local,remote),fields=result.details.filter(d=>m.allowedChoice(d.tokens));assert.equal(fields.length,3);const roster=fields.filter(x=>x.tokens[0]==='staff'),sched=fields.filter(x=>x.tokens[0]==='schedule20');assert.equal(roster.length,2);assert.equal(sched.length,1);const selected=m.applyChoice(local,sched,'remote');assert.deepEqual(selected.schedule20.scope.assign.a.لغتي,[6]);assert.equal(selected.staff[0].subject,'local');assert.deepEqual(selected.schedule20.scope.assign.b.علوم,[5]);const chosen=m.applyChoice(remote,roster,'local');assert.equal(chosen.staff[0].subject,'local');assert.equal(chosen.staff[1].name,'B');assert.deepEqual(chosen.schedule20.scope.assign.a.لغتي,[6]);assert.equal(m.allowedChoice(['staff',{id:'a'},'name']),false);assert.equal(m.allowedChoice(['events',{id:'x'},'note']),false);assert.equal(m.allowedChoice(['schedule20','__proto__']),false);const reordered=structuredClone(base);reordered.staff[0].roles=['معلم','وكيل'];const other=structuredClone(base);other.staff[0].roles=['وكيل','معلم'];assert.deepEqual(m.merge(base,reordered,other).conflicts,[]);});

test('whole timetable structural conflict can only adopt server and cannot clear unrelated fields',()=>{const m=require('../v5-original/raw-central-sync-model.js'),base={...seed,schedule20:{old:{assign:{a:{علوم:[1]}}}}},local={...seed},remote={...seed,schedule20:{new:{assign:{b:{علوم:[2]}}}}};const x=m.merge(base,local,remote).details.find(d=>d.tokens.length===1);assert.ok(x&&m.allowedChoice(x.tokens));assert.deepEqual(m.applyChoice(local,[x],'remote').schedule20,remote.schedule20);assert.throws(()=>m.applyChoice(remote,[x],'local'));});

test('semester switch and concurrent independent edit merge by semantic semester, not root array',()=>{
 const fields={events:[],late:[],letters:[],duties:[],plans:{},serial:1,evidence12:{},surveys12:[],tests12:[],improve12:[]};
 const first={...fields,meetings:[{id:'term1-signed',period:0,transactionNumber:'19',signature:'immutable'},{id:'misfiled-from-old-ui',period:2,title:'historical original'}]},second={...fields,meetings:[{id:'term2',period:2}]};
 const seed={schema:1,staff:[{id:'t',name:'معلم'}],school:'مدرستي',sem12:1,...structuredClone(first),semStore12:{2:structuredClone(second)}};
 const switchTo2={...seed,...structuredClone(second),sem12:2,semStore12:{1:structuredClone(first)}};
 const independentlyEdited={...seed,meetings:[...first.meetings,{id:'term1-new',period:0}],staff:[{id:'t',name:'معلم',subjects:['علوم']}]};
 const merged=merge(seed,switchTo2,independentlyEdited);assert.deepEqual(merged.conflicts,[]);assert.equal(merged.payload.sem12,2);assert.deepEqual(merged.payload.meetings,second.meetings);assert.deepEqual(merged.payload.semStore12[1].meetings.map(x=>x.id),['term1-signed','misfiled-from-old-ui','term1-new']);assert.deepEqual(merged.payload.semStore12[1].meetings[0],first.meetings[0]);assert.deepEqual(merged.payload.semStore12[1].meetings[1],first.meetings[1]);assert.deepEqual(merged.payload.staff,independentlyEdited.staff);
 const stale=merge(seed,independentlyEdited,merged.payload);assert.deepEqual(stale.conflicts,[]);assert.deepEqual(stale.payload.meetings,second.meetings);assert.equal(stale.payload.semStore12[1].meetings.filter(x=>x.id==='term1-new').length,1);
 const localReturn={...merged.payload,...structuredClone(merged.payload.semStore12[1]),sem12:1,semStore12:{2:structuredClone(second)}};
 const editSecond={...merged.payload,meetings:[...second.meetings,{id:'term2-new',period:3}]};
 const returned=merge(merged.payload,localReturn,editSecond);assert.deepEqual(returned.conflicts,[]);assert.equal(returned.payload.sem12,1);assert.deepEqual(returned.payload.meetings,merged.payload.semStore12[1].meetings);assert.deepEqual(returned.payload.semStore12[2].meetings.map(x=>x.id),['term2','term2-new']);
 const ambiguous={...seed,semStore12:{...seed.semStore12,1:{meetings:[{id:'ambiguous'}]}}};assert.deepEqual(merge(seed,switchTo2,ambiguous).conflicts,['semStore12']);
});
