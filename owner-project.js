'use strict';
(()=>{
const $=id=>document.getElementById(id),root=$('dashboard'),status=$('state');
const counterLabels={principal:'البنود الرئيسية المقبولة',corrections:'التصحيحات التاريخية',infrastructure:'البنية التحتية',prior_deployment:'النشر السابق',new_requests:'الطلبات الجديدة',physical_device_acceptance:'قبول الأجهزة الفعلية',student_historical:'مسار الطلاب التاريخي',base_paths_historical:'المسارات الأساسية التاريخية'};
const testLabels={publishedRegression:'الانحدار الشامل المسجل (راجع Commit)',postgresWebkit:'WebKit وقاعدة PostgreSQL',publishedNotification:'اختبار الإشعارات المسجل (راجع Commit)',stagingRehearsal:'بروفة النشر',expandedUi:'فحص الواجهات الموسع',deployment:'النشر التجريبي',external:'التحقق الخارجي',chatgpt:'حزمة ChatGPT',ownerDashboard:'اختبارات لوحة المالك',previousRegression:'إعادة اختبار الانحدار السابق'};
const verdict={success:'ناجح',failure:'فاشل',cancelled:'ملغى',skipped:'متجاوز',timed_out:'تجاوز المهلة',action_required:'يتطلب إجراء',neutral:'محايد',stale:'قديم'};
const states={fresh:['بيانات GitHub حديثة','ok'],partial:['بيانات GitHub جزئية','warn'],stale:['بيانات GitHub قديمة؛ لا تعتمد كحالة حالية','warn'],unavailable:['تعذر الوصول إلى GitHub؛ لا توجد بيانات مؤكدة','bad']};
const date=v=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'medium',timeStyle:'medium',timeZone:'Asia/Riyadh'}).format(new Date(v))+' بتوقيت الرياض':'غير موثق';
const n=v=>Number.isFinite(v)?new Intl.NumberFormat('ar-SA').format(v):'غير موثق';
const percent=v=>Number.isFinite(v)?n(v)+'٪':'غير موثق';
const short=v=>typeof v==='string'?v.slice(0,7):'غير موثق';
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function append(parent,...items){parent.append(...items.filter(Boolean));return parent}
function row(label,value){return append(node('div',undefined,'line'),node('span',label,'sub'),node('strong',value??'غير موثق'))}
function card(title,...items){return append(node('article',undefined,'card'),node('h3',title),...items)}
function metric(label,value,note){return card(label,node('div',value,'metric'),node('p',note,'sub'))}
function section(title,items){return append(node('section'),node('h2',title),append(node('div',undefined,'cards'),...items))}
function chip(text,kind=''){return node('span',text,'chip '+kind)}
function link(url,label){try{const u=new URL(url);if(u.protocol!=='https:'||u.hostname!=='github.com'||!(u.pathname==='/saarati-app/school-records'||u.pathname.startsWith('/saarati-app/school-records/'))||u.username||u.password)return null;const a=node('a',label);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a}catch{return null}}
function bar(p){if(!Number.isFinite(p)||p<0||p>100)return null;const box=node('div',undefined,'bar'),fill=node('span');fill.style.width=p+'%';box.setAttribute('role','progressbar');box.setAttribute('aria-label','نسبة القبول');box.setAttribute('aria-valuenow',String(p));box.setAttribute('aria-valuemin','0');box.setAttribute('aria-valuemax','100');return append(box,fill)}
function notice(text){return node('p',text,'notice')}
function runCard(key,entry,stale=false){
 const actual=entry?.actual??entry;
 const haveCount=Number.isFinite(entry?.passed)&&Number.isFinite(entry?.total);
 const conclusion=actual?.conclusion;
 const label=actual?.status==='in_progress'?'اختبار قيد التنفيذ':actual?.status==='queued'?'بانتظار التنفيذ':verdict[conclusion]||'حالة غير مؤكدة';
 return card(testLabels[key]||key,chip((stale?'آخر حالة موثقة: ':'')+label,conclusion==='success'?'ok':conclusion==='failure'||conclusion==='timed_out'?'bad':'warn'),
  haveCount?node('div',n(entry.passed)+' / '+n(entry.total),'metric'):node('p','عدد الحالات غير موثق لهذه المحاولة','sub'),
  haveCount?row('نسبة النجاح الموثقة',percent(entry.passPercent)):null,
  haveCount?row('الفشل في السجل',n(entry.failed)):null,
  row('آخر تحديث للاختبار',date(actual?.updatedAt)),actual?.commit?node('p','Commit: '+short(actual.commit),'mono'):null,
  actual?.url?link(actual.url,'دليل GitHub Actions'):null)
}
function group(id,title,value,items,opened){
 const box=node('details',undefined,'card counter-group');box.dataset.counterGroup=id;box.open=opened.has(id);
 const sum=append(node('summary'),node('span',title),node('strong',value,'metric'));
 return append(box,sum,...items);
}
const auditLabels={partial:'دليل جزئي مرتبط',review:'تدقيق فردي مطلوب',missing:'نقص مثبت',automated:'نجاح آلي ضمن النطاق فقط',deferred:'مؤجل'};
const activityLabels={success:'ناجحة',failure:'فاشلة',active:'قيد التنفيذ / الانتظار',other:'أخرى'};
const countRows=(counts,labels)=>Object.entries(labels).map(([k,l])=>row(l,n(counts?.[k])));
function render(result){
 const detailsOpen=root.querySelector('.details-panel')?.open===true;
 const opened=new Set([...root.querySelectorAll('details[data-counter-group][open]')].map(e=>e.dataset.counterGroup));
 const focus=document.activeElement?.closest('summary')?.parentElement?.dataset.counterGroup;
 root.replaceChildren();root.hidden=false;
 const snap=result.snapshot,server=result.server||{},state=states[result.sourceStatus]||states.unavailable;
 const live=result.live||{},current=live.progress||{},activity=live.activity||{};
 const freshest=current.counters||snap?.counters;
 const strip=node('div',undefined,'compact-strip');
 append(strip,chip(server.status==='ready'?'الخادم جاهز':'جاهزية الخادم غير مؤكدة',server.status==='ready'?'ok':'warn'),chip(current.status==='fresh'?'العدادات محدثة':current.status==='stale'||freshest?'آخر عدادات محفوظة':'العدادات غير متاحة',current.status==='fresh'?'ok':'warn'),node('span','الإصدار '+short(server.release)),node('span','آخر قراءة العدادات: '+date(current.checkedAt||snap?.source?.githubCheckedAt),'muted'));
 append(root,strip);
 const counts=activity.counts||{},records=result.records||{};
 const logged=snap?.handoverLog||[];
 const attributed=agent=>{
  const commits=new Set(logged.filter(x=>x.agent===agent).map(x=>x.commit).filter(Boolean));
  return commits.size?n(commits.size):'غير موثق';
 };
 const acceptance=Object.entries(freshest||{}).map(([k,c])=>group('acceptance-'+k,counterLabels[k]||k,n(c?.done)+' / '+n(c?.total),[row('المقبول',n(c?.done)),row('المتبقي',n(c?.remaining)),row('الإجمالي',n(c?.total)),row('نسبة القبول',percent(c?.percent))],opened));
 const audit=current.audit||snap?.audit;
 const auditGroup=group('audit','تدقيق Excel المرجعي',n(audit?.total),[...(audit?countRows(audit.counts,auditLabels):[]),...(audit?.groups||[]).map(g=>group('audit-'+g.id,g.label,n(g.total),[row('الأولوية',g.priority),...countRows(g.counts,auditLabels)],opened)),row('تاريخ المرجع',audit?.asOf||'غير موثق'),node('p','نتائج التدقيق التاريخية، لا تمثل إنجازًا أو قبولًا جديدًا.','sub')],opened);
 const w=current.work;
 const labels={verified:'مؤكد بالدليل',recorded:'مسجل؛ التحقق المستقل غير متاح',unknown:'غير موثق',failed:'فشل الاختبار', 'in-progress':'الاختبار جارٍ','not-applicable':'غير مطلوب'};
 const loggedTasks=current.taskLedger||snap?.taskLedger;
 const taskRows=Array.isArray(loggedTasks)?loggedTasks.map(t=>{
   const proof=(snap?.taskLedger||[]).find(p=>p.id===t.id&&p.commit===t.commit&&p.test===t.test&&p.deployment===t.deployment&&p.external===t.external&&p.release===t.release);
   const freshProof=proof&&['fresh','partial'].includes(result.sourceStatus);
   const github=freshProof?proof.github:t.commit?'recorded':'unknown';
   const tested=freshProof?proof.tested:t.test?'recorded':'unknown';
   const hosted=freshProof&&server.release===t.release&&server.status==='ready'?proof.server:t.release?'recorded':'unknown';
   return {...t,github,tested,hosted,school:t.kind==='school-record'?'unknown':'not-applicable'};
 }):null;
 const taskGroup=group('task-upload','متابعة رفع المهام',taskRows?n(taskRows.length):'غير موثق',[
   ...(taskRows||[]).map(t=>group('task-'+t.id,t.label,t.hosted==='verified'?'منشور':t.tested==='verified'?'مختبر':t.github==='verified'?'مرفوع':'غير مؤكد',[
     row('المسؤول',t.agent),row('GitHub',labels[t.github]),row('الاختبار',labels[t.tested]),row('مرفقي',labels[t.hosted]),row('سجلات المدرسة',labels[t.school]),
     t.commit?link('https://github.com/saarati-app/school-records/commit/'+t.commit,'دليل Commit'):null,
     t.test?link('https://github.com/saarati-app/school-records/actions/runs/'+t.test,'دليل الاختبار'):null,
     t.deployment?link('https://github.com/saarati-app/school-records/actions/runs/'+t.deployment,'دليل النشر'):null,
     t.external?link('https://github.com/saarati-app/school-records/actions/runs/'+t.external,'التحقق الخارجي'):null
   ],opened)),
   node('p','الرفع والاختبار والنشر منفصلة؛ لا يُحسب رفع سجل مدرسي من عدد السجلات الإجمالي أو من نجاح البرمجة.','sub')
 ],opened);


 append(root,section('العدادات الرئيسية',[
 group('acceptance','عدادات الإنجاز والقبول',freshest?.principal?n(freshest.principal.done)+' / '+n(freshest.principal.total):'غير موثق',[
  row('المؤشر التاريخي (ليس جاهزية الإطلاق)',percent(current.historicalGeneralPct??snap?.historicalGeneralPct)),
  ...acceptance,row('آخر قراءة',date(current.checkedAt||snap?.source?.githubCheckedAt))
 ],opened),
 auditGroup,
 taskGroup,
 group('records','السجلات المحفوظة على الخادم',n(records.saved),[
  row('السجلات المركزية',n(records.saved)),row('نسخ PDF المؤرشفة',n(records.archived)),
  node('p','أعداد من قاعدة بيانات المدرسة. النسخ المؤرشفة ليست بنود قبول.','sub')
 ],opened),
 group('github','نشاط GitHub الفعلي اليوم',n(activity.total),[
  row('نسخ مختلفة خضعت للتشغيل في العينة',n(activity.distinctCommits)),
  row('ناجحة',n(counts.success)),row('فاشلة',n(counts.failure)),row('قيد التنفيذ / الانتظار',n(counts.active)),row('أخرى',n(counts.other)),
  row('حجم العينة',n(activity.sampleSize)),...(activity.workflows||[]).map(g=>group('workflow-'+encodeURIComponent(g.key),g.name,n(g.total),[...countRows(g.counts,activityLabels),row('آخر تحديث',date(g.latest?.at)),link(g.latest?.url,'دليل التشغيل')],opened)),row('آخر قراءة',date(activity.checkedAt)),
  node('p','تشغيلات GitHub وليست عدد مرات الرفع أو المهام المكتملة.','sub')
 ],opened),
 group('agents','التزامات Dot وChatGPT الموثقة',logged.length?n(new Set(logged.map(h=>h.commit).filter(Boolean)).size):'غير موثق',[
  row('Dot · التزامات فريدة في سجل التسليم',attributed('Dot')),
  row('ChatGPT · التزامات فريدة في سجل التسليم',attributed('ChatGPT')),
  row('مهام مسجلة بأدلة مستقلة',taskRows?n(taskRows.length):'غير موثق'),w?group('work-checkpoint','آخر حزمة موثقة',short(w.checkpoint),[row('الحالة المسجلة',w.recordedStatus||w.status),row('الفرع',w.branch||'غير موثق'),row('وقت الدليل',date(w.recordedAt)),node('p',w.scope||'غير موثق','sub'),w.run?link('https://github.com/saarati-app/school-records/actions/runs/'+w.run,'دليل الاختبار'):null,node('p','لا يعني سجل العمل أن الوكيل يعمل الآن.','sub')],opened):null,
  node('p','من أحدث سجل تسليم متاح فقط، لا ننسب رفعًا إلى وكيل من التخمين. لا تجمع العددين إذا ظهر الالتزام عند الجهتين.','sub')
 ],opened),
 group('server','خادم مرفقي',server.release?short(server.release):'غير موثق',[
  row('الجاهزية',server.status==='ready'?'جاهز':server.status==='not-ready'?'لم يجتز الفحص':'غير مؤكدة'),
  row('آخر فحص',date(server.checkedAt)),row('آخر نشر',date(server.deployedAt)),
  row('مطابقة الإصدار لدليل النشر',server.releaseMatch===true?'مطابق':server.releaseMatch===false?'غير مطابق':'غير موثق'),
  snap?.tests?.external?.actual?.url?link(snap.tests.external.actual.url,'دليل التحقق الخارجي'):null
 ],opened)
 ]));
 if(focus)[...root.querySelectorAll('details[data-counter-group]')].find(e=>e.dataset.counterGroup===focus)?.querySelector('summary')?.focus({preventScroll:true});
 const verifiedTests=Object.entries(snap?.tests||{}).filter(([,t])=>t?.verified===true&&Number.isFinite(t.passed)&&Number.isFinite(t.total));
 if(verifiedTests.length)append(root,section('أعداد الاختبارات المثبتة',verifiedTests.map(([key,t])=>group('test-'+key,testLabels[key]||key,n(t.passed)+' / '+n(t.total),[row('ناجح',n(t.passed)),row('فاشل',n(t.failed)),row('نسبة النجاح',percent(t.passPercent)),row('الإصدار',short(t.expectedCommit)),link(t.actual?.url,'دليل الاختبار')],opened))));
 if(current.status!=='fresh'||activity.status!=='fresh')append(root,notice('قد تتأخر المصادر أو تتعذر؛ لا تزيد العدادات دون تغيّر الدليل الحقيقي.'));
 const details=node('details',undefined,'details-panel');details.open=detailsOpen;details.append(node('summary','الأدلة والتفاصيل الفنية'));root.append(details);
 // Build preserved technical evidence in a closed panel, not the main screen.
 const rootContent=details;

 append(rootContent,section('حالة البيئة ومصدر البيانات',[
 card('الخادم وقاعدة البيانات',chip(server.status==='ready'?'جاهز حسب الفحص الحالي':server.status==='not-ready'?'لم يجتز فحص الجاهزية':'غير مؤكد',server.status==='ready'?'ok':'warn'),row('آخر فحص',date(server.checkedAt)),row('الإصدار النشط',short(server.release)),server.release?node('p',server.release,'mono'):null,row('تاريخ النشر',date(server.deployedAt))),
 card('بيانات المتابعة',chip(state[0],state[1]),row('آخر قراءة من GitHub',date(snap?.source?.githubCheckedAt)),row('آخر تاريخ سجل',snap?.source?.recordDay||'غير موثق'),
  row('رأس الفرع',short(snap?.source?.head)),link(snap?.links?.workStatus,'سجل الحالة المشترك')),
 card('مطابقة الإصدار',chip(server.releaseMatch===true?'مطابق للسجل':server.releaseMatch===false?'اختلاف يحتاج مراجعة':'غير مؤكد',server.releaseMatch===true?'ok':'warn'),row('آخر نسخة مثبتة في السجل',short(server.recordedRelease)),row('آخر إثبات للنشر',date(snap?.documentedRelease?.at)))
 ]));
 if(result.sourceStatus!=='fresh')append(rootContent,notice(state[0]+'. لا تمثل المعلومات غير المحدثة نشاطًا مباشرًا.'));
 if(server.releaseMatch===false)append(rootContent,notice('الإصدار النشط مختلف عن سجل النشر؛ افحص أدلة النشر قبل أي دمج.'));
 if(!snap){append(rootContent,node('p','لا توجد بيانات GitHub مؤكدة حاليًا. أعد المحاولة بعد قليل.','empty'));return}
 const scopeCards=snap.scopes.map(s=>{
  const flag=s.state==='test-in-progress'?'اختبار موثق قيد التنفيذ':s.state==='recent-evidence'?'نشاط موثق حديث':s.state==='stale'?'آخر دليل قديم أو غير محدث':'لا دليل حديث';
  return card(s.agent,chip(flag,s.state==='recent-evidence'?'ok':s.state==='test-in-progress'?'info':'warn'),node('p',s.scope||'لا يوجد نطاق موثق','sub'),
  row('الفرع',s.branch||'غير موثق'),row('نقطة الاستئناف',short(s.checkpoint)),s.checkpoint?node('p',s.checkpoint,'mono'):null,row('رأس الفرع',short(s.branchHead)),row('آخر نشاط موثق',date(s.lastEvidenceAt)),
  s.branchAdvanced===true?notice('رأس الفرع مختلف عن نقطة الاستئناف؛ راجع التغييرات (ليس بالضرورة تعارضًا).'):null,
  node('p','حالة تشغيل الجهة نفسها: غير مؤكدة.','sub'),link(s.url,'فتح الفرع'),link(s.test?.url,'دليل الاختبار'))
 });
 append(rootContent,section('ChatGPT وDot — آخر نطاقات العمل المسجلة',scopeCards));
 append(rootContent,notice(snap.overlap===null?'لم يتوفر دليل مقارنة الفروع؛ التعارض غير معلوم.':snap.overlap>0?'توجد '+n(snap.overlap)+' ملفات متداخلة في المقارنة. يلزم مراجعة الدمج؛ لا يعني ذلك تعارضًا مؤكدًا.':'لا تداخل ملفات ظاهر في المقارنة الحالية؛ لا يمثل ذلك ضمانًا للدمج.'));
 append(rootContent,section('مؤشرات الإنجاز والقبول',[
 metric('المؤشر العام التاريخي',percent(snap.historicalGeneralPct),'نسبة تاريخية معتمدة؛ لا تعاد أوزانها دون أصل موثق.'),
 metric('اكتمال البرمجة',percent(snap.programmingCompletionPct),'لا يوجد مقام مستقل موثق للبرمجة؛ القبول الرئيسي ليس نسبة البرمجة.'),
 ...Object.entries(snap.counters).map(([k,c])=>card(counterLabels[k]||k,node('div',n(c.done)+' / '+n(c.total),'metric'),bar(c.percent),row('نسبة القبول',percent(c.percent)),row('المتبقي',n(c.remaining))))
 ]));
 append(rootContent,section('الاختبارات الفعلية',Object.entries(snap.tests).filter(([,v])=>v!==null).map(([k,v])=>runCard(k,v,result.sourceStatus!=='fresh'))));
 const er=snap.errors,incident=er.documentedIncident;
 append(rootContent,section('الأخطاء والتصحيحات',[
 card('التصحيحات التاريخية',row('المصحح',n(er.historicalCorrections?.done)),row('الإجمالي',n(er.historicalCorrections?.total)),row('المتبقي في هذا العداد',n(er.historicalCorrections?.remaining))),
 card('الفشل الموثق وإعادة اختباره',incident?row('عدد الفشل السابق',n(incident.failed)):row('سجل الفشل','غير موثق'),incident?chip(incident.resolution==='retest-passed'?'نجحت إعادة الاختبار':'غير مغلق بالدليل',incident.resolution==='retest-passed'?'ok':'warn'):null,
 incident?row('نجاح إعادة الاختبار',n(incident.retestPassed)):null,incident?link('https://github.com/saarati-app/school-records/actions/runs/'+incident.originalRun,'دليل الفشل'):null,incident?.retest?link('https://github.com/saarati-app/school-records/actions/runs/'+incident.retest,'دليل إعادة الاختبار'):null),
 metric('الأخطاء المفتوحة الإجمالية',n(er.openCount),'لا يوجد عداد مستقل موثق لجميع الأخطاء المفتوحة؛ لا يعرض صفرًا.')
 ]));
 append(rootContent,node('h2','تسليم واستلام العمل'),card('نقاط التسليم والاستئناف الموثقة',...(snap.handoverLog?.length?snap.handoverLog.map(h=>append(node('div',undefined,'history'),row(h.agent,h.kind==='staging-deployed'?'نشر تجريبي':h.kind==='handover'?'تسليم موثق':'نقطة حفظ'),row('الفرع',h.branch),node('p',date(h.at),'sub'),link('https://github.com/saarati-app/school-records/commit/'+h.commit,short(h.commit)))):[node('p','لا توجد إدخالات تسليم منظمة في المصدر؛ راجع سجل التغييرات.','sub')])),card('آخر تحديثات ملف WORK_STATUS.json',node('p','سجل تغييرات المرجع المشترك، وليس إثباتًا لحضور الوكيل المباشر.','sub'),append(node('div',undefined,'history'),...snap.handovers.map(h=>append(node('div'),link(h.url,short(h.commit)),node('p',date(h.at),'sub')))),link(snap.links.handover,'تعليمات التسليم والاستلام')));
 append(rootContent,node('h2','المراجع والإصدارات'),card('روابط المشروع',append(node('div',undefined,'links'),link(snap.links.repository,'المستودع'),link(snap.links.master,'المرجع الرئيسي'),link(snap.links.workStatus,'حالة العمل'),link(snap.links.progress,'العدادات'),link(snap.links.tests,'سجل الاختبارات'),snap.documentedRelease.sha?link('https://github.com/saarati-app/school-records/commit/'+snap.documentedRelease.sha,'الإصدار المنشور'):null)));
 if(snap.source.warnings.length)append(rootContent,notice('تعذر جلب '+n(snap.source.warnings.length)+' مصدرًا فرعيًا؛ تظهر القيم غير المتاحة دون تخمين.'));
}
let generation=0,active=true,pending=null;
function clear(message){generation++;pending?.abort();pending=null;root.replaceChildren();root.hidden=true;root.setAttribute('aria-busy','false');$('refresh').disabled=false;status.textContent=message}
async function load(){
 if(!active||document.hidden||pending)return;
 if(navigator.onLine===false){clear('الاتصال غير متاح؛ تم إخفاء بيانات المتابعة.');return}
 const g=++generation,controller=new AbortController();pending=controller;$('refresh').disabled=true;root.setAttribute('aria-busy','true');status.textContent='جارٍ التحقق من الصلاحية ومصادر البيانات…';
 const timer=setTimeout(()=>{if(g===generation)clear('انتهت مهلة التحقق؛ لم تعرض بيانات غير مؤكدة.')},45000);
 try{
  const response=await fetch('/api/signing/project-owner/dashboard',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
  if(g!==generation||!active||document.hidden)return;
  if(!response.ok)throw Error(response.status===401||response.status===403?'access':'network');
  const result=await response.json();if(g!==generation||!active||document.hidden)return;
  render(result);status.textContent='تحديث تلقائي كل ١٠ ثوانٍ · آخر فحص: '+date(result.checkedAt);
 }catch(e){if(g===generation)clear(e.message==='access'?'انتهت الجلسة أو الحساب غير مخول لهذه اللوحة.':'تعذر التحقق من بيانات المتابعة.')}
 finally{clearTimeout(timer);if(g===generation){pending=null;$('refresh').disabled=false;root.setAttribute('aria-busy','false')}}
}
$('refresh').onclick=load;
window.addEventListener('offline',()=>clear('الاتصال غير متاح؛ تم إخفاء البيانات.'));
window.addEventListener('online',load);
window.addEventListener('pagehide',()=>{active=false;clear('تم إخفاء بيانات اللوحة.')});
window.addEventListener('pageshow',e=>{active=true;if(e.persisted)load()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)clear('تم إخفاء بيانات اللوحة.');else load()});
setInterval(load,10000);
load();
})();


