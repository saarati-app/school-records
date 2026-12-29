'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {read,parse,extract}=require('../server-development/exam-schedule-reader.cjs');
const original=process.env.EXAM_ORIGINAL_PDF||path.join(__dirname,'../../Exam-Schedule-Updated.pdf');
const alternate=process.env.EXAM_ALTERNATE_PDF||process.env.HANI_EXAM_ALTERNATE_PDF||path.join(__dirname,'alternate-exam-schedule.pdf');
const scope={from:'2026-09-01',to:'2027-01-15'};
const input=p=>({name:path.basename(p),type:'application/pdf',data:fs.readFileSync(p).toString('base64')});
test('reads exact approved original PDF dynamically',async()=>{
 const r=await read(input(original),scope);assert.equal(r.sha256,'9c9acdf7fd4dc01630fded57115953e9d6d9c3ef60a8f40e9224866e3bfcf0cb');
 assert.equal(r.rows.length,5);assert.equal(r.rows.flatMap(x=>x.subjects).length,12);assert.equal(r.rows.flatMap(x=>x.subjects).filter(x=>x.central).length,6);
 assert.deepEqual(r.rows.map(x=>[x.date,x.weekday,x.start,x.end]),[
 ['2026-12-31','الخميس','07:30','10:00'],['2027-01-03','الأحد','07:30','10:00'],['2027-01-04','الاثنين','07:30','10:00'],['2027-01-05','الثلاثاء','07:30','09:30'],['2027-01-06','الأربعاء','07:30','09:30']]);
 assert.deepEqual(r.rows.flatMap(x=>x.subjects.map(s=>[s.grade,s.subject,s.central])),[[1,'لغتي',false],[1,'رياضيات',false],[2,'رياضيات',false],[5,'رياضيات',false],[6,'رياضيات',true],[2,'لغتي',true],[5,'لغتي',true],[6,'لغتي',true],[5,'علوم',false],[6,'علوم',true],[5,'إنجليزي',false],[6,'إنجليزي',true]]);
});
test('reads a distinct synthetic PDF with changed grades/subjects and two periods',async()=>{
 const r=await read(input(alternate),scope);
 assert.deepEqual(r.rows.map(x=>[x.date,x.start,x.end]),[['2027-01-10','08:00','09:00'],['2027-01-10','10:00','11:00'],['2027-01-11','08:00','09:00']]);
 assert.deepEqual(r.rows.flatMap(x=>x.subjects.map(s=>[s.grade,s.subject,s.central])),[[3,'الفنون',false],[4,'الرياضيات',false],[3,'الحاسب',false],[4,'العلوم',true],[6,'اللغة العربية',false],[4,'الفنون',false],[6,'العلوم',false]]);
});
test('rejects invalid PDF and out-of-term date',async()=>{
 await assert.rejects(read({name:'bad.pdf',data:Buffer.from('not-a-pdf').toString('base64')},scope),e=>e.status===400);
 await assert.rejects(read(input(original),{from:'2027-01-01',to:'2027-01-15'}),e=>e.status===422&&/خارج نطاق/.test(e.message));
});
test('rejects missing table or missing day/date instead of guess',async()=>{
 assert.throws(()=>parse('<page width="800" height="600"></page>',scope),e=>e.status===422);
 const xml=await extract(fs.readFileSync(original));
 // Alter only one extracted date token, preserving the original text geometry.
 assert.throws(()=>parse(xml.replaceAll('١٤٤٨/٧/٢٢</word>','١٤٤٨/٧/٢٣</word>'),scope),e=>e.status===422&&/لا يوافق/.test(e.message));
 assert.throws(()=>parse(xml.replaceAll('١٤٤٨/٧/٢٢</word>',' </word>'),scope),e=>e.status===422&&/تاريخًا/.test(e.message));
});
