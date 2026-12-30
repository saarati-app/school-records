'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),B=require('../server-development/book-question-bank.cjs'),M=require('../server-development/teacher-assessment-model.cjs'),C=require('../server-development/curriculum-library.cjs');
const scope={academicYear:'1448',semester:2};
function source(grade,subject,kind){
 const book=C.catalog({records:[{...C.defaultCatalogue.find(x=>x.grade===grade&&x.subject.includes(subject)),label:'تجربة فقط — كتاب اصطناعي',semester:2,bytesVerified:true,sha256:'a'.repeat(64),bytes:1200,pages:1,termEvidence:'https://www.moe.gov.sa/fixture',reviewedAt:'2026-12-30T00:00:00Z'}]})[0];
 const continuous=subject==='علوم'&&grade<=2;
 return B.build({book,meta:{grade,subject},scope,draft:{bookId:book.id,fileSha256:book.sha256,bytes:1200,reviewed:true,pages:[{number:1,characters:80,textSha256:'1'.repeat(64),readable:true}],excludedPages:[],lessons:[{title:'ناتج تجريبي',from:1,to:1,outcomes:[{text:'ناتج تعلم مراجع تجريبي',kind,criterion:'معيار القياس',page:1,...(continuous?{levels:['أدى بمساعدة','أدى باستقلال']}: {})}]}],policy:{reference:'مرجع اصطناعي مراجع',edition:'1',modes:continuous?{skill:{minutes:15,minItemsPerSkill:1}}:{diagnostic:{total:'4',minutes:2,minItemsPerSkill:2}}}}}).source;
}
test('original grade-1 Arabic picture items, answers and group provenance',()=>{
 const s=source(1,'لغتي','arabicPicture'),items=s.lessons[0].skills[0].items;assert.equal(items.length,12);assert.equal(new Set(items.map(i=>i.visual.target)).size,3);assert.equal(items.find(i=>i.visual.target==='book'&&i.prompt.includes('الحرف الأول')).answer,'ك');
 const design=M.generate(s,{mode:'diagnostic',semester:2,lessonIds:['L1'],total:'4',minutes:2,variants:1});assert.equal(design.variants[0].groups.flatMap(g=>g.items).length,2);assert.ok(design.variants[0].groups.flatMap(g=>g.items).every(i=>i.visual.kind==='object'));
});
test('count and plant graphics are bounded, science remains qualitative',()=>{
 const s=source(1,'رياضيات','mathAdd'),items=s.lessons[0].skills[0].items;assert.equal(items.length,24);assert.ok(items.every(i=>i.visual.kind==='count'));for(const i of items.filter(x=>x.type==='multiple-choice'))assert.equal(String(i.visual.groups.reduce((a,b)=>a+b,0)),i.answer.replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-1632)));
 const plant=source(1,'علوم','sciencePlant');assert.equal(plant.policy.assessment,'continuous');assert.ok(plant.lessons[0].skills[0].items.every(i=>i.type==='performance'&&i.visual.kind==='plant'&&i.rubric.levels.length===2));
});
test('untrusted visual data rejected',()=>{
 const s=source(1,'لغتي','arabicPicture');s.lessons[0].skills[0].items[0].visual={kind:'object',target:'pencil',url:'https://example.com'};assert.throws(()=>M.validateSource(s,1,'لغتي'));
});
