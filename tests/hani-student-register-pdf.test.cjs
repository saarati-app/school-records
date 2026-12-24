'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {PDFDocument,PDFName,PDFDict,PDFArray,PDFRawStream,decodePDFRawStream,StandardFonts}=require('pdf-lib');
const {prepare,registerHtml,renderStudentRegister}=require('../server-development/v5-student-register-pdf.cjs');
const day='2027-02-07';
const hash=b=>createHash('sha256').update(b).digest('hex');
const fixture=()=>({school:'مدرسة تجريبية',from:day,to:day,synthetic:true,students:[{id:'demo-1',name:'طالب تجريبي ١',grade:1,section:'أ',days:[{date:day,slots:[{period:1,status:'present',lateMinutes:8},{period:2,status:'absent'},{period:3,status:'excused-leave'}],parentEvidence:{status:'approved',source:'ولي الأمر',body:'إفادة اصطناعية معتمدة'}}]},{id:'demo-2',name:'طالب تجريبي ٢',grade:2,section:'أ',days:[{date:day,slots:[{period:1,status:'absent'}],parentEvidence:{status:'pending',body:'PRIVATE_PENDING_SENTINEL'}}]}],evidence:[]});
const attach=(id,name,type,b)=>({studentId:'demo-1',date:day,id,name,type,status:'approved',sha:hash(b),data:b.toString('base64')});
test('daily student record shows late separately and rejects range, unapproved evidence, altered bytes and eighth period',()=>{
 let f=fixture();assert.match(registerHtml(f),/8 د تأخر/);assert.match(registerHtml(f),/بانتظار الاعتماد/);assert.ok(!registerHtml(f).includes('PRIVATE_PENDING_SENTINEL'));
 assert.throws(()=>prepare({...f,to:'2027-02-08'}),{status:400});
 assert.throws(()=>prepare({...f,students:[{...f.students[0],days:[{...f.students[0].days[0],slots:[{period:8,status:'present'}]}]}]}),{status:409});
 const b=Buffer.from('%PDF-1.4\nsynthetic only');const a=attach('e','اختبار.pdf','application/pdf',b);
 assert.throws(()=>prepare({...f,evidence:[{...a,status:'pending'}]}),{status:400});
 assert.throws(()=>prepare({...f,evidence:[{...a,sha:'0'.repeat(64)}]}),{status:409});
 assert.throws(()=>prepare({...f,evidence:[{...a,studentId:'demo-2'}]}),{status:403});
});
test('actual PDF opens directly on daily table with vector fonts, preserves embedded originals and appends safe visual pages', {timeout:30000},async()=>{
 const proof=await PDFDocument.create();const page=proof.addPage([595.28,841.89]);const font=await proof.embedFont(StandardFonts.Helvetica);page.drawText('SYNTHETIC EVIDENCE ONLY',{x:40,y:700,font,size:18});
 // Non-executable marker in the source page action dictionary; visual copy strips it while original attached bytes remain exact.
 page.node.set(PDFName.of('AA'),proof.context.obj({SyntheticMarker:'test'}));
 const bytes=Buffer.from(await proof.save());
 // One-pixel verified PNG, preview source's dimensions are retained.
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
 const data=fixture();data.students[0].days[0].parentEvidence.signature={version:1,strokes:[{width:.02,points:[[.1,.2],[.4,.5]]}]};assert.match(registerHtml(data),/التوقيع الفعلي المحفوظ/);assert.match(registerHtml(data),/<polyline/);data.evidence=[attach('e1','إثبات تجريبي.pdf','application/pdf',bytes),attach('e2','صورة تجريبية.png','image/png',png)];
 const output=await renderStudentRegister(data),doc=await PDFDocument.load(output,{throwOnInvalidObject:true});
 assert.equal(doc.getPageCount(),4,'one daily table, one approved evidence page, original PDF page, original image page: no separate cover');
 const resources=doc.getPage(0).node.Resources();assert.ok(resources.lookup(PDFName.of('Font')).keys().length>0,'first daily table uses embedded vector fonts');
 const x=resources.lookup(PDFName.of('XObject'));assert.ok(x.keys().some(k=>{const image=x.lookup(k);return image.dict.get(PDFName.of('Subtype'))===PDFName.of('Image')&&Number(image.dict.get(PDFName.of('Width')).toString())===588&&Number(image.dict.get(PDFName.of('Height')).toString())===331;}),'first table retains actual Ministry logo');
 assert.equal(doc.getPage(2).node.get(PDFName.of('AA')),undefined);
 const names=doc.catalog.lookup(PDFName.of('Names'),PDFDict).lookup(PDFName.of('EmbeddedFiles'),PDFDict).lookup(PDFName.of('Names'),PDFArray);
 assert.equal(names.size(),4);const embedded=new Map();
 for(let i=0;i<names.size();i+=2){const name=names.get(i).decodeText(),file=names.lookup(i+1,PDFDict),stream=file.lookup(PDFName.of('EF'),PDFDict).lookup(PDFName.of('F'),PDFRawStream);embedded.set(name,Buffer.from(decodePDFRawStream(stream).decode()));}
 assert.deepEqual(embedded.get('E-001-01.pdf'),bytes);assert.deepEqual(embedded.get('E-001-02.png'),png);
});

test('blank student daily template is a single table, no fake pupil or date',async()=>{const data={from:'2000-01-01',to:'2000-01-01',students:[],evidence:[],blankTemplate:true},html=registerHtml(data);assert.match(html,/النموذج الفارغ دون إنشاء سجل/);assert.match(html,/الحصة السابعة/);assert.doesNotMatch(html,/2000-01-01/);assert.throws(()=>prepare({...fixture(),blankTemplate:true}),{status:400});const doc=await PDFDocument.load(await renderStudentRegister(data));assert.equal(doc.getPageCount(),1);assert.ok(doc.getPage(0).node.Resources().lookup(PDFName.of('Font')).keys().length>0);});
