'use strict';
(()=>{
 const $=id=>document.getElementById(id), vault=window.HaniOfflineQueue;
 let unlocked=false,busy=false,mode=null,manualLock=false;
 const actionNames={mark:'حضور الحصة','mark-day':'حضور اليوم','mark-leave':'استئذان الطالب',submit:'متابعة الطالب','parent-reply':'إفادة ولي الأمر'};const stateNames={pending:'محفوظ محليًا — لم يرسل',sending:'بانتظار تأكيد الخادم',confirmed:'أكد الخادم الاستلام',blocked:'معلق — يحتاج مراجعة',conflict:'تعارض — لم يرسل'};
 function status(text){$('state').textContent=text;}
 function connection(){
  const connected=navigator.onLine;
  $('connection').textContent=connected?'الشبكة متصلة؛ الإرسال يتطلب أيضاً مصادقة الخادم.':'لا يوجد اتصال بالشبكة — المسودات غير مرسلة.';
  $('enroll').hidden=mode!=='none'; $('enroll').disabled=!vault||unlocked||busy||!connected;
  $('unlock').hidden=mode==='none'||mode===null; $('unlock').disabled=!vault||unlocked||busy||mode==='none'||mode===null;
  $('passContainer').hidden=mode!=='legacy';$('passphrase').required=mode==='legacy';
  $('sync').disabled=!vault||!unlocked||busy||!connected;
 }
 function closed(){unlocked=false;$('queue').hidden=true;$('records').replaceChildren();$('offlineWorkspace').replaceChildren();$('unlockForm').hidden=false;$('passphrase').value='';connection();}
 async function list(){
  const result=await vault.list(),items=Array.isArray(result?.items)?result.items:[];
  if(result?.returnPath==='/api/signing/v5-original/index.html'||result?.returnPath==='/hani-portal.html')$('returnOnline').href=result.returnPath;
  const list=$('records');list.replaceChildren();
  if(!items.length){const item=document.createElement('li');item.textContent='لا توجد مسودات محلية.';list.append(item);return;}
  for(const item of items){const li=document.createElement('li');li.textContent=(actionNames[item.action]||'مسودة محلية')+' — '+(stateNames[item.state]||'غير مؤكد');if(item.state!=='confirmed'&&item.state!=='sending'){const b=document.createElement('button');b.type='button';b.textContent='إلغاء النسخة المحلية';b.onclick=async()=>{if(confirm('إلغاء المسودة المحلية؟ لا يلغي ذلك أي إجراء وصل للخادم.')){try{await vault.discard(item.id);await list()}catch(e){status(e.message)}}};li.append(b)}list.append(li);}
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
  finally{busy=false;connection();}
  if(unlocked&&navigator.onLine)await flush();
 }
 async function flush(){
  if(!vault||!unlocked||busy||!navigator.onLine)return;
  busy=true;connection();
  try{const result=await vault.flush();if(unlocked){await list();if(result.confirmed)await window.HaniOfflineWorkspace?.mount($('offlineWorkspace'))}status('العمليات التي أكدها الخادم في هذه المحاولة: '+(result.confirmed||0)+'. تُعرض بقية الحالات في الطابور.');}
  catch{if(!vault.isOpen())closed();status('تعذرت المزامنة. افتح الحساب نفسه عند الاتصال ثم أعد المحاولة؛ تبقى المسودات المحلية محفوظة.');}
  finally{busy=false;connection();}
 }
 $('unlockForm').addEventListener('submit',e=>{e.preventDefault();void open(false,true);});
 $('enroll').onclick=()=>void open(true);
 $('sync').onclick=()=>void flush();
 $('lock').onclick=async()=>{manualLock=true;if(mode==='device')try{await vault.suspendDevice()}catch{}vault?.lock();closed();status('تم قفل النسخة؛ يمكن فتحها بالحساب نفسه عند الاتصال.');};
 window.addEventListener('hani-offline-changed',()=>{if(unlocked){void list();if(navigator.onLine)void flush()}});window.addEventListener('online',()=>{connection();void flush();});
 window.addEventListener('offline',connection);
 window.addEventListener('hani-offline-device-locked',()=>{closed();status('أُقفلت النسخة بسبب تغيير الحساب أو إنهاء الجلسة. لم تُحذف المسودات.');});
 window.addEventListener('pagehide',()=>{vault?.lock();closed();});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&!busy){vault?.lock();closed();}else if(document.visibilityState==='visible'&&mode==='device'&&!manualLock&&!unlocked&&!busy){void open(false)}});
 if('serviceWorker' in navigator&&window.isSecureContext&&navigator.onLine)navigator.serviceWorker.register('/hani-push-worker.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});
 if(vault)void vault.mode().then(value=>{mode=value;connection();if(value==='device')void open(false);else if(value==='none'&&!navigator.onLine)status('يجب تجهيز الجهاز أول مرة أثناء الاتصال.');else if(value==='legacy')status('هذه نسخة قديمة؛ أدخل عبارة حمايتها مرة واحدة لترحيلها أثناء الاتصال.');}).catch(e=>status(e.message));
 if(!vault)status('المسودات المشفّرة غير متاحة في هذه النسخة. لا يتم إرسال بيانات من هذه الصفحة.');
 connection();
})();
