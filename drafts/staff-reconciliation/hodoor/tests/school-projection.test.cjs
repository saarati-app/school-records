'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{project}=require('../server/school-projection.cjs'),core=require('../server/reconcile.cjs');
const period=(kind,start,end)=>({kind,start,end});
const make=(effective,weekEnd='11:33')=>({effective,reference:{schema:'hani-timetable-preparation-v2',periods:[period('assembly','06:45','07:00'),period('lesson','07:00','10:57'),period('lesson','10:57',weekEnd)],grades:[{lessons:[ [null,'S','S'],[null,'S','S'],[null,'S','S'],[null,'S','S'],[null,'S',null] ]}]}});
const active=(day,kind,mode,nonworking)=>({state:'active',from_day:day,to_day:day,kind,day_mode:mode,nonworking});
test('existing approved timetable history drives correct Sunday and Thursday bell times, no future fallback',()=>{
 const x=project({from:'2026-12-27',to:'2027-01-07',approvals:[make('2026-12-28'),make('2027-01-03','11:45')]});
 assert.equal(x.schedule['2026-12-27'],undefined);assert.equal(x.schedule['2026-12-31'].to,'10:57');assert.equal(x.schedule['2027-01-03'].to,'11:45');assert.equal(x.schedule['2026-12-28'].to,'11:33');assert.equal(x.schedule['2027-01-01'],undefined);
});
test('actual calendar schema distinguishes remote and official; drafts excluded; conflicts review only',()=>{
 const x=project({from:'2026-12-27',to:'2026-12-31',approvals:[make('2026-12-27')],calendarRows:[active('2026-12-27','extended','holiday',true),active('2026-12-28','weather','remote',false),active('2026-12-29','weather','legacy-review',true),active('2026-12-30','official','holiday',true),active('2026-12-30','weather','remote',false),{...active('2026-12-31','official','holiday',true),state:'draft'}]});
 assert.equal(x.calendar['2026-12-27'],'extended');assert.equal(x.calendar['2026-12-28'],'remote');assert.equal(x.calendar['2026-12-29'],'calendar-review');assert.equal(x.calendar['2026-12-30'],'calendar-review');assert.equal(x.schedule['2026-12-31'].to,'10:57');
 const s=core.ingest(core.newStore(),{attendance:[{teacher:'test',day:'2026-12-29',state:'absent'}]}).store;
 assert.equal(core.events(s,x)[0].state,'calendar-conflict-or-legacy');assert.equal(core.summarize(core.events(s,x),'test','2026').absenceDays,0);
});
test('conflicting effective schedule versions cannot silently win',()=>{assert.throws(()=>project({from:'2026-12-27',to:'2026-12-31',approvals:[make('2026-12-27'),make('2026-12-27','11:45')]}),/conflicting/)});
