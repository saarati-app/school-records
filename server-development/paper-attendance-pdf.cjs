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
function formHtml(record){
 const a=record.paperAttendance;
 if(a?.schema!==1||!a.arrival||!a.departure||!record.approval||record.slots.length!==3||record.slots.some(s=>!s.ink))throw Error('Incomplete approved paper attendance');
 const date=Object.fromEntries(hijri.formatToParts(new Date(a.date+'T12:00:00Z')).map(p=>[p.type,p.value]));
 const stamp=[date.year,date.month,date.day].join('-').replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x)));
 const printReference='G '+a.date+' | H '+stamp+' | IN '+a.arrival+' | OUT '+a.departure;
 const signLabels=['توقيع الدخول','توقيع الخروج','توقيع المدير'];
 const signs=record.slots.map((s,i)=>'<td><strong>'+signLabels[i]+'</strong><div class="actor">'+escape(s.signedBy)+'</div>'+svg(s)+'<div class="small">وقت التوقيع: '+escape(instant.format(new Date(s.signedAt)))+'</div></td>').join('');
 return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>سجل الحضور عند تعطل نظام حضوري للمعلم</title><style>'+
 '@page{size:A4;margin:17mm}body{font:13pt/1.5 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#163c2c;margin:0}header{border-bottom:2px solid #408067;margin-bottom:5mm}h1{font-size:24pt;margin:1mm 0}p{margin:2mm 0}.pilot{color:#7c580e;font-weight:bold}.digits,.digits span{display:inline-block;direction:ltr}table{width:100%;border-collapse:collapse}td,th{padding:2.2mm;border:1px solid #c6dacf}th{text-align:right;background:#eef7f1}.actor{font-weight:normal;font-size:12pt}svg{display:block;margin:auto}.small{font-size:10pt}.print-meta{border-top:1px solid #c6dacf;margin-top:6mm;padding-top:3mm;font-size:10pt}h2{margin-bottom:2mm;font-size:16pt}.machine-reference{direction:ltr;text-align:left;font:9pt "DejaVu Sans Mono",monospace;padding-top:1mm}</style></head><body>'+
 '<header><div class="pilot">بيانات تدريبية · غير صالح للإرسال الرسمي</div><h1>سجل الحضور عند تعطل نظام حضوري للمعلم</h1><p>توثيق الدخول والخروج عند تعذر استخدام حضوري</p>'+(record.transactionNumber?'<p style="text-align:center;font-weight:bold">رقم المعاملة: '+escape(record.transactionNumber)+'</p>':'')+'</header>'+
 '<table><tr><th>المعلم</th><td>'+escape(a.displayName)+'</td></tr><tr><th>تاريخ الواقعة</th><td>'+num([date.year,date.month,date.day],'-')+' هـ / '+num(a.date.split('-'),'-')+' م</td></tr>'+
 '<tr><th>الدخول</th><td>'+num(a.arrival.split(':'),':')+'</td></tr><tr><th>الخروج</th><td>'+num(a.departure.split(':'),':')+'</td></tr></table>'+
 '<p class="small">وقت الدخول والخروج مدخل من المعلم؛ وقت التوقيع مسجّل تلقائيًا بتوقيت الرياض.</p><h2>التوقيعات المعتمدة</h2><table><tr>'+signs+'</tr></table><p style="margin-top:3mm;border:1px solid #c6dacf;min-height:18mm;padding:2mm">ختم المدرسة بعد الاعتماد:</p>'+
 '<footer class="print-meta">مرجع السجل: <bdi dir="ltr">'+escape(record.id)+'</bdi> · الإصدار '+escape(record.version)+'<br>بصمة الاعتماد: <bdi dir="ltr">'+escape(record.approval.digest)+'</bdi><div dir="ltr" class="machine-reference">'+escape(printReference)+'</div></footer></body></html>';
}
module.exports={formHtml};
