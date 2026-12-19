'use strict';
(()=>{
 const bar=document.createElement('aside');bar.setAttribute('aria-label','الجلسة المركزية');bar.style.cssText='position:fixed;bottom:0;right:0;left:0;z-index:99998;background:#174c43;color:white;padding:8px;text-align:center;font:14px system-ui';
 const status=document.createElement('span');status.setAttribute('role','status');const link=document.createElement('a');link.href='/hani-portal.html';link.textContent='البوابة المركزية';link.style.cssText='color:white;margin-inline:12px;text-decoration:underline';
 const save=document.createElement('button'),download=document.createElement('button');save.textContent='حفظ نسخة تجريبية مركزية';download.textContent='تنزيل النسخة المركزية';save.hidden=download.hidden=true;save.disabled=download.disabled=true;const restore=document.createElement('button');restore.textContent='استعادة النسخة المركزية محليًا';restore.hidden=true;restore.disabled=true;const sync=document.createElement('button');sync.textContent='تفعيل الحفظ التلقائي التجريبي';sync.hidden=true;const rollback=document.createElement('button');rollback.textContent='استعادة النسخة المحلية السابقة';rollback.hidden=true;rollback.disabled=true;const review=document.createElement('a');review.href='/legacy-review.html';review.textContent='مراجعة الترحيل';review.style.cssText='color:white;margin-inline:12px';review.hidden=true;const checkButton=document.createElement('button');checkButton.textContent='تحقق من النسخة المركزية';checkButton.hidden=true;bar.append(status,link,save,download,restore,sync,rollback,review,checkButton);document.body.append(bar);
 let revision=null,busy=false,account=null,epoch=0,central=null,owned=null,autoOwner=null,autoRunning=false,checking=false;
 const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
 async function request(path,options={}){return fetch('/api/signing/'+path,{credentials:'same-origin',cache:'no-store',...options})}
 async function local(){const storage=window.schoolStorage492;await storage.idle();await storage.verify();const payload=storage.readInitial();if(!payload)throw Error('لا توجد نسخة محلية مؤكدة');return payload}
 async function sameAccount(owner){const me=await request('me');return me.ok&&(await me.json()).id===owner}
 function controls(){checkButton.disabled=busy||checking||!account||navigator.onLine===false;save.disabled=busy||revision===null;download.disabled=busy||!central?.payload;restore.disabled=busy||!central?.payload;sync.disabled=busy||revision===null;rollback.disabled=busy||!account;sync.textContent=autoOwner===account&&account?'إيقاف الحفظ التلقائي التجريبي':'تفعيل الحفظ التلقائي التجريبي'}
 async function refresh(){if(busy)return;const generation=++epoch;revision=null;account=null;central=null;review.hidden=checkButton.hidden=true;save.hidden=download.hidden=restore.hidden=sync.hidden=rollback.hidden=true;controls();status.textContent='معاينة محلية — البيانات غير متزامنة';try{
 const r=await request('me');if(!r.ok)return;const a=await r.json();if(generation!==epoch)return;if(a.role!=='manager'){status.textContent='جلسة مركزية أخرى — لا يوجد ربط ببيانات المعاينة';return}
 status.textContent='جلسة المدير المركزية متصلة — المعاينة محلية فقط';const stage=await request('legacy-stage');if(!stage.ok)return;const snapshot=await stage.json();if(generation!==epoch)return;
 account=a.id;central=snapshot;review.hidden=checkButton.hidden=false;rollback.hidden=false;if(autoOwner&&autoOwner!==account)autoOwner=null;save.hidden=sync.hidden=false;download.hidden=restore.hidden=!snapshot.payload;
 if(snapshot.revision===0||(owned?.account===a.id&&owned.revision===snapshot.revision))revision=snapshot.revision;
 else{try{if(canonical(await local())===canonical(snapshot.payload))revision=snapshot.revision}catch{}}
 if(generation!==epoch)return;if(revision===null)status.textContent='نسخة مركزية مختلفة — الحفظ محظور حتى مراجعتها';controls();
 }catch{}}
 async function pushSnapshot(automatic=false){if(busy||revision===null||!account)return;const expected=revision,owner=account,generation=epoch;busy=true;controls();try{const payload=await local();if(automatic&&central?.payload&&canonical(payload)===canonical(central.payload))return;if(!(await sameAccount(owner))||epoch!==generation)throw Error('تغيرت الجلسة');const result=await request('legacy-stage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:expected,payload,expectedAccount:owner})});if(result.status===409){revision=null;owned=null;autoOwner=null;throw Error('توجد نسخة مركزية أحدث؛ لم تستبدل البيانات')}if(!result.ok)throw Error('تعذر الحفظ المركزي؛ النسخة المحلية محفوظة');const next=await result.json();if(epoch===generation){revision=next.revision;owned={account:owner,revision};central={revision,payload};download.hidden=restore.hidden=false;status.textContent='تم حفظ النسخة التجريبية المركزية — إصدار '+revision}}catch(e){status.textContent=e.message}finally{busy=false;controls()}}
 save.onclick=()=>pushSnapshot(false);
 sync.onclick=()=>{if(busy||!account||revision===null)return;autoOwner=autoOwner===account?null:account;controls();if(autoOwner)tick()};
 async function tick(){if(autoRunning||busy||document.hidden||!navigator.onLine||!autoOwner||autoOwner!==account||revision===null)return;autoRunning=true;try{if(!(await sameAccount(autoOwner))){autoOwner=null;await refresh();return}await pushSnapshot(true)}catch{}finally{autoRunning=false;controls()}}
 async function checkCentral(manual=false){
  if(checking||busy||!account||!central||document.hidden||navigator.onLine===false)return;
  const owner=account,generation=epoch,seen=central.revision;checking=true;controls();
  try{
   if(!(await sameAccount(owner))){autoOwner=null;await refresh();return}
   const r=await request('legacy-stage/preview');if(!r.ok){if(manual)status.textContent='تعذر التحقق من النسخة المركزية؛ النسخة المحلية لم تتغير';return}
   const remote=await r.json();
   if(epoch!==generation||busy||owner!==account||seen!==central?.revision||!(await sameAccount(owner)))return;
   if(epoch!==generation||busy||seen!==central?.revision||!Number.isSafeInteger(remote.revision))return;
   if(remote.revision!==seen){
    // Never apply or post a remote snapshot just because another device saved it.
    revision=null;owned=null;autoOwner=null;controls();
    status.textContent='توجد نسخة أحدث على جهاز آخر؛ النسخة المحلية محفوظة. راجع النسخة المركزية قبل الحفظ.';
    await refresh();
    if(account===owner&&central?.revision===remote.revision&&revision===null)
     status.textContent='توجد نسخة مركزية أحدث من جهاز آخر — راجعها أو نزّلها. لم تُستبدل النسخة المحلية.';
   }else if(manual)status.textContent=revision===null?'النسختان مختلفتان؛ لم تُستبدل النسخة المحلية':'النسخة المركزية الحالية: إصدار '+seen;
  }catch{if(manual)status.textContent='تعذر التحقق من النسخة المركزية؛ النسخة المحلية لم تتغير'}
  finally{checking=false;controls()}
 }
 checkButton.onclick=()=>checkCentral(true);
 window.addEventListener('online',()=>{void checkCentral();void tick()});setInterval(tick,10000);setInterval(checkCentral,15000);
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
 window.addEventListener('pageshow',refresh);window.addEventListener('focus',refresh);refresh();
})();
