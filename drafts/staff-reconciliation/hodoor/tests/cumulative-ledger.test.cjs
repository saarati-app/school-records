'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),core=require('../server/reconcile.cjs'),{mergeLegacy}=require('../server/cumulative-ledger.cjs');
const teacher='fixture-teacher',day='2026-12-30',ctx={schedule:{[day]:{from:'06:45',to:'11:33'}}},p={teacher,day,requestId:'fixture-approved',status:'approved',type:'شخصي',from:'08:00',to:'08:20'};
test('only proven exits become timed ledger rows; request alone does not fabricate a movement',()=>{
 const attendance={teacher,day,state:'present',arrival:'06:45',departure:'11:33'};
 const one=core.ingest(core.newStore(),{attendance:[attendance],permissions:[p]}).store;assert.deepEqual(mergeLegacy([],core.events(one,ctx),[]),[]);
 const actual=core.ingest(core.newStore(),{attendance:[{...attendance,exits:[{from:'08:02',to:'08:19'}]}],permissions:[p]}).store;const events=core.events(actual,ctx);assert.equal(events.length,1);
 const rows=mergeLegacy([],events,[]);assert.equal(rows.length,1);assert.equal(rows[0].kind,'permission');assert.equal(rows[0].startMinute,482);assert.equal(rows[0].endMinute,499);assert.equal(rows[0].durationMinutes,17);
 const old={event_key:'old-unverified',teacher,kind:'permission',from:day,to:day,note:'غير مؤكد'};const merged=mergeLegacy([old],events,[]);assert.equal(merged.length,2);assert(merged.find(x=>x.event_key===old.event_key).ambiguousHodoorOverlap);assert.equal(merged.filter(x=>x.counted!==false).length,1);
 assert.equal(mergeLegacy([{...old,event_key:events[0].key}],events,[]).length,1,'only exact canonical key can be deduplicated');
});
