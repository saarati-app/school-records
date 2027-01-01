'use strict';
const {headerText}=require('./school-header-layout.cjs');
// Keep the original approved cover PDF page and render the current ledger as vector text.
// No screenshot, image conversion, or lossy compression of the original resources.
const fs=require('node:fs'),path=require('node:path'),{PDFDocument}=require('pdf-lib');
const {renderHtml,logo}=require('./accountability-pdf.cjs');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
const ar=x=>String(x??'').replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
const formats={late:'تأخر', 'early-leave':'خروج مبكر / انصراف',permission:'استئذان وسط الدوام',clarification:'استيضاح عدم تسجيل الانصراف'};
const date=d=>'<bdi dir="ltr">'+esc(ar(d))+'</bdi> م / '+esc(hijri.format(new Date(d+'T12:00:00Z')));
const dayName=d=>esc(new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'Asia/Riyadh'}).format(new Date(d+'T12:00:00Z')));
const weekdayRange=e=>dayName(e.from)+(e.to!==e.from?' – '+dayName(e.to):'');
const status=e=>e.accountabilityCancelled?'المساءلة ملغاة — الغياب محفوظ':e.ambiguousHodoorOverlap?'سجل سابق؛ تطابق غير مؤكد (خارج الإجمالي)':e.source==='hodoor'?([e.referenceState,e.inquiryState||e.decision,e.classification].filter(Boolean).join(' • ')):e.hodoorObserved&&!e.draft?.approved?'مرصود في حضوري؛ لم يعتمد بعد':e.calendarConflict?'محفوظ للمراجعة — تعارض تقويمي':e.draft?(e.draft.approved?'معتمدة':('التوقيعات '+e.draft.signed+'/'+e.draft.total)):'مسجلة';
function ledgerHtml({schoolName='',teacher,from,to,events,names,twoSheets=false,approvedOnly=false}){
 const name=esc(ar(names?.[teacher]||"اسم المعلم غير مرتبط"));
 const absences=events.filter(e=>e.kind==='absence'),timed=events.filter(e=>Object.hasOwn(formats,e.kind));
 const days=new Set();
 for(const e of absences.filter(e=>!e.calendarConflict))for(let t=Date.parse((e.from>from?e.from:from)+'T12:00:00Z');t<=Date.parse((e.to<to?e.to:to)+'T12:00:00Z');t+=86400000){const d=new Date(t);if(d.getUTCDay()<5)days.add(d.toISOString().slice(0,10));}
 const tr=cells=>'<tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const noRows=count=>'<tr><td colspan="'+count+'" class="empty">لا توجد وقائع مسجلة في الفترة المحددة.</td></tr>';
 const shortRefs=twoSheets?require('./v5-staff-waiting-report.cjs').compactReferences(events.map(e=>e.draft?.id)):new Map();
 const ref=e=>e.draft?esc(/^(?:[A-Z]{1,5}-)?\d+(?:-\d+)?$/.test(String(e.draft.shortRef||e.draft.transactionNumber||''))?ar(e.draft.shortRef||e.draft.transactionNumber):e.source==='hodoor'?(e.draft.approved?'مساءلة معتمدة بالمنظومة':'مساءلة قيد الإجراء بالمنظومة'):'—'):e.accountabilityCancelled?'ألغيت المساءلة':'لا توجد مساءلة مرتبطة';
 const absenceRows=twoSheets?absences.flatMap(e=>{const rows=[];for(let t=Date.parse(e.from+'T12:00:00Z');t<=Date.parse(e.to+'T12:00:00Z');t+=86400000){const d=new Date(t),day=d.toISOString().slice(0,10);if(d.getUTCDay()>=5&&!e.calendarConflict)continue;rows.push(tr([dayName(day),date(day),esc(ar(status(e))),esc(e.classification?((e.excuseAccepted?'قبول العذر':'عدم قبول العذر')+' — '+e.classification):(e.accountabilityCancelled?'لا يوجد إجراء معتمد؛ الغياب محفوظ':e.decision||(e.hodoorObserved&&!e.draft?.approved?'قيد المراجعة':'معتمدة تاريخيًا دون تصنيف محفوظ'))),ref(e)]));}return rows;}).join('')||(approvedOnly?'<tr><td colspan="5" class="empty">لا توجد وقائع غياب معتمدة؛ المساءلات قيد الإجراء خارج هذا الكشف.</td></tr>':noRows(5)):absences.map(e=>tr([weekdayRange(e),date(e.from),date(e.to),esc(ar(status(e))),ref(e)])).join('')||noRows(5);
 // The deployed legacy ledger has no clock-time or duration columns. Explicit
 // placeholders avoid inferring them from notes or inventing midday permission.
 const clock=n=>Number.isInteger(n)?String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'):'غير مسجل';const minutes=n=>Number.isInteger(n)?String(n)+' دقيقة':'غير مسجلة';const counted=timed.filter(e=>e.counted!==false),observed=counted.reduce((s,e)=>s+(Number.isInteger(e.durationMinutes)?e.durationMinutes:0),0);const reviewed=(accepted)=>counted.filter(e=>e.excuseAccepted===accepted).reduce((s,e)=>s+(e.manualObservation?e.reviewedMinutes:Number.isInteger(e.durationMinutes)?e.durationMinutes:0),0);const timedRows=timed.map(e=>tr([weekdayRange(e),date(e.from),esc(e.manualObservation?'عدم التواجد أثناء الدوام':formats[e.kind]),esc(ar(e.kind==='clarification'?clock(e.requestedStart)+' (طلب)':clock(e.startMinute))),esc(ar(e.kind==='clarification'?clock(e.requestedEnd)+' (طلب)':clock(e.endMinute))),esc(ar(e.kind==='clarification'?'لا تحتسب':minutes(e.durationMinutes))),esc(ar(status(e))),ref(e)])).join('')||noRows(8);
 const header=title=>'<header class="report-head"><h1>'+title+'</h1><p>المعلم: '+name+'</p><p>الفترة المعروضة: '+date(from)+' إلى '+date(to)+'</p></header>';
 const absenceBody=header('سجل الغياب التراكمي للمعلم')+
 '<p><b>أيام الغياب المسجلة أو المرصودة: '+ar(days.size)+'</b> • عدد الوقائع: '+ar(absences.length)+' • المعتمدة: '+ar(absences.filter(e=>e.draft?.approved).length)+'</p><p class="note">دون الجمعة والسبت والوقائع ذات التعارض التقويمي. تفاصيل المساءلة وإفادة المعلم متاحة من السجل المركزي عبر المرجع.'+(approvedOnly?' تُدرج الوقائع المعتمدة أو المحفوظة عند الإلغاء، ورصد حضوري الحالي قيد المراجعة دون اعتباره غيابًا معتمدًا.':'')+'</p>'+
 '<table><colgroup><col style="width:13%"><col style="width:22%"><col style="width:22%"><col style="width:17%"><col style="width:26%"></colgroup><thead><tr><th>اليوم</th>'+(twoSheets?'<th>التاريخ الهجري والميلادي</th><th>الحالة</th><th>الإجراء المعتمد</th>':'<th>من تاريخ</th><th>إلى تاريخ</th><th>الحالة / الاعتماد</th>')+'<th>مرجع المساءلة وإفادة المعلم</th></tr></thead><tbody>'+absenceRows+'</tbody></table>';
 const timedBody=header('سجل التأخر والاستئذان والانصراف التراكمي للمعلم')+
 '<p><b>التأخر: '+ar(counted.filter(e=>e.kind==='late').length)+'</b> • الخروج المبكر / الانصراف: '+ar(counted.filter(e=>e.kind==='early-leave').length)+' • خروج أثناء الدوام موثق: '+ar(counted.filter(e=>e.kind==='permission').length)+' • إجمالي المدد المرصودة: '+ar(observed)+' دقيقة • المقبولة: '+ar(reviewed(true))+' دقيقة • غير المقبولة: '+ar(reviewed(false))+' دقيقة</p><p class="note">تظهر الأوقات الدقيقة من الرصد المعتمد للدوام فقط. السجلات القديمة بلا وقت تُعرض غير مسجلة؛ المتداخل غير المؤكد خارج الإجمالي. طلب الاستئذان وحده لا يثبت خروجًا فعليًا. لا تنسب مساءلة دون مرجع مطابق.</p>'+
 '<table><colgroup><col style="width:10%"><col style="width:17%"><col style="width:15%"><col style="width:10%"><col style="width:10%"><col style="width:10%"><col style="width:12%"><col style="width:16%"></colgroup><thead><tr><th>اليوم</th><th>التاريخ</th><th>نوع الواقعة</th><th>من الساعة</th><th>إلى الساعة</th><th>المدة</th><th>الحالة</th><th>مرجع المساءلة</th></tr></thead><tbody>'+timedRows+'</tbody></table>';
 return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>'+
 '@page{size:A4 landscape;margin:31mm 13mm 15mm;@bottom-center{content:"سجل تراكمي — صفحة " counter(page, arabic-indic);font:10pt "Noto Naskh Arabic";color:#42665b}}'+
 'html{direction:rtl;color:#173d34;font:12pt/1.45 "Noto Naskh Arabic","DejaVu Sans",sans-serif}body{margin:0}.ministry{position:fixed;top:-25mm;right:0;left:0;width:100%;display:table;border-bottom:1pt solid #8ab5a7;padding-bottom:2mm}.ministry>div{display:table-cell;width:33.333%;vertical-align:middle;font-size:10pt;line-height:1.4}.ministry .logo{text-align:center}.ministry img{width:33mm;height:auto}header.report-head{border-bottom:2pt solid #246e5e;margin-bottom:4mm;padding-bottom:2mm}header.report-head p{margin:0;font-size:11pt}h1{font-size:23pt;margin:2mm 0}h2{font-size:15pt;margin:4mm 0 2mm;break-after:avoid}p{margin:1mm 0}table{border-collapse:collapse;table-layout:fixed;width:100%}thead{display:table-header-group}th,td{border:.6pt solid #9dbeb3;padding:2.5mm 1.5mm;text-align:center;overflow-wrap:anywhere;white-space:pre-wrap;vertical-align:middle}th{background:#e5f2ee;color:#173d34}td{min-width:0}.note{font-size:10pt}.empty{color:#42665b}tr{break-inside:avoid}bdi{unicode-bidi:isolate}.separate{break-before:page;page-break-before:always}</style></head><body>'+
 '<div class="ministry">'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(schoolName||'المدرسة')+'')+'<div class="logo"><img src="'+logo+'" alt="شعار وزارة التعليم"></div>'+headerText('سجل المعلمين التراكمي<br>كشف السجل المركزي','meta')+'</div>'+
 (twoSheets?timedBody+'<section class="separate">'+absenceBody:absenceBody+'<section class="separate">'+timedBody)+'</section></body></html>';

}
async function renderLedger(data,{fresh=false,priority='normal',signal=null}={}){const produce=()=>renderLedgerFresh(data,{priority,signal,fresh});return fresh?produce():require('./private-pdf-cache.cjs').render(['complete-staff-rolling-v1',data],produce);}
async function renderLedgerFresh(data,{priority='normal',signal=null,fresh=false}={}){
 const html=ledgerHtml(data);if(Buffer.byteLength(html)>950000)throw Object.assign(Error('الفترة كبيرة للتصدير. اختر نطاقًا أصغر دون حذف الوقائع.'),{status:413});
 const original=await PDFDocument.load(fs.readFileSync(path.join(__dirname,'..','templates4985','identity-04.pdf')),{updateMetadata:false});
 if(original.getPageCount()!==6)throw Error('Unexpected approved staff identity pages');
 const body=await PDFDocument.load(await renderHtml(html,{priority,signal,fresh}),{updateMetadata:false});
 const pdf=await PDFDocument.create({updateMetadata:false});
 if(!data.twoSheets){const [cover]=await pdf.copyPages(original,[0]);pdf.addPage(cover);}
 for(const p of await pdf.copyPages(body,body.getPageIndices()))pdf.addPage(p);
 pdf.setTitle('سجل غياب وتأخر واستئذان المعلمين');pdf.setSubject('السجل التراكمي المركزي — '+data.from+' / '+data.to);
 return Buffer.from(await pdf.save({useObjectStreams:false,updateFieldAppearances:false}));
}
// The clean current-term cumulative register must be the same projection
// regardless of authorized manager/teacher viewer. No private identity data.
function currentLedgerEvents(events){return (events||[]).filter(e=>e.kind!=='absence'||e.draft?.approved||e.accountabilityCancelled||e.hodoorObserved);}
function currentLedgerInput({schoolName,teacher,events,names},scope){
 const current=currentLedgerEvents(events),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date()),from=current.map(e=>e.from).sort()[0]||scope?.from||today,to=current.map(e=>e.to).sort().at(-1)||scope?.to||today;
 return {schoolName,teacher,from,to,events:current,names,twoSheets:true,approvedOnly:true};
}
module.exports={renderLedger,ledgerHtml,currentLedgerEvents,currentLedgerInput};
