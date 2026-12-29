'use strict';
// Shared policy for a director or teacher. It selects references, not mutations
// of source records. Storage, authorization and PDF delivery are separate.
const {createHash}=require('node:crypto');
const {PDFDocument}=require('pdf-lib');
const MAX_PAGES=3,MAX_FILES=3;
const sha=b=>createHash('sha256').update(b).digest('hex');
const text=(v,n=256)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(v);
function fail(status,message){throw Object.assign(Error(message),{status});}
function scopeKey({school,owner,academicYear,semester,category,subcategory,source}){
 if(!text(school)||!text(owner)||!/^\d{4}$/.test(academicYear)||![1,2].includes(Number(semester))||!Number.isInteger(category)||category<1||!Number.isInteger(subcategory)||subcategory<1||!text(source))fail(400,'مرجع الشاهد أو الفصل غير صحيح.');
 return sha(JSON.stringify(['portfolio-source-v1',school,owner,academicYear,Number(semester),category,subcategory,source]));
}
function validatePages(v,count){if(v===null||v===undefined)return null;if(!Array.isArray(v)||!v.length||v.length>MAX_PAGES||v.some((x,i)=>!Number.isSafeInteger(x)||x<1||x>count||i!==v.indexOf(x)))fail(400,'حدد من صفحة واحدة إلى ثلاث صفحات مختلفة وصالحة.');return [...v].sort((a,b)=>a-b);}
async function pageCount({mime,content}){
 if(!Buffer.isBuffer(content)||!content.length)fail(422,'تعذر مطابقة الشاهد بالأصل.');
 if(mime==='image/png'||mime==='image/jpeg')return 1;
 if(mime!=='application/pdf')fail(400,'نوع الشاهد غير مدعوم.');
 let n;try{n=(await PDFDocument.load(content,{ignoreEncryption:false,updateMetadata:false})).getPageCount()}catch{fail(422,'تعذر قراءة صفحات الشاهد؛ الأصل محفوظ.');}
 if(!Number.isSafeInteger(n)||n<1)fail(422,'لا توجد صفحات قابلة للعرض.');return n;
}
// Rows passed here must already be verified for the same owner, school, role,
// term, criterion, and not contain sensitive source data. Selection additionally
// refuses unreviewed, wrong-term, cancelled or private rows. No source writes.
async function selectEvidence({context,candidates,choices=new Map(),load,includeContent=false}){
 const groups=new Map(),available=[],selected=[],seenKeys=new Set();
 for(const r of candidates){
  if(r.eligible!==true||r.sensitive===true||r.cancelled===true||r.owner!==context.owner||r.school!==context.school||String(r.academicYear)!==String(context.academicYear)||Number(r.semester)!==Number(context.semester)||!Number.isSafeInteger(r.category)||!Number.isSafeInteger(r.subcategory)||!text(r.source)||!text(r.title,300))continue;
  const key=scopeKey({...context,category:r.category,subcategory:r.subcategory,source:r.source});if(seenKeys.has(key))continue;seenKeys.add(key);
  const group=r.category+':'+r.subcategory;if(!groups.has(group))groups.set(group,[]);groups.get(group).push({...r,key});
 }
 const summaries=[];
 for(const [group,rows] of groups){let usedPages=0,usedFiles=0;const digests=new Set();
  const order=(a,b)=>{const ac=choices.get(a.key),bc=choices.get(b.key),explicit=(r,c)=>c?.action==='include'?2:r.automatic?0:1;return explicit(b,bc)-explicit(a,ac)||String(bc?.updatedAt||b.createdAt||'').localeCompare(String(ac?.updatedAt||a.createdAt||''))||a.key.localeCompare(b.key)};
  for(const r of rows.sort(order)){
   const c=choices.get(r.key),result={key:r.key,id:r.id,title:r.title,category:r.category,subcategory:r.subcategory,automatic:!!r.automatic};
   if(c?.action==='exclude'){available.push({...result,status:'excluded'});continue}
   if(usedFiles>=MAX_FILES||usedPages>=MAX_PAGES){available.push({...result,status:'available'});continue}
   const content=await load(r);const actualHash=sha(content);if(r.sha256&&actualHash!==r.sha256)fail(409,'تغير الشاهد الأصلي؛ راجع الملف قبل الإكمال.');
   const logicalHash=r.automatic&&r.sourceIdentity?r.sourceIdentity:actualHash;if(!/^[a-f0-9]{64}$/.test(logicalHash))fail(409,'تعذر مطابقة أصل الشاهد المعتمد.');
   if(digests.has(logicalHash)){available.push({...result,status:'duplicate'});continue}
   const n=await pageCount({mime:r.mime,content});let chosen;try{chosen=validatePages(c?.pages,n)}catch{available.push({...result,status:'needs-page-review',pageCount:n});continue}
   if(!chosen&&n>MAX_PAGES-usedPages){available.push({...result,status:'needs-page-review',pageCount:n});continue}
   chosen=chosen||Array.from({length:n},(_,i)=>i+1);
   if(chosen.length>MAX_PAGES-usedPages){available.push({...result,status:'available',pageCount:n});continue}
   usedFiles++;usedPages+=chosen.length;digests.add(logicalHash);
   selected.push({...result,status:'selected',pageCount:n,selectedPages:chosen,sha256:actualHash,size:content.length,...(includeContent?{content,mime:r.mime}:{})});
  }
  summaries.push({group,files:usedFiles,pages:usedPages,maxFiles:MAX_FILES,maxPages:MAX_PAGES});
 }
 return {selected,available,summaries};
}
module.exports={MAX_PAGES,MAX_FILES,scopeKey,validatePages,pageCount,selectEvidence};
