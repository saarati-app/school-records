'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
test('Arabic normalization and unknown glyphs require visual review',async()=>{
 const o=await import('../clean-v5/book-ocr.mjs');
 const good=o.toLines('الدرس: الْجَمْعُ\nناتج التعلم: يحسب التلميذ مجموع عددين');
 assert.equal(o.textQuality(good).suspicious,false);
 assert.ok(o.proposedHeading(good).includes('الدرس'));
 assert.deepEqual(o.proposedOutcomes(good),['يحسب التلميذ مجموع عددين']);
 assert.equal(o.textQuality(o.toLines('ملف عربي \uE000\uFFFD كلمات مشوّهة')).suspicious,true);
 assert.equal(o.textQuality(o.toLines('')).suspicious,true);
 assert.equal(o.textQuality(o.toLines('wrong language English')).suspicious,true);
 assert.deepEqual(o.proposedOutcomes(o.toLines('ناتج التعلم: يحسب')),[]);
 assert.equal(o.proposedHeading(o.toLines('تمرين ٣: أكمل العدد')),null);
});
test('OCR module and exact same-origin Arabic worker assets are present',()=>{
 const root=path.join(__dirname,'..');
 const a=require('../server-development/pdf-preview-vendor-assets.cjs').pdfPreviewVendorAssets(root);
 for(const p of ['tesseract.esm.min.js','worker.min.js','core/tesseract-core-lstm.wasm.js','core/tesseract-core-simd-lstm.wasm.js','lang/ara.traineddata.gz'])assert.ok(a['/hani-pdf-engine/ocr/'+p].body.length>10000);
 const b=require('../server-development/clean-v5-assets.cjs').assets(root,{HANI_PILOT_RELEASE_SHA:'a'.repeat(40),HANI_PILOT_RELEASE_NUMBER:'579',HANI_PILOT_DEPLOYED_AT:'2027-02-03T00:00:00Z'});assert.match(b['/clean-v5/teacher-assessment.js'].body.toString(),/from '.\/book-ocr\.mjs\?release=a{40}'/);assert.ok(b['/clean-v5/book-ocr.mjs']);
});
