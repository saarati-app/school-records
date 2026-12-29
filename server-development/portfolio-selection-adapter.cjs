'use strict';
const policy=require('./portfolio-evidence-selection.cjs'),{readChoices}=require('./portfolio-evidence-choices.cjs'),{createHash}=require('node:crypto');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
function contextFor(a,owner,scope){if(!scope?.academicYear||![1,2].includes(Number(scope.semester)))fail(409,'اختر الفصل الدراسي المعتمد.');return {school:a.school,owner,academicYear:String(scope.academicYear),semester:Number(scope.semester)};}
// A private summary is re-rendered on demand. Its exact transport bytes may
// differ between renderers or requests. The logical proof is the immutable
// approved source/version/archive digest, not the derivative PDF's metadata.
// contentFor still verifies the original archive bytes before selection.
function sourceIdentity(context,r){if(!r.automatic)return null;if(typeof r.record!=='string'||!r.record||!Number.isSafeInteger(r.version)||r.version<1||!/^[a-f0-9]{64}$/.test(r.sha256||''))fail(409,'تعذر مطابقة أصل الشاهد المعتمد.');return createHash('sha256').update(JSON.stringify(['portfolio-private-summary-proof-v1',context.school,context.owner,r.record,r.version,r.sha256,r.category,r.subcategory,r.title])).digest('hex');}
function candidate(context,r){const identity=sourceIdentity(context,r);return {...r,...context,source:r.record?'record:'+r.record:'manual:'+r.id,eligible:true,sensitive:false,archiveSha256:r.automatic?r.sha256:undefined,sha256:r.automatic?undefined:r.sha256,...(identity?{sourceIdentity:identity}:{})};}
function publicRow(r){const {record,version,sourceKey,archiveSha256,content,selectedPages:_old,school,owner,academicYear,semester,eligible,sensitive,...rest}=r;return rest;}
async function select(c,context,rows,load,{withBytes=false,ownerView=false}={}){
 const candidates=rows.map(x=>candidate(context,x)),byKey=new Map(candidates.map(r=>[policy.scopeKey({...context,category:r.category,subcategory:r.subcategory,source:r.source}),r])),choices=await readChoices(c,context);
 const result=await policy.selectEvidence({context,candidates,choices,load:async r=>load(byKey.get(policy.scopeKey({...context,category:r.category,subcategory:r.subcategory,source:r.source}))),includeContent:withBytes});
 const chosen=result.selected.map(s=>{const r=byKey.get(s.key),base=publicRow(r);return {...base,source:r.automatic?'شاهد مرتبط بسجل معتمد':'شاهد مرفق',selectionKey:s.key,selectionStatus:'selected',selectedPages:s.selectedPages,pageCount:s.pageCount,sha256:s.sha256,size:s.size,...(ownerView&&r.record?{sourceRecord:r.record}:{}),...(withBytes?{content:s.content}: {})};});
 const available=ownerView?result.available.map(v=>{const r=byKey.get(v.key),base=publicRow(r);return {...base,source:r.automatic?'شاهد من سجل معتمد':'شاهد مرفق',selectionKey:v.key,selectionStatus:v.status,pageCount:v.pageCount,...(r.record?{sourceRecord:r.record}:{})};}):[];
 return {rows:chosen,availableRows:available,selectionEnabled:true,selectionLimits:{files:policy.MAX_FILES,pages:policy.MAX_PAGES},selectionSummary:result.summaries};
}
async function findCandidate(context,rows,key,load,{includeBytes=false}={}){for(const row of rows){const r=candidate(context,row);if(policy.scopeKey({...context,category:r.category,subcategory:r.subcategory,source:r.source})===key)return {...r,...(includeBytes?{content:await load(r)}:{})};}return null;}
async function yearFor(c,a,scope){const r=(await c.query('SELECT from_day::text AS "from" FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=1 AND reviewed_by IS NOT NULL',[a.school,scope.academicYear])).rows[0];if(!r)fail(409,'اعتمد الفصل الدراسي الأول.');const start=Number(r.from.slice(0,4));return start+'-'+(start+1);}
async function restrictPdf(bytes,pages){const {PDFDocument,PDFName}=require('pdf-lib'),source=await PDFDocument.load(bytes,{updateMetadata:false}),chosen=policy.validatePages(pages,source.getPageCount());if(!chosen)fail(409,'راجع صفحات الشاهد المعتمدة.');const output=await PDFDocument.create();for(const page of await output.copyPages(source,chosen.map(n=>n-1))){for(const key of ['AA','A','Annots','PresSteps'])page.node.delete(PDFName.of(key));output.addPage(page);}return Buffer.from(await output.save({useObjectStreams:true}));}
module.exports={restrictPdf,contextFor,candidate,select,findCandidate,yearFor};
