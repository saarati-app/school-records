'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{renderPair}=require('../server-development/teacher-assessment-renderer/renderPair.cjs');
test('exact paired renderer, nested labels, decimal marks, refusal of ambiguous labels', {timeout:120000},async()=>{
 const item={id:'nested-a',type:'short-answer',prompt:'أ) احسب المساحة، ب) احسب المحيط لمستطيل طوله ٧ سم وعرضه ٣ سم.',answer:'المساحة ٢١ سم²؛ المحيط ٢٠ سم',mark:'3',partMarks:[{label:'أ',mark:'1.25'},{label:'ب',mark:'1.75'}]};
 const model={schoolName:'مدرسة تجريبية',academicYear:'1448',semester:1,grade:5,subject:'الرياضيات',mode:'monthly1',minutes:30,variantCode:'أ',total:'3',groups:[{title:'أجب',items:[item]}]};
 const pair=await renderPair(model);for(const k of ['studentPdf','keyPdf','studentDocx','keyDocx'])assert.ok(Buffer.isBuffer(pair[k])&&pair[k].length>100);
 await assert.rejects(()=>renderPair({...model,groups:[{title:'أجب',items:[{...item,prompt:'احسب مساحة المستطيل'}]}]}),/missing or ambiguous/);
 await assert.rejects(()=>renderPair({...model,groups:[{title:'أجب',items:[{...item,partMarks:[{label:'أ',mark:'1'},{label:'ب',mark:'1'}]}]}]}),/do not add up/);
 await assert.rejects(()=>renderPair({...model,groups:[{title:'أجب',items:[{...item,prompt:'أ) احسب المساحة. أ) احسب العرض. ب) احسب المحيط.'}]}]}),/missing or ambiguous/);
 console.log('PAIRED_EXACT_NESTED_MARKS_AND_GEOMETRY_PASS');
});
