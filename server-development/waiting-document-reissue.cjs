'use strict';
// Re-issue the acknowledgment DOCUMENT for a formally cancelled waiting duty.
// The original typed waitingDuty is still the sole factual assignment. Never
// create a second waitingDuty or change its reference/student coverage.
const {createHash}=require('node:crypto'),duty=require('./staff-waiting-duty.cjs');
const sha=v=>createHash('sha256').update(v).digest('hex'),fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const prefix='waiting-ack-reissue-',completion='reissued-cover-signature-v1';
const idFor=(school,original,cancel)=>prefix+sha(JSON.stringify([school,original,cancel]));
function shape(r){
 const m=r?.waitingReissue,w=m?.waiting,s=r?.slots?.[0];
 if(m?.schema!==1||m.completion!==completion||!w||r.waitingDuty||r.cancelled||r.id!==idFor(r.school,m.originalRecord,m.formalCancellationRecord)||duty.id(r.school,w)!==m.originalRecord||!Number.isInteger(m.originalVersion)||!Number.isInteger(m.formalCancellationVersion)||!(/^[a-f0-9]{64}$/.test(m.factDigest||''))||r.slots?.length!==1||s?.id!=='cover'||s.account!==w.cover||!['manager','teacher'].includes(s.role)||s.delegation||!r.source||r.source.positions?.length!==1||r.source.positions[0].slot!=='cover'||sha(Buffer.from(r.source.pdf,'base64'))!==m.sourceSha)fail(409,'تعذر التحقق من مستند إقرار الانتظار المعاد إصداره');
 duty.meta(w,m.issuedBy);return m;
}
async function find(c,school,original,cancel){
 const id=idFor(school,original.id,cancel.id),r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[school,id])).rows[0]?.state;if(!r)return null;
 const m=shape(r),formal=require('./formal-absence-cancellation.cjs'),w=duty.row(school,original);
 if(m.originalVersion!==original.version||m.formalCancellationVersion!==cancel.version||!duty.same(w,m.waiting)||m.factDigest!==formal.waitingDigest(w)||!original.source||m.sourceSha!==sha(Buffer.from(original.source.pdf,'base64'))||r.approval&&!require('./sequential-policy.cjs').verify(r))fail(409,'لم يطابق مستند الإقرار الإسناد الأصلي');
 return r;
}
async function issue(c,a,b,{numbering=false,scope=null,boundRoster=false}={}){
 if(a.role!=='manager'||b?.expectedAccount!==a.id)fail(403,'Manager only');
 if(typeof b.record!=='string'||!/^waiting-[a-f0-9]{64}$/.test(b.record)||!Number.isSafeInteger(b.version)||b.version<1)fail(400,'حدد مستند الانتظار الأصلي');
 if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope);
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
 const policy=require('./sequential-policy.cjs'),formal=require('./formal-absence-cancellation.cjs');
 const original=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,b.record])).rows[0]?.state;
 if(!original||original.version!==b.version||!original.approval||!policy.verify(original)||!duty.coverOnly(original)||original.waitingDuty.completion!==duty.COVER_ONLY||original.source?.positions?.length!==1||original.source.positions[0].slot!=='cover')fail(409,'يتطلب إعادة الإصدار مستند انتظار شخصي مطابق بقالب أصلي مؤكد؛ لا يعاد إسناد الحصة');
 const cancelled=await formal.lookup(c,a.school,original,{archive:true});if(!cancelled)fail(409,'لا يوجد قرار إلغاء رسمي لهذا المستند');
 const w=await formal.waitingProof(c,a,original);if(scope)require('./academic-terms.cjs').checkDates(scope,w.date,w.date);
 const preflight={original:original.id,originalVersion:original.version,formalCancellation:formal.publicRef(cancelled),sameAssignment:true,preservesFact:true,preservesOriginal:true};
 const prior=await find(c,a.school,original,cancelled);
 if(prior){if(b.checkOnly===true)return {...preflight,allowed:false,existing:true,replacement:{id:prior.id,version:prior.version}};if(b.confirmed!==true)fail(400,'أكد إعادة إصدار المستند ذاته');return {record:prior,original:original.id,existing:true};}
 const cover=(await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND id=$2 AND active=true AND role IN ('manager','teacher') FOR SHARE",[a.school,w.cover])).rows[0];if(!cover||cover.role!==original.slots[0].role)fail(409,'حساب المنتظر الأصلي غير نشط؛ لا يجوز تغيير الإسناد هنا');
 if(boundRoster&&cover.role==='teacher'){
  const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload,links=(await c.query('SELECT source_staff_id FROM hani_staff_account_bindings WHERE school=$1 AND account=$2',[a.school,w.cover])).rows,source=links.length===1?links[0].source_staff_id:null;
  if(!source||stage?.staff?.filter(x=>String(x.id??'')===source).length!==1||(stage.rawRetiredStaff2026||[]).some(x=>String(x.id)===source))fail(409,'المنتظر الأصلي لم يعد مرتبطًا بسجل المدرسة؛ يلزم تصحيح مستقل');
 }
 if(b.checkOnly===true)return {...preflight,allowed:true,existing:false};
 if(b.confirmed!==true)fail(400,'أكد إعادة إصدار مستند الإقرار بنفس الإسناد');
 const id=idFor(a.school,original.id,cancelled.id),body='إعادة إصدار إقرار حصة انتظار\n'+duty.body(w);
 const source={pdf:original.source.pdf,positions:original.source.positions};
 await require('./sequential-pdf.cjs').validateSource(source);
 const record=policy.create(a,id,body,[{id:'cover',account:cover.id,role:cover.role}],source);
 record.waitingReissue={schema:1,schoolName:(await require('./school-profile-pdf.cjs').profile(c,a)).schoolName,originalNumber:original.transactionNumber||null,cancellationNumber:cancelled.transactionNumber||null,completion,originalRecord:original.id,originalVersion:original.version,formalCancellationRecord:cancelled.id,formalCancellationVersion:cancelled.version,factDigest:formal.waitingDigest(w),waiting:duty.fields(w),sourceSha:sha(Buffer.from(source.pdf,'base64')),issuedBy:a.id,issuedAt:new Date().toISOString()};
 const oversight=require('./supervisor-record-access.cjs');record.supervisorVisibility=oversight.mode(original);if(original.readGrants)record.readGrants=JSON.parse(JSON.stringify(original.readGrants));if(original.supervisorExclusions)record.supervisorExclusions=[...original.supervisorExclusions];
 if(numbering)record.transactionNumber=await require('./document-numbers.cjs').assign(c,a,id);
 shape(record);await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[id,a.school,record.version,JSON.stringify(record)]);
 await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,'create-waiting-document-reissue',record.version]);
 return {record,original:original.id,existing:false};
}
module.exports={prefix,completion,idFor,shape,find,issue};
