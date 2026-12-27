'use strict';
// Development export: approved snapshot and vector signature appendix.
// Scoped synthetic staff accountability adds its own approved Arabic form.
const policy=require('./sequential-policy.cjs');
const {PDFDocument,StandardFonts,rgb}=require('pdf-lib');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
async function validateSource(source){try{const raw=Buffer.from(source.pdf,'base64');if(raw.subarray(0,5).toString()!=='%PDF-')throw Error('header');const doc=await PDFDocument.load(raw,{updateMetadata:false});if(doc.getPageCount()>100||source.positions.some(p=>p.page>doc.getPageCount()||doc.getPage(p.page-1).getRotation().angle!==0))throw Error('page');return doc;}catch{fail(400,'Invalid or unsupported source PDF');}}
function drawInk(page,slot,x,y,width,height){const scale=slot.size||1,blue=rgb(25/255,77/255,166/255),px=q=>x+width*(1-scale)/2+q[0]*width*scale,py=q=>y+height*(1-scale)/2+(1-q[1])*height*scale;for(const stroke of slot.ink.strokes){const radius=stroke.width*width*scale/2;for(let j=0;j<stroke.points.length;j++){const q=stroke.points[j];page.drawCircle({x:px(q),y:py(q),size:radius,color:blue});if(j){const a=stroke.points[j-1];page.drawLine({start:{x:px(a),y:py(a)},end:{x:px(q),y:py(q)},thickness:radius*2,color:blue});}}}}
async function exportApprovedBase(record,version){
 const candidates=[record,...(record.history||[]).map(h=>h.snapshot)];
 const r=version===undefined?record:candidates.find(x=>x.version===version);
 if(!r||!policy.verify(r))fail(409,'Approved snapshot required');
 const renderOfficial=html=>require('./accountability-pdf.cjs').renderHtml(html,{priority:'official',schoolStamp:html.includes('hani-pdf-stamp:school')?require('./approval-stamp.cjs').resource(r):null});
 if(r.cleanDocument&&r.cleanDocument.kind!=='meeting')return require('./clean-document-pdf.cjs').render(r);
 if(/^v5-editorial-[a-f0-9]{64}$/.test(r.id)&&!r.source)return renderOfficial(require('./v5-editorial-pdf.cjs').editorialHtml(r));
 if(/^v5-meeting-[a-f0-9]{64}$/.test(r.id)){const identity=await require('./v5-meeting-identity.cjs').identityPdf(r);return identity||renderOfficial(require('./v5-meeting-pdf.cjs').meetingHtml(r));}
 if(r.appreciation?.schema===1)return renderOfficial(require('./appreciation-preview.cjs').approvedHtml(r));
 if(r.paperAttendance?.schema===1)return renderOfficial(require('./paper-attendance-pdf.cjs').formHtml(r));
 if(r.formalCancellation?.schema===1)return require('./formal-absence-cancellation-pdf.cjs').render(r);
 if(r.accountability?.schema===1)return require('./accountability-pdf.cjs').renderForm(r,{priority:'official'});
 const accountability=false;
 const nativeLetters=require('./native-letter-signature-pdf.cjs');
 const pdf=r.source?await validateSource(r.source):/^offline-request-[a-f0-9-]{36}$/i.test(r.id)?await PDFDocument.load(await renderOfficial(require('./plain-request-preview.cjs').requestHtml(r,{approved:true})),{updateMetadata:false}):await PDFDocument.create({updateMetadata:false});if(r.source){for(const pos of r.source.positions){const page=pdf.getPage(pos.page-1),box=page.getCropBox();drawInk(page,r.slots.find(s=>s.id===pos.slot),box.x+pos.x*box.width,box.y+(1-pos.y-pos.h)*box.height,pos.w*box.width,pos.h*box.height);}}
 if(r.waitingReissue){require('./waiting-document-reissue.cjs').shape(r);const annex=await PDFDocument.load(await renderOfficial(require('./waiting-document-reissue-pdf.cjs').annex(r)),{updateMetadata:false});for(const page of await pdf.copyPages(annex,annex.getPageIndices()))pdf.addPage(page);pdf.setTitle('إقرار انتظار معاد الإصدار');pdf.setCreator('منظومتي المدرسية');pdf.setCreationDate(new Date(r.approval.at));pdf.setModificationDate(new Date(r.approval.at));return Buffer.from(await pdf.save({useObjectStreams:false}));}
 if(require('./staff-waiting-duty.cjs').coverOnly(r)){pdf.setTitle('سجل حصة انتظار موقّع');pdf.setCreator('منظومتي المدرسية');pdf.setCreationDate(new Date(r.approval.at));pdf.setModificationDate(new Date(r.approval.at));return Buffer.from(await pdf.save({useObjectStreams:false}));}
 if(nativeLetters.nativeV2(r)){await nativeLetters.dateOnSource(pdf,r);await nativeLetters.append(pdf,r);pdf.setTitle(r.body.startsWith('تكليف معلم')?'تكليف معلم بالقيام بأعمال مدير المدرسة':'خطاب رسمي');pdf.setCreator('منظومتي المدرسية');pdf.setCreationDate(new Date(r.approval.at));pdf.setModificationDate(new Date(r.approval.at));return Buffer.from(await pdf.save({useObjectStreams:false}));}
 pdf.setTitle(accountability?'مساءلة غياب معلم (تجريبية)':'Approved signing appendix');pdf.setCreator('Hani development');
 const date=new Date(r.approval.at);pdf.setCreationDate(date);pdf.setModificationDate(date);
 const font=await pdf.embedFont(StandardFonts.Helvetica);
 const safe=x=>String(x).replace(/[^\x20-\x7e]/g,'?').slice(0,100);
 const text=(page,x,y,s,size=10)=>page.drawText(safe(s),{x,y,size,font,color:rgb(.1,.2,.15)});
 const blue=rgb(25/255,77/255,166/255);
 for(let i=0;i<r.slots.length;i++){
  const slot=r.slots[i],page=pdf.addPage([595.28,841.89]);
  text(page,40,795,'APPROVED SIGNING APPENDIX - DEVELOPMENT',14);
  text(page,40,766,'Record: '+r.id+' / Version: '+r.version);if(r.transactionNumber)text(page,240,780,'Transaction no. '+r.transactionNumber,11);
  text(page,40,746,'Approval SHA-256: '+r.approval.digest,9);
  text(page,40,726,'Slot '+(i+1)+' of '+r.slots.length+' / '+slot.role);
  text(page,40,706,'Assigned: '+slot.account+' / Actual signer: '+slot.signedBy);
  text(page,40,686,'Method: '+slot.method+' / Signed: '+slot.signedAt);
  text(page,40,666,'Approved: '+r.approval.at);
  if(slot.method==='proxy')text(page,40,646,'Delegated by: '+slot.delegation.authorizedBy);
  const width=480,height=176,x=57,y=410,scale=slot.size||1;
  page.drawRectangle({x,y,width,height,borderWidth:.6,borderColor:rgb(.7,.8,.75)});
  const px=q=>x+width*(1-scale)/2+q[0]*width*scale;
  const py=q=>y+height*(1-scale)/2+(1-q[1])*height*scale;
  for(const stroke of slot.ink.strokes){
   const radius=stroke.width*width*scale/2;
   for(let j=0;j<stroke.points.length;j++){
    const q=stroke.points[j];
    page.drawCircle({x:px(q),y:py(q),size:radius,color:blue});
    if(j){const a=stroke.points[j-1];page.drawLine({start:{x:px(a),y:py(a)},end:{x:px(q),y:py(q)},thickness:radius*2,color:blue});}
   }
  }
  text(page,40,370,'Vector ink / appearance scale '+Math.round(scale*100)+'%');
  text(page,40,350,accountability?'Signature appendix for the synthetic accountability form.':'This appendix does not replace the original official document.');
 }
 return Buffer.from(await pdf.save({useObjectStreams:false}));
}
// Native letters/assignments have authoritative signature anchors on their
// original source. Their technical signing receipts remain typed in the
// signed state and audit tables, not on extra public official pages.
function hasNativeHumanSource(r,{positioned=false}={}){if(!r||!r.source||r.cleanDocument||r.waitingReissue||require('./staff-waiting-duty.cjs').coverOnly(r)||r.accountability||r.paperAttendance||r.formalCancellation||r.appreciation)return false;if(!positioned&&!nativeAssignment(r)&&!nativeTableLetter(r)&&!r.slots?.some(s=>s.method==='witnessed-in-person'))return false;const positions=r.source?.positions;if(!Array.isArray(positions)||positions.length!==r.slots.length)return false;return r.slots.every(s=>s.ink&&positions.filter(p=>p.slot===s.id).length===1);}
async function humanApproved(r,{positioned=false}={}){
 if(!hasNativeHumanSource(r,{positioned})||!policy.verify(r))fail(409,'تعذر تكوين الخطاب الرسمي دون فقد التوقيعات؛ الأصل محفوظ.');
 const pdf=await validateSource(r.source);
 for(const pos of r.source.positions){const page=pdf.getPage(pos.page-1),box=page.getCropBox();drawInk(page,r.slots.find(s=>s.id===pos.slot),box.x+pos.x*box.width,box.y+(1-pos.y-pos.h)*box.height,pos.w*box.width,pos.h*box.height);}
 await require('./native-letter-signature-pdf.cjs').dateOnSource(pdf,r);
 const title=nativeAssignment(r)?'تكليف معلم بالقيام بأعمال مدير المدرسة':nativeTableLetter(r)?'خطاب رسمي':require('./supervisor-record-access.cjs').title(r);pdf.setTitle(title);pdf.setCreator('منظومتي المدرسية');pdf.setCreationDate(new Date(r.approval.at));pdf.setModificationDate(new Date(r.approval.at));
 let bytes=Buffer.from(await pdf.save({useObjectStreams:false}));
 if(r.directorApproval){const p=r.directorApproval,slot=r.slots.find(s=>s.role==='manager'&&s.signedBy===p.account&&s.ink),ink=p.finalInk?{ink:p.finalInk,size:1}:slot;if(!ink)fail(409,'تعذر مطابقة توقيع الاعتماد؛ الأصل محفوظ.');
  const {vectors,renderHtml}=require('./accountability-pdf.cjs'),stamps=require('./approval-stamp.cjs');const html='<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:210mm 27mm;margin:0}body{margin:0 12mm;font:10pt "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}section{border-top:1pt solid #80b3a2;display:table;width:100%;table-layout:fixed;padding-top:1mm}section>div{display:table-cell;width:50%;vertical-align:middle;text-align:center}svg{width:60mm;height:17mm}</style><section><div><b>اعتماد مدير المدرسة</b><br>'+vectors(ink)+'</div>'+stamps.mark(r)+'</section></html>';
  const footer=await renderHtml(html,{priority:'official',schoolStamp:stamps.resource(r)});bytes=await require('./official-footer-pdf.cjs').appendFooter(bytes,footer,{title,timestamp:r.approval.at});}
 return bytes;
}
// Keep ordinary signed archives byte-compatible. New witnessed signatures include
// explicit receipt metadata; the witness is not an authenticated teacher.
async function exportApproved(record,version){
 const r=version===undefined?record:[record,...(record.history||[]).map(h=>h.snapshot)].find(x=>x.version===version);
 if(hasNativeHumanSource(r))return humanApproved(r);
 const bytes=await exportApprovedBase(record,version);
 if(r.cleanDocument||r.accountability||r.paperAttendance||r.formalCancellation||r.appreciation||r.waitingReissue||require('./staff-waiting-duty.cjs').coverOnly(r)||/^v5-meeting-[a-f0-9]{64}$|^v5-editorial-[a-f0-9]{64}$/.test(r.id))return bytes; // Official renderers already show real signatures; audit evidence stays internal.
 const witnessed=r.slots.filter(s=>s.method==='witnessed-in-person');
 const appendDirector=!!r.directorApproval&&!r.accountability&&!r.paperAttendance&&!r.formalCancellation&&!/^v5-editorial-[a-f0-9]{64}$/.test(r.id);if(!witnessed.length&&!appendDirector)return bytes;
 const esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[k]);
 const doc=await PDFDocument.load(bytes,{updateMetadata:false});
 if(appendDirector){const p=r.directorApproval,slot=r.slots.find(s=>s.role==='manager'&&s.signedBy===p.account&&s.ink),ink=p.finalInk?{ink:p.finalInk,size:1}:slot;if(!ink)throw Error('Missing director approval signature');const {logo,vectors,renderHtml}=require('./accountability-pdf.cjs'),stamps=require('./approval-stamp.cjs');const html='<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:A4;margin:18mm}body{font:13pt "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}h1{font-size:23pt}section{display:table;width:100%;border:1px solid #9dbeb3;padding:3mm}section>div{display:table-cell;width:50%;vertical-align:middle;text-align:center}img{width:32mm}</style><img alt="وزارة التعليم" src="'+logo+'"><h1>اعتماد مدير المدرسة</h1><p>المعاملة: <bdi>'+esc(r.transactionNumber||r.id)+'</bdi> · الإصدار '+r.version+'</p><section><div><b>توقيع مدير المدرسة</b><br>'+vectors(ink)+'</div>'+stamps.mark(r)+'</section><p>بصمة الاعتماد: <bdi>'+esc(r.approval.digest)+'</bdi></p></html>';const annex=await PDFDocument.load(await renderHtml(html,{priority:'official',schoolStamp:stamps.resource(r)}),{updateMetadata:false});for(const page of await doc.copyPages(annex,annex.getPageIndices()))doc.addPage(page);}
 for(let offset=0;offset<witnessed.length;offset+=8){
  const rows=witnessed.slice(offset,offset+8).map(s=>'<section><b>المعلم الموقّع: </b><bdi>'+esc(s.account)+'</bdi><br><b>المرحلة: </b><bdi>'+esc(s.id)+'</bdi><br><b>المدير الشاهد: </b><bdi>'+esc(s.witness.manager)+'</bdi><br><b>وقت الإثبات: </b><bdi>'+esc(s.witness.attestedAt)+'</bdi></section>').join('');
  const html='<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:A4;margin:18mm}body{font:13pt "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}section{border:1px solid #a9c6b4;border-radius:5px;margin:8pt 0;padding:5pt;break-inside:avoid;overflow-wrap:anywhere}h1{font-size:21pt}p{font-size:12pt}</style><h1>إثبات التوقيع الحضوري</h1><p>منظومتي المدرسية · إثبات صادر من حساب المدير الموثق؛ أقر المدير أن المعلم حاضر واطلع على المستند ورسم توقيعه بنفسه. لم يسجّل المعلم الدخول إلكترونيًا في هذا الإجراء.</p><p>رقم المعاملة: '+esc(r.transactionNumber||r.id)+'</p>'+rows+'</html>';
  const appendix=await PDFDocument.load(await require('./accountability-pdf.cjs').renderHtml(html,{priority:'official'}),{updateMetadata:false});
  for(const page of await doc.copyPages(appendix,appendix.getPageIndices()))doc.addPage(page);
 }
 return Buffer.from(await doc.save({useObjectStreams:false}));
}
function nativeAssignment(r){return !!(r?.source&&/^v5-native-[a-f0-9]{64}$/.test(r.id)&&r.body.startsWith('تكليف معلم بالقيام بأعمال مدير المدرسة\n')&&r.slots.length===2&&r.slots[0].id==='manager'&&r.slots[0].role==='manager'&&r.slots[1].id==='teacher'&&r.slots[1].role==='teacher');}
function nativeTableLetter(r){return !!(r?.source&&/^v5-native-[a-f0-9]{64}$/.test(r.id)&&r.body.startsWith('خطاب رسمي بجدول توقيع\n')&&r.slots?.length>0&&r.slots[0].id==='manager'&&r.slots[0].role==='manager'&&r.slots.slice(1).every(s=>/^cell-[1-9][0-9]*-[1-9][0-9]*$/.test(s.id)));}
async function previewNativeAssignment(r){
 if((!nativeAssignment(r)&&!nativeTableLetter(r))||r.approval)fail(409,'Assignment preview unavailable');
 return previewSourceRecord(r);
}
// Match the current server record, preserving the complete original source and prior ink.
async function previewSourceRecord(r){
 if(!r?.source||r.approval||r.cancelled)fail(409,'Source preview unavailable');
 return require('./private-pdf-cache.cjs').render(['complete-source-preview-v1',r],()=>previewSourceFresh(r));
}
async function previewSourceFresh(r){
 const pdf=await validateSource(r.source);
 for(const pos of r.source.positions){const slot=r.slots.find(s=>s.id===pos.slot);if(!slot?.ink)continue;if(!policy.validInk(slot.ink))fail(409,'Invalid signature');const page=pdf.getPage(pos.page-1),box=page.getCropBox();drawInk(page,slot,box.x+pos.x*box.width,box.y+(1-pos.y-pos.h)*box.height,pos.w*box.width,pos.h*box.height);}
 await require('./native-letter-signature-pdf.cjs').dateOnSource(pdf,r);
 return Buffer.from(await pdf.save({useObjectStreams:false}));
}
module.exports={exportApproved,validateSource,nativeAssignment,nativeTableLetter,previewNativeAssignment,previewSourceRecord,hasNativeHumanSource,humanApproved};
