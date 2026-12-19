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
async function absenceReport(preview){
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
 const meta=sheet(book,'حدود التقرير',[38,93],['البند','القيمة']);
 for(const row of [
  ['بداية الفترة (ميلادي)',preview.from],['نهاية الفترة (ميلادي)',preview.to],
  ['عدد أيام الغياب المدرجة',picked.length],
  ['نطاق التقرير','الغياب المؤكد بالمراجعة فقط؛ لا يتضمن الحالات المعلقة أو التعارضات أو المستثنيات. تُستبدل أسماء الحسابات الشبيهة بأرقام الهوية برموز داخل الملف.'],
  ['حدود الاستخدام','معاينة غير مكتملة؛ عدم وجود صف لا يعني حضورًا مؤكدًا. لا يتم ترحيل أو اعتماد أي سجل من هذا التقرير.']
 ])meta.addRow(row);
 return {bytes:Buffer.from(await book.xlsx.writeBuffer()),name:'absence-only-'+preview.from+'-to-'+preview.to+'.xlsx',mime:MIME};
}
module.exports={absenceReport,MIME};
