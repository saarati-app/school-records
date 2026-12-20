'use strict';
const ExcelJS=require('exceljs');
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fmt=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric'});
const day=d=>fmt.format(new Date(d+'T12:00:00Z'));
const eventLabels={absence:'غياب',late:'تأخر','early-leave':'انصراف مبكر',accountability:'قيد مساءلة'};
function sheet(book,title,cols){
 const s=book.addWorksheet(title,{views:[{rightToLeft:true,state:'frozen',ySplit:2}]});
 s.columns=cols.map(([,width])=>({width}));
 s.mergeCells(1,1,1,cols.length);
 s.getCell('A1').value='سجلاتي المدرسية V5 | '+title;
 s.getCell('A1').font={bold:true,size:15,color:{argb:'FF174C43'}};
 const header=s.addRow(cols.map(([name])=>name));
 header.height=25;header.font={bold:true,color:{argb:'FFFFFFFF'}};
 header.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF176C49'}};
 s.autoFilter={from:{row:2,column:1},to:{row:2,column:cols.length}};
 return s;
}
async function build({entries,teacher,from,to}){
 const book=new ExcelJS.Workbook();
 const known=new Map();
 function alias(id){
  if(!id)return '—';
  if(!/^[0-9٠-٩۰-۹]{10}$/u.test(id.replace(/[_\s-]/gu,'')))return id;
  if(!known.has(id))known.set(id,'حساب محجوب '+(known.size+1));
  return known.get(id);
 }
 const events=sheet(book,'وقائع المعلم',[['حساب المعلم',26],['الواقعة',21],['من ميلادي',17],['من هجري',24],['إلى ميلادي',17],['إلى هجري',24],['المساءلة المركزية',40],['مراجعة التقويم',32]]);
 for(const e of entries.events){
  const signing=e.draft?.approved?'معتمدة':e.draft?'توقيع '+e.draft.signed+' / '+e.draft.total:'—';
  events.addRow([alias(teacher),eventLabels[e.kind]||'واقعة',e.from,day(e.from),e.to,day(e.to),signing,e.calendarConflict?'تعارض مع قرار التقويم؛ للمراجعة':'—']);
 }
 const cover=sheet(book,'حصص الانتظار',[['ميلادي',17],['هجري',24],['الحصة',14],['الصف',14],['الشعبة',14],['المادة',24],['المعلم الأصلي',26],['المعلم البديل',26],['مراجعة التقويم',32]]);
 for(const w of entries.waiting)cover.addRow([w.date,day(w.date),w.period,w.grade??null,w.section??null,w.subject??'',alias(w.original),alias(w.cover),w.calendarConflict?'تعارض مع قرار التقويم؛ للمراجعة':'—']);
 const meta=sheet(book,'حدود السجل',[['البند',38],['القيمة',94]]);
 for(const row of [['حساب المعلم',alias(teacher)],['بداية الفترة',from],['نهاية الفترة',to],
  ['عدد الوقائع المسجلة',entries.events.length],['عدد مجموعات حصص الانتظار',entries.waiting.length],
  ['حدود الاستخدام','يعرض السجل المركزي للفترة فقط؛ غياب الواقعة لا يثبت حضورًا. يحتفظ النظام بالملاحظات والنصوص والتوقيعات خارج هذا الملف.'],
  ['المساءلات','حالة المساءلة مأخوذة من محرك التوقيع التتابعي المركزي؛ يُنزّل PDF المعتمد منفصلاً من السجل.']])meta.addRow(row);
 return {name:'staff-ledger-'+from+'-to-'+to+'.xlsx',bytes:Buffer.from(await book.xlsx.writeBuffer()),mime:MIME};
}
module.exports={build};
