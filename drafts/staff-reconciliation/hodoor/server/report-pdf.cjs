'use strict';
// Authorized synthetic report projection only; no identity number or raw workbooks.
const {logo,renderHtml}=require('../../../../server-development/accountability-pdf.cjs'),{headerText}=require('../../../../server-development/school-header-layout.cjs');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const ar=x=>String(x??'').replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
const clock=n=>Number.isInteger(n)?ar(String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')):'—';
const time=n=>Number.isInteger(n)?ar(Math.floor(n/60))+' س '+ar(n%60)+' د':'—';
const greg=x=>ar(x.split('-').reverse().join('/'));
const day=x=>new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{weekday:'short',year:'numeric',month:'numeric',day:'numeric',timeZone:'Asia/Riyadh'}).format(new Date(x+'T12:00:00Z'))+' · '+greg(x)+' م';
const cell=v=>'<td>'+esc(ar(v))+'</td>';
function row(values,red,linked){return '<tr'+(red?' class="missing"':linked?' class="linked"':'')+'>'+values.map(cell).join('')+'</tr>'}
function html(report,kind){
 if(!['absence','time'].includes(kind)||!report?.label?.trim()||!report.term?.from||!report.term?.to||!report.counts)throw Error('Authorized report required');
 const coded=report.privacyMode==='approved-coded';
 if(coded&&!require('./document-context.cjs').validLabel(report.schoolLabel))throw Error('Verified school label required');
 const schoolLabel=coded?report.schoolLabel:'مدرسة تجريبية';
 const notice=report.monitoringOnly?'متابعة شخصية لمدير المدرسة · لا مساءلة أو اعتماد ذاتي أو تنبيه أو حسم':coded?'تقرير تراكمي للمراجعة · لا ينشئ قرار غياب أو حسمًا':'معاينة تجريبية ببيانات وهمية · غير صالحة للإجراء الرسمي';
 const absence=kind==='absence',title=absence?'تقرير الغياب وبوابة التعلم':'تقرير التأخر والخروج والاستئذانات';
 const cols=absence?['اليوم والتاريخ','حالة حضوري','المرجع','بوابة التعلم','نتيجة المراجعة']:['اليوم والتاريخ','الدوام المعتمد','الحضور الفعلي','الواقعة','الوقت','المدة','حالة المصدر والمراجعة'];
 const source=absence?report.absenceReport:report.timeReport.flatMap(d=>d.incidents.map(x=>({...x,day:d.day})));
 if(!Array.isArray(source)||source.length>5000)throw Error('Narrow report period');
 const rows=source.map(x=>{
  const status=[...(x.حالة_حضوري||[]),x.نتيجة].filter(Boolean).join(' · ');
  const values=absence?[day(x.day),x.rawStatus,x.مرجع?.length?['يوجد مرجع',...(x.نوع_الاستئذان||[]),...(x.حالة_حضوري||[])].join(' · '):'بلا مرجع',x.learningPortal,x.نتيجة]:
   [day(x.day),x.scheduled?ar(x.scheduled.from+' – '+x.scheduled.to):'غير متاح',clock(x.arrival)+' – '+clock(x.departure),x.نوع,clock(x.من)+' – '+clock(x.إلى),x.مدة_الطلب!==undefined?(x.مدة_الطلب===null?'مدة تحتاج مراجعة':'طلب '+time(x.مدة_الطلب)):time(x.مدة),status];
  return row(values,x.red,x.مرجع?.length>0)
 }).join('')||'<tr><td colspan="'+cols.length+'">لا توجد وقائع</td></tr>';
 const counts=absence?'أيام الغياب: '+ar(report.counts.absenceDays)+' · بلا مرجع: '+ar(report.counts.unreferencedAbsenceDays):
 report.monitoringOnly?'المدد المرصودة: '+time(report.counts.observedMinutes)+' · بلا مرجع: '+time(report.counts.unreferencedMinutes):'الساعات المقبولة: '+time(report.counts.acceptedMinutes)+' · غير المقبولة: '+time(report.counts.rejectedMinutes);
 return '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>'+esc(title)+'</title><style>@page{size:A4 '+(absence?'portrait':'landscape')+';margin:12mm;@bottom-center{content:"صفحة " counter(page, arabic-indic) " / " counter(pages, arabic-indic);font:9pt "Noto Naskh Arabic"}}body{font:11pt/1.35 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}.header{display:table;width:100%;border-bottom:1px solid #93b4aa;padding-bottom:3mm}.header>div{display:table-cell;width:33.333%;text-align:center;vertical-align:middle;font-size:10pt}.header img{width:39mm}h1{font-size:19pt;text-align:center;margin:4mm 0 1mm}p{margin:2mm 0}.note{color:#a32424;font-weight:bold;text-align:center}table{border-collapse:collapse;width:100%;table-layout:fixed;margin:3mm 0}th,td{border:1px solid #bdcbc6;padding:2mm;text-align:right;vertical-align:top;overflow-wrap:anywhere}th{background:#e6f2ec}thead{display:table-header-group}tr{break-inside:avoid}.missing td{background:#f9d4d4;color:#7c1111}.linked td{background:#dceeff;color:#17415e}.small{font-size:9pt}</style><div class="header">'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(schoolLabel))+'<div><img src="'+logo+'" alt="شعار وزارة التعليم"></div>'+headerText('حضوري<br>تقرير تراكمي')+'</div><h1>'+esc(title)+'</h1><p class="note">'+esc(notice)+'</p><p>'+ (report.monitoringOnly?'مدير المدرسة: ':'اسم المعلم: ')+esc(report.label)+'</p><p>الفترة: '+esc(greg(report.term.from))+' م إلى '+esc(greg(report.term.to))+' م'+'</p><p><strong>'+esc(counts)+'</strong></p><table><thead><tr>'+cols.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table><p class="small">الأحمر: واقعة بلا مرجع. الأزرق: مرجع موثق أو طلب وارد؛ لا يعني قبول العذر تلقائيًا.</p>'+(!absence?'<p class="small">المدد غير المحددة والخروج أثناء الدوام تحتاج إثباتًا مستقلًا؛ لا يحتسب طلب الاستئذان وحده مدة هدر. '+(report.monitoringOnly?'إجمالي المدد المرصودة في السنة المالية: '+esc(time(report.financial.observedMinutes)):'رصيد السنة المالية غير المقبول: '+esc(time(report.financial.reviewedUnacceptedMinutes)))+'</p>':'')+'</html>';
}
async function render(report,kind){return renderHtml(html(report,kind),{priority:'official'})}
module.exports={html,render};
