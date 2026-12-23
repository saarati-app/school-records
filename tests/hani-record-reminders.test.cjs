'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const rules=require('../v5-original/records494.js'),push=require('../server-development/push-notifications.cjs');
const r=(id,frequency,extras={})=>({id,name:id,frequency,enabled:true,days:[0,1,2,3,4],holiday:'skip',owner:'director',...extras});
const now=new Date('2026-12-20T04:00:00Z'),day='2026-12-20';
test('V5 record reminders use Riyadh dates; all supported record settings editable and no duplicate waiting form aliases',()=>{
 const catalog=[1,2,3,4,5,6,7,8,9,10,11,12,13,28,38].map(id=>({id,name:'نموذج '+id}));
 const p={templates496:[{id:'word-1',name:'نشاط جديد'}],recordPilot494:{schedules:[r('catalog:12','weekly',{days:[0]})]}};
 const all=rules.schedules(p,catalog);assert.equal(new Set(all.map(x=>x.id)).size,all.length);assert.equal(all.filter(x=>x.id==='waiting').length,1);
 assert.ok(all.some(x=>x.id==='accountability'));assert.ok(all.some(x=>x.id==='word:word-1'));assert.ok(all.some(x=>x.id==='catalog:28'));assert.ok(all.some(x=>x.id==='catalog:13'&&!x.enabled));
 assert.equal(all.find(x=>x.id==='catalog:12').frequency,'weekly');assert.equal(rules.day(new Date('2026-12-19T21:30:00Z')),day);
 assert.ok(rules.due(r('a','daily'),day));assert.ok(rules.due(r('a','weekly',{days:[0]}),day));assert.equal(rules.due(r('a','weekly',{days:[1]}),day),false);
 assert.equal(rules.due(r('a','custom',{dates:['2027-01-09']}),day),false);assert.ok(rules.due(r('a','custom',{dates:[day]}),day));
 assert.equal(rules.due(r('a','daily',{enabled:false}),day),false);
});
test('holiday skip or next school day; exact-date activities can explicitly occur on holidays',()=>{
 const weekend='2026-12-18',next='2026-12-20';
 assert.equal(rules.due(r('a','custom',{dates:[weekend]}),weekend),false);
 assert.ok(rules.due(r('a','custom',{dates:[weekend],holiday:'exact'}),weekend));
 assert.ok(rules.due(r('a','custom',{dates:[weekend],holiday:'next'}),next));
 assert.equal(rules.due(r('a','custom',{dates:[weekend],holiday:'next'}),'2026-12-21'),false);
 const school={holidays:[{start:next,end:next}]};assert.equal(rules.due(r('a','daily'),next,school),false);
 assert.ok(rules.due(r('a','custom',{dates:[next],holiday:'next'}),'2026-12-21',school));
 assert.equal(rules.due(r('attendance','daily'),next,{},(_date,scope)=>scope==='students'),false);
});
test('push uses persisted V5 rules, suppresses acknowledgement and duplicate event, never reintroduces disabled defaults',()=>{
 const p={schema:1,staff:[],events:[],meetings:[{id:'one',title:'اختبار اجتماع',date:day}],recordPilot494:{schedules:[r('attendance','daily',{enabled:false}),r('staff','daily',{enabled:false}),r('writing','weekly',{enabled:false}),r('catalog:12','custom',{name:'اختبار اجتماع',dates:[day]}),r('activity-x','custom',{dates:[day]}),r('activity-y','custom',{dates:[day]}),r('activity-z','custom',{dates:['2026-12-21']})],reminderChecks:{[day+':activity-y']:'2026-12-20T04:01Z'}}};
 const keys=push.dailyTasks(p,[],now);assert.equal(keys.length,2);assert.ok(keys.every(k=>k.startsWith('task:'+day+':')));assert.equal(keys.some(k=>k.endsWith(':students')),false);
 assert.equal(push.pending(keys,Object.fromEntries(keys.map(k=>[k,now.getTime()]))).length,0);
 assert.deepEqual(push.dailyTasks(p,[{from:day,to:day,scope:'all'}],now),[]);
 assert.deepEqual(push.dailyTasks(p,[],new Date('2026-12-20T03:00:00Z')),[]);
});
test('existing raw V5 UI uses the same rules on the existing daily panel, with record-specific edit and explicit review',()=>{
 const source=fs.readFileSync(require.resolve('../v5-original/records494.js'),'utf8');
 assert.match(source,/HaniReminderRules494.schedules\(db,window.schoolCatalog4990/);assert.match(source,/data-reminder-edit/);assert.match(source,/data-reminder-done/);assert.match(source,/scheduleToday/);assert.match(source,/تأكيد مراجعة الموعد لهذا اليوم فقط/);
 assert.match(source,/t\.schedules=copy\(t\.schedules\|\|\[\]\)/);assert.match(source,/window.HaniViewGuard\?\.remember/);
});

test('monthly reminders allow the 29th through the 31st and skip months lacking the chosen date',()=>{
 const month31=r('monthly-31','monthly',{monthDay:31}),month29=r('monthly-29','monthly',{monthDay:29}),month30=r('monthly-30','monthly',{monthDay:30});
 assert.equal(rules.due(month31,'2027-01-31'),true);
 assert.equal(rules.due(month31,'2027-02-28'),false);
 assert.equal(rules.due(month31,'2027-03-31'),true);
 assert.equal(rules.due({...month31,holiday:'next'},'2027-05-02'),false);
 assert.equal(rules.due(month30,'2026-04-30'),true);
 assert.equal(rules.due(month30,'2027-02-28'),false);
 assert.equal(rules.due(month29,'2028-02-29'),true);
 assert.equal(rules.due(month29,'2027-02-28'),false);
 const source=fs.readFileSync(require.resolve('../v5-original/records494.js'),'utf8');
 assert.match(source,/id="sm" type="number" min="1" max="31" step="1"/);
 assert.match(source,/monthDay>31/);
 assert.match(source,/يُتجاوز هذا الشهر/);
 const payload={recordPilot494:{schedules:[month31,r('attendance','daily',{enabled:false}),r('staff','daily',{enabled:false}),r('writing','weekly',{enabled:false})]}};
 const pushed=push.dailyTasks(payload,[],new Date('2027-01-31T04:00:00Z'));assert.equal(pushed.length,1);assert.match(pushed[0],/^task:2027-01-31:record:/);
 assert.deepEqual(push.dailyTasks(payload,[],new Date('2027-02-28T04:00:00Z')),[]);
});
