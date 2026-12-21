'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {parsePrivateTimetable}=require('../hani-timetable.js');
const fixture=()=>({schema:'hani-timetable-preparation-v2',days:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],periods:[{slot:1,period:null,kind:'assembly',start:'06:45',end:'07:00'},{slot:2,period:1,kind:'lesson',start:'07:00',end:'07:35'},{slot:3,period:null,kind:'break',start:'07:36',end:'07:50'},{slot:4,period:2,kind:'lesson',start:'07:51',end:'08:26'}],subjects:{X:{name:'مادة اصطناعية أولى'},Y:{name:'مادة اصطناعية ثانية'}},grades:[{grade:3,lessons:Array.from({length:5},()=>[null,'X',null,'Y'])}]});
test('private timetable import excludes assembly and break, no inferred teacher',()=>{
 const f=fixture();f.grades[0].teacher='untrusted';f.subjects.X.teacher='untrusted';
 const out=parsePrivateTimetable(f);assert.equal(out.count,10);assert.deepEqual(out.grades,[3]);
 assert.deepEqual(out.days.get('3:0'),[{period:1,start:420,end:455,subject:'مادة اصطناعية أولى',teacher:null},{period:2,start:471,end:506,subject:'مادة اصطناعية ثانية',teacher:null}]);
});
test('valid short day preserves period number',()=>{const f=fixture();f.grades[0].lessons[2][3]=null;const out=parsePrivateTimetable(f);assert.equal(out.count,9);assert.equal(out.days.get('3:2').length,1)});
test('reject invalid day, overlap, middle gap, unknown subject, duplicate grade and assembly subject',()=>{
 for(const mutate of [f=>f.days.reverse(),f=>f.periods[3].start='07:30',f=>f.grades[0].lessons[0][1]=null,f=>f.grades[0].lessons[0][3]='Z',f=>f.grades.push(f.grades[0]),f=>f.grades[0].lessons[0][0]='X']){const f=fixture();mutate(f);assert.throws(()=>parsePrivateTimetable(f));}
});
