'use strict';
// Only hydrate already-authorized inbox results. No body, names, reply,
// attachments or document dates go into receipt identity or push delivery.
const catalog=new Map(require('../hani-v6-catalog.json').map(x=>[x.id,x.title]));
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const signature=x=>['signature-request','signature-approval'].includes(x.kind);
const clean=v=>typeof v==='string'?v.replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/(?:[0-9٠-٩۰-۹][\s-]*){10,}/gu,'').trim().slice(0,160):'';
function describe(r){
 const body=r.body||'',lines=body.split('\n'),first=clean(lines[0]),labelDate=lines.slice(1,10).map(x=>x.match(/^(?:التاريخ|تاريخ المتابعة|تاريخ الاجتماع|تاريخ الخطاب):\s*(\d{4}-\d{2}-\d{2})(?:\s|$)/)?.[1]).find(iso);
 let title,day,end;
 if(r.accountabilitySchema==='1'){title='مساءلة غياب';day=r.accountabilityFrom;end=r.accountabilityTo}
 else if(r.paperSchema==='1'){title='تعطل حضوري للمعلم';day=r.paperDate}
 else if(r.waitingSchema==='1'||r.id.startsWith('waiting-')){title='حصص الانتظار';day=r.waitingDate||labelDate}
 else if(r.appreciationSchema==='1'){title='شهادة شكر وتقدير';day=r.appreciationDate||labelDate}
 else {title=catalog.get(r.templateId)||first;day=labelDate;if(r.id.startsWith('absence-')){title='مساءلة غياب';day=body.match(/^من: [^\n]*?(\d{4}-\d{2}-\d{2})/m)?.[1];end=body.match(/^إلى: [^\n]*?(\d{4}-\d{2}-\d{2})/m)?.[1]}}
 if(r.cleanTitle&&iso(r.cleanDate)){title=r.cleanTitle;day=r.cleanDate;}
 return {...(clean(title)?{documentTitle:clean(title)}:{}),...(iso(day)?{documentDate:day,...(iso(end)&&end>day?{documentEndDate:end}:{})}:{})};
}
async function hydrate(c,a,items){
 const ids=[...new Set(items.filter(signature).map(x=>x.id))];if(!ids.length)return items;
 const rows=(await c.query(`SELECT id,left(state->>'body',4000) AS body,state->'cleanDocument'->>'title' AS "cleanTitle",state->'cleanDocument'->>'date' AS "cleanDate",state->'cleanDocument'->'participants' AS "cleanParticipants",state->'accountability'->>'schema' AS "accountabilitySchema",state->'accountability'->>'from' AS "accountabilityFrom",state->'accountability'->>'to' AS "accountabilityTo",state->'paperAttendance'->>'schema' AS "paperSchema",state->'paperAttendance'->>'date' AS "paperDate",COALESCE(state->'waitingDuty'->>'schema',state->'waitingReissue'->>'schema') AS "waitingSchema",COALESCE(state->'waitingDuty'->>'date',state->'waitingReissue'->'waiting'->>'date') AS "waitingDate",COALESCE(state->'waitingDuty'->>'period',state->'waitingReissue'->'waiting'->>'period') AS "waitingPeriod",COALESCE(state->'waitingDuty'->>'grade',state->'waitingReissue'->'waiting'->>'grade') AS "waitingGrade",COALESCE(state->'waitingDuty'->>'section',state->'waitingReissue'->'waiting'->>'section') AS "waitingSection",COALESCE(state->'waitingDuty'->>'subject',state->'waitingReissue'->'waiting'->>'subject') AS "waitingSubject",state->'appreciation'->>'schema' AS "appreciationSchema",state->'appreciation'->>'date' AS "appreciationDate",state->'source'->>'templateId' AS "templateId" FROM hani_sign_records r WHERE school=$1 AND id=ANY($2::text[]) AND NOT(state?'cancelled') AND ($4='manager' OR EXISTS(SELECT 1 FROM jsonb_array_elements(r.state->'slots') t WHERE t->>'account'=$3 AND t->>'role'=$4)) AND ($4<>'parent' OR EXISTS(SELECT 1 FROM hani_sign_parent_links l JOIN hani_sign_accounts s ON s.id=l.student AND s.school=l.school AND s.role='student' AND s.active=true WHERE l.school=r.school AND l.parent=$3 AND l.student=r.state->>'student'))`,[a.school,ids,a.id,a.role])).rows;
 const byId=new Map(rows.map(r=>[r.id,{...describe(r),...(r.waitingSchema==='1'&&/^[1-7]$/.test(r.waitingPeriod||'')&&/^[1-6]$/.test(r.waitingGrade||'')?{documentPeriod:Number(r.waitingPeriod),documentGrade:Number(r.waitingGrade),documentSection:clean(r.waitingSection),documentSubject:clean(r.waitingSubject)}:{})}]));
 return items.map(x=>{if(!signature(x)||!byId.has(x.id))return x;const details=byId.get(x.id);const p=rows.find(r=>r.id===x.id)?.cleanParticipants?.find(p=>p.slot===x.slot&&(a.role==='manager'||p.account===a.id&&p.role===a.role));const documentPurpose=clean(p?.purpose);return {...x,...details,...(documentPurpose?{documentPurpose}:{}),...(x.remindedAt&&x.kind==='signature-request'&&details.documentTitle?{documentTitle:'تذكير: '+details.documentTitle}:{})};});
}
function describeRecord(r){
 if(r.cleanDocument?.schema===1)return {documentTitle:clean(r.cleanDocument.title),documentDate:r.cleanDocument.date};
 if(r.formalCancellation?.schema===1)return {documentTitle:r.formalCancellation.kind==='waiting'?'قرار إلغاء رسمي لمستند انتظار':'قرار إلغاء رسمي للمساءلة',documentDate:r.formalCancellation.from,documentEndDate:r.formalCancellation.to};
 if(r.waitingReissue?.schema===1){const w=r.waitingReissue.waiting;return {documentTitle:'إعادة إصدار إقرار حصة انتظار',documentDate:w.date,documentPeriod:w.period,documentGrade:w.grade,documentSection:clean(w.section),documentSubject:clean(w.subject)};}
 const w=r.waitingDuty,a=r.accountability,p=r.paperAttendance,ap=r.appreciation;
 const mapped=describe({id:r.id,body:String(r.body||''),accountabilitySchema:String(a?.schema||''),accountabilityFrom:a?.from,accountabilityTo:a?.to,paperSchema:String(p?.schema||''),paperDate:p?.date,waitingSchema:String(w?.schema||''),waitingDate:w?.date,appreciationSchema:String(ap?.schema||''),appreciationDate:ap?.date,templateId:r.source?.templateId});
 const title=mapped.documentTitle;
 if(!title||/^(?:absence|waiting|record|teacher|v5-|[a-f0-9]{16,})/i.test(title))mapped.documentTitle='مستند للتوقيع';
 if(w?.schema===1&&Number.isInteger(w.period)&&Number.isInteger(w.grade)){
  mapped.documentPeriod=w.period;mapped.documentGrade=w.grade;mapped.documentSection=clean(w.section);mapped.documentSubject=clean(w.subject);
 }
 return mapped;
}
module.exports={hydrate,describe,describeRecord};
