'use strict';
const {renderCollection,VERSION}=require('./admin-collection-pdf.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const categories=Object.freeze({general:'الاجتماعات العامة',teams:'اجتماعات الفرق المدرسية',committees:'اللجان'});
function eligible(plan,period){return !(plan.templateId===41&&period!==1||plan.templateId===42&&period!==2)}
function selected(project,category,period){if(!Object.hasOwn(categories,category)||![1,2].includes(period))fail(400,'حدد فئة الاجتماعات والفترة.');return project.plans.filter(p=>p.category===category&&eligible(p,period)).map(plan=>{const records=project.records.filter(r=>r.planKey===plan.key&&r.period===period),approved=records.filter(r=>r.approved),pending=records.length-approved.length;return {plan,records,approved,pending,status:approved.length?(pending?'منفذ · قيد التنفيذ':'منفذ'):pending?'قيد التنفيذ':project.role==='supervisor'?'لا يوجد محضر معتمد متاح':'لم ينفذ'};});}
// Internal raster authorization proof binds the exact projected current
// records (including approved versions), viewer, school and reviewed term.
function proofFor(project,scope,category,period){
 if(!project?.ready||!scope?.from||!scope?.to||!Object.hasOwn(categories,category)||![1,2].includes(period))fail(409,'تعذر التحقق من نطاق ملف الاجتماعات.');
 return require('node:crypto').createHash('sha256').update(JSON.stringify([scope.academicYear,scope.semester,scope.revision,scope.from,scope.to,category,period,project])).digest('hex');
}
async function render(store,actor,scope,category,period,{signal=null}={}){
 const project=await store.meetingCollectionProjection(actor,scope);if(!project.ready)fail(409,'أكمل إعداد المدرسة والفصل الدراسي أولًا.');const snapshot=JSON.stringify(project),groups=selected(project,category,period),entries=[],guard=()=>{if(signal?.aborted)fail(503,'توقف تجهيز ملف الاجتماعات.');};
 const ar=x=>String(x).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]),periodText='الفترة '+(period===2?'الثانية':'الأولى');
 for(const g of groups){guard();if(g.approved.length)for(const r of g.approved){guard();const bytes=await store.pdf(actor,r.id,r.version);entries.push({title:r.title,detail:r.date+' · رقم '+ar(r.transactionNumber||'—')+(r.dutyCount?' · مهام مرتبطة: '+ar(r.dutyCount):''),status:'منفذ · معتمد',bytes});}
  if(!g.approved.length||g.pending)entries.push({title:g.plan.title,detail:periodText+(g.pending?' · لا تُضم المسودات إلى الملف التجميعي.':''),status:g.pending?'قيد التنفيذ':g.status});
 }
 const bytes=await renderCollection({kind:category,schoolName:project.schoolName,scope,title:categories[category],subtitle:periodText+' · فهرس المحاضر والحالة الفعلية',entries},{signal});
 guard();if(JSON.stringify(await store.meetingCollectionProjection(actor,scope))!==snapshot)fail(409,'تغيرت الاجتماعات أو صلاحية الاطلاع؛ أعد فتح الملف التجميعي.');Object.defineProperty(bytes,'collectionRasterProof',{value:proofFor(project,scope,category,period)});return bytes;
}
module.exports={categories,eligible,selected,render,proofFor,VERSION};
