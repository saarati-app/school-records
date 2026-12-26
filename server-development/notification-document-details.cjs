'use strict';
// Only hydrate already-authorized inbox results. No body, names, reply,
// attachments or document dates go into receipt identity or push delivery.
const catalog=new Map(require('../hani-v6-catalog.json').map(x=>[x.id,x.title]));
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const signature=x=>['signature-request','signature-approval'].includes(x.kind);
const clean=v=>typeof v==='string'?v.replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/(?:[0-9٠-٩۰-۹][\s-]*){10,}/gu,'').trim().slice(0,160):'';
function documentType(r){
 if(r.accountabilitySchema==='1'||r.id.startsWith('absence-'))return 'مساءلة غياب';
 if(r.waitingSchema==='1'||r.id.startsWith('waiting-'))return 'حصة انتظار';
 if(r.paperSchema==='1')return 'تعطل حضوري';
 if(r.cleanKind==='meeting'){if(r.cleanCommittee)return /^فريق/.test(r.cleanCommittee)?'فريق عمل':'لجنة مدرسية';if(r.cleanRoleName)return 'توزيع مهام';if(['18','19','20'].includes(String(r.cleanTemplateId)))return String(r.cleanTemplateId)==='20'?'توزيع مهام':'تشكيل اللجان والفرق';return 'اجتماع مدرسي'}
 return ({assignment:'تكليف معلم',letter:'خطاب رسمي',weekly:'متابعة الأعمال التحريرية','weekly-footer':'السجل التراكمي'})[r.cleanKind]||(r.appreciationSchema==='1'?'شهادة شكر وتقدير':'مستند مدرسي');
}
function purposeForType(type,slot,exact){
 if(exact)return exact;
 if(type==='مساءلة غياب')return 'إفادة الغياب وتوقيع المعلم';
 if(type==='حصة انتظار')return 'توقيع حصة الانتظار';
 if(type==='تعطل حضوري')return slot==='arrival'?'تسجيل وقت الحضور وتوقيعه':slot==='departure'?'تسجيل وقت الانصراف وتوقيعه':'توقيع سجل الحضور';
 if(type==='متابعة الأعمال التحريرية')return 'الاطلاع على سجل المتابعة وتوقيعه';
 if(type==='تكليف معلم')return 'توقيع إقرار استلام التكليف';
 if(slot?.startsWith('attendance-'))return 'حضور الاجتماع';
 if(slot?.startsWith('duty-'))return 'إقرار المهام';
 return 'توقيع المستند';
}
function describe(r){
 const body=r.body||'',lines=body.split('\n'),first=clean(lines[0]),labelDate=lines.slice(1,10).map(x=>x.match(/^(?:التاريخ|تاريخ المتابعة|تاريخ الاجتماع|تاريخ الخطاب):\s*(\d{4}-\d{2}-\d{2})(?:\s|$)/)?.[1]).find(iso);
 let title,day,end;
 if(r.accountabilitySchema==='1'){title='مساءلة غياب';day=r.accountabilityFrom;end=r.accountabilityTo}
 else if(r.paperSchema==='1'){title='تعطل حضوري للمعلم';day=r.paperDate}
 else if(r.waitingSchema==='1'||r.id.startsWith('waiting-')){title='حصص الانتظار';day=r.waitingDate||labelDate}
 else if(r.appreciationSchema==='1'){title='شهادة شكر وتقدير';day=r.appreciationDate||labelDate}
 else {title=catalog.get(r.templateId)||first;day=labelDate;if(r.id.startsWith('absence-')){title='مساءلة غياب';day=body.match(/^من: [^\n]*?(\d{4}-\d{2}-\d{2})/m)?.[1];end=body.match(/^إلى: [^\n]*?(\d{4}-\d{2}-\d{2})/m)?.[1]}}
 if(r.cleanTitle&&iso(r.cleanDate)){title=r.cleanTitle;day=r.cleanDate;}
 return {documentType:documentType(r),...(clean(title)?{documentTitle:clean(title)}:{}),...(iso(day)?{documentDate:day,...(iso(end)&&end>day?{documentEndDate:end}:{})}:{})};
}
// Resolve display names only from the same school's bound staff roster; never expose raw account identifiers.
async function staffNames(c,school){
 const names=new Map(),tables=(await c.query("SELECT to_regclass('public.hani_legacy_stage') IS NOT NULL AND to_regclass('public.hani_staff_account_bindings') IS NOT NULL AS ready")).rows[0]?.ready;
 if(!tables)return names;
 const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[school])).rows[0]?.payload,bound=(await c.query('SELECT account,source_staff_id FROM hani_staff_account_bindings WHERE school=$1',[school])).rows;
 for(const b of bound){const matches=[...(stage?.staff||[]),...(stage?.rawRetiredStaff2026||[]).map(x=>x.profile).filter(Boolean)].filter(x=>String(x.id??'')===b.source_staff_id);if(matches.length===1&&typeof matches[0].name==='string'&&!/[\p{Cc}\p{Cf}]/u.test(matches[0].name)&&!/(?:[0-9٠-٩۰-۹][\s-]*){10,}/u.test(matches[0].name)&&clean(matches[0].name)&&!names.has(b.account))names.set(b.account,clean(matches[0].name));}
 return names;
}
const staffDisplay=(original,cover,names)=>({...(names?.has(original)?{documentOriginalName:names.get(original)}:{}),...(names?.has(cover)?{documentPersonName:names.get(cover)}:{})});
async function hydrate(c,a,items){
 const ids=[...new Set(items.filter(signature).map(x=>x.id))];if(!ids.length)return items;
 const rows=(await c.query(`SELECT id,left(state->>'body',4000) AS body,state->'cleanDocument'->>'kind' AS "cleanKind",state->'cleanDocument'->'fields'->>'committee' AS "cleanCommittee",state->'cleanDocument'->'fields'->>'roleName' AS "cleanRoleName",state->'cleanDocument'->'fields'->>'templateId' AS "cleanTemplateId",state->'cleanDocument'->>'title' AS "cleanTitle",state->'cleanDocument'->>'date' AS "cleanDate",state->'cleanDocument'->'participants' AS "cleanParticipants",state->'accountability'->>'schema' AS "accountabilitySchema",state->'accountability'->>'from' AS "accountabilityFrom",state->'accountability'->>'to' AS "accountabilityTo",state->'paperAttendance'->>'schema' AS "paperSchema",state->'paperAttendance'->>'date' AS "paperDate",COALESCE(state->'waitingDuty'->>'schema',state->'waitingReissue'->>'schema') AS "waitingSchema",COALESCE(state->'waitingDuty'->>'date',state->'waitingReissue'->'waiting'->>'date') AS "waitingDate",COALESCE(state->'waitingDuty'->>'period',state->'waitingReissue'->'waiting'->>'period') AS "waitingPeriod",COALESCE(state->'waitingDuty'->>'grade',state->'waitingReissue'->'waiting'->>'grade') AS "waitingGrade",COALESCE(state->'waitingDuty'->>'section',state->'waitingReissue'->'waiting'->>'section') AS "waitingSection",COALESCE(state->'waitingDuty'->>'subject',state->'waitingReissue'->'waiting'->>'subject') AS "waitingSubject",COALESCE(state->'waitingDuty'->>'original',state->'waitingReissue'->'waiting'->>'original') AS "waitingOriginal",COALESCE(state->'waitingDuty'->>'cover',state->'waitingReissue'->'waiting'->>'cover') AS "waitingCover",state->'accountability'->>'teacherName' AS "accountabilityName",state->'paperAttendance'->>'displayName' AS "paperName",state->'appreciation'->>'schema' AS "appreciationSchema",state->'appreciation'->>'date' AS "appreciationDate",state->'source'->>'templateId' AS "templateId" FROM hani_sign_records r WHERE school=$1 AND id=ANY($2::text[]) AND NOT(state?'cancelled') AND ($4='manager' OR EXISTS(SELECT 1 FROM jsonb_array_elements(r.state->'slots') t WHERE t->>'account'=$3 AND t->>'role'=$4)) AND ($4<>'parent' OR EXISTS(SELECT 1 FROM hani_sign_parent_links l JOIN hani_sign_accounts s ON s.id=l.student AND s.school=l.school AND s.role='student' AND s.active=true WHERE l.school=r.school AND l.parent=$3 AND l.student=r.state->>'student'))`,[a.school,ids,a.id,a.role])).rows;
 const names=rows.some(r=>r.waitingSchema==='1')?await staffNames(c,a.school):new Map();
 const byId=new Map(rows.map(r=>[r.id,{...describe(r),...(clean(r.accountabilityName||r.paperName)?{documentPersonName:clean(r.accountabilityName||r.paperName)}:{}),...(r.waitingSchema==='1'&&/^[1-7]$/.test(r.waitingPeriod||'')&&/^[1-6]$/.test(r.waitingGrade||'')?{documentPeriod:Number(r.waitingPeriod),documentGrade:Number(r.waitingGrade),documentSection:clean(r.waitingSection),documentSubject:clean(r.waitingSubject),...staffDisplay(r.waitingOriginal,r.waitingCover,names)}:{})}]));
 return items.map(x=>{if(!signature(x)||!byId.has(x.id))return x;const details=byId.get(x.id);const p=rows.find(r=>r.id===x.id)?.cleanParticipants?.find(p=>p.slot===x.slot&&(a.role==='manager'||p.account===a.id&&p.role===a.role));const documentPurpose=x.kind==='signature-request'?purposeForType(details.documentType,x.slot,clean(p?.purpose)):clean(p?.purpose);return {...x,...details,...(documentPurpose?{documentPurpose}:{}),...(x.remindedAt&&x.kind==='signature-request'&&details.documentTitle?{documentTitle:'تذكير: '+details.documentTitle}:{})};});
}
function describeRecord(r,names){
 if(r.cleanDocument?.schema===1)return {documentType:documentType({id:r.id,cleanKind:r.cleanDocument.kind,cleanCommittee:r.cleanDocument.fields?.committee,cleanRoleName:r.cleanDocument.fields?.roleName,cleanTemplateId:r.cleanDocument.fields?.templateId}),documentTitle:clean(r.cleanDocument.title),documentDate:r.cleanDocument.date};
 if(r.formalCancellation?.schema===1)return {documentType:'قرار إلغاء رسمي',documentTitle:r.formalCancellation.kind==='waiting'?'قرار إلغاء رسمي لمستند انتظار':'قرار إلغاء رسمي للمساءلة',documentDate:r.formalCancellation.from,documentEndDate:r.formalCancellation.to};
 if(r.waitingReissue?.schema===1){const w=r.waitingReissue.waiting;return {documentType:'حصة انتظار',documentTitle:'إعادة إصدار إقرار حصة انتظار',documentDate:w.date,documentPeriod:w.period,documentGrade:w.grade,documentSection:clean(w.section),documentSubject:clean(w.subject),...staffDisplay(w.original,w.cover,names)};}
 const w=r.waitingDuty,a=r.accountability,p=r.paperAttendance,ap=r.appreciation;
 const mapped=describe({id:r.id,body:String(r.body||''),accountabilitySchema:String(a?.schema||''),accountabilityFrom:a?.from,accountabilityTo:a?.to,paperSchema:String(p?.schema||''),paperDate:p?.date,waitingSchema:String(w?.schema||''),waitingDate:w?.date,appreciationSchema:String(ap?.schema||''),appreciationDate:ap?.date,templateId:r.source?.templateId});
 const title=mapped.documentTitle;if(clean(a?.teacherName||p?.displayName))mapped.documentPersonName=clean(a?.teacherName||p?.displayName);
 if(!title||/^(?:absence|waiting|record|teacher|v5-|[a-f0-9]{16,})/i.test(title))mapped.documentTitle='مستند للتوقيع';
 if(w?.schema===1&&Number.isInteger(w.period)&&Number.isInteger(w.grade)){
  mapped.documentPeriod=w.period;mapped.documentGrade=w.grade;mapped.documentSection=clean(w.section);mapped.documentSubject=clean(w.subject);Object.assign(mapped,staffDisplay(w.original,w.cover,names));
 }
 return mapped;
}
function describePurpose(r,slot){return purposeForType(describeRecord(r).documentType,slot?.id,clean(r.cleanDocument?.participants?.find(p=>p.slot===slot?.id&&p.account===slot?.account)?.purpose));}
module.exports={hydrate,describe,describeRecord,describePurpose,staffNames};
