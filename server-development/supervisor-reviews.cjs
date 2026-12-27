'use strict';
// Optional supervisor attestation, separate from sequential approval and immutable archive.
const {createHash}=require('node:crypto'),{PDFDocument}=require('pdf-lib'),policy=require('./sequential-policy.cjs'),oversight=require('./supervisor-record-access.cjs'),render=require('./accountability-pdf.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const sha=b=>createHash('sha256').update(b).digest('hex');
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=v=>sha(JSON.stringify(canonical(v)));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const normalizeName=v=>{if(typeof v!=='string'||/[\p{Cc}\p{Cf}]/u.test(v))fail(400,'أدخل اسم المشرف');const n=v.normalize('NFKC').trim().replace(/\s+/g,' ');if(!n||!/[\p{L}\p{N}]/u.test(n)||[...n].length>120)fail(400,'اسم المشرف غير صالح');return n};
const normalizeTitle=v=>{if(v===undefined)return 'المشرف التربوي';if(typeof v!=='string'||/[\p{Cc}\p{Cf}]/u.test(v))fail(400,'أدخل الصفة الوظيفية');const n=v.normalize('NFKC').trim().replace(/\s+/g,' ');if(!n||!/[\p{L}\p{N}]/u.test(n)||[...n].length>70)fail(400,'الصفة الوظيفية غير صالحة');return n};
const nameKey=n=>n.normalize('NFKC').replace(/[\u0640\u064b-\u065f]/g,'').toLowerCase();
const inkOf=v=>{if(!policy.validInk(v)||v.legacy)fail(400,'أضف توقيعًا بخط اليد');return {version:1,strokes:v.strokes.map(s=>({width:s.width,points:s.points.map(([x,y])=>[x,y])}))}};
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const recordDigest=r=>{const {history,readGrants,supervisorVisibility,supervisorExclusions,...snapshot}=r;return digest(snapshot)};
const reviewPayload=r=>({id:r.id,record:r.record,school:r.school,version:r.version,actor:r.actor,declaredName:r.declared_name,...(r.declared_title==null?{}:{declaredTitle:r.declared_title}),recordTitle:r.record_title,ink:r.ink,reviewedAt:new Date(r.reviewed_at).toISOString(),documentDigest:r.document_digest,archiveDigest:r.archive_digest??null});
function view(r){const x=reviewPayload(r);if(digest(x)!==r.review_digest)fail(409,'Review integrity conflict');return {...x,declaredTitle:x.declaredTitle||'المشرف التربوي',reviewDigest:r.review_digest}}
function pdfHtml(r){
 const v=view(r);
 return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{size:210mm 25mm;margin:0}body{margin:0 12mm;color:#184a3b;font:11pt/1.2 "Noto Naskh Arabic","DejaVu Sans",sans-serif}.line{border-top:1pt solid #80b3a2;display:table;width:100%;table-layout:fixed;padding-top:1mm}.person,.ink{display:table-cell;vertical-align:middle;width:50%;height:20mm;text-align:center}.person strong,.person span{display:block;overflow-wrap:anywhere}.ink svg{width:60mm;height:19mm;direction:ltr}</style><body><div class="line"><div class="person"><strong>'+safe(v.declaredTitle)+'</strong><span>'+safe(v.declaredName)+'</span></div><div class="ink">'+render.vectors({ink:v.ink})+'</div></div></body></html>';
}
function exactSnapshot(r,row){const snapshot=[r,...(r.history||[]).map(h=>h.snapshot)].find(v=>v.version===row.version&&recordDigest(v)===row.document_digest);if(!snapshot)fail(409,'إثبات الاطلاع محفوظ، لكن النسخة المطابقة غير متاحة للمعاينة.');return snapshot;}
async function humanSource(snapshot,original){
 if(original){
  if(snapshot.accountability?.schema===1||snapshot.paperAttendance?.schema===1)return require('./redacted-approved-pdf.cjs').approved(snapshot,original);
  const human=require('./sequential-pdf.cjs');if(human.hasNativeHumanSource(snapshot,{positioned:true}))return human.humanApproved(snapshot,{positioned:true});
  return original.pdf;
 }
 if(snapshot.cleanDocument&&snapshot.cleanDocument.kind!=='meeting')return require('./clean-document-pdf.cjs').render(snapshot,{preview:true});
 if(/^v5-meeting-[a-f0-9]{64}$/.test(snapshot.id)){const bytes=await require('./v5-meeting-identity.cjs').identityPdf(snapshot,{preview:true});if(bytes)return bytes;}
 if(snapshot.accountability?.schema===1)return render.renderHtml(render.formHtml(snapshot,{preview:true,includeCivilId:false}));
 if(snapshot.paperAttendance?.schema===1)return render.renderHtml(require('./paper-attendance-pdf.cjs').formHtml(snapshot,{preview:true,includeCivilId:false}));
 if(/^(?:absence|paper-attendance)-/.test(snapshot.id))fail(409,'تعذر عرض النموذج السابق بأمان.');
 if(snapshot.source)return require('./sequential-pdf.cjs').previewSourceRecord(snapshot);
 if(/^v5-editorial-[a-f0-9]{64}$/.test(snapshot.id))return render.renderHtml(require('./v5-editorial-pdf.cjs').editorialHtml(snapshot,{preview:true}));
 if(snapshot.appreciation?.schema===1)return render.renderHtml(require('./appreciation-preview.cjs').previewHtml(snapshot));
 if(typeof snapshot.body==='string'&&snapshot.body.trim())return render.renderHtml(require('./plain-request-preview.cjs').requestHtml(snapshot));
 fail(409,'إثبات الاطلاع محفوظ. افتح المستند المعتمد للمعاينة المدمجة.');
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
 async function sourceFor(c,a,r,row){const snapshot=exactSnapshot(r,row);const original=row.archive_digest?await archive(c,r.id,row.version,row.archive_digest):null;
  if(original&&(!policy.verify(snapshot)||original.approval_digest!==snapshot.approval.digest))fail(409,'Archive approval conflict');return {row,snapshot,original};}
 async function compose(load){
  const initial=await load();if(!initial)return null;
  const key=['supervisor-reviewed-human-v2',initial.row.review_digest,initial.original?.byte_digest||null,recordDigest(initial.snapshot)];
  const bytes=await require('./private-pdf-cache.cjs').render(key,async()=>{const source=await humanSource(initial.snapshot,initial.original),footer=await render.renderHtml(pdfHtml(initial.row));return require('./official-footer-pdf.cjs').appendFooter(source,footer,{title:initial.row.record_title,timestamp:new Date(initial.row.reviewed_at).toISOString()});});
  const after=await load();if(!after||after.row.review_digest!==initial.row.review_digest||after.original?.byte_digest!==initial.original?.byte_digest||recordDigest(after.snapshot)!==recordDigest(initial.snapshot))fail(409,'تغير المستند؛ أعد فتح المعاينة.');
  return bytes;
 }
 return {
  list(session,id){return tx(async c=>{const {a,r}=await access(c,session,id);const rows=(await c.query("SELECT * FROM hani_sign_supervisor_reviews WHERE school=$1 AND record=$2 AND ($3='manager' OR actor=$4) ORDER BY version DESC,reviewed_at DESC,id",[a.school,id,a.role,a.id])).rows;return {record:id,recordVersion:r.version,account:a.id,role:a.role,school:a.school,rows:rows.map(view)}})},
  sign(session,id,b){return tx(async c=>{
   const {a,r}=await access(c,session,id,true);if(r.cancelled)fail(409,'لا يمكن توقيع الاطلاع على مستند ملغى');
   if(!b||Object.keys(b).some(k=>!['requestId','version','expectedAccount','name','title','ink'].includes(k))||typeof b.requestId!=='string'||!uuid.test(b.requestId)||b.expectedAccount!==a.id||!Number.isSafeInteger(b.version)||b.version<1)fail(400,'Invalid review request');
   const name=normalizeName(b.name),title=normalizeTitle(b.title),key=nameKey(name),ink=inkOf(b.ink),requestId=b.requestId.toLowerCase();
   const old=(await c.query('SELECT * FROM hani_sign_supervisor_reviews WHERE id=$1 AND school=$2 AND record=$3 AND actor=$4',[requestId,a.school,id,a.id])).rows[0];
   if(old){const v=view(old);if(v.record!==id||v.school!==a.school||v.actor!==a.id||v.version!==b.version||v.declaredName!==name||v.declaredTitle!==title||digest(v.ink)!==digest(ink))fail(409,'Review request conflict');return v}
   if(r.version!==b.version)fail(409,'تغير إصدار المستند، افتح الإصدار الحالي قبل التوقيع');
   const previous=(await c.query('SELECT id FROM hani_sign_supervisor_reviews WHERE record=$1 AND version=$2 AND actor=$3 AND declared_name_key=$4',[id,r.version,a.id,key])).rows[0];if(previous)fail(409,'سبق حفظ توقيع بهذا الاسم لهذا الإصدار؛ لا يُستبدل التوقيع');
   let archiveDigest=null;if(r.approval){const file=await archive(c,id,r.version);if(file.approval_digest!==r.approval.digest)fail(409,'Archive approval conflict');archiveDigest=file.byte_digest}
   const row={id:requestId,record:id,school:a.school,version:r.version,actor:a.id,declared_name:name,declared_name_key:key,declared_title:title,record_title:oversight.title(r),ink,reviewed_at:new Date().toISOString(),document_digest:recordDigest(r),archive_digest:archiveDigest};row.review_digest=digest(reviewPayload(row));
   const result=await c.query('INSERT INTO hani_sign_supervisor_reviews(id,record,school,version,actor,declared_name,declared_name_key,declared_title,record_title,ink,reviewed_at,document_digest,archive_digest,review_digest) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14) ON CONFLICT DO NOTHING RETURNING *',[row.id,row.record,row.school,row.version,row.actor,row.declared_name,row.declared_name_key,row.declared_title,row.record_title,JSON.stringify(row.ink),row.reviewed_at,row.document_digest,row.archive_digest,row.review_digest]);
   if(!result.rowCount)fail(409,'Review already exists; reload');await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,'supervisor-review',r.version]);return view(result.rows[0]);
  })},
  authorize(session,id,reviewId){return tx(async c=>{const {a}=await access(c,session,id);await find(c,a,id,reviewId);return true})},
  async pdf(session,id,reviewId){return compose(()=>tx(async c=>{const {a,r}=await access(c,session,id);return sourceFor(c,a,r,await find(c,a,id,reviewId));}));},
  // The current ordinary display shows only the latest permitted review of
  // exactly the current version. Every older review remains a separately
  // selectable item in the existing review history, never another page.
  async currentPdf(session,id,version){
   return compose(()=>tx(async c=>{const {a,r}=await access(c,session,id);if(r.cancelled||!r.approval||(version!==undefined&&r.version!==version))return null;
    const row=(await c.query("SELECT * FROM hani_sign_supervisor_reviews WHERE school=$1 AND record=$2 AND version=$3 AND ($4='manager' OR actor=$5) ORDER BY reviewed_at DESC,id LIMIT 1",[a.school,id,r.version,a.role,a.id])).rows[0];
    if(!row)return null;view(row);return sourceFor(c,a,r,row);
   }));
  },
  // Explicit manager-only official identity export. Supplied bytes are from
  // the existing protected export route, never from the caller or shared
  // derivative cache. Do not reuse redacted view bytes for this operation.
  async officialExportFooter(session,id,version,exportBytes){
   const load=()=>tx(async c=>{const {a,r}=await access(c,session,id);if(a.role!=='manager')fail(403,'Manager only');if(r.cancelled||!r.approval||r.version!==version)return null;
    const row=(await c.query("SELECT * FROM hani_sign_supervisor_reviews WHERE school=$1 AND record=$2 AND version=$3 ORDER BY reviewed_at DESC,id LIMIT 1",[a.school,id,version])).rows[0];if(!row)return null;view(row);return sourceFor(c,a,r,row);});
   const initial=await load();if(!initial)return exportBytes;const footer=await render.renderHtml(pdfHtml(initial.row)),bytes=await require('./official-footer-pdf.cjs').appendFooter(exportBytes,footer,{title:initial.row.record_title,timestamp:new Date(initial.row.reviewed_at).toISOString()});
   const after=await load();if(!after||after.row.review_digest!==initial.row.review_digest||after.original?.byte_digest!==initial.original?.byte_digest||recordDigest(after.snapshot)!==recordDigest(initial.snapshot))fail(409,'تغير المستند؛ أعد تصديره.');
   return bytes;
  }


 }
}
module.exports={open,pdfHtml,recordDigest};
