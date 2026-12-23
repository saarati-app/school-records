'use strict';
(()=>{
 if(!/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname)||window.HaniRawCentralSync)return;
 const storage=window.schoolStorage492,model=window.HaniRawSyncModel;if(!storage||!model)return;
 let running=false,pending=false,timer=null,owner=null;
 const node=document.createElement('div');node.id='hani-central-sync-state';node.setAttribute('role','status');node.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:6px 14px;color:#17654d;font:13px system-ui;background:#edf7f3';
 const label=document.createElement('span'),retry=document.createElement('button');retry.type='button';retry.textContent='مزامنة الآن';retry.hidden=true;retry.style.cssText='padding:4px 9px;font:inherit';const backup=document.createElement('button');backup.type='button';backup.textContent='حفظ نسخة الجهاز';backup.hidden=true;backup.style.cssText=retry.style.cssText;backup.onclick=()=>storage.exportCommitted();retry.onclick=()=>void tick(true);const review=document.createElement('details');review.hidden=true;review.style.cssText='flex:1 0 100%;color:#7a3423;background:#fff8ef;border:1px solid #edd2bb;border-radius:10px;padding:8px;max-width:100%;overflow-wrap:anywhere';const reviewTitle=document.createElement('summary');reviewTitle.textContent='مراجعة اختلافات سجلات المعلمين';reviewTitle.style.cssText='cursor:pointer;font-weight:bold';const reviewBody=document.createElement('div');review.append(reviewTitle,reviewBody);node.append(label,backup,review);
 let lastReview='';
 function showReview(issues,local,remote){
  const relevant=issues||[],entries=relevant.map(issue=>({...issue,rows:issue.ids.map(id=>({id,local:local?.staff?.find(x=>String(x.id)===id),remote:remote?.staff?.find(x=>String(x.id)===id)}))}));
  const fingerprint=model.canonical(entries);review.hidden=!entries.length;if(fingerprint===lastReview)return;lastReview=fingerprint;reviewBody.replaceChildren();
  if(!entries.length)return;
  const guide=document.createElement('p');guide.textContent='السجلات ذات المعرّفات المختلفة مستقلة، حتى إذا تشابه الاسم. لم نحذف أو ندمج أيّ سجل. راجع بيانات كل نسخة وافتح السجل الموجود على هذا الجهاز للتعديل أو حذف السجل الزائد إذا لم يكن مرتبطاً بسجلات أو حسابات. لا تحذف سجلاً بناءً على الاسم وحده.';reviewBody.append(guide);
  for(const x of entries){
   const group=document.createElement('section');group.style.cssText='padding:8px 0;border-top:1px solid #edd2bb';const title=document.createElement('strong');title.textContent=x.type==='retired'?'سجل مؤرشف مركزياً لكن هذه النسخة المحلية تغيرت':x.type==='identity'?'أسماء أو هويات متشابهة — تحتاج اختياراً منك':x.type==='fields'?'بيانات مختلفة للمعلم نفسه':'معرّف سجل غير صالح أو مكرر';group.append(title);
   for(const e of x.rows){
    const block=document.createElement('div');block.style.cssText='margin:8px 0;padding:8px;background:white;border-radius:8px';const id=document.createElement('small');id.textContent='معرّف السجل: '+e.id;block.append(id);
    for(const [source,row] of [['هذا الجهاز',e.local],['الخادم',e.remote]]){const line=document.createElement('div');line.textContent=source+': '+(row?(String(row.name||'بلا اسم')+' | '+(Array.isArray(row.roles)?row.roles.join('، '):'')+' | '+String(row.subject||'')+(Array.isArray(row.subjects)?' '+row.subjects.join('، '):'')):'غير موجود');block.append(line)}
    if(e.local){const edit=document.createElement('button');edit.type='button';edit.textContent='فتح هذا السجل على الجهاز';edit.onclick=()=>{if(!safeApply()||typeof go!=='function'){alert('أكمل تحريرك أولاً ثم افتح السجل.');return}go('staff');const item=[...document.querySelectorAll('[data-act="staffEdit"]')].find(el=>String(el.dataset.id)===e.id);if(item)item.click();else alert('لم يعد السجل موجوداً على هذا الجهاز.');};block.append(edit)}
    group.append(block);
   }
   if(x.type==='retired'){const msg=document.createElement('small');msg.textContent='لم تُحذف التعديلات المحلية؛ احفظ نسخة الجهاز ثم راجع سجل المعلم قبل الحذف.';group.append(msg)}
   if(x.type==='fields'){const msg=document.createElement('small');msg.textContent='تعديل نفس البيانات على الجهاز والخادم؛ احتفظ بالنسختين إلى أن تختار القيمة من سجل المعلم.';group.append(msg)}
   reviewBody.append(group);
  }
 }
 const old=document.getElementById('offlineText19');if(old)old.parentElement?.insertAdjacentElement('afterend',node);else document.body.prepend(node);
 function status(text,issue=false){label.textContent=text;backup.hidden=!issue;retry.disabled=running;node.dataset.state=issue?'attention':'ready';if(!issue)showReview([],null,null)}
 const request=async(path,body)=>{const r=await fetch('/api/signing/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});if(!r.ok){const e=Error('تعذر اتصال المزامنة');e.status=r.status;throw e}return r.json()};
 async function identity(){const [a,g]=await Promise.all([request('me'),request('project-owner/access')]);if(a.role!=='manager'||!a.id||!a.school||g.allowed!==true||g.nativeV5!==true)throw Error('لا توجد جلسة مدير مخولة بمزامنة السجلات');return {id:a.id,school:a.school}}
 const sameOwner=(a,b)=>a?.id===b?.id&&a?.school===b?.school;
 const safeApply=()=>typeof db!=='undefined'&&typeof draw==='function'&&typeof draft!=='undefined'&&!draft&&typeof renderedDraft!=='undefined'&&!renderedDraft&&!storage.busy&&!document.querySelector('dialog[open],#editor :focus,input:focus,textarea:focus,select:focus');
 async function local(){await storage.idle();if(storage.state.revision)await storage.verify();return {payload:storage.readInitial(),revision:storage.state.revision}}
 async function tick(manual=false){
  if(running){pending=true;return}if(!navigator.onLine){status('غير متصل — محفوظ على هذا الجهاز فقط',true);return}
  if(document.hidden&&!manual)return;running=true;retry.disabled=true;try{
   const a=await identity();if(owner&&!sameOwner(owner,a))throw Error('تغير الحساب؛ لم تُرسل بيانات هذا الجهاز');owner=a;
   const before=await local();if(!before.payload)return;
   const meta=await storage.centralSyncRead();if(meta&&!sameOwner(meta.owner,a))throw Error('بيانات هذا الجهاز مرتبطة بحساب آخر؛ لم تُرسل');
   let remote=await request('legacy-stage');if(!Number.isSafeInteger(remote.revision)||remote.revision<0)throw Error('تعذر التحقق من النسخة المركزية');
   if(meta&&remote.revision< meta.revision)throw Error('النسخة المركزية أقدم من آخر مزامنة؛ راجع النسخ قبل الاستمرار');
   if(!remote.payload){const issues=model.identityIssues(before.payload,before.payload);if(issues.length){showReview(issues,before.payload,{staff:[]});status('توجد هويات معلمين بحاجة إلى مراجعة قبل مزامنة النسخة الأولى. بيانات الجهاز محفوظة.',true);return}}
   const combined=remote.payload?model.merge(meta?.base??null,before.payload,remote.payload,meta?.rosterBase??null):{payload:before.payload,conflicts:[]};
   if(combined.conflicts.length){
    const conflictText='توجد بيانات متعارضة لم تُعتمد؛ تواصل المزامنة التلقائية لبقية المعلمين دون حذف أي نسخة.';
    const partial=model.partialRosterMerge(meta?.base??null,before.payload,remote.payload,meta?.rosterBase??null);
    showReview(partial.issues,before.payload,remote.payload);
    const previousRoster=meta?.rosterBase??meta?.base?.staff??[];
    if(!partial.changed&&model.canonical(previousRoster)===model.canonical(partial.rosterBase)){status(conflictText,true);return}
    if(!sameOwner(a,await identity())||storage.state.revision!==before.revision){pending=true;return}
    if(!model.equivalent(partial.remote,remote.payload)){
     try{await request('legacy-stage',{revision:remote.revision,payload:partial.remote,expectedAccount:a.id})}catch(e){if(e.status===409){pending=true;return}throw e}
     remote=await request('legacy-stage');
     // If another writer changed the confirmed snapshot, recompute on the next tick.
     if(!remote.payload||!model.equivalent(partial.remote,remote.payload)){pending=true;return}
    }
    if(!sameOwner(a,await identity())||storage.state.revision!==before.revision){pending=true;return}
    const refresh=!model.equivalent(before.payload,partial.local);
    if(refresh&&!safeApply()){status('تم حفظ تغييرات المعلمين الآمنة على الخادم؛ أكمل التحرير لتحديث الجهاز. '+conflictText,true);return}
    // Persist only the shared roster baseline; untouched conflict ancestors are essential.
    const preservedBase=meta?.base?{...meta.base,staff:partial.rosterBase}:null;
    if(!await storage.centralSyncApply(partial.local,before.revision,{owner:a,revision:remote.revision,base:preservedBase,rosterBase:partial.rosterBase})){pending=true;return}
    if(refresh){db=storage.readInitial();draw()}
    status('تمت مزامنة تغييرات المعلمين الآمنة في الاتجاهين تلقائياً. '+conflictText,true);return
   }
   if(!sameOwner(a,await identity())||storage.state.revision!==before.revision){pending=true;return}
   if(!remote.payload||!model.equivalent(combined.payload,remote.payload)){
    status('جارٍ حفظ التعديلات في مرفقي…');
    try{await request('legacy-stage',{revision:remote.revision,payload:combined.payload,expectedAccount:a.id})}catch(e){if(e.status===409){pending=true;return}throw e}
    remote=await request('legacy-stage');if(!remote.payload)throw Error('لم يصل تأكيد حفظ الخادم');if(!model.equivalent(combined.payload,remote.payload)){pending=true;return}
   }
   if(!sameOwner(a,await identity())||storage.state.revision!==before.revision){pending=true;return}
   // Fresh/merged data should reflect the exact confirmed central revision, not independently change during rendering.
   const target=remote.payload;
   if(!model.equivalent(before.payload,target)&&!safeApply()){status('تم حفظ النسخة على الخادم؛ أكمل تحريرك لتحديث الجهاز',true);return}
   const needsRefresh=!model.equivalent(before.payload,target);
   if(!await storage.centralSyncApply(target,before.revision,{owner:a,revision:remote.revision,base:target})){pending=true;return}
   if(needsRefresh){db=storage.readInitial();draw();}
   status('متزامن مع مرفقي — تم التأكيد من الخادم، الإصدار '+remote.revision);
  }catch(e){status(e.status===401||e.status===403?'انتهت جلسة المزامنة المركزية؛ بيانات الجهاز محفوظة':e.status===413?'حجم النسخة أكبر من حد الحفظ المركزي؛ البيانات المحلية محفوظة بالكامل':'تعذر تأكيد المزامنة مع مرفقي؛ بيانات الجهاز محفوظة',true)}
  finally{running=false;retry.disabled=false;if(pending){pending=false;queue()}}
 }
 function queue(){clearTimeout(timer);timer=setTimeout(()=>void tick(),350)}
 const previous=storage.write;storage.write=async function(d){const ok=await previous.call(storage,d);if(ok){status('محفوظ على هذا الجهاز؛ بانتظار تأكيد الخادم');queue();}return ok};
 addEventListener('online',queue);addEventListener('focus',queue);addEventListener('pageshow',queue);document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue()});setInterval(()=>{if(!document.hidden)queue()},5000);
 window.HaniRawCentralSync=Object.freeze({start:()=>tick(true),sync:()=>tick(true)});
})();
