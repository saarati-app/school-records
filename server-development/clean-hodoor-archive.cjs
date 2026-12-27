'use strict';
// Manager-only current Hodoor archive; exact immutable approved originals are
// copied into a single view without changing them or historical signed copies.
const {PDFDocument}=require('pdf-lib'),{renderHtml,logo}=require('./accountability-pdf.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const isPaper=id=>typeof id==='string'&&/^paper-attendance-[a-f0-9]{64}$/.test(id);
async function index(store,a,scope){
 if(a.role!=='manager')fail(403,'Manager only');const raw=(await store.list(a,scope)).filter(x=>isPaper(x.id)&&!x.cancelled);
 if(raw.length>500)fail(413,'اختر السجلات الفردية؛ عدد الملفات كبير جدًا.');
 const records=[];for(const ref of raw){const r=await store.read(a,ref.id);const p=r.paperAttendance;if(!p||r.school!==a.school||r.cancelled||r.version!==ref.version)fail(409,'تغير السجل؛ أعد فتح القائمة.');records.push({id:r.id,version:r.version,teacher:p.teacher,name:p.displayName,date:p.date,approved:!!r.approval,arrival:!!p.arrival,departure:!!p.departure});}
 records.sort((x,y)=>x.date.localeCompare(y.date)||x.name.localeCompare(y.name)||x.id.localeCompare(y.id));
 const directory=await store.paperDirectory(a),by=new Map((directory.teachers||[]).map(t=>[t.id,{teacher:t.id,name:t.name,dates:[],count:0,pending:0}]));for(const r of records){if(!by.has(r.teacher))by.set(r.teacher,{teacher:r.teacher,name:r.name,dates:[],count:0,pending:0});const item=by.get(r.teacher);if(r.approved){item.count++;item.dates.push(r.date)}else item.pending++}
 return {records,teachers:[...by.values()].sort((a,b)=>a.name.localeCompare(b.name)),count:records.filter(r=>r.approved).length};
}
async function archive(store,a,scope,teacher,{includeIdentity=false}={}){
 const model=await index(store,a,scope);if(teacher!==null&&!model.teachers.some(t=>t.teacher===teacher))fail(404,'ملف المعلم غير متاح.');
 const selected=model.records.filter(r=>r.approved&&(!teacher||r.teacher===teacher));const doc=await PDFDocument.create({updateMetadata:false});let total=0;
 async function copy(bytes){total+=bytes.length;if(total>16*1024*1024)fail(413,'حجم الملف كبير؛ افتح السجلات الفردية.');const src=await PDFDocument.load(bytes,{updateMetadata:false});if(doc.getPageCount()+src.getPageCount()>100)fail(413,'عدد الصفحات كبير؛ افتح السجلات الفردية.');for(const page of await doc.copyPages(src,src.getPageIndices()))doc.addPage(page)}
 if(!selected.length){const person=teacher?model.teachers.find(t=>t.teacher===teacher).name:'جميع المعلمين';await copy(await renderHtml('<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>@page{size:A4;margin:20mm}body{font:15pt "Noto Naskh Arabic";color:#175548}img{width:45mm}h1{margin-top:28mm}</style><img src="'+logo+'"><h1>سجل تعطل حضوري للمعلمين</h1><p>'+esc(person)+'</p><p>لا توجد سجلات مكتملة ومعتمدة في الفصل الحالي.</p></html>'))}
 for(const r of selected){const current=await store.read(a,r.id);if(current.version!==r.version||!current.approval||current.cancelled||current.paperAttendance?.teacher!==r.teacher)fail(409,'تغير السجل؛ أعد فتح المعاينة.');await copy(await (includeIdentity?store.exportAccountabilityIdentity(a,r.id,r.version,scope):store.pdf(a,r.id,r.version)))}
 if(JSON.stringify(await index(store,a,scope))!==JSON.stringify(model))fail(409,'تغير السجل؛ أعد فتح المعاينة.');
 return Buffer.from(await doc.save());
}
// Exact same authorized record set and immutable archive digests are checked
// before using any prepared bytes, after building, and before HTTP delivery.
const cache=require('./private-pdf-cache.cjs'),scheduler=require('./private-pdf-preparation.cjs'),hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const sameScope=(a,b)=>a&&b&&['academicYear','semester','revision','from','to'].every(k=>String(a[k])===String(b[k]));
async function plan(store,a,scope,teacher){
 const model=await index(store,a,scope);if(teacher!==null&&!model.teachers.some(t=>t.teacher===teacher))fail(404,'ملف المعلم غير متاح.');
 const refs=model.records.filter(r=>r.approved&&(!teacher||r.teacher===teacher));
 const sources=await store.hodoorArchiveSources(a,refs,scope);
 const fence=hash(JSON.stringify([scope.academicYear,scope.semester,scope.revision,scope.from,scope.to,teacher,model,sources.map(x=>[x.record.id,x.record.version,x.archive.approval_digest,x.archive.byte_digest])]));
 return {model,refs,sources,fence,selection:{family:'hodoor',route:'clean-hodoor/archive.pdf',teacher,fence},key:['hodoor-current-v1',fence]};
}
async function verifyPlan(store,a,scope,teacher,expected,live){
 await live();const next=await plan(store,a,scope,teacher);if(next.fence!==expected.fence)fail(409,'تغير سجل التعطل؛ أعد فتح الملف.');await live();return next;
}
async function combine(input,{signal}={}){
 const doc=await PDFDocument.create({updateMetadata:false});let total=0;const redacted=require('./redacted-approved-pdf.cjs');
 for(const {record,archive} of input.sources){
  if(signal?.aborted)fail(503,'Preparation canceled');const bytes=await (signal?redacted.preparePaper(record,archive,signal):redacted.approved(record,archive));total+=bytes.length;if(total>16*1024*1024)fail(413,'حجم الملف كبير؛ افتح السجلات الفردية.');
  const src=await PDFDocument.load(bytes,{updateMetadata:false});if(doc.getPageCount()+src.getPageCount()>100)fail(413,'عدد الصفحات كبير؛ افتح السجلات الفردية.');for(const p of await doc.copyPages(src,src.getPageIndices()))doc.addPage(p);
 }
 if(signal?.aborted)fail(503,'Preparation canceled');return Buffer.from(await doc.save());
}
async function schedule(store,a,scope,teacher,input,auth,terms){
 if(!input.refs.length||!auth?.hasActiveSession||!terms)return false;
 const expected={fence:input.fence},selection=input.selection;input=null;
 const live=async()=>{if(!await auth.hasActiveSession(a.id,a.school,'manager')||!sameScope(await terms.resolve(a,{academicYear:scope.academicYear,semester:scope.semester},{requireDates:false}),scope))fail(403,'Archive authorization changed');};
 return scheduler.scheduleDerived(a,scope,selection,signal=>cache.runHodoorPreparation(a,scope,async()=>{
  if(signal.aborted)return false;const current=await verifyPlan(store,a,scope,teacher,expected,live);let bytes=cache.peek(current.key);
  if(!bytes){bytes=await combine(current,{signal});if(signal.aborted)return false;await verifyPlan(store,a,scope,teacher,current,live);if(signal.aborted)return false;cache.remember(current.key,bytes);}
  await require('./private-pdf-raster.cjs').primePreparedFirstPage(a,bytes,1440);if(signal.aborted)return false;await live();return true;
 }));
}
async function current(store,a,scope,teacher,live){
 // Unscoped legacy callers retain the protected historical route; preparation
 // is only for explicit, currently reviewed manager term.
 if(!scope||!Number.isSafeInteger(scope.revision)){const bytes=await archive(store,a,scope,teacher);await live();return bytes;}
 let input=await plan(store,a,scope,teacher);const done=scheduler.beginDerivedForeground(a,scope,input.selection);
 try{
  let bytes=cache.peek(input.key);
  if(!bytes){const pending=scheduler.joinDerived(a,scope,input.selection);if(pending){await pending;input=await verifyPlan(store,a,scope,teacher,input,live);bytes=cache.peek(input.key);}}
  if(!bytes){bytes=input.refs.length?await combine(input):await archive(store,a,scope,teacher);await verifyPlan(store,a,scope,teacher,input,live);if(input.refs.length)cache.remember(input.key,bytes);}
  else await verifyPlan(store,a,scope,teacher,input,live);
  return bytes;
 }finally{done();}
}
module.exports={index,archive,plan,schedule,current,sameScope};