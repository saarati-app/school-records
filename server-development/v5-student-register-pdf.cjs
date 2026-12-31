'use strict';
const {headerText}=require('./school-header-layout.cjs');
// Native daily text/table export; approved Ministry header and exact original evidence bytes.
// Caller authorizes and returns only the requested students and approved evidence.
const {createHash}=require('node:crypto');
const {PDFDocument,PDFName,StandardFonts,rgb}=require('pdf-lib');
const {renderHtml,logo,vectors}=require('./accountability-pdf.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const iso=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
const weekday=new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'Asia/Riyadh'});
const date=d=>esc(weekday.format(new Date(d+'T12:00:00Z')))+' — <bdi dir="ltr">'+esc(d)+'</bdi> م / '+esc(hijri.format(new Date(d+'T12:00:00Z')));
const key=(studentId,date)=>JSON.stringify([studentId,date]);
const ord=['الأولى','الثانية','الثالثة','الرابعة','الخامسة','السادسة','السابعة'];
const STATUS={present:['حاضر','ok'],absent:['غائب','abs'],'excused-leave':['مستأذن','leave'],partial:['جزئي','leave'],unrecorded:['لم يرصد','unset']};
const evidenceStatus={approved:'بعذر معتمد',pending:'بانتظار الاعتماد',rejected:'لم تعتمد الإفادة',seen:'اطلع الولي'};
const clock=m=>Number.isInteger(m)&&m>=0&&m<1440?String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'):null;
const digest=b=>createHash('sha256').update(b).digest('hex');
const mimeSet=new Set(['application/pdf','image/png','image/jpeg','audio/mpeg','audio/wav','audio/mp4','audio/webm','audio/ogg']);
function safeInk(signature){
 const ink=signature?.ink||signature;if(!ink||ink.version!==1||!Array.isArray(ink.strokes)||!ink.strokes.length||ink.strokes.length>100)return null;
 let points=0;for(const s of ink.strokes){if(!s||!Number.isFinite(s.width)||s.width<=0||s.width>1||!Array.isArray(s.points)||!s.points.length)return null;points+=s.points.length;if(points>12000||s.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||n<0||n>1)))return null;}
 return vectors({ink,size:1});
}
function attachmentBytes(e){
 if(!e||e.status!=='approved'||typeof e.name!=='string'||!e.name.trim()||e.name.length>180||/[\\/\x00-\x1f\x7f]/.test(e.name)||!mimeSet.has(e.type)||typeof e.data!=='string'||!e.data.length||e.data.length>Math.ceil(5*1024*1024/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(e.data))fail(400,'مرفق الإفادة غير معتمد أو غير صالح');
 const b=Buffer.from(e.data,'base64');if(!b.length||b.length>5*1024*1024||b.toString('base64')!==e.data||typeof e.sha!=='string'||digest(b)!==e.sha)fail(409,'لم يطابق المرفق الأصلي بصمة السجل');
 if(e.type==='application/pdf'&&b.subarray(0,5).toString()!=='%PDF-')fail(400,'ملف إثبات PDF غير صالح');
 if(e.type==='image/png'){if(b.length<24||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))fail(400,'صورة الإثبات غير صالحة');const w=b.readUInt32BE(16),h=b.readUInt32BE(20);if(!w||!h||w>10000||h>10000||w*h>30000000)fail(413,'أبعاد صورة الإثبات كبيرة جدًا للتصدير');}
 if(e.type==='image/jpeg'&&(b[0]!==255||b[1]!==216||b[2]!==255))fail(400,'صورة الإثبات غير صالحة');
 if(e.type.startsWith('audio/')){
  const ok=e.type==='audio/mpeg'&&(b.subarray(0,3).toString()==='ID3'||b[0]===255&&(b[1]&224)===224)
   ||e.type==='audio/wav'&&b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WAVE'
   ||e.type==='audio/mp4'&&b.subarray(4,8).toString()==='ftyp'
   ||e.type==='audio/webm'&&b.subarray(0,4).equals(Buffer.from([26,69,223,163]))
   ||e.type==='audio/ogg'&&b.subarray(0,4).toString()==='OggS';
  if(!ok)fail(400,'ملف الإثبات الصوتي غير صالح');
 }
 return b;
}
function prepare(data){
 if(!data||!iso(data.from)||!iso(data.to)||data.to!==data.from||!Array.isArray(data.students)||data.students.length>1000||!Array.isArray(data.evidence||[]))fail(400,'حدد تاريخ يوم واحد صالح لسجل الطلاب');
 if(data.blankTemplate&&(data.students.length||(data.evidence||[]).length))fail(400,'القالب الفارغ لا يحتوي بيانات الطلاب');
 const students=new Map(),days=new Map(),approved=new Map(),attachments=new Map();let total=0;
 for(const s of data.students){
  if(!s||typeof s.id!=='string'||!s.id||students.has(s.id)||typeof s.name!=='string'||!s.name.trim()||!Array.isArray(s.days))fail(400,'صف طالب غير صالح');
  students.set(s.id,s);for(const d of s.days){
   if(!d||!iso(d.date)||d.date<data.from||d.date>data.to||!Array.isArray(d.slots)||days.has(key(s.id,d.date)))fail(400,'يوم سجل غير صالح أو مكرر');
   const periods=new Set();for(const slot of d.slots){if(!slot||!Number.isInteger(slot.period)||slot.period<1||slot.period>7||periods.has(slot.period)||!Object.hasOwn(STATUS,slot.status))fail(409,'يوجد تحضير غير مطابق للحصص السبع؛ راجع البيانات');periods.add(slot.period);}
   days.set(key(s.id,d.date),d);if(d.parentEvidence?.status==='approved')approved.set(key(s.id,d.date),{student:s,day:d,proof:d.parentEvidence});
  }
 }
 const sortedDates=[...new Set([...days.values()].map(d=>d.date))].sort(),refs=new Map(),proofs=[];
 for(const day of sortedDates)for(const s of students.values()){const p=approved.get(key(s.id,day));if(p){const ref='E-'+String(proofs.length+1).padStart(3,'0');refs.set(key(s.id,day),ref);proofs.push({...p,ref,files:[]});}}
 const ids=new Set(),byKey=new Map(proofs.map(p=>[key(p.student.id,p.day.date),p]));
 for(const e of data.evidence||[]){
  if(!e||typeof e.id!=='string'||!e.id||ids.has(e.id))fail(400,'مرجع مرفق غير صالح أو مكرر');ids.add(e.id);
  const p=byKey.get(key(e.studentId,e.date));if(!p)fail(403,'المرفق لا يخص إفادة معتمدة ضمن السجل المحدد');
  const b=attachmentBytes(e);total+=b.length;if(total>20*1024*1024||ids.size>50)fail(413,'عدد أو حجم المرفقات كبير؛ اختر فترة أصغر لتصديرها كاملة');
  const ref=p.ref+'-'+String(p.files.length+1).padStart(2,'0');const item={...e,ref,bytes:b};p.files.push(item);attachments.set(ref,item);
 }
 return {students:[...students.values()],days,dates:sortedDates,refs,proofs,attachments};
}
function registerHtml(data,model=prepare(data),privateIdentity=null){
 if(privateIdentity!==null&&(!(privateIdentity instanceof Map)||data.blankTemplate||!data.closedRevision||data.parentExtract))fail(400,'استخدام الهوية في المستخرج الرسمي فقط.');
 const tr=cells=>'<tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const badge=(s,cls)=>'<span class="badge '+cls+'">'+esc(s)+'</span>';
 const cell=(slot,prepared)=>{if(!slot)return prepared?'—':badge('غير مهيأ','unset');if(slot.scheduleVacancy===true)return badge('حصة شاغرة','unset');const [name,cls]=STATUS[slot.status];const late=Number.isInteger(slot.lateMinutes)&&slot.lateMinutes>0?slot.lateMinutes+' د تأخر':slot.late===true?'متأخر':null;return badge(name,cls)+(late?'<br><span class="late">'+esc(late)+'</span>':'')+(slot.leftDuring===true?'<br><small>خرج أثناء الحصة</small>':'');};
 const gradeName=s=>esc(s.gradeLabel||s.grade||data.gradeLabel||data.grade||'—')+(s.section&&!data.gradeOnly?' / '+esc(s.section):'');
 const section=data.gradeLabel||data.grade?esc(data.gradeLabel||data.grade)+(data.section&&!data.gradeOnly?' / '+esc(data.section):''):'جميع الصفوف';
 const pageHeader='<header class="ministry">'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(data.school||'المدرسة')+'')+'<div class="logo"><img src="'+logo+'" alt="شعار وزارة التعليم"></div>'+headerText('سجل الطلاب'+(data.synthetic?'<br>معاينة ببيانات اصطناعية':'')+'','meta')+'</header>';
 const directorProof=data.directorProof,approval=directorProof?'<div class="day-director-proof" style="display:table;width:100%;table-layout:fixed;border:1px solid #8ab5a7;margin-top:3mm;break-inside:avoid;text-align:center"><div style="display:table-cell;width:45%;vertical-align:middle;padding:1mm">'+(directorProof.authority?(directorProof.authority.mode==='acting'?'<b>مدير المدرسة</b><br>'+esc(directorProof.name)+'<br><b style="color:#194da6">عنه '+esc(directorProof.authority.actorRole)+' — '+esc(directorProof.authority.actorName)+'</b>':'<b>المسؤول المكلّف بالسجل</b><br><b style="color:#194da6">'+esc(directorProof.authority.actorRole)+' — '+esc(directorProof.authority.actorName)+'</b>'):'<b>توقيع مدير المدرسة</b><br>'+esc(directorProof.name))+'</div><div style="display:table-cell;width:30%;vertical-align:middle;padding:1mm">'+safeInk(directorProof.ink)+'</div><div style="display:table-cell;width:25%;vertical-align:middle;padding:1mm"><b>ختم المدرسة</b><br><img alt="ختم المدرسة" src="hani-pdf-stamp:school" style="width:30mm;height:14mm;object-fit:contain"></div></div>':'';
 const dayPages=(data.blankTemplate?[data.from]:model.dates).map((d,index)=>{
  let totals={present:0,absent:0,'excused-leave':0,partial:0,unrecorded:0,vacancies:0,late:0};
  const rows=data.blankTemplate?tr(Array.from({length:10},()=> '—')):model.students.map(s=>{const state=model.days.get(key(s.id,d)),slots=new Map((state?.slots||[]).map(p=>[p.period,p]));
   for(const slot of slots.values()){if(slot.scheduleVacancy===true)totals.vacancies++;else totals[slot.status]++;if(Number.isInteger(slot.lateMinutes)&&slot.lateMinutes>0||slot.late===true)totals.late++;}
   const ref=model.refs.get(key(s.id,d)),proof=state?.parentEvidence,leave=state?.leave;
   const status=proof?.status&&evidenceStatus[proof.status]?esc(evidenceStatus[proof.status]):'';
   const details=[state?.dayDecision==='absent'?'غياب اليوم كامل':state?.dayDecision==='present'?'حضور اليوم':null,leave?('استئذان'+(clock(leave.minute)?' '+clock(leave.minute):'')):null,status||null,ref?esc(ref):null].filter(Boolean).join('<br>')||'—';
   return tr([esc(s.name),'<bdi dir="ltr">'+(privateIdentity!==null&&/^[12][0-9]{9}$/.test(privateIdentity.get(s.id)||'')?esc(privateIdentity.get(s.id)):'')+'</bdi>',gradeName(s),...Array.from({length:7},(_,i)=>cell(slots.get(i+1),!!state&&!state.unprepared)),details]);}).join('');
  return '<section class="day'+(index?' page-break':'')+'"><h1>سجل حضور وغياب الطلاب حسب الحصص</h1><div class="meta-line"><span>'+(data.blankTemplate?'—':date(d))+'</span><span>'+section+'</span><span>'+(data.blankTemplate?'النموذج الفارغ دون إنشاء سجل':(data.closedRevision?(data.parentExtract?'مستخرج من السجل اليومي المعتمد':'سجل يومي معتمد'):'سجل يومي مستقل'))+'</span></div>'+'<table><colgroup>'+'<col style="width:14%"><col style="width:11%"><col style="width:6%">'+Array.from({length:7},()=>'<col style="width:8%">' ).join('')+'<col style="width:13%">'+'</colgroup><thead><tr><th>اسم الطالب</th><th>رقم الهوية</th><th>الصف</th>'+ord.map(x=>'<th>الحصة '+x+'</th>').join('')+'<th>الإفادة / المرجع</th></tr></thead><tbody>'+rows+'</tbody></table><div class="legend">'+badge('حاضر','ok')+badge('غائب','abs')+badge('مستأذن','leave')+badge('جزئي','leave')+badge('لم يرصد','unset')+badge('حصة شاغرة','unset')+' <span class="late">التأخر يظهر مع حالة الحضور ولا يستبدلها</span></div><p class="counts">حاضر: '+totals.present+' • غائب: '+totals.absent+' • مستأذن: '+totals['excused-leave']+' • جزئي: '+totals.partial+' • غير مرصود: '+totals.unrecorded+' • حصص شاغرة: '+totals.vacancies+' • تأخر مسجل: '+totals.late+'</p><p class="note">الغياب بعذر يبقى غيابًا؛ '+(privateIdentity!==null?'المرفقات الأصلية محفوظة في الكشف المعتمد.':'المرفقات الأصلية المرتبطة بالإفادات المعتمدة في الملحق.')+' (—) حصة غير مجدولة؛ غير مهيأ = لا يوجد تحضير للطالب في هذا اليوم.</p>'+approval+'</section>';
 }).join('')||'<h1>سجل حضور وغياب الطلاب حسب الحصص</h1><p>لا توجد أيام تحضير مسجلة في الفترة المحددة.</p>';
 const evidencePages=model.proofs.map((p,i)=>{
  const proof=p.proof,signature=safeInk(proof.signature),files=p.files.map(f=>'<li><bdi dir="ltr">'+esc(f.ref)+'</bdi> • '+esc(f.name)+' <small>الأصل مرفق'+(f.type.startsWith('audio/')?' صوتيًا؛ لا صفحة مرئية':f.firstPage?('، صفحة '+f.firstPage+(f.lastPage!==f.firstPage?'–'+f.lastPage:'')): ' وصفحات عرض بعد الملحق')+'</small></li>').join('');
  return '<section class="proof page-break"><h1>ملحق الإفادات والمستندات المعتمدة</h1><div class="meta-line"><span>'+esc(p.student.name)+' — '+gradeName(p.student)+'</span><span>'+date(p.day.date)+'</span><span>المرجع: <bdi dir="ltr">'+esc(p.ref)+'</bdi></span></div><h2>الإفادة المعتمدة'+(proof.source?' — '+esc(proof.source):'')+'</h2><div class="text">'+esc(proof.body||'لا توجد إفادة نصية محفوظة')+'</div>'+(proof.decision?'<h2>قرار المدير</h2><div class="text">'+esc(proof.decision)+'</div>':'')+'<div class="signature">'+(signature?'<b>التوقيع</b>'+signature:'<b>حالة الاعتماد: معتمدة</b><p>لا يوجد رسم توقيع محفوظ في هذه الإفادة؛ لا يضاف توقيع اصطناعي.</p>')+'</div><h2>المرفقات الأصلية المرتبطة ('+p.files.length+')</h2><ul>'+ (files||'<li>لا توجد مرفقات أصلية</li>')+'</ul><p class="note">المرفقات الأصلية محفوظة وتعرض هنا بحسب الإفادات المعتمدة.</p>'+(data.synthetic?'<p class="note">هذه إفادة ومرفقات اصطناعية للمعاينة؛ لا تخص أي طالب حقيقي.</p>':'')+'</section>';
 }).join('');
 return '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>@page{size:A4 landscape;margin:30mm 10mm 12mm;@bottom-center{content:"سجل حضور وغياب الطلاب — صفحة " counter(page);font:9pt "Noto Naskh Arabic";color:#456b60}}*{box-sizing:border-box}html{direction:rtl;color:#173d34;font:11pt/1.4 "Noto Naskh Arabic","DejaVu Sans",sans-serif}body{margin:0}.ministry{position:fixed;top:-25mm;left:0;right:0;display:table;width:100%;border-top:2pt solid #2b7566;border-bottom:1pt solid #93bcae;padding:2mm 0}.ministry>div{display:table-cell;width:33.33%;vertical-align:middle;font-size:10pt}.ministry .logo{text-align:center}.ministry img{width:32mm;height:auto}.meta{text-align:left}h1{font-size:21pt;text-align:center;color:#195e50;margin:1mm 0 2mm}h2{font-size:14pt;color:#195e50;background:#e4f0eb;padding:1.5mm 2mm;margin:3mm 0 1mm;break-after:avoid}.meta-line{display:table;width:100%;background:#e4f0eb;border:1px solid #b4d0c6;padding:2mm;margin:1mm 0 3mm}.meta-line span{display:table-cell;text-align:center;font-weight:bold}.page-break{break-before:page;page-break-before:always}table{border-collapse:collapse;width:100%;table-layout:fixed}thead{display:table-header-group}th,td{border:.7pt solid #adc8be;padding:2mm .8mm;text-align:center;vertical-align:middle;overflow-wrap:anywhere}th{background:#dcece6;color:#194e42}tbody tr:nth-child(even){background:#f5f9f7}tr{break-inside:avoid}.badge{padding:.5mm 1.1mm;border-radius:1mm;white-space:nowrap;font-size:9.5pt;font-weight:bold}.ok{background:#d9f4e5;color:#146846}.abs{background:#fce4e5;color:#a22d32}.leave{background:#fff0c9;color:#785402}.unset{background:#e8ecef;color:#53626a}.late{font-size:9pt;color:#87530b;font-weight:bold}.legend{margin:3mm 0 1mm}.legend .badge{margin:0 1mm}.counts{font-weight:bold;background:#e4f0eb;padding:2mm 2mm;margin:2mm 0}.note{font-size:10pt;color:#4b6d62;margin:1mm 0}.text{border:.7pt solid #adc8be;padding:3mm;white-space:pre-wrap;overflow-wrap:anywhere;orphans:2;widows:2}.signature{border:.7pt solid #adc8be;padding:2mm;break-inside:avoid;margin-top:2mm}.day-director-proof svg{width:40mm;height:14mm;direction:ltr}.signature svg{width:40mm;height:14mm;display:block;direction:ltr}.proof ul{padding-right:6mm;overflow-wrap:anywhere}.proof li{margin:1mm 0}small{font-size:8pt}</style><body>'+pageHeader+dayPages+evidencePages+'</body></html>';
}
async function renderStudentRegister(data,{privateIdentity=null,priority='normal',signal=null}={}){
 const check=()=>{if(signal?.aborted)fail(503,'تم تأجيل تجهيز المعاينة.');};check();
 const model=prepare(data);
 for(const item of model.attachments.values()){
  check();if(item.type==='application/pdf'){try{item.source=await PDFDocument.load(item.bytes,{updateMetadata:false,throwOnInvalidObject:true});}catch{fail(409,'تعذر قراءة ملف الإثبات الأصلي؛ نزّله منفصلًا أو ارفع نسخة PDF صالحة');}item.pages=item.source.getPageCount();if(!item.pages||item.pages>30)fail(413,'ملف الإثبات يتجاوز حد الصفحات في التصدير؛ نزّله منفصلًا');}
  else item.pages=item.type.startsWith('image/')?1:0;
 }
 const bodyRender=async()=>{check();const html=registerHtml(data,model,privateIdentity);if(Buffer.byteLength(html)>950000)fail(413,'السجل كبير؛ اختر صفًا أصغر لتصدير جميع الوقائع دون حذف');return PDFDocument.load(await renderHtml(html,{priority,signal,...(data.directorProof?{schoolStamp:{type:data.directorProof.seal.type,data:data.directorProof.seal.data}}:{})}),{updateMetadata:false});};
 let body=await bodyRender(),stable=false;
 // First physical page is now the actual daily table with approved Ministry
 // header. Compute physical page ranges for appended originals, render index
 // again, and verify that
 // the ranges still match the resulting document; never print guessed pages.
 for(let attempt=0;attempt<3;attempt++){
  check();const before=body.getPageCount();let page=before+1;
  for(const item of model.attachments.values())if(item.pages){item.firstPage=page;item.lastPage=page+item.pages-1;page+=item.pages;}
  if(!model.attachments.size){stable=true;break;}
  body=await bodyRender();if(body.getPageCount()===before){stable=true;break;}
 }
 if(!stable)fail(409,'تعذر تثبيت أرقام صفحات المرفقات؛ أعد محاولة التصدير');
 const pdf=await PDFDocument.create({updateMetadata:false});
 for(const page of await pdf.copyPages(body,body.getPageIndices()))pdf.addPage(page);
 for(const item of model.attachments.values()){
  check();
  // Embed exact bytes as the authoritative original, in addition to the
  // safe visual copy. No remote resources or external links are fetched.
  // Use an ASCII PDF attachment filename; original Arabic filename is
  // retained in the visible evidence index and Unicode description. pdf-lib
  // 1.17 emits a malformed /F literal for some non-ASCII filenames.
  const ext={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','audio/mpeg':'mp3','audio/wav':'wav','audio/mp4':'m4a','audio/webm':'webm','audio/ogg':'ogg'}[item.type];
  await pdf.attach(item.bytes,item.ref+'.'+ext,{mimeType:item.type,description:'Original approved evidence '+item.ref+' — '+item.name});
  if(item.type==='application/pdf'){
   const source=item.source;if(pdf.getPageCount()+1!==item.firstPage)throw Error('Evidence page index changed');
   for(const page of await pdf.copyPages(source,source.getPageIndices())){
    // Strip interactive page annotations/actions from the visual copy only.
    // The separately embedded original bytes remain exact.
    for(const field of ['Annots','AA','A','PresSteps'])page.node.delete(PDFName.of(field));pdf.addPage(page);
   }
  }else if(item.type==='image/png'||item.type==='image/jpeg'){
   if(pdf.getPageCount()+1!==item.firstPage)throw Error('Evidence image page index changed');
   let img;try{img=await (item.type==='image/png'?pdf.embedPng(item.bytes):pdf.embedJpg(item.bytes));}catch{fail(409,'تعذر قراءة صورة الإثبات الأصلية');}
   if(img.width>10000||img.height>10000||img.width*img.height>30000000)fail(413,'أبعاد صورة الإثبات كبيرة جدًا للتصدير');
   const land=img.width>img.height,page=pdf.addPage(land?[841.89,595.28]:[595.28,841.89]),dim=page.getSize(),font=await pdf.embedFont(StandardFonts.Helvetica);
   page.drawText('ORIGINAL ATTACHMENT '+item.ref,{x:24,y:dim.height-25,size:11,font,color:rgb(.1,.3,.23)});
   const scale=Math.min((dim.width-40)/img.width,(dim.height-58)/img.height),w=img.width*scale,h=img.height*scale;page.drawImage(img,{x:(dim.width-w)/2,y:(dim.height-h-20)/2,width:w,height:h});
  }
  if(pdf.getPageCount()>200)fail(413,'عدد صفحات السجل كبير؛ اختر نطاقًا أصغر');
 }
 pdf.setTitle('سجل حضور وغياب الطلاب حسب الحصص');pdf.setSubject(data.blankTemplate?'نموذج فارغ دون إنشاء سجل':data.from+(data.synthetic?' — معاينة اصطناعية':''));
 check();const bytes=Buffer.from(await pdf.save({useObjectStreams:false,updateFieldAppearances:false}));check();
 if(bytes.length>30*1024*1024)fail(413,'الملف أكبر من حد التصدير؛ اختر فترة أو صفًا أصغر لتصدير جميع المستندات');
 return bytes;
}
module.exports={renderStudentRegister,registerHtml,prepare};


