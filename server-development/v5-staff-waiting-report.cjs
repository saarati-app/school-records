'use strict';
// Printable summaries of canonical assignments; individual sequential documents
// remain the signed authority. These group reports never invent signatures.
const {renderHtml,logo}=require('./accountability-pdf.cjs');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
const weekday=new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'Asia/Riyadh'});
const date=d=>esc(weekday.format(new Date(d+'T12:00:00Z')))+' — <bdi dir="ltr">'+esc(d)+'</bdi> م / '+esc(hijri.format(new Date(d+'T12:00:00Z')));
const title=(daily)=>daily?'سجل توزيع الانتظار اليومي':'سجل حصص الانتظار — العرض العام';
const label=r=>r.calendarConflict?'تعارض تقويمي — للمراجعة':r.documentConflict?'مستند سابق — للمراجعة':r.draft?.approved?'معتمدة':r.draft?'التوقيعات '+r.draft.signed+'/'+r.draft.total:'لم يصدر مستند توقيع';
const tr=cells=>'<tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
// A joint waiting job exists only when every canonical discriminator matches.
function groupAssignments(rows){
 const groups=new Map();
 for(const r of rows){
  const key=JSON.stringify([r.date,r.reference||null,r.original,r.cover,r.period,r.subject,r.start??null,r.end??null,...(!r.reference?[r.grade,r.section]:[])]);
  if(!groups.has(key))groups.set(key,{...r,classes:[]});
  const group=groups.get(key);
  if(!group.classes.some(c=>c.grade===r.grade&&c.section===r.section))group.classes.push(r);
 }
 for(const g of groups.values())g.classes.sort((a,b)=>a.grade-b.grade||String(a.section).localeCompare(String(b.section)));
 return [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.original.localeCompare(b.original)||a.period-b.period||a.classes[0].grade-b.classes[0].grade||String(a.classes[0].section).localeCompare(String(b.classes[0].section)));
}
function waitingHtml({day,from,to,rows,names={},daily=true}){
 const name=id=>esc(names[id]||id);
 const sorted=groupAssignments(rows);
 const cls=c=>esc(c.grade)+' / '+esc(c.section),classLabels=r=>r.classes.map(cls).join(' + ');
 const statuses=r=>r.classes.map(c=>(r.classes.length>1?cls(c)+': ':'')+esc(label(c))).join('<br>');
 const references=r=>r.classes.map(c=>(r.classes.length>1?cls(c)+': ':'')+(c.draft?esc(c.draft.shortRef||c.draft.id):c.previousDocument?esc(c.previousDocument):'—')).join('<br>');
 const summary='<p class="summary">عدد الحصص المسجلة: '+sorted.length+' • المستندات المعتمدة: '+rows.filter(x=>x.draft?.approved&&!x.calendarConflict&&!x.documentConflict).length+' • هذه قائمة متابعة؛ المرجع يشير إلى المستند الفردي الأصلي الموقّع دون تغييره.</p>';
 const pageHeader='<div class="ministry"><div>المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء</div><div class="logo"><img src="'+logo+'" alt="شعار وزارة التعليم"></div><div class="meta">النموذج الوزاري للانتظار<br>متابعة توزيع الحصص</div></div>';
 const head='<h1>'+title(daily)+'</h1><p class="period">'+(daily?date(day):date(from)+' إلى '+date(to))+'</p>'+summary;
 let body='';
 if(daily){
  const grouped=new Map();for(const r of sorted){if(r.date!==day)throw Error('Unexpected waiting day');const key=r.original;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(r);}
  const cards=[...grouped.entries()].map(([id,lessons])=>{const byPeriod=new Map();for(const r of lessons){if(!byPeriod.has(r.period))byPeriod.set(r.period,[]);byPeriod.get(r.period).push(r);}const lines=[];for(let p=1;p<=7;p++){const slots=byPeriod.get(p)||[];if(!slots.length){lines.push(tr([p,'—','—','—','—','—']));continue;}for(const r of slots)lines.push(tr([p,classLabels(r),esc(r.subject),name(r.cover),statuses(r),references(r)]));}
   return '<div class="card"><div class="card-head">المعلم الغائب: '+name(id)+'</div><table><colgroup><col style="width:8%"><col style="width:10%"><col style="width:18%"><col style="width:21%"><col style="width:18%"><col style="width:25%"></colgroup><thead><tr><th>الحصة</th><th>الفصل</th><th>المادة</th><th>المعلم المنتظر</th><th>حالة التوقيع</th><th>مرجع المستند</th></tr></thead><tbody>'+lines.join('')+'</tbody></table></div>';});
  // Max four compact, intact teacher tables per sheet, two columns.
  // For dense teacher schedules, use one teacher per full-width sheet.
  const dense=[...grouped.values()].some(x=>x.length>7||x.some(r=>String(r.subject).length>40||String(names[r.cover]||r.cover).length>50||r.classes.some(c=>String(c.draft?.shortRef||c.draft?.id||c.previousDocument||'').length>45)||r.classes.length>2));
  const chunk=dense?1:4;for(let offset=0;offset<cards.length;offset+=chunk){const group=cards.slice(offset,offset+chunk);body+='<section class="sheet'+(offset?' next':'')+'">'+head;if(dense)body+=group[0];else{body+='<table class="layout"><tbody>';for(let i=0;i<group.length;i+=2)body+='<tr><td>'+group[i]+'</td><td>'+(group[i+1]||'')+'</td></tr>';body+='</tbody></table>';}body+='</section>';}
  if(!cards.length)body=head+'<p>لا توجد حصص انتظار مسجلة لهذا اليوم.</p>';
 }else{
  const lines=sorted.map(r=>tr([date(r.date),esc(r.period),name(r.original),classLabels(r),esc(r.subject),name(r.cover),statuses(r),references(r)]));
  body=head+'<table class="general"><colgroup><col style="width:15%"><col style="width:6%"><col style="width:14%"><col style="width:9%"><col style="width:12%"><col style="width:15%"><col style="width:13%"><col style="width:16%"></colgroup><thead><tr><th>التاريخ / اليوم</th><th>الحصة</th><th>المعلم الغائب</th><th>الفصل</th><th>المادة</th><th>المعلم المنتظر</th><th>حالة التوقيع</th><th>مرجع المستند</th></tr></thead><tbody>'+(lines.join('')||'<tr><td colspan="8">لا توجد حصص انتظار في الفترة.</td></tr>')+'</tbody></table>';
 }
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{size:A4 landscape;margin:31mm 10mm 12mm;@bottom-center{content:"سجل الانتظار — صفحة " counter(page);font:9pt "Noto Naskh Arabic";color:#42665b}}html{direction:rtl;color:#173d34;font:11pt/1.25 "Noto Naskh Arabic","DejaVu Sans",sans-serif}body{margin:0}.ministry{position:fixed;top:-25mm;right:0;left:0;width:100%;display:table;border-bottom:1pt solid #8ab5a7;padding-bottom:2mm}.ministry>div{display:table-cell;width:33.333%;vertical-align:middle;font-size:10pt;line-height:1.4}.ministry .logo{text-align:center}.ministry img{width:33mm;height:auto}.ministry .meta{text-align:left}h1{font-size:22pt;text-align:center;margin:1mm 0;color:#185c4d}.period{text-align:center;margin:0 0 1mm}.summary{margin:1mm 0 3mm;text-align:center;font-size:9.5pt}table{border-collapse:collapse;table-layout:fixed;width:100%}thead{display:table-header-group}th,td{border:.55pt solid #a7c7bb;padding:1.5mm 1mm;text-align:center;vertical-align:middle;overflow-wrap:anywhere}th{background:#e5f2ee;font-weight:bold}tbody tr:nth-child(even){background:#f1f6f4}tr{break-inside:avoid}.card{border:.7pt solid #87ac9f;break-inside:avoid;margin:0 0 2mm}.card-head{padding:1mm 2mm;font-size:11pt;font-weight:bold;color:#1b6352;background:#dbece5}.card table{font-size:9pt;line-height:1.1}.card table th,.card table td{padding:.95mm .5mm}.layout,.layout>tbody>tr>td{border:0;padding:0 1mm;vertical-align:top;background:white}.layout>tbody>tr>td{width:50%}.layout>tbody>tr{break-inside:avoid}.general{font-size:9.5pt;line-height:1.15}.general th,.general td{padding:.85mm .7mm}.next{break-before:page;page-break-before:always}</style><body>'+pageHeader+body+'</body></html>';
}
const renderWaiting=data=>{const html=waitingHtml(data);if(Buffer.byteLength(html)>950000)throw Object.assign(Error('الفترة كبيرة للتصدير؛ اختر فترة أصغر دون حذف الحصص.'),{status:413});return renderHtml(html);};
module.exports={renderWaiting,waitingHtml,groupAssignments};
