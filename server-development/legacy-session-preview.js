'use strict';
(()=>{
 const bar=document.createElement('aside');bar.setAttribute('aria-label','الجلسة المركزية');bar.style.cssText='position:fixed;bottom:0;right:0;left:0;z-index:99998;background:#174c43;color:white;padding:8px;text-align:center;font:14px system-ui';
 const status=document.createElement('span');status.setAttribute('role','status');const link=document.createElement('a');link.href='/hani-portal.html';link.textContent='بوابة مدير المدرسة';link.style.cssText='color:white;margin-inline:12px;text-decoration:underline';
 const save=document.createElement('button'),download=document.createElement('button');save.textContent='حفظ نسخة تجريبية مركزية';download.textContent='تنزيل النسخة المركزية';save.hidden=download.hidden=true;save.disabled=download.disabled=true;const restore=document.createElement('button');restore.textContent='استعادة النسخة المركزية محليًا';restore.hidden=true;restore.disabled=true;const sync=document.createElement('button');sync.textContent='تفعيل الحفظ التلقائي التجريبي';sync.hidden=true;const rollback=document.createElement('button');rollback.textContent='استعادة النسخة المحلية السابقة';rollback.hidden=true;rollback.disabled=true;const review=document.createElement('a');review.href='/legacy-review.html';review.textContent='مراجعة الترحيل';review.style.cssText='color:white;margin-inline:12px';review.hidden=true;const checkButton=document.createElement('button');checkButton.textContent='تحقق من النسخة المركزية';checkButton.hidden=true;const recovery=document.createElement('a');recovery.href='/hani-account-recovery.html';recovery.textContent='استعادة اسم المستخدم أو كلمة المرور';recovery.style.cssText='color:white;margin-inline:12px;text-decoration:underline';bar.append(status,link,recovery,save,download,restore,sync,rollback,review,checkButton);document.body.append(bar);bar.style.maxHeight='32vh';bar.style.overflowY='auto';const space=()=>{if(document.querySelector('meta[name="hani-native-v5"]'))return;const h=Math.ceil(bar.getBoundingClientRect().height);document.documentElement.style.scrollPaddingBottom=(h+16)+'px';document.documentElement.style.scrollPaddingTop='100px';document.body.style.paddingBottom=(h+24)+'px'};if(window.ResizeObserver)new ResizeObserver(space).observe(bar);space();const isHosted=!!document.querySelector('meta[name="hani-native-v5"]');if(isHosted){link.textContent='إدارة حسابي والخروج';bar.hidden=true;bar.style.cssText='display:none;position:static;background:#174c43;color:white;padding:12px;border-radius:12px;text-align:start;font:14px system-ui';}const counters=document.createElement('summary'),counterDetails=document.createElement('details'),counterRows=document.createElement('div');if(isHosted){counterDetails.style.cssText='max-height:35vh;overflow:auto;text-align:start;margin-bottom:5px';counters.style.cssText='font-weight:700;cursor:pointer';const full=document.createElement('a');full.href='/api/signing/owner-project.html';full.textContent='تفاصيل عدادات التطوير';full.style.cssText='color:white;display:inline-block;text-decoration:underline;padding:6px';counterDetails.append(counters,counterRows,full);bar.prepend(counterDetails)}
 let revision=null,busy=false,account=null,epoch=0,central=null,owned=null,autoOwner=null,autoRunning=false,autoPaused=false;
 const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
 async function request(path,options={}){return fetch('/api/signing/'+path,{credentials:'same-origin',cache:'no-store',...options})}
 async function local(){const storage=window.schoolStorage492;await storage.idle();await storage.verify();const payload=storage.readInitial();if(!payload)throw Error('لا توجد نسخة محلية مؤكدة');return payload}
 async function sameAccount(owner){const me=await request('me');if(!me.ok)return false;const a=await me.json();return a.id===owner&&a.role==='manager'}
 function controls(){if(isHosted)mountSyncWarning();checkButton.disabled=busy||autoRunning||!account||navigator.onLine===false;save.disabled=busy||revision===null;download.disabled=busy||!central?.payload;restore.disabled=busy||!central?.payload;sync.disabled=busy||revision===null;rollback.disabled=busy||!account;sync.textContent=autoOwner===account&&account?'إيقاف الحفظ التلقائي التجريبي':'تفعيل الحفظ التلقائي التجريبي'}
 async function refresh(){if(busy)return;const generation=++epoch;revision=null;account=null;central=null;review.hidden=checkButton.hidden=viewLedger.hidden=true;resetLedger();save.hidden=download.hidden=restore.hidden=sync.hidden=rollback.hidden=true;controls();status.textContent='معاينة محلية — البيانات غير متزامنة';try{
 const r=await request('me');if(!r.ok)return;const a=await r.json();if(generation!==epoch)return;if(a.role!=='manager'){status.textContent='جلسة مركزية أخرى — لا يوجد ربط ببيانات المعاينة';return}
 status.textContent='جلسة المدير المركزية متصلة — المعاينة محلية فقط';const stage=await request('legacy-stage');if(!stage.ok)return;const snapshot=await stage.json();if(generation!==epoch)return;
 account=a.id;central=snapshot;mountDailyLinks();mountPlannerBadge();review.hidden=checkButton.hidden=viewLedger.hidden=false;rollback.hidden=false;if(autoOwner&&autoOwner!==account)autoOwner=null;save.hidden=sync.hidden=false;download.hidden=restore.hidden=!snapshot.payload;
 if(snapshot.revision===0||(owned?.account===a.id&&owned.revision===snapshot.revision))revision=snapshot.revision;
 else{try{if(canonical(await local())===canonical(snapshot.payload)){revision=snapshot.revision;if(isHosted&&!autoPaused)autoOwner=account}}catch{}}
 if(generation!==epoch)return;if(isHosted)void refreshOwnerCounters();if(revision===null)status.textContent='نسخة مركزية مختلفة — الحفظ محظور حتى مراجعتها';controls();
 }catch{}}
 async function pushSnapshot(automatic=false){if(busy||revision===null||!account)return;const expected=revision,owner=account,generation=epoch;busy=true;controls();try{const payload=await local();if(automatic&&central?.payload&&canonical(payload)===canonical(central.payload))return;if(!(await sameAccount(owner))||epoch!==generation)throw Error('تغيرت الجلسة');const result=await request('legacy-stage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:expected,payload,expectedAccount:owner})});if(result.status===409){revision=null;owned=null;autoOwner=null;throw Error('توجد نسخة مركزية أحدث؛ لم تستبدل البيانات')}if(!result.ok)throw Error('تعذر الحفظ المركزي؛ النسخة المحلية محفوظة');const next=await result.json();if(epoch===generation){revision=next.revision;owned={account:owner,revision};if(Array.isArray(next.numbered)&&isHosted){let changed=false;for(const n of next.numbered){const found=payload[n.kind]?.find(x=>String(x.id)===n.id);if(found)found.transactionNumber=n.number;const live=db[n.kind]?.find(x=>String(x.id)===n.id);if(live&&live.transactionNumber!==n.number){live.transactionNumber=n.number;changed=true}}if(changed)await writeSchool49(db);mountTransactionNumber();}central={revision,payload};if(isHosted&&!autoPaused)autoOwner=owner;download.hidden=restore.hidden=false;status.textContent='تم حفظ النسخة التجريبية المركزية — إصدار '+revision}}catch(e){status.textContent=e.message}finally{busy=false;controls()}}
 save.onclick=()=>pushSnapshot(false);
 sync.onclick=()=>{if(busy||!account||revision===null)return;autoOwner=autoOwner===account?null:account;autoPaused=!autoOwner;controls();if(autoOwner)tick()};
 async function refreshOwnerCounters(){if(!isHosted||document.hidden||!navigator.onLine||!account)return;const owner=account,g=epoch;try{const r=await request('project-owner/summary');if(!r.ok)throw Error('Access');const v=await r.json();if(g!==epoch||account!==owner||!(await sameAccount(owner))){counterRows.replaceChildren();counters.textContent='العدادات غير متاحة';return}const f=n=>Number.isSafeInteger(n)?String(n):'—',p=v.progress?.counters?.principal;counters.textContent='القبول '+f(p?.done)+' / '+f(p?.total)+' · السجلات '+f(v.records?.saved)+' · PDF '+f(v.records?.archived)+' · GitHub '+f(v.activity?.total)+' · مرفقي '+(typeof v.release==='string'?v.release.slice(0,7):'—')+(v.progress?.status==='fresh'?'':' · المصدر غير محدث');const labels={principal:'البنود المقبولة',corrections:'التصحيحات',infrastructure:'البنية التحتية',prior_deployment:'النشر السابق',new_requests:'الإضافات',physical_device_acceptance:'قبول الأجهزة',student_historical:'الطلاب التاريخي',base_paths_historical:'المسارات التاريخية'};const items=Object.entries(labels).map(([key,label])=>{const c=v.progress?.counters?.[key];const row=document.createElement('div');row.textContent=label+' '+f(c?.done)+' / '+f(c?.total)+' · المتبقي '+f(c?.remaining);return row});counterRows.replaceChildren(...items)}catch{counters.textContent='تعذر تحديث العدادات';counterRows.replaceChildren()}}
 async function tick(manual=false){if(autoRunning||busy||document.hidden||!navigator.onLine||!account)return;autoRunning=true;controls();const owner=account,generation=epoch;try{if(!(await sameAccount(owner))){autoOwner=null;workspace?.close();if(document.querySelector('meta[name="hani-native-v5"]')){location.replace('/');return}await refresh();return}const result=await request('legacy-stage/preview');if(!result.ok){if(manual)status.textContent='تعذر التحقق من النسخة المركزية؛ النسخة المحلية لم تتغير';return}const remote=await result.json();if(generation!==epoch||account!==owner||busy)return;if(!Number.isSafeInteger(remote.revision)||remote.revision<0)return;if(remote.revision!==central?.revision){const latest=await request('legacy-stage');if(!latest.ok)return;const snapshot=await latest.json();if(generation!==epoch||account!==owner||busy||!(await sameAccount(owner)))return;if(generation!==epoch||account!==owner||busy)return;const before=central;const canPull=!manual&&ledgerPanel.hidden&&isHosted&&!autoPaused&&autoOwner===owner&&revision===before?.revision&&before.payload&&snapshot.payload&&typeof route!=='undefined'&&route==='home'&&typeof draft!=='undefined'&&!draft&&typeof renderedDraft!=='undefined'&&!renderedDraft&&!window.schoolStorage492.busy&&!document.querySelector('form :focus');if(canPull){const payload=await local(),localRevision=window.schoolStorage492.state.revision;if(generation===epoch&&account===owner&&!busy&&!window.schoolStorage492.busy&&route==='home'&&!draft&&!renderedDraft&&!document.querySelector('form :focus')&&canonical(payload)===canonical(before.payload)&&await sameAccount(owner)&&generation===epoch&&account===owner&&!busy&&route==='home'&&!draft&&!renderedDraft&&ledgerPanel.hidden){busy=true;controls();try{await replaceLocal(snapshot.payload,{revision:localRevision,payload},owner);location.reload();return}finally{busy=false}}}central=snapshot;revision=null;autoOwner=null;owned=null;download.hidden=restore.hidden=!snapshot.payload;status.textContent='توجد نسخة مركزية أحدث — راجعها واستعدها؛ لم تُستبدل النسخة المحلية';return}if(manual)status.textContent=revision===null?'النسختان مختلفتان؛ لم تُستبدل النسخة المحلية':'النسخة المركزية الحالية: إصدار '+remote.revision;else if(autoOwner===owner&&revision!==null)await pushSnapshot(true)}catch{}finally{autoRunning=false;controls()}}
 window.addEventListener('online',()=>{void tick();void refreshOwnerCounters()});checkButton.onclick=()=>void tick(true);setInterval(()=>{void tick();void refreshOwnerCounters()},10000);if(isHosted)addEventListener('pageshow',()=>void refreshOwnerCounters());
 download.onclick=async()=>{if(busy||!account)return;const owner=account;busy=true;controls();try{if(!(await sameAccount(owner)))throw Error('تغيرت الجلسة');const r=await request('legacy-stage');if(!r.ok)throw Error('تعذر استرجاع النسخة المركزية');const snapshot=await r.json();if(!snapshot.payload||!(await sameAccount(owner)))throw Error('لا توجد نسخة متاحة');window.schoolStorage492.exportText(JSON.stringify(snapshot.payload),'School-Central-Stage-'+snapshot.revision+'.json');status.textContent='تم تجهيز النسخة المركزية للتنزيل — دون تغيير البيانات المحلية'}catch(e){status.textContent=e.message}finally{busy=false;controls()}};
 async function replaceLocal(payload,expected,owner){
 const json=JSON.stringify(payload);if(payload?.schema!==1||!Array.isArray(payload.staff)||!Array.isArray(payload.events))throw Error('بنية النسخة المركزية غير صالحة');
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('school-records-durable-492',1);r.onupgradeneeded=()=>{r.transaction.abort()};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('أغلق النوافذ الأخرى'))});
 try{await new Promise((resolve,reject)=>{let tx;try{tx=db.transaction('snapshots','readwrite',{durability:'strict'})}catch{tx=db.transaction('snapshots','readwrite')}const s=tx.objectStore('snapshots'),r=s.get('current');let reason;tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(reason||tx.error||Error('تعذر الاسترجاع'));r.onsuccess=()=>{try{const old=r.result;if(!old||old.rev!==expected.revision||canonical(JSON.parse(old.json))!==canonical(expected.payload))throw Error('تغيرت النسخة المحلية؛ أعد المحاولة');const next={rev:old.rev+1,json,at:new Date().toISOString()};s.put({...old,owner},'central-restore-backup-'+crypto.randomUUID());s.put(old,'previous');s.put(next,'current')}catch(e){reason=e;tx.abort()}}})}finally{db.close()}
 }
 restore.onclick=async()=>{if(busy||!account||!central?.payload)return;const owner=account,expectedCentral=central.revision;busy=true;controls();try{
 const payload=await local(),localRevision=window.schoolStorage492.state.revision;
 if(!window.confirm('استعادة النسخة المركزية بدل النسخة المحلية؟ ستُحفظ النسخة المحلية السابقة في نسخة احتياطية داخل الجهاز.'))return;
 if(!(await sameAccount(owner)))throw Error('تغيرت الجلسة');const r=await request('legacy-stage');if(!r.ok)throw Error('تعذر قراءة النسخة المركزية');const snapshot=await r.json();if(snapshot.revision!==expectedCentral||!snapshot.payload||!(await sameAccount(owner)))throw Error('تغيرت النسخة المركزية أو الجلسة؛ أعد المراجعة');
 await window.schoolStorage492.idle();await replaceLocal(snapshot.payload,{revision:localRevision,payload},owner);location.reload();
 }catch(e){status.textContent=e.message}finally{busy=false;controls()}};

 async function previousBackup(owner){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('school-records-durable-492',1);r.onupgradeneeded=()=>r.transaction.abort();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readonly'),store=tx.objectStore('snapshots'),keys=store.getAllKeys(),rows=store.getAll();tx.oncomplete=()=>{const matches=rows.result.filter((row,i)=>String(keys.result[i]).startsWith('central-restore-backup-')&&row.owner===owner).sort((a,b)=>b.rev-a.rev);resolve(matches[0]||null)};tx.onabort=tx.onerror=()=>reject(tx.error)})}finally{db.close()}
 }
 rollback.onclick=async()=>{if(busy||!account)return;const owner=account;busy=true;controls();try{if(!(await sameAccount(owner)))throw Error('تغيرت الجلسة');const backup=await previousBackup(owner);if(!backup)throw Error('لا توجد نسخة محلية سابقة مرتبطة بهذا الحساب');const payload=await local(),localRevision=window.schoolStorage492.state.revision;if(!window.confirm('استعادة النسخة المحلية السابقة؟ سيتم حفظ النسخة الحالية أيضًا.'))return;if(!(await sameAccount(owner)))throw Error('تغيرت الجلسة');autoOwner=null;await window.schoolStorage492.idle();await replaceLocal(JSON.parse(backup.json),{revision:localRevision,payload},owner);location.reload()}catch(e){status.textContent=e.message}finally{busy=false;controls()}};
 // One explicitly saved canonical work item. Does not hydrate or upload a legacy snapshot.
 const viewLedger=document.createElement('button');viewLedger.textContent='عرض الغياب المحفوظ مركزيًا';viewLedger.hidden=true;bar.append(viewLedger);
 const ledgerPanel=document.createElement('section');ledgerPanel.className='panel';ledgerPanel.hidden=true;ledgerPanel.setAttribute('aria-label','الغياب المحفوظ مركزيًا');ledgerPanel.style.cssText='position:fixed;inset:max(1rem,env(safe-area-inset-top)) 1rem max(1rem,env(safe-area-inset-bottom));max-width:44rem;margin:0 auto;padding:1rem;overflow:auto;overscroll-behavior:contain;z-index:99999;background:white;color:#173532;border:1px solid #dce7e4;border-radius:20px;box-shadow:0 0 0 100vmax #17353266';
 const heading=document.createElement('h2');heading.textContent='الغياب والانتظار — السجل المركزي';
 const closeLedger=document.createElement('button');closeLedger.textContent='إغلاق السجل المركزي';closeLedger.onclick=()=>{const target=nativeSource?.button||viewLedger;resetLedger();if(target.isConnected)target.focus()};
 const nativeReview=document.createElement('p');nativeReview.hidden=true;
 const ledgerStatus=document.createElement('output');ledgerStatus.setAttribute('role','status');
 const teacherInput=document.createElement('select'),dateInput=document.createElement('input'),eventsList=document.createElement('ul');
 teacherInput.setAttribute('aria-label','المعلم في السجل المركزي');dateInput.type='date';dateInput.setAttribute('aria-label','تاريخ السجل المركزي');
 const today=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 dateInput.value=today.year+'-'+today.month+'-'+today.day;
 const loadLedger=document.createElement('button');loadLedger.textContent='تحديث سجلات اليوم';loadLedger.disabled=true;
 const saveAbsence=document.createElement('button');saveAbsence.textContent='تسجيل غياب في السجل المركزي';saveAbsence.disabled=true;
 const openLedger=document.createElement('a');openLedger.href='/hani-staff-ledger.html';openLedger.textContent='فتح السجل المركزي للتفاصيل والاعتماد';
 ledgerPanel.append(closeLedger,heading,nativeReview,teacherInput,dateInput,loadLedger,saveAbsence,openLedger,ledgerStatus,eventsList);document.body.append(ledgerPanel);
 let ledgerEpoch=0,ledgerSaving=false,nativeSource=null;
 function resetLedger(){
  ledgerEpoch++;nativeSource=null;nativeReview.hidden=true;nativeReview.textContent='';ledgerPanel.hidden=true;saveAbsence.disabled=loadLedger.disabled=teacherInput.disabled=dateInput.disabled=true;teacherInput.replaceChildren();eventsList.replaceChildren();ledgerStatus.textContent='';
 }
 function ledgerValid(g,owner){return g===ledgerEpoch&&account===owner&&!ledgerPanel.hidden&&navigator.onLine!==false}
 async function ledgerJson(route){
  const r=await request(route);if(!r.ok)throw Object.assign(Error('تعذر قراءة السجل المركزي'),{status:r.status});return r.json();
 }
 function safeTeacher(id,index){return /^[0-9٠-٩۰-۹]{10}$/u.test(id.replace(/[_\s-]/gu,''))?'حساب معلم '+(index+1):id}
 async function readLedger(){
  if(ledgerSaving||!account||ledgerPanel.hidden||navigator.onLine===false||!teacherInput.value||!dateInput.value)return;
  const owner=account,g=++ledgerEpoch,date=dateInput.value,teacher=teacherInput.value;loadLedger.disabled=true;eventsList.replaceChildren();
  try{
   if(!(await sameAccount(owner))){resetLedger();return}
   const report=await ledgerJson('staff-ledger?'+new URLSearchParams({teacher,from:date,to:date}));
   if(!ledgerValid(g,owner)||!(await sameAccount(owner))||!ledgerValid(g,owner)||teacherInput.value!==teacher||dateInput.value!==date)return;
   const rows=(report.events||[]).filter(x=>x.kind==='absence');
   for(const event of rows){const item=document.createElement('li');item.textContent='غياب · '+event.from+(event.to!==event.from?' إلى '+event.to:'')+(event.draft?.approved?' · المساءلة معتمدة':'');eventsList.append(item)}
   ledgerStatus.textContent=rows.length?'عدد سجلات الغياب المركزية: '+rows.length:'لا توجد سجلات غياب محفوظة لهذا اليوم';
  }catch(e){if(ledgerValid(g,owner)){if(e.status===401||e.status===403)resetLedger();else ledgerStatus.textContent=e.message}}
  finally{if(ledgerValid(g,owner))loadLedger.disabled=false}
 }
 function enableChoices(){
  const ready=!ledgerSaving&&!!teacherInput.value&&!!dateInput.value;
  loadLedger.disabled=saveAbsence.disabled=!ready;
 }
 async function showLedger(source){

  if(!account||navigator.onLine===false||busy)return;
  resetLedger();nativeSource=source;
  if(source){
   dateInput.value=source.day;nativeReview.hidden=false;
   nativeReview.textContent='الاسم في المسودة المحلية: '+(source.localLabel||'غير محدد')+'؛ سيُستخدم الحساب المركزي المرتبط فقط. '+(source.note?'سينتقل السبب / الإفادة عند الحفظ.':'لم يُكتب سبب أو إفادة.');
  }
  ledgerPanel.hidden=false;const owner=account,g=ledgerEpoch;
  try{
   if(!(await sameAccount(owner))){resetLedger();return}
   const directory=await ledgerJson('staff-directory');
   if(!ledgerValid(g,owner)||!(await sameAccount(owner))||!ledgerValid(g,owner))return;
   let bound=null;if(source&&isHosted){const map=await ledgerJson('legacy-stage/bindings');if(!ledgerValid(g,owner)||!await sameAccount(owner)||!ledgerValid(g,owner))return;bound=map.bindings.find(x=>x.source===String(source.localId)&&x.active===true);if(!bound||!directory.some(x=>x.id===bound.target&&x.role==='teacher')){ledgerStatus.textContent='المعلم غير مرتبط بحساب نشط؛ ثبّت الربط الدائم أولًا';return}source.bound=bound.target;}else if(source)teacherInput.append(new Option('اختر حساب المعلم المركزي',''));
   directory.filter(x=>x.role==='teacher'&&typeof x.id==='string').forEach((x,i)=>{const option=document.createElement('option');option.value=x.id;option.textContent=safeTeacher(x.id,i);teacherInput.append(option)});
   if(bound)teacherInput.value=bound.target;teacherInput.disabled=!!bound||!teacherInput.options.length;dateInput.disabled=!!source;enableChoices();ledgerStatus.textContent=bound?'تم تثبيت المعلم من الربط الدائم؛ الحفظ المركزي لا يكرر المسودة المحلية':'اختر المعلم واليوم؛ الحفظ المركزي لا يغير سجلات V5 المحلية';
   teacherInput.focus({preventScroll:true});
  }catch(e){if(ledgerValid(g,owner))ledgerStatus.textContent=e.message}
 }
 viewLedger.onclick=()=>showLedger(null);
 saveAbsence.onclick=async()=>{
  if(ledgerSaving||!account||ledgerPanel.hidden||navigator.onLine===false||!teacherInput.value||!dateInput.value)return;
  const owner=account,teacher=teacherInput.value,day=dateInput.value,source=nativeSource;
  const g=++ledgerEpoch;ledgerSaving=true;saveAbsence.disabled=loadLedger.disabled=teacherInput.disabled=dateInput.disabled=true;
  let message='';
  try{
   if(!ledgerValid(g,owner)||!(await sameAccount(owner))||!ledgerValid(g,owner)){if(g===ledgerEpoch)resetLedger();return}
   const r=await request('legacy-stage/staff-absence',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedAccount:owner,teacher,day,note:source?.note||'',...(isHosted&&source?{sourceStaff:String(source.localId)}:{})})});
   if(!ledgerValid(g,owner))return;
   if(r.status===401||r.status===403||r.status===409){resetLedger();return}
   if(!r.ok){message='لم يُسجل الغياب. راجع المعلم والتاريخ أو افتح السجل المركزي.';return}
   const receipt=await r.json();
   if(!ledgerValid(g,owner)||!(await sameAccount(owner))||!ledgerValid(g,owner))return;
   message=receipt.created?'سُجّل الغياب مركزيًا'+(source?'؛ النموذج المحلي لم يُحفظ':''):'الغياب مسجل لهذا اليوم؛ لم يُكرر'+(receipt.noteChanged?' ولم تُستبدل إفادته السابقة':'');
  }catch{message='لم يصل تأكيد الحفظ. حدّث قائمة اليوم قبل المحاولة مجددًا.'}
  finally{
   ledgerSaving=false;
   if(ledgerValid(g,owner)){
    teacherInput.disabled=!!source?.bound;dateInput.disabled=!!source;enableChoices();
    if(message.startsWith('سُجّل')||message.startsWith('الغياب مسجل')){
     const next=ledgerEpoch+1;await readLedger();if(ledgerValid(next,owner))ledgerStatus.textContent=message;
    }else ledgerStatus.textContent=message;
   }
  }
 };
 loadLedger.onclick=readLedger;
 for(const field of [teacherInput,dateInput])field.addEventListener('change',()=>{ledgerEpoch++;eventsList.replaceChildren();enableChoices();ledgerStatus.textContent='حدّث السجل بعد تغيير الاختيار'});
 // The stable V5 form/submit are unchanged. Central entry is a separate
 // explicit action on new absence drafts only; local staff IDs are never guessed.
 function mountNativeEntry(){
  const form=document.querySelector('#app #editor');
  if(!form)return;
  const isBatch=!!form.querySelector('[name=batch44]');
  if(!isBatch&&(!form.elements.namedItem('absent')||!form.elements.namedItem('directorOpinion')))return;
  if(form.querySelector('[data-central-absence-entry]'))return;
  if(typeof route!=='string'||route!=='eventForm'||typeof draft!=='object'||!draft||typeof db!=='object'||db.events?.some(e=>e.id===draft.id))return;
  const button=document.createElement('button');button.type='button';button.textContent='متابعة التسجيل المركزي (تجريبي)';button.dataset.centralAbsenceEntry='';
  const hint=document.createElement('span');hint.setAttribute('role','status');
  button.onclick=()=>{
   const fields=form.elements,day=fields.namedItem('date')?.value,teacher=fields.namedItem('absent'),note=fields.namedItem('notes')?.value||'';
   const checked=Array.from(form.querySelectorAll('[name=batch44]:checked')),end=fields.namedItem('endDate46')?.value;
   if(!account||navigator.onLine===false){hint.textContent='الاتصال المركزي غير متاح؛ لم يُرسل شيء';return}
   if(isBatch&&(checked.length!==1||(end&&end!==day))){hint.textContent='التجربة المركزية لمعلم واحد ويوم واحد؛ لم يُرسل شيء';return}
   if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||(!isBatch&&fields.namedItem('status').value!=='غياب')){hint.textContent='هذا الربط مخصص لغياب يوم واحد بتاريخ صالح';return}
   if(fields.namedItem('directorOpinion')?.value.trim()||fields.namedItem('number')?.value.trim()||note.length>2000){hint.textContent='هذا المسار لا ينقل رأي المدير أو رقم المعاملة أو إفادة تتجاوز ٢٠٠٠ حرف؛ لم يُرسل شيء';return}
   hint.textContent='';
   void showLedger({button,day,note,localId:isBatch?checked[0].value:teacher.value,localLabel:isBatch?(checked[0].closest('label')?.textContent.trim()||''):(teacher.selectedOptions[0]?.textContent||'')});
  };
  const actions=form.querySelector('button[type=submit]');if(actions)actions.before(button,hint);
 }
 
 // Reuse the existing central sequential-signing engine. The saved local meeting
 // is the source; never infer the teacher's central account from their name.
 function currentMeeting(){
  if(typeof route!=='string'||route!=='preview'||typeof db!=='object'||!draft?.path)return null;
  return (db.meetings||[]).find(m=>draft.path.endsWith('/محاضر الاجتماعات/'+m.id+'.pdf')&&draft.title===m.title)||null;
 }
 async function showTeacherBindings(button,staffId=null){
  const owner=account;if(!owner||!(await sameAccount(owner)))return;
  const dialog=document.createElement('dialog');dialog.style.cssText='width:min(94vw,620px);max-height:85vh;overflow:auto;padding:16px;border-radius:14px';
  const title=document.createElement('h2');title.textContent='ربط حسابات المعلمين الدائم';
  const hint=document.createElement('p');hint.textContent='احفظ نسخة بيانات الموظفين مركزيًا أولًا؛ اختر الحساب بنفسك. لا يطابق النظام الأسماء تلقائيًا، ولا يستبدل ربطًا محفوظًا.';
  const rows=document.createElement('div'),status=document.createElement('p');status.setAttribute('role','status');
  const close=document.createElement('button');close.type='button';close.textContent='إغلاق';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();if(button?.isConnected)button.focus()});
  dialog.append(title,hint,rows,status,close);document.body.append(dialog);dialog.showModal();
  const valid=()=>dialog.open&&account===owner;
  async function load(){
   const data=await ledgerJson('legacy-stage/bindings');if(!valid()||!(await sameAccount(owner)))return;
   rows.replaceChildren();if(!data.staff.length){status.textContent='لا توجد نسخة موظفين مركزية مؤكدة. احفظها ثم أعد فتح هذه الصفحة.';return}
   const used=new Set(data.bindings.map(x=>x.target));
   const selected=staffId===null?data.staff:data.staff.filter(x=>String(x.id)===String(staffId));if(!selected.length){status.textContent='احفظ بيانات المعلم مركزيًا أولًا، ثم افتح الربط.';return;}
   for(const staff of selected){
    const card=document.createElement('section');card.style.cssText='border-bottom:1px solid #aac8b7;padding:10px 0';
    const name=document.createElement('strong');name.textContent=staff.name||'موظف';card.append(name);
    const bound=data.bindings.find(x=>x.source===staff.id);
    if(bound){const label=document.createElement('p');label.textContent=bound.active?'مرتبط بحساب مُثبت: '+safeTeacher(bound.target,0):'حساب الربط غير نشط — يلزم مراجعة إدارية';card.append(label);
     if(bound.active){const timetable=document.createElement('button');timetable.type='button';timetable.textContent='المواد والفصول والنصاب وجدول المعلم';timetable.onclick=()=>{if(!valid())return;dialog.close();void openCentralWorkspace('توزيع المواد والفصول','/hani-timetable.html?portal=1&assign=1&teacher='+encodeURIComponent(bound.target),button)};card.append(timetable);}
    }
    else{
     const select=document.createElement('select');select.setAttribute('aria-label','الحساب المركزي للمعلم '+staff.name);select.append(new Option('اختر الحساب المؤكد',''));
     data.accounts.filter(a=>!used.has(a.id)).forEach((a,i)=>select.append(new Option(safeTeacher(a.id,i),a.id)));
     const save=document.createElement('button');save.type='button';save.textContent='تثبيت الربط';save.onclick=async()=>{
      if(!select.value||!valid())return;
      if(!confirm('هل تحققت من هوية صاحب هذا الحساب؟ لا يغيّر الربط لاحقًا تلقائيًا.'))return;
      save.disabled=true;try{
       if(!(await sameAccount(owner))||!valid())return;
       const r=await request('legacy-stage/bindings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedAccount:owner,revision:data.revision,source:staff.id,target:select.value})});
       if(!r.ok)throw Error('لم يتم تثبيت الربط؛ حدّث البيانات أو راجع التعارض');
       if(valid()){await load();status.textContent='تم تثبيت الربط المركزي'}
      }catch(e){if(valid())status.textContent=e.message}finally{save.disabled=false}
     };const generate=document.createElement('button');generate.type='button';generate.textContent='توليد حساب وربطه';generate.onclick=async()=>{if(!valid()||!confirm('إنشاء حساب شخصي لهذا المعلم وتثبيت ربطه؟'))return;generate.disabled=true;save.disabled=true;try{if(!(await sameAccount(owner))||!valid())return;const r=await request('legacy-stage/bindings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedAccount:owner,revision:data.revision,source:staff.id,generate:true})});if(!r.ok)throw Error('تعذر توليد الحساب؛ تحقق من حالة الربط');const v=await r.json();if(valid()&&await sameAccount(owner)){const box=document.createElement('textarea');box.readOnly=true;box.rows=3;box.value='اسم المستخدم: '+v.target+'\nكلمة المرور: '+v.password;const msg=document.createElement('p');msg.textContent='انسخ البيانات الآن وسلّمها للمعلم وحده. لا تُعرض كلمة المرور مرة أخرى.';dialog.insertBefore(msg,rows);dialog.insertBefore(box,rows);const erase=()=>{box.value='';box.remove();msg.remove();document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('pagehide',erase)};const onVisibility=()=>{if(document.hidden)erase()};document.addEventListener('visibilitychange',onVisibility);window.addEventListener('pagehide',erase);dialog.addEventListener('close',erase,{once:true});await load();status.textContent='تم إنشاء الحساب وتثبيت الربط';}}catch(e){if(valid())status.textContent=e.message}finally{generate.disabled=false;save.disabled=false}};card.append(select,save,generate);
    }rows.append(card)
   }
  }
  try{await load()}catch{if(valid())status.textContent='تعذر التحقق من ربط الحسابات؛ لم يُغيّر شيء'}
 }
 function meetingBody(m){
  const lines=s=>String(s||'').split('|').filter(Boolean).join('\n');
  return [m.title,'المدرسة: '+db.school,'رئيس الاجتماع: '+db.director,'التاريخ: '+m.date,'رقم الاجتماع: '+(m.transactionNumber||m.number||''),'الفصل والفترة: '+(m.period<2?'الأول':'الثاني')+' / '+(m.period%2?'الثانية':'الأولى'),'المكان: '+m.place,'الوقت: '+(m.time||'—'),'جدول الأعمال:\n'+lines(m.agenda),'التوصيات المقترحة:\n'+lines(m.recommendations4991),'القرارات المعتمدة:\n'+lines(m.decisions)+relatedMeetingText(m),'موعد الاجتماع القادم: '+(m.next||'—'),'الحاضرون:\n'+(m.people||[]).map(p=>p.name+' — '+p.role).join('\n')].join('\n');
 }
 async function meetingRecordId(owner,m){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner+'\n'+m.id));return 'v5-meeting-'+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')}
 async function showMeetingSigning(button){
  const m=currentMeeting(),owner=account;if(!m||!owner||!(await sameAccount(owner))||currentMeeting()!==m)return;
  const id=await meetingRecordId(owner,m),path='records/'+id;
  if(!m.transactionNumber){try{const assigned=await request('document-number',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reference:id})});if(assigned.ok&&await sameAccount(owner)){const v=await assigned.json();if(v.number){m.transactionNumber=v.number;await writeSchool49(db);mountTransactionNumber()}}}catch{}}
  const body=meetingBody(m);
  const dialog=document.createElement('dialog');dialog.style.cssText='max-width:min(92vw,520px);max-height:85vh;overflow:auto;padding:20px;border-radius:16px';
  const title=document.createElement('h2');title.textContent='التوقيع التتابعي المركزي — '+m.title;
  const note=document.createElement('p');note.textContent='يُستخدم الحساب المركزي المثبت لكل معلم بالترتيب. ينتقل الطلب إلى المعلم التالي بعد توقيع السابق ثم المدير. PDF المركزي يتضمن المحضر والتوقيعات بعد الاعتماد؛ للمحاضر ذات العنوان المطابق يُستخدم قالب الهوية الأصلي؛ تُرفق التفاصيل المعتمدة إذا لم تتسع الحقول.';
  const result=document.createElement('p');result.setAttribute('role','status');
  const close=document.createElement('button');close.textContent='إغلاق';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();if(button.isConnected)button.focus()});
  const open=document.createElement('a');open.href='/hani-sequential-ui.html?portal=1&record='+id;open.textContent='فتح الطلب والتوقيعات والتصدير';open.hidden=true;open.onclick=e=>{e.preventDefault();dialog.close();void openCentralWorkspace(open.textContent,open.getAttribute('href'),button);};
  dialog.append(title,note,result,open,close);document.body.append(dialog);dialog.showModal();
  const valid=()=>dialog.open&&account===owner&&currentMeeting()===m&&meetingBody(m)===body;
  try{
   const prior=await request(path);
   if(!valid()||!(await sameAccount(owner)))return;
   if(prior.ok){const record=await prior.json();result.textContent=record.body===body?'الطلب محفوظ مركزيًا — '+record.slots.filter(s=>s.ink).length+' / '+record.slots.length+' توقيعات':'المحضر المحلي مختلف عن النسخة المركزية؛ لم يُستبدل الطلب؛ راجع النسخة الأصلية.';open.hidden=false;return;}
   if(prior.status!==404)throw Error('تعذر التحقق من الطلب المركزي');
   if(m.date>todayISO()||!m.review4991)throw Error('اعتمد محتوى الاجتماع الفعلي وتحقق من تاريخه قبل الإرسال.');
   const people=(m.people||[]).filter(p=>p.id&&db.staff.some(s=>String(s.id)===String(p.id)));
   if(!people.length)throw Error('لا يوجد معلم محدد في المحضر');
   if(people.length!==(m.people||[]).length)throw Error('يلزم ربط جميع الحاضرين بملفات المعلمين حتى لا يُنسب توقيع إلى شخص آخر.');
   if(people.length>99)throw Error('عدد الموقّعين يتجاوز الحد');
   const bindings=await ledgerJson('legacy-stage/bindings');if(!valid()||!(await sameAccount(owner)))return;
   const teachers=bindings.accounts,fields=[];
   for(const p of people){
    const label=document.createElement('label');label.style.display='block';label.textContent=p.name+' — '+p.role;
    const select=document.createElement('select');select.setAttribute('aria-label','الحساب المركزي للمعلم '+p.name);select.append(new Option('حساب غير مربوط',''));
    const binding=bindings.bindings.find(x=>x.source===String(p.id)&&x.active===true);const target=teachers.find(a=>a.id===binding?.target);if(target){select.append(new Option(safeTeacher(target.id,0),target.id));select.value=target.id;}select.disabled=true;label.append(select);fields.push(select);dialog.insertBefore(label,result);
   }
   const send=document.createElement('button');send.textContent='إنشاء طلب التوقيع التتابعي';dialog.insertBefore(send,close);
   send.onclick=async()=>{
    const accounts=fields.map(x=>x.value);if(accounts.some(x=>!x)||new Set(accounts).size!==accounts.length){result.textContent='ثبّت حسابًا مركزيًا لكل معلم من قسم ربط الحسابات أولًا';return;}
    if(!valid()||!confirm('تأكيد إرسال المحضر إلى الحسابات المحددة بالتتابع؟'))return;
    send.disabled=true;try{
     if(!valid()||!(await sameAccount(owner))||!valid())throw Error('تغيرت الجلسة أو المحضر');
     const slots=[...accounts.map((account,i)=>({id:'teacher-'+(i+1),account,role:'teacher'})),{id:'manager',account:owner,role:'manager'}];
     const r=await request('records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,body,slots})});
     if(!valid())return;if(!r.ok)throw Error('لم يصل تأكيد الإنشاء؛ أغلق وافتح للتحقق قبل المحاولة');
     const saved=await r.json();if(saved.id!==id)throw Error('تعذر التحقق من المرجع');result.textContent='حُفظ الطلب المركزي — ٠ / '+slots.length+' توقيعات';open.hidden=false;send.remove();fields.forEach(x=>x.disabled=true);
    }catch(e){result.textContent=e.message;send.disabled=false;}
   };
  }catch(e){if(dialog.open)result.textContent=e.message}
 }
 function todayISO(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}

 function relatedMeetingText(m){
  const docs=(db.duties||[]).filter(x=>x.meetingId===m.id);if(!docs.length)return '';
  return '\nالقرارات والتكليفات المرتبطة:\n'+docs.map(x=>String(x.title)+' — '+(x.people||[]).map(y=>y.name+' ('+y.role+')').join('، ')+'\n'+String(x.tasks||'').split('|').join('\n')).join('\n');
 }
 async function showMeetingRelated(anchor){
  const m=currentMeeting(),owner=account;if(!m||!owner||!await sameAccount(owner))return;
  const id=await meetingRecordId(owner,m),check=await request('records/'+id);
  if(!await sameAccount(owner)||currentMeeting()!==m)return;
  const editable=check.status===404;if(!editable&&!check.ok){alert('تعذر التحقق من قفل المحضر');return}
  const d=pnode('dialog');d.dir='rtl';d.style.cssText='width:min(94vw,700px);max-height:85vh;overflow:auto;padding:16px;border-radius:16px';
  d.append(pnode('h2','الاجتماع والقرارات والتكليفات المرتبطة'),pnode('p',m.title));
  const rows=pnode('div'),message=pnode('p');message.setAttribute('role','status');d.append(rows,message);
  const valid=()=>d.open&&account===owner&&currentMeeting()===m;
  function render(){rows.replaceChildren();const links=(db.duties||[]).filter(x=>x.meetingId===m.id);if(!links.length)rows.append(pnode('p','لا توجد قرارات أو تكليفات مربوطة حتى الآن.'));
   for(const x of links){const b=pbutton('فتح '+x.title,()=>{d.close();showDoc('duties',x)});rows.append(b)}
  }
  if(editable){
    const choice=pnode('select');choice.setAttribute('aria-label','مستند التكليف الموجود');choice.append(new Option('اختر مستندًا محفوظًا',''),...(db.duties||[]).filter(x=>!x.meetingId).map(x=>new Option(x.title+' — '+x.date,x.id)));
    d.append(pfield('ربط قرار أو تكليف محفوظ',choice),pbutton('تثبيت الربط',async()=>{const item=db.duties.find(x=>x.id===choice.value);if(!item||item.meetingId||!valid())return;try{if(!await sameAccount(owner)||(await request('records/'+id)).status!==404||!valid())throw Error('المحضر مقفل أو تغيّر الحساب');item.meetingId=m.id;try{await writeSchool49(db)}catch(e){delete item.meetingId;throw e}if(revision!==null&&!busy&&!autoRunning)await pushSnapshot(false);choice.querySelector('option[value="'+CSS.escape(item.id)+'"]')?.remove();render();message.textContent='تم ربط المستند بالمحضر؛ ستدرج بيانات التكليف عند إنشاء طلب التوقيع.'}catch(e){message.textContent=e.message}}));
    const template=pnode('select');template.setAttribute('aria-label','نوع قرار أو تكليف');const cat=(window.schoolCatalog4990||[]).find(x=>x.name===m.title)?.id;
    const teamIds=[16,18,19,21,22,23,24,25,26],prioritizeTeam=teamIds.includes(cat);
    const options=[...Object.keys(committees32).map(k=>({key:k,comm:true})),...Object.keys(tasks32).map(k=>({key:k,comm:false}))].sort((a,b)=>Number(b.comm===prioritizeTeam)-Number(a.comm===prioritizeTeam));
    template.append(new Option('اختر النموذج',''),...options.map((v,i)=>new Option(v.key,String(i))));
    d.append(pfield('إنشاء تكليف من هذا الاجتماع',template),pbutton('فتح نموذج التكليف المرتبط',async()=>{if(template.value===''||!valid())return;const v=options[Number(template.value)];if(!v||!await sameAccount(owner)||(await request('records/'+id)).status!==404||!valid())return;d.close();draft={id:uid(),title:v.key,comm:v.comm,tasks:(v.comm?committees32:tasks32)[v.key][1],meetingId:m.id};go('dutyForm');const form=document.querySelector('#app #editor');if(form){const field=form.elements.namedItem('date');if(field)field.value=m.date;for(const input of form.querySelectorAll('[name=people]')){input.checked=false;input.defaultChecked=false;}form.addEventListener('submit',e=>{if(!form.querySelector('[name=people]:checked')){e.preventDefault();e.stopImmediatePropagation();alert('اختر الأعضاء أو المكلفين الفعليين');}},true);}}));
  }else d.append(pnode('p','طلب التوقيع محفوظ. لا يمكن تغيير الوثائق الداخلة في المحضر دون مراجعة إصدار جديد.'));
  d.append(pbutton('إغلاق الروابط',()=>d.close()));document.body.append(d);d.addEventListener('close',()=>{d.remove();anchor?.focus()});d.showModal();render();
 }

 function mountMeetingSigning(){
  if(!isHosted)return;
  const m=currentMeeting(),root=document.getElementById('app');
  if(!m||!root)return;
  const old=root.querySelector('[data-sign4951]');if(old)old.hidden=true;
  if(root.querySelector('[data-central-meeting-sign]'))return;
  const b=document.createElement('button');b.type='button';b.className='primary';b.dataset.centralMeetingSign='1';b.textContent='إرسال ومتابعة التوقيع التتابعي';b.onclick=()=>showMeetingSigning(b).catch(()=>alert('تعذر الاتصال بالتوقيع المركزي'));root.prepend(b);const related=pbutton('ربط الاجتماع بالقرارات وتوزيع المهام',()=>void showMeetingRelated(related));related.dataset.meetingRelated='1';root.prepend(related);
 }


 // The owner can use existing central modules inside the V5 workspace.
 const workspacePaths=new Set(['/hani-attendance-ui.html','/hani-timetable.html','/hani-student-statistics.html','/hani-staff-ledger.html','/hani-sequential-ui.html','/hani-messages.html','/hani-account-admin.html','/hani-notification-inbox.html','/hani-archive.html']);
 let workspace=null,workspaceOpening=false;
 async function openCentralWorkspace(label,path,anchor){
  if(workspace||workspaceOpening)return;
  const url=new URL(path,location.origin);if(url.origin!==location.origin||!workspacePaths.has(url.pathname))return;
  const owner=account;
  workspaceOpening=true;
  try{
   if(!owner||!navigator.onLine||!(await sameAccount(owner))||account!==owner){alert('انتهت جلسة سجلاتي، أعد الدخول من الصفحة الرئيسية.');return}
   const dialog=document.createElement('dialog');dialog.dataset.centralWorkspace='1';dialog.style.cssText='box-sizing:border-box;width:min(1180px,96vw);height:92vh;max-height:92vh;margin:auto;padding:0;border:1px solid #aac8b7;border-radius:16px;overflow:hidden;background:white';
   const header=document.createElement('header');header.style.cssText='display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 14px;background:#174c43;color:white';
   const title=document.createElement('strong');title.textContent=label;
   const close=document.createElement('button');close.type='button';close.textContent='العودة إلى سجلاتي';close.style.cssText='min-height:44px;color:#174c43;background:white;padding:8px 14px;border-radius:9px';
   const frame=document.createElement('iframe');frame.title=label;frame.style.cssText='border:0;width:100%;height:calc(100% - 66px);display:block;background:white';
   close.onclick=()=>dialog.close();
   dialog.addEventListener('close',()=>{frame.src='about:blank';dialog.remove();workspace=null;if(anchor?.isConnected)anchor.focus();});
   frame.addEventListener('load',()=>{try{
    const current=new URL(frame.contentWindow.location.href);if(current.protocol==='about:')return;
    if(current.origin!==location.origin||!workspacePaths.has(current.pathname)){dialog.close();return;}
    const doc=frame.contentDocument;
    const returns=a=>{if(!a)return false;const u=new URL(a.href,current);return u.origin===location.origin&&u.pathname==='/hani-portal.html'&&!u.search&&!u.hash&&!a.hasAttribute('download');};
    for(const a of doc.querySelectorAll('a[href]'))if(returns(a))a.textContent='العودة إلى سجلاتي';
    doc.addEventListener('click',event=>{const a=event.target.closest?.('a[href]');if(!returns(a))return;event.preventDefault();event.stopImmediatePropagation();dialog.close();},true);
   }catch{dialog.close();}});
   header.append(title,close);dialog.append(header,frame);document.body.append(dialog);workspace=dialog;frame.src=url.pathname+url.search;dialog.showModal();
  }catch{alert('تعذر فتح الخدمة المركزية. لم تُعدّل بياناتك.')}finally{workspaceOpening=false}
 }
 window.addEventListener('message',async e=>{if(e.origin!==location.origin||!workspace||e.source!==workspace.querySelector('iframe')?.contentWindow||e.data?.kind!=='hani-daily-reviewed'||!['staff','students'].includes(e.data.task)||e.data.date!==todayISO()||!account)return;const frame=workspace.querySelector('iframe');const url=new URL(frame.src,location.origin);if(url.pathname!==(e.data.task==='staff'?'/hani-staff-ledger.html':'/hani-attendance-ui.html')||url.searchParams.get('daily')!=='1'||url.searchParams.get('date')!==e.data.date)return;try{const owner=account;if(!await sameAccount(owner))return;const p=clonePlanner();p.checked[e.data.date+':'+e.data.task]=new Date().toISOString();await persistPlanner(p,owner);mountPlannerBadge()}catch{}});window.addEventListener('offline',()=>workspace?.close());
 window.addEventListener('pagehide',()=>workspace?.close());
 // Existing V6 central workflows, exposed directly from the original V5.
 // All destination pages keep their own authenticated role checks.

 // Daily and weekly planner is stored in the existing V5 revisioned snapshot.
 const taskNames={students:'مراجعة حضور وغياب الطلاب',staff:'مراجعة حضور وغياب المعلمين',editorial:'متابعة الأعمال التحريرية'};
 const weekdayNames=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
 const dateAdd=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
 const weekday=d=>new Date(d+'T12:00:00Z').getUTCDay();
 function plannerData(){return db.adminPlanner2026||{weekly:null,checked:{},meetings:[],editorial:[]}}
 function plannerTasks(date,p=plannerData()){
  const list=[];if(weekday(date)<5)for(const key of ['students','staff'])list.push({key,label:taskNames[key],done:!!p.checked[date+':'+key]});
  if(p.weekly===weekday(date))list.push({key:'editorial',label:taskNames.editorial,done:!!p.checked[date+':editorial']});
  for(const m of p.meetings.filter(m=>m.date===date))list.push({key:'meeting',label:m.title,done:db.meetings.some(x=>x.id===m.id),meeting:m});
  for(const m of db.meetings.filter(m=>m.next===date&&!p.meetings.some(x=>x.date===date&&x.title===m.title)))list.push({key:'next',label:'متابعة اجتماع: '+m.title,done:false});
  return list;
 }
 function pnode(tag,label){const e=document.createElement(tag);if(label)e.textContent=label;return e}
 function pbutton(label,fn){const b=pnode('button',label);b.type='button';b.style.minHeight='44px';b.onclick=fn;return b}
 function pfield(label,input){const l=pnode('label',label);l.style.display='block';l.append(input);return l}
 let plannerBusy=false,plannerDialog=null;
 async function persistPlanner(next,owner){
  if(plannerBusy||!owner||account!==owner)throw Error('جلسة المدير غير مؤكدة');
  plannerBusy=true;const before=db.adminPlanner2026;try{if(!await sameAccount(owner)||account!==owner)throw Error('جلسة المدير غير مؤكدة');db.adminPlanner2026=next;db.dirty=true;await writeSchool49(db);}
  catch(e){db.adminPlanner2026=before;throw e}finally{plannerBusy=false}
  if(account===owner&&revision!==null&&!busy&&!autoRunning)await pushSnapshot(false);
 }
 function clonePlanner(){return JSON.parse(JSON.stringify(plannerData()))}
 async function showPlanner(anchor,initial=todayISO()){
  if(plannerDialog?.open||!account||!await sameAccount(account))return;
  const owner=account,d=pnode('dialog');plannerDialog=d;d.dir='rtl';d.style.cssText='width:min(96vw,850px);max-height:88vh;overflow:auto;border:1px solid #cde1d7;border-radius:16px;padding:16px';
  let date=initial,month=date.slice(0,7);
  const h=pnode('h2','تقويم الأعمال المدرسية'),body=pnode('div'),msg=pnode('p');msg.setAttribute('role','status');
  const close=pbutton('إغلاق التقويم',()=>d.close());d.append(h,msg,body,close);document.body.append(d);d.addEventListener('close',()=>{d.remove();if(plannerDialog===d)plannerDialog=null;anchor?.focus()});
  const valid=()=>d.open&&account===owner;
  async function update(fn,success){if(!valid())return;try{const p=clonePlanner();fn(p);await persistPlanner(p,owner);if(!valid())return;render();msg.textContent=success+(central?.payload&&canonical(central.payload.adminPlanner2026)===canonical(db.adminPlanner2026)?' — محفوظ مركزيًا':' — محفوظ في سجلاتي؛ تحقق من حالة المزامنة المركزية');mountPlannerBadge()}catch(e){if(valid())msg.textContent=e.message}}
  function render(){
   if(!valid())return;body.replaceChildren();
   const p=plannerData(),settings=pnode('section');settings.className='panel';
   const daySelect=pnode('select');daySelect.setAttribute('aria-label','يوم متابعة الأعمال التحريرية');daySelect.append(new Option('اختر يومًا أسبوعيًا',''),...weekdayNames.slice(0,5).map((n,i)=>new Option(n,String(i))));daySelect.value=p.weekly===null?'':String(p.weekly);
   settings.append(pfield('يوم متابعة الأعمال التحريرية الأسبوعي',daySelect),pbutton('حفظ يوم المتابعة',()=>update(x=>{x.weekly=daySelect.value===''?null:Number(daySelect.value)},'تم حفظ موعد المتابعة الأسبوعية')));body.append(settings);
   const bar=pnode('div');bar.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:8px';const move=n=>{const a=new Date(month+'-01T12:00:00Z');a.setUTCMonth(a.getUTCMonth()+n);month=a.toISOString().slice(0,7);date=month+'-01';render()};
   bar.append(pbutton('الشهر السابق',()=>move(-1)),pnode('strong',new Intl.DateTimeFormat('ar-SA',{month:'long',year:'numeric',calendar:'gregory',timeZone:'Asia/Riyadh'}).format(new Date(month+'-01T12:00:00Z'))),pbutton('الشهر التالي',()=>move(1)));body.append(bar);
   const grid=pnode('div');grid.style.cssText='display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin:12px 0';
   for(const day of weekdayNames)grid.append(pnode('small',day));const first=month+'-01';for(let i=0;i<weekday(first);i++)grid.append(pnode('span'));
   for(let i=0;dateAdd(first,i).slice(0,7)===month;i++){const day=dateAdd(first,i),tasks=plannerTasks(day,p),pending=tasks.filter(x=>!x.done).length,b=pbutton(String(i+1)+(pending?' •':''),()=>{date=day;render()});b.setAttribute('aria-label',day+' — '+pending+' مهام');b.setAttribute('aria-pressed',String(date===day));b.style.cssText='min-height:40px;padding:4px;'+(day===date?'background:#176b60;color:white;':'')+(day===todayISO()?'border:2px solid #df9b36;':'');grid.append(b)}
   body.append(grid,pnode('h3',date+' · '+weekdayNames[weekday(date)]));const overdue=p.meetings.filter(m=>m.date<todayISO()&&!db.meetings.some(x=>x.id===m.id));if(overdue.length)body.append(pnode('p','اجتماعات سابقة لم يسجل محضرها: '+overdue.length));
   for(const t of plannerTasks(date,p)){const row=pnode('section');row.className='panel';row.append(pnode('strong',t.label+' — '+(t.done?'تم التسجيل / المراجعة':'مطلوب')));
    if(t.key==='students'||t.key==='staff'){const url=(t.key==='students'?'/hani-attendance-ui.html?portal=1&daily=1':'/hani-staff-ledger.html?portal=1&daily=1')+'&date='+encodeURIComponent(date);row.append(pbutton('فتح السجل المركزي',()=>{d.close();void openCentralWorkspace(t.label,url,anchor)}));if(date<=todayISO())row.append(pbutton(t.done?'إلغاء تأكيد المراجعة':'تأكيد تمت مراجعة السجل',()=>{if(!confirm('هل راجعت الكشف المركزي لهذا التاريخ؟ هذا الإقرار لا يغير الحضور أو الغياب.'))return;return update(x=>{const k=date+':'+t.key;if(x.checked[k])delete x.checked[k];else x.checked[k]=new Date().toISOString()},'تم تحديث حالة مراجعة السجل')}))}
    if(t.key==='editorial'){const n=p.editorial.filter(x=>x.date===date).length;row.append(pnode('p','سجلات المعلمين المحفوظة: '+n),pbutton('فتح متابعة الأعمال التحريرية',()=>{d.close();void showEditorial(anchor,date)}));if(date<=todayISO()&&n)row.append(pbutton(t.done?'إعادة فتح متابعة الأسبوع':'تأكيد اكتمال متابعة الأسبوع',()=>{if(confirm('هل انتهيت من مراجعة السجلات المطلوبة لهذا الأسبوع؟'))void update(x=>{const k=date+':editorial';if(x.checked[k])delete x.checked[k];else x.checked[k]=new Date().toISOString()},'تم تحديث حالة متابعة الأسبوع')}))}
    if(t.key==='meeting'){const m=t.meeting;if(t.done){row.append(pbutton('فتح المحضر والتوقيعات',()=>{d.close();showDoc('meetings',db.meetings.find(x=>x.id===m.id))}))}else if(date<=todayISO()){row.append(pbutton('بدء المحضر الفعلي',()=>{const i=library32.findIndex(x=>x[0]===m.title);if(i<0){msg.textContent='لم يوجد القالب المحدد؛ راجع دليل الاجتماعات';return}d.close();draft={id:m.id,period:m.period,date:m.date,template4991:i};go('meetingForm')}))}
      if(!t.done)row.append(pbutton('حذف الموعد',()=>{if(confirm('حذف موعد الاجتماع فقط؟'))void update(x=>{x.meetings=x.meetings.filter(v=>v.id!==m.id)},'تم حذف الموعد')}));
    }
    body.append(row);
   }
   if(!plannerTasks(date,p).length)body.append(pnode('p','لا توجد أعمال مجدولة لهذا اليوم.'));
   const meeting=pnode('section');meeting.className='panel';const select=pnode('select');select.setAttribute('aria-label','نوع الاجتماع');for(const c of (window.schoolCatalog4990||[]).filter(c=>c.id>=12&&c.id<=27))select.append(new Option(c.name,c.name));
   const period=pnode('select');period.setAttribute('aria-label','فترة الاجتماع');for(let i=0;i<4;i++)period.append(new Option('الفصل '+(i<2?'الأول':'الثاني')+' — الفترة '+(i%2?'الثانية':'الأولى'),String(i)));
   period.value=db.sem12===2?'2':'0';meeting.append(pnode('h3','جدولة اجتماع'),pfield('المحضر',select),pfield('الفترة',period),pbutton('إضافة موعد الاجتماع',()=>update(x=>{if(!select.value)throw Error('اختر نموذج الاجتماع');if(x.meetings.some(m=>m.date===date&&m.title===select.value&&m.period===Number(period.value)))throw Error('الموعد مسجل مسبقًا');x.meetings.push({id:uid(),date,title:select.value,period:Number(period.value)})},'تمت جدولة الاجتماع دون إثبات انعقاده')));body.append(meeting);
   body.append(pbutton('متابعة الأعمال التحريرية لهذا التاريخ',()=>{d.close();void showEditorial(anchor,date)}));
  }
  d.showModal();render();
 }
 function mountSyncWarning(){
 if(!isHosted)return;const header=document.querySelector('body>header');if(!header)return;
 const conflict=!!(account&&central?.payload&&revision===null);let b=header.querySelector('[data-central-sync-warning]');
 if(!conflict){b?.remove();return}if(!b){b=pbutton('⚠',()=>go('settings'));b.dataset.centralSyncWarning='1';b.setAttribute('aria-label','المزامنة تحتاج إلى مراجعة');b.title='النسخة المركزية مختلفة؛ راجع المزامنة من الإعدادات';header.append(b)}
 }
 function mountPlannerBadge(){
  if(!isHosted)return;
  window.HaniNativeTaskRefresh?.();
 }
 // Augment the one pre-existing V5 "أعمال اليوم" button, not a second dashboard.
 if(isHosted)window.HaniDailyTasks={
 merge(legacy,closed){
  if(typeof db!=='object')return legacy;
  const day=todayISO(),p=plannerData();
  const out=legacy.filter(t=>!['attendance','writing'].includes(t.id));
  for(const t of plannerTasks(day,p)){
   if(t.done||t.key==='next'||(closed&&['students','staff','editorial'].includes(t.key)))continue;
   const id='central:'+t.key+(t.meeting?':'+t.meeting.id:'');
   out.push({id,name:t.label,owner:'director',open:()=>{if(t.key==='students'||t.key==='staff'){const url=(t.key==='students'?'/hani-attendance-ui.html?portal=1&daily=1':'/hani-staff-ledger.html?portal=1&daily=1')+'&date='+encodeURIComponent(day);void openCentralWorkspace(t.label,url,null)}else if(t.key==='editorial')void showEditorial(null,day);else void showPlanner(null,day)}});
  }
  return out;
 },
 calendar:()=>void showPlanner(null,todayISO())
 };
 async function showEditorial(anchor,date){
  if(!account||!await sameAccount(account))return;
  const owner=account,d=pnode('dialog');d.dir='rtl';d.style.cssText='width:min(96vw,900px);max-height:88vh;overflow:auto;padding:16px;border-radius:16px;border:1px solid #cde1d7';
  const h=pnode('h2','سجل متابعة الأعمال التحريرية'),msg=pnode('p');msg.setAttribute('role','status');const form=pnode('div'),close=pbutton('إغلاق المتابعة',()=>d.close());d.append(h,pnode('p',date),msg,form,close);document.body.append(d);d.addEventListener('close',()=>{d.remove();anchor?.focus()});d.showModal();
  const valid=()=>d.open&&account===owner;
  try{
   const roster=await ledgerJson('account-admin'),binding=await ledgerJson('legacy-stage/bindings');
   if(!valid()||!await sameAccount(owner)||roster.manager!==owner)return;
   const teachers=db.staff.filter(x=>binding.bindings.some(b=>b.source===String(x.id)&&b.active)),students=roster.students||[];
   if(!teachers.length||!students.length){msg.textContent='يلزم ربط حسابات المعلمين وإضافة الطلاب مركزيًا قبل تعبئة السجل';return}
   const teacher=pnode('select');teacher.setAttribute('aria-label','المعلم');teacher.append(new Option('اختر المعلم',''),...teachers.map(t=>new Option(t.name,String(t.id))));
   const rows=pnode('div'),records=pnode('div');form.append(pfield('المعلم',teacher),rows,records);
   const fields=[['subject','المادة'],['homeworkCount','عدد الواجبات'],['homeworkFit','مناسبة الواجبات'],['continuity','تتابع التصحيح'],['accuracy','دقة التصحيح'],['errors','معالجة الأخطاء'],['reinforce','التعزيز'],['recommendation','التوصيات والتوجيهات']];
   let inputs=[];
   function addRow(){if(inputs.length>=30)return;const section=pnode('section');section.className='panel';const student=pnode('select');student.append(new Option('اختر الطالب',''),...students.map(s=>new Option(s.name+' — صف '+s.grade,s.id)));section.append(pfield('اسم الطالب والصف',student));const values={};for(const [key,label] of fields){const inp=pnode(key==='recommendation'?'textarea':'input');inp.maxLength=500;section.append(pfield(label,inp));values[key]=inp}const item={student,values};inputs.push(item);section.append(pbutton('إزالة صف الطالب',()=>{inputs=inputs.filter(x=>x!==item);section.remove()}));rows.append(section)}
   const renderRecords=()=>{records.replaceChildren();for(const entry of plannerData().editorial.filter(x=>x.date===date)){const card=pnode('section');card.className='panel';card.append(pnode('strong',entry.teacherName+' — '+entry.rows.length+' طلاب'));const preview=pnode('details');preview.append(pnode('summary','عرض البيانات المحفوظة'),pnode('pre',entry.rows.map(r=>r.studentName+' / '+r.grade+' — '+fields.map(([k,l])=>l+': '+r[k]).join(' · ')).join('\n')));preview.style.whiteSpace='pre-wrap';card.append(preview,pbutton('إرسال ومتابعة التوقيع التتابعي',async()=>{try{
      if(!valid()||!await sameAccount(owner))return;const map=await ledgerJson('legacy-stage/bindings'),target=map.bindings.find(b=>b.source===entry.teacher&&b.active)?.target;if(!target)throw Error('الحساب غير مربوط');
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner+'\n'+entry.id));const id='v5-editorial-'+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
      const body=['سجل متابعة الأعمال التحريرية','المدرسة: '+String(db.school).replace(/\s+/g,' '),'المعلم: '+String(entry.teacherName).replace(/\s+/g,' '),'تاريخ المتابعة: '+entry.date,...entry.rows.map(r=>'الطالب: '+String(r.studentName).replace(/\s+/g,' ')+' — الصف '+r.grade+'\n'+fields.map(([k,l])=>l+': '+r[k]).join('\n'))].join('\n');
      const prior=await request('records/'+id);if(!valid())return;if(prior.status===404){if(!confirm('إرسال السجل إلى المعلم ثم المدير للاعتماد؟'))return;if(!await sameAccount(owner)||!valid())return;const result=await request('records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,body,slots:[{id:'teacher-1',account:target,role:'teacher'},{id:'manager',account:owner,role:'manager'}]})});if(!result.ok)throw Error('تعذر إنشاء الطلب؛ تحقق قبل إعادة المحاولة')}else if(!prior.ok)throw Error('تعذر التحقق من الطلب');else if((await prior.json()).body!==body)throw Error('السجل المركزي مختلف؛ لم يُستبدل');
      if(valid()){d.close();void openCentralWorkspace('توقيع متابعة الأعمال التحريرية','/hani-sequential-ui.html?portal=1&record='+id,anchor)}
    }catch(e){if(valid())msg.textContent=e.message}}));records.append(card)}};
   form.append(pbutton('إضافة صف طالب',addRow),pbutton('حفظ سجل المتابعة',async()=>{try{if(date>todayISO())throw Error('لا تسجل متابعة قبل تاريخها');const t=teachers.find(x=>String(x.id)===teacher.value);if(!t||!inputs.length)throw Error('اختر المعلم والطلاب');if(plannerData().editorial.some(x=>x.date===date&&x.teacher===String(t.id)))throw Error('سجل هذا المعلم موجود في التاريخ نفسه؛ لم يُستبدل');const values=inputs.map(x=>{const s=students.find(s=>s.id===x.student.value);if(!s)throw Error('اختر الطالب لكل صف');const r={student:s.id,studentName:s.name,grade:s.grade};for(const [k] of fields){r[k]=x.values[k].value.trim().replace(/\s+/g,' ');if(!r[k])throw Error('أكمل حقول المتابعة لكل طالب')}return r});if(new Set(values.map(r=>r.student+'|'+r.subject)).size!==values.length)throw Error('هناك صف مكرر');const p=clonePlanner();p.editorial.push({id:uid(),date,teacher:String(t.id),teacherName:t.name,rows:values});await persistPlanner(p,owner);if(valid()){msg.textContent='تم حفظ المتابعة؛ افتح التوقيع التتابعي من السجل المحفوظ';teacher.value='';rows.replaceChildren();inputs=[];addRow();renderRecords();mountPlannerBadge()}}catch(e){if(valid())msg.textContent=e.message}}));
   addRow();renderRecords();const template=pnode('a','عرض النموذج الأصلي لمتابعة الأعمال التحريرية');template.href='templates-v6/05.pdf';template.target='_blank';template.rel='noopener';form.append(template);
  }catch(e){if(valid())msg.textContent='تعذر تحميل الحسابات المرتبطة؛ لم يُحفظ سجل جديد'}
 }

 const centralTiles=[
 ['students','كشف حضور وغياب الطلاب','سجل يومي حسب الحصص','✓','/hani-attendance-ui.html?portal=1'],
 ['timetable','جدول الحصص المركزي','الجدول الأسبوعي','▦','/hani-timetable.html?portal=1'],
 ['statistics','إحصائيات حضور وغياب الطلاب','تقارير الحضور والغياب','▥','/hani-student-statistics.html?portal=1'],
 ['staff','الغياب والتأخر والاستئذان','سجل المعلمين','◷','/hani-staff-ledger.html?portal=1'],
 ['paper','سجل الحضور عند تعطل نظام حضوري للمعلم','تسجيل الدخول والخروج والتوقيع','✎','/hani-sequential-ui.html?portal=1&paper=1'],
 ['signature','التوقيع التتابعي والسجلات','المعاملات والتوقيعات','✎','/hani-sequential-ui.html?portal=1'],
 ['messages','طلبات ومراسلات البوابات','المراسلات والاعتمادات','✉','/hani-messages.html?portal=1'],
 ['accounts','إدارة حسابات المعلمين والبوابات','الحسابات والصلاحيات','♙','/hani-account-admin.html'],
 ['inbox','مركز الإشعارات','الإشعارات والردود','🔔','/hani-notification-inbox.html'],
 ['archive','أرشيف المستندات المعتمدة','المستندات النهائية','▤','/hani-archive.html'],
 ['editorial','سجل متابعة الأعمال التحريرية','متابعة أسبوعية','▤',null],
 ['calendar','تقويم الأعمال والتذكيرات','المواعيد والمهام','▦',null]
 ];
 function centralLaunch(id,anchor){const t=centralTiles.find(x=>x[0]===id);if(!t)return;if(id==='editorial')void showEditorial(anchor,todayISO());else if(id==='calendar')void showPlanner(anchor);else void openCentralWorkspace(t[1],t[4],anchor)}
 if(isHosted)window.HaniCentralTiles={options:()=>centralTiles.map(t=>({id:'c:'+t[0],label:t[1]})),launch:centralLaunch};
 function nativeTile(t,existing){const [id,label,sub,icon,url]=t,b=existing||pnode('button');b.type='button';b.className='tile';b.removeAttribute('data-go');b.removeAttribute('data-act');b.dataset.centralTile=id;const ico=pnode('span',icon);ico.className='ico';b.replaceChildren(ico,pnode('b',label),pnode('small',sub));b.onclick=e=>{e.stopPropagation();centralLaunch(id,b)};return b}
 function mountRecordThumbnails(root){
 const list=window.schoolCatalog4990;if(!Array.isArray(list))return;
 const mapping={waiting:1,inquiries:7,ledger:4};
 const centralMap={students:3,staff:4,editorial:5};
 for(const b of root.querySelectorAll('#meetingCatalog4991 button,.tile[data-go],.tile[data-central-tile],.tile')){
  if(b.querySelector('[data-pdf-thumb]'))continue;
  const title=b.querySelector('b')?.textContent?.trim()||b.textContent.trim();
  const id=centralMap[b.dataset.centralTile]||mapping[b.dataset.go];
  const item=id?list.find(x=>x.id===id):(b.closest('#meetingCatalog4991')||route==='packs4998')?list.find(x=>x.id>=12&&x.id<=27&&(x.name===title||title.startsWith(x.name+' — '))):null;
  if(!item||!['cat0','cat1','meetings','period0','period1','period2','period3','packs4998'].includes(route))continue;
  const img=pnode('img');img.dataset.pdfThumb='1';img.alt='مصغر نموذج '+item.name;img.src=item.thumbNew||item.thumbOriginal;img.loading='lazy';img.style.cssText='display:block;width:min(100%,165px);height:auto;aspect-ratio:210/297;object-fit:contain;margin:0 auto 10px;border:1px solid #dce5e1;border-radius:5px;background:white';b.prepend(img);
 }
 }
 function mountStaffProfileAssignments(root){
  for(const old of root.querySelectorAll('section.panel')){const h=old.querySelector('h3'),label=h?.textContent.trim();if(label==='جدول المعلم')old.hidden=true;
   if(label==='حساب منصة المعلم'){old.children[1]&&(old.children[1].hidden=true);old.children[2]&&(old.children[2].hidden=true);h.textContent='إيقاف الطلبات المحلية (اختياري)';}}
  for(const b of root.querySelectorAll('[data-go="assign20"]')){const panel=b.closest('.panel');if(panel&&!panel.querySelector('form'))panel.hidden=true;else b.hidden=true;}
  if(root.querySelector('[data-central-profile-assign]'))return;
  const id=draft?.id==null?'':String(draft.id),owner=account;
  const panel=pnode('section');panel.className='panel';panel.dataset.centralProfileAssign='1';
  panel.append(pnode('h3','المواد والفصول والنصاب وجدول المعلم المركزي'));
  const summary=pnode('p','احفظ بيانات المعلم أولًا، ثم ثبّت الحساب المركزي. لا تُستخدم خانات الجدول المحلي القديمة.');summary.setAttribute('role','status');panel.append(summary);
  const list=pnode('ul');panel.append(list);
  const bind=pbutton('ربط حساب هذا المعلم',()=>void showTeacherBindings(bind,id).catch(()=>{summary.textContent='تعذر التحقق من الربط'}));
  const assignment=pbutton('إسناد المواد والفصول / فتح الجدول',()=>{if(!owner||route!=='staffForm'||String(draft?.id)!==id)return;const u='/hani-timetable.html?portal=1&assign=1'+(target?'&teacher='+encodeURIComponent(target):'');void openCentralWorkspace('المواد والفصول والأنصبة',u,assignment);});
  bind.disabled=!id||!db.staff.some(x=>String(x.id)===id);assignment.disabled=bind.disabled;const accounts=pbutton('إدارة الحسابات وإزالة الحسابات الوهمية باختيارك',()=>void openCentralWorkspace('إدارة حسابات المعلمين','/hani-account-admin.html',accounts));panel.append(bind,assignment,accounts);root.append(panel);
  let target=null;
  if(bind.disabled||!owner)return;
  const valid=()=>panel.isConnected&&route==='staffForm'&&String(draft?.id)===id&&account===owner;
  void (async()=>{try{
   if(!await sameAccount(owner)||!valid())return;
   const mapping=await ledgerJson('legacy-stage/bindings');if(!valid())return;
   const b=mapping.bindings.find(x=>String(x.source)===id&&x.active===true);
   if(!b){summary.textContent='هذا المعلم ليس مرتبطًا بحساب مركزي نشط. اربطه أولًا حتى يظهر في الغياب والانتظار والجدول.';return;}
   target=b.target;
   const directory=await ledgerJson('attendance/timetable-directory');if(!valid())return;
   if(!directory.teachers.some(x=>x.id===target&&x.role==='teacher')){target=null;summary.textContent='الحساب المرتبط غير متاح في قائمة المعلمين النشطين؛ راجع الربط.';return;}
   const date=todayISO();
   const records=await Promise.all(directory.classes.flatMap(c=>Array.from({length:5},(_,weekday)=>ledgerJson('attendance/timetable?'+new URLSearchParams({grade:c.grade,section:c.section,weekday,effective:date,date})).then(v=>({c,v})))));
   if(!valid()||!await sameAccount(owner)||!valid())return;
   const counts=new Map();let total=0;
   for(const {c,v} of records)for(const p of v?.periods||[])if(p.teacher===target){const k='الصف '+c.grade+' / '+c.section+' — '+p.subject;counts.set(k,(counts.get(k)||0)+1);total++;}
   list.replaceChildren(...[...counts].map(([k,n])=>pnode('li',k+' — '+n+' حصة')));
   summary.textContent=total?'النصاب المعتمد: '+total+' حصة أسبوعيًا'+(total>24?' — يتجاوز 24 حصة':''):'الحساب مرتبط، ولا توجد حصص مسندة في الجدول المعتمد لهذه الفترة.';
  }catch{if(valid())summary.textContent='تعذر قراءة الإسناد المركزي؛ لم تتغير البيانات.';}})();
 }
 function mountDailyLinks(){
 if(!isHosted||typeof route!=='string')return;const root=document.getElementById('app');if(!root)return;
 // Home uses only the original V5 search, hero, tasks and navigation cards.
 const bell=document.getElementById('bell49');if(bell&&!bell.dataset.centralInbox){bell.dataset.centralInbox='1';bell.setAttribute('aria-label','الإشعارات');bell.onclick=()=>centralLaunch('inbox',bell)}
 const offline=document.getElementById('offline19');if(offline)offline.style.display=route==='settings'?'':'none';
 if(route==='staffForm'){mountStaffProfileAssignments(root);return;}
 if(route==='home'){
  root.querySelector('#portalBadge47')?.remove();
  const supervisor=root.querySelector('[data-go="portal16"]');if(supervisor)supervisor.closest('.panel')?.remove();
 }
 if(route==='settings'){
   if(!root.contains(bar)){const target=root.querySelector('.g87tech')||root;target.append(bar)}bar.hidden=false;bar.style.display='block';
 }else{if(bar.parentNode!==document.body)document.body.append(bar);bar.hidden=true;bar.style.display='none';}
 // Hosted V5 must never expose the stale static timetable or empty legacy PDF as its primary schedule.
 if(['schedule','tables20','assign20','edit20'].includes(route)){
  if(!root.querySelector('[data-central-timetable-entry]')){
   const panel=pnode('section');panel.className='panel';panel.dataset.centralTimetableEntry='1';
   panel.append(pnode('h2','الجدول الدراسي'),pnode('p','الجدول الموحد للفصول والمعلمين، والاستيراد والإسناد والطباعة من نفس السجل المركزي.'));
   panel.append(nativeTile(centralTiles.find(t=>t[0]==='timetable')));
   root.replaceChildren(panel);
  }
  return;
 }
 const rows=route==='cat0'?['students','staff','paper']:route==='cat1'?['editorial']:route==='cat4'?['signature','messages','archive','statistics']:route==='schedule'?['timetable']:route==='staff'?['accounts']:route==='settings'?['accounts','calendar','inbox']:route==='attendance'?['staff']:route==='ledger'?['staff']:[];
 if(!rows.length){mountRecordThumbnails(root);return;}
 const existing=root.querySelector('[data-central-section]');if(existing){mountRecordThumbnails(root);return;}
 let grid=(['cat0','cat1','cat4'].includes(route)?root.querySelector('.grid'):null);
 if(!grid){grid=pnode('div');grid.className='grid';root.append(grid)}grid.dataset.centralSection='1';
 for(const id of rows){const t=centralTiles.find(x=>x[0]===id);
 let old=null;
 if(route==='cat0'&&id==='students')old=[...root.querySelectorAll('button')].find(x=>x.textContent.includes('كشف حضور وغياب الطلاب')&&(x.matches('.tile')||x.closest('[data-pilot494]')));
 if(route==='cat0'&&id==='staff')old=grid.querySelector('[data-go="ledger"]');
 if(route==='cat1'&&id==='editorial')old=[...root.querySelectorAll('button')].find(x=>/متابعة الأعمال التحريرية/.test(x.textContent)&&(x.matches('.tile')||x.closest('[data-pilot494]')));
 const legacyPanel=old?.closest('[data-pilot494]');const el=nativeTile(t,old);if(!old||legacyPanel){grid.append(el);if(legacyPanel&&!legacyPanel.children.length)legacyPanel.remove()}
 }
 if(route==='settings'){
  const opts=pnode('section');opts.className='panel';opts.append(pnode('h3','إعدادات الحساب والإشعارات'));
  const bind=pbutton('ربط حسابات المعلمين الدائم',()=>void showTeacherBindings(bind).catch(()=>alert('تعذر تحميل الربط المركزي')));opts.append(bind);
  const push=pnode('div');opts.append(push);void window.HaniDevicePush?.mount(push);root.append(opts);const previous=pnode('details');previous.append(pnode('summary','السجلات المحلية السابقة'));previous.append(pbutton('كشف حضور الطلاب السابق',()=>window.HaniLegacyRecordOpen?.daily()),pbutton('متابعة الأعمال التحريرية السابقة',()=>window.HaniLegacyRecordOpen?.weekly()),pbutton('ملف الغياب والتأخر السابق',()=>go('ledger')));opts.append(previous);
 }
 if(route==='staff'){const bind=pbutton('ربط حسابات المعلمين الدائم',()=>void showTeacherBindings(bind).catch(()=>alert('تعذر تحميل الربط المركزي')));const assignments=pbutton('توزيع المواد والفصول والأنصبة',()=>void openCentralWorkspace('توزيع المواد والفصول','/hani-timetable.html?portal=1&assign=1',assignments));grid.append(bind,assignments)}
 mountRecordThumbnails(root);
 }
 let shownNative=null;const oldShowDoc=window.showDoc;if(typeof oldShowDoc==='function'){window.showDoc=function(kind,d){shownNative={kind,id:String(d?.id||'')};const result=oldShowDoc.apply(this,arguments);mountTransactionNumber();if(isHosted&&['meetings','letters','duties'].includes(kind)&&account&&!central?.payload?.[kind]?.some(x=>String(x.id)===String(d.id))&&!d.transactionNumber){const owner=account;void (async()=>{try{const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner+'\n'+(kind==='meetings'?'':kind+'\n')+d.id));const ref=(kind==='meetings'?'v5-meeting-':'v5-native-')+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');const r=await request('document-number',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reference:ref})});if(r.ok&&await sameAccount(owner)){const n=await r.json();const live=db[kind]?.find(x=>String(x.id)===String(d.id));if(live&&n.number){live.transactionNumber=n.number;await writeSchool49(db);mountTransactionNumber()}}}catch{}})()}return result;}}
 function mountTransactionNumber(){if(!isHosted||route!=='preview'||!shownNative)return;const root=document.getElementById('app'),doc=db[shownNative.kind]?.find(x=>String(x.id)===shownNative.id);if(!root||!doc)return;const label=doc.transactionNumber?'رقم المعاملة: '+doc.transactionNumber:'رقم المعاملة المركزي: بانتظار المزامنة';let b=root.querySelector('[data-transaction-number]');if(!b){b=pnode('p');b.dataset.transactionNumber='1';b.style.cssText='text-align:center;font-weight:bold;padding:8px';root.prepend(b)}if(b.textContent!==label)b.textContent=label}
 let pushRoute=new URLSearchParams(location.search).get('push');async function openPushRoute(){if(!pushRoute||!account||!await sameAccount(account))return;const mode=pushRoute;pushRoute=null;history.replaceState(null,'',location.pathname);if(mode==='inbox')void openCentralWorkspace('مركز الإشعارات','/hani-notification-inbox.html');else if(mode==='tasks'){if(route!=='home')go('home');window.HaniNativeOpenTasks?.()}}
 const v5App=document.getElementById('app');
 if(v5App){new MutationObserver(()=>{mountNativeEntry();mountMeetingSigning();mountDailyLinks();mountPlannerBadge();mountTransactionNumber();mountSyncWarning()}).observe(v5App,{childList:true,subtree:true});mountNativeEntry();mountMeetingSigning();mountDailyLinks();mountPlannerBadge();}
 setInterval(()=>{mountPlannerBadge();void openPushRoute()},60000);setTimeout(()=>void openPushRoute(),1500);window.addEventListener('offline',()=>plannerDialog?.close());window.addEventListener('offline',resetLedger);window.addEventListener('pagehide',resetLedger);
 window.addEventListener('pageshow',refresh);window.addEventListener('focus',refresh);refresh();
})();


