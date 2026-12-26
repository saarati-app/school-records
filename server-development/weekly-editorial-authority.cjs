'use strict';
// Isolated second-stage adapter. Do not register before its real acceptance.
const A=require('./school-authority.cjs'),docs=require('./clean-documents.cjs'),W=require('./clean-document-authority.cjs'),term=require('./academic-terms.cjs'),policy=require('./sequential-policy.cjs'),numbers=require('./document-numbers.cjs'),stamp=require('./approval-stamp.cjs');
const {createHash}=require('node:crypto'),sha=b=>createHash('sha256').update(b).digest('hex');
const moduleName='weekly-editorial',base={kind:'module',module:moduleName,key:moduleName},fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const teacherTarget=id=>({kind:'template',module:moduleName,key:'teacher:'+id});
const recordTarget=id=>({kind:'record',module:moduleName,key:id});
const same=(a,b)=>a.kind===b.kind&&a.module===b.module&&a.key===b.key;
function chain(r){const d=r?.cleanDocument;if(!['weekly','weekly-footer'].includes(d?.kind))fail(404,'المتابعة غير متاحة.');return [base,teacherTarget(d.fields.teacher),recordTarget(r.id)];}
async function actor(c,a){const x=(await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active FOR SHARE',[a.id])).rows[0];if(!x)fail(403,'غير مصرح.');return x;}
async function tx(ctx,fn){const c=await ctx.pool.connect();try{await c.query('BEGIN');const a=await actor(c,ctx.a),out=await fn(c,a);await c.query('COMMIT');return out;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function validTeacher(c,a,id){return (await c.query("SELECT b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts x ON x.id=b.account AND x.school=b.school AND x.active AND x.role='teacher' JOIN hani_sign_credentials k ON k.account=x.id WHERE b.school=$1 AND b.account=$2 FOR SHARE OF x,k",[a.school,id])).rowCount===1;}
async function record(c,a,scope,id,write=false){const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2'+(write?' FOR UPDATE':''),[a.school,id])).rows[0]?.state;if(!r||!term.sameTerm(scope,r.academicScope)||!['weekly','weekly-footer'].includes(r.cleanDocument?.kind)||r.approval&&!policy.verify(r))fail(404,'المتابعة غير متاحة.');return r;}
async function proof(c,a,scope,grant,target,action,validate){const p=await A.authorize(c,a,scope,grant,target,action,{validateTarget:validate});return W.markProof(p,c,a);}
async function teacherProof(c,a,ctx,id,action){if(!id||a.id===id)fail(409,'لا يجوز متابعة أو اعتماد سجل المعلم المكلف نفسه.');return proof(c,a,ctx.scope,ctx.grantId,teacherTarget(id),action,()=>validTeacher(c,a,id));}
async function recordProof(c,a,ctx,id,action){const r=await record(c,a,ctx.scope,id),targets=chain(r);if(action!=='read'&&a.id===r.cleanDocument.fields.teacher)fail(409,'لا يجوز اعتماد العمل الشخصي.');for(const t of targets.slice(1).reverse()){try{const p=await proof(c,a,ctx.scope,ctx.grantId,t,action,async()=>{const locked=await record(c,a,ctx.scope,id,action!=='read');return locked.version===r.version&&chain(locked).some(x=>same(x,t));});return {r,p};}catch(e){if(e.status!==403)throw e;}}fail(403,'خارج نطاق التكليف.');}
async function summaryRows(c,a,scope){return (await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'academicScope'->>'academicYear'=$2 AND state->'academicScope'->>'semester'=$3 AND state->'cleanDocument'->>'kind' IN ('weekly','weekly-footer')",[a.school,scope.academicYear,String(scope.semester)])).rows.map(x=>x.state);}
function summary(r,full=false){const d=r.cleanDocument;return{id:r.id,version:r.version,approval:!!r.approval,cancelled:!!r.cancelled,transactionNumber:r.transactionNumber,slots:r.slots.map(s=>({...s,ink:!!s.ink})),cleanDocument:{kind:d.kind,title:d.title,date:d.date,teacher:d.fields.teacher,published:d.published,completion:d.completion,participants:d.participants,...(full?{fields:Object.fromEntries(Object.entries(d.fields).filter(([k])=>!['stamp','stampRevision','authoritySeal'].includes(k)))}:{})}};}
async function archive(c,r){if(!r.approval)return;const bytes=await require('./sequential-pdf.cjs').exportApproved(r);await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[r.id,r.version,r.approval.digest,sha(bytes),bytes]);}
async function insert(c,a,r,action){const q=await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(id) DO NOTHING',[r.id,a.school,r.version,JSON.stringify(r)]);if(q.rowCount!==1)fail(409,'تعارض المعاملة.');await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[r.id,a.school,a.id,action,r.version]);await archive(c,r);return summary(r);}
function validateInput(a,input){if(!input||input.kind!=='weekly'||input.expectedAccount!==a.id||!input.fields||a.id===input.fields.teacher)fail(403,'المتابعة غير مصرح بها.');}
async function issue(c,a,ctx,input){validateInput(a,input);const p=await teacherProof(c,a,ctx,input.fields.teacher,'issue'),id=docs.reference(a,input);
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',['clean-document:'+a.school,id]);
 const old=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows[0]?.state;
 if(old){if(old.cleanDocument?.requestHash!==docs.requestHash(input)||old.cleanDocument?.authority?.grantId!==p.grantId||old.cancelled)fail(409,'تعارض المعاملة.');return summary(old);}
 const r=await docs.build(c,a,input,ctx.scope,await numbers.assign(c,a,id,p),id,p);r.version++;r.cleanDocument.published=true;return insert(c,a,r,'authority-publish-weekly');
}
async function footer(c,a,ctx,b){const p=await teacherProof(c,a,ctx,b.teacher,'approve');if(b.expectedAccount!==a.id||typeof b.requestId!=='string'||!(/^[a-f0-9-]{36}$/i.test(b.requestId))||!policy.validInk(b.ink))fail(400,'اختر توقيعك الشخصي.');
 const id='clean-weekly-footer-'+sha(a.school+'\n'+b.requestId);await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',['clean-document:'+a.school,id]);const old=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows[0]?.state;
 const {ink,...input}=b;if(old){if(old.cleanDocument?.requestHash!==docs.requestHash(input)||old.cleanDocument.authority.grantId!==p.grantId||JSON.stringify(old.slots[0].ink)!==JSON.stringify(ink)||old.cancelled)fail(409,'تعارض الطلب.');return summary(old);}
 const draft=await docs.footer(c,a,input,ctx.scope,await numbers.assign(c,a,id,p),id,{requireApprovalStamp:true,authority:p});
 return insert(c,a,policy.sign(a,draft,draft.version,'manager',ink,'remote'),'authority-weekly-footer');
}
const routes={
 'GET catalog':{action:'read',handle:ctx=>tx(ctx,async(c,a)=>{
  // Only module-wide grant may list all teacher registers. Narrow route requests exact teacher.
  const id=ctx.url.searchParams.get('teacher'),p=id?await teacherProof(c,a,ctx,id,'read'):await proof(c,a,ctx.scope,ctx.grantId,base,'read',async()=>true);
  const info=await docs.info(c,a,ctx.scope,{authority:p}),meta=await stamp.authorityStampMeta(c,a,p),roster=info.roster.filter(x=>x.role==='teacher'&&x.account!==a.id&&(!id||x.account===id));const permitted=new Set(roster.map(x=>x.account)),assignments=info.assignments.filter(x=>permitted.has(x.account));
  return {school:info.school,director:info.director,profileReady:info.profileReady,roster,assignments,students:info.students.filter(st=>assignments.some(x=>x.grade===st.grade&&x.section===st.section)),supervisors:info.supervisors,stamp:meta.available?{revision:meta.revision}:null,approvalStampRequired:true};
 })},
 'GET list':{action:'read',handle:ctx=>tx(ctx,async(c,a)=>{const out=[];for(const r of await summaryRows(c,a,ctx.scope)){try{await recordProof(c,a,ctx,r.id,'read');out.push(summary(r));}catch(e){if(e.status!==403)throw e;}}return out;})},
 'GET cumulative':{action:'read',handle:ctx=>tx(ctx,async(c,a)=>{const id=ctx.url.searchParams.get('teacher'),p=await teacherProof(c,a,ctx,id,'read'),{rows}=await docs.weeklyRows(c,a,{teacher:id,scope:ctx.scope,authority:p});const info=await docs.info(c,a,ctx.scope,{authority:p}),person=info.roster.find(x=>x.account===id);if(!person)fail(404,'المعلم غير متاح.');return {pdf:await require('./clean-weekly-pdf.cjs').render({school:info.school,teacher:person.name,rows:rows.map(docs.rowData),preview:true})};})},
 'GET template':{action:'read',handle:ctx=>tx(ctx,async(c,a)=>{const id=ctx.url.searchParams.get('teacher'),p=id?await teacherProof(c,a,ctx,id,'read'):await proof(c,a,ctx.scope,ctx.grantId,base,'read',async()=>true);return {pdf:await require('./clean-document-pdf.cjs').blank('weekly',p.schoolName,p.principalName)};})},
 'GET read':{action:'read',handle:ctx=>tx(ctx,async(c,a)=>summary((await recordProof(c,a,ctx,ctx.url.searchParams.get('id'),'read')).r,true))},
 'GET pdf':{action:'read',handle:ctx=>tx(ctx,async(c,a)=>{const {r}=await recordProof(c,a,ctx,ctx.url.searchParams.get('id'),'read');if(r.cancelled)fail(409,'المعاملة ملغاة.');if(!r.approval)return {pdf:await require('./clean-document-pdf.cjs').render(r,{preview:true})};const old=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,r.version])).rows[0];if(!old||old.approval_digest!==r.approval.digest||sha(old.pdf)!==old.byte_digest)fail(409,'الأصل غير متاح.');return {pdf:old.pdf};})},
 'POST preview':{action:'fill',handle:async ctx=>{const input=await ctx.body(100000);return tx(ctx,async(c,a)=>{validateInput(a,input);const p=await teacherProof(c,a,ctx,input.fields.teacher,'fill'),draft=await docs.build(c,a,input,ctx.scope,'—',docs.reference(a,input),p);return {previewPdf:(await require('./clean-document-pdf.cjs').render(draft,{preview:true})).toString('base64')};});}},
 'POST issue':{action:'issue',handle:async ctx=>{const input=await ctx.body(100000);return tx(ctx,(c,a)=>issue(c,a,ctx,input));}},
 'POST footer':{action:'approve',handle:async ctx=>{const input=await ctx.body(450000);return tx(ctx,(c,a)=>footer(c,a,ctx,input));}}
};
const capability={module:moduleName,modes:['acting','responsibility'],kinds:['module','template','record'],actions:['read','fill','issue','approve'],
 async validateScope(c,session,scope,s){const a=await actor(c,session);if(s.kind==='module')return same(s,base);if(s.kind==='template')return s.key.startsWith('teacher:')&&await validTeacher(c,a,s.key.slice(8));if(s.kind==='record'){if(s.actions.some(x=>x!=='read'))return false;try{return !!(await record(c,a,scope,s.key));}catch(e){return false;}}return false;},
 async listTargets(c,session,scope,grants){const a=await actor(c,session),allowed=t=>!grants||grants.some(g=>A.permits(g.scopes,t,'read'));const targets=[];
  if(allowed(base))targets.push({...base,title:'متابعة الأعمال التحريرية',route:{name:'weekly',params:{}}});
  const teachers=(await c.query("SELECT b.account,b.source_staff_id FROM hani_staff_account_bindings b JOIN hani_sign_accounts x ON x.id=b.account AND x.school=b.school AND x.role='teacher' AND x.active WHERE b.school=$1",[a.school])).rows,stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload;
  for(const t of teachers){const target=teacherTarget(t.account),name=(stage?.staff||[]).find(x=>String(x.id)===t.source_staff_id)?.name;if(name&&allowed(target))targets.push({...target,title:('متابعة '+name).slice(0,150),route:{name:'weekly',params:{teacher:t.account}}});}
  for(const r of await summaryRows(c,a,scope)){const t=recordTarget(r.id),lineage=teacherTarget(r.cleanDocument.fields.teacher);if(allowed(t)||allowed(lineage))targets.push({...t,title:String(r.cleanDocument.title).slice(0,150),lineage:[{kind:lineage.kind,key:lineage.key}],route:{name:'authority-document',params:{module:moduleName,id:r.id}}});}
  return targets;
 }};
async function managerGuard(c,a,scope,teacher,id,action){
 const targets=[base,teacherTarget(teacher),...(id?[recordTarget(id)]:[])];
 await A.managerWrite(c,a,scope,targets,action,{validateTargets:async()=>{if(!await validTeacher(c,a,teacher))return false;if(!id)return true;const r=await record(c,a,scope,id,true);return r.cleanDocument.fields.teacher===teacher;}});
}
module.exports={managerGuard,capabilities:()=>[capability],routes,chain};
