'use strict';
const {headerText}=require('./school-header-layout.cjs');
const {PDFDocument,PDFName}=require('pdf-lib');
const {renderHtml,logo,vectors}=require('./accountability-pdf.cjs');
const {createHash}=require('node:crypto');
const sha=b=>createHash('sha256').update(b).digest('hex');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const labels={participation:'المشاركة',homework:'الواجب',recitation:'التسميع',lateMinutes:'دقائق التأخر',note:'الملاحظات',learning:'متابعة تعليمية',assessment:'التقييم',comment:'التعليق',test:'الاختبار',instructions:'التعليمات'};
const values={completed:'تم','not-completed':'لم يتم',unrecorded:'لم يرصد','not-applicable':'لا ينطبق',present:'حاضر',absent:'غائب','excused-leave':'مستأذن'};
const statuses={pending:'بانتظار اعتماد المدير',approved:'معتمدة',rejected:'مرفوضة',submitted:'بانتظار مراجعة المدير',internal:'محفوظ داخليًا','parent-notified':'أرسل لولي الأمر',replied:'رد ولي الأمر — بانتظار الاعتماد',forwarded:'معتمدة وأرسلت للمعلم'};
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
function inkHtml(ink){if(!ink)return '<p>لا يوجد توقيع مرسوم في هذه الإفادة.</p>';if(ink.version!==1||!Array.isArray(ink.strokes)||!ink.strokes.length||ink.strokes.length>100||ink.strokes.some(s=>!Number.isFinite(s.width)||s.width<=0||s.width>1||!Array.isArray(s.points)||!s.points.length||s.points.some(p=>p.length!==2||p.some(n=>!Number.isFinite(n)||n<0||n>1)))||ink.strokes.reduce((n,s)=>n+s.points.length,0)>12000)fail(409,'توقيع الإفادة غير صالح للعرض');return vectors({ink,size:1});}
async function renderReview(r,files){
 const title=r.kind==='absence'?'إفادة ولي الأمر عن غياب الطالب':'المتابعة التعليمية وإفادة ولي الأمر';
 const rows=Object.entries(r.fields||{}).filter(([k,v])=>labels[k]&&['string','number'].includes(typeof v)).map(([k,v])=>'<tr><th>'+labels[k]+'</th><td>'+esc(values[v]||v)+'</td></tr>').join('');
 const html='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{margin:0;font:12pt/1.4 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}header{display:table;width:100%;border-bottom:2pt solid #307665}header div{display:table-cell;width:33%;vertical-align:middle;font-size:11pt}header img{width:33mm}h1{text-align:center;color:#1d6253;font-size:20pt;margin:4mm 0 2mm}h2{font-size:14pt;background:#e4f0eb;padding:2mm;margin:3mm 0 1mm;break-after:avoid}table{width:100%;border-collapse:collapse}th,td{border:1px solid #abc6b9;padding:1.5mm;text-align:right}.body{white-space:pre-wrap;overflow-wrap:anywhere;border:1pt solid #abc6b9;padding:2mm}.status{text-align:center;color:#8b2929;font-weight:bold;margin:1mm 0 3mm}ul{margin:1mm 0 2mm}p{margin:2mm 0}svg{break-inside:avoid}li{overflow-wrap:anywhere}svg{width:60mm;height:22mm;direction:ltr}</style><body><header>'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء')+'<div style="text-align:center"><img src="'+logo+'"></div>'+headerText('سجلاتي المدرسية<br>مراجعة الإفادات')+'</header><h1>'+title+'</h1><p class="status">معاينة من البيانات المحفوظة — '+esc(statuses[r.status]||r.status)+'</p><table><tr><th>الطالب</th><td>'+esc(r.studentName||r.student)+'</td></tr><tr><th>اليوم</th><td>'+esc(hijri.format(new Date(r.date+'T12:00:00Z')))+' هـ / <bdi dir="ltr">'+esc(r.date)+'</bdi> م</td></tr>'+(r.period?'<tr><th>الحصة</th><td>'+esc(r.period)+'</td></tr>':'')+rows+'</table><h2>الإفادة المحفوظة</h2><div class="body">'+esc(r.body||'لا توجد إفادة نصية محفوظة')+'</div>'+ (r.decision?'<h2>ملاحظات القرار</h2><div class="body">'+esc(r.decision)+'</div>':'')+'<h2>التوقيع</h2>'+inkHtml(r.signature)+'<h2>المرفقات الأصلية</h2><ul>'+ (files.map(f=>'<li>'+esc(f.name)+'</li>').join('')||'<li>لا توجد مرفقات</li>')+'</ul><p>المعاينة لا تعتمد الإفادة ولا تغير السجل. صفحات المرفقات الأصلية تلي الإفادة.</p></body></html>';
 const pdf=await PDFDocument.load(await renderHtml(html),{updateMetadata:false});
 let total=0;
 for(const [i,f] of files.entries()){
  const b=Buffer.from(f.bytes);total+=b.length;if(!b.length||total>10*1024*1024||files.length>4)fail(413,'المرفقات أكبر من حد المعاينة');if(f.sha256&&sha(b)!==f.sha256)fail(409,'تغيرت بصمة المرفق');
  const ext={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'}[f.mime];if(!ext)fail(409,'المرفق لا يدعم المعاينة المرئية');
  await pdf.attach(b,'evidence-'+(i+1)+'.'+ext,{mimeType:f.mime,description:f.name});
  if(ext==='pdf'){const original=await PDFDocument.load(b,{updateMetadata:false,throwOnInvalidObject:true});if(original.getPageCount()>30)fail(413,'المرفق يتجاوز حد الصفحات');for(const page of await pdf.copyPages(original,original.getPageIndices())){for(const field of ['Annots','AA','A','PresSteps'])page.node.delete(PDFName.of(field));pdf.addPage(page)}}
  else{const img=await(ext==='png'?pdf.embedPng(b):pdf.embedJpg(b));if(img.width>10000||img.height>10000||img.width*img.height>30000000)fail(413,'أبعاد المرفق كبيرة');const page=pdf.addPage(img.width>img.height?[841.89,595.28]:[595.28,841.89]);const d=page.getSize(),scale=Math.min((d.width-40)/img.width,(d.height-40)/img.height),w=img.width*scale,h=img.height*scale;page.drawImage(img,{x:(d.width-w)/2,y:(d.height-h)/2,width:w,height:h});}
 }
 pdf.setTitle(title);return Buffer.from(await pdf.save({useObjectStreams:false}));
}
module.exports={renderReview};
