'use strict';
// No book content is uploaded or served. A reviewed release manifest pins exact
// official bytes; annotations are separate per authenticated teacher and term.
const crypto=require('node:crypto'),academic=require('./academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const subject=x=>String(x||'').normalize('NFKC').replace(/[\p{M}\p{Cf}\u0640]/gu,'').trim().replace(/^ال/,'');
const urlOk=x=>{try{const u=new URL(x);return u.protocol==='https:'&&u.hostname==='iencontent.ien.edu.sa'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/books\/[A-Za-z0-9._-]+\.pdf$/.test(u.pathname);}catch{return false;}};
const officialEvidence=x=>{try{const u=new URL(x);return u.protocol==='https:'&&['www.ien.edu.sa','www.moe.gov.sa','moe.gov.sa'].includes(u.hostname)&&!u.port&&!u.username&&!u.password;}catch{return false;}};
function catalog(input){
 if(!input||!Array.isArray(input.records)||input.records.length>1000)throw Error('Invalid catalogue');
 const seen=new Set();return input.records.map(r=>{
  if(!/^[0-9]{4}$/.test(r.academicEdition)||!Number.isInteger(r.grade)||r.grade<1||r.grade>6||!['لغتي','رياضيات','علوم'].includes(subject(r.subject))||!urlOk(r.fileUrl)||!officialEvidence(r.detailUrl)||typeof r.label!=='string'||r.label.length>150||typeof r.bookRole!=='string'||r.bookRole.length>80)throw Error('Invalid official catalogue entry');
  const valid=r.bytesVerified===true&&[1,2].includes(r.semester)&&/^[a-f0-9]{64}$/.test(r.sha256)&&Number.isInteger(r.pages)&&r.pages>0&&r.pages<=2000&&Number.isInteger(r.bytes)&&r.bytes>0&&r.bytes<=350000000&&officialEvidence(r.termEvidence)&&typeof r.reviewedAt==='string'&&Number.isFinite(Date.parse(r.reviewedAt));
  const id=sha(JSON.stringify([r.academicEdition,r.grade,subject(r.subject),r.bookRole,r.fileUrl,r.semester,valid?r.sha256:null]));
  if(seen.has(id))throw Error('Duplicate catalogue record');seen.add(id);
  const hints=valid?require('./reviewed-lesson-hints.json')[r.sha256]||[]:[];return Object.freeze({...r,id,status:valid?'verified':'pending',reviewedHints:hints.map(x=>({...x,allowedKinds:[...x.allowedKinds]}))});
 });
}
const defaultCatalogue=catalog(require('./curriculum-catalogue.json'));
function match(rows,assignment,scope){return rows.filter(r=>r.academicEdition===String(scope.academicYear)&&r.grade===assignment.grade&&subject(r.subject)===subject(assignment.subject)&&(!r.semester||r.semester===scope.semester));}
function validateInk(strokes){
 if(!Array.isArray(strokes)||strokes.length>400)fail(400,'عدد الخطوط كبير.');
 let count=0;for(const x of strokes){if(!x||!['#174eb0','#b91c1c','#16352a','#111827'].includes(x.color)||Object.keys(x).sort().join(',')!=='color,points,width'||!Number.isFinite(x.width)||x.width<0.001||x.width>0.02||!Array.isArray(x.points)||!x.points.length)fail(400,'بيانات القلم غير صالحة.');count+=x.points.length;for(const p of x.points)if(!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||n<0||n>1))fail(400,'موضع القلم خارج الصفحة.');}if(count>16000||Buffer.byteLength(JSON.stringify(strokes))>350000)fail(413,'حجم الملاحظات كبير.');return strokes;
}
function open(pool,{records=defaultCatalogue,today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date())}={}){
 async function tx(s,scope,fn,{managerRead=false}={}){const c=await pool.connect();try{await c.query('BEGIN');const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true AND role IN ('teacher','manager') FOR SHARE",[s.id])).rows[0];if(!a||a.school!==s.school||s.role!==a.role||(!managerRead&&a.role!=='teacher'))fail(403,'المكتبة الشخصية للمعلم فقط.');if(!scope)fail(409,'اختر الفصل الدراسي المعتمد.');await academic.lockCurrent(c,a,scope,scope.from,scope.to);const args=[a.school,String(scope.academicYear),Number(scope.semester),a.id];const result=await fn(c,a,args);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 async function assignments(c,a,scope){
  for(let weekday=0;weekday<5;weekday++)await c.query('SELECT pg_advisory_xact_lock_shared(hashtext($1),18400+$2::integer)',[a.school,weekday]);
  const date=today()<scope.from?scope.from:today()>scope.to?scope.to:today();
  const yearStart=(await c.query("SELECT from_day::text AS day FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=1 FOR SHARE",[a.school,String(scope.academicYear)])).rows[0]?.day;if(!yearStart)fail(409,"لم يعتمد بداية العام الدراسي.");
  const q=(await c.query("SELECT DISTINCT ON(grade,section,weekday) grade,section,weekday,periods FROM hani_class_timetable WHERE school=$1 AND effective BETWEEN $2::date AND $3::date ORDER BY grade,section,weekday,effective DESC",[a.school,yearStart,date])).rows;
  const active=new Set((await c.query("SELECT s.id FROM hani_sign_accounts s JOIN hani_staff_account_bindings b ON b.school=s.school AND b.account=s.id WHERE s.school=$1 AND s.active AND s.role='teacher' FOR SHARE OF s",[a.school])).rows.map(x=>x.id));
  const groups=new Map();for(const r of q)for(const p of r.periods||[]){if(!['لغتي','رياضيات','علوم'].includes(subject(p.subject)))continue;const k=JSON.stringify([r.grade,r.section,subject(p.subject)]);if(!groups.has(k))groups.set(k,{grade:Number(r.grade),section:r.section,subject:p.subject,teachers:new Set()});groups.get(k).teachers.add(p.teacher||'');}return [...groups.values()].filter(g=>g.teachers.size===1&&[...g.teachers].every(t=>active.has(t))&&(a.role==='manager'||g.teachers.has(a.id))).map(({grade,section,subject,teachers})=>({grade,section,subject,...(a.role==='manager'?{teacher:[...teachers][0]}:{})}));
 }
 async function authorize(c,a,scope,id,page){const book=records.find(r=>r.id===id&&r.status==='verified'&&r.semester===scope.semester);if(!book||!(await assignments(c,a,scope)).some(x=>match([book],x,scope).length))fail(404,'الكتاب غير متاح لتكليفك أو لم يعتمد مصدره.');if(!Number.isInteger(page)||page<1||page>book.pages)fail(400,'رقم الصفحة خارج الكتاب.');return book;}
 return {
  list(s,scope){return tx(s,scope,async(c,a,args)=>{
   const assigned=await assignments(c,a,scope),base={account:a.id,role:a.role,academicYear:args[1],semester:args[2],officialService:'https://www.moe.gov.sa/ar/services/unified-services-guide/courses'};
   if(a.role==='teacher')return {...base,assignments:assigned.map(x=>({...x,books:match(records,x,scope)}))};
   const grades=[...new Set([1,2,5,6,...assigned.map(x=>x.grade)])].sort((a,b)=>a-b),slots=grades.flatMap(grade=>['لغتي','الرياضيات','العلوم'].map(material=>{const books=match(records,{grade,subject:material},scope),teachers=assigned.filter(x=>x.grade===grade&&subject(x.subject)===subject(material)),sections=[...new Set(teachers.map(x=>x.section))].sort();const verifiedBooks=books.filter(r=>r.status==='verified').map(r=>({id:r.id,label:r.label,bookRole:r.bookRole,fileUrl:r.fileUrl,detailUrl:r.detailUrl,termEvidence:r.termEvidence,academicEdition:r.academicEdition,semester:r.semester,sha256:r.sha256,bytes:r.bytes,pages:r.pages,reviewedAt:r.reviewedAt}));return {grade,subject:material,verified:verifiedBooks.length,pending:books.filter(r=>r.status!=='verified').length,assignedTeachers:new Set(teachers.map(x=>x.teacher)).size,sections,verifiedBooks};}));return {...base,slots};
  },{managerRead:true});},
  check(s,scope,b){return tx(s,scope,async(c,a)=>{
   if(!b||Object.keys(b).sort().join(',')!=='bytes,expectedAccount,grade,pages,section,sha256,subject'||b.expectedAccount!==a.id||!Number.isInteger(b.grade)||typeof b.section!=='string'||typeof b.subject!=='string'||!Number.isInteger(b.bytes)||b.bytes<1||b.bytes>350000000||!Number.isInteger(b.pages)||b.pages<1||b.pages>2000||typeof b.sha256!=='string'||!/^[a-f0-9]{64}$/.test(b.sha256))fail(400,'بيانات فحص ملف PDF غير صالحة.');
   const assignment=(await assignments(c,a,scope)).find(x=>x.grade===b.grade&&x.section===b.section&&subject(x.subject)===subject(b.subject));if(!assignment)fail(403,'الصف أو المادة ليست من جدولك المعتمد.');
   const scoped=match(records,assignment,scope).filter(x=>x.status==='verified'),known=records.filter(x=>x.status==='verified'&&x.sha256===b.sha256),verified=scoped.find(x=>x.sha256===b.sha256&&x.bytes===b.bytes&&x.pages===b.pages);
   if(verified)return {status:'verified',book:verified,latestVerified:false};
   if(known.length||scoped.length)return {status:'not-matched',latestVerified:false};
   return {status:'pending',latestVerified:false};
  });},
  read(s,scope,id,page){return tx(s,scope,async(c,a,args)=>{await authorize(c,a,scope,id,page);return (await c.query('SELECT revision,strokes FROM hani_curriculum_ink WHERE school=$1 AND academic_year=$2 AND semester=$3 AND teacher=$4 AND book_id=$5 AND page=$6 ORDER BY revision DESC LIMIT 1',[...args,id,page])).rows[0]||{revision:0,strokes:[]};});},
  save(s,scope,b){return tx(s,scope,async(c,a,args)=>{
   if(!b||b.expectedAccount!==a.id||Object.keys(b).sort().join(',')!=='bookId,expectedAccount,expectedRevision,page,strokes'||!Number.isInteger(b.expectedRevision)||b.expectedRevision<0)fail(403,'الحساب أو مرجع الحفظ غير صالح.');
   await authorize(c,a,scope,b.bookId,b.page);validateInk(b.strokes);
   const key=[...args,b.bookId,b.page];await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['curriculum-ink',...key])]);
   const old=(await c.query('SELECT revision,strokes FROM hani_curriculum_ink WHERE school=$1 AND academic_year=$2 AND semester=$3 AND teacher=$4 AND book_id=$5 AND page=$6 ORDER BY revision DESC LIMIT 1',key)).rows[0];
   if(JSON.stringify(old?.strokes||[])===JSON.stringify(b.strokes))return old||{revision:0,strokes:[]};
   if((old?.revision||0)!==b.expectedRevision)fail(409,'تغيرت الصفحة في جهاز آخر؛ أعد فتحها قبل الحفظ.');
   if(b.expectedRevision>=1000)fail(413,'بلغت الصفحة حد المراجعات.');
   return (await c.query('INSERT INTO hani_curriculum_ink(school,academic_year,semester,teacher,book_id,page,revision,strokes) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING revision,strokes',[...key,b.expectedRevision+1,JSON.stringify(b.strokes)])).rows[0];
  });}
 };
}
module.exports={open,catalog,match,urlOk,officialEvidence,validateInk,defaultCatalogue};
