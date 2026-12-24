'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{PDFDocument,PDFName,PDFArray}=require('pdf-lib'),p=require('../server-development/sequential-policy.cjs'),{parse,identityPdf}=require('../server-development/v5-meeting-identity.cjs'),ext=require('../server-development/v5-meeting-extensions.cjs');
test('new exam meetings enforce exact period and a week of preparation; plans not signed records',()=>{
 const row={title:ext.catalog[2].title,period:0,date:'2026-12-20',examStart4998:'2026-12-27'};
 assert.doesNotThrow(()=>ext.validate(row));assert.throws(()=>ext.validate({...row,examStart4998:'2026-12-26'}),/أسبوع/);assert.throws(()=>ext.validate({...row,period:1}),/الفترة/);assert.throws(()=>ext.validate({...row,date:'2026-02-30'}),/تاريخ/);assert.throws(()=>ext.snapshot({adminPlanner2026:{meetings:[{...row,examStart4998:'2026-12-25'}]}}),/أسبوع/);
});
test('three official conduct and guide references are own-host clickable PDF annotations, four titles exact and new',async()=>{
 for(const c of ext.catalog){const id=Number(c.id.slice(1)),raw=fs.readFileSync(path.join(__dirname,'..','templates4985','identity-'+id+'.pdf')),doc=await PDFDocument.load(raw);assert.equal(doc.getPageCount(),id<=40?3:2);assert.ok(doc.getForm().getFields().some(f=>f.getName()==='person_12'));assert.deepEqual(raw,fs.readFileSync(path.join(__dirname,'..','v5-original','templates4985','identity-'+id+'.pdf')));
 if(id<=40){const ann=doc.getPages()[2].node.lookup(PDFName.of('Annots'),PDFArray);assert.ok(ann.size()>=2);for(let i=0;i<ann.size();i++){const uri=ann.lookup(i).lookup(PDFName.of('A'))?.lookup(PDFName.of('URI'))?.decodeText();assert.match(uri,/^https:\/\/91\.226\.221\.62\/hani-guides\//)}}
 }
});
test('all four new titles render actual identity PDFs, with approved archive and no editable signature fields',{skip:!process.env.HANI_MEETING_REAL_PDF,timeout:120000},async()=>{
 const m={id:'manager',school:'synthetic',role:'manager'},t={id:'teacher',school:'synthetic',role:'teacher'},ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};
 for(const c of ext.catalog){const id=Number(c.id.slice(1)),row={title:c.title,period:id===42?1:0,date:'2026-12-20',examStart4998:'2026-12-27'},body=[c.title,'المدرسة: مدرسة اختبار','رئيس الاجتماع: مدير اختبار','التاريخ: '+row.date,'رقم الاجتماع: 1','الفصل والفترة: الأول / '+(id===42?'الثانية':'الأولى'),'المكان: الإدارة','الوقت: 08:00','جدول الأعمال:\n'+ext.agendaPrefix(row)+'موضوع اختبار','التوصيات المقترحة:\nتوصية اختبار','القرارات المعتمدة:\nقرار اختبار','موعد الاجتماع القادم: —','الحاضرون:\nمعلم اختبار — معلم'].join('\n');
 assert.equal(parse(body).id,id);let r=p.create(m,'v5-meeting-'+('a'.repeat(63)+(id%10)),body,[{id:'one',role:'teacher',account:t.id},{id:'two',role:'manager',account:m.id}]);r=p.sign(t,r,r.version,'one',ink);r=p.sign(m,r,r.version,'two',ink);r=p.approve(m,r,r.version);const bytes=await identityPdf(r),pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),id<=40?3:2);assert.equal(pdf.getForm().getFields().length,0);assert.equal(pdf.getTitle(),c.title);assert.match(pdf.getSubject(),new RegExp('Approved identity '+id));
 }
});
