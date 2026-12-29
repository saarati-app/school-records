'use strict';
const catalog=require('./teacher-portfolio-catalog.cjs'),attachments=require('./message-attachments.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const year=v=>{if(typeof v!=='string'||!/^\d{4}-\d{4}$/.test(v)||Number(v.slice(5))!==Number(v.slice(0,4))+1)fail(400,'حدد عامًا دراسيًا متتابعًا');return v};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const text=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(v);
const professionalText=v=>String(v??'').replace(/\p{Nd}{10,}/gu,'').trim();
const meta='id::text,teacher,school_year AS year,category,subcategory,title,name,mime,sha256,octet_length(content) AS size,created_at AS "createdAt"';
const academic=require('./academic-terms.cjs');
function validateTermYear(scope,schoolYear){if(!scope)return;academic.checkDates(scope,scope.from,scope.to);const start=Number(schoolYear.slice(0,4)),end=Number(schoolYear.slice(5));if(Number(scope.from.slice(0,4))<start||Number(scope.to.slice(0,4))>end)fail(409,'الفصل المحدد لا يطابق العام السنوي لملف الإنجاز.');}
function open(pool,{boundRoster=false,selectionPolicy=false}={}){
 const selection=require('./portfolio-selection-adapter.cjs'),derived=require('./teacher-portfolio-derived.cjs');
 async function tx(session,fn){const c=await pool.connect();try{await c.query('BEGIN');const q=await c.query("SELECT id,role,school FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE",[session.id]);if(!q.rowCount)fail(401,'Unauthorized');const a=q.rows[0];if(!['manager','teacher'].includes(a.role)||session.school!==undefined&&a.school!==session.school)fail(403,'Forbidden');const result=await fn(c,a);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 async function directory(c,a){
  const accounts=(await c.query("SELECT id FROM hani_sign_accounts WHERE active=true AND role='teacher' AND school=$1 AND ($2='manager' OR id=$3) ORDER BY id",[a.school,a.role,a.id])).rows;
  if(!boundRoster)return accounts.map(x=>({id:x.id,name:'معلم'}));
  const roster=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload?.staff||[];
  const bindings=(await c.query('SELECT account,source_staff_id FROM hani_staff_account_bindings WHERE school=$1 AND account=ANY($2::text[])',[a.school,accounts.map(x=>x.id)])).rows;
  return accounts.map(x=>{const map=bindings.find(b=>b.account===x.id),matches=map?roster.filter(r=>String(r.id??'')===map.source_staff_id):[],name=matches.length===1&&text(matches[0].name,150)&&matches[0].name.trim()?professionalText(matches[0].name)||'معلم غير مرتبط':'معلم غير مرتبط';return {id:x.id,name}});
 }
 async function select(c,a,teacher,schoolYear,scope,explicit=false){
  year(schoolYear);validateTermYear(scope,schoolYear);const teachers=await directory(c,a);
  if(a.role==='teacher'&&teacher&&teacher!==a.id)fail(404,'Teacher unavailable');
  if(explicit&&a.role==='manager'&&!teacher)fail(400,'اختر المعلم أولًا.');
  const selected=a.role==='teacher'?a.id:teacher||teachers[0]?.id||null;
  if(selected&&!teachers.some(x=>x.id===selected))fail(404,'Teacher unavailable');
  const stage=boundRoster?(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload:null,schoolName=text(stage?.school,150)&&stage.school.trim()?professionalText(stage.school)||null:null;return {...await evidence(c,a,selected,schoolYear,scope),teachers,schoolName};
 }
 async function evidence(c,a,selected,schoolYear,scope){
  const rows=selected?(await c.query('SELECT '+meta+' FROM hani_teacher_portfolio_evidence WHERE school=$1 AND teacher=$2 AND school_year=$3 ORDER BY category,created_at,id',[a.school,selected,schoolYear])).rows:[];
  if(!scope&&selectionPolicy)fail(409,'اختر الفصل الدراسي المعتمد.');if(!scope)return {account:a.id,role:a.role,teacher:selected,year:schoolYear,catalog,rows};
  const tags=rows.length?(await c.query("SELECT object_id::text AS id,academic_year AS \"academicYear\",semester FROM hani_academic_object_scope WHERE school=$1 AND object_kind='portfolio' AND object_id=ANY($2::uuid[])",[a.school,rows.map(r=>r.id)])).rows:[],byId=new Map(tags.map(({id,...tag})=>[id,tag]));
  const sharedRows=rows.filter(r=>!byId.has(r.id)),selectedRows=rows.filter(r=>academic.sameTerm(byId.get(r.id),scope)).map(r=>({...r,academicScope:byId.get(r.id)}));
  if(selectionPolicy){const rs=await selectedEvidence(c,a,selected,schoolYear,scope,false,a.role==='teacher'&&a.id===selected,selectedRows);return {account:a.id,role:a.role,teacher:selected,year:schoolYear,catalog,...rs,sharedRows:[],unassignedCount:sharedRows.length,annualSource:true};}return {account:a.id,role:a.role,teacher:selected,year:schoolYear,catalog,rows:selectedRows,sharedRows,annualSource:true};
 }
 async function manualScoped(c,a,teacher,year,scope){const rs=(await c.query(`SELECT ${meta} FROM hani_teacher_portfolio_evidence WHERE school=$1 AND teacher=$2 AND school_year=$3 AND id IN (SELECT object_id FROM hani_academic_object_scope WHERE school=$1 AND object_kind='portfolio' AND academic_year=$4 AND semester=$5) ORDER BY category,created_at,id`,[a.school,teacher,year,scope.academicYear,scope.semester])).rows;return rs.map(r=>({...r,academicScope:{academicYear:scope.academicYear,semester:Number(scope.semester)}}));}
 async function candidateRows(c,a,teacher,year,scope,manualRows){if(!teacher)return [];return [...(manualRows||await manualScoped(c,a,teacher,year,scope)),...await derived.list(c,a,teacher,year,scope)];}
 async function contentFor(c,a,teacher,year,scope,r){if(r.automatic)return derived.summaryBytes(c,a,teacher,scope,r);const bytes=(await c.query('SELECT content FROM hani_teacher_portfolio_evidence WHERE school=$1 AND teacher=$2 AND school_year=$3 AND id=$4',[a.school,teacher,year,r.id])).rows[0]?.content;if(!Buffer.isBuffer(bytes))fail(404,'الشاهد غير متاح');return bytes;}
 async function selectedEvidence(c,a,teacher,year,scope,withBytes=false,ownerView=false,manualRows){if(!scope)fail(409,'اختر الفصل الدراسي المعتمد.');if(year!==await selection.yearFor(c,a,scope))fail(409,'عام الشاهد لا يطابق الفصل.');await academic.lockCurrent(c,a,scope,scope.from,scope.to);if(!teacher)return {rows:[],availableRows:[],selectionEnabled:true,selectionLimits:{files:3,pages:3},selectionSummary:[]};return selection.select(c,selection.contextFor(a,teacher,scope),await candidateRows(c,a,teacher,year,scope,manualRows),r=>contentFor(c,a,teacher,year,scope,r),{withBytes,ownerView});}
 const choices=selectionPolicy?require('./portfolio-evidence-choices.cjs').open(pool,{resolveCandidate:async(c,a,scope,key)=>{if(a.role!=='teacher')return null;const year=await selection.yearFor(c,a,scope);return selection.findCandidate(selection.contextFor(a,a.id,scope),await candidateRows(c,a,a.id,year,scope),key,r=>contentFor(c,a,a.id,year,scope,r),{includeBytes:true});}}):null;
 async function pdfInput(c,a,data,owner,schoolYear,scope,schoolName){
    if(selectionPolicy){const rs=await selectedEvidence(c,a,data.teacher,schoolYear,scope,true,false);return {selectionPolicy:true,title:'ملف إنجاز المعلم',ownerName:owner.name,schoolName,year:schoolYear,scope,catalog,rows:rs.rows};}
    const {LIMITS}=require('./teacher-portfolio-pdf.cjs');
    const rows=[...(data.rows||[]),...(data.sharedRows||[]).map(r=>({...r,source:'شاهد من المصدر السنوي'}))].sort((a,b)=>a.category-b.category||a.subcategory-b.subcategory||new Date(a.createdAt)-new Date(b.createdAt)||a.id.localeCompare(b.id));
    if(rows.length>LIMITS.rows||rows.reduce((n,r)=>n+Number(r.size),0)>LIMITS.inputBytes)fail(413,'ملف الإنجاز أكبر من حد التصدير الآمن. لم يُقتطع أي شاهد؛ جميع الأصول محفوظة.');
    const raw=rows.length?(await c.query('SELECT id::text,content FROM hani_teacher_portfolio_evidence WHERE school=$1 AND teacher=$2 AND school_year=$3 AND id=ANY($4::uuid[])',[a.school,data.teacher,schoolYear,rows.map(r=>r.id)])).rows:[];
    const byId=new Map(raw.map(r=>[r.id,r.content]));if(raw.length!==rows.length||rows.some(r=>!Buffer.isBuffer(byId.get(r.id))))fail(409,'تعذر مطابقة الشواهد المحفوظة؛ أعد المحاولة.');
    return {title:'ملف إنجاز المعلم',ownerName:owner.name,schoolName,year:schoolYear,scope,catalog,rows:rows.map(r=>({...r,content:byId.get(r.id)}))};
 }
 async function renderCurrent(load,options){const renderer=require('./teacher-portfolio-pdf.cjs');if(options.signal?.aborted)fail(503,'توقف تجهيز ملف الإنجاز.');const input=await load(),key=options.verifyCurrent?renderer.portfolioInputDigest(input):null,bytes=await renderer.renderPortfolio(input,options);if(options.signal?.aborted)fail(503,'توقف تجهيز ملف الإنجاز.');if(key&&renderer.portfolioInputDigest(await load())!==key)fail(409,'تغير ملف الإنجاز؛ أعد فتح المعاينة.');return bytes;}
 return {
  setChoice(session,input,scope){if(!choices)fail(503,'اختيار الشواهد غير مفعّل.');return choices.set(session,scope,input);},
  list(session,teacher,schoolYear,scope=null){return tx(session,(c,a)=>select(c,a,teacher,schoolYear,scope));},
  annualReview(session,academicYear){return tx(session,async(c,a)=>{
   if(a.role!=='teacher'||(session.school!==undefined&&a.school!==session.school))fail(403,'ملف المعلم الشخصي فقط');
   const annual=require('./annual-portfolio.cjs'),scope=await annual.reviewedTerms(c,a,academicYear),owner=(await directory(c,a)).find(x=>x.id===a.id);
   if(!owner)fail(404,'Teacher unavailable');
   const stage=boundRoster?(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload:null;
   const rows=(await c.query('SELECT '+meta+' FROM hani_teacher_portfolio_evidence WHERE school=$1 AND teacher=$2 AND school_year=$3 ORDER BY category,subcategory,created_at,id',[a.school,a.id,scope.year])).rows;
   const tags=rows.length?(await c.query("SELECT object_id::text AS id,academic_year AS \"academicYear\",semester FROM hani_academic_object_scope WHERE school=$1 AND object_kind='portfolio' AND object_id=ANY($2::uuid[])",[a.school,rows.map(r=>r.id)])).rows:[],byId=new Map(tags.map(({id,...tag})=>[id,tag]));
   if(selectionPolicy){const all=[];for(const term of scope.scopes)all.push(...(await selectedEvidence(c,a,a.id,scope.year,term,false,false)).rows);const review=annual.summarize({a,scope,catalog,ownerName:owner.name,schoolName:stage?.school||'المدرسة',rows:all}),excluded=rows.filter(r=>!scope.scopes.some(t=>academic.sameTerm(byId.get(r.id),t))).length;return excluded?{...review,counts:{...review.counts,excluded:review.counts.excluded+excluded},revision:require('node:crypto').createHash('sha256').update(JSON.stringify([review.revision,excluded])).digest('hex')}:review;}
   return annual.summarize({a,scope,catalog,ownerName:owner.name===a.id?'المعلم':owner.name,schoolName:stage?.school||stage?.schoolName||'المدرسة',rows:rows.map(r=>({...r,academicScope:byId.get(r.id)||null}))});
  })},
  async pdf(session,teacher,schoolYear,scope=null,options={}){
   const load=()=>tx(session,async(c,a)=>{
    const data=await select(c,a,teacher,schoolYear,scope,true),owner=data.teachers.find(t=>t.id===data.teacher);if(!owner)fail(404,'Teacher unavailable');
    const stage=boundRoster?(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload:null;
    return pdfInput(c,a,data,owner,schoolYear,scope,professionalText(stage?.school||stage?.schoolName)||'المدرسة');
   });return renderCurrent(load,options);
  },
  async supervisorPdf(session,teacher,schoolYear,scope,options={}){
   const p=require('./supervisor-portfolio-policy.cjs');
   const load=()=>p.tx(pool,session,scope,schoolYear,async(c,a)=>{
    const target=await p.selected(c,a,teacher,'teacher');
    // Use the same evidence selection as the teacher's own dated portfolio.
    const data=await evidence(c,a,teacher,schoolYear,scope);
    return pdfInput(c,a,data,target.owner,schoolYear,scope,target.schoolName);
   });return renderCurrent(load,options);
  },
  upload(session,b,scope=null){return tx(session,async(c,a)=>{
    if(a.role!=='teacher')fail(403,'Teacher only');
    if(!b||b.expectedAccount!==a.id||!uuid(b.id)||!text(b.title,160))fail(400,'Invalid upload');
    year(b.year);if(selectionPolicy&&!scope)fail(409,'اختر الفصل الدراسي المعتمد.');validateTermYear(scope,b.year);if(scope)await academic.lockCurrent(c,a,scope,scope.from,scope.to);if(!Number.isInteger(b.category)||!Number.isInteger(b.subcategory)||b.category<1||b.category>catalog.length||b.subcategory<1||b.subcategory>=catalog[b.category-1].length)fail(400,'Invalid requirement');
    const f=attachments.validate([b.file])[0];if(!['image/png','image/jpeg','application/pdf'].includes(f.type))fail(400,'Unsupported evidence');
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['teacher-portfolio',a.school,a.id,b.year,b.category,b.subcategory])]);
    const old=(await c.query('SELECT '+meta+' FROM hani_teacher_portfolio_evidence WHERE id=$1 AND school=$2 AND teacher=$3',[b.id,a.school,a.id])).rows[0];
    if(old){if(old.year!==b.year||old.category!==b.category||old.subcategory!==b.subcategory||old.title!==b.title.trim()||old.name!==f.name||old.mime!==f.type||old.sha256!==f.sha)fail(409,'Upload identity conflict');if(scope){const tag=await academic.objectTag(c,a,'portfolio',b.id);if(!academic.sameTerm(tag,scope))fail(409,'الشاهد محفوظ في المصدر السنوي أو في فصل آخر؛ لم يُكرر.');old.academicScope=tag;}return old}
    const count=(await c.query('SELECT count(*)::int AS n FROM hani_teacher_portfolio_evidence WHERE school=$1 AND teacher=$2 AND school_year=$3 AND category=$4 AND subcategory=$5',[a.school,a.id,b.year,b.category,b.subcategory])).rows[0].n;if(selectionPolicy){const pages=await require('./portfolio-evidence-selection.cjs').pageCount({mime:f.type,content:f.bytes}),current=(await selectedEvidence(c,a,a.id,b.year,scope,false,false)).rows.filter(r=>r.category===b.category&&r.subcategory===b.subcategory&&!r.automatic);if(pages>100||current.length>=3||current.reduce((n,r)=>n+r.selectedPages.length,0)+Math.min(pages,3)>3)fail(409,'الحد الأقصى ثلاث صفحات وثلاثة مرفقات لكل بند في الفصل. استبعد شاهدًا يدويًا قبل الإضافة أو اختر ملفًا أقصر.');if(count>=100)fail(409,'راجع أرشيف الشواهد قبل إضافة المزيد.');}else if(count>=5)fail(409,'اكتمل حد الشواهد لهذا البند (خمسة شواهد)');
    const q=await c.query('INSERT INTO hani_teacher_portfolio_evidence(id,school,teacher,school_year,category,subcategory,title,name,mime,sha256,content) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING '+meta,[b.id,a.school,a.id,b.year,b.category,b.subcategory,b.title.trim(),f.name,f.type,f.sha,f.bytes]);if(!q.rowCount)fail(409,'Upload identity conflict');const result=q.rows[0];if(scope)result.academicScope=await academic.tagObject(c,a,'portfolio',result.id,scope);return result
  })},
  file(session,id,scope=null,schoolYear=null,teacher=null){return tx(session,async(c,a)=>{if(selectionPolicy){year(schoolYear);validateTermYear(scope,schoolYear);const owner=a.role==='teacher'?a.id:teacher;if(!owner||!((await directory(c,a)).some(r=>r.id===owner)))fail(404,'الشاهد غير متاح.');const all=await selectedEvidence(c,a,owner,schoolYear,scope,false,a.role==='teacher'),allowed=[...all.rows,...(a.role==='teacher'?all.availableRows:[])].find(r=>r.id===id);if(!allowed)fail(404,'الشاهد غير متاح.');const original=(await candidateRows(c,a,owner,schoolYear,scope)).find(r=>r.id===id);if(!original)fail(404,'الشاهد غير متاح.');let content=await contentFor(c,a,owner,schoolYear,scope,original);if(a.role!=='teacher'&&original.mime==='application/pdf')content=await selection.restrictPdf(content,allowed.selectedPages);return {content,name:original.name,mime:original.mime,sha256:require('node:crypto').createHash('sha256').update(content).digest('hex')};}if(!uuid(id))fail(404,'Not found');if(scope){year(schoolYear);validateTermYear(scope,schoolYear);await academic.lockCurrent(c,a,scope,scope.from,scope.to);const tag=await academic.objectTag(c,a,'portfolio',id);if(tag&&!academic.sameTerm(tag,scope))fail(404,'الشاهد غير متاح في الفصل المختار.');}const q=await c.query("SELECT e.name,e.mime,e.content,e.sha256 FROM hani_teacher_portfolio_evidence e JOIN hani_sign_accounts t ON t.id=e.teacher AND t.school=e.school AND t.role='teacher' AND t.active=true WHERE e.id=$1 AND e.school=$2 AND ($3='manager' OR e.teacher=$4)"+(scope?' AND e.school_year=$5':''),[id,a.school,a.role,a.id,...(scope?[schoolYear]:[])]);if(!q.rowCount)fail(404,'Not found');return q.rows[0]})}
 }
}
module.exports={open};
