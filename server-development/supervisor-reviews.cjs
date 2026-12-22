'use strict';
// Optional supervisor attestation, separate from sequential approval and immutable archive.
const {createHash}=require('node:crypto'),{PDFDocument}=require('pdf-lib'),policy=require('./sequential-policy.cjs'),oversight=require('./supervisor-record-access.cjs'),render=require('./accountability-pdf.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const sha=b=>createHash('sha256').update(b).digest('hex');
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=v=>sha(JSON.stringify(canonical(v)));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const normalizeName=v=>{if(typeof v!=='string'||/[\p{Cc}\p{Cf}]/u.test(v))fail(400,'أدخل اسم المشرف');const n=v.normalize('NFKC').trim().replace(/\s+/g,' ');if(!n||!/[\p{L}\p{N}]/u.test(n)||[...n].length>120)fail(400,'اسم المشرف غير صالح');return n};
const nameKey=n=>n.normalize('NFKC').replace(/[\u0640\u064b-\u065f]/g,'').toLowerCase();
const inkOf=v=>{if(!policy.validInk(v)||v.legacy)fail(400,'أضف توقيعًا بخط اليد');return {version:1,strokes:v.strokes.map(s=>({width:s.width,points:s.points.map(([x,y])=>[x,y])}))}};
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const recordDigest=r=>{const {history,readGrants,supervisorVisibility,supervisorExclusions,...snapshot}=r;return digest(snapshot)};
const reviewPayload=r=>({id:r.id,record:r.record,school:r.school,version:r.version,actor:r.actor,declaredName:r.declared_name,recordTitle:r.record_title,ink:r.ink,reviewedAt:new Date(r.reviewed_at).toISOString(),documentDigest:r.document_digest,archiveDigest:r.archive_digest??null});
function view(r){const x=reviewPayload(r);if(digest(x)!==r.review_digest)fail(409,'Review integrity conflict');return {...x,reviewDigest:r.review_digest}}
function pdfHtml(r){
 const v=view(r),date=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'}).format(new Date(v.reviewedAt));
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{size:A4;margin:12mm}body{margin:0;font:11.5pt/1.30 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#184a3b}header{border-bottom:1pt solid #80b3a2;padding-bottom:2mm;text-align:center}header img{width:22mm}h1{font-size:21pt;margin:.1em 0}header p{margin:1mm 0 2mm;font-size:10pt}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{padding:1.4mm 2mm;border:1px solid #a6c7bb;text-align:right;overflow-wrap:anywhere}th{width:32%;background:#edf6f1}section{margin:4mm 0;padding:3mm;border:1pt solid #80b3a2;text-align:center}section svg{width:64mm;height:24mm}small{font-size:8pt;line-height:1.15;overflow-wrap:anywhere}bdi{direction:ltr;overflow-wrap:anywhere}</style><body><header><img src="'+render.logo+'" alt="وزارة التعليم"><h1>إثبات اطلاع المشرف وتوقيعه</h1><p>ملحق مستقل مرتبط بالإصدار المحدد، وليس اعتمادًا جديدًا أو تعديلًا للتوقيعات الأصلية.</p></header><table>'+
 [['السجل',safe(v.recordTitle)],['مرجع المستند','<bdi>'+safe(v.record)+'</bdi>'],['الإصدار المراجع',safe(v.version)],['اسم المشرف (كتبه بنفسه)',safe(v.declaredName)],['الحساب المخوّل بالتوقيع','<bdi>'+safe(v.actor)+'</bdi>'],['وقت المراجعة',safe(date)],['حالة المستند',v.archiveDigest?'نسخة معتمدة محفوظة في الأرشيف':'نسخة غير معتمدة وقت المراجعة']].map(([k,x])=>'<tr><th>'+k+'</th><td>'+x+'</td></tr>').join('')+'</table><section><strong>توقيع المشرف للاطلاع فقط</strong><br>'+render.vectors({ink:v.ink})+'</section><small>معرّف الإثبات: <bdi>'+safe(v.id)+'</bdi><br>بصمة المستند: <bdi>'+safe(v.documentDigest)+'</bdi><br>'+(v.archiveDigest?'بصمة PDF المعتمد الأصلي: <bdi>'+safe(v.archiveDigest)+'</bdi><br>':'')+'بصمة إثبات المراجعة: <bdi>'+safe(v.reviewDigest)+'</bdi></small></body></html>';
}
function open(pool){
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 async function access(c,session,id,write=false){
  const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE",[session.id])).rows[0];
  if(!a)fail(401,'Unauthorized');if(!['manager','supervisor'].includes(a.role)||(write&&a.role!=='supervisor'))fail(403,'Supervisor review access denied');
  const r=(await c.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2 '+(write?'FOR UPDATE':'FOR SHARE'),[id,a.school])).rows[0]?.state;
  if(!r||(a.role==='supervisor'&&!oversight.canRead(a,r)))fail(404,'Not found');
  if(r.approval&&!policy.verify(r))fail(409,'Approval integrity conflict');return {a,r};
 }
 async function archive(c,id,version,expected=null){
  const q=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,version])).rows[0];
  if(!q||sha(q.pdf)!==q.byte_digest||(expected&&expected!==q.byte_digest))fail(409,'Archive integrity conflict');return q;
 }
 async function find(c,a,id,reviewId){
  if(!uuid.test(reviewId))fail(404,'Not found');const q=(await c.query("SELECT * FROM hani_sign_supervisor_reviews WHERE school=$1 AND record=$2 AND id=$3 AND ($4='manager' OR actor=$5)",[a.school,id,reviewId,a.role,a.id])).rows[0];if(!q)fail(404,'Not found');view(q);return q;
 }
 return {
  list(session,id){return tx(async c=>{const {a,r}=await access(c,session,id);const rows=(await c.query("SELECT * FROM hani_sign_supervisor_reviews WHERE school=$1 AND record=$2 AND ($3='manager' OR actor=$4) ORDER BY version DESC,reviewed_at DESC,id",[a.school,id,a.role,a.id])).rows;return {record:id,recordVersion:r.version,account:a.id,role:a.role,school:a.school,rows:rows.map(view)}})},
  sign(session,id,b){return tx(async c=>{
   const {a,r}=await access(c,session,id,true);if(r.cancelled)fail(409,'لا يمكن توقيع الاطلاع على مستند ملغى');
   if(!b||Object.keys(b).some(k=>!['requestId','version','expectedAccount','name','ink'].includes(k))||typeof b.requestId!=='string'||!uuid.test(b.requestId)||b.expectedAccount!==a.id||!Number.isSafeInteger(b.version)||b.version<1)fail(400,'Invalid review request');
   const name=normalizeName(b.name),key=nameKey(name),ink=inkOf(b.ink),requestId=b.requestId.toLowerCase();
   const old=(await c.query('SELECT * FROM hani_sign_supervisor_reviews WHERE id=$1 AND school=$2 AND record=$3 AND actor=$4',[requestId,a.school,id,a.id])).rows[0];
   if(old){const v=view(old);if(v.record!==id||v.school!==a.school||v.actor!==a.id||v.version!==b.version||v.declaredName!==name||digest(v.ink)!==digest(ink))fail(409,'Review request conflict');return v}
   if(r.version!==b.version)fail(409,'تغير إصدار المستند، افتح الإصدار الحالي قبل التوقيع');
   const previous=(await c.query('SELECT id FROM hani_sign_supervisor_reviews WHERE record=$1 AND version=$2 AND actor=$3 AND declared_name_key=$4',[id,r.version,a.id,key])).rows[0];if(previous)fail(409,'سبق حفظ توقيع بهذا الاسم لهذا الإصدار؛ لا يُستبدل التوقيع');
   let archiveDigest=null;if(r.approval){const file=await archive(c,id,r.version);if(file.approval_digest!==r.approval.digest)fail(409,'Archive approval conflict');archiveDigest=file.byte_digest}
   const row={id:requestId,record:id,school:a.school,version:r.version,actor:a.id,declared_name:name,declared_name_key:key,record_title:oversight.title(r),ink,reviewed_at:new Date().toISOString(),document_digest:recordDigest(r),archive_digest:archiveDigest};row.review_digest=digest(reviewPayload(row));
   const result=await c.query('INSERT INTO hani_sign_supervisor_reviews(id,record,school,version,actor,declared_name,declared_name_key,record_title,ink,reviewed_at,document_digest,archive_digest,review_digest) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13) ON CONFLICT DO NOTHING RETURNING *',[row.id,row.record,row.school,row.version,row.actor,row.declared_name,row.declared_name_key,row.record_title,JSON.stringify(row.ink),row.reviewed_at,row.document_digest,row.archive_digest,row.review_digest]);
   if(!result.rowCount)fail(409,'Review already exists; reload');await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,'supervisor-review',r.version]);return view(result.rows[0]);
  })},
  authorize(session,id,reviewId){return tx(async c=>{const {a}=await access(c,session,id);await find(c,a,id,reviewId);return true})},
  async pdf(session,id,reviewId){
   const {row,original}=await tx(async c=>{const {a}=await access(c,session,id);const row=await find(c,a,id,reviewId);const original=row.archive_digest?(await archive(c,id,row.version,row.archive_digest)).pdf:null;return {row,original}});
   const sidecar=await render.renderHtml(pdfHtml(row));if(!original)return sidecar;
   // A derived copy of the exact archived version + supplemental page(s).
   // The authoritative archived PDF bytes are never replaced or mutated.
   const combined=await PDFDocument.load(original,{updateMetadata:false}),extra=await PDFDocument.load(sidecar,{updateMetadata:false});for(const page of await combined.copyPages(extra,extra.getPageIndices()))combined.addPage(page);return Buffer.from(await combined.save({useObjectStreams:false}));
  }
 }
}
module.exports={open,pdfHtml,recordDigest};
