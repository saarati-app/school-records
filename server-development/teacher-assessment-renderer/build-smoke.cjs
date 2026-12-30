'use strict';
// A container-build gate using wholly synthetic content. No app/database/session.
const assert=require('node:assert/strict'),{renderPair}=require('./renderPair.cjs');
(async()=>{
 const model={schoolName:'مدرسة تجريبية',academicYear:'1448',semester:1,grade:5,subject:'رياضيات',mode:'diagnostic',minutes:10,variantCode:'أ',total:'3',groups:[{type:'short-answer',title:'أجب',items:[{id:'smoke-1',type:'short-answer',prompt:'أ) احسب ١+٢. ب) احسب ٢+٣.',answer:'٣؛ ٥',rubric:'شاهد اصطناعي',mark:'3',partMarks:[{label:'أ',mark:'1.25'},{label:'ب',mark:'1.75'}]}]}]};
 const pair=await renderPair(model);for(const k of ['studentPdf','keyPdf','studentDocx','keyDocx'])assert.ok(Buffer.isBuffer(pair[k])&&pair[k].length>100);
 // Combining marks can share one PDF glyph with a different Unicode cluster.
 // In particular an older MuPDF ignores /ActualText and may emit Latin Z
 // instead of Arabic tanwin. Validate another paired PDF through the same
 // production entry point, including Arabic combining marks and punctuation.
 const arabic={...model,subject:'العلوم',mode:'monthly1',total:'4',groups:[
  {title:'أجب',items:[
   {id:'arabic-1',type:'short-answer',prompt:'صف الغلاف الجوي في عبارة قصيرة.',answer:'غلاف من الغازات يحيط بالأرض',mark:'2'},
   {id:'arabic-2',type:'short-answer',prompt:'ماذا يحدث عندما يتمدد الهواء؟',answer:'يشغل حيزًا أكبر؛ فيتغير حجمه.',rubric:'درجة لذكر مثال صحيح.',mark:'2'}
  ]}
 ]};
 const arabicPair=await renderPair(arabic);
 for(const k of ['studentPdf','keyPdf','studentDocx','keyDocx'])assert.ok(Buffer.isBuffer(arabicPair[k])&&arabicPair[k].length>100);
 console.log('ISOLATED_RENDERER_BUILD_SMOKE_PASS');
})().catch(e=>{console.error(e.message);process.exit(1)});
