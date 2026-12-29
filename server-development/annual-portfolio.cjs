'use strict';
// Read-only year-end review of canonical evidence. Never retag, merge, export
// original bytes, mutate an academic term, or issue an official portfolio here.
const crypto=require('node:crypto'),academic=require('./academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const sha=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
// User-entered metadata is not a civil-ID field. Nevertheless mask long digit
// sequences (all supported Arabic digits, with separators) in this new view.
// Original attachments may contain identity documents, so do not return or
// render their bytes through the annual review endpoint.
const safeText=(v,fallback)=>typeof v==='string'&&v.trim()?v.trim().replace(/(?:[0-9٠-٩۰-۹][\s\p{Pd}./_]*?){9,}[0-9٠-٩۰-۹]/gu,'[بيانات محجوبة]').slice(0,160):fallback;
async function reviewedTerms(c,a,academicYear){
 const y=academic.year(academicYear),found=(await c.query('SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to",revision FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 ORDER BY semester FOR SHARE',[a.school,y])).rows;
 const first=found.find(r=>Number(r.semester)===1),second=found.find(r=>Number(r.semester)===2);
 if(!first)fail(409,'اعتمد نطاق الفصل الأول أولًا لرؤية ملف الإنجاز السنوي.');
 academic.checkDates(first,first.from,first.to);
 const start=Number(first.from.slice(0,4)),year=start+'-'+(start+1);
 if(first.to.slice(0,4)>String(start+1))fail(409,'نطاق الفصل الأول لا يطابق العام السنوي.');
 if(second){academic.checkDates(second,second.from,second.to);if(second.from<=first.to||Number(second.from.slice(0,4))<start||Number(second.to.slice(0,4))>start+1)fail(409,'راجع حدود الفصلين المعتمدة؛ لا يمكن جمع نطاق متداخل أو خارج العام.');}
 return {academicYear:y,year,scopes:[first,...(second?[second]:[])],terms:[first,second||{academicYear:y,semester:2,from:null,to:null,revision:0}],bothReviewed:!!second};
}
function summarize({a,scope,catalog,ownerName,schoolName,rows}){
 const groups=new Map(),terms=new Set(scope.scopes.map(t=>Number(t.semester)));let excluded=0;
 for(const r of rows){
  if(!Number.isInteger(r.category)||!Number.isInteger(r.subcategory)||!catalog[r.category-1]?.[r.subcategory]||!/^[a-f0-9]{64}$/.test(r.sha256))fail(409,'تعذر مطابقة أحد الشواهد المحفوظة؛ لم تُنشأ مراجعة ناقصة.');
  const tag=r.academicScope;let semester='unknown';
  if(tag){if(tag.academicYear!==scope.academicYear){excluded++;continue;}if(!terms.has(Number(tag.semester))){excluded++;continue;}semester=Number(tag.semester);}
  const pages=Array.isArray(r.selectedPages)?r.selectedPages:null;if(pages&&(!pages.length||pages.length>3||pages.some((v,i)=>!Number.isInteger(v)||v<1||pages.indexOf(v)!==i)))fail(409,'تعذر مطابقة صفحات الشاهد.');// Selected automatic rows are safe transient summaries; exact derivative
  // bytes are independently validated by the selector, but mutable PDF
  // metadata must not invalidate a read-only annual review. Legacy/manual
  // evidence still uses its immutable original byte SHA.
  const identity=r.automatic&&pages?r.sourceIdentity:r.sha256;if(!/^[a-f0-9]{64}$/.test(identity||''))fail(409,'تعذر مطابقة أصل الشاهد المعتمد.');
  const group=JSON.stringify([r.category,r.subcategory,identity,...(pages?[pages]:[])]);let entry=groups.get(group);
  if(!entry){entry={key:sha([a.school,a.id,scope.academicYear,scope.year,group]),category:r.category,subcategory:r.subcategory,title:safeText(r.title,'شاهد محفوظ'),provenance:[],copies:0,automatic:false,...(pages?{selectedPages:pages,pageCount:pages.length}:{})};groups.set(group,entry);}
  if(!entry.provenance.includes(semester))entry.provenance.push(semester);
  entry.copies++;entry.automatic||=!!r.automatic;
 }
 const evidence=[...groups.values()].map(r=>({...r,provenance:r.provenance.sort((x,y)=>String(x).localeCompare(String(y)))})).sort((x,y)=>x.category-y.category||x.subcategory-y.subcategory||x.title.localeCompare(y.title)||x.key.localeCompare(y.key));
 if(evidence.length>1000)fail(413,'عدد الشواهد السنوية كبير؛ راجع الملف على مستوى الفصلين.');
 const summary={academicYear:scope.academicYear,year:scope.year,bothReviewed:scope.bothReviewed,terms:scope.terms.map(t=>({semester:Number(t.semester),from:t.from,to:t.to,reviewed:!!t.revision,revision:Number(t.revision)})),ownerName:safeText(ownerName,a.role==='manager'?'مدير المدرسة':'المعلم'),schoolName:safeText(schoolName,'المدرسة'),role:a.role,catalog,evidence,counts:{unique:evidence.length,duplicates:evidence.reduce((n,r)=>n+r.copies-1,0),unknown:evidence.filter(r=>r.provenance.includes('unknown')).length,excluded},officialIssuance:false,attachmentPreview:false};
 return {...summary,revision:sha(['annual-portfolio-review-v1',a.school,a.id,summary])};
}
module.exports={reviewedTerms,summarize};
