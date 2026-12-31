'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {headerText}=require('../server-development/school-header-layout.cjs');
test('official header cells centre an individually right-aligned RTL text block',()=>{
 const text='المملكة العربية السعودية<br>وزارة التعليم<br>مدرسة الاختبار الابتدائية';
 const result=headerText(text,'meta');
 assert.match(result,/^<div class="meta" style="text-align:center;vertical-align:middle"><span style="display:inline-block;max-width:100%;text-align:right;direction:rtl;vertical-align:middle">/);
 assert.ok(result.includes(text));assert.ok(result.endsWith('</span></div>'));
});
