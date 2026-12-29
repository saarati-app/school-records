'use strict';
// Private owner preference only. No evidence bytes or sensitive details are written.
const policy=require('./portfolio-evidence-selection.cjs'),academic=require('./academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const normalized=r=>({action:r.action,pages:r.pages?Array.from(r.pages,Number):null,updatedAt:r.changed_at instanceof Date?r.changed_at.toISOString():String(r.changed_at)});
async function readChoices(c,scope){
 const rows=(await c.query('SELECT source_key,action,pages,changed_at FROM hani_portfolio_evidence_choices WHERE school=$1 AND owner=$2 AND academic_year=$3 AND semester=$4',[scope.school,scope.owner,scope.academicYear,scope.semester])).rows;
 return new Map(rows.map(r=>[r.source_key,normalized(r)]));
}
// resolveCandidate must read the canonical allowable source through the owning
// portfolio service. It must never trust row identities or bytes from the browser.
function open(pool,{resolveCandidate}){
 if(typeof resolveCandidate!=='function')throw Error('Owner-scoped portfolio candidate resolver required');
 async function tx(session,scope,fn){const c=await pool.connect();try{await c.query('BEGIN');const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true AND role IN ('teacher','manager') FOR SHARE",[session.id])).rows[0];if(!a||session.school!==undefined&&a.school!==session.school)fail(403,'صاحب الملف فقط');if(!scope||!scope.academicYear||![1,2].includes(Number(scope.semester)))fail(409,'اختر الفصل الدراسي المعتمد.');await academic.lockCurrent(c,a,scope,scope.from,scope.to);const context={school:a.school,owner:a.id,academicYear:String(scope.academicYear),semester:Number(scope.semester)};const result=await fn(c,a,context);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 return {
  list(session,scope){return tx(session,scope,async(c,a,context)=>Object.fromEntries(await readChoices(c,context)));},
  set(session,scope,input){return tx(session,scope,async(c,a,context)=>{
   if(!input||Object.keys(input).some(x=>!['expectedOwner','key','action','pages'].includes(x))||input.expectedOwner!==a.id||!/^[a-f0-9]{64}$/.test(input.key||'')||!['include','exclude'].includes(input.action)||input.action==='exclude'&&input.pages!=null)fail(400,'اختيار الشاهد غير صالح.');
   const row=await resolveCandidate(c,a,scope,input.key);
   if(!row||row.eligible!==true||row.sensitive===true||row.cancelled===true||row.school!==a.school||row.owner!==a.id||String(row.academicYear)!==context.academicYear||Number(row.semester)!==context.semester||policy.scopeKey({...context,category:row.category,subcategory:row.subcategory,source:row.source})!==input.key)fail(404,'الشاهد غير متاح في ملفك.');
   const pages=input.action==='include'&&input.pages!=null?policy.validatePages(input.pages,await policy.pageCount({mime:row.mime,content:row.content})):null;
   const key=[context.school,context.owner,context.academicYear,context.semester,input.key];await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['portfolio-choice-v1',...key])]);
   const current=(await c.query('SELECT action,pages,changed_at FROM hani_portfolio_evidence_choices WHERE school=$1 AND owner=$2 AND academic_year=$3 AND semester=$4 AND source_key=$5 FOR UPDATE',key)).rows[0];
   if(current&&current.action===input.action&&JSON.stringify(current.pages||null)===JSON.stringify(pages))return {key:input.key,...normalized(current)};
   const saved=(await c.query(`INSERT INTO hani_portfolio_evidence_choices(school,owner,academic_year,semester,source_key,action,pages) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(school,owner,academic_year,semester,source_key) DO UPDATE SET action=excluded.action,pages=excluded.pages,changed_at=now() RETURNING action,pages,changed_at`,[...key,input.action,pages])).rows[0];
   await c.query('INSERT INTO hani_portfolio_evidence_choice_audit(school,owner,academic_year,semester,source_key,action,pages) VALUES($1,$2,$3,$4,$5,$6,$7)',[...key,input.action,pages]);return {key:input.key,...normalized(saved)};
  })}
 };
}
module.exports={open,readChoices};
