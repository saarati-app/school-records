'use strict';
// Only immutable assessment metadata (never student/teacher names, account IDs or UUIDs).
const names={monthly1:'اختبار الفترة الأولى',monthly2:'اختبار الفترة الثانية','final-first':'اختبار نهائي - الدور الأول','final-alternate':'اختبار نهائي - بديل','final-second':'اختبار نهائي - الدور الثاني',diagnostic:'قياس تشخيصي','remedial-pre':'قياس علاجي قبلي','remedial-post':'قياس علاجي بعدي',nafis:'تدريب نواتج نافس',skill:'متابعة مهارية'};
const grades=['','أول','ثاني','ثالث','رابع','خامس','سادس'];
const component=(x,max,fallback)=>Array.from(String(x??'').normalize('NFC').replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu,' ').replace(/\s+/gu,' ').trim().replace(/^[.]+|[.]+$/g,'')).slice(0,max).join('').trim()||fallback;
function filename(meta,request,variant,kind){
 if(!['student-pdf','key-pdf','student-docx','key-docx'].includes(kind))throw Error('Invalid assessment artefact kind');
 const mode=names[request.mode]||'تقييم',term=Number(request.semester)===2?'الفصل الثاني':'الفصل الأول',grade=grades[Number(meta.grade)]||'صف',section=component(meta.section,12,'عام'),subject=component(meta.subject,48,'مادة'),code=component(variant,12,'أ');
 const title=kind.startsWith('key-')?'نموذج الإجابة - '+mode:mode;
 return [title,subject,grade+' '+section,term,'نموذج '+code].join(' - ')+(kind.endsWith('docx')?'.docx':'.pdf');
}
function disposition(kind,name){const docx=kind.endsWith('docx'),fallback=(kind.startsWith('key-')?'assessment-answer':'assessment-student')+(docx?'.docx':'.pdf'),encoded=encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());return (docx?'attachment':'inline')+'; filename="'+fallback+'"; filename*=UTF-8\'\''+encoded;}
module.exports={filename,disposition};
