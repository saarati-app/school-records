'use strict';
const {headerText}=require('./school-header-layout.cjs');
const {spawn}=require('node:child_process');
const path=require('node:path');const fs=require('node:fs');const logo='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'..','moe-logo4955.png')).toString('base64');
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const timeZone='Asia/Riyadh';
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
const gregorian=new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-arab',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
const weekday=new Intl.DateTimeFormat('ar-SA',{timeZone,weekday:'long'});
const dayParts=(fmt,d)=>Object.fromEntries(fmt.formatToParts(new Date(d+'T12:00:00Z')).map(p=>[p.type,p.value]));
const numericDate=(fmt,d)=>{const p=dayParts(fmt,d);return '<bdi dir="rtl" class="date-numbers"><span>'+escape(p.day)+'</span><span>/</span><span>'+escape(p.month)+'</span><span>/</span><span>'+escape(p.year)+'</span></bdi>';};
const isoDay=d=>escape(weekday.format(new Date(d+'T12:00:00Z')))+' '+numericDate(hijri,d)+' هـ &nbsp; '+numericDate(gregorian,d)+' م';
function vectors(slot){
 const scale=slot.size||1; const n=x=>x.toFixed(3);
 const traces=slot.ink.strokes.map(s=>{
  const points=s.points.map(([x,y])=>[n(480*x),n(176*y)]);
  const stroke=n(s.width*480);
  return points.length===1?'<circle cx="'+points[0][0]+'" cy="'+points[0][1]+'" r="'+n(Number(stroke)/2)+'" fill="#194da6"/>':'<polyline points="'+points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#194da6" stroke-width="'+stroke+'" stroke-linecap="round" stroke-linejoin="round"/>';
 }).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="205" height="76" viewBox="0 0 480 176"><g transform="translate('+n(240*(1-scale))+' '+n(88*(1-scale))+') scale('+n(scale)+')">'+traces+'</g></svg>';
}
function formHtml(r,{preview=false,blankTemplate=false,printProfile={},includeCivilId=false}={}){
 if(includeCivilId&&(preview||blankTemplate||!r.approval))throw Error('Official identity export requires an approved record');
 if(blankTemplate&&!preview)throw Error('Blank template cannot be approved');
 const showDay=d=>blankTemplate?'—':isoDay(d);
 const a=r.accountability;
 if(a?.schema!==1||r.slots.length!==2||(!preview&&(!r.approval||typeof a.reply!=='string'||!a.decision)))throw Error('Incomplete approved accountability');
 const [manager,teacher]=r.slots;
 const display=(_id,name)=>escape(name||'—'),managerName=!manager.ink||manager.signedBy===manager.account?a.managerName:null,decisionManagerName=r.approval?.by===manager.account?a.managerName:managerName,teacherName=!teacher.ink||teacher.signedBy===teacher.account?(printProfile.teacherName||a.teacherName):null;
 let days=0;for(let t=Date.parse(a.from+'T12:00:00Z');t<=Date.parse(a.to+'T12:00:00Z');t+=86400000)if(new Date(t).getUTCDay()<5)days++;
 const signature=(s,name,label,authority=null)=>{
  let detail='<b>'+label+'</b><br>'+display(null,name);
  if(authority){const caption=require('./staff-absence-authority.cjs').signatureCaption(authority);detail=caption.principal?'<b>'+label+'</b><br>'+escape(caption.principal)+'<br><span style="color:#194da6">'+escape(caption.proxy)+'</span>':'<b>توقيع المكلّف</b><br><span style="color:#194da6">'+escape(caption.proxy)+'</span>';}
  return '<div class="signature-row"><div class="sign-details">'+detail+'</div><div class="sign-ink">'+(s.ink?vectors(s):'—')+'</div></div>';
 };
 const fields=(items)=>'<table class="metadata"><tbody>'+items.map(([label,value])=>'<tr><th>'+label+'</th><td>'+value+'</td></tr>').join('')+'</tbody></table>';
 const schoolName=escape(printProfile.schoolName||a.schoolName||'—');
 return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>مساءلة غياب — الهوية الوزارية الحديثة</title><style>'+
 '@page{size:A4;margin:34mm 12mm 14mm;@bottom-center{content:"مساءلة غياب · صفحة " counter(page) " من " counter(pages);font:9pt "Noto Naskh Arabic";color:#49665d}}'+
 'html{direction:rtl;font:11pt/1.38 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}body{margin:0}.ministry{position:fixed;top:-29mm;right:0;left:0;width:100%;display:table;border-bottom:1pt solid #8ab5a7;padding-bottom:2mm}.ministry>div{display:table-cell;width:33.333%;vertical-align:middle;font-size:10pt;line-height:1.48}.ministry .logo{text-align:center}.ministry img{width:33mm;height:auto}.title{padding:2mm 0;text-align:center}h1{font-size:23pt;line-height:1.1;margin:0;color:#185c4d}.subtitle{font-size:10pt;color:#52746a;margin-top:1mm}.metadata{border-collapse:collapse;table-layout:fixed;width:100%;font-size:11pt}.metadata th{width:31%;background:#e4f0eb;font-weight:bold}.metadata th,.metadata td{border:.65pt solid #b6d0c7;text-align:right;padding:1mm 2mm;overflow-wrap:anywhere}.date-numbers{display:inline-block;direction:rtl;white-space:nowrap;unicode-bidi:isolate}.date-numbers span{display:inline-block;direction:ltr}.stamp-box{border:.65pt solid #b6d0c7;text-align:center;min-height:20mm;padding:1mm;vertical-align:middle}.section-title{background:#e4f0eb;padding:1.2mm 2.5mm;font-size:12pt;font-weight:bold;color:#1c6255;border-right:3pt solid #297467;margin:2mm 0 1mm;break-after:avoid}.instruction{margin:1mm 0;font-size:10.5pt}.field{white-space:pre-wrap;overflow-wrap:anywhere;margin:1mm 0;padding:1.5mm 2.5mm;border:.65pt solid #b6d0c7;orphans:2;widows:2}.signature-row{display:table;table-layout:fixed;box-sizing:border-box;width:100%;border:.65pt solid #b6d0c7;break-inside:avoid;margin:1mm 0}.sign-details,.sign-ink{display:table-cell;vertical-align:middle;padding:1mm 2mm}.sign-details{width:62%;box-sizing:border-box}.sign-ink{width:38%;box-sizing:border-box;text-align:center}.sign-ink svg{width:32mm;height:12mm;display:block;margin:auto;direction:ltr}.sign-details small{font-size:9pt}small{font-size:9pt}.options{font-size:9.5pt;margin:1mm 0;line-height:1.3}.approval{border:.8pt solid #77ab98;background:#f1f7f4;padding:1.5mm 2.5mm;break-inside:avoid}.approval b{color:#185c4d}.footnote{font-size:9pt;color:#495e57;border-top:.6pt solid #b6d0c7;margin-top:2mm;padding-top:1.5mm}.footnote p{margin:.5mm 0 0}.digest{font:7pt "DejaVu Sans Mono";direction:ltr;unicode-bidi:isolate;overflow-wrap:anywhere}.attachments{font-size:9.5pt;overflow-wrap:anywhere}</style></head><body>'+
 '<header class="ministry">'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>'+schoolName+'')+'<div class="logo"><img alt="شعار وزارة التعليم" src="'+logo+'"></div>'+headerText('الرقم: <bdi dir="auto">'+escape(r.transactionNumber||'—')+'</bdi><br>التاريخ: '+(blankTemplate?'—':numericDate(hijri,a.from)+' هـ')+'<br>المرفقات: '+(a.attachments?.length||0)+'','meta')+'</header>'+
 '<div class="title"><h1>مساءلة غياب معلم</h1><div class="subtitle">قسم الرواتب والبدلات · نموذج رقم <bdi dir="ltr">01/008</bdi> · الهوية الوزارية الحديثة'+(blankTemplate?' · النموذج الفارغ دون إنشاء سجل':preview?' · معاينة قبل الاعتماد، ليست مستندًا معتمدًا':r.id.startsWith('demo-')?' · معاينة تصميم ببيانات افتراضية':'')+'</div></div>'+
 fields([['اسم المعلم الرباعي',display(a.teacher,teacherName)],['السجل المدني',escape(includeCivilId&&/^[12][0-9]{9}$/.test(printProfile.civilId||'')?printProfile.civilId:'')],...(a.jobCadre?[['الكادر الوظيفي',escape(a.jobCadre)]]:[]),...(a.rankLevel?[['المرتبة / المستوى',escape(a.rankLevel)]]:[]),['جهة العمل',schoolName],['الفترة من',showDay(a.from)],['إلى',showDay(a.to)],['عدد أيام الغياب المحتسبة',blankTemplate?'—':days+' يوم']])+
 '<h2 class="section-title">١. طلب الإفادة من مدير المدرسة</h2><p class="instruction">المكرم / '+display(a.teacher,teacherName)+' وفقه الله، السلام عليكم ورحمة الله وبركاته وبعد:</p><p class="instruction">من خلال متابعة سجل الدوام تبين غيابكم خلال الفترة الموضحة أعلاه، آمل الإفادة عن أسباب ذلك وعليكم تقديم ما يؤيد عذركم خلال أسبوع من تاريخه، علمًا بأنه في حالة عدم الالتزام سيتم اتخاذ اللازم حسب التعليمات.</p>'+
 (a.correctionNote?'<p class="field"><b>إيضاح مدير المدرسة بعد التصحيح:</b> '+escape(a.correctionNote)+'</p>':'')+signature(manager,managerName,'توقيع مدير المدرسة',a.issuerAuthority||null)+
 '<h2 class="section-title">٢. إفادة المعلم</h2><p class="instruction">عائد مع التحية والتقدير لمدير '+schoolName+'، وأفيدكم بأن غيابي كان للأسباب التالية:</p><p class="field" dir="auto">'+escape(a.reply||(r.slots[1]?.ink?'لم يضف إفادة':'')||'')+'</p>'+
 '<p class="instruction">وسأقوم بتقديم ما يثبت لكم خلال المدة المحددة.</p><div class="attachments"><b>المرفقات ('+(a.attachments?.length||0)+'):</b> '+((a.attachments||[]).map(f=>escape(f.name)).join(' · ')||'لا توجد')+'</div>'+
 signature(teacher,teacherName,'اسم المعلم وتوقيعه')+
 '<h2 class="section-title">٣. رأي الرئيس المباشر والاعتماد النهائي</h2><div class="options">خيارات القرار وفق النموذج: إجازة مرضية بعد التأكد من نظامية التقرير الطبي؛ احتساب الغياب من رصيد الإجازات لقبول العذر إن كان الرصيد يسمح وإلا يحسم؛ اعتماد الحسم لعدم قبول العذر.</div>'+
  '<p class="field" dir="auto">'+escape(a.decision||'')+'</p><div style="display:table;width:100%;table-layout:fixed;break-inside:avoid"><div style="display:table-cell;width:68%;vertical-align:middle">'+signature(a.finalInk&&r.approval?{ink:a.finalInk,size:1}:{},decisionManagerName,'توقيع مدير المدرسة',a.decisionAuthority||null)+'</div><div style="display:table-cell;width:32%;vertical-align:middle"><div class="stamp-box">'+(r.directorApproval?.schema===1?require('./approval-stamp.cjs').mark(r):'<b>ختم المدرسة</b>')+'</div></div></div>'+
 '<footer class="footnote"><p>ملاحظة: يجب على الموظف أن يوضح أسباب تغيبه فور تسليمه المساءلة ويعيدها لرئيسه المباشر. ويعطى الموظف بعدها مهلة أسبوع واحد فقط لتقديم ما يؤيد عذره، فإذا انقضت المدة الزمنية تستكمل المساءلة وينفذ الحسم.</p></footer></body></html>';
}

let active=0,activeBackground=null;
const waiting=[],maxActive=2,maxNormal=8,maxTotal=12;
const busyError=()=>Object.assign(Error('PDF rendering busy; retry shortly'),{status:503});
function cancelBackground(){
 if(activeBackground)activeBackground.abort();
 for(const job of [...waiting])if(job.background){waiting.splice(waiting.indexOf(job),1);clearTimeout(job.timer);job.detach?.();job.reject(busyError());}
}
function drain(){
 while(active<maxActive&&waiting.length){
  const official=waiting.findIndex(x=>x.official),normal=waiting.findIndex(x=>!x.background),index=official>=0?official:normal>=0?normal:active===0?0:-1;if(index<0)return;const job=waiting.splice(index,1)[0];
  clearTimeout(job.timer);job.detach?.();active++;
  if(job.background){const controller=new AbortController(),abort=()=>controller.abort();activeBackground=controller;if(job.signal?.aborted)controller.abort();else job.signal?.addEventListener('abort',abort,{once:true});
   runSingleHtml(job.html,job.schoolStamp,job.issuerStamp,controller.signal).then(job.resolve,job.reject).finally(()=>{job.signal?.removeEventListener('abort',abort);if(activeBackground===controller)activeBackground=null;active--;drain()});
  }else runHtml(job.html,job.schoolStamp,job.issuerStamp).then(job.resolve,job.reject).finally(()=>{active--;drain()});
 }
}
function renderHtml(html,{priority='normal',schoolStamp=null,issuerStamp=null,signal=null,fresh=false}={}){
 if(priority==='background'||fresh)return queueHtml(html,{priority,schoolStamp,issuerStamp,signal});
 return require('./private-pdf-cache.cjs').render([html,schoolStamp,issuerStamp],()=>queueHtml(html,{priority,schoolStamp,issuerStamp}));
}
function queueHtml(html,{priority='normal',schoolStamp=null,issuerStamp=null,signal=null}={}){
 const official=priority==='official',background=priority==='background';if(!background)cancelBackground();
 return new Promise((resolve,reject)=>{
  if(signal?.aborted||waiting.length>=maxTotal||!official&&waiting.filter(x=>!x.official).length>=maxNormal){reject(busyError());return}
  const job={html,official,background,schoolStamp,issuerStamp,resolve,reject,signal,timer:null,detach:null};
  const abort=()=>{const i=waiting.indexOf(job);if(i>=0){waiting.splice(i,1);clearTimeout(job.timer);job.detach?.();reject(busyError());}};signal?.addEventListener('abort',abort,{once:true});job.detach=()=>signal?.removeEventListener('abort',abort);
  job.timer=setTimeout(abort,official?20000:12000);waiting.push(job);drain();
 });
}
function runSingleHtml(html,schoolStamp,issuerStamp,signal=null){return new Promise((resolve,reject)=>{
 if(signal?.aborted){reject(busyError());return;}
 const c=spawn(process.env.HANI_PDF_PYTHON||'python3',[path.join(__dirname,'render-accountability-pdf.py'),...(issuerStamp?['--issuer-stamp']:schoolStamp?['--school-stamp']:[])],{stdio:['pipe','pipe','pipe'],shell:false});const chunks=[];let total=0,closed=false;
 c.stderr.resume();c.stdin.on('error',()=>{});
 const abort=()=>{c.kill('SIGKILL');done(busyError());};
 const done=(err,b)=>{if(closed)return;closed=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);err?reject(err):resolve(b)};
 const fail=()=>Object.assign(Error('Arabic accountability PDF could not be generated'),{status:503});
 const timer=setTimeout(()=>{c.kill('SIGKILL');done(fail())},8000);signal?.addEventListener('abort',abort,{once:true});
 c.once('error',()=>done(fail()));
 c.stdout.on('data',chunk=>{total+=chunk.length;if(total>5*1024*1024){c.kill('SIGKILL');done(fail());return}if(!closed)chunks.push(chunk)});
 c.once('close',code=>{const pdf=Buffer.concat(chunks);if(code!==0||pdf.subarray(0,5).toString()!=='%PDF-')return done(fail());done(null,pdf)});
 c.stdin.end(issuerStamp?JSON.stringify({html,stamp:schoolStamp,issuerStamp}):schoolStamp?JSON.stringify({html,stamp:schoolStamp}):html);
 });
}
// At most two renderer subprocesses, with the same priority queue and
// per-job limits as before. Reuse only the interpreter/font initialization;
// HTML, stamps and output are passed as isolated bounded frames and never
// used to authorize or cache a different document.
const workerSlots=new Set(),workerIdle=45000,workerMaxJobs=24,workerOutputLimit=5*1024*1024;
let startedWorkers=0,warmJobs=0,completedJobs=0;
const workerFailure=()=>Object.assign(Error('Arabic accountability PDF could not be generated'),{status:503});
function workerRefs(w,method){for(const h of [w.child,w.child.stdin,w.child.stdout,w.child.stderr])h[method]?.();}
function retire(w,error=null){if(w.retired)return;w.retired=true;clearTimeout(w.idle);workerSlots.delete(w);if(w.job){const job=w.job;w.job=null;clearTimeout(job.timer);job.reject(error||workerFailure());}w.child.kill('SIGKILL');}
function openWorker(){
 const child=spawn(process.env.HANI_PDF_PYTHON||'python3',[path.join(__dirname,'render-accountability-pdf.py'),'--worker'],{stdio:['pipe','pipe','pipe'],shell:false}),w={child,job:null,jobs:0,retired:false,idle:null};
 workerSlots.add(w);startedWorkers++;child.stderr.resume();
 child.once('error',()=>retire(w,workerFailure()));child.once('close',()=>retire(w,workerFailure()));child.stdin.on('error',()=>retire(w,workerFailure()));
 child.stdout.on('data',chunk=>{
  const job=w.job;if(w.retired)return;if(!job)return retire(w,workerFailure());
  if(job.length===null){const need=4-job.prefix.length;if(chunk.length<need){job.prefix=Buffer.concat([job.prefix,chunk]);return;}job.prefix=Buffer.concat([job.prefix,chunk.subarray(0,need)]);job.length=job.prefix.readUInt32BE();chunk=chunk.subarray(need);if(job.length<16||job.length>workerOutputLimit)return retire(w,workerFailure());}
  if(chunk.length){job.parts.push(chunk);job.received+=chunk.length;}
  if(job.received>job.length)return retire(w,workerFailure());if(job.received!==job.length)return;
  const result=Buffer.concat(job.parts,job.received);if(result.subarray(0,5).toString()!=='%PDF-')return retire(w,workerFailure());
  clearTimeout(job.timer);w.job=null;w.jobs++;completedJobs++;
  if(w.jobs>=workerMaxJobs)retire(w);else{workerRefs(w,'unref');w.idle=setTimeout(()=>retire(w),workerIdle);w.idle.unref?.();}
  job.resolve(result);
 });
 return w;
}
function runHtml(html,schoolStamp,issuerStamp){
 if(process.env.HANI_PDF_SINGLE_PROCESS==='1')return runSingleHtml(html,schoolStamp,issuerStamp);
 const mode=issuerStamp?2:schoolStamp?1:0,data=Buffer.from(mode===2?JSON.stringify({html,stamp:schoolStamp,issuerStamp}):mode===1?JSON.stringify({html,stamp:schoolStamp}):html);
 if(data.length>1500000)return Promise.reject(workerFailure());
 let w=[...workerSlots].find(x=>!x.job&&!x.retired);
 if(!w){if(workerSlots.size>=maxActive)return Promise.reject(workerFailure());w=openWorker();}else warmJobs++;
 clearTimeout(w.idle);workerRefs(w,'ref');
 return new Promise((resolve,reject)=>{
  const header=Buffer.alloc(5);header.writeUInt32BE(data.length+1);header[4]=mode;
  w.job={resolve,reject,prefix:Buffer.alloc(0),length:null,parts:[],received:0,timer:setTimeout(()=>retire(w,workerFailure()),8000)};
  w.child.stdin.write(header);w.child.stdin.write(data);
 });
}
// Aggregate counters useful for fixture diagnostics only; never record content.
function workerStats(){return {startedWorkers,warmJobs,completedJobs,live:workerSlots.size,backgroundActive:!!activeBackground};}
module.exports={formHtml,renderHtml,workerStats,vectors,logo,renderForm:(r,options)=>renderHtml(formHtml(r,{printProfile:options?.printProfile||{},includeCivilId:options?.includeCivilId===true}),{...options,schoolStamp:require('./approval-stamp.cjs').resource(r)})};
