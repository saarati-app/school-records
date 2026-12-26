'use strict';
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const instant=new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'});
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
const n=x=>x.toFixed(3);
function svg(slot){
 const scale=slot.size||1;
 const ink=slot.ink.strokes.map(s=>{
  const pos=s.points.map(([x,y])=>[n(480*x),n(176*y)]);
  return pos.length===1?'<circle cx="'+pos[0][0]+'" cy="'+pos[0][1]+'" r="'+n(s.width*240)+'" fill="#194da6"/>':'<polyline points="'+pos.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#194da6" stroke-width="'+n(s.width*480)+'" stroke-linecap="round" stroke-linejoin="round"/>';
 }).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="175" height="65" viewBox="0 0 480 176"><g transform="translate('+n(240*(1-scale))+' '+n(88*(1-scale))+') scale('+n(scale)+')">'+ink+'</g></svg>';
}
const num=(items,sep)=>'<span class="digits">'+items.map(escape).map(x=>'<span>'+x+'</span>').join('<span>'+sep+'</span>')+'</span>';
const weekday=new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'Asia/Riyadh'});
const logo=require('./accountability-pdf.cjs').logo;
function formHtml(record,{preview=false}={}){
 const a=record.paperAttendance;
 if(a?.schema!==1||record.slots.length!==3||(!preview&&(!a.arrival||!a.departure||!record.approval||record.slots.some(s=>!s.ink))))throw Error('Incomplete paper attendance');
 const date=Object.fromEntries(hijri.formatToParts(new Date(a.date+'T12:00:00Z')).map(p=>[p.type,p.value]));
 const stamp=[date.year,date.month,date.day].join('-').replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x)));
 const printReference='G '+a.date+' | H '+stamp+' | IN '+(a.arrival||'—')+' | OUT '+(a.departure||'—');
 const hijriDate=num([date.year,date.month,date.day],'-')+' هـ',gregorianDate=num(a.date.split('-'),'-')+' م';
 const sign=(s)=>!s.ink?'<div class="small">بانتظار التوقيع</div>':svg(s)+'<div class="small">الحساب: <bdi>'+escape(s.signedBy)+'</bdi>'+(s.method==='witnessed-in-person'?' · حضوري بإثبات المدير':'')+'<br>وقت التوقيع: '+escape(instant.format(new Date(s.signedAt)))+'</div>';
 return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>سجل حضور وانصراف المعلم عند تعطل نظام حضوري</title><style>'+
 '@page{size:A4;margin:9mm 12mm 10mm}html{direction:rtl;font:10.5pt/1.35 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173e39}body{margin:0}.ministry{display:table;width:100%;table-layout:fixed;padding-bottom:3mm;border-bottom:1.2pt solid #168574}.ministry>div{display:table-cell;width:33.333%;vertical-align:middle;font-size:9.5pt;line-height:1.43}.ministry .logo{text-align:center}.ministry img{width:36mm;height:auto}.ministry .meta{text-align:left}.title{text-align:center;padding:3mm 0 1.5mm}h1{font-size:18pt;margin:0;line-height:1.2}.pilot{font-size:9pt;color:#7c580e;text-align:center;margin:0 0 1.5mm}.subtitle{text-align:center;color:#52746a;font-size:10pt;margin:.7mm 0 1.7mm}.correspondence{margin:1mm 0;font-size:11pt;overflow-wrap:anywhere}.digits,.digits span{display:inline-block;direction:ltr}table{width:100%;border-collapse:collapse;table-layout:fixed;break-inside:avoid;margin:1mm 0}td,th{padding:1.8mm;border:.7pt solid #b6d0c7;text-align:center;vertical-align:middle;overflow-wrap:anywhere}th{background:#e4f0ec;font-weight:bold}.metadata th{width:20%}.metadata td{width:30%}.prose{margin:2mm 0;line-height:1.55}.small{font-size:8pt;line-height:1.25;overflow-wrap:anywhere}.signature svg{display:block;margin:0 auto;width:38mm;height:13mm;direction:ltr}.band{background:#e4f0ec;padding:1mm 2mm;margin:2.5mm 0 1mm;font-weight:bold;font-size:11pt;border-right:2pt solid #258c79;break-after:avoid}.notes{border:.7pt solid #b6d0c7;min-height:12mm;padding:1.5mm 2.5mm;white-space:pre-wrap;overflow-wrap:anywhere}.approval{display:table;width:100%;table-layout:fixed;break-inside:avoid;margin:2mm 0 1mm}.approval>div{display:table-cell;text-align:center;vertical-align:top;width:50%}.stamp{width:35mm;height:18mm;border:.8pt dashed #b6d0c7;margin:1mm auto 0}.print-meta{border-top:.6pt solid #b6d0c7;margin-top:2mm;padding-top:1mm;font-size:8pt;color:#49665d;overflow-wrap:anywhere;break-inside:avoid}.digest{font-size:6.5pt;direction:ltr;unicode-bidi:isolate;overflow-wrap:anywhere}.machine-reference{direction:ltr;text-align:left;font:8pt "DejaVu Sans Mono",monospace;padding-top:.5mm}</style></head><body>'+
 '<header class="ministry"><div>المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>مدرسة الحني الابتدائية</div><div class="logo"><img alt="شعار وزارة التعليم" src="'+logo+'"></div><div class="meta">الرقم: <bdi>'+escape(record.transactionNumber||'—')+'</bdi><br>التاريخ: '+hijriDate+'<br>المرفقات: ٠</div></header>'+
 '<div class="title"><h1>سجل حضور وانصراف المعلم عند تعطل نظام حضوري</h1></div><p class="pilot">'+(preview?'معاينة قبل الاعتماد · غير صالح للإرسال الرسمي':'بيانات تدريبية · غير صالح للإرسال الرسمي')+'</p>'+
 '<p class="correspondence"><b>من:</b> مدير مدرسة الحني الابتدائية<br><b>إلى:</b> '+escape(a.recipient||'—')+'</p><p class="subtitle">إثبات الحضور والانصراف عند تعذر التسجيل الإلكتروني</p>'+
 '<table class="metadata"><tr><th>اسم المعلم</th><td>'+escape(a.displayName)+'</td><th>اليوم</th><td>'+escape(weekday.format(new Date(a.date+'T12:00:00Z')))+'</td></tr><tr><th>التاريخ الهجري</th><td>'+hijriDate+'</td><th>التاريخ الميلادي</th><td>'+gregorianDate+'</td></tr></table>'+
 '<p class="prose">أقرّ بأنني باشرت العمل في المدرسة في اليوم والتاريخ الموضحين أعلاه، وتعذر عليّ إثبات الحضور أو الانصراف عبر نظام حضوري. وأثبت فيما يلي وقت حضوري وانصرافي الفعليين.</p>'+
 '<table><thead><tr><th style="width:25%">الإجراء</th><th style="width:24%">الوقت الفعلي</th><th>توقيع المعلم</th></tr></thead><tbody><tr><td>الحضور</td><td>'+(a.arrival?num(a.arrival.split(':'),':'):'—')+'</td><td class="signature">'+sign(record.slots[0])+'</td></tr><tr><td>الانصراف</td><td>'+(a.departure?num(a.departure.split(':'),':'):'—')+'</td><td class="signature">'+sign(record.slots[1])+'</td></tr></tbody></table><p class="small">وقت الدخول والخروج مدخل من المعلم؛ وقت التوقيع مسجّل تلقائيًا بتوقيت الرياض.</p>'+
 '<div class="band">الملاحظات والمرفقات (اختياري)</div><div class="notes">'+escape(a.notes||'—')+'</div>'+
 '<div class="band">اعتماد مدير المدرسة</div><p class="prose">أعتمد إثبات حضور وانصراف المعلم وفق البيانات الموضحة أعلاه.</p><div class="approval"><div class="signature"><b>مدير المدرسة</b>'+sign(record.slots[2])+'</div><div><b>ختم المدرسة</b>'+(!record.directorApproval?'<div class="stamp"></div>':require('./approval-stamp.cjs').mark(record,{label:false}))+'</div></div>'+
 '<footer class="print-meta">مرجع السجل: <bdi dir="ltr">'+escape(record.id)+'</bdi> · الإصدار '+escape(record.version)+'<br>بصمة الاعتماد: <bdi class="digest" dir="ltr">'+escape(record.approval?.digest||'لم يعتمد بعد')+'</bdi><div dir="ltr" class="machine-reference">'+escape(printReference)+'</div></footer></body></html>';
}
module.exports={formHtml};
