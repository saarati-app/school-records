'use strict';
const {headerText}=require('./school-header-layout.cjs');
const {renderHtml,logo}=require('./accountability-pdf.cjs'),dates=require('./v5-meeting-date.cjs');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ar=s=>String(s).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
const grade=n=>['','الأول','الثاني','الثالث','الرابع','الخامس','السادس'][n]||String(n);
const model={first:'الاختبار الأساسي / الدور الأول',alternate:'الاختبار البديل',second:'اختبار الدور الثاني'};
const state={pending:'بانتظار مراجعة المدير',accepted:'اعتمد المدير استلام الملف',rejected:'أعيد إلى المعلم للتعديل'};
const css=`@page{size:A4 portrait;margin:12mm;@bottom-center{content:"صفحة " counter(page) " من " counter(pages);font:9pt "Noto Naskh Arabic"}}html{direction:rtl;color:#173d34;font:11.5pt/1.5 "Noto Naskh Arabic","DejaVu Sans",sans-serif}body{margin:0}.sheet{break-after:page}.sheet:last-child{break-after:auto}.ministry{display:table;width:100%;table-layout:fixed;border-bottom:1.2pt solid #168574;padding-bottom:2mm}.ministry>div{display:table-cell;width:33.33%;vertical-align:middle;font-size:10pt}.ministry .logo{text-align:center}.ministry img{width:34mm}.meta{text-align:left}h1{font-size:21pt;text-align:center;color:#185c4d;margin:4mm 0 1mm}h2{font-size:14pt;margin:3mm 0 1mm}.summary{text-align:center;color:#315f50;margin:1mm 0 3mm}.notice{padding:2mm;border:1px solid #d3c5a6;background:#fbf8f0;color:#795a26;text-align:center;font-size:10pt}table{border-collapse:collapse;width:100%;margin:4mm 0;table-layout:fixed}th,td{padding:2mm;border:.65pt solid #a9cabe;text-align:right;vertical-align:middle;overflow-wrap:anywhere}th{background:#e6f2ec;color:#145647}.question th:nth-child(1){width:6%}.question th:nth-child(2){width:60%}.question th:nth-child(3),.question th:nth-child(4){width:11%}.question td{height:26mm}.question td:nth-child(3),.question td:nth-child(4){text-align:center;vertical-align:top}.blank{display:block;min-height:6mm;border-bottom:.5pt dashed #b8c9bd;margin:1mm 0}.answerline{height:12mm}.sha{direction:ltr;unicode-bidi:isolate;text-align:left;white-space:nowrap;font:8pt monospace}.ref{direction:ltr;unicode-bidi:isolate;text-align:left;overflow-wrap:anywhere;font:8pt monospace}.receipt th{width:33%}.date{direction:ltr;unicode-bidi:isolate}.detail{font-size:10pt;color:#315f50}`;
function header(m){return '<header class="ministry">'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(m.school)+'')+'<div class="logo"><img alt="شعار وزارة التعليم" src="'+logo+'"></div>'+headerText('العام الدراسي: '+esc(ar(m.academicYear))+' هـ<br>الفصل: '+(Number(m.semester)===2?'الثاني':'الأول')+'<br>'+esc(model[m.model])+'','meta')+'</header>';}
const heading=(m,title)=>header(m)+'<h1>'+esc(title)+'</h1><p class="summary">الصف '+esc(grade(m.grade))+' · مادة '+esc(m.subject)+' · '+esc(model[m.model])+'</p>';
const wrap=(title,body)=>'<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+css+'</style>'+body+'</html>';
const blank='<span class="blank"></span>';
const grid=(head,rows,cls='')=>'<table class="'+cls+'"><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
function template(m){
 const rows=Array.from({length:3},()=>['',blank+blank+blank,'','']);
 const student=grid(['اسم الطالب','الزمن المخصص للاختبار','الدرجة الكلية'],[[blank,blank,blank]]);
 const question=grid(['رقم السؤال','السؤال ومساحة الإجابة','درجة الطالب','الدرجة الكلية للسؤال'],rows,'question');
 const total=grid(['مجموع درجة الطالب','مجموع درجات الاختبار'],[[blank,blank]]);
 const answers=grid(['رقم السؤال','الإجابة النموذجية ومعايير التصحيح','الدرجة المخصصة','ملاحظات التصحيح'],rows,'question');
 const notice='<div class="notice">قالب فارغ للتعبئة اليدوية أو بأداة PDF من المعلم المكلف، غير معتمد. جميع الأسئلة والإجابات والدرجات فارغة؛ يحدد المعلم عدد الأسئلة والدرجات وفق التعليمات.</div>';
 return wrap('قالب الأسئلة ونموذج الإجابة','<section class="sheet">'+heading(m,'نموذج ورقة أسئلة الاختبار')+notice+student+'<h2>تعليمات الاختبار</h2>'+blank+blank+question+total+'</section><section class="sheet">'+heading(m,'نموذج الإجابة وتوزيع الدرجات')+notice+'<p>معلم إعداد الأسئلة: '+esc(m.teacher)+'</p>'+answers+total+'<p class="detail">ملاحظات النموذج:</p>'+blank+'</section>');
}
function timeStamp(value){const date=new Date(value);if(!Number.isFinite(date.getTime()))return '—';const time=new Intl.DateTimeFormat('ar-SA',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(date);return dates.htmlTimestamp(date)+' · '+esc(time);}
function receipt(m,f){
 const table='<table class="receipt"><tbody>'+[
 ['اسم المعلم المكلّف',esc(m.teacher)],['المدير المخول بالاستلام',esc(m.director)+' (مدير المدرسة)'],['الملف المرفوع',esc(f.name)],['نوع الملف','PDF موحد للأسئلة ونموذج الإجابة بحسب تسليم المعلم'],['النسخة',esc(ar(f.revision))],['حجم الملف بالبايت',esc(ar(f.size))],['وقت التسليم المسجل',timeStamp(f.uploadedAt)],['حالة المراجعة',esc(state[f.decision])],['المراجع الفعلي',f.reviewedAt?esc(m.director):'لم تجرِ المراجعة بعد'],['وقت المراجعة',f.reviewedAt?timeStamp(f.reviewedAt):'—'],['ملاحظة المراجع',esc(f.reviewNote||'—')],['مرجع التكليف','<div class="ref">'+esc(m.record)+'</div>'],['بصمة الملف SHA-256','<div class="sha">'+esc(f.sha256)+'</div>']
 ].map(([k,v])=>'<tr><th>'+esc(k)+'</th><td>'+v+'</td></tr>').join('')+'</tbody></table>';
 return wrap('بيان تسليم ملف الأسئلة ونموذج الإجابة',heading(m,'بيان تسليم الأسئلة من المعلم إلى مدير المدرسة')+'<div class="notice">بيان إلكتروني مستخرج من سجل التسليم الفعلي للنسخة المحددة. ليس توقيعًا إضافيًا ولا ختمًا أو شهادة بصحة محتوى الأسئلة والدرجات.</div>'+table+'<p class="detail">سري — لا يضاف الملف المرفوع أو هذا البيان إلى ملفات العرض العام.</p>');
}
module.exports={template,receipt,renderTemplate:m=>renderHtml(template(m),{fresh:true}),renderReceipt:(m,f)=>renderHtml(receipt(m,f),{fresh:true})};
