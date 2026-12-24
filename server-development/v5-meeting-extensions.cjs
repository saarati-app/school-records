'use strict';
const catalog=[
  {
    "id": "t39",
    "title": "اجتماع مدونة السلوك الوظيفي",
    "category": "الاجتماعات العامة"
  },
  {
    "id": "t40",
    "title": "اجتماع الدليل التنظيمي والإجرائي وصلاحيات مدير المدرسة",
    "category": "الاجتماعات العامة"
  },
  {
    "id": "t41",
    "title": "اجتماع الاختبارات التحريرية - الفترة الأولى",
    "category": "الاجتماعات العامة"
  },
  {
    "id": "t42",
    "title": "اجتماع الاختبارات التحريرية - الفترة الثانية",
    "category": "الاجتماعات العامة"
  }
];
const examTitle=title=>catalog.find(c=>['t41','t42'].includes(c.id)&&c.title===title);
const isExtension=title=>catalog.some(c=>c.title===title);
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
const fail=message=>{throw Object.assign(Error(message),{status:400})};
function validate(row){if(!isExtension(row?.title))return;if(!Number.isInteger(row.period)||row.period<0||row.period>3||!validDate(row.date))fail('حدد الفصل والفترة وتاريخ الاجتماع');const exam=examTitle(row.title);if(!exam)return;if(row.period%2!==(exam.id==='t41'?0:1))fail('الفترة لا تطابق قالب الاختبارات');if(!validDate(row.examStart4998)||Date.parse(row.examStart4998+'T12:00:00Z')-Date.parse(row.date+'T12:00:00Z')<7*86400000)fail('يجب تحديد الاجتماع قبل بداية الاختبارات بأسبوع على الأقل');}
function snapshot(payload){for(const row of [...(Array.isArray(payload?.meetings)?payload.meetings:[]),...(Array.isArray(payload?.adminPlanner2026?.meetings)?payload.adminPlanner2026.meetings:[])])if(!row.cancelled2026)validate(row)}
const agendaPrefix=row=>examTitle(row?.title)?'بداية الاختبارات: '+row.examStart4998+'\n':'';
function verifyRecord(row,record){const title=String(record.body).split('\n')[0];if(!isExtension(title)&&!isExtension(row?.title))return;validate(row);if(title!==row.title||!record.body.includes('\nالتاريخ: '+row.date+'\n')||!record.body.includes('\nالفصل والفترة: '+(row.period<2?'الأول':'الثاني')+' / '+(row.period%2?'الثانية':'الأولى')+'\n')||!record.body.includes('\nجدول الأعمال:\n'+agendaPrefix(row)))fail('مرجع الاجتماع أو فترة الاختبارات غير مطابق');if(examTitle(row.title)&&record.body.split('\n').filter(l=>l.startsWith('بداية الاختبارات: ')).length!==1)fail('تاريخ بداية الاختبارات غير مطابق');}
module.exports={catalog,examTitle,isExtension,validDate,validate,snapshot,agendaPrefix,verifyRecord};
