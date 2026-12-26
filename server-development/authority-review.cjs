'use strict';
const {randomUUID,createHash}=require('node:crypto'),A=require('./school-authority.cjs'),stamp=require('./approval-stamp.cjs'),policy=require('./sequential-policy.cjs'),terms=require('./academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const hash=b=>createHash('sha256').update(b).digest('hex');
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const name=v=>String(v??'').trim().replace(/[12][0-9]{9}/g,'').replace(/[١٢][٠-٩]{9}/g,'').slice(0,180);
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
const keyPattern=/^[a-zA-Z0-9_-]{1,180}$/;
function request(b,issue=false){if(!b||Array.isArray(b)||typeof b!=='object')fail(400,'حدد السجل.');const fields=issue?['expectedAccount','sourceKind','sourceKey','sourceVersion','ink','stampRevision']:['expectedAccount','sourceKind','sourceKey','sourceVersion'];if(Object.keys(b).some(k=>!fields.includes(k))||fields.some(k=>!Object.hasOwn(b,k))||!['record','student-day'].includes(b.sourceKind)||typeof b.sourceKey!=='string'||!(b.sourceKind==='record'?keyPattern:datePattern).test(b.sourceKey)||!Number.isSafeInteger(b.sourceVersion)||b.sourceVersion<1)fail(400,'حدد السجل والإصدار.');return b;}
function dto(r){return {id:r.id,sourceKind:r.source_kind,sourceKey:r.source_key,sourceVersion:r.source_version,reviewedAt:r.created_at};}
function validReceipt(r,a,scope){return A.validReceipt(r)&&r.mode==='responsibility'&&r.school===a.school&&r.principalAccount===a.id&&r.academicYear===scope.academicYear&&Number(r.semester)===Number(scope.semester)&&['issue','approve'].includes(r.action);}
function receiptFrom(r){return r.paperAuthority||r.accountability?.decisionAuthority||r.cleanDocument?.authority||r.weeklyAuthority||null;}
function titleFrom(r){if(r.accountability)return 'مساءلة غياب المعلم';if(r.paperAttendance)return 'تعطل حضوري للمعلم';const k=r.cleanDocument?.kind;return k==='meeting'?'محضر اجتماع أو لجنة':k==='weekly'?'سجل متابعة الأعمال التحريرية':k==='assignment'?'قرار تكليف':k==='letter'?'خطاب مدرسي':'سجل مدرسي';}
async function verifiedSource(c,a,scope,b){
 let receipt,sourceDigest,title,day;
 if(b.sourceKind==='record'){
  const record=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR SHARE',[a.school,b.sourceKey])).rows[0]?.state;
  if(!record||record.version!==b.sourceVersion||record.cancelled||!policy.verify(record))fail(409,'حدد النسخة الحالية المكتملة.');
  if(!(await terms.filterRecords(c,a,scope,[record])).length)fail(404,'السجل خارج الفصل المحدد.');
  const archive=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[record.id,record.version])).rows[0];
  if(!archive||archive.approval_digest!==record.approval.digest||hash(archive.pdf)!==archive.byte_digest)fail(409,'تعذر التحقق من الأرشيف.');
  receipt=receiptFrom(record);sourceDigest=archive.byte_digest;title=titleFrom(record);
  day=record.accountability?.from||record.paperAttendance?.date||record.cleanDocument?.date||receipt?.effectiveDay;
 }else{
  await terms.lockCurrent(c,a,scope,b.sourceKey,b.sourceKey);
  const row=(await c.query('SELECT snapshot,pdf,byte_digest,closed_by FROM hani_student_day_archive WHERE school=$1 AND day=$2 AND revision=$3 AND reopened_at IS NULL FOR SHARE',[a.school,b.sourceKey,b.sourceVersion])).rows[0];
  const p=row?.snapshot?.directorProof;receipt=p?.authority;
  if(!row||!p||p.schema!==1||!policy.validInk(p.ink)||hash(row.pdf)!==row.byte_digest||p.authority?.actorAccount!==row.closed_by||p.authority?.target?.key!=='day:'+b.sourceKey||!stamp.validAuthoritySeal({school:a.school},p.seal,receipt))fail(409,'تعذر التحقق من الكشف المعتمد.');
  sourceDigest=row.byte_digest;title='كشف حضور وغياب الطلاب';day=b.sourceKey;
 }
 if(!validReceipt(receipt,a,scope)||!datePattern.test(day||''))fail(403,'الاعتماد اللاحق خاص بالسجل المكتمل بتكليف المسؤولية.');
 const g=(await c.query('SELECT id FROM hani_school_authority_grants WHERE id=$1 AND school=$2 AND issuer=$3 AND grantee=$4 AND mode=\'responsibility\' AND academic_year=$5 AND semester=$6',[receipt.grantId,a.school,a.id,receipt.actorAccount,scope.academicYear,scope.semester])).rows[0];
 if(!g)fail(403,'تعذر توثيق التكليف الأصلي.');
 return {receipt,sourceDigest,title,day};
}
function format(d,calendar){const parts=Object.fromEntries(new Intl.DateTimeFormat('ar-SA-u-ca-'+calendar+'-nu-arab',{timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(new Date(d+'T12:00:00Z')).map(x=>[x.type,x.value]));return '<bdi dir="ltr">'+esc(parts.year)+' / '+esc(parts.month)+' / '+esc(parts.day)+'</bdi>';}
function html(s){
 const pdf=require('./accountability-pdf.cjs');
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font-family:"Noto Sans Arabic",sans-serif;color:#163e36;font-size:12pt;line-height:1.65}h1,h2{margin:0;text-align:center}h1{font-size:18pt;color:#175542}.head{display:table;width:100%;border-bottom:2pt solid #19715d;padding:0 0 6mm}.head>div{display:table-cell;vertical-align:middle;width:50%;font-size:10.5pt}.logo{text-align:left}.logo img{width:38mm}.row{display:table;width:100%;border-bottom:1px solid #d3dfd8;padding:3mm 0}.row b,.row span{display:table-cell;vertical-align:middle}.row b{width:30%}.sign{display:table;width:100%;margin-top:10mm;text-align:center}.sign div{display:table-cell;vertical-align:top;width:50%}.seal img{max-width:42mm;max-height:36mm}.ink svg{max-width:100%;height:auto}</style><div class="head"><div>المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(s.schoolName)+'</div><div class="logo"><img src="'+pdf.logo+'" alt="شعار وزارة التعليم"></div></div><h1>اعتماد مدير المدرسة على السجل المسند</h1><div class="row"><b>السجل</b><span>'+esc(s.title)+'</span></div><div class="row"><b>تاريخ السجل</b><span>'+format(s.day,'islamic-umalqura')+' هـ &nbsp; '+format(s.day,'gregory')+' م</span></div><div class="row"><b>المكلّف المسؤول</b><span>'+esc(s.assigneeRole)+' / '+esc(s.assigneeName)+'</span></div><div class="row"><b>تاريخ الاعتماد</b><span>'+format(s.reviewDay,'islamic-umalqura')+' هـ &nbsp; '+format(s.reviewDay,'gregory')+' م</span></div><p>بعد الاطلاع على السجل المسند والمستندات المرتبطة به، تم اعتماده. يبقى السجل الأصلي وتواقيع المكلّف محفوظة دون تغيير.</p><div class="sign"><div class="ink">مدير المدرسة<br>'+esc(s.managerName)+'<br>'+pdf.vectors({ink:s.ink})+'</div><div class="seal">ختم المدرسة<br><img src="hani-pdf-stamp:school" alt="ختم المدرسة"></div></div></html>';
}
function open(pool){
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const x=await fn(c);await c.query('COMMIT');return x;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 async function actor(c,session,b,scope){const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND role='manager' AND active FOR SHARE",[session?.id||''])).rows[0];if(!a||b.expectedAccount!==a.id||!scope)fail(403,'مدير المدرسة فقط.');await terms.lockCurrent(c,a,scope,scope.from,scope.to);return a;}
 async function existing(c,a,b,scope){return (await c.query('SELECT id,source_kind,source_key,source_version,created_at,byte_digest,pdf,snapshot FROM hani_authority_reviews WHERE school=$1 AND reviewed_by=$2 AND academic_year=$3 AND semester=$4 AND source_kind=$5 AND source_key=$6 AND source_version=$7',[a.school,a.id,scope.academicYear,scope.semester,b.sourceKind,b.sourceKey,b.sourceVersion])).rows[0];}
 return {
  metadata(session,input,scope){return tx(async c=>{const b=request(input),a=await actor(c,session,b,scope),old=await existing(c,a,b,scope);if(old)return {eligible:false,review:dto(old)};try{await verifiedSource(c,a,scope,b);return {eligible:true,review:null};}catch(e){if([403,404,409].includes(e.status))return {eligible:false,review:null};throw e;}});},
  issue(session,input,scope){return tx(async c=>{const b=request(input,true),a=await actor(c,session,b,scope);await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[a.school+'|authority-review|'+b.sourceKind+'|'+b.sourceKey+'|'+b.sourceVersion]);const old=await existing(c,a,b,scope);if(old)fail(409,'السجل معتمد مسبقًا.');const source=await verifiedSource(c,a,scope,b),ink=require('./manager-identity.cjs').signature(b.ink);if(!ink?.strokes?.length)fail(400,'أضف توقيع المدير.');const seal=await stamp.saved(c,a,{stampRevision:b.stampRevision},{required:true});if(seal.schema!==1)fail(400,'اختر ختم المدرسة.');const manager=await require('./school-profile-pdf.cjs').profile(c,a);if(!manager.schoolName||!manager.directorName)fail(409,'أكمل بيانات المدرسة.');const reviewDay=(await c.query("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date::text AS day")).rows[0].day;const s={schema:1,title:source.title,day:source.day,schoolName:name(manager.schoolName),managerName:name(manager.directorName),assigneeName:name(source.receipt.actorName),assigneeRole:name(source.receipt.actorRole),reviewDay,ink,seal,authority:source.receipt,sourceDigest:source.sourceDigest};const bytes=await require('./accountability-pdf.cjs').renderHtml(html(s),{priority:'official',schoolStamp:{type:'image/png',data:seal.data}});const row=(await c.query('INSERT INTO hani_authority_reviews(id,school,source_kind,source_key,source_version,source_digest,academic_year,semester,grant_id,reviewed_by,snapshot,pdf,byte_digest) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id,source_kind,source_key,source_version,created_at',[randomUUID(),a.school,b.sourceKind,b.sourceKey,b.sourceVersion,source.sourceDigest,scope.academicYear,scope.semester,source.receipt.grantId,a.id,JSON.stringify(s),bytes,hash(bytes)])).rows[0];return dto(row);});},
  pdf(session,input,scope){return tx(async c=>{const b=request(input),a=await actor(c,session,b,scope),row=await existing(c,a,b,scope);if(!row||hash(row.pdf)!==row.byte_digest||!validReceipt(row.snapshot?.authority,a,scope)||!stamp.valid({school:a.school},row.snapshot.seal,a.id))fail(404,'الاعتماد غير متاح.');return row.pdf;});}
 };
}
module.exports={open,html};
