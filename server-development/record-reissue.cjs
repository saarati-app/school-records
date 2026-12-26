'use strict';
// Reissue in the existing central record transaction. Never modify ledger dates,
// names, waiting assignments, source PDFs, roster/slots or historical approvals.
const {createHash}=require('node:crypto'),{inventory,SNAPSHOT_MAX_BYTES}=require('./legacy-inventory.cjs');
const purpose=require('./v5-meeting-purpose.cjs'),policy=require('./sequential-policy.cjs'),{rawScopeMatches}=require('./raw-semantic-scope.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const clone=x=>JSON.parse(JSON.stringify(x)),sha=x=>createHash('sha256').update(x).digest('hex');
const safe=(v,label,max=2000,required=false)=>{if(typeof v!=='string')fail(400,label);v=v.replace(/\r\n?/g,'\n').trim();if((required&&!v)||[...v].length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(v))fail(400,label);return v;};
const lines=x=>String(x||'').split('|').filter(Boolean).join('\n');
const marker=/(?:^|\n)(?:الملف المتكامل للقرار والتكليف والمهام|محضر الاجتماع العام) — قالب الهوية \d+ SHA256:[a-f0-9]{64}(?:\n|$)/;
function kind(r){
 if(!r||r.cancelled||r.source||r.student||r.paperAttendance||r.appreciation||r.waitingDuty||!Array.isArray(r.slots)||!r.slots.length)return null;
 if(r.accountability?.schema===1&&r.slots.length===2&&r.slots[0].role==='manager'&&r.slots[1].role==='teacher'&&r.slots[1].account===r.accountability.teacher)return 'absence';
 if(purpose.enabled(r))return 'meeting';
 if(/^offline-request-[a-f0-9-]{36}$/i.test(r.id)&&r.slots.length===1&&r.slots[0].role==='teacher')return 'plain';
 return null;
}
function manager(a,r){if(a.role!=='manager'||a.school!==r.school)fail(403,'Manager only');}
async function meetingSource(c,a,r,lock=false){
 const number=(await c.query('SELECT creator,number::text FROM hani_document_numbers WHERE school=$1 AND reference=$2',[a.school,r.id])).rows[0];
 if(number?.creator!==a.id||!r.transactionNumber||String(number.number)!==String(r.transactionNumber))fail(409,'يلزم حساب المدير الذي أنشأ المحضر');
 const stage=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1'+(lock?' FOR UPDATE':' FOR SHARE'),[a.school])).rows[0];
 const match=rawScopeMatches(stage?.payload,a.id,r.id,['meetings'],number.number);
 if(!match||match.row.cancelled2026)fail(409,'لم يطابق المحضر المركزي السجل الأصلي');
 const raw=match.row,d=require('./v5-meeting-identity.cjs').parse(r.body);
 if(!d?.purpose)fail(409,'قالب الاجتماع غير قابل للتعديل');
 await purpose.verifySource(c,a,r);
 const combined=!d.purpose.general,prefix=combined?'ملف متكامل: '+raw.title+'\n':require('./v5-meeting-extensions.cjs').agendaPrefix(raw);
 const fields={agenda:lines(raw.agenda),recommendations:lines(raw.recommendations4991),decisions:lines(raw.decisions)};
 const at=d.decisions.search(marker);
 if(at<0||d.agenda!==prefix+fields.agenda||d.recommendations!==fields.recommendations||d.decisions.slice(0,at)!==fields.decisions)fail(409,'محتوى المحضر الأصلي لا يطابق الطلب، يلزم مراجعته');
 return {stage,raw,d,fields,prefix,suffix:d.decisions.slice(at)};
}
async function view(c,a,r){
 manager(a,r);const type=kind(r);if(!type)fail(409,'هذا النوع يحتاج تصحيحًا مرتبطًا بالمصدر ولا يمكن استبداله هنا');
 const fields=type==='meeting'?(await meetingSource(c,a,r)).fields:type==='absence'?{correctionNote:r.accountability.correctionNote||''}:{body:r.body};
 return {id:r.id,version:r.version,type,fields,approved:!!r.approval,signatures:r.slots.filter(x=>x.ink).length,total:r.slots.length,history:(r.history||[]).map(h=>({version:h.snapshot.version,approved:!!h.snapshot.approval,signatures:h.snapshot.slots.filter(s=>s.ink).length,total:h.snapshot.slots.length,reason:h.reason,at:h.at}))};
}
async function apply(c,a,r,expected,input){
 manager(a,r);if(input.expectedAccount!==a.id)fail(409,'تغير حساب المدير');
 if(typeof input.requestId!=='string'||!/^[-a-f0-9]{36}$/i.test(input.requestId))fail(400,'Invalid request id');
 if(Object.keys(input).some(x=>!['version','expectedAccount','requestId','reason','fields'].includes(x)))fail(400,'Invalid correction');
 const type=kind(r);if(!type)fail(409,'هذا النوع يحتاج تصحيحًا مرتبطًا بالمصدر');
 const reason=safe(input.reason,'اكتب سبب التعديل',500,true),keys=type==='meeting'?['agenda','decisions','recommendations']:type==='absence'?['correctionNote']:['body'];
 if(!input.fields||Object.keys(input.fields).sort().join(',')!==keys.join(','))fail(400,'حقول التعديل غير صحيحة');
 const fields=Object.fromEntries(keys.map(k=>[k,safe(input.fields[k],'النص غير صالح',k==='body'?4000:2000,k==='agenda'||k==='body')]));
 if(type==='meeting'&&Object.values(fields).some(v=>v.includes('|')||/^(?:بداية الاختبارات:|جدول الأعمال:|التوصيات المقترحة:|القرارات المعتمدة:|موعد الاجتماع القادم:|مسار التوقيعات:|الحاضرون:|المقرون بالمهام والمسؤوليات:|الملف المتكامل للقرار والتكليف والمهام|محضر الاجتماع العام)(?:$|[ :])/m.test(v)||marker.test(v)))fail(400,'لا تغيّر علامات القالب والموقعين');
 if(type==='meeting')for(const k of keys)fields[k]=fields[k].split('\n').filter(Boolean).join('\n');
 const hash=sha(JSON.stringify([expected,type,reason,fields]));
 const prior=(r.history||[]).find(h=>h.reissue?.requestId===input.requestId);
 if(prior){if(prior.reissue.hash!==hash)fail(409,'تعارض مع طلب تعديل سابق');return r;}
 if(r.version!==expected)fail(409,'تغير إصدار المستند؛ أعد فتحه');
 if(r.approval){
  if(!policy.verify(r))fail(409,'Approval integrity conflict');
  const archive=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,r.version])).rows[0];
  if(!archive||archive.approval_digest!==r.approval.digest||archive.byte_digest!==sha(archive.pdf))fail(409,'النسخة المعتمدة الأصلية غير متاحة؛ لم يتم التعديل');
 }
 for(const s of r.slots){const q=await c.query('SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role=$3 AND active=true FOR SHARE',[s.account,a.school,s.role]);if(q.rowCount!==1)fail(409,'أحد أصحاب التوقيع الأصلي غير متاح؛ يلزم مراجعته قبل إعادة الإصدار');}
 const n=clone(r),snapshot=clone(r);delete snapshot.history;
 if(type==='absence'){const rows=(await c.query("SELECT event_key FROM hani_staff_ledger WHERE school=$1 AND teacher=$2 AND kind='absence' AND from_day=$3 AND to_day=$4 FOR SHARE",[a.school,r.accountability.teacher,r.accountability.from,r.accountability.to])).rows;if(!rows.some(x=>'absence-'+sha(JSON.stringify([a.school,x.event_key]))===r.id))fail(409,'الواقعة الأصلية غير مطابقة للمساءلة');if(fields.correctionNote===String(r.accountability.correctionNote||''))fail(400,'لم يتغير محتوى المساءلة');n.accountability.correctionNote=fields.correctionNote;delete n.accountability.reply;delete n.accountability.attachments;delete n.accountability.decision;delete n.accountability.classification;delete n.accountability.excuseAccepted;delete n.accountability.finalInk;delete n.accountability.rejectionReason;n.accountability.approvalContract=r.accountability.approvalContract==='classified-signature-v2'?'classified-signature-v2':'classified-signature-v1';}
 if(type==='plain'){if(fields.body===r.body)fail(400,'لم يتغير المحتوى');n.body=fields.body;}
 if(type==='meeting'){
  const m=await meetingSource(c,a,r,true);
  if(keys.every(k=>fields[k]===m.fields[k]))fail(400,'لم يتغير محتوى المحضر');
  const oldBody=r.body;
  n.body=oldBody.replace(/\nجدول الأعمال:\n[\s\S]*?\nالتوصيات المقترحة:\n[\s\S]*?\nالقرارات المعتمدة:\n[\s\S]*?\nموعد الاجتماع القادم:/,()=> '\nجدول الأعمال:\n'+m.prefix+fields.agenda+'\nالتوصيات المقترحة:\n'+fields.recommendations+'\nالقرارات المعتمدة:\n'+fields.decisions+m.suffix+'\nموعد الاجتماع القادم:');
  const d=require('./v5-meeting-identity.cjs').parse(n.body);
  if(!d||d.agenda!==m.prefix+fields.agenda||d.recommendations!==fields.recommendations||d.decisions!==fields.decisions+m.suffix||JSON.stringify(d.purpose.attendance)!==JSON.stringify(m.d.purpose.attendance)||JSON.stringify(d.purpose.duties)!==JSON.stringify(m.d.purpose.duties))fail(409,'لم يحافظ التعديل على القالب والموقعين');
  m.raw.agenda=fields.agenda.split('\n').join('|');m.raw.recommendations4991=fields.recommendations.split('\n').join('|');m.raw.decisions=fields.decisions.split('\n').join('|');
  m.raw.reissued2026={record:r.id,version:r.version+1};
  const manifest=inventory(m.stage.payload),json=JSON.stringify(m.stage.payload);if(Buffer.byteLength(json)>SNAPSHOT_MAX_BYTES)fail(413,'ملف المحضر أكبر من الحد المسموح');
  const changed=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[a.school,json,a.id,m.stage.revision]);
  if(changed.rowCount!==1)fail(409,'تغير المحضر الأصلي');
  await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[a.school,changed.rows[0].revision,json,manifest.sha256,a.id]);
 }
 n.history.push({reason,by:a.id,at:new Date().toISOString(),snapshot,reissue:{requestId:input.requestId,hash}});
 if((await c.query("SELECT to_regclass('public.hani_notification_receipts') IS NOT NULL AS ready")).rows[0].ready)await c.query("UPDATE hani_notification_receipts SET opened_at=NULL,completed_at=NULL,observed_at=now() WHERE school=$1 AND item->>'id'=$2 AND item->>'kind' IN ('signature-request','signature-approval')",[a.school,r.id]);
 n.approval=null;delete n.directorApproval;n.slots=n.slots.map(({id,account,role})=>({id,account,role,ink:null}));n.version++;
 return n;
}
module.exports={kind,view,apply};
