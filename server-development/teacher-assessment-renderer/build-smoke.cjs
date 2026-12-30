'use strict';
// A container-build gate using wholly synthetic content. No app/database/session.
const assert=require('node:assert/strict'),{renderPair}=require('./renderPair.cjs');
(async()=>{
 const model={schoolName:'مدرسة تجريبية',academicYear:'1448',semester:1,grade:5,subject:'رياضيات',mode:'diagnostic',minutes:10,variantCode:'أ',total:'3',groups:[{type:'short-answer',title:'أجب',items:[{id:'smoke-1',type:'short-answer',prompt:'أ) احسب ١+٢. ب) احسب ٢+٣.',answer:'٣؛ ٥',rubric:'شاهد اصطناعي',mark:'3',partMarks:[{label:'أ',mark:'1.25'},{label:'ب',mark:'1.75'}]}]}]};
 const pair=await renderPair(model);for(const k of ['studentPdf','keyPdf','studentDocx','keyDocx'])assert.ok(Buffer.isBuffer(pair[k])&&pair[k].length>100);
 console.log('ISOLATED_RENDERER_BUILD_SMOKE_PASS');
})().catch(e=>{console.error(e.message);process.exit(1)});
