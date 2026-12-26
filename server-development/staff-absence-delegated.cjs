'use strict';
// Actual delegated decision adapter. Register only after integrated manager
// exclusion + issuance/waiting + PDF/HTTP/browser acceptance passes.
const auth=require('./staff-absence-authority.cjs'),policy=require('./sequential-policy.cjs'),stamp=require('./approval-stamp.cjs'),{createHash}=require('node:crypto');
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
function view(r){
 const copy=JSON.parse(JSON.stringify(r));
 // No reusable school seal image or signed history bytes in delegated JSON.
 if(copy.directorApproval)delete copy.directorApproval.data;
 if(copy.accountability?.issuerStamp)delete copy.accountability.issuerStamp.data;
 delete copy.history;
 copy.approvalStampRequired=!copy.approval&&copy.slots.every(s=>s.ink);
 for(const slot of copy.slots)slot.ink=!!slot.ink;
 if(copy.accountability?.finalInk)copy.accountability.finalInk=true;
 if(copy.source)delete copy.source.pdf;
 return copy;
}
function open(pool){
 async function tx(session,fn){const c=await pool.connect();try{await c.query('BEGIN');const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active AND role='teacher' FOR SHARE",[session.id])).rows[0];if(!a)fail(403,'حساب المكلّف غير متاح');const r=await fn(c,a);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 async function moduleRecord(c,a,session,scope,grant,id){
  await auth.readModule(c,session,scope,grant);
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id))fail(404,'المستند غير متاح');
  const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,id])).rows[0]?.state;
  const term=require('./academic-terms.cjs');if(!r||r.cancelled||r.school!==a.school)fail(404,'المستند غير متاح');
  if(r.accountability){await auth.canonicalRecord(c,a,scope,id);return r;}
  if(r.waitingDuty){const w=require('./staff-waiting-duty.cjs').shape(a.school,r);if(term.contained(scope,w.date))return r;}
  if(r.waitingReissue){const w=require('./waiting-document-reissue.cjs').shape(r).waiting;if(term.contained(scope,w.date))return r;}
  if(r.formalCancellation?.schema===1&&['absence','waiting'].includes(r.formalCancellation.kind)&&term.contained(scope,r.formalCancellation.from,r.formalCancellation.to)&&policy.verify(r))return r;
  fail(403,'المستند خارج نطاق الغياب والانتظار.');
 }
 async function modulePdf(c,a,session,scope,grant,id,version,preview=false){
  const r=await moduleRecord(c,a,session,scope,grant,id);if(r.version!==version)fail(409,'تغيرت نسخة المستند');
  const renderer=require('./accountability-pdf.cjs'),profile=await require('./school-profile-pdf.cjs').profile(c,a),printProfile={schoolName:profile.schoolName,teacherName:r.accountability?.teacherName};
  if(preview){if(!r.accountability||r.approval)fail(409,'المعاينة غير متاحة');return renderer.renderHtml(renderer.formHtml(r,{preview:true,printProfile}));}
  if(!r.approval&&(r.waitingDuty||r.waitingReissue)&&r.source)return require('./sequential-pdf.cjs').previewSourceRecord(r);if(!policy.verify(r))fail(409,'تعارض سلامة المستند');
  const row=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,version])).rows[0];if(!row||row.approval_digest!==r.approval.digest||row.byte_digest!==sha(row.pdf))fail(409,'تعارض سلامة الأرشيف');
  // Absence archived bytes may include historic identity numbers; always
  // return a redacted rendering. Waiting/cancellation are typed records only.
  return r.accountability?require('./redacted-approved-pdf.cjs').approved(r,row,{printProfile}):row.pdf;
 }
 return {
  async grouped(staff,session,scope,grant,query){
   const a=await tx(session,async(c,a)=>{await auth.readModule(c,session,scope,grant);return a;});
   const staffProxy={archive:()=>staff.archive(session,scope,grant)},storeProxy={read:(_actor,id)=>tx(session,(c,a)=>moduleRecord(c,a,session,scope,grant,id)),pdf:(_actor,id,version)=>tx(session,(c,a)=>modulePdf(c,a,session,scope,grant,id,version)),accountabilityPreview:(_actor,id,version)=>tx(session,(c,a)=>modulePdf(c,a,session,scope,grant,id,version,true))};
   return require('./staff-grouped-archive.cjs').grouped(staffProxy,storeProxy,a,query,scope,{delegatedModule:true});
  },
  read(session,scope,grant,id){return tx(session,async(c,a)=>view(id.startsWith('absence-')?(await auth.read(c,session,scope,grant,id)).record:await moduleRecord(c,a,session,scope,grant,id)));},
  stampInfo(session,scope,grant,id){return tx(session,async(c,a)=>{const {receipt}=await auth.decide(c,session,scope,grant,id);return stamp.authorityStampMeta(c,a,await auth.authorization(c,a,receipt));});},
  approve(session,scope,grant,id,b){return tx(session,async(c,a)=>{
   if(!b||b.expectedAccount!==a.id||!Number.isSafeInteger(b.version)||b.version<1||Object.keys(b).some(k=>!['expectedAccount','version','decision','stampRevision'].includes(k)))fail(400,'بيانات اعتماد المكلّف غير صحيحة');
   const {record:r,receipt}=await auth.decide(c,session,scope,grant,id);if(r.version!==b.version)fail(409,'تغيرت المساءلة');
   // Saved stamp belongs to the principal's real school account, not the
   // delegate. The actual delegate remains the audit and approval actor.
   const seal=await stamp.savedForAuthority(c,a,b,await auth.authorization(c,a,receipt),{required:true});
   const n=policy.approveDelegatedAbsence(a,r,b.version,b.decision,seal,await auth.provenance(c,receipt,'approve',a,r));
   if(!policy.verify(n))fail(409,'تعارض اعتماد المكلّف');
   // Generic archive stays identity-redacted, including older role viewers.
   const profile=await require('./school-profile-pdf.cjs').profile(c,a);
   const pdf=await require('./redacted-approved-pdf.cjs').renderFresh(n,{printProfile:{schoolName:profile.schoolName,teacherName:n.accountability.teacherName}});
   const updated=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[n.version,JSON.stringify(n),id,a.school,r.version]);if(updated.rowCount!==1)fail(409,'تغيرت المساءلة');
   await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,n.version,n.approval.digest,sha(pdf),pdf]);
   await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,'approve',n.version]);
   return view(n);
  });},
  pdf(session,scope,grant,id,version){return tx(session,async(c,a)=>{
   if(!id.startsWith('absence-'))return modulePdf(c,a,session,scope,grant,id,version);const {record:r}=await auth.read(c,session,scope,grant,id);if(r.version!==version)fail(409,'تغيرت نسخة المساءلة');
   const renderer=require('./accountability-pdf.cjs'),profile=await require('./school-profile-pdf.cjs').profile(c,a),printProfile={schoolName:profile.schoolName,teacherName:r.accountability.teacherName};
   if(r.approval){if(!policy.verify(r))fail(409,'تعارض سلامة المساءلة');const row=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,version])).rows[0];if(!row||row.approval_digest!==r.approval.digest||row.byte_digest!==sha(row.pdf))fail(409,'تعارض سلامة الأرشيف');return require('./redacted-approved-pdf.cjs').approved(r,row,{printProfile});}
   return renderer.renderHtml(renderer.formHtml(r,{preview:true,printProfile}));
  });}
 };
}
function registryEntry(){
 const target={kind:'module',key:'teacher-absence',title:'الغياب والانتظار',route:{name:'absence',params:{}}};
 return {module:'teacher-absence',modes:['acting','responsibility'],kinds:['module','record'],actions:['read','fill','issue','approve'],
  async validateScope(c,a,s,t){if(t.kind==='module')return t.key==='teacher-absence';if(t.kind!=='record'||t.actions.some(x=>!['read','approve'].includes(x)))return false;try{await auth.canonicalRecord(c,a,s,t.key);return true}catch(e){if(e.status===403)return false;throw e}},
  async listTargets(c,a,s,grants){
   const all=grants===null||grants.some(g=>g.scopes.some(x=>x.module==='teacher-absence'&&x.kind==='module'));
   const selected=new Set((grants||[]).flatMap(g=>g.scopes.filter(x=>x.module==='teacher-absence'&&x.kind==='record').map(x=>x.key)));
   const rows=(await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'accountability'->>'from'>=$2 AND state->'accountability'->>'to'<=$3 AND NOT(state?'cancelled') ORDER BY id LIMIT 1001",[a.school,s.from,s.to])).rows;if(rows.length>1000)fail(409,'عدد المساءلات يتجاوز نطاق العرض.');
   const result=all?[target]:[];
   for(const {state:r} of rows){if(!all&&!selected.has(r.id))continue;try{await auth.canonicalRecord(c,a,s,r.id);}catch(e){if(e.status===403)continue;throw e}const name=r.accountability.teacherName||'معلم';result.push({kind:'record',key:r.id,title:('مساءلة غياب — '+name+' — '+r.accountability.from).slice(0,150),route:{name:'task',params:{id:r.id}}});}
   return result;
  }
 };
}
function adapter(pool,staff){
 const service=open(pool),id=q=>{const value=q.get('id');if(q.getAll('id').length!==1||typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(value))fail(400,'حدد المستند');return value;},version=q=>{const value=q.get('version');if(q.getAll('version').length!==1||!/^\d{1,9}$/.test(value||''))fail(400,'حدد نسخة المستند');return Number(value);};
 return {capabilities:()=>[registryEntry()],routes:{
  'GET archive':{action:'read',handle:x=>staff.archive(x.a,x.scope,x.grantId)},
  'POST waiting-plan':{action:'issue',handle:async x=>staff.waitingPlan(x.a,await x.body(150000),x.scope,x.grantId)},
  'POST prepare':{action:'fill',handle:async x=>staff.waitingPlan(x.a,await x.body(150000),x.scope,x.grantId,'fill')},
  'POST batch-absence':{action:'issue',handle:async x=>staff.batchAbsence(x.a,await x.body(600000),x.scope,x.grantId)},
  'GET archive.pdf':{action:'read',handle:async x=>({pdf:await service.grouped(staff,x.a,x.scope,x.grantId,x.url.searchParams)})},
  'GET preview-template.pdf':{action:'read',handle:async x=>{await staff.archive(x.a,x.scope,x.grantId);const kind=x.url.searchParams.get('kind');if(!['accountability','waiting','cumulative'].includes(kind))fail(400,'نوع النموذج غير مدعوم');return {pdf:await require('./staff-preview-templates.cjs').renderTemplate(kind)}}},
  'GET read':{action:'read',handle:x=>service.read(x.a,x.scope,x.grantId,id(x.url.searchParams))},
  'GET pdf':{action:'read',handle:async x=>({pdf:await service.pdf(x.a,x.scope,x.grantId,id(x.url.searchParams),version(x.url.searchParams))})},
  'GET preview-pdf':{action:'read',handle:async x=>({pdf:await service.pdf(x.a,x.scope,x.grantId,id(x.url.searchParams),version(x.url.searchParams))})},
  'GET authority-stamp':{action:'read',handle:x=>service.stampInfo(x.a,x.scope,x.grantId,id(x.url.searchParams))},
  'POST approve':{action:'approve',handle:async x=>{const b=await x.body(600000);const {id,...input}=b;if(typeof id!=='string')fail(400,'حدد المساءلة');return service.approve(x.a,x.scope,x.grantId,id,input)}}
 }};
}
module.exports={open,registryEntry,adapter};
