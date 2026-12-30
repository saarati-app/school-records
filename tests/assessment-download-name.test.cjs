'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),N=require('../server-development/assessment-download-name.cjs');
test('immutable meaningful filenames distinguish mode, semester, grade, variant, key and format',()=>{
 const meta={grade:5,section:'أ',subject:'علوم',teacher:'NOT-A-FILE-COMPONENT',recordId:'NOT-A-UUID-COMPONENT'};
 const a=N.filename(meta,{mode:'monthly1',semester:2},'أ','student-pdf'),b=N.filename(meta,{mode:'monthly1',semester:2},'ب','key-docx');
 assert.equal(a,'اختبار الفترة الأولى - علوم - خامس أ - الفصل الثاني - نموذج أ.pdf');
 assert.equal(b,'نموذج الإجابة - اختبار الفترة الأولى - علوم - خامس أ - الفصل الثاني - نموذج ب.docx');
 const header=N.disposition('key-docx',b);assert.match(header,/^attachment; filename="assessment-answer.docx"; filename\*=UTF-8''/);assert.equal(decodeURIComponent(header.split("filename*=UTF-8''")[1]),b);
 assert.notEqual(a,N.filename(meta,{mode:'monthly2',semester:2},'أ','student-pdf'));
 assert.notEqual(a,N.filename(meta,{mode:'monthly1',semester:1},'أ','student-pdf'));
});
test('Windows path controls, bidi overrides, newlines, reserved characters and long metadata are sanitized',()=>{
 const meta={grade:5,section:'../../أ\r\n',subject:'علوم:/\\\u202e\r\n*?"|<> '+('س'.repeat(300)),teacher:'private'};
 const file=N.filename(meta,{mode:'monthly1',semester:1},'أ','student-pdf');
 assert.ok(!/[\p{Cc}\p{Cf}<>:"/\\|?*]/u.test(file));assert.ok(file.endsWith('.pdf'));assert.ok(Buffer.byteLength(file)<255);assert.ok(!file.includes('private'));assert.ok(!N.disposition('student-pdf',file).includes('\r'));
});
