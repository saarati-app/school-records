'use strict';
const {headerText}=require('./school-header-layout.cjs');
// Printable summaries of canonical assignments; individual sequential documents
// remain the signed authority. These group reports never invent signatures.
const {renderHtml,logo}=require('./accountability-pdf.cjs');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
const weekday=new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'Asia/Riyadh'});
const date=d=>esc(weekday.format(new Date(d+'T12:00:00Z')))+' — <bdi dir="ltr">'+esc(d)+'</bdi> م / '+esc(hijri.format(new Date(d+'T12:00:00Z')));
const title=(daily)=>daily?'سجل توزيع الانتظار اليومي':'سجل حصص الانتظار — العرض العام';
const label=r=>r.calendarConflict?'تعارض تقويمي — للمراجعة':r.documentConflict?'مستند سابق — للمراجعة':r.documentCancelled?'أُلغي المستند رسميًا — الإسناد محفوظ':r.replacement&&r.draft?.approved?'إقرار معاد الإصدار — مكتمل':r.replacement&&r.draft?'إقرار معاد الإصدار — بانتظار التوقيع':r.draft?.approved?(r.draft.signatureOnly?'مكتملة بالتوقيع':'معتمدة'):r.draft?'التوقيعات '+r.draft.signed+'/'+r.draft.total:'لم يصدر مستند توقيع';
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
// Display compact, authentic suffixes rather than wrapping opaque 72-character
// signing IDs across dozens of cells. Expand a suffix on any collision in the
// same report; never shorten an ordinary transaction number.
function compactReferences(values,max=30){
 const all=[...new Set(values.filter(v=>typeof v==='string'&&v))],result=new Map();
 for(const value of all){
  if(value.length<=max){result.set(value,value);continue;}
  let n=12;while(n<value.length&&all.some(other=>other!==value&&other.endsWith(value.slice(-n))))n++;
  result.set(value,n<value.length?'…'+value.slice(-n):value);
 }
 return result;
}
// Formal derived archive: one date, one intact table per absent teacher.  The
// signatures are the actual verified source vectors passed by grouped(), never
// a generated mark.  No duplicate source pages, references or technical totals.
function compactDense(grouped,names,proofsById){return [...grouped.values()].some(lessons=>lessons.length>7||lessons.some(r=>String(r.subject).length>32||String(names[r.cover]||'').length>45||r.classes.length>2||r.classes.some(c=>proofsById.get(c.draft?.id)?.slots?.[1]?.ink)));}
function compactSheetCount({rows,names={},proofsById=new Map(),forceSingle=false}){const groups=new Map();for(const r of groupAssignments(rows)){if(!groups.has(r.original))groups.set(r.original,[]);groups.get(r.original).push(r);}return Math.max(1,Math.ceil(groups.size/(forceSingle||compactDense(groups,names,proofsById)?1:2)));}
function compactDayHtml({schoolName='',gradeOnly=false,day,rows,names={},proofsById=new Map(),directorProofs=new Map(),forceSingle=false}){
 const name=id=>esc(names[id]||'المعلم غير محدد الاسم');
 const grouped=new Map();
 for(const r of groupAssignments(rows)){if(r.date!==day)throw Error('Unexpected waiting day');if(!grouped.has(r.original))grouped.set(r.original,[]);grouped.get(r.original).push(r);}
 const ink=s=>s?.ink?require('./accountability-pdf.cjs').vectors(s):'';
 const labelFor=c=>c.documentCancelled?'المستند ملغى — الإسناد محفوظ':c.calendarConflict||c.documentConflict?'للمراجعة':c.draft?.approved?'تم التوقيع':c.draft?'بانتظار التوقيع':'لم يصدر التوقيع';
 const cards=[...grouped].map(([id,lessons])=>{
  const lines=lessons.map(r=>{
   const proofs=new Map();
   for(const c of r.classes){const key=c.draft?.id||JSON.stringify([c.grade,c.section]),p=proofsById.get(c.draft?.id);if(!proofs.has(key))proofs.set(key,{c,p,classes:[]});proofs.get(key).classes.push(c);}
   const cover=[...proofs.values()].map(({c,p,classes})=>'<div class="signature">'+(proofs.size>1?'<small>'+classes.map(x=>esc(x.grade)+(gradeOnly?'':' / '+esc(x.section))).join('، ')+'</small>':'')+(p?.slots[0]?.ink&&!c.documentCancelled?ink(p.slots[0]):'<small>'+esc(labelFor(c))+'</small>')+(p?.slots[1]?.ink&&!c.documentCancelled?'<small>توقيع المدير</small>'+ink(p.slots[1]):'')+'</div>').join('');
   return tr([esc(r.period),r.classes.map(c=>esc(c.grade)+(gradeOnly?'':' / '+esc(c.section))).join('، '),esc(r.subject),name(r.cover),cover]);
  });
  const p=directorProofs.get(id);let director='';
  if(p?.slot?.ink){let who=esc(p.managerName||''),heading='توقيع مدير المدرسة (إصدار المساءلة)';
   if(p.authority){const caption=require('./staff-absence-authority.cjs').signatureCaption(p.authority);who=esc(caption.principal||'')+' <span class="proxy">'+esc(caption.proxy||'')+'</span>';if(!caption.principal)heading='توقيع المكلّف بإصدار المساءلة';}
   director='<div class="director"><div><b>'+heading+'</b><br>'+who+'</div>'+ink(p.slot)+'</div>';
  }
  return '<section class="card"><h2>المعلم الغائب: '+name(id)+'</h2><p>بسبب غياب المعلم الموضح أعلاه في '+date(day)+'، تم تكليفكم بحصص الانتظار الموضحة في الجدول.</p><table><colgroup><col style="width:10%"><col style="width:15%"><col style="width:22%"><col style="width:28%"><col style="width:25%"></colgroup><thead><tr><th>الحصة</th><th>الفصل</th><th>المادة</th><th>المعلم المنتظر</th><th>التوقيع</th></tr></thead><tbody>'+lines.join('')+'</tbody></table>'+director+'</section>';
 });
 // Two compact teacher tables side by side where schedules fit. Longer names
 // or multiple classes are allotted full width. Never intentionally split a
 // teacher's table into two different pages.
 const dense=forceSingle||compactDense(grouped,names,proofsById);
 const chunk=dense?1:2;
 let body='';
 for(let i=0;i<cards.length;i+=chunk){const group=cards.slice(i,i+chunk);body+='<div class="sheet'+(i?' next':'')+'"><h1>سجل حصص الانتظار</h1><p class="date">'+date(day)+'</p>'+(group.length===1?group[0]:'<table class="layout"><tr><td>'+group[0]+'</td><td>'+group[1]+'</td></tr></table>')+'</div>';}
 if(!body)body='<h1>سجل حصص الانتظار</h1><p class="date">'+date(day)+'</p><p>لا توجد حصص انتظار مسجلة لهذا اليوم.</p>';
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{size:A4 landscape;margin:32mm 10mm 11mm}html{direction:rtl;color:#173d34;font:11pt/1.25 "Noto Naskh Arabic","DejaVu Sans",sans-serif}body{margin:0}.ministry{position:fixed;top:-26mm;right:0;left:0;width:100%;display:table;border-bottom:1pt solid #8ab5a7;padding-bottom:2mm}.ministry>div{display:table-cell;width:33.33%;vertical-align:middle;font-size:10pt;line-height:1.35}.ministry .logo{text-align:center}.ministry img{width:33mm;height:auto}h1{font-size:21pt;margin:0 0 1mm;color:#185c4d;text-align:center}.date{text-align:center;margin:0 0 3mm}.card{border:.7pt solid #87ac9f;break-inside:avoid;page-break-inside:avoid;margin:0;padding:1.5mm}.card h2{font-size:12pt;color:#1b6352;background:#dbece5;padding:1mm 2mm;margin:0}.card p{font-size:10pt;margin:1mm 0 2mm}table{width:100%;table-layout:fixed;border-collapse:collapse}th,td{border:.55pt solid #a7c7bb;text-align:center;padding:1mm;font-size:9pt;line-height:1.1;overflow-wrap:anywhere;vertical-align:middle}th{background:#e5f2ee}tr{break-inside:avoid}.signature small{font-size:8pt;display:block}.signature svg{width:21mm;height:7mm;display:block;margin:auto;direction:ltr}.director{display:table;width:100%;margin:2mm 0 0;border-top:.6pt solid #a7c7bb;font-size:10pt;break-inside:avoid}.director>div{display:table-cell;vertical-align:middle}.director svg{display:table-cell;width:31mm;height:11mm;direction:ltr}.proxy{color:#194da6}.layout{width:100%;border:0;table-layout:fixed;border-collapse:collapse}.layout>tbody>tr>td,.layout>tr>td{border:0;padding:0 1mm;vertical-align:top;width:50%;background:white}.next{break-before:page;page-break-before:always}</style><body><header class="ministry">'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(schoolName||'المدرسة')+'')+'<div class="logo"><img src="'+logo+'" alt="شعار وزارة التعليم"></div>'+headerText('')+'</header>'+body+'</body></html>';
}
function waitingHtml({schoolName='',gradeOnly=false,day,from,to,rows,names={},daily=true,blankTemplate=false,proofsById=new Map(),termSummary=false,globalRefs=null,totalAssignments=null,directorProofs=new Map(),compactArchive=false,forceSingle=false}){
 if(compactArchive){if(!daily)throw Error('Compact archive requires one day');return compactDayHtml({schoolName,gradeOnly,day,rows,names,proofsById,directorProofs,forceSingle});}
 if(blankTemplate&&rows.length)throw Error('Blank template cannot include waiting assignments');
 const refs=globalRefs||compactReferences(rows.map(c=>c.draft?.shortRef||c.draft?.id||c.previousDocument));
 const accountRefs=compactReferences(rows.flatMap(r=>[r.original,r.cover]),25);
 const rawName=id=>names[id]||'المعلم غير محدد الاسم';
 const name=id=>esc(rawName(id));
 const rawRef=c=>/^(?:[A-Z]{1,5}-)?\d+(?:-\d+)?$/.test(String(c.draft?.shortRef||''))?c.draft.shortRef:'—';
 const sorted=groupAssignments(rows);
 const cls=c=>esc(c.grade)+(gradeOnly?'':' / '+esc(c.section)),classLabels=r=>r.classes.map(c=>'<span class="class-label">'+cls(c)+'</span>').join(' + ');
 const signatures=c=>{if(c.documentCancelled)return '';const proof=proofsById.get(c.draft?.id);if(!proof)return '';return '<div class="proof-inks">'+proof.slots.map((s,i)=>'<div><small>'+(i===0?'المنتظر':'المدير')+'</small>'+(s.ink?require('./accountability-pdf.cjs').vectors(s):'<small>لم يوقع</small>')+'</div>').join('')+'</div>';};
 const statuses=r=>r.classes.map(c=>(r.classes.length>1?cls(c)+': ':'')+esc(label(c))+signatures(c)).join('<br>');
 const referenceSpan=r=>termSummary?'<bdi dir="ltr" class="document-ref">'+esc(r)+'</bdi>':esc(r);
 const references=r=>r.classes.map(c=>{
  const history=termSummary&&c.formalCancellation?'<small>صدر قرار إلغاء رسمي</small>':'';
  const actual='';
  return (r.classes.length>1?cls(c)+': ':'')+referenceSpan(rawRef(c))+actual+history;
 }).join('<br>');
 const summary='<p class="summary">'+(termSummary?'إجمالي حصص الفترة: '+totalAssignments+' • الحصص في هذا الجزء: ':'عدد الحصص المسجلة: ')+sorted.length+' • المستندات المعتمدة: '+rows.filter(x=>x.draft?.approved&&!x.calendarConflict&&!x.documentConflict&&!x.documentCancelled).length+' • هذه قائمة متابعة؛ المرجع يشير إلى المستند الفردي الأصلي الموقّع دون تغييره. '+(termSummary?'المستندات الفردية وقرارات الإلغاء والشواهد محفوظة في ملف اليوم؛ هذا الكشف يعرض التوقيع الحقيقي المحفوظ دون تكرار صفحات الأصول.':'الأصل متاح من رابط الموقع.')+'</p>';
 const pageHeader='<div class="ministry">'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(schoolName||'المدرسة')+'')+'<div class="logo"><img src="'+logo+'" alt="شعار وزارة التعليم"></div>'+headerText('النموذج الوزاري للانتظار<br>متابعة توزيع الحصص','meta')+'</div>';
 const head='<h1>'+title(daily)+'</h1><p class="period">'+(blankTemplate?'النموذج الفارغ — دون إنشاء سجل':daily?date(day):date(from)+' إلى '+date(to))+'</p>'+(blankTemplate?'':summary);
 let body='';
 if(daily){
  const grouped=new Map();for(const r of sorted){if(r.date!==day)throw Error('Unexpected waiting day');const key=r.original;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(r);}
  const cards=[...grouped.entries()].map(([id,lessons])=>{const byPeriod=new Map();for(const r of lessons){if(!byPeriod.has(r.period))byPeriod.set(r.period,[]);byPeriod.get(r.period).push(r);}const lines=[];for(let p=1;p<=7;p++){const slots=byPeriod.get(p)||[];if(!slots.length){lines.push(tr([p,'—','—','—','—','—']));continue;}for(const r of slots)lines.push(tr([p,classLabels(r),esc(r.subject),name(r.cover),statuses(r),references(r)]));}
   return '<div class="card"><div class="card-head">المعلم الغائب: '+name(id)+'</div><table><colgroup><col style="width:8%"><col style="width:10%"><col style="width:18%"><col style="width:21%"><col style="width:18%"><col style="width:25%"></colgroup><thead><tr><th>الحصة</th><th>الفصل</th><th>المادة</th><th>المعلم المنتظر</th><th>حالة التوقيع</th><th>مرجع المستند</th></tr></thead><tbody>'+lines.join('')+'</tbody></table></div>';});
  // Max four compact, intact teacher tables per sheet, two columns.
  // For dense teacher schedules, use one teacher per full-width sheet.
  const dense=[...grouped.values()].some(x=>x.length>7||x.some(r=>String(r.subject).length>40||String(rawName(r.cover)).length>60||r.classes.some(c=>String(rawRef(c)).length>45)||r.classes.length>2));
  const chunk=dense?1:proofsById.size?2:4;for(let offset=0;offset<cards.length;offset+=chunk){const group=cards.slice(offset,offset+chunk);body+='<section class="sheet'+(offset?' next':'')+'">'+head;if(dense)body+=group[0];else{body+='<table class="layout"><tbody>';for(let i=0;i<group.length;i+=2)body+='<tr><td>'+group[i]+'</td><td>'+(group[i+1]||'')+'</td></tr>';body+='</tbody></table>';}body+='</section>';}
  if(!cards.length)body=head+'<p>لا توجد حصص انتظار مسجلة لهذا اليوم.</p>';
 }else{
  const lines=sorted.map(r=>tr([date(r.date),esc(r.period),name(r.original),classLabels(r),esc(r.subject),name(r.cover),statuses(r),references(r)]));
  body=head+'<table class="general"><colgroup><col style="width:15%"><col style="width:6%"><col style="width:14%"><col style="width:9%"><col style="width:12%"><col style="width:15%"><col style="width:13%"><col style="width:16%"></colgroup><thead><tr><th>التاريخ / اليوم</th><th>الحصة</th><th>المعلم الغائب</th><th>الفصل</th><th>المادة</th><th>المعلم المنتظر</th><th>حالة التوقيع</th><th>مرجع المستند</th></tr></thead><tbody>'+(lines.join('')||(blankTemplate?'<tr>'+Array.from({length:8},()=>'<td>—</td>').join('')+'</tr>':'<tr><td colspan="8">لا توجد حصص انتظار في الفترة.</td></tr>'))+'</tbody></table>';
 }
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{size:A4 landscape;margin:31mm 10mm 12mm;@bottom-center{content:"سجل الانتظار — صفحة " counter(page);font:9pt "Noto Naskh Arabic";color:#42665b}}html{direction:rtl;color:#173d34;font:11pt/1.25 "Noto Naskh Arabic","DejaVu Sans",sans-serif}body{margin:0}.ministry{position:fixed;top:-25mm;right:0;left:0;width:100%;display:table;border-bottom:1pt solid #8ab5a7;padding-bottom:2mm}.ministry>div{display:table-cell;width:33.333%;vertical-align:middle;font-size:10pt;line-height:1.4}.ministry .logo{text-align:center}.ministry img{width:33mm;height:auto}h1{font-size:22pt;text-align:center;margin:1mm 0;color:#185c4d}.period{text-align:center;margin:0 0 1mm}.summary{margin:1mm 0 3mm;text-align:center;font-size:9.5pt}table{border-collapse:collapse;table-layout:fixed;width:100%}thead{display:table-header-group}th,td{border:.55pt solid #a7c7bb;padding:1.5mm 1mm;text-align:center;vertical-align:middle;overflow-wrap:anywhere}th{background:#e5f2ee;font-weight:bold}tbody tr:nth-child(even){background:#f1f6f4}tr{break-inside:avoid}.card{border:.7pt solid #87ac9f;break-inside:avoid;margin:0 0 2mm}.card-head{padding:1mm 2mm;font-size:11pt;font-weight:bold;color:#1b6352;background:#dbece5}.class-label{display:inline-block;white-space:nowrap}.card table{font-size:9pt;line-height:1.1}.card table th,.card table td{padding:.95mm .5mm}.layout,.layout>tbody>tr>td{border:0;padding:0 1mm;vertical-align:top;background:white}.layout>tbody>tr>td{width:50%}.layout>tbody>tr{break-inside:avoid}.general{font-size:9.5pt;line-height:1.15}.general th,.general td{padding:.85mm .7mm} .proof-inks{display:block;border-top:.3pt solid #a7c7bb;margin-top:.5mm}.proof-inks>div{display:flex;align-items:center;justify-content:space-between;gap:.3mm;min-height:5mm}.proof-inks small{font-size:6.5pt;white-space:nowrap}.proof-inks svg{display:block;width:17mm;height:6mm;flex-shrink:0;direction:ltr}.document-ref{direction:ltr;unicode-bidi:isolate;display:inline-block;font:8pt/1.1 "Noto Naskh Arabic","DejaVu Sans",sans-serif;overflow-wrap:normal;white-space:nowrap}.history-ref{display:block;margin-top:.7mm;font-size:7pt;overflow-wrap:anywhere}.next{break-before:page;page-break-before:always}</style><body>'+pageHeader+body+'</body></html>';
}
const renderWaiting=data=>{const html=waitingHtml(data);if(Buffer.byteLength(html)>950000)throw Object.assign(Error('الفترة كبيرة للتصدير؛ اختر فترة أصغر دون حذف الحصص.'),{status:413});return renderHtml(html);};
// Batch only complete date sheets; page breaks and fixed identity header stay
// identical to the one-date rendering, with bounded HTML/render work.
async function renderCompactWaiting(dates,{priority='normal',signal=null,cacheBatch=false,fresh=false}={}){
 if(!Array.isArray(dates)||!dates.length||dates.some(x=>x.schoolName!==dates[0].schoolName))throw Error('Invalid dated waiting archive');
 const htmls=dates.map(compactDayHtml),close='</body></html>',where=htmls[0].indexOf('</header>')+9;
 const head=htmls[0].slice(0,where),body=htmls.map((html,i)=>{
  const section=html.slice(html.indexOf('</header>')+9,-close.length);
  return i===0?section:section.replace('class="sheet"','class="sheet next"');
 }).join('');
 const merged=head+body+close;
 if(Buffer.byteLength(merged)>900000)throw Object.assign(Error('الفترة كبيرة للتصدير؛ اختر فترة أصغر دون حذف الحصص.'),{status:413});
 // The identical normal renderer context key is used for a completed
 // background batch, avoiding a second store. Exact HTML includes the
 // currently verified ink/date/header; the caller independently verifies
 // every source archive before construction and the whole source fence
 // before publishing or delivering an aggregate.
 if(cacheBatch&&!fresh&&priority==='background'){const cache=require('./private-pdf-cache.cjs'),key=[merged,null,null],prior=cache.peek(key);if(prior)return prior;const bytes=await renderHtml(merged,{priority,signal});if(!signal?.aborted)cache.remember(key,bytes);return bytes;}
 return renderHtml(merged,{priority,signal,fresh});
}
module.exports={renderWaiting,renderCompactWaiting,compactSheetCount,waitingHtml,groupAssignments,compactReferences};
