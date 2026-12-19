'use strict';
const ExcelJS=require('exceljs');
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const rtl={views:[{rightToLeft:true,state:'frozen',ySplit:1}]};
function sheet(book,name,widths,header){
 const ws=book.addWorksheet(name,rtl);
 widths.forEach((width,i)=>ws.getColumn(i+1).width=width);
 const title=ws.addRow(header);title.font={bold:true,color:{argb:'FFFFFFFF'}};
 title.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF176C49'}};
 return ws;
}
async function absenceReport(preview,combined=false){
 const book=new ExcelJS.Workbook();
 const absence=sheet(book,'الغياب المؤكد فقط',[29,18,19,19,27],['حساب المعلم','اليوم','الميلادي','الهجري','حالة التسجيل']);
 const picked=preview.items.filter(x=>x.status==='absence'&&x.pending.length===0&&x.decisions.length>0&&['candidate','existing-ledger'].includes(x.state));
 // Legacy usernames may be national-identity-shaped. Report-local labels retain
 // grouping without exporting any of those digits.
 const masked=new Map();
 function label(id){
  if(!/^[0-9٠-٩۰-۹]{10}$/u.test(id.replace(/[_\s-]/gu,'')))return id;
  if(!masked.has(id))masked.set(id,'حساب محجوب '+(masked.size+1));
  return masked.get(id);
 }
 const weekdays=new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'Asia/Riyadh'});
 for(const x of picked)absence.addRow([label(x.teacher),weekdays.format(new Date(x.day+'T12:00:00Z')),x.day,x.hijri,x.state==='existing-ledger'?'موجود في سجل الغياب':'مؤكد بالمراجعة؛ لم يُرحّل']);
 absence.autoFilter={from:'A1',to:'E'+Math.max(2,absence.rowCount)};
 const totals=new Map();
 function group(id){
  if(!totals.has(id))totals.set(id,{registered:0,pendingTransfer:0,annual:0,assignment:0});
  return totals.get(id);
 }
 for(const x of picked)group(x.teacher)[x.state==='existing-ledger'?'registered':'pendingTransfer']++;
 if(combined)for(const x of preview.assignments)group(x.teacher)[x.status==='annual'?'annual':'assignment']++;
 const rollup=sheet(book,'ملخص المعلمين',combined?[29,22,24,22,18,18]:[29,22,24,22],
  ['حساب المعلم','غياب في السجل','غياب لم يُرحّل','مجموع الغياب',...(combined?['إجازة سنوية','مهمة عمل']:[])]);
 for(const [id,x] of totals)rollup.addRow([label(id),x.registered,x.pendingTransfer,x.registered+x.pendingTransfer,...(combined?[x.annual,x.assignment]:[])]);

 if(combined){
  const assignments=sheet(book,'الإجازة السنوية والمهام',[29,18,19,19,24],['حساب المعلم','اليوم','الميلادي','الهجري','التصنيف']);
  for(const x of preview.assignments)assignments.addRow([label(x.teacher),weekdays.format(new Date(x.day+'T12:00:00Z')),x.day,x.hijri,x.status==='annual'?'إجازة سنوية':'مهمة عمل']);
  const collective=sheet(book,'الغياب الجماعي',[19,19,23,22,23],['الميلادي','الهجري','المعلمون النشطون','مسجل','لم يُرحّل']);
  const byDay=new Map();
  for(const x of picked){
   if(!byDay.has(x.day))byDay.set(x.day,{hijri:x.hijri,teachers:new Set(),registered:0});
   const data=byDay.get(x.day);
   if(data.teachers.has(x.teacher))continue;
   data.teachers.add(x.teacher);
   if(x.state==='existing-ledger')data.registered++;
  }
  for(const [day,x] of [...byDay].sort(([a],[b])=>a.localeCompare(b))){
   const size=preview.rosterByDay.get(day);
   if(size>=2&&size===x.teachers.size)collective.addRow([day,x.hijri,size,x.registered,size-x.registered]);
  }
  const arrivals=sheet(book,'دخول 08-30 إلى 09-30',[29,19,19,17],['حساب المعلم','الميلادي','الهجري','وقت الدخول']);
  for(const x of preview.arrivals)arrivals.addRow([label(x.teacher),x.day,x.hijri,x.arrival]);
  const calendar=sheet(book,'الإجازات الرسمية',[19,19,19,25],['اليوم','الميلادي','الهجري','نطاق التقويم']);
  for(const x of preview.calendars)calendar.addRow([x.weekday,x.day,x.hijri,x.scope==='all'?'المعلمون والطلاب':'المعلمون']);
 }
 const meta=sheet(book,'حدود التقرير',[38,93],['البند','القيمة']);
 for(const row of [
  ['بداية الفترة (ميلادي)',preview.from],['نهاية الفترة (ميلادي)',preview.to],
  ['عدد أيام الغياب المدرجة',picked.length],
  ['نطاق التقرير','الغياب المؤكد بالمراجعة فقط؛ لا يتضمن الحالات المعلقة أو التعارضات أو المستثنيات. تُستبدل أسماء الحسابات الشبيهة بأرقام الهوية برموز داخل الملف.'],
  ...(combined?[['الفصل بين الأوراق','الإجازات والمهام لا تدخل في عدد الغياب، والإجازة الرسمية على مستوى التقويم لا تُكرر لكل معلم.'],['شرط الغياب الجماعي','تُدرج الأيام التي ثبت فيها غياب كل معلم في القائمة النشطة؛ لا يُحتسب اليوم إذا كانت بيانات أحدهم معلقة أو غير متوفرة. ليست قائمة حضور تاريخية.'],['نافذة الدخول','08:30–09:30 شاملًا للحدين؛ وقت دخول موثق من الأوراق المراجعة فقط، دون المتعارض أو المعلق.']]:[]),
  ['حدود الاستخدام','معاينة غير مكتملة؛ عدم وجود صف لا يعني حضورًا مؤكدًا. لا يتم ترحيل أو اعتماد أي سجل من هذا التقرير.']
 ])meta.addRow(row);
 return {bytes:Buffer.from(await book.xlsx.writeBuffer()),name:(combined?'attendance-actions-':'absence-only-')+preview.from+'-to-'+preview.to+'.xlsx',mime:MIME};
}
module.exports={absenceReport,MIME};
