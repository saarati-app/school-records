'use strict';
const {headerText}=require('./school-header-layout.cjs');
// Manager-only grouped working copies. Individually approved PDFs remain the
// authoritative immutable originals; the combined files never overwrite them.
const {PDFDocument,PDFName}=require('pdf-lib'),{createHash}=require('node:crypto');
const pdf=require('./accountability-pdf.cjs'),seq=require('./sequential-pdf.cjs'),waiting=require('./v5-staff-waiting-report.cjs');
const collection=require('./admin-collection-pdf.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
async function boundedMap(items,fn,limit=4){let index=0;const result=new Array(items.length);await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{for(;;){const i=index++;if(i>=items.length)return;result[i]=await fn(items[i]);}}));return result;}
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const dayFormat=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
const fmt=d=>esc(dayFormat.format(new Date(d+'T12:00:00Z')))+' هـ / <bdi dir="ltr">'+esc(d)+'</bdi> م';
function noteHtml(title,rows,schoolName=''){
 return '<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>@page{size:A4;margin:20mm}body{font:15pt/1.7 "Noto Naskh Arabic";color:#173d34}header{border-bottom:2px solid #478b7d;display:table;table-layout:fixed;width:100%}header>div{display:table-cell;width:33.333%;vertical-align:middle}img{width:40mm}h1{font-size:24pt;color:#185c4d}section{border:1px solid #9dbeb3;padding:3mm;margin:3mm 0;break-inside:avoid}p{margin:2mm 0}</style><header>'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+esc(schoolName||'المدرسة'))+'<div style="text-align:center"><img src="'+pdf.logo+'"></div><div></div></header><h1>'+esc(title)+'</h1>'+rows.map(r=>'<section>'+r+'</section>').join('')+'</html>';
}
async function grouped(staff,store,actor,q,scope=null,{includeIdentity=false,delegatedModule=false,preparation=false,expectedFence=null,signal=null,preparationStillAllowed=null,onCurrentProof=null}={}){
 let releaseForeground=null;const guard=()=>{if(preparation&&signal?.aborted)fail(503,'Preparation preempted');};try{
 const names=[...q.keys()],kind=q.get('kind'),teacher=q.get('teacher'),day=q.get('date');
 if(!['accountability','day','waiting','cumulative'].includes(kind)||names.some(k=>!['kind','teacher','date','expectedAccount','sessionRole','academicYear','semester'].includes(k)||q.getAll(k).length!==1))fail(400,'Invalid archive query');
 if(includeIdentity&&!['accountability','day'].includes(kind))fail(400,'التصدير بالهوية متاح للمساءلات وملف اليوم فقط.');
 if(q.get('expectedAccount')!==actor.id)fail(409,'Session account changed');
 if(actor.role!=='manager'&&!(delegatedModule&&actor.role==='teacher'&&!includeIdentity))fail(403,'Manager only');
 if(['accountability','cumulative'].includes(kind)?!teacher||day!==null:teacher!==null||kind==='day'&&!validDay(day)||day!==null&&!validDay(day))fail(400,'Invalid archive selection');
 if(scope&&day)require('./academic-terms.cjs').checkDates(scope,day);const scopedDay=kind==='day'&&scope&&actor.role==='manager'&&!includeIdentity&&!delegatedModule?day:null;
 if(preparation&&(!['waiting','cumulative','day','accountability'].includes(kind)||kind==='waiting'&&day!==null||includeIdentity||delegatedModule||actor.role!=='manager'||!scope||!expectedFence||typeof preparationStillAllowed!=='function'||typeof store.readForWaitingPreparation!=='function'||typeof store.verifyWaitingPreparationArchive!=='function'||['day','accountability'].includes(kind)&&typeof store.staffAccountabilityPreparation!=='function'))fail(403,'Invalid preparation scope');
 const readIndex=()=>{guard();return preparation?staff.archive(actor,scope,null,scopedDay,{preparation:true}):scopedDay?staff.archive(actor,scope,null,scopedDay):staff.archive(actor,scope);};
 const readState=id=>{guard();return preparation?store.readForWaitingPreparation(actor,id):store.read(actor,id);};
 const termWaiting=kind==='waiting'&&day===null,wantsProof=typeof onCurrentProof==='function'&&scope&&actor.role==='manager'&&!includeIdentity&&!delegatedModule&&typeof staff.waitingFence==='function';
 const publishProof=(proof,fallback=null)=>{if(!wantsProof)return;if(proof){onCurrentProof(async()=>{if(await staff.waitingFence(actor,scope)!==proof)fail(409,'تغير السجل؛ أعد فتح المعاينة.');},true);return;}if(typeof fallback!=='function')fail(409,'تغير السجل؛ أعد فتح المعاينة.');onCurrentProof(fallback,false);};
 const mapRecords=(items,fn)=>boundedMap(items,fn,preparation?2:4);
 // Legacy waiting fences omit Hodoor source/review revisions. The cumulative
 // view must use the complete re-projected fingerprint, never a stale cache.
 const hodoorCumulative=kind==='cumulative'&&!delegatedModule&&require('../drafts/staff-reconciliation/hodoor/server/cumulative-ledger.cjs').enabled(actor);if(preparation&&hodoorCumulative)fail(404,'Current cumulative projection requires foreground verification');
 const preparedCache=require('./private-pdf-cache.cjs'),eligibleFence=!hodoorCumulative&&(termWaiting||wantsProof||preparation)&&scope&&actor.role==='manager'&&!includeIdentity&&!delegatedModule&&preparedCache.enabled()&&typeof staff.waitingFence==='function';
 guard();if(preparation&&!await preparationStillAllowed())fail(403,'Preparation authorization expired');let fence=eligibleFence?await staff.waitingFence(actor,scope):null;if(preparation&&fence!==expectedFence)fail(409,'Preparation source changed');
 const fenceInput=fence?(termWaiting?['staff-term-waiting-exact-v2',collection.VERSION,scope,fence]:['staff-grouped-current-v2',collection.VERSION,kind,day,teacher,scope,fence]):null;
 if(fenceInput){let prepared=preparedCache.peek(fenceInput);if(prepared){if(wantsProof||await staff.waitingFence(actor,scope)===fence){publishProof(fence);return prepared;}fence=null;if(preparation)fail(409,'Preparation source changed');}
  if(termWaiting&&!preparation&&fence){const queue=require('./private-pdf-preparation.cjs'),waiting=queue.join(actor,scope,fence);if(waiting){await waiting;prepared=preparedCache.peek(fenceInput);if(prepared&&(wantsProof||await staff.waitingFence(actor,scope)===fence)){publishProof(fence);return prepared;}}releaseForeground=queue.beginForeground(actor,scope,fence);}
  else if(wantsProof&&!preparation&&fence&&['day','accountability','cumulative'].includes(kind)){const queue=require('./private-pdf-preparation.cjs'),spec=require('./staff-grouped-preparation.cjs').selection(kind,day,teacher,fence),waiting=queue.joinDerived(actor,scope,spec);if(waiting){await waiting;prepared=preparedCache.peek(fenceInput);if(prepared){publishProof(fence);return prepared;}}releaseForeground=queue.beginDerivedForeground(actor,scope,spec);}}
 const data=await readIndex();
 // Ordinary recovery may have reconciled an old tombstone when no initial
 // exact fence was available. Capture its current fence before reading
 // records; verifyCurrent below still verifies the already-read index.
 const deliveryFence=wantsProof&&!hodoorCumulative?(fence||await staff.waitingFence(actor,scope)):null;
 const decorate=(bytes,entries,subtitle)=>includeIdentity?bytes:collection.renderCollection({kind,schoolName:data.schoolName||'المدرسة',scope,subtitle,sourceBytes:bytes,entries},{maxPages:100,maxBytes:16*1024*1024,...(preparation?{priority:'background',signal}:{signal})});
 const note=(title,rows)=>noteHtml(title,rows,data.schoolName),person=(data.roster||data.teachers).find(t=>t.id===teacher);
 if(teacher&&!person)fail(404,'Teacher unavailable');
 // The index contains no evidence bytes. Actual scoped record reads and exact
 // approved-version checks are made for each document before copying pages.
 const dayActive=require('./staff-active-day.cjs').activeAccountability;
 const approvedAbsences=events=>events.filter(e=>dayActive(e)&&e.draft?.approved===true),ledgerEvents=require('./v5-staff-rolling-pdf.cjs').currentLedgerEvents;
 const selected=kind==='accountability'?approvedAbsences(person.events).map(e=>({...e,name:person.name})):kind==='day'?data.teachers.flatMap(t=>t.events.filter(e=>e.from<=day&&e.to>=day&&dayActive(e)).map(e=>({...e,name:t.name}))):[];
 const dutyRows=kind==='waiting'||kind==='day'?data.waiting.filter(w=>!day||w.date===day):[];
 const refLimit=termWaiting?1500:100,pageLimit=100;
 if(preparation&&(termWaiting&&!dutyRows.length||kind==='accountability'&&!selected.length||kind==='day'&&!selected.length&&!dutyRows.length))fail(404,'Nothing to prepare');
 if(termWaiting&&dutyRows.length>1000)fail(413,'تجاوز السجل حد الألف إسناد؛ راجع كشوف الأيام دون حذف الأصول.');
 const recordRefs=new Map([...selected,...dutyRows].filter(x=>x.draft).map(x=>[x.draft.id,x.draft]));
 if(preparation&&!termWaiting&&recordRefs.size>24)fail(413,'Prepared document exceeds background bound');
 const remember=ref=>{if(!ref?.id||!Number.isInteger(ref.version)||ref.version<1)fail(409,'مرجع مستند غير مطابق');const previous=recordRefs.get(ref.id);if(previous&&previous.version!==ref.version)fail(409,'تغيرت نسخة المستند');recordRefs.set(ref.id,{id:ref.id,version:ref.version});if(recordRefs.size>refLimit)fail(413,'السجل كبير للمعاينة المجمعة؛ راجع الأصول الفردية دون حذفها.');};
 const documentState=({draft,...row})=>({...row,draft:draft?{id:draft.id,version:draft.version,approved:draft.approved,signed:draft.signed,total:draft.total}:null});
 const fingerprint=x=>JSON.stringify({teachers:(x.roster||x.teachers).filter(t=>!teacher||t.id===teacher).map(t=>({id:t.id,name:t.name,events:(kind==='cumulative'?ledgerEvents(t.allEvents):kind==='accountability'?approvedAbsences(t.events):kind==='day'?t.events.filter(e=>e.from<=day&&e.to>=day&&dayActive(e)):[]).map(documentState)})),waiting:['day','waiting'].includes(kind)?x.waiting.filter(w=>!day||w.date===day).map(documentState):[]});
 if(kind==='cumulative'){
  const renderer=require('./v5-staff-rolling-pdf.cjs'),cache=require('./private-pdf-cache.cjs'),input=renderer.currentLedgerInput({schoolName:data.schoolName,teacher,events:person.allEvents,names:data.names},scope);const produce=async()=>{const source=await renderer.renderLedger(input,{fresh:!!wantsProof||preparation,...(preparation?{priority:'background',signal}:{})}),doc=await PDFDocument.load(source,{updateMetadata:false});const entries=[{title:'سجل التأخر والاستئذان والانصراف',detail:person.name,pageIndex:0}];if(doc.getPageCount()===2)entries.push({title:'سجل الغياب التراكمي',detail:person.name,pageIndex:1});return decorate(source,entries,person.name+' · '+(input.from+' — '+input.to).replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]));};const bytes=!includeIdentity&&!delegatedModule&&cache.enabled()&&!fence&&(!wantsProof||deliveryFence)?await cache.render(['staff-cumulative-v3',collection.VERSION,input,scope||null],produce):await produce();
  const check=async()=>{const current=await readIndex(),names=x=>JSON.stringify(Object.entries(x||{}).sort(([a],[b])=>a.localeCompare(b)));if(fingerprint(current)!==fingerprint(data)||wantsProof&&(current.schoolName!==data.schoolName||names(current.names)!==names(data.names)))fail(409,'تغير السجل؛ أعد فتح المعاينة.');};await check();
  guard();if(preparation&&!await preparationStillAllowed())fail(403,'Preparation authorization expired');if(fence&&fenceInput){const after=await staff.waitingFence(actor,scope);guard();if(after!==fence)fail(409,'تغير السجل؛ أعد فتح المعاينة.');if(preparation&&!await preparationStillAllowed())fail(403,'Preparation authorization expired');guard();preparedCache.remember(fenceInput,bytes);}
  publishProof(deliveryFence,check);return bytes;
 }
 if(recordRefs.size>refLimit)fail(413,'السجل كبير للمعاينة المجمعة؛ اختر يومًا أو راجع المستندات الفردية دون حذفها.');
 // A cache hit is permitted only after the exact current scoped records and
 // their approved archives have been checked. The key holds digests, never
 // raw ink, attachments or identity values. Explicit identity exports and
 // delegated requests bypass the cache entirely.
 const cache=require('./private-pdf-cache.cjs'),cacheable=!includeIdentity&&!delegatedModule&&['accountability','day','waiting'].includes(kind)&&cache.enabled();
 const verifiedRecords=new Map(),verifiedPdfs=new Map(),recordDigests=new Map(),pdfDigests=new Map(),checking=new Map(),digest=x=>createHash('sha256').update(x).digest('hex');
 // Bounded transient retention even for a term with hundreds of duties.
 const retainLimit=8*1024*1024;let retained=0;
 async function verifyRecord(ref){
  remember(ref);const seen=recordDigests.get(ref.id);
  if(seen){if(seen.version!==ref.version)fail(409,'تغير السجل؛ أعد فتح المعاينة.');return;}
  if(checking.has(ref.id))return checking.get(ref.id);
  const job=(async()=>{const r=await readState(ref.id);
  if(r.cancelled||r.version!==ref.version)fail(409,'تغير السجل؛ أعد فتح المعاينة.');
  const raw=JSON.stringify(r),size=Buffer.byteLength(raw);recordDigests.set(r.id,{version:r.version,hash:digest(raw)});
  if(retained+size<=retainLimit){verifiedRecords.set(r.id,r);retained+=size;}
  if(r.approval){if(preparation)pdfDigests.set(r.id,await store.verifyWaitingPreparationArchive(actor,r.id,r.version));else{const bytes=await store.pdf(actor,r.id,r.version);pdfDigests.set(r.id,digest(bytes));if(retained+bytes.length<=retainLimit){verifiedPdfs.set(r.id,bytes);retained+=bytes.length;}}}})();checking.set(ref.id,job);try{await job;}finally{checking.delete(ref.id);}
 }
 async function verifyHistory(ref,type){
  if(!ref)return;const id=typeof ref==='string'?ref:ref.id,decision=await readState(id),m=decision.formalCancellation;
  if(!decision.approval||m?.schema!==1||m.kind!==type||typeof ref!=='string'&&(ref.version!==decision.version||ref.original!==m.originalRecord||ref.originalVersion!==m.originalVersion))fail(409,'تغير قرار الإلغاء الرسمي؛ أعد فتح المعاينة.');
  await verifyRecord({id:decision.id,version:decision.version});await verifyRecord({id:m.originalRecord,version:m.originalVersion});
 }
 async function readRecord(id){const r=verifiedRecords.get(id)||await readState(id),prior=recordDigests.get(id);if(prior&&(r.version!==prior.version||digest(JSON.stringify(r))!==prior.hash))fail(409,'تغير السجل؛ أعد فتح المعاينة.');return r;}
 async function approvedPdf(id,version,append=false){guard();if(preparation){const prior=pdfDigests.get(id);if(append){const rendered=await store.staffAccountabilityPreparation(actor,id,version,{signal});if(!rendered.archiveDigest||prior&&rendered.archiveDigest!==prior)fail(409,'Approved archive changed');return rendered.bytes;}const actual=await store.verifyWaitingPreparationArchive(actor,id,version);if(prior&&actual!==prior)fail(409,'Approved archive changed');return null;}const bytes=verifiedPdfs.get(id)||await store.pdf(actor,id,version),prior=pdfDigests.get(id);if(prior&&digest(bytes)!==prior)fail(409,'تغير أصل المستند؛ أعد فتح المعاينة.');return bytes;}
 async function verifyCurrent(){
  await mapRecords([...recordRefs.values()],async ref=>{const r=await readState(ref.id);if(r.version!==ref.version||r.cancelled||recordDigests.has(r.id)&&digest(JSON.stringify(r))!==recordDigests.get(r.id).hash)fail(409,'تغير السجل؛ أعد فتح المعاينة.');});
  const current=await readIndex(),stableNames=x=>JSON.stringify(Object.entries(x||{}).sort(([a],[b])=>a.localeCompare(b)));
  if(fingerprint(current)!==fingerprint(data)||wantsProof&&(current.schoolName!==data.schoolName||stableNames(current.names)!==stableNames(data.names)))fail(409,'تغير السجل؛ أعد فتح المعاينة.');
 }
 let cacheInput=null;
 if(cacheable||wantsProof){
  await mapRecords([...recordRefs.values()],verifyRecord);
  const historyRefs=new Map(),proofRefs=new Map();
  for(const w of dutyRows){
   const ref=w.formalCancellation;if(ref)historyRefs.set('waiting:'+(typeof ref==='string'?ref:JSON.stringify(ref)),[ref,'waiting']);
   const matching=(data.teachers.find(t=>t.id===w.original)?.events||[]).filter(e=>e.from<=w.date&&e.to>=w.date&&e.draft&&!e.accountabilityCancelled);
   if(matching.length===1)proofRefs.set(matching[0].draft.id+'@'+matching[0].draft.version,matching[0].draft);
  }
  await mapRecords([...historyRefs.values()],([ref,type])=>verifyHistory(ref,type));
  await mapRecords([...proofRefs.values()],verifyRecord);
  if(cacheable)cacheInput=['compact-staff-archive-v4',collection.VERSION,kind,day,teacher,scope||null,digest(JSON.stringify([data.schoolName,data.names,fingerprint(data)])),[...recordDigests].sort(([a],[b])=>a.localeCompare(b)).map(([id,r])=>[digest(id),r.version,r.hash,pdfDigests.get(id)||null])];
 }
 async function build(){
 const output=await PDFDocument.create({updateMetadata:false}),max=(termWaiting?32:16)*1024*1024;
 let inputBytes=0;const entries=[];
 function mark(title,detail='',status=''){entries.push({title,detail,status,pageIndex:output.getPageCount()});}
 async function copy(bytes,{untrusted=false,loaded=null}={}){
  guard();if((inputBytes+=bytes.length)>max)fail(413,'حجم المستندات المجمعة كبير؛ راجع الأصول الفردية.');
  let source;try{source=loaded||await PDFDocument.load(bytes,{updateMetadata:false});}catch{fail(409,'تعذر قراءة مستند أو مرفق؛ راجع أصله دون فقد البيانات.');}
  if(output.getPageCount()+source.getPageCount()>pageLimit)fail(413,'عدد صفحات السجل المجمعة كبير؛ راجع الأصول الفردية.');
  for(const page of await output.copyPages(source,source.getPageIndices())){
   // Evidence remains byte-for-byte in its original record. The aggregate
   // has visual pages only: strip potentially active annotation/page actions.
   if(untrusted){page.node.delete(PDFName.of('Annots'));page.node.delete(PDFName.of('AA'));}
   output.addPage(page);
  }
 }
 async function evidence(item){
  guard();const bytes=Buffer.from(item.data||'','base64');if(!bytes.length||createHash('sha256').update(bytes).digest('hex')!==item.sha)fail(409,'تعارض سلامة المرفق');
  if(item.type==='application/pdf')return copy(bytes,{untrusted:true});
  if(!['image/png','image/jpeg'].includes(item.type))fail(409,'نوع مرفق غير مدعوم');
  if((inputBytes+=bytes.length)>max||output.getPageCount()>=100)fail(413,'حجم المرفقات المجمعة كبير؛ راجع الأصول الفردية.');
  let image;try{image=item.type==='image/png'?await output.embedPng(bytes):await output.embedJpg(bytes);}catch{fail(409,'تعذر قراءة صورة المرفق؛ راجع أصلها.');}
  const page=output.addPage([595.28,841.89]),scale=Math.min(535/image.width,781/image.height,1),w=image.width*scale,h=image.height*scale;
  page.drawImage(image,{x:(595.28-w)/2,y:(841.89-h)/2,width:w,height:h});
 }
 async function record(ref,type){
  remember(ref);const r=await readRecord(ref.id);
  if(r.cancelled||r.version!==ref.version)fail(409,'تغير السجل؛ أعد فتح المعاينة.');
  if(type==='absence'&&!r.id.startsWith('absence-')||type==='waiting'&&!r.id.startsWith('waiting-'))fail(409,'تعارض مصدر المستند');
  if(r.approval)await copy(await (includeIdentity&&type==='absence'?store.exportAccountabilityIdentity(actor,r.id,r.version,scope):approvedPdf(r.id,r.version,true)));
  else if(type==='waiting'&&r.source){const w=r.waitingDuty||r.waitingReissue?.waiting;await copy(await pdf.renderHtml(note('مستند انتظار قيد التوقيع — معاينة غير معتمدة',[w?fmt(w.date)+' · الحصة '+esc(w.period)+' · الفصل '+esc(w.grade)+(require('./school-grade-authority.cjs').enabled(actor.school)?'':' / '+esc(w.section)):'تواقيع غير مكتملة','رقم المستند: '+esc(r.transactionNumber||'—')])));await copy(await seq.previewSourceRecord(r));}
  else if(r.accountability?.schema===1)await copy(preparation?(await store.staffAccountabilityPreparation(actor,r.id,r.version,{signal})).bytes:typeof store.accountabilityPreview==='function'?await store.accountabilityPreview(actor,r.id,r.version):await pdf.renderHtml(pdf.formHtml(r,{preview:true})));
  else if(type==='absence')fail(409,'تعذر عرض نموذج المساءلة السابق بأمان.');
  else if(r.source)await copy(await seq.previewSourceRecord(r));
  else await copy(await pdf.renderHtml(require('./plain-request-preview.cjs').requestHtml(r)));
  if(type==='absence')for(const attachment of r.accountability?.attachments||[])await evidence(attachment);
 }
 const historySeen=new Set();
 async function formalHistory(ref,type,append=true){
  if(!ref||historySeen.has(typeof ref==='string'?ref:ref.id))return;
  const id=typeof ref==='string'?ref:ref.id,decision=await readRecord(id),m=decision.formalCancellation;
  if(!decision.approval||m?.schema!==1||m.kind!==type||typeof ref!=='string'&&(ref.version!==decision.version||ref.original!==m.originalRecord||ref.originalVersion!==m.originalVersion))fail(409,'تغير قرار الإلغاء الرسمي؛ أعد فتح المعاينة.');
  remember({id:decision.id,version:decision.version});historySeen.add(id);
  if(!append){
   const original=await readRecord(m.originalRecord);remember({id:m.originalRecord,version:m.originalVersion});
   if(original.cancelled||!original.approval||original.version!==m.originalVersion||!original.id.startsWith('waiting-'))fail(409,'تغير أصل إلغاء مستند الانتظار');
   await approvedPdf(original.id,original.version);await approvedPdf(decision.id,decision.version);return;
  }
  await copy(await pdf.renderHtml(note('أصل معتمد ملغى رسميًا — محفوظ للأرشيف',['النسخة التالية تاريخية؛ لا تمثل مستندًا ساريًا بعد قرار الإلغاء. واقعة الغياب أو إسناد الانتظار الفعلي محفوظ.','رقم الأصل: '+esc(m.originalNumber||'—'),'رقم قرار الإلغاء: '+esc(decision.transactionNumber||'—')])));
  await record({id:m.originalRecord,version:m.originalVersion},type);
  await copy(await approvedPdf(decision.id,decision.version));
 }
 const title=kind==='accountability'?'مساءلات الغياب التراكمية — '+person.name:kind==='day'?'مساءلات المعلمين وحصص الانتظار — '+day:'سجل حصص الانتظار';
 async function waitingPages(defer=false){
  const finished=[];let waitingSize=0;
  async function addWaiting(bytes,loaded=null,sections=[]){if(!defer){const start=output.getPageCount();entries.push(...sections.map(e=>({...e,pageIndex:start+e.pageIndex})));await copy(bytes,{loaded});return;}waitingSize+=bytes.length;if(waitingSize>max)fail(413,'حجم المستندات المجمعة كبير؛ راجع الأصول الفردية.');finished.push({bytes,loaded,sections});}
  const dates=[...new Set(dutyRows.map(w=>w.date))].sort();
  if(!dates.length)await addWaiting(await require('./staff-preview-templates.cjs').renderTemplate('waiting'),null,[{title:'سجل الانتظار',status:'لا توجد إسنادات',pageIndex:0}]);
  // Display one actual day at a time. Signed individual PDFs remain immutable;
  // the summary includes their genuine signature vectors, not duplicate pages.
  const absenceProofs=new Map();
  async function directorProof(w){
   const matching=(data.teachers.find(t=>t.id===w.original)?.events||[]).filter(e=>e.from<=w.date&&e.to>=w.date&&e.draft&&!e.accountabilityCancelled);
   if(matching.length!==1)return null;
   const ref=matching[0].draft;let proof=absenceProofs.get(ref.id);
   if(!proof){
    const r=await readRecord(ref.id);remember({id:r.id,version:r.version});
    if(r.cancelled||r.version!==ref.version||r.accountability?.teacher!==w.original||r.accountability.from!==matching[0].from||r.accountability.to!==matching[0].to||!r.id.startsWith('absence-')||r.slots[0]?.id!=='manager')fail(409,'تغير أصل إصدار المساءلة');
    if(r.approval)await approvedPdf(r.id,r.version);
    const slot=r.slots[0];if(slot.ink&&!require('./sequential-policy.cjs').validInk(slot.ink))fail(409,'تعارض توقيع مدير المدرسة');
    proof={slot,managerName:r.accountability.managerName,authority:r.accountability.issuerAuthority||null};
    absenceProofs.set(ref.id,proof);
   }
   return proof;
  }
  let dateBatch=[],batchBytes=0,bucket=null;
  async function renderIntact(batch){
   guard();const bytes=await waiting.renderCompactWaiting(batch,{...(preparation?{priority:'background',signal}:{}),cacheBatch:termWaiting&&!!fence,fresh:!!wantsProof&&!deliveryFence}),loaded=await PDFDocument.load(bytes,{updateMetadata:false}),actual=loaded.getPageCount(),expected=batch.reduce((n,x)=>n+waiting.compactSheetCount(x),0);
   if(actual===expected){let offset=0;const sections=batch.map(x=>{const pageIndex=offset;offset+=waiting.compactSheetCount(x);return {title:'حصص الانتظار — '+x.day,detail:'الإسنادات: '+x.rows.length,pageIndex};});await addWaiting(bytes,loaded,sections);return;}
   // A row with unusually long authentic text/ink may need full-width layout.
   // Isolate dates and switch to one whole teacher table per page; fail rather
   // than silently accept a split or truncated table.
   if(batch.length>1){for(const item of batch)await renderIntact([item]);return;}
   if(!batch[0].forceSingle){await renderIntact([{...batch[0],forceSingle:true}]);return;}
   fail(413,'جدول انتظار هذا اليوم يتجاوز الصفحة؛ راجع الأصول الفردية دون حذفها.');
  }
  async function flush(){if(!dateBatch.length)return;await renderIntact(dateBatch);dateBatch=[];batchBytes=0;}
  for(const date of dates){
   // Stable fortnight boundaries prevent a removed/reissued day from
   // shifting every subsequent cached page group. The term is still one PDF.
   if(termWaiting){const next=Math.floor(Date.parse(date+'T00:00:00Z')/86400000/14);if(bucket!==null&&bucket!==next)await flush();bucket=next;}
   const rows=dutyRows.filter(w=>w.date===date),proofsById=new Map(),directorProofs=new Map();
   for(const w of rows){
    if(w.formalCancellation)await formalHistory(w.formalCancellation,'waiting',false);
    if(!directorProofs.has(w.original))directorProofs.set(w.original,await directorProof(w));
    if(!w.draft||w.documentCancelled)continue;
    let proof=proofsById.get(w.draft.id);
    if(!proof){
     const r=await readRecord(w.draft.id);remember({id:r.id,version:r.version});
     if(!r.id.startsWith('waiting-')||r.cancelled||r.version!==w.draft.version||!!r.approval!==!!w.draft.approved||r.slots.length!==(require('./staff-waiting-duty.cjs').coverOnly(r)||r.waitingReissue?1:2)||r.slots.some(s=>s.ink&&!require('./sequential-policy.cjs').validInk(s.ink)))fail(409,'تغير مستند الانتظار؛ أعد فتح المعاينة.');
     if(r.approval)await approvedPdf(r.id,r.version);
     proof={slots:r.slots};proofsById.set(r.id,proof);
    }
    if(proof.slots[0].account!==w.cover)fail(409,'تعارض اسم المنتظر مع المستند');
   }
   const params={schoolName:data.schoolName,gradeOnly:require('./school-grade-authority.cjs').enabled(actor.school),day:date,from:date,to:date,rows,names:data.names,daily:true,proofsById,directorProofs,compactArchive:true},size=Buffer.byteLength(waiting.waitingHtml(params));
   if(dateBatch.length>=20||batchBytes+size>850000)await flush();
   if(size>850000)fail(413,'توقيعات هذا اليوم كبيرة؛ راجع الأصول الفردية دون حذفها.');
   dateBatch.push(params);batchBytes+=size;
  }
  await flush();return finished;
 }
 // For a day file the accountability form and the waiting sheet are independent.
 // Render both on the two bounded worker lanes rather than serial cold starts.
 // Append the accountability/evidence pages first exactly as before. Hold only
 // the one day's bounded waiting bytes and settle both paths before returning.
 const concurrent=!preparation&&kind==='day'&&dutyRows.length>0&&selected.length>0;
 const waitingJob=concurrent?waitingPages(true).then(value=>({value}),error=>({error})):null;
 let absenceError=null;
 try{
 for(const e of selected){mark('مساءلة الغياب — '+e.from+(e.to!==e.from?' — '+e.to:''),e.name,e.draft?.approved?'معتمد':e.draft?'قيد الإجراء':'لم تصدر');if(e.draft&&(kind==='day'||e.draft.approved))await record(e.draft,'absence');else await copy(await pdf.renderHtml(note('واقعة غياب — لم تصدر المساءلة',[esc(e.name),fmt(e.from)+' إلى '+fmt(e.to),'المساءلة لم تصدر بعد، ولا يوجد توقيع محفوظ لهذه الواقعة.']),preparation?{priority:'background',signal}:{}));}
 if(kind==='accountability'&&!selected.length){mark('مساءلات الغياب التراكمية',person.name,'لا توجد مساءلات معتمدة');await copy(await pdf.renderHtml(note('مساءلات الغياب التراكمية',[esc(person.name),'لا توجد مساءلات غياب معتمدة لهذا المعلم؛ المساءلات قيد الإجراء تظهر في قائمتها المنفصلة.'])));}
 }catch(e){absenceError=e;}
 if(waitingJob){
  const completed=await waitingJob;if(absenceError)throw absenceError;if(completed.error)throw completed.error;
  for(const item of completed.value){const start=output.getPageCount();entries.push(...item.sections.map(e=>({...e,pageIndex:start+e.pageIndex})));await copy(item.bytes,{loaded:item.loaded});}
 }else{
  if(absenceError)throw absenceError;
  if(kind==='waiting'||kind==='day'&&dutyRows.length)await waitingPages(false);
 }
 if(kind==='day'&&!selected.length&&!dutyRows.length){mark('غياب المعلمين حسب اليوم',day,'لا توجد وقائع');await copy(await pdf.renderHtml(note('غياب المعلمين حسب اليوم',[fmt(day),'لا توجد وقائع غياب أو حصص انتظار مسجلة لهذا اليوم.'])));}
 if(!cacheInput)await verifyCurrent();
 output.setTitle(title);output.setCreator('منظومتي المدرسية');const bytes=Buffer.from(await output.save({useObjectStreams:false,updateFieldAppearances:false}));
 if(bytes.length>16*1024*1024)fail(413,'حجم السجل المجمعة كبير؛ راجع الأصول الفردية.');
 const combined=await decorate(bytes,entries,person?.name||day||undefined);if(!cacheInput)await verifyCurrent();return combined;
 }
 const bytes=cacheInput&&!fence&&(!wantsProof||deliveryFence)?await cache.render(cacheInput,build):await build();
 // Foreground and all non-exact/fallback reads retain the full second
 // projection check. A background term waiting build has individually
 // verified each referenced record and actual approved archive bytes,
 // and its required exact SQL source fence is independently checked again
 // below before this private derivative can be remembered. The second full
 // projection scan would merely repeat those same source reads.
 const exactPreparedWaiting=preparation&&termWaiting&&!!fenceInput&&fence===expectedFence;
 if(cacheInput&&!exactPreparedWaiting)await verifyCurrent();
 guard();if(preparation&&!await preparationStillAllowed())fail(403,'Preparation authorization expired');if(fence&&fenceInput){const after=await staff.waitingFence(actor,scope);guard();if((preparation&&after!==fence)||(after&&after!==fence))fail(409,'تغير السجل؛ أعد فتح المعاينة.');if(after===fence){if(preparation&&!await preparationStillAllowed())fail(403,'Preparation authorization expired');guard();preparedCache.remember(fenceInput,bytes);}}
 // A conservative/null exact fence must not make a valid foreground
 // record unreadable. This branch freshly builds instead of reusing any
 // derivative; no first-frame ticket is issued, and all current records,
 // signed archive bytes and the index are verified once more before send.
 publishProof(deliveryFence,async()=>{await verifyCurrent();await mapRecords([...pdfDigests],async([id,prior])=>{const ref=recordRefs.get(id);if(!ref||digest(await store.pdf(actor,id,ref.version))!==prior)fail(409,'تغير أصل المستند؛ أعد فتح المعاينة.');});await verifyCurrent();});
 return bytes;
 }finally{releaseForeground?.();}
}
module.exports={grouped};
