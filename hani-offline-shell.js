'use strict';
if(!document.getElementById('offlineNav')){
'use strict';
(()=>{
 const $=id=>document.getElementById(id), vault=window.HaniOfflineQueue;
 let unlocked=false,busy=false,mode=null,manualLock=false,serverUnavailable=!navigator.onLine,networkGeneration=0;
 const actionNames={'record-create':'طلب توقيع إلى المعلم','record-sign':'توقيع أو إفادة المعلم',mark:'حضور الحصة','mark-day':'حضور اليوم','mark-leave':'استئذان الطالب',submit:'متابعة الطالب','parent-reply':'إفادة ولي الأمر'};const stateNames={pending:'محفوظ محليًا — لم يرسل',sending:'بانتظار تأكيد الخادم',confirmed:'أكد الخادم الاستلام',blocked:'معلق — يحتاج مراجعة',conflict:'تعارض — لم يرسل'};
 function status(text){$('state').textContent=text;}
 function connection(){
  const connected=navigator.onLine&&!serverUnavailable;document.documentElement.dataset.haniNetwork=connected?'online':'offline';
  $('connection').textContent=connected?'متصل — يُرسل الطابور بالحساب المطابق فقط.':'🔴 العمل دون إنترنت — الحفظ محلي، ولم يؤكد الخادم العمليات الجديدة.';
  $('enroll').hidden=mode!=='none'; $('enroll').disabled=!vault||unlocked||busy||!connected;
  $('unlock').hidden=mode==='none'||mode===null; $('unlock').disabled=!vault||unlocked||busy||mode==='none'||mode===null;
  $('passContainer').hidden=mode!=='legacy';$('passphrase').required=mode==='legacy';
  $('sync').disabled=!vault||!unlocked||busy||!connected;
 }
 function closed(){unlocked=false;$('queueCounts').textContent='';$('queue').hidden=true;$('records').replaceChildren();$('offlineWorkspace').replaceChildren();$('unlockForm').hidden=false;$('passphrase').value='';connection();}
 async function list(){
  const result=await vault.list(),items=Array.isArray(result?.items)?result.items:[];
  if(result?.returnPath==='/api/signing/v5-original/index.html'||result?.returnPath==='/hani-portal.html')$('returnOnline').href=result.returnPath;
  const list=$('records');list.replaceChildren();const counts={pending:0,sending:0,confirmed:0,blocked:0,conflict:0};for(const item of items)if(Object.hasOwn(counts,item.state))counts[item.state]++;counts.pending+=result.ownerDraftSummary?.pending||0;counts.conflict+=result.ownerDraftSummary?.review||0;counts.confirmed+=result.ownerDraftSummary?.sent||0;$('queueCounts').textContent='بانتظار الإرسال: '+(counts.pending+counts.sending)+' | تحتاج مراجعة: '+(counts.conflict+counts.blocked)+' | أكد الخادم: '+counts.confirmed;
  if(!items.length){const item=document.createElement('li');item.textContent='لا توجد مسودات محلية.';list.append(item);return;}
  for(const item of items){const li=document.createElement('li');li.textContent=(actionNames[item.action]||'مسودة محلية')+' — '+(stateNames[item.state]||'غير مؤكد')+(item.label?' · '+item.label:'');if(item.state!=='confirmed'&&item.state!=='sending'){const b=document.createElement('button');b.type='button';b.textContent='إلغاء النسخة المحلية';b.onclick=async()=>{if(confirm('إلغاء المسودة المحلية؟ لا يلغي ذلك أي إجراء وصل للخادم.')){try{await vault.discard(item.id);await list()}catch(e){status(e.message)}}};li.append(b)}list.append(li);}
 }
 async function open(enroll,explicit=false){
  if(busy||!vault||mode===null)return;
  busy=true;connection();
  const input=$('passphrase'),passphrase=input.value;input.value='';
  try{
   if(enroll){await vault.prepareDevice();mode='device';await vault.capture(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date()));}
   else if(mode==='device')await vault.unlockDevice({reauthorize:explicit});
   else if(mode==='legacy'&&navigator.onLine){await vault.prepareDevice(passphrase);mode='device';}
   else await vault.unlock(passphrase);
   unlocked=true;manualLock=false;$('queue').hidden=false;$('unlockForm').hidden=true;await list();await window.HaniOfflineWorkspace?.mount($('offlineWorkspace'));status('تم فتح نسخة العمل المحفوظة لهذا الجهاز.');
  }catch(e){try{vault.lock()}catch{}closed();status(e.message||'تعذر فتح النسخة؛ سجّل الدخول بالحساب نفسه وجهّز الجهاز أثناء الاتصال.');}
  finally{if(navigator.onLine&&!document.hidden)await window.HaniOfflinePrepare?.refreshPublic?.();busy=false;connection();}
  if(unlocked&&navigator.onLine)await flush();
 }
 async function flush(){
  if(!vault||!unlocked||busy||!navigator.onLine)return;
  busy=true;connection();
  try{const result=await vault.flush();if(unlocked){await list();if(result.confirmed&&!$('offlineWorkspace').querySelector('[data-owner-draft-editor] input,[data-owner-draft-editor] textarea'))await window.HaniOfflineWorkspace?.mount($('offlineWorkspace'));if(result.ownerChanged)window.dispatchEvent(new Event('hani-owner-drafts-synced'))}status('أكد الخادم '+(result.confirmed||0)+' عملية، '+(result.ownerSynced||0)+' مسودة غياب للمراجعة، و'+(result.ownerSent||0)+' مساءلة مرسلة.');}
  catch{if(!vault.isOpen())closed();status('تعذرت المزامنة. افتح الحساب نفسه عند الاتصال ثم أعد المحاولة؛ تبقى المسودات المحلية محفوظة.');}
  finally{busy=false;connection();}
 }
 $('unlockForm').addEventListener('submit',e=>{e.preventDefault();void open(false,true);});
 $('enroll').onclick=()=>void open(true);
 $('sync').onclick=()=>void flush();
 $('lock').onclick=async()=>{manualLock=true;if(mode==='device')try{await vault.suspendDevice()}catch{}vault?.lock();closed();status('تم قفل النسخة؛ يمكن فتحها بالحساب نفسه عند الاتصال.');};
 async function checkNetwork(){const g=++networkGeneration;if(!navigator.onLine){serverUnavailable=true;connection();return;}try{const r=await fetch('/healthz',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)});if(g!==networkGeneration)return;serverUnavailable=r.status===503&&r.headers.get('X-Hani-Maintenance')==='1';}catch{if(g===networkGeneration)serverUnavailable=true;}connection();if(!serverUnavailable&&unlocked)void flush();}
 window.addEventListener('hani-owner-drafts-changed',()=>{if(unlocked){void list();if(navigator.onLine&&!serverUnavailable)void flush()}});
 window.addEventListener('hani-offline-changed',()=>{if(unlocked){void list();if(navigator.onLine)void flush()}});window.addEventListener('online',()=>{void checkNetwork();});
 window.addEventListener('offline',()=>{networkGeneration++;serverUnavailable=true;connection()});window.addEventListener('focus',()=>void checkNetwork());window.setInterval(()=>{if(unlocked&&navigator.onLine&&!document.hidden)void checkNetwork()},30000);
 window.addEventListener('hani-offline-device-locked',()=>{closed();status('أُقفلت النسخة بسبب تغيير الحساب أو إنهاء الجلسة. لم تُحذف المسودات.');});
 window.addEventListener('pagehide',()=>{vault?.lock();closed();});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&!busy){vault?.lock();closed();}else if(document.visibilityState==='visible'&&mode==='device'&&!manualLock&&!unlocked&&!busy){void open(false)}});
 if('serviceWorker' in navigator&&window.isSecureContext&&navigator.onLine)navigator.serviceWorker.register('/hani-push-worker.js?offline=10',{scope:'/',updateViaCache:'none'}).catch(()=>{});
 if(vault)void vault.mode().then(value=>{mode=value;connection();if(value==='device')void open(false);else if(value==='none'&&!navigator.onLine)status('يجب تجهيز الجهاز أول مرة أثناء الاتصال.');else if(value==='legacy')status('هذه نسخة قديمة؛ أدخل عبارة حمايتها مرة واحدة لترحيلها أثناء الاتصال.');}).catch(e=>status(e.message));
 if(!vault)status('المسودات المشفّرة غير متاحة في هذه النسخة. لا يتم إرسال بيانات من هذه الصفحة.');
 connection();void checkNetwork();
})();

}else{
(()=>{
 const $=id=>document.getElementById(id), vault=window.HaniOfflineQueue;
 let unlocked=false,busy=false,mode=null,manualLock=false,serverUnavailable=!navigator.onLine,networkGeneration=0,role=null,view='home',trail=[],preparedViews=new Set();
 const actionNames={'record-create':'طلب توقيع إلى المعلم','record-sign':'توقيع أو إفادة المعلم',mark:'حضور الحصة','mark-day':'حضور اليوم','mark-leave':'استئذان الطالب',submit:'متابعة الطالب','parent-reply':'إفادة ولي الأمر'};const stateNames={pending:'محفوظ محليًا — لم يرسل',sending:'بانتظار تأكيد الخادم',confirmed:'أكد الخادم الاستلام',blocked:'معلق — يحتاج مراجعة',conflict:'تعارض — لم يرسل'};
 function status(text){$('state').textContent=text;}

 const roles={manager:'مدير المدرسة',teacher:'بوابة المعلم',parent:'بوابة ولي الأمر'};
 const titles={home:'منظومتي المدرسية',attendance:'متابعة الطلاب',drafts:'مسودات السجلات',timetable:'الجدول المدرسي',archive:'الأرشيف المحفوظ',signatures:'المهام والتوقيعات',operations:'طابور العمليات',favorites:'المفضلة',settings:'الإعدادات'};

 let nativeMountBusy=false,nativeMountEpoch=0,nativeActive=false;
 function nativeNav(active){nativeActive=!!active;document.documentElement.dataset.nativeHome=active?'1':'0';if(unlocked)$('offlineNav').hidden=!!active;}
 function sizeNativeHome(){const host=$('nativeRecordsHost');if(!host||host.hidden)return;const height=window.visualViewport?.height||window.innerHeight,top=Math.max(0,host.getBoundingClientRect().top),bottom=$('offlineNav').hidden?0:$('offlineNav').getBoundingClientRect().height;host.style.setProperty('--native-frame-height',Math.max(180,Math.floor(height-top-bottom-8))+'px');}
 function closeNativeHome(){nativeMountEpoch++;nativeMountBusy=false;nativeNav(false);window.HaniNativeRecords?.unmount();const host=$('nativeRecordsHost');if(host){host.replaceChildren();host.hidden=true;}}
 window.addEventListener('resize',sizeNativeHome);window.visualViewport?.addEventListener('resize',sizeNativeHome);if($('nativeRecordsHost'))new MutationObserver(()=>{const host=$('nativeRecordsHost');if(nativeActive&&!host.querySelector('iframe')){nativeNav(false);host.hidden=true;}}).observe($('nativeRecordsHost'),{childList:true});

 async function hasNativeProjection(){
  // Presence check only; never decrypt here or touch raw storage. The pinned
  // module verifies trust, owner, epoch and exact stamp before reading data.
  try{return await new Promise(resolve=>{const r=indexedDB.open('hani-private-offline-v1');let done=false,timer=setTimeout(()=>finish(false),2000);function finish(value,c){c?.close();if(done)return;done=true;clearTimeout(timer);resolve(!!value)}r.onupgradeneeded=()=>{try{r.transaction.abort()}catch{}finish(false)};r.onerror=r.onblocked=()=>finish(false);r.onsuccess=()=>{const c=r.result;if(done){c.close();return}try{const tx=c.transaction('vault','readonly'),q=tx.objectStore('vault').get('native-readonly-records-v1');tx.oncomplete=()=>finish(!!q.result?.cipher&&!!q.result?.iv,c);tx.onerror=tx.onabort=()=>finish(false,c)}catch{finish(false,c)}}});}catch{return false;}
 }

 async function mountNativeHome(){
  const host=$('nativeRecordsHost');if(!host||!unlocked||role!=='manager'||view!=='home'||!vault.isOpen()||!window.HaniNativeRecords?.mount||nativeMountBusy)return;if(host.querySelector('iframe')){sizeNativeHome();return;}
  const epoch=++nativeMountEpoch;nativeMountBusy=true;
  try{
   if(!await hasNativeProjection()||epoch!==nativeMountEpoch||!unlocked||!vault.isOpen()||view!=='home')return;host.hidden=false;sizeNativeHome();
   await window.HaniNativeRecords.mount(host,cmd=>{
    if(!unlocked||!vault.isOpen()||role!=='manager'||view!=='home')return;
    if(cmd==='operations'||cmd==='favorites'){status('');setView(cmd);return;}
    if(!preparedViews.has(cmd)){status('هذا القسم يحتاج نسخة مجهزة أو اتصالًا بالخادم؛ لم تُنفذ أي عملية.');if(cmd==='attendance'||cmd==='drafts'){closeNativeHome();document.getElementById('offlineNav').hidden=false;}return;}
    status('');if(cmd==='timetable')void openTimetable();else setView(cmd);
   });
   if(epoch!==nativeMountEpoch||!unlocked||!vault.isOpen()||view!=='home')return;nativeNav(true);sizeNativeHome();
  }catch{if(epoch===nativeMountEpoch)closeNativeHome();}
  finally{if(epoch===nativeMountEpoch)nativeMountBusy=false;}
 }

 function setView(next,remember=true){
  if(!unlocked||!role||!Object.hasOwn(titles,next))return false;
  if(next==='attendance'&&!preparedViews.has('attendance')||next==='signatures'&&role==='parent'||next==='drafts'&&(role!=='manager'||!preparedViews.has('drafts'))||next==='timetable'&&(!preparedViews.has('timetable')||!$('offlineTimetable'))||next==='archive'&&(role!=='manager'||!$('offlineArchive')))return false;
  if(next!=='timetable')$('offlineTimetable')?.replaceChildren();if(next!=='archive')closeArchive();if(next!=='home')closeNativeHome();
  if(remember&&next!==view){if(next==='home')trail=[];else trail.push(view);}
  view=next;$('queue').dataset.view=next;$('offlineTitle').textContent=titles[next];const heading=$('offlineWorkspaceHeading');if(heading)heading.textContent=next==='signatures'?(role==='manager'?'طلبات التوقيع إلى المعلمين':'الطلبات والإفادات المستلمة'):'متابعة الطلاب — بيانات اليوم';$('offlineBack').hidden=next==='home';
  for(const b of $('offlineNav').querySelectorAll('button')){if(b.dataset.view===next)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
  window.scrollTo(0,0);if(next==='home')void mountNativeHome();return true;
 }
 function tile(icon,title,detail,target,enabled=true){
  const b=document.createElement('button');b.className='tile';b.type='button';b.dataset.offlineTile=target||'unavailable';const i=document.createElement('span');i.className='ico';i.textContent=icon;i.setAttribute('aria-hidden','true');const label=document.createElement('b');label.textContent=title;const note=document.createElement('small');note.textContent=detail;b.append(i,label,note);
  if(target&&enabled)b.onclick=()=>{status('');if(target==='timetable')void openTimetable();else if(target==='archive')void openArchive();else setView(target);};else{b.setAttribute('aria-disabled','true');b.onclick=()=>status(title+' — '+(target?detail:'لا توجد نسخة مجهزة لهذا القسم على الجهاز؛ افتحه عند عودة الاتصال.'));}return b;
 }
 function renderHome(account,snap,counts,draftPack,timetablePack,archivePack){
  if(!roles[account?.role]||snap&&snap.role!==account.role)throw Error('تعذر التحقق من بوابة النسخة المحفوظة.');
  role=account.role;$('offlineRole').textContent='مساحة العمل المدرسية · '+roles[role];
  $('snapshotDate').textContent=snap?'بيانات اليوم المحفوظة: '+snap.date:'لم تُجهّز بيانات اليوم على هذا الجهاز بعد.';
  $('homeQueueCount').textContent='بانتظار الإرسال: '+(counts.pending+counts.sending)+' · للمراجعة: '+(counts.blocked+counts.conflict);
  const daily=$('dailyTiles'),records=$('recordTiles'),favorites=$('favoriteTiles');daily.replaceChildren();records.replaceChildren();favorites.replaceChildren();
  const rows=snap?.rows?.length||0,seq=snap?.sequential;
  const hasTeachers=!!seq?.teachers?.length,hasTasks=!!seq?.records?.length,attendanceDetail=rows?rows+' متابعة محفوظة — افتح السجل':'لا توجد حصص أو متابعات مجهزة لهذا الحساب';
  const attendance=['✓','غياب وحضور الطلاب',attendanceDetail,'attendance',!!snap],requests=['✍','التوقيع التتابعي — طلبات المعلمين',hasTeachers?seq.teachers.length+' حسابات معلمين جاهزة لاستلام الطلب بعد الاتصال':'لا توجد حسابات معلمين مرتبطة ومجهزة؛ اربط الحسابات أثناء الاتصال','signatures',hasTeachers];
  const available=role==='manager'?(rows?[attendance,requests]:[requests,attendance]):role==='teacher'?[['▦','حصصي اليوم',attendanceDetail,'attendance',!!rows],['✍','مهامي اليومية والتوقيعات',hasTasks?seq.records.length+' طلبات توقيع جاهزة':'لا توجد طلبات توقيع مجهزة','signatures',hasTasks]]:[['▦','متابعة الأبناء وإفادات ولي الأمر',attendanceDetail,'attendance',!!rows]];
  if(role==='manager'){const a=$('offlineArchiveOpen');if(a){a.hidden=false;a.textContent='الأرشيف المحفوظ'+(archivePack?.entries?.length?' ('+archivePack.entries.length+')':'');}available.push(['▧','الأرشيف المحفوظ',archivePack?.entries?.length?archivePack.entries.length+' مستندات معتمدة محفوظة':'يحتاج تجهيزًا أثناء الاتصال','archive',true]);}else if($('offlineArchiveOpen'))$('offlineArchiveOpen').hidden=true;
  if(role==='manager')available.push(['▤','مسودات الخطابات وغياب المعلمين',draftPack?draftPack.drafts.filter(x=>x.syncState!=='sent').length+' مسودات / طلبات — الموقعة تُرسل عند الاتصال':'جهّز المسودات من منظومتي المدرسية الأصلية','drafts',!!draftPack]);
  if(role!=='parent'&&$('offlineTimetable'))available.unshift(['▦',role==='teacher'?'جدولي المدرسي':'الجدول المدرسي',timetablePack?'نسخة مركزية محفوظة — عرض الجدول الفعلي':'لم يُجهّز جدول لهذا الحساب؛ افتحه عند الاتصال','timetable',!!timetablePack]);
  $('dailyTitle').textContent=role==='teacher'?'حصصي ومهامي اليوم':role==='parent'?'متابعة الأبناء':'أعمالي اليومية';
  preparedViews=new Set(available.filter(item=>item[4]).map(item=>item[3]));for(const item of available){daily.append(tile(...item));favorites.append(tile(...item));}
  daily.append(tile('↻','الطابور والإشعارات',counts.pending+counts.sending+' عمليات بانتظار الإرسال','operations'));
  const unavailable=role==='manager'?[['✓','سجل الغياب المعتمد وحصص الانتظار'],['▤','السجلات السنوية والاجتماعات'],['▧','بقية الأرشيف والمرفقات']]:role==='teacher'?[['▤','ملف إنجاز المعلم'],['▧','السجلات والملفات المعتمدة']]:[['▦','جدول الاختبارات'],['▤','إعلانات المدرسة'],['▧','السجلات الكاملة']];
  for(const [icon,name] of unavailable)records.append(tile(icon,name,'يحتاج اتصالًا بالخادم',null));
 }

 let archiveURL=null,archiveEpoch=0;
 function closeArchive(){archiveEpoch++;if(archiveURL){URL.revokeObjectURL(archiveURL);archiveURL=null}$('offlineArchive')?.replaceChildren()}
 async function openArchive(remember=true){
  if(!unlocked||role!=='manager'||!$('offlineArchive'))return;
  if(!setView('archive',remember))return;closeArchive();const root=$('offlineArchive'),epoch=archiveEpoch;
  const el=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e};
  root.append(el('h2','الأرشيف المعتمد — النسخ المحفوظة على الجهاز'),el('p','عرض فقط للملفات المعتمدة بإصدارها وبصمتها الأصلية. تُجهز الملفات الحديثة تلقائيًا أثناء الاتصال؛ الأرشيف المركزي الكامل يبقى على الخادم.'));
  let pack;try{pack=await vault.archiveIndex()}catch(e){if(!vault.isOpen())closed();else status(e.message);return}
  if(epoch!==archiveEpoch||view!=='archive'||!unlocked||!vault.isOpen())return;
  const saved=pack?.entries?.length||0,eligible=pack?.availableCount;
  root.append(el('p','النسخ المحفوظة: '+saved+' · النسخ المناسبة في الأرشيف المركزي: '+(Number.isSafeInteger(eligible)?eligible:'يتحقق منها عند الاتصال')));
  if(pack?.capturedAt)root.append(el('p','آخر تجهيز: '+new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Riyadh'}).format(new Date(pack.capturedAt))));
  if(pack?.maxBytes)root.append(el('p','مساحة النسخ المحلية: '+((pack.storedBytes||0)/1048576).toFixed(1)+' / '+(pack.maxBytes/1048576)+' MiB · حتى '+pack.maxEntries+' ملفًا.'));
  if(pack?.migrationIssue)root.append(el('p','تعذر التحقق من ترحيل إحدى النسخ السابقة. احتفظنا بالنسخة الأصلية المشفرة؛ افتح الأرشيف عند الاتصال للمراجعة.'));
  if(pack?.quotaFull)root.append(el('p','مساحة الأرشيف المحلية غير كافية لتجهيز مزيد من الملفات. النسخ السابقة محفوظة. يمكنك إزالة نسخة محلية فقط لتوفير مساحة.'));
  const prepare=el('button','تجهيز المزيد من الملفات عند الاتصال');prepare.type='button';prepare.id='offlineMoreArchive';prepare.onclick=async()=>{if(!navigator.onLine||serverUnavailable){status('الملفات غير المحفوظة تحتاج اتصالًا بالخادم. بقيت نسخك السابقة متاحة.');return;}prepare.disabled=true;try{const r=await vault.captureArchive({more:true});await openArchive(false);status(r.full?'بلغت مساحة الجهاز حد الأرشيف؛ يمكنك إزالة نسخة محلية فقط من القائمة.':'تم تجهيز '+r.added+' ملفات إضافية؛ المحفوظ '+r.count+'.');}catch(e){status(e.message)}finally{prepare.disabled=false}};root.append(prepare);
  if(!saved){root.append(el('p','لا توجد ملفات معتمدة مجهزة لهذا الجهاز. تُجهز تلقائيًا عند اتصال الحساب نفسه.'));return}
  const list=el('div'),viewer=el('div');root.append(list,viewer);
  for(const x of [...pack.entries].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))){const b=el('button',x.title+' — إصدار '+x.version);b.type='button';b.dataset.archivedPdf=x.record;b.onclick=async()=>{
   const clicked=++archiveEpoch;b.disabled=true;viewer.replaceChildren();
   try{const file=await vault.archivePdf(x.record,x.version);if(clicked!==archiveEpoch||view!=='archive'||!unlocked||!vault.isOpen())return;if(archiveURL)URL.revokeObjectURL(archiveURL);
    archiveURL=URL.createObjectURL(new Blob([Uint8Array.from(atob(file.pdf),c=>c.charCodeAt(0))],{type:'application/pdf'}));const frame=el('iframe');frame.title='المستند المعتمد المحفوظ: '+file.title;frame.src=archiveURL;const link=el('a','تنزيل PDF الأصلي المحفوظ');link.href=archiveURL;link.download=x.record+'-v'+x.version+'.pdf';link.rel='noopener';viewer.append(el('h3',file.title),frame,link);
   }catch(e){if(!vault.isOpen())closed();else if(clicked===archiveEpoch)status(e.message)}finally{b.disabled=false}
  };const row=el('div');row.append(b);if(x.localCopy){const remove=el('button','إزالة النسخة المحلية فقط');remove.type='button';remove.onclick=async()=>{if(!confirm('إزالة نسخة PDF المحفوظة من هذا الجهاز فقط؟ لا يحذف المستند من مرفقي.'))return;try{await vault.removeArchivePdf(x.record,x.version);await openArchive(false)}catch(e){status(e.message)}};row.append(remove)}list.append(row);}
 }
 $('offlineArchiveOpen')?.addEventListener('click',()=>{status('');void openArchive()});
 function renderTimetable(p){
  const root=$('offlineTimetable');if(!root)return;root.replaceChildren();
  const make=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e;};
  const header=make('h2',p.account.role==='teacher'?'جدولي المدرسي':'الجدول المدرسي — النسخة المحفوظة'),stamp=make('p', (p.kind==='approved'?'جدول الحصص المعتمد':p.kind==='draft'?'مسودة مركزية غير معتمدة للحضور والانتظار':'آخر جدول مركزي محفوظ؛ حالة الاعتماد تُراجع عند الاتصال')+' · حُفظ: '+new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Riyadh'}).format(new Date(p.capturedAt)));
  root.append(header,stamp,make('p','عرض فقط دون اتصال. لا تغييرات على الجدول أو الاعتماد من النسخة المحفوظة.'));
  const controls=make('div');controls.className='offline-timetable-controls';const modes=make('select'),day=make('select'),entry=make('select');
  modes.setAttribute('aria-label','طريقة عرض الجدول');day.setAttribute('aria-label','يوم الجدول');entry.setAttribute('aria-label','الصف أو المعلم');
  const option=(s,v,label)=>{const o=make('option',label);o.value=v;s.append(o)};
  const teacher=p.account.role==='teacher';
  for(const [key,label] of teacher?[['teacherOne','جدولي الفردي']]:[['classesAll','موحد الفصول'],['teachersAll','موحد المعلمين'],['classOne','حسب الفصل'],['teacherOne','حسب المعلم']])option(modes,key,label);
  option(day,'all','الأسبوع الكامل');p.days.forEach((d,i)=>option(day,String(i),d));controls.append(modes,day,entry);root.append(controls);
  const viewport=make('div');viewport.className='offline-timetable-scroll';viewport.tabIndex=0;viewport.setAttribute('aria-label','جدول الحصص المحفوظ');root.append(viewport);
  let prior='';
  function draw(){
   const mode=modes.value,forTeacher=mode.startsWith('teacher'),single=mode.endsWith('One'),days=day.value==='all'?[0,1,2,3,4]:[Number(day.value)];
   const personal={id:p.account.id,name:'حصصي',color:'#c8e9c1'},roster=teacher?[p.roster.find(x=>x.id===p.account.id)||personal]:p.roster;
   const choices=forTeacher?roster.map(x=>({id:x.id,label:x.name,row:x})):p.grades.map(g=>({id:String(g.grade),label:g.label,row:g}));
   entry.hidden=!single||teacher;
   if(prior!==mode){entry.replaceChildren();for(const x of choices)option(entry,x.id,x.label);prior=mode;}
   const rows=single?(choices.filter(x=>x.id===entry.value).length?choices.filter(x=>x.id===entry.value):choices.slice(0,1)):choices;
   viewport.replaceChildren();
   if(!rows.length){viewport.append(make('p','لا توجد حصص مسندة في الجدول المحفوظ.'));return;}
   const table=make('table');table.id='offlineTimetableGrid';table.style.minWidth=days.length===5?'1600px':'650px';
   const head=make('thead'),groups=make('tr'),periods=make('tr'),rh=make('th',forTeacher?'المعلم':'الفصل');rh.rowSpan=2;rh.scope='col';groups.append(rh);
   for(const d of days){const th=make('th',p.days[d]);th.colSpan=p.periods.length;th.scope='colgroup';groups.append(th);for(const per of p.periods){const h=make('th');h.scope='col';h.append(make('span',per.label),make('small',per.start+' — '+per.end));periods.append(h);}}
   head.append(groups,periods);table.append(head);const body=make('tbody');
   for(const x of rows){const tr=make('tr'),label=make('th',x.label);label.scope='row';tr.append(label);
    for(const d of days)for(let i=0;i<p.periods.length;i++){const per=p.periods[i],td=make('td');if(per.kind!=='lesson'){td.textContent=per.label;td.className='off-time';}
     else if(forTeacher){const lessons=p.grades.flatMap(g=>{const key=g.lessons[d][i];return key&&p.assignments.some(a=>a.account===x.row.id&&a.grade===g.grade&&a.key===key)?[{grade:g.label,key}]:[]});if(lessons.length){const names=[...new Set(lessons.map(l=>p.subjects[l.key].short))];td.append(make('b',names.join(' / ')),make('small',lessons.map(l=>l.grade).join(' / ')));td.style.background=x.row.color;}else td.textContent='—';}
     else{const key=x.row.lessons[d][i];if(key){const sub=p.subjects[key];td.textContent=sub.short;td.title=sub.name;td.style.background=sub.color;}else td.textContent='—';}
     tr.append(td);
    }body.append(tr);}
   table.append(body);viewport.append(table);
  }
  modes.onchange=day.onchange=entry.onchange=draw;draw();
 }
 let timetableOpening=false;
 async function openTimetable(remember=true){
  if(timetableOpening||!unlocked||!$('offlineTimetable'))return;timetableOpening=true;
  try{const p=await vault.timetable();if(!p||!unlocked||!vault.isOpen()){if(unlocked){setView('home',false);status('انتهت صلاحية الجدول المحفوظ؛ حدّثه أثناء الاتصال.');}return;}if(setView('timetable',remember))renderTimetable(p);}
  catch(e){$('offlineTimetable')?.replaceChildren();if(unlocked&&!vault.isOpen())closed();else if(unlocked){setView('home',false);status(e.message||'تعذر فتح الجدول لهذا الحساب.');}}
  finally{timetableOpening=false;}
 }
 window.setInterval(async()=>{if(!unlocked||view!=='timetable')return;try{if(!await vault.timetable()){setView('home',false);status('انتهت صلاحية الجدول المحفوظ.');}}catch{if(!vault.isOpen())closed();else setView('home',false);}},30000);

 function initialView(){
  const p=location.pathname;
  if(['/hani-attendance-ui.html','/hani-teacher-followup.html','/hani-parent-day.html'].includes(p)&&preparedViews.has('attendance'))return 'attendance';
  if(p==='/hani-archive.html'&&role==='manager')return 'archive';if(p==='/hani-sequential-ui.html'&&preparedViews.has('signatures'))return 'signatures';if(p==='/hani-v5-timetable.html'&&preparedViews.has('timetable'))return 'timetable';
  return 'home';
 }
 $('offlineNav').addEventListener('click',e=>{const b=e.target.closest('button[data-view]');if(b){status('');setView(b.dataset.view);}});
 $('offlineBack').onclick=()=>{status('');const target=trail.pop()||'home';if(target==='timetable')void openTimetable(false);else if(target==='archive')void openArchive(false);else setView(target,false);};

 function connection(){
  const connected=navigator.onLine&&!serverUnavailable;document.documentElement.dataset.haniNetwork=connected?'online':'offline';
  $('connection').textContent=connected?'متصل — يُرسل الطابور بالحساب المطابق فقط.':'🔴 بدون إنترنت — أعمالك المجهزة تُحفظ على هذا الجهاز وتُرسل عند عودة الاتصال.';$('returnOnline').hidden=!connected;
  $('enroll').hidden=mode!=='none'; $('enroll').disabled=!vault||unlocked||busy||!connected;
  $('unlock').hidden=mode==='none'||mode===null; $('unlock').disabled=!vault||unlocked||busy||mode==='none'||mode===null;
  $('passContainer').hidden=mode!=='legacy';$('passphrase').required=mode==='legacy';
  $('sync').disabled=!vault||!unlocked||busy||!connected;
 }
 function closed(){unlocked=false;closeArchive();closeNativeHome();role=null;view='home';trail=[];preparedViews.clear();$('queueCounts').textContent='';$('queue').hidden=true;$('records').replaceChildren();window.HaniOfflineWorkspace?.unmount($('offlineWorkspace'));$('dailyTiles').replaceChildren();$('recordTiles').replaceChildren();$('favoriteTiles').replaceChildren();$('offlineTimetable')?.replaceChildren();$('snapshotDate').textContent='';$('homeQueueCount').textContent='';$('offlineTitle').textContent='منظومتي المدرسية';$('offlineRole').textContent='مساحة العمل المدرسية';$('offlineNav').hidden=true;$('offlineBack').hidden=true;$('lockedInfo').hidden=false;$('unlockForm').hidden=false;$('passphrase').value='';$('returnOnline').href='/hani-portal.html'+(window.HaniRoleSession?.role?'?role='+encodeURIComponent(window.HaniRoleSession.role):'');connection();}
 async function list(){
  const result=await vault.list(),snap=await vault.snapshot(),items=Array.isArray(result?.items)?result.items:[];if(!unlocked||!vault.isOpen())return;
  if(result?.returnPath==='/api/signing/v5-original/index.html'||result?.returnPath==='/hani-portal.html')$('returnOnline').href=result.returnPath;
  const list=$('records');list.replaceChildren();const counts={pending:0,sending:0,confirmed:0,blocked:0,conflict:0};for(const item of items)if(Object.hasOwn(counts,item.state))counts[item.state]++;counts.pending+=result.ownerDraftSummary?.pending||0;counts.conflict+=result.ownerDraftSummary?.review||0;counts.confirmed+=result.ownerDraftSummary?.sent||0;$('queueCounts').textContent='بانتظار الإرسال: '+(counts.pending+counts.sending)+' | تحتاج مراجعة: '+(counts.conflict+counts.blocked)+' | أكد الخادم: '+counts.confirmed;let draftPack=null,timetablePack=null,archivePack=null;if(result.account.role==='manager'){try{draftPack=await vault.ownerDrafts()}catch{}try{archivePack=await vault.archiveIndex()}catch{}}if(result.account.role!=='parent'&&$('offlineTimetable'))try{timetablePack=await vault.timetable()}catch{}if(!unlocked||!vault.isOpen())return;renderHome(result.account,snap,counts,draftPack,timetablePack,archivePack);if(view==='timetable'&&!timetablePack)setView('home',false);
  if(!items.length){const item=document.createElement('li');item.textContent='لا توجد مسودات محلية.';list.append(item);return;}
  for(const item of items){const li=document.createElement('li');li.textContent=(actionNames[item.action]||'مسودة محلية')+' — '+(stateNames[item.state]||'غير مؤكد')+(item.label?' · '+item.label:'');if(item.state!=='confirmed'&&item.state!=='sending'){const b=document.createElement('button');b.type='button';b.textContent='إلغاء النسخة المحلية';b.onclick=async()=>{if(confirm('إلغاء المسودة المحلية؟ لا يلغي ذلك أي إجراء وصل للخادم.')){try{await vault.discard(item.id);await list()}catch(e){status(e.message)}}};li.append(b)}list.append(li);}
 }
 async function open(enroll,explicit=false){
  if(busy||!vault||mode===null)return;
  busy=true;connection();
  const input=$('passphrase'),passphrase=input.value;input.value='';
  try{
   if(enroll){await vault.prepareDevice();mode='device';await vault.capture(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date()));}
   else if(mode==='device')await vault.unlockDevice({reauthorize:explicit});
   else if(mode==='legacy'&&navigator.onLine){await vault.prepareDevice(passphrase);mode='device';}
   else await vault.unlock(passphrase);
   unlocked=true;manualLock=false;await list();if(!unlocked)return;if(!vault.isOpen())throw Error('أُقفلت النسخة لحماية الحساب. افتح الحساب نفسه أثناء الاتصال.');await window.HaniOfflineWorkspace?.mount($('offlineWorkspace'));if(!unlocked)return;if(!vault.isOpen())throw Error('أُقفلت النسخة لحماية الحساب. افتح الحساب نفسه أثناء الاتصال.');$('queue').hidden=false;$('unlockForm').hidden=true;$('lockedInfo').hidden=true;$('offlineNav').hidden=false;const initial=initialView();if(initial==='timetable')await openTimetable(false);else if(initial==='archive')await openArchive(false);else setView(initial,false);status('');
  }catch(e){try{vault.lock()}catch{}closed();status(e.message||'تعذر فتح النسخة؛ سجّل الدخول بالحساب نفسه وجهّز الجهاز أثناء الاتصال.');}
  finally{if(navigator.onLine&&!document.hidden)await window.HaniOfflinePrepare?.refreshPublic?.();busy=false;connection();}
  if(unlocked&&navigator.onLine)await flush();
 }
 async function flush(){
  if(!vault||!unlocked||busy||!navigator.onLine)return;
  busy=true;connection();
  try{const result=await vault.flush();if(unlocked){await list();if(result.confirmed&&!$('offlineWorkspace').querySelector('[data-owner-draft-editor] input,[data-owner-draft-editor] textarea'))await window.HaniOfflineWorkspace?.mount($('offlineWorkspace'));if(result.ownerChanged)window.dispatchEvent(new Event('hani-owner-drafts-synced'))}status('أكد الخادم '+(result.confirmed||0)+' عملية، '+(result.ownerSynced||0)+' مسودة غياب للمراجعة، و'+(result.ownerSent||0)+' مساءلة مرسلة.');}
  catch{if(!vault.isOpen())closed();status('تعذرت المزامنة. افتح الحساب نفسه عند الاتصال ثم أعد المحاولة؛ تبقى المسودات المحلية محفوظة.');}
  finally{busy=false;connection();}
 }
 $('unlockForm').addEventListener('submit',e=>{e.preventDefault();void open(false,true);});
 $('enroll').onclick=()=>void open(true);
 $('sync').onclick=()=>void flush();
 $('lock').onclick=async()=>{manualLock=true;if(mode==='device')try{await vault.suspendDevice()}catch{}vault?.lock();closed();status('تم قفل النسخة؛ يمكن فتحها بالحساب نفسه عند الاتصال.');};
 async function checkNetwork(){const g=++networkGeneration;if(!navigator.onLine){serverUnavailable=true;connection();return;}try{const r=await fetch('/healthz',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)});if(g!==networkGeneration)return;serverUnavailable=r.status===503&&r.headers.get('X-Hani-Maintenance')==='1';}catch{if(g===networkGeneration)serverUnavailable=true;}connection();if(!serverUnavailable&&unlocked)void flush();}
 window.addEventListener('hani-owner-drafts-changed',()=>{if(unlocked){void list();if(navigator.onLine&&!serverUnavailable)void flush()}});
 window.addEventListener('hani-offline-changed',()=>{if(unlocked){void list();if(navigator.onLine)void flush()}});window.addEventListener('online',()=>{void checkNetwork();});
 window.addEventListener('offline',()=>{networkGeneration++;serverUnavailable=true;connection()});window.addEventListener('focus',()=>void checkNetwork());window.setInterval(()=>{if(unlocked&&navigator.onLine&&!document.hidden)void checkNetwork()},30000);
 window.addEventListener('hani-offline-device-locked',()=>{closed();status('أُقفلت النسخة بسبب تغيير الحساب أو إنهاء الجلسة. لم تُحذف المسودات.');});
 window.addEventListener('pagehide',()=>{vault?.lock();closed();});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&!busy){vault?.lock();closed();}else if(document.visibilityState==='visible'&&mode==='device'&&!manualLock&&!unlocked&&!busy){void open(false)}});
 if('serviceWorker' in navigator&&window.isSecureContext&&navigator.onLine)navigator.serviceWorker.register('/hani-push-worker.js?offline=10',{scope:'/',updateViaCache:'none'}).catch(()=>{});
 if(vault)void vault.mode().then(value=>{mode=value;connection();if(value==='device')void open(false);else if(value==='none'&&!navigator.onLine)status('يجب تجهيز الجهاز أول مرة أثناء الاتصال.');else if(value==='legacy')status('هذه نسخة قديمة؛ أدخل عبارة حمايتها مرة واحدة لترحيلها أثناء الاتصال.');}).catch(e=>status(e.message));
 if(!vault)status('المسودات المشفّرة غير متاحة في هذه النسخة. لا يتم إرسال بيانات من هذه الصفحة.');
 connection();void checkNetwork();
})();

}