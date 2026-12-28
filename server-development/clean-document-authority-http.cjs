'use strict';
// Operational adapter; injected in isolated acceptance only until verification.
const W=require('./clean-document-authority.cjs'),A=require('./school-authority.cjs'),docs=require('./clean-documents.cjs'),term=require('./academic-terms.cjs'),policy=require('./sequential-policy.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const modules=['meetings','letters'];
function forms(module){
 if(module==='meetings')return docs.authorityKeys().map(x=>({...x,module,documentKind:'meeting'}));
 if(module==='letters')return [{kind:'template',key:'letter',title:'خطاب فارغ',documentKind:'letter',module,fields:{}},{kind:'template',key:'assignment',title:'تكليف معلم بأعمال مدير المدرسة',documentKind:'assignment',module,fields:{}}];
 fail(403,'المسار غير مفعل.');
}
function targets(module){
 return [{kind:'module',key:module,module,title:module==='meetings'?'الاجتماعات واللجان':'الخطابات',route:{name:module,params:{}}},...forms(module).map(x=>({...x,route:{name:'authority-document-form',params:{module,key:x.key}}}))];
}
const same=(a,b)=>a?.kind===b?.kind&&a?.key===b?.key&&a?.module===b?.module;
const matches=(g,t,action='read')=>g.scopes.some(s=>A.permits([s],t,action));
async function actor(c,a){const row=(await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE',[a.id])).rows[0];if(!row)fail(403,'غير مصرح.');return row;}
async function tx(pool,session,fn){const c=await pool.connect();try{await c.query('BEGIN');const a=await actor(c,session);const result=await fn(c,a);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release();}}
async function record(c,a,scope,id,lock=false){
 if(typeof id!=='string'||!(/^[\w-]{1,128}$/.test(id)))fail(400,'مرجع غير صالح.');
 const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2'+(lock==='write'?' FOR UPDATE':lock?' FOR SHARE':''),[a.school,id])).rows[0]?.state;
 if(!r||!docs.isClean(r)||!term.sameTerm(scope,r.academicScope)||!['meeting','letter','assignment'].includes(r.cleanDocument.kind))fail(404,'المعاملة غير موجودة.');
 if(r.approval&&!policy.verify(r))fail(409,'تعذر مطابقة المعاملة المعتمدة.');
 return r;
}
async function rows(c,a,scope,module){
 const list=(await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'cleanDocument'->>'schema'='1' AND state->'academicScope'->>'academicYear'=$2 AND state->'academicScope'->>'semester'=$3 AND NOT(state?'cancelled') ORDER BY id",[a.school,String(scope.academicYear),String(scope.semester)])).rows.map(x=>x.state);
 return list.filter(r=>{try{return ['meeting','letter','assignment'].includes(r.cleanDocument?.kind)&&W.recordChain(r)[0].module===module&&(!r.approval||policy.verify(r));}catch(e){if(e.status===400||e.status===403||e.status===409)return false;throw e;}});
}
async function authTarget(c,a,scope,id,target,validate=async()=>true,action='read'){
 const canonical={kind:target.kind,module:target.module,key:target.key};const proof=await A.authorize(c,a,scope,id,canonical,action,{validateTarget:validate});
 return W.markProof(proof,c,a);
}
async function allowedForms(c,a,scope,id,module,action='read'){
 const available=[];
 for(const t of targets(module)){
  try{const proof=await authTarget(c,a,scope,id,t,async()=>targets(module).some(k=>same(k,t)),action);available.push({t,proof});}catch(e){if(e.status!==403)throw e;}
 }
 return available;
}
async function authorizedRecord(c,a,scope,grantId,id,module,action='read'){
 const before=await record(c,a,scope,id),chain=W.recordChain(before);
 if(chain[0].module!==module)fail(403,'المعاملة خارج النطاق.');
 for(const t of chain.slice(1).reverse()){
  try{
   const proof=await authTarget(c,a,scope,grantId,t,async()=>{const r=await record(c,a,scope,id,action==='issue'?'write':true);return r.version===before.version&&W.recordChain(r).some(x=>same(x,t));},action);
   return {r:await record(c,a,scope,id,true),proof};
  }catch(e){if(e.status!==403)throw e;}
 }
 fail(403,'المعاملة خارج نطاق التكليف.');
}
async function preview(r){return r.cleanDocument.kind==='meeting'?require('./v5-meeting-identity.cjs').identityPdf(r,{preview:true}):require('./clean-document-pdf.cjs').render(r,{preview:true});}
function summary(r,{details=false}={}){
 const d=r.cleanDocument;
 return {id:r.id,version:r.version,transactionNumber:r.transactionNumber,approval:!!r.approval,cancelled:!!r.cancelled,slots:r.slots.map(s=>({id:s.id,account:s.account,role:s.role,ink:!!s.ink,signedBy:s.signedBy})),cleanDocument:{kind:d.kind,title:d.title,date:d.date,completion:d.completion,...(details?{fields:Object.fromEntries(Object.entries(d.fields||{}).filter(([k])=>!['stamp','stampRevision','stampData','authoritySeal'].includes(k)))}:{}),participants:d.participants.map(({slot,name,purpose,account})=>({slot,name,purpose,account}))},history:(r.history||[]).filter(h=>h.snapshot?.approval).map(h=>({snapshot:{version:h.snapshot.version,approval:true}}))};
}
function capability(module){
 return {module,modes:['acting','responsibility'],kinds:module==='meetings'?['module','template','team','record']:['module','template','record'],actions:['read','fill','issue'],
 async validateScope(c,session,scope,s,mode){
  const a=await actor(c,session);
  if(s.kind==='record'){
   try{const r=await record(c,a,scope,s.key);return !r.cancelled&&W.recordChain(r)[0].module===module;}catch(e){if(e.status===404||e.status===409)return false;throw e;}
  }
  return targets(module).some(t=>same(t,s));
 },
 async listTargets(c,session,scope,grants){
  const a=await actor(c,session),forms=targets(module).filter(t=>grants===null||grants.some(g=>matches(g,t)));
  const recs=(await rows(c,a,scope,module)).flatMap(r=>{
    const chain=W.recordChain(r),t=chain.at(-1),lineage=chain[1];
    if(grants!==null&&!grants.some(g=>chain.some(t=>matches(g,t))))return [];
    return [{kind:'record',key:r.id,title:String(r.cleanDocument.title||'سجل مدرسي').slice(0,150),module,lineage:[{kind:lineage.kind,key:lineage.key}],route:{name:'authority-document',params:{module,id:r.id}}}];
  });
  return [...forms,...recs];
 }};
}
function reasonText(v){if(typeof v!=='string'||!v.trim()||v.length>500||/[\u0000-\u001f]/.test(v))fail(400,'حدد السبب.');return v.trim();}
async function priorSnapshot(c,r){
 if(r.approval){
  const archive=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,r.version])).rows[0];
  if(!archive||archive.approval_digest!==r.approval.digest||require('node:crypto').createHash('sha256').update(archive.pdf).digest('hex')!==archive.byte_digest)fail(409,'الأصل المعتمد غير متاح.');
 }
 const snapshot=JSON.parse(JSON.stringify(r));delete snapshot.history;
 const history=JSON.parse(JSON.stringify(r.history||[]));if(Buffer.byteLength(JSON.stringify(history))>6e6)fail(409,'تجاوز حد التصحيحات.');
 return {snapshot,history};
}
async function revise(c,a,ctx,module,b,{previewOnly=false,cancel=false}={}){
 const action=previewOnly?'fill':'issue';
 const {r,proof}=await authorizedRecord(c,a,ctx.scope,ctx.grantId,b.id,module,action);
 if(r.version!==b.version||r.cancelled)fail(409,'تغيرت المعاملة.');
 // authorizedRecord locks FOR SHARE under the school authority lock. Upgrade
 // to UPDATE in the same transaction (all authority-aware writers share lock).
 const locked=await record(c,a,ctx.scope,r.id,previewOnly?true:'write');
 if(locked.version!==r.version)fail(409,'تغيرت المعاملة.');
 if(cancel){
  const reason=reasonText(b.reason),{history,snapshot}=await priorSnapshot(c,r);
  history.push({reason,by:a.id,at:new Date().toISOString(),authority:W.snapshot(proof),snapshot});
  const n={...r,history,approval:null,version:r.version+1,cancelled:{by:a.id,at:new Date().toISOString(),reason,official:!!r.approval}};
  const q=await c.query('UPDATE hani_sign_records SET state=$1::jsonb,version=$2 WHERE id=$3 AND school=$4 AND version=$5',[JSON.stringify(n),n.version,r.id,a.school,r.version]);if(q.rowCount!==1)fail(409,'تغيرت المعاملة.');
  await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[r.id,a.school,a.id,'authority-cancel',n.version]);return summary(n);
 }
 const input=b.input;
 if(!input||input.expectedAccount!==a.id||input.kind!==r.cleanDocument.kind||input.fields?.date!==r.cleanDocument.date||!same(W.chain(input).at(-1),W.recordChain(r)[1])||input.fields?.stamp||input.fields?.stampData||!Object.hasOwn(input.fields||{},'stampRevision'))fail(409,'لا يجوز تغيير نوع المعاملة أو تاريخها أو نطاقها.');
 const draft=await docs.build(c,a,input,ctx.scope,r.transactionNumber,r.id,proof);
 if(previewOnly)return {previewPdf:(await preview(draft)).toString('base64')};
 if(!Number.isSafeInteger(input.fields.stampRevision))fail(400,'اختر ختم المدرسة المحفوظ.');
 const {snapshot,history}=await priorSnapshot(c,r),reason=reasonText(b.reason);history.push({reason,by:a.id,authority:W.snapshot(proof),at:new Date().toISOString(),snapshot});
 draft.version=r.version+1;draft.history=history;
 const n=policy.sign(a,draft,draft.version,'manager',b.ink,'remote');
 await require('./record-lifecycle.cjs').prepareReissue(c,r,n);
 const q=await c.query('UPDATE hani_sign_records SET state=$1::jsonb,version=$2 WHERE id=$3 AND school=$4 AND version=$5',[JSON.stringify(n),n.version,r.id,a.school,r.version]);if(q.rowCount!==1)fail(409,'تغيرت المعاملة.');
 await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[r.id,a.school,a.id,'authority-reissue',n.version]);
 if(n.approval){const bytes=await require('./sequential-pdf.cjs').exportApproved(n);await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[r.id,n.version,n.approval.digest,require('node:crypto').createHash('sha256').update(bytes).digest('hex'),bytes]);}
 return summary(n);
}
function handlers(module){
 return {
  'GET catalog':{action:'read',handle:ctx=>tx(ctx.pool,ctx.a,async(c,a)=>{
   const id=ctx.url.searchParams.get('id');
   let proof,choices;
   if(id){const x=await authorizedRecord(c,a,ctx.scope,ctx.grantId,id,module);proof=x.proof;const key=W.recordChain(x.r)[1];choices=forms(module).filter(t=>same(t,key));}
   else{const allowed=await allowedForms(c,a,ctx.scope,ctx.grantId,module);if(!allowed.length)fail(403,'لا توجد نماذج مصرح بها.');proof=allowed[0].proof;const allowedKeys=new Set(allowed.map(x=>x.t.key));choices=forms(module).filter(x=>allowedKeys.has(x.key));}
   const info=await docs.info(c,a,ctx.scope,{authority:proof});
   const keys=new Set(choices.filter(x=>x.documentKind==='meeting').map(x=>x.fields.templateId));
   const selected=await require('./approval-stamp.cjs').authorityStampMeta(c,a,proof);
   return {school:info.school,director:info.director,profileReady:info.profileReady,roster:module==='meetings'?info.roster:info.roster.filter(x=>x.account!==a.id&&x.account!==proof.principalAccount),supervisors:module==='letters'?info.supervisors:[],meetingTemplates:info.meetingTemplates.filter(x=>keys.has(x.id)),roles:info.roles.filter(x=>choices.some(t=>t.fields.roleName===x.name)),committees:info.committees.filter(x=>choices.some(t=>t.fields.committee===x.name)),forms:choices,approvalStampRequired:true,stamp:selected?.available?{revision:selected.revision}:null};
  })},
  'GET list':{action:'read',handle:ctx=>tx(ctx.pool,ctx.a,async(c,a)=>{
   // Each candidate is independently checked inside transaction; return only permitted records.
   const result=[];
   for(const r of await rows(c,a,ctx.scope,module)){try{const x=await authorizedRecord(c,a,ctx.scope,ctx.grantId,r.id,module);if(!x.r.cancelled)result.push(summary(x.r));}catch(e){if(e.status!==403)throw e;}}
   return result;
  })},
  'GET read':{action:'read',handle:ctx=>tx(ctx.pool,ctx.a,async(c,a)=>summary((await authorizedRecord(c,a,ctx.scope,ctx.grantId,ctx.url.searchParams.get('id'),module)).r,{details:true}))},
  'GET pdf':{action:'read',handle:ctx=>tx(ctx.pool,ctx.a,async(c,a)=>{
   const {r}=await authorizedRecord(c,a,ctx.scope,ctx.grantId,ctx.url.searchParams.get('id'),module);
   const version=Number(ctx.url.searchParams.get('version')||r.version);
   if(version===r.version&&!r.approval&&!r.cancelled)return {pdf:await preview(r)};
   const historic=version===r.version?r:r.history?.find(h=>h.snapshot.version===version)?.snapshot;
   if(!historic?.approval||!policy.verify(historic))fail(404,'النسخة غير معتمدة.');
   const saved=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,version])).rows[0];
   if(!saved||saved.approval_digest!==historic.approval.digest||require('node:crypto').createHash('sha256').update(saved.pdf).digest('hex')!==saved.byte_digest)fail(409,'الأصل المعتمد غير متاح.');
   return {pdf:saved.pdf};
  })},
  'GET template':{action:'read',handle:ctx=>tx(ctx.pool,ctx.a,async(c,a)=>{
   const t=forms(module).find(x=>x.key===ctx.url.searchParams.get('key'));
   if(!t)fail(404,'القالب غير موجود.');
   const id=ctx.url.searchParams.get('id');let proof;
   if(id){const x=await authorizedRecord(c,a,ctx.scope,ctx.grantId,id,module);if(!same(W.recordChain(x.r)[1],t))fail(403,'القالب خارج نطاق المعاملة.');proof=x.proof;}
   else proof=await authTarget(c,a,ctx.scope,ctx.grantId,t,async()=>forms(module).some(x=>same(x,t)));
   return {pdf:t.documentKind==='meeting'?docs.sourceBytes(t.fields.templateId):await require('./clean-document-pdf.cjs').blank(t.documentKind,proof.schoolName,proof.principalName)};
  })},
  'POST preview':{action:'fill',handle:async ctx=>{
   const input=await ctx.body(150000);
   return tx(ctx.pool,ctx.a,async(c,a)=>{
    if(input.id)return revise(c,a,ctx,module,input,{previewOnly:true});
    if(W.chain(input)[0].module!==module)fail(403,'القالب خارج النطاق.');
    const proof=await W.checked(c,a,ctx.scope,ctx.grantId,input,'fill');
    const draft=await docs.build(c,a,input,ctx.scope,'—',docs.reference(a,input),proof);
    return {previewPdf:(await preview(draft)).toString('base64')};
   });
  }},
  'POST reissue':{action:'issue',handle:async ctx=>{const b=await ctx.body(450000);return tx(ctx.pool,ctx.a,(c,a)=>revise(c,a,ctx,module,b));}},
  'POST cancel':{action:'issue',handle:async ctx=>{const b=await ctx.body(5000);return tx(ctx.pool,ctx.a,(c,a)=>revise(c,a,ctx,module,b,{cancel:true}));}},
  'POST issue':{action:'issue',handle:async ctx=>{
   const b=await ctx.body(450000);
   return tx(ctx.pool,ctx.a,async(c,a)=>{
    if(!b||Object.keys(b).some(k=>!['input','ink'].includes(k))||W.chain(b.input)[0].module!==module)fail(403,'الطلب خارج النطاق.');
    if(!Number.isSafeInteger(b.input.fields?.stampRevision))fail(400,'اختر ختم المدرسة المحفوظ.');
    const r=await W.issue(c,a,ctx.scope,ctx.grantId,b.input,b.ink);
    return summary(r);
   });
  }}
 };
}
module.exports={capabilities:()=>modules.map(capability),routes:Object.fromEntries(modules.map(m=>[m,handlers(m)])),adapters:modules.map(module=>({capabilities:()=>[capability(module)],routes:handlers(module)}))};
