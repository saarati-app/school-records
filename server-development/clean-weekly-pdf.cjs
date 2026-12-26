'use strict';
// Single new ministerial identity for blank, live cumulative and signed
// immutable footer exports. Every signature is drawn from exact row evidence.
const {renderHtml,vectors,logo}=require('./accountability-pdf.cjs'),dates=require('./v5-meeting-date.cjs');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const headings=['اسم الطالب رباعياً','الصف','المادة','تاريخ المتابعة','عدد الواجبات','مناسبة الواجبات','تتابع التصحيح','دقة التصحيح','معالجة الأخطاء','التعزيز','التوصيات والملاحظات','توقيع المعلم'];
const cols=[15,6,8,10,6,5.4,5.4,5.4,5.4,5.4,16,12];
const date=v=>{const d=v&&dates.dates(v);return d?'<bdi>'+esc(d.hijri)+'</bdi> هـ<br><small><bdi>'+esc(d.gregorian)+'</bdi> م</small>':'—';};
function stamp(s){return s?'<img class="stamp" alt="ختم المدرسة المرفق" src="hani-pdf-stamp:school">':'<div class="space">ختم المدرسة</div>';}
function stampResource(s){
 if(!s)return null;
 const match=String(s).match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!match)throw Error('Invalid stored weekly stamp');
 const bytes=Buffer.from(match[2],'base64');if(bytes.length<45||bytes.length>320000||bytes.toString('base64')!==match[2])throw Error('Invalid stored weekly stamp');
 return {type:'image/'+match[1],data:match[2]};
}
function row(r){const checkbox=value=>'<span class="check">'+(value===true?'✓':'')+'</span>';const signature=r.slot?.ink?'<div class="ink">'+vectors(r.slot)+'</div><small class="signed">'+dates.htmlTimestamp(r.slot.signedAt)+'</small>':'<span class="pending">بانتظار التوقيع</span>';
 const cells=[esc(r.student),esc(r.grade),esc(r.subject),date(r.date),esc(r.homeworkCount),...r.checks.map(checkbox),esc(r.notes||'—'),signature];return '<tr>'+cells.map((v,i)=>'<td class="'+(i===11?'teacher-sign':i===10?'note':'')+'">'+v+'</td>').join('')+'</tr>';
}
function html({school='',teacher='',rows=[],footer=null,blank=false,preview=true,number='',dateValue=''}={}){
 const r=footer,manager=r?.slots.find(s=>s.id==='manager'),supervisor=r?.slots.find(s=>s.id==='supervisor');
 const sign=(slot)=>slot?.ink?'<div class="ink">'+vectors(slot)+'</div><small>'+dates.htmlTimestamp(slot.signedAt)+'</small>':'<div class="space">................................</div>';
 const title='سجل متابعة الأعمال التحريرية للطلاب';
 const budget=8,groups=[];let current=[],used=0;
 // Reserve predictable vertical capacity for real ink, names and multiline
 // notes. Do not truncate real row data to force the nominal eight-row page.
 const weight=x=>Math.max(1,Math.ceil((String(x.notes||'').split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/18)),0)+1)/4),Math.ceil(String(x.student||'').length/55));
 for(const x of rows){const w=Math.min(budget,weight(x));if(current.length&&used+w>budget){groups.push({rows:current,used});current=[];used=0;}current.push(x);used+=w;}
 if(current.length||!groups.length)groups.push({rows:current,used});
 const header='<header class="ministry"><div>المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(school||'........................')+'</div><div class="logo"><img alt="شعار وزارة التعليم" src="'+logo+'"></div><div class="meta">الرقم: <bdi>'+esc(number||'—')+'</bdi><br>'+date(dateValue)+'</div></header><h1>'+title+'</h1><p class="state">'+(blank?'نموذج فارغ — الهوية الوزارية الجديدة':r?.approval?'نسخة تراكمية موقعة ومحفوظة':preview?'السجل التراكمي — حسب التوقيعات المثبتة حاليًا':'توثيق متابعة موقعة')+'</p><p class="teacher">المعلم: '+esc(teacher||'........................')+'</p>';
 const colsHtml='<colgroup>'+cols.map(w=>'<col style="width:'+w+'%">').join('')+'</colgroup><thead><tr>'+headings.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead>';
 const empty='<tr class="blank-row">'+headings.map((_,i)=>i>=5&&i<=9?'<td><span class="check"></span></td>':'<td>　</td>').join('')+'</tr>';
 const footerHtml='<div class="footer-signs"><div><b>'+(r?.cleanDocument?.authority?.mode==='responsibility'?'المسؤول المكلف':'مدير المدرسة')+'</b><br>'+(r?.cleanDocument?.authority?require('./clean-document-authority.cjs').signatureLabel(r.cleanDocument.authority,esc):esc(r?.cleanDocument?.director||''))+sign(manager)+'</div><div><b>ختم المدرسة</b>'+stamp(r?.cleanDocument?.fields?.stamp)+'</div><div><b>المشرف التربوي (اختياري)</b>'+sign(supervisor)+'</div></div><footer>'+(r?.approval?'':blank?'النموذج الفارغ غير معتمد للإصدار.':'المعاينة تعرض التوقيعات الحقيقية المثبتة وحالة كل متابعة؛ لا تفترض توقيعاً غير موجود.')+'</footer>';
 return '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>'+title+'</title><style>@page{size:A4 landscape;margin:9mm 10mm;@bottom-center{content:"صفحة " counter(page) " من " counter(pages);font:9pt "Noto Naskh Arabic";color:#52746a}}html{direction:rtl;font:10pt/1.2 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}body{margin:0}.sheet{break-after:page}.sheet:last-child{break-after:auto}.ministry{display:table;table-layout:fixed;width:100%;padding-bottom:1mm;border-bottom:1.3pt solid #168574}.ministry>div{display:table-cell;width:33.333%;vertical-align:middle;font-size:8.5pt;line-height:1.25}.ministry .logo{text-align:center}.logo img{width:29mm;height:auto}.meta{text-align:left}h1{font-size:17pt;color:#185c4d;text-align:center;margin:1mm 0}.state{text-align:center;font-size:9pt;color:#52746a;margin:0 0 1mm}.teacher{margin:0 0 1mm;font-weight:bold}bdi{direction:ltr;unicode-bidi:isolate}table{border-collapse:collapse;table-layout:fixed;width:100%;margin:0}thead{display:table-header-group}thead th{font-weight:bold;background:#e3f1eb;color:#173e34;font-size:9pt}th,td{border:.7pt solid #93b5aa;padding:.75mm;vertical-align:middle;text-align:center;overflow-wrap:anywhere}tr{break-inside:avoid}tbody td{height:12mm}td.note{white-space:pre-wrap;text-align:right;font-size:8.8pt;line-height:1.2}.blank-row td{height:12mm}.check{display:inline-block;width:11pt;height:11pt;border:.7pt solid #547e73;font:9pt "DejaVu Sans";color:#185c4d;line-height:10pt;text-align:center}.teacher-sign{position:relative}.teacher-sign.witnessed .ink{padding-right:5mm}.teacher-sign .witness{position:absolute;top:.25mm;right:.5mm;font-size:5.8pt;background:white}.teacher-sign small{display:block;font-size:6.5pt;color:#48665d}.ink svg{display:block;width:100%;height:7.6mm;direction:ltr}.pending{font-size:8pt;color:#8c623a}.footer-signs{display:table;width:100%;box-sizing:border-box;table-layout:fixed;margin-top:2mm;break-inside:avoid}.footer-signs>div{display:table-cell;box-sizing:border-box;width:33.33%;text-align:center;border:.7pt solid #a8c8bf;padding:1.5mm;vertical-align:middle}.footer-signs small{display:block;font-size:8pt}.space{font-size:9pt;color:#70877f;padding:3mm 0}.stamp{width:25mm;height:12mm;object-fit:contain}footer{font-size:7pt;border-top:1px solid #aac4b8;margin-top:2mm;padding-top:.8mm;color:#52746a;overflow-wrap:anywhere}small{font-size:8pt}</style>'+groups.map(g=>'<section class="sheet">'+header+'<table>'+colsHtml+'<tbody>'+g.rows.map(row).join('')+empty.repeat(Math.max(0,budget-g.used))+'</tbody></table>'+footerHtml+'</section>').join('')+'</html>';
}
async function render(input){return renderHtml(html(input),{priority:input.preview===false?'official':'normal',schoolStamp:stampResource(input.footer?.cleanDocument?.fields?.stamp)});}
module.exports={html,render};
