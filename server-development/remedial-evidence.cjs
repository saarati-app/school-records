'use strict';
const {PDFDocument,PDFName,PDFDict,PDFRawStream,PDFNumber}=require('pdf-lib'),crypto=require('node:crypto');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const A4=[595.275591,841.889764],MAX=5*1024*1024;
// Reconstruct, rather than store the supplied PDF graph. Only one original
// scanner JPEG per A4 page is accepted. No active PDF objects, links, scripts,
// annotations, hidden layers, forms, attachments or metadata are carried over.
async function sanitize(file){
 if(!file||typeof file!=='object'||Array.isArray(file)||Object.keys(file).sort().join(',')!=='data,name,type')fail(400,'ملف المسح غير صالح.');
 let f;try{f=require('./message-attachments.cjs').validate([file])[0];}catch{fail(400,'اختر مستند المسح PDF الصحيح حتى ٥ ميغابايت.');}
 if(f.type!=='application/pdf'||f.bytes.subarray(0,8).toString()!=='%PDF-1.4'||/\/Type\s*\/ObjStm|\/Type\s*\/XRef/.test(f.bytes.toString('latin1')))fail(400,'المرفق يجب أن يكون PDF A4 من أداة المسح.');
 try{
  const src=await PDFDocument.load(f.bytes,{ignoreEncryption:false,throwOnInvalidObject:true,updateMetadata:false}),pages=src.getPages();if(src.context.enumerateIndirectObjects().length>20)fail(400,'ملف المسح يحتوي على بنية غير متوقعة.');if(pages.length<1||pages.length>3)fail(400,'الحد من صفحة إلى ثلاث صفحات.');
  const out=await PDFDocument.create({updateMetadata:false});
  for(const page of pages){
   const {width,height}=page.getSize(),crop=page.getCropBox();if(Math.abs(width-A4[0])>.1||Math.abs(height-A4[1])>.1||page.getRotation().angle!==0||Math.abs(crop.width-width)>.1||Math.abs(crop.height-height)>.1||Math.abs(crop.x)>.1||Math.abs(crop.y)>.1)fail(400,'استخدم تصدير A4 الأصلي من أداة المسح.');
   const resources=page.node.Resources();if(!(resources instanceof PDFDict))fail(400,'المستند ليس مسحًا ضوئيًا.');
   const xobjects=resources.lookupMaybe(PDFName.of('XObject'),PDFDict);if(!xobjects||xobjects.keys().length!==1||resources.keys().some(k=>k.asString()!=='/XObject'))fail(400,'المستند يحتوي على عناصر غير المسح.');
   const raw=xobjects.lookupMaybe(xobjects.keys()[0],PDFRawStream);if(!raw||raw.dict.get(PDFName.of('Subtype'))?.asString()!=='/Image'||raw.dict.get(PDFName.of('Filter'))?.asString()!=='/DCTDecode'||raw.dict.get(PDFName.of('ColorSpace'))?.asString()!=='/DeviceRGB'||raw.dict.get(PDFName.of('BitsPerComponent'))?.asNumber()!==8||raw.dict.has(PDFName.of('SMask'))||raw.dict.has(PDFName.of('Mask')))fail(400,'أعد مسح الصورة من الأداة.');
   const iw=raw.dict.lookupMaybe(PDFName.of('Width'),PDFNumber)?.asNumber(),ih=raw.dict.lookupMaybe(PDFName.of('Height'),PDFNumber)?.asNumber();if(!Number.isInteger(iw)||!Number.isInteger(ih)||iw<1||ih<1||iw>2000||ih>2000)fail(400,'حجم الصورة غير مدعوم.');
   const jpg=raw.getContents();if(jpg[0]!==255||jpg[1]!==216||jpg[jpg.length-2]!==255||jpg[jpg.length-1]!==217)fail(400,'الصورة غير صالحة.');
   const img=await out.embedJpg(Uint8Array.from(jpg));if(img.width!==iw||img.height!==ih)fail(400,'قياس الصورة غير مطابق.');
   const p=out.addPage(A4),sc=Math.min(A4[0]/iw,A4[1]/ih),ww=iw*sc,hh=ih*sc;p.drawImage(img,{x:(A4[0]-ww)/2,y:(A4[1]-hh)/2,width:ww,height:hh});
  }
  const content=Buffer.from(await out.save({useObjectStreams:false,addDefaultPage:false}));if(content.length>MAX)fail(413,'المستند أكبر من خمسة ميغابايت.');
  return {inputSha256:f.sha,sha256:hash(content),content,pages:pages.length};
 }catch(e){if(e.status)throw e;fail(400,'تعذر التحقق من PDF الممسوح؛ أعد المسح من الأداة.');}
}
const fields='id::text,plan::text AS "planId",session_revision AS "sessionRevision",pages,sha256,created_at AS "createdAt"';
function add({tx,guard,lock,detail,student,planCurrent,approvedSource,only}){
 async function authorize(c,a,args,scope,id,sessionRevision,{write=false}={}){
  if(a.role!=='teacher')fail(403,'الشاهد الشخصي للمعلم صاحب الخطة فقط.');
  if(!Number.isInteger(sessionRevision)||sessionRevision<1||sessionRevision>100)fail(400,'حدد الجلسة الموثقة.');
  const p=await detail(c,a,args,scope,id,{write});
  if(p.recordKind!=='plan'||!p.payload.program||p.review?.decision!=='approved')fail(409,'يلزم اعتماد خطة الجلسات.');
  const ev=p.events.find(e=>e.revision===sessionRevision&&e.eventKind==='session'&&e.payload?.status==='completed'&&p.payload.program.sessions.some(x=>x.id===e.payload.sessionId));
  if(!ev)fail(404,'لا توجد جلسة فعلية مكتملة لهذا الشاهد.');
  await student(c,a,p,p.payload.student);await approvedSource(c,a,args,scope,p.payload.sourceId,p);
  if(write){await planCurrent(c,a,args,scope,p);if(p.events.some(e=>e.eventKind==='session'&&e.payload?.status==='closed'))fail(409,'أغلقت الخطة؛ الشواهد السابقة للعرض فقط.');}
  return {p,ev};
 }
 return {
  scanEvidence:(s,scope,b)=>tx(s,scope,async(c,a,args)=>{
   guard(a,b,'teacher');if(!only(b,['id','expectedAccount','planId','sessionRevision','student','confirmed','file'])||b.confirmed!==true)fail(400,'راجع المستند وأكد إرفاقه قبل الحفظ.');
   await lock(c,args);const {p}=await authorize(c,a,args,scope,b.planId,b.sessionRevision,{write:true});if(b.student!==p.payload.student)fail(403,'الطالب لا يطابق الخطة المحددة.');
   const f=await sanitize(b.file);const key=[...args,a.id,p.payload.student,p.recordId,b.sessionRevision];
   const old=(await c.query('SELECT '+fields+',input_sha256 AS "inputSha256" FROM hani_remedial_evidence WHERE school=$1 AND academic_year=$2 AND semester=$3 AND teacher=$4 AND student=$5 AND plan=$6 AND session_revision=$7',key)).rows[0];
   if(old){if(old.id===b.id&&old.inputSha256===f.inputSha256){delete old.inputSha256;return old;}fail(409,'يوجد شاهد محفوظ لهذه الجلسة؛ لا يستبدل الأصل.');}
   const count=(await c.query('SELECT count(*)::int AS n FROM hani_remedial_evidence WHERE school=$1 AND academic_year=$2 AND semester=$3',args)).rows[0].n;if(count>=10000)fail(413,'بلغت سعة الشواهد في الفصل.');
   const row=(await c.query('INSERT INTO hani_remedial_evidence(id,school,academic_year,semester,teacher,student,plan,session_revision,input_sha256,sha256,pages,content) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING RETURNING '+fields,[b.id,...key,f.inputSha256,f.sha256,f.pages,f.content])).rows[0];if(!row)fail(409,'تعارض مرجع الشاهد.');return row;
  }),
  evidenceList:(s,scope,planId,sessionRevision)=>tx(s,scope,async(c,a,args)=>{const {p}=await authorize(c,a,args,scope,planId,sessionRevision);return {evidence:(await c.query('SELECT '+fields+' FROM hani_remedial_evidence WHERE school=$1 AND academic_year=$2 AND semester=$3 AND teacher=$4 AND student=$5 AND plan=$6 AND session_revision=$7',[...args,a.id,p.payload.student,p.recordId,sessionRevision])).rows[0]||null};}),
  evidenceFile:(s,scope,planId,sessionRevision,id)=>tx(s,scope,async(c,a,args)=>{const {p,ev}=await authorize(c,a,args,scope,planId,sessionRevision);if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))fail(404,'الشاهد غير متاح.');const row=(await c.query('SELECT content,sha256 FROM hani_remedial_evidence WHERE school=$1 AND academic_year=$2 AND semester=$3 AND teacher=$4 AND student=$5 AND plan=$6 AND session_revision=$7 AND id=$8',[...args,a.id,p.payload.student,p.recordId,sessionRevision,id])).rows[0];if(!row||hash(row.content)!==row.sha256)fail(404,'الشاهد غير متاح.');return {...row,filename:'شاهد-الجلسة-'+ev.payload.sessionId+'-الصف-'+p.grade+'.pdf'};})
 };
}
module.exports={add,sanitize};
