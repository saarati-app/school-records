'use strict';
// Candidate, not enabled until the whole document family is integrated and tested.
const authority=require('./school-authority.cjs'), term=require('./academic-terms.cjs');
const proved=new WeakSet();
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
function allows(ctx,a,actions=['issue']){
 return !!ctx&&proved.has(ctx)&&ctx.school===a?.school&&ctx.actorAccount===a?.id&&a.role==='teacher'&&actions.includes(ctx.action);
}
function snapshot(ctx){
 if(!proved.has(ctx))fail(403,'لا توجد صلاحية مؤكدة.');
 return authority.snapshot(ctx);
}
function shape(r){
 const d=r.cleanDocument,p=d.authority,s=r.slots[0],weekly=d.kind==='weekly',footer=d.kind==='weekly-footer';
 if(!authority.validReceipt(p)||!['meeting','letter','assignment','weekly','weekly-footer'].includes(d.kind)||!['acting','responsibility'].includes(p.mode)||p.school!==r.school||p.actorAccount!==d.issuer||p.actorAccount===p.principalAccount||p.principalName!==d.director||p.schoolName!==d.school||p.academicYear!==r.academicScope?.academicYear||p.semester!==r.academicScope?.semester||r.slots.slice(1).some(x=>x.account===p.actorAccount||p.mode==='acting'&&x.account===p.principalAccount))fail(409,'هوية جهة الإصدار لا تطابق السجل.');
 if(weekly){if(s.role!=='teacher'||s.id!=='teacher-1'||s.account!==d.fields.teacher||s.account===p.actorAccount||p.target.module!=='weekly-editorial')fail(409,'هوية متابع الأعمال التحريرية غير مطابقة.');return;}
 if(s.account!==p.actorAccount||s.role!=='teacher'||s.id!=='manager'||footer&&p.target.module!=='weekly-editorial')fail(409,'هوية جهة التوقيع لا تطابق السجل.');
 const f=d.fields;
 if(s.ink||f.stamp||f.authoritySeal){
  const seal=f.authoritySeal&&typeof f.stamp==='string'?{...f.authoritySeal,data:f.stamp.replace(/^data:image\/png;base64,/,'')}:null;
  if(!seal||f.stampRevision!==seal.revision||!require('./approval-stamp.cjs').validAuthoritySeal(r,seal,p))fail(409,'ختم المدرسة لا يطابق جهة الإصدار.');
 }
}
function signatureLabel(p,esc){
 const actor=esc(p.actorRole)+' '+esc(p.actorName);
 return p.mode==='acting'?esc(p.principalName)+'<br><span style="color:#174da4">عنه / '+actor+'</span>':'<span style="color:#174da4">'+actor+'</span>';
}
const roleKeys={
 'مدير المدرسة':'role-principal','وكيل المدرسة':'role-deputy',
 'الوكيل للشؤون التعليمية':'role-academic','الوكيل لشؤون الطلاب':'role-student','الوكيل للشؤون المدرسية':'role-school'
};
function keyForMeeting(fields){
 const id=Number(fields?.templateId),docs=require('./clean-documents.cjs');
 if(!docs.templateIds().includes(id))fail(400,'القالب غير معتمد.');
 if(fields.committee){
  const key=docs.authorityKeys().find(x=>x.kind==='team'&&x.fields.committee===fields.committee&&x.fields.templateId===id);
  if(!key)fail(400,'الفريق غير معتمد.');
  return {kind:'team',key:key.key};
 }
 if(fields.roleName){
  const key=docs.authorityKeys().find(x=>x.kind==='template'&&x.fields.roleName===fields.roleName&&x.fields.templateId===id);
  if(!key)fail(400,'المهمة غير معتمدة.');
  return {kind:'template',key:key.key};
 }
 const key=docs.authorityKeys().find(x=>x.kind==='template'&&x.fields.templateId===id&&!x.fields.roleName);
 if(!key)fail(400,'القالب يتطلب تحديد دور أو فريق.');
 return {kind:'template',key:key.key};
}
function chain(input){
 const module=input?.kind==='meeting'?'meetings':['letter','assignment'].includes(input?.kind)?'letters':null;
 if(!module)fail(403,'هذا المسار غير مفعل للتكليف.');
 const base={kind:'module',module,key:module};
 return [base,module==='meetings'?{...keyForMeeting(input.fields),module}:{kind:'template',module,key:input.kind}];
}
async function checked(c,a,scope,grant,input,action){
 const targets=chain(input),requested=targets.at(-1);
 const ctx=await authority.authorize(c,a,scope,grant,requested,action,{validateTarget:async()=>chain(input).some(x=>x.kind===requested.kind&&x.module===requested.module&&x.key===requested.key)});
 proved.add(ctx);
 if(input.expectedAccount!==a.id||input.authority||input.fields?.stamp||input.fields?.stampData)fail(403,'طلب غير مصرح.');
 if(!Object.hasOwn(input.fields||{},'stampRevision'))fail(400,'اختر ختم المدرسة أو بدون ختم صراحة.');
 term.checkDates(scope,input.fields.date);
 
 return ctx;
}
async function checkedIssue(c,a,scope,grant,input){return checked(c,a,scope,grant,input,'issue');}
async function issue(c,a,scope,grant,input,ink){
 // Caller must hold one PG transaction and derive a from authenticated session.
 const ctx=await checkedIssue(c,a,scope,grant,input);
 const docs=require('./clean-documents.cjs'),policy=require('./sequential-policy.cjs'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
 const id=docs.reference(a,input);
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',['clean-document:'+a.school,id]);
 const prior=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows[0]?.state;
 if(prior){
  if(prior.cancelled||prior.cleanDocument?.authority?.grantId!==ctx.grantId||prior.cleanDocument?.issuer!==a.id||prior.cleanDocument.requestHash!==docs.requestHash(input)||JSON.stringify(prior.slots[0]?.ink)!==JSON.stringify(ink))fail(409,'الطلب مختلف أو ملغى.');
  if(prior.approval&&!policy.verify(prior))fail(409,'تعارض الاعتماد.');
  return prior;
 }
 await term.lockCurrent(c,a,scope,input.fields?.date);await require('./reviewed-calendar.cjs').assertActualSchoolDay(c,a.school,input.fields?.date);
 const n=await require('./document-numbers.cjs').assign(c,a,id,ctx);
 const draft=await docs.build(c,a,input,scope,n,id,ctx);
 const r=policy.sign(a,draft,draft.version,'manager',ink,'remote');
 const q=await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(id) DO NOTHING',[id,a.school,r.version,JSON.stringify(r)]);
 if(q.rowCount!==1)fail(409,'تعارض مرجع المعاملة.');
 await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,'authority-issue',r.version]);
 if(r.approval){
  const bytes=await require('./sequential-pdf.cjs').exportApproved(r);
  await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,r.version,r.approval.digest,sha(bytes),bytes]);
 }
 return r;
}
async function managerCreate(c,a,scope,input){
 const targets=chain(input);
 await authority.managerWrite(c,a,scope,targets,'fill',{validateTargets:async()=>JSON.stringify(chain(input))===JSON.stringify(targets)});
 await authority.managerWrite(c,a,scope,targets,'issue',{validateTargets:async()=>JSON.stringify(chain(input))===JSON.stringify(targets)});
}
function recordChain(r){
 if(!require('./clean-documents.cjs').isClean(r))fail(409,'السجل غير مدعوم.');
 const targets=chain({kind:r.cleanDocument.kind,fields:r.cleanDocument.fields});
 return [...targets,{kind:'record',module:targets[0].module,key:r.id}];
}
async function managerRecord(c,a,scope,id,action,replacement){
 const row=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,id])).rows[0]?.state;
 if(!row||!term.sameTerm(row.academicScope,scope))fail(404,'السجل غير موجود.');
 const targets=recordChain(row);
 if(replacement){
  const t=chain({kind:row.cleanDocument.kind,fields:replacement});
  for(const item of t)if(!targets.some(x=>JSON.stringify(x)===JSON.stringify(item)))targets.push(item);
 }
 await authority.managerWrite(c,a,scope,targets,action,{validateTargets:async()=>{
  const locked=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows[0]?.state;
  return locked?.version===row.version&&term.sameTerm(locked.academicScope,scope)&&JSON.stringify(recordChain(locked))===JSON.stringify(recordChain(row));
 }});
}
async function managerBeforeRecord(c,a,id,action,input){
 const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,id])).rows[0]?.state;
 if(!['meeting','letter','assignment','weekly','weekly-footer'].includes(r?.cleanDocument?.kind))return false;
 const scope=(await c.query('SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to",revision FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=$3',[a.school,r.academicScope.academicYear,r.academicScope.semester])).rows[0];
 if(!scope)fail(409,'حدود الفصل غير متاحة.');
 if(['weekly','weekly-footer'].includes(r.cleanDocument.kind)){const weekly=require('./weekly-editorial-authority.cjs');await weekly.managerGuard(c,a,scope,r.cleanDocument.fields.teacher,id,r.cleanDocument.kind==='weekly-footer'&&action==='issue'?'approve':action);if(input?.teacher&&input.teacher!==r.cleanDocument.fields.teacher)await weekly.managerGuard(c,a,scope,input.teacher,null,action);return true;}
 await managerRecord(c,a,scope,id,action,input);
 return true;
}
async function markProof(proof,c,a){if(!await authority.isAuthorized(proof,c,a,['read','fill','issue','approve']))fail(403,'غير مصرح.');proved.add(proof);return proof;}
module.exports={managerBeforeRecord,markProof,checked,managerCreate,managerRecord,recordChain,issue,allows,snapshot,shape,signatureLabel,chain,checkedIssue};
