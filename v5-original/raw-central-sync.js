'use strict';
(()=>{
 if(!/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname)||window.HaniRawCentralSync)return;
 const storage=window.schoolStorage492,model=window.HaniRawSyncModel;if(!storage||!model)return;
 let running=false,pending=false,timer=null,owner=null,resolving=false,logoutCheck=false,releaseGate=false;
 const node=document.createElement('div');node.id='hani-central-sync-state';node.setAttribute('role','status');node.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:6px 14px;color:#17654d;font:13px system-ui;background:#edf7f3';
 const label=document.createElement('span'),retry=document.createElement('button');retry.type='button';retry.textContent='مزامنة الآن';retry.hidden=true;retry.style.cssText='padding:4px 9px;font:inherit';const backup=document.createElement('button');backup.type='button';backup.textContent='حفظ نسخة الجهاز';backup.hidden=true;backup.style.cssText=retry.style.cssText;backup.onclick=()=>storage.exportCommitted();retry.onclick=()=>void tick(true);const review=document.createElement('details');review.hidden=true;review.style.cssText='flex:0 1 auto;color:#7a3423;background:#fff8ef;border:1px solid #edd2bb;border-radius:8px;padding:4px 8px;max-width:100%;overflow-wrap:anywhere';const reviewTitle=document.createElement('summary');reviewTitle.textContent='مراجعة اختلافات المزامنة';reviewTitle.style.cssText='cursor:pointer;font-weight:bold';const reviewBody=document.createElement('div');review.append(reviewTitle,reviewBody);const recovery=document.createElement('div');recovery.hidden=true;recovery.style.cssText='font-size:12px;color:#17654d;width:100%';const recoveryLabel=document.createElement('span'),recoveryDownload=document.createElement('button');recoveryDownload.type='button';recoveryDownload.textContent='تنزيل نسخ الاختلافات المحفوظة';recoveryDownload.style.cssText=retry.style.cssText;recovery.append(recoveryLabel,recoveryDownload);node.append(label,backup,review,recovery);let savedRecoveries=[];function showRecovery(payload){savedRecoveries=Array.isArray(payload?.rawSyncRecovery2026)?payload.rawSyncRecovery2026:[];recovery.hidden=!savedRecoveries.length;recoveryLabel.textContent='نسخ مراجعة محفوظة في مرفقي: '+savedRecoveries.length+' ';}recoveryDownload.onclick=async()=>{try{await identity();const fresh=await request('legacy-stage');showRecovery(fresh.payload);const url=URL.createObjectURL(new Blob([JSON.stringify(savedRecoveries,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Manzoomati-Recovery-Conflicts.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}catch{label.textContent='تعذر تنزيل النسخ المحفوظة؛ اتصل بالحساب نفسه.'}};
 let lastReview='';
 function showReview(issues,local,remote,paths=[],details=[]){
  showRecovery(remote);const choices=details.filter(d=>model.allowedChoice(d.tokens)&&model.choiceValue(d.tokens,d.local)&&model.choiceValue(d.tokens,d.remote));
  const relevant=[...new Map((issues||[]).map(issue=>[model.canonical([issue.type,[...issue.ids].sort()]),issue])).values()],entries=relevant.map(issue=>({...issue,rows:issue.ids.map(id=>({id,local:local?.staff?.find(x=>String(x.id)===id),remote:remote?.staff?.find(x=>String(x.id)===id)}))}));
  const rosterIds=new Set(entries.flatMap(x=>x.ids));const general=model.describeConflicts(paths.filter(p=>{if(p==='staff.identity'&&entries.some(x=>x.type==='identity'))return false;if(p==='staff'&&entries.some(x=>x.type==='invalid'))return false;const m=/^staff\[([^\]]+)\]/.exec(p);return !m||!rosterIds.has(m[1]);}),local,remote);node.dataset.issueCount=String(general.length+entries.length);const fingerprint=model.canonical({entries,general,choices});review.hidden=!entries.length&&!general.length;if(fingerprint===lastReview)return;lastReview=fingerprint;reviewBody.replaceChildren();
  if(!entries.length&&!general.length){review.open=false;return;}review.open=true;
  reviewTitle.textContent='مراجعة اختلافات المزامنة ('+(general.length+entries.length)+')';
  if(general.length){const explanation=document.createElement('p');explanation.textContent='بيانات هذا الجهاز والخادم لم تتطابق في السجلات التالية. تم الاحتفاظ بالنسختين؛ لا تستبدل أو تحذف أي نسخة. يعاد فحص التغييرات تلقائيًا.';reviewBody.append(explanation);for(const item of general){const line=document.createElement('p');line.style.cssText='margin:5px 0;padding:6px 8px;border:1px solid #e8d4c1;border-radius:6px;background:white';line.textContent=item.category+(item.record?' — '+item.record:'')+' • '+item.fields.join('، ');reviewBody.append(line);if(item.category==='توزيع المواد'){const selected=choices.filter(x=>x.tokens[0]==='schedule20');if(selected.length)addChoice(line,selected);else addManual(line,'لم يتأكد حقل واحد صالح للتسوية الآلية. افتح منسوبي المدرسة وراجع المواد والصفوف في ملف المعلم؛ يمكنك ترك الاختلاف للمراجعة لاحقًا.', 'staff');}else addManual(line,'هذا النوع يتطلب مراجعة السجل الأصلي. لا يُستبدل سجل أو توقيع أو مستند رسمي تلقائيًا. يمكنك حفظ نسخة المراجعة وتركه لاحقًا.',null);}}
  const guide=document.createElement('p');guide.hidden=!entries.length;guide.textContent='السجلات ذات المعرّفات المختلفة مستقلة، حتى إذا تشابه الاسم. لم نحذف أو ندمج أيّ سجل. راجع بيانات كل نسخة وافتح السجل الموجود على هذا الجهاز للتعديل أو حذف السجل الزائد إذا لم يكن مرتبطاً بسجلات أو حسابات. لا تحذف سجلاً بناءً على الاسم وحده.';reviewBody.append(guide);
  for(const x of entries){
   const group=document.createElement('section');group.style.cssText='padding:8px 0;border-top:1px solid #edd2bb';const title=document.createElement('strong');title.textContent=x.type==='retired'?'سجل مؤرشف مركزياً لكن هذه النسخة المحلية تغيرت':x.type==='identity'?'أسماء أو هويات متشابهة — تحتاج اختياراً منك':x.type==='fields'?'بيانات مختلفة للمعلم نفسه':'معرّف سجل غير صالح أو مكرر';group.append(title);if(x.fields?.length){const fields=document.createElement('small');fields.textContent='الحقل المتأثر: '+x.fields.join('، ');group.append(fields);}
   for(const e of x.rows){
    const block=document.createElement('div');block.style.cssText='margin:8px 0;padding:8px;background:white;border-radius:8px';const id=document.createElement('small');id.textContent='معرّف السجل: '+e.id;block.append(id);
    for(const [source,row] of [['هذا الجهاز',e.local],['الخادم',e.remote]]){const line=document.createElement('div');line.textContent=source+': '+(row?(String(row.name||'بلا اسم')+' | '+(Array.isArray(row.roles)?row.roles.join('، '):'')+' | '+String(row.subject||'')+(Array.isArray(row.subjects)?' '+row.subjects.join('، '):'')):'غير موجود');block.append(line)}
    if(e.local){const edit=document.createElement('button');edit.type='button';edit.textContent='فتح هذا السجل على الجهاز';edit.onclick=()=>{if(!safeApply()||typeof go!=='function'){alert('أكمل تحريرك أولاً ثم افتح السجل.');return}go('staff');const item=[...document.querySelectorAll('[data-act="staffEdit"]')].find(el=>String(el.dataset.id)===e.id);if(item)item.click();else alert('لم يعد السجل موجوداً على هذا الجهاز.');};block.append(edit)}
    group.append(block);
   }
   if(x.type==='retired'){const msg=document.createElement('small');msg.textContent='لم تُحذف التعديلات المحلية؛ احفظ نسخة الجهاز ثم راجع سجل المعلم قبل الحذف.';group.append(msg)}
   if(x.type==='fields'){const msg=document.createElement('small');msg.textContent='اختر قيم الحقول المختلفة فقط. تبقى النسخة غير المختارة محفوظة في مرفقي.';group.append(msg);const selected=choices.filter(d=>d.tokens[0]==='staff'&&x.ids.includes(d.tokens[1]?.id));if(selected.length)addChoice(group,selected);else addManual(group,'الاختلاف يشمل بيانات لا يُسمح باستبدالها مباشرة. افتح ملف المعلم بالمعرف نفسه؛ لا يلزم تسويته لتسجيل الخروج.',null);}
   reviewBody.append(group);
  }
 }
 const old=document.getElementById('offlineText19');if(old)old.parentElement?.insertAdjacentElement('afterend',node);else document.body.prepend(node);window.dispatchEvent(new Event('hani-technical-status'));
 const hasLocal=()=>storage.state.verified&&storage.state.revision>0&&!storage.failed;
 const localHint=()=>hasLocal()?'آخر نسخة مؤكدة محفوظة على الجهاز':'لم يتأكد الحفظ المحلي';
 function status(text,issue=false,mode='normal'){label.textContent=text;backup.hidden=!issue||!hasLocal();retry.disabled=running;node.dataset.state=mode==='offline'?'offline':issue?'attention':mode==='pending'?'pending':'ready';
  node.style.color=mode==='offline'||issue?'#972c2c':mode==='pending'?'#675727':'#17654d';node.style.background=mode==='offline'||issue?'#fff0f0':mode==='pending'?'#fff8e6':'#edf7f3';if(mode==='confirmed')showReview([],null,null)}
 function addManual(parent,message,destination){const p=document.createElement('p');p.textContent=message;parent.append(p);const save=document.createElement('button');save.type='button';save.textContent='حفظ نسخة الجهاز للمراجعة';save.onclick=()=>storage.exportCommitted();parent.append(save);if(destination){const link=document.createElement('button');link.type='button';link.textContent='فتح منسوبي المدرسة';link.onclick=()=>go(destination);parent.append(link)}}
 function addChoice(parent,items){const box=document.createElement('div');box.dataset.haniConflictChoice=items[0].tokens[0];box.style.cssText='display:grid;gap:6px;margin-top:6px;min-width:0';const hint=document.createElement('small');hint.textContent='الاختيار يغير الحقول المعروضة فقط؛ النسخة الأخرى محفوظة للاسترجاع. يمكنك تأجيل المراجعة.';box.append(hint);const outcome=document.createElement('small');outcome.setAttribute('role','status');outcome.dataset.conflictOutcome='1';box.append(outcome);
 const fieldLabels={roles:'المهام والمسميات',subject:'المادة',subjects:'المواد',assign:'إسناد المواد',history:'تاريخ الجدول',grid:'شبكة الحصص',effective:'تاريخ السريان'};
 const preview=v=>!v.present?'غير موجود':v.value==null?'غير محدد':Array.isArray(v.value)&&v.value.every(x=>typeof x==='string'||typeof x==='number')?v.value.map(x=>typeof x==='number'?'الصف '+x:x).join('، ')||'لا توجد قيم':typeof v.value==='string'?v.value:JSON.stringify(v.value).slice(0,500);
 for(const item of items){const row=document.createElement('section');row.style.cssText='border:1px solid #dce7e2;border-radius:10px;padding:7px;background:white;min-width:0;overflow-wrap:anywhere';const title=document.createElement('b');const key=item.tokens.at(-1);title.textContent=fieldLabels[key]||('توزيع المواد: '+item.tokens.slice(1).filter(x=>typeof x==='string').join(' / '));row.append(title);const columns=document.createElement('div');columns.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px';for(const [label,value] of [['هذا الجهاز',item.local],['مرفقي (الخادم)',item.remote]]){const cell=document.createElement('div');cell.style.cssText='background:#f2f6f3;padding:6px;border-radius:7px;min-width:0';const h=document.createElement('strong');h.textContent=label;const p=document.createElement('p');p.textContent=preview(value);cell.append(h,p);columns.append(cell)}row.append(columns);box.append(row)}
 for(const [choice,title] of [['remote','اعتماد نسخة الخادم'],['local','اعتماد نسخة هذا الجهاز']]){if(choice==='local'&&items.some(x=>x.tokens.length===1))continue;const b=document.createElement('button');b.type='button';b.textContent=title;b.onclick=()=>void resolveChoice(items,choice,box);box.append(b)}parent.append(box)}
 async function resolveChoice(expected,choice,box){const outcome=box.querySelector('[data-conflict-outcome]');const report=message=>{label.textContent=message;if(outcome)outcome.textContent=message};
  if(!navigator.onLine){report('اتصل بالإنترنت لتسوية الاختلافات بأمان.');return}
  if(!safeApply()){report('أكمل تحرير السجل المفتوح أولاً.');return}
  if(resolving)return;resolving=true;for(const b of box.querySelectorAll('button'))b.disabled=true;const deadline=Date.now()+12000;while(running&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));if(running){resolving=false;for(const b of box.querySelectorAll('button'))b.disabled=false;report('جارٍ المزامنة؛ أعد المحاولة بعد لحظات.');return}
  running=true;clearTimeout(timer);
  try{
   const a=await identity();if(owner&&!sameOwner(owner,a))throw Error('تغير الحساب');
   const before=await local(),meta=await storage.centralSyncRead(),remote=await request('legacy-stage');
   if(!before.payload||!remote.payload||meta&&!sameOwner(meta.owner,a))throw Error('تعذر تأكيد النسخ');
   const current=model.merge(meta?.base??null,before.payload,remote.payload,meta?.rosterBase??null).details||[];
   const items=expected.map(old=>current.find(x=>model.canonical(x.tokens)===model.canonical(old.tokens)&&model.canonical(x.local)===model.canonical(old.local)&&model.canonical(x.remote)===model.canonical(old.remote)));
   if(items.some(x=>!x)||!items.length)throw Error('تغيرت إحدى النسخ. راجع التفاصيل الحالية ثم أعد الاختيار.');
   if(before.revision!==storage.state.revision||!safeApply()||!sameOwner(a,await identity()))throw Error('تغيرت البيانات أو الحساب؛ أعد الاختيار.');
   const id=crypto.randomUUID(),ack=await request('legacy-stage/resolve-conflict',{id,revision:remote.revision,expectedAccount:a.id,expectedSchool:a.school,choice,items:items.map(x=>({tokens:x.tokens,local:x.local,remote:x.remote}))});
   if(ack.recoveryId!==id||!Number.isSafeInteger(ack.revision))throw Error('لم يؤكد الخادم حفظ النسخة البديلة.');
   const confirmed=await request('legacy-stage'),entry=confirmed.payload?.rawSyncRecovery2026?.find(x=>x.id===id);
   if(!entry||confirmed.revision<ack.revision||items.some(x=>model.canonical(model.pathValue(confirmed.payload,x.tokens))!==model.canonical(x[choice])))throw Error('تغيرت النسخة بعد التسوية، والنسخة البديلة محفوظة؛ راجع التفاصيل قبل الإجراء التالي.');
   if(before.revision!==storage.state.revision||!sameOwner(a,await identity()))throw Error('حُفظت التسوية في مرفقي ولكن تغير الجهاز؛ أعد المزامنة.');
   const patched=model.applyChoice(before.payload,items,choice);patched.rawSyncRecovery2026=confirmed.payload.rawSyncRecovery2026;
   if(!await storage.centralSyncApply(patched,before.revision,{owner:a,revision:confirmed.revision,base:meta?.base??null,rosterBase:meta?.rosterBase??null}))throw Error('حُفظت النسخة البديلة في مرفقي؛ راجع النسخة المحلية مجدداً.');
   repaintConfirmed();showRecovery(confirmed.payload);report('تم اعتماد الاختيار وحفظ النسخة الأخرى في مرفقي؛ جارٍ تأكيد التزامن.');
  }catch(e){report(e.status===413?'بلغت النسخة المركزية حد الحفظ الآمن. لم يتغير أي سجل؛ نزّل النسخ المحفوظة وراجع مساحة الحفظ قبل إعادة الاختيار.':e.status===409?'تغيرت النسخة على جهاز آخر أو لم يعد الحقل متاحاً. أعد الاختيار بعد المزامنة.':(e.message||'تعذر تسوية الاختلافات. بقيت النسخ محفوظة.'));}
  finally{running=false;resolving=false;for(const b of box.querySelectorAll('button'))b.disabled=false;pending=false;queue()}
 }
 const offlineStatus=()=>status('غير متصل بالخادم — '+localHint(),false,'offline');
 const request=async(path,body)=>{let r;try{r=await fetch('/api/signing/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})}catch{throw Object.assign(Error('تعذر اتصال المزامنة'),{network:true})}
  if(!r.ok){const e=Error('تعذر اتصال المزامنة');e.status=r.status;throw e}try{return await r.json()}catch{throw Object.assign(Error('تعذر قراءة استجابة المزامنة'),{network:true})}};

 async function identity(){const [a,g]=await Promise.all([request('me'),request('project-owner/access')]);if(a.role!=='manager'||!a.id||!a.school||g.allowed!==true||g.nativeV5!==true)throw Object.assign(Error('لا توجد جلسة مدير مخولة بمزامنة السجلات'),{authorization:true});try{localStorage.setItem('hani-role-account:manager',a.id);window.HaniRoleSession?.setActor?.(a)}catch{}return {id:a.id,school:a.school}}
 const sameOwner=(a,b)=>a?.id===b?.id&&a?.school===b?.school;
 let deferredMeetingDraw=null,pendingMeetingSemester=false,renderEpoch=0;
 const priorDraw=draw;draw=function(){renderEpoch++;return priorDraw.apply(this,arguments)};
 const meetingJourney=()=>typeof route==='string'&&(['home','records','cat3'].includes(route)||window.HaniMeetingGroups?.inMeetingView?.());
 // Navigation intentionally keeps the previous rendered draft on the stack.
 // A stale draft reference on a real menu is not an open editing transaction.
 const meetingReadOnly=()=>window.HaniMeetingGroups?.syncReadOnlyList?.()===true||draft===renderedDraft&&['home','records','cat3','settings'].includes(route)&&!document.querySelector('#app form,#app #editor,#app .meeting4998-form');
 const safeApply=()=>typeof db!=='undefined'&&typeof draw==='function'&&typeof draft!=='undefined'&&typeof renderedDraft!=='undefined'&&(!draft&&!renderedDraft||meetingReadOnly())&&!storage.busy&&!document.querySelector('dialog[open],#app.hani-preview-open,#editor :focus,input:focus,textarea:focus,select:focus');
 // Protect actual controls through the native click, not merely pointerup.
 // A background poll must not detach a target between release and click.
 // Pointercancel/blur and a bounded fallback release even if click is lost.
 const navigationPresses=new Map();
 function redrawPreservingScroll(){const x=window.scrollX,y=window.scrollY,active=document.activeElement;draw();window.scrollTo(x,y);requestAnimationFrame(()=>{if(document.activeElement===document.body||document.activeElement===active)window.scrollTo(x,y);});}
 function flushMeetingDraw(){if(navigationPresses.size||logoutCheck)return;
  if(pendingMeetingSemester){if(!safeApply())return;pendingMeetingSemester=false;db=storage.readInitial();deferredMeetingDraw=null;redrawPreservingScroll();return;}
  if(deferredMeetingDraw===null)return;if(typeof route==='undefined'||route!==deferredMeetingDraw.route||renderEpoch!==deferredMeetingDraw.epoch){deferredMeetingDraw=null;return;}if(!safeApply())return;deferredMeetingDraw=null;redrawPreservingScroll();}
 function clearMeetingPress(id){const press=navigationPresses.get(id);if(!press)return false;clearTimeout(press.timer);navigationPresses.delete(id);return true;}
 const meetingControl='#app :is(button:not([disabled]),input,textarea,select,a,summary,label),dialog[open] :is(button:not([disabled]),input,textarea,select,a,summary,label),button[data-hani-destination],button.hani-floating-back,button.hani-modal-back';
 document.addEventListener('pointerdown',e=>{if(e.target instanceof Element&&e.target.closest(meetingControl)){clearMeetingPress(e.pointerId);navigationPresses.set(e.pointerId,{released:false,timer:setTimeout(()=>{clearMeetingPress(e.pointerId);flushMeetingDraw();},15000)});}},true);
 function releaseMeetingPress(e){const press=navigationPresses.get(e.pointerId);if(!press)return;clearTimeout(press.timer);press.released=true;press.timer=setTimeout(()=>{clearMeetingPress(e.pointerId);flushMeetingDraw();},350);}
 function cancelMeetingPress(e){if(!clearMeetingPress(e.pointerId)||navigationPresses.size)return;setTimeout(flushMeetingDraw,0);}
 addEventListener('pointerup',releaseMeetingPress,true);addEventListener('pointercancel',cancelMeetingPress,true);
 document.addEventListener('click',()=>{for(const [id,press] of navigationPresses)if(press.released){clearTimeout(press.timer);press.timer=setTimeout(()=>{clearMeetingPress(id);flushMeetingDraw();},80);}if(!navigationPresses.size)setTimeout(flushMeetingDraw,0);},false);
 addEventListener('blur',()=>{for(const id of navigationPresses.keys())clearMeetingPress(id);setTimeout(flushMeetingDraw,0)});
 function repaintConfirmed(){const meetingView=window.HaniMeetingGroups?.syncViewKey?.()??null,target=storage.readInitial();
  // The write above may have finished just as the manager opened a form.
  // Keep its original semester/bucket and the committed snapshot separate
  // until the manager leaves that form; never write stale data over it.
  if(meetingJourney()&&!safeApply()&&(Number(db.sem12)===2)!==(Number(target.sem12)===2)){pendingMeetingSemester=true;deferredMeetingDraw={route,epoch:renderEpoch};return;}
  db=target;pendingMeetingSemester=false;
  if(meetingView!==null&&meetingView===window.HaniMeetingGroups?.syncViewKey?.())return;
  if(navigationPresses.size||logoutCheck||meetingJourney()&&!safeApply()){deferredMeetingDraw={route,epoch:renderEpoch};return;}
  deferredMeetingDraw=null;redrawPreservingScroll();}
 async function local(){await storage.idle();const revision=storage.state.revision;try{if(revision)await storage.verify();return {payload:storage.readInitial(),revision:storage.state.revision}}catch(e){if(storage.busy||storage.state.revision!==revision)throw Object.assign(Error('جارٍ حفظ البيانات'),{retryLocal:true});throw Object.assign(Error(e.message||'تعذر التحقق من التخزين المحلي'),{storageFault:true})}}
 async function tick(manual=false,exclusive=false){
  if(releaseGate){if(manual)pending=true;return;}if(logoutCheck&&!exclusive){pending=true;return;}if(running){pending=true;return}if(!navigator.onLine){offlineStatus();return}
  if(document.hidden&&!manual)return;flushMeetingDraw();running=true;retry.disabled=true;try{
   const a=await identity();if(owner&&!sameOwner(owner,a))throw Object.assign(Error('تغير الحساب؛ لم تُرسل بيانات هذا الجهاز'),{integrity:true});owner=a;
   const before=await local();if(!before.payload)return;
   const meta=await storage.centralSyncRead();if(meta&&!sameOwner(meta.owner,a))throw Object.assign(Error('بيانات هذا الجهاز مرتبطة بحساب آخر؛ لم تُرسل'),{integrity:true});
   let remote=await request('legacy-stage');if(!Number.isSafeInteger(remote.revision)||remote.revision<0)throw Object.assign(Error('تعذر التحقق من النسخة المركزية'),{integrity:true});
   if(meta&&remote.revision< meta.revision)throw Object.assign(Error('النسخة المركزية أقدم من آخر مزامنة؛ راجع النسخ قبل الاستمرار'),{integrity:true});
   if(!remote.payload){const issues=model.identityIssues(before.payload,before.payload);if(issues.length){showReview(issues,before.payload,{staff:[]});status('توجد هويات معلمين بحاجة إلى مراجعة قبل مزامنة النسخة الأولى. بيانات الجهاز محفوظة.',true);return}}
   const combined=remote.payload?model.merge(meta?.base??null,before.payload,remote.payload,meta?.rosterBase??null):{payload:before.payload,conflicts:[]};
   if(combined.conflicts.length){
    const conflictText='اختلافات محفوظة للمراجعة';
    const partial=model.partialRosterMerge(meta?.base??null,before.payload,remote.payload,meta?.rosterBase??null);const students=model.partialStudents(meta?.base,partial.local,partial.remote);if(students){const changed=model.canonical(students)!==model.canonical(partial.local.students)||model.canonical(students)!==model.canonical(partial.remote.students);if(changed){partial.local={...partial.local,students};partial.remote={...partial.remote,students};partial.changed=true;}}
    showReview(partial.issues,before.payload,remote.payload,combined.conflicts,combined.details||[]);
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
    const preservedBase=meta?.base?{...meta.base,staff:partial.rosterBase,...(students?{students}:{})}:null;
    if(!await storage.centralSyncApply(partial.local,before.revision,{owner:a,revision:remote.revision,base:preservedBase,rosterBase:partial.rosterBase})){pending=true;return}
    if(refresh)repaintConfirmed();
    if(pendingMeetingSemester){status('تغير الفصل على جهاز آخر؛ بقي النموذج ونسخة الخادم محفوظين.',true);return;}
    status(conflictText,true);return
   }
   if(!sameOwner(a,await identity())||storage.state.revision!==before.revision){pending=true;return}
   if(!remote.payload||!model.equivalent(combined.payload,remote.payload)){
    status('جارٍ المزامنة…',false,'pending');
    try{await request('legacy-stage',{revision:remote.revision,payload:combined.payload,expectedAccount:a.id})}catch(e){if(e.status===409){pending=true;return}throw e}
    remote=await request('legacy-stage');if(!remote.payload)throw Error('لم يصل تأكيد حفظ الخادم');if(!model.equivalent(combined.payload,remote.payload)){pending=true;return}
   }
   if(!sameOwner(a,await identity())||storage.state.revision!==before.revision){pending=true;return}
   // Fresh/merged data should reflect the exact confirmed central revision, not independently change during rendering.
   const target=remote.payload;
   if(!model.equivalent(before.payload,target)&&!safeApply()){status('تم حفظ النسخة على الخادم؛ يكتمل التحديث بعد التحرير',false,'pending');return}
   const needsRefresh=!model.equivalent(before.payload,target);
   if(!await storage.centralSyncApply(target,before.revision,{owner:a,revision:remote.revision,base:target})){pending=true;return}
   if(needsRefresh)repaintConfirmed();
   if(pendingMeetingSemester){status('تم حفظ النسخة على الخادم؛ يكتمل تحديث الفصل بعد إغلاق النموذج.',false,'pending');return;}
   if(navigator.onLine){status('تم الحفظ — متزامن مع مرفقي',false,'confirmed');showRecovery(target);label.title='الإصدار المركزي '+remote.revision}else offlineStatus();
  }catch(e){
   if(e.retryLocal){pending=true;return}
   if(storage.failed||e.storageFault){if(!storage.failed)storage.fail(e);status('توقف الحفظ لحماية السجلات؛ تحقق من النسخة المحلية',true);return}
   if(e.network||[408,429].includes(e.status)||e.status>=500||!navigator.onLine){offlineStatus();return}
   if(e.authorization){status('الحساب الحالي غير مخول بالمزامنة؛ '+localHint(),true);return}
   if(e.status===401||e.status===403){
    // A route-level error alone does not prove the sign-in expired. Confirm
    // the actual identity endpoint; maintenance/network is still temporary.
    try{const actor=await request('me');if(actor.role==='manager'&&actor.id){status('تعذر إذن المزامنة للحساب الحالي؛ '+localHint(),true);return}status('الحساب الحالي غير مخول بالمزامنة؛ '+localHint(),true);return}
    catch(auth){if(auth.status===401){status('انتهت جلسة المزامنة المركزية؛ '+localHint(),true);return}
     if(auth.status===403){status('الحساب الحالي غير مخول بالمزامنة؛ '+localHint(),true);return}
     if(auth.network||[408,429].includes(auth.status)||auth.status>=500){offlineStatus();return}
     status('تعذر التحقق من صلاحية المزامنة؛ '+localHint(),true);return}
   }
   if(e.status===413){status('حجم النسخة أكبر من حد الحفظ المركزي؛ '+localHint(),true);return}
   status((e.integrity?e.message:'تعذر تأكيد المزامنة مع مرفقي')+'؛ '+localHint(),true)
  }
  finally{running=false;retry.disabled=false;if(pending&&!logoutCheck){pending=false;queue()}}
 }
 function queue(){clearTimeout(timer);if(releaseGate)return;timer=setTimeout(()=>void tick(),350)}
 const previous=storage.write;storage.write=async function(d){if(pendingMeetingSemester){status('تغير الفصل على جهاز آخر؛ بقيت المسودة ونسخة الخادم محفوظتين. أغلق النموذج قبل الحفظ.',true);return false;}const ok=await previous.call(storage,d);if(ok){if(navigator.onLine)status('تم الحفظ على الجهاز — جارٍ المزامنة',false,'pending');else offlineStatus();queue();}return ok};
 addEventListener('offline',offlineStatus);addEventListener('online',queue);addEventListener('focus',queue);addEventListener('pageshow',queue);document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue()});setInterval(()=>{if(!document.hidden)queue()},10000);
 async function confirmLogout(){
  if(logoutCheck)throw Error('جارٍ التحقق من تسجيل الخروج.');logoutCheck=true;clearTimeout(timer);
  try{
  if(!navigator.onLine)throw Error('اتصل بالإنترنت أولاً حتى يؤكد مرفقي تسجيل الخروج. بيانات الجهاز محفوظة.');
  if(!safeApply())throw Error('أكمل حفظ النموذج المفتوح أو أغلقه أولاً.');
  const deadline=Date.now()+15000;while(running&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));
  if(running)throw Error('جارٍ حفظ السجلات. انتظر ثم أعد المحاولة.');
  pending=false;await tick(true,true);
  const a=await identity(),before=await local(),remote=await request('legacy-stage');
  if(running)throw Error('ما زالت عملية حفظ جارية؛ انتظر قليلاً ثم أعد المحاولة.');if(before.payload&&(!remote.payload||!model.equivalent(before.payload,remote.payload))){if(!remote.payload)throw Error('لم تتوفر نسخة مركزية لحفظ التغييرات المحلية بأمان.');const fields=model.holdDiff(before.payload,remote.payload);if(fields.length){let existing=remote.payload.rawSyncRecovery2026?.find(x=>x.choice==='hold'&&x.actor===a.id&&x.localRevision===before.revision&&model.canonical(x.fields)===model.canonical(fields));if(!existing){let ack;try{ack=await request('legacy-stage/hold-conflict',{id:crypto.randomUUID(),expectedAccount:a.id,expectedSchool:a.school,revision:remote.revision,localRevision:before.revision,fields})}catch(e){throw Error(e.status===413?'تعذر حفظ نسخة الاختلافات بسبب حد مساحة الحفظ؛ بياناتك باقية على هذا الجهاز.':'تعذر تأكيد حفظ الاختلافات في مرفقي؛ كل البيانات المحلية محفوظة، أعد المحاولة عند الاتصال.')}const confirmed=await request('legacy-stage');existing=confirmed.payload?.rawSyncRecovery2026?.find(x=>x.id===ack.recoveryId&&x.choice==='hold'&&x.actor===a.id&&x.localRevision===before.revision&&model.canonical(x.fields)===model.canonical(fields));if(!existing)throw Error('لم يتم تأكيد نسخة الاختلافات المحفوظة؛ بقيت بياناتك المحلية.');showRecovery(confirmed.payload)}label.textContent='تم حفظ نسخة الاختلافات للمراجعة لاحقًا. يمكنك تسجيل الخروج؛ لم يتم حذف أو استبدال السجلات.';}}
  if(!sameOwner(a,await identity())||before.revision!==storage.state.revision||!safeApply())throw Error('تغيرت الجلسة أو البيانات أثناء التحقق. أعد المحاولة.');
  return {...a,role:'manager'};
  }finally{logoutCheck=false;if(pending){pending=false;queue();}setTimeout(flushMeetingDraw,0);}
 }

 const loadedRelease=document.getElementById('haniPublishedRelease');
 let releaseBusy=false,manualRelease=false,reloadStarted=false,lastInteraction=Date.now(),releaseTimer=null;
 for(const event of ['pointerdown','pointerup','keydown','input','change'])document.addEventListener(event,()=>{lastInteraction=Date.now()},true);
 const releaseNotice=document.createElement('span');releaseNotice.id='hani-release-pending';releaseNotice.setAttribute('role','status');releaseNotice.setAttribute('aria-live','polite');releaseNotice.style.cssText='display:block;color:#17654d;font-size:11px;line-height:1.35;margin-top:2px';loadedRelease?.after(releaseNotice);
 const loadedLabel=loadedRelease?.dataset.releaseNumber?'V5.'+loadedRelease.dataset.releaseNumber:loadedRelease?.dataset.release?.slice(0,7)||'';
 function releaseMessage(message,state='available'){releaseNotice.dataset.releaseState=state;releaseNotice.style.color=state==='current'?'#17654d':'#925b14';releaseNotice.textContent=(loadedLabel?'تعمل على '+loadedLabel+' • ':'')+message;}
 const activationURL=new URL(location.href);if(loadedRelease&&/^[a-f0-9]{40}$/.test(activationURL.searchParams.get('_hani_open')||'')){activationURL.searchParams.delete('_hani_open');activationURL.searchParams.delete('_hani_open_attempt');try{history.replaceState(history.state,'',activationURL.href)}catch{}}
 function retryRelease(ms=2000){if(reloadStarted||!navigator.onLine||document.hidden)return;clearTimeout(releaseTimer);releaseTimer=setTimeout(()=>void checkRelease(),ms);}
 function releaseIdle(){const work=window.HaniNavigationDraft?.();return navigator.onLine&&!document.hidden&&route==='home'&&!running&&!pending&&!logoutCheck&&!resolving&&!pendingMeetingSemester&&!navigationPresses.size&&!storage.busy&&!storage.failed&&safeApply()&&draft===renderedDraft&&Date.now()-lastInteraction>1000&&['ready','attention'].includes(node.dataset.state)&&!work?.dirty&&!work?.pending&&!document.querySelector('#hani-app-module-panel,#hani-timetable-panel,dialog[open],#app.hani-preview-open,input:focus,textarea:focus,select:focus,[contenteditable=true]:focus');}
 async function queueReloadSafe(a){if(!window.HaniOfflineQueue){await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/hani-offline-queue.js';script.onload=resolve;script.onerror=reject;document.head.append(script)});}return typeof window.HaniOfflineQueue?.safeReload==='function'&&await window.HaniOfflineQueue.safeReload({...a,role:'manager'});}
 // A real unresolved merge conflict is not itself unsaved work. Before a
 // release can reopen the page, preserve its exact local difference in the
 // existing owner-scoped central recovery archive, without selecting a side.
 async function holdReleaseConflict(a,before,meta,remote){
  if(node.dataset.state!=='attention'||!meta?.base||!remote?.payload||!sameOwner(a,meta.owner)||!Number.isSafeInteger(remote.revision)||remote.revision<meta.revision)return false;
  const merge=model.merge(meta.base,before.payload,remote.payload,meta.rosterBase??null);
  if(!merge.conflicts?.length)return false;
  const fields=model.holdDiff(before.payload,remote.payload);
  if(!model.validHoldFields(fields))return false;
  const find=payload=>payload?.rawSyncRecovery2026?.find(x=>x.choice==='hold'&&x.actor===a.id&&x.localRevision===before.revision&&model.canonical(x.fields)===model.canonical(fields));
  let existing=find(remote.payload);
  if(!existing){
   if(!releaseIdle()||storage.state.revision!==before.revision||!sameOwner(a,await identity()))return false;
   const ack=await request('legacy-stage/hold-conflict',{id:crypto.randomUUID(),expectedAccount:a.id,expectedSchool:a.school,revision:remote.revision,localRevision:before.revision,fields});
   const confirmed=await request('legacy-stage');existing=find(confirmed.payload);
   if(!existing||existing.id!==ack.recoveryId||!confirmed.payload||model.canonical(model.holdDiff(before.payload,confirmed.payload))!==model.canonical(fields))return false;
  }else{
   const confirmed=await request('legacy-stage');if(!find(confirmed.payload)||model.canonical(model.holdDiff(before.payload,confirmed.payload))!==model.canonical(fields))return false;
  }
  return true;
 }
 async function checkRelease(manual=false){
  if(manual)manualRelease=true;
  if(reloadStarted||!loadedRelease)return;
  if(!navigator.onLine){releaseMessage('غير متصل — سيُفحص الإصدار عند الاتصال','offline');return;}
  if(document.hidden)return;
  if(releaseBusy){if(manual&&!releaseNotice.textContent)releaseMessage('جارٍ التحقق من النسخة…','checking');retryRelease();return;}
  clearTimeout(releaseTimer);releaseBusy=true;let nextLabel='',retry=0,locked=false;
  if(manualRelease||!releaseNotice.textContent)releaseMessage('جارٍ التحقق من النسخة…','checking');
  try{
   const r=await fetch(new URL('release.json',location.href),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
   if(!r.ok||!r.headers.get('content-type')?.includes('application/json'))throw Error('release');
   const next=await r.json(),valid=/^[a-f0-9]{40}$/.test(next.sha||'')&&/^[1-9][0-9]{0,5}$/.test(String(next.number||''))&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(next.deployedAt||'')&&Number.isFinite(Date.parse(next.deployedAt));
   if(!valid||Date.parse(next.deployedAt)<Date.parse(loadedRelease.dataset.deployedAt))throw Error('release metadata');
   nextLabel='V5.'+next.number;
   if(next.sha===loadedRelease.dataset.release){manualRelease=false;releaseMessage('آخر إصدار متاح','current');return;}
   const available='تحديث '+nextLabel+' متاح';
   releaseMessage(available+' — سيتم بعد اكتمال الحفظ','available');
   const key='hani-release-attempt:'+loadedRelease.dataset.release+':'+next.sha;
   let prior={count:0,at:0};try{const value=JSON.parse(sessionStorage.getItem(key)||'null');if(value&&Number.isSafeInteger(value.count)&&Number.isFinite(value.at))prior=value;}catch{}
   const elapsed=Date.now()-prior.at;
   if(prior.count>=2&&!manualRelease){releaseMessage(available+' — اضغط تحديث التطبيق لإعادة المحاولة','attention');return;}
   if(prior.count&&elapsed<15000){retry=Math.max(2000,15000-elapsed);return;}
   if(!releaseIdle()){retry=2200;return;}
   // Serialize this bounded verification with regular central polls. A poll
   // starting during the multiple server reads used to starve the updater.
   releaseGate=true;locked=true;clearTimeout(timer);
   const activity=lastInteraction,revision=storage.state.revision,a=await identity(),before=await local(),meta=await storage.centralSyncRead(),remote=await request('legacy-stage');
   if(!sameOwner(a,meta?.owner)||!before.payload||!remote.payload||!model.equivalent(db,before.payload)){releaseMessage(available+' — بانتظار تأكيد حفظ الجهاز','attention');retry=3500;return;}
   if(!await queueReloadSafe(a)){releaseMessage(available+' — توجد عمليات أو مسودات تحتاج مراجعة','attention');retry=10000;return;}
   if(!releaseIdle()||activity!==lastInteraction||revision!==storage.state.revision||before.revision!==revision||!sameOwner(a,await identity())){retry=2200;return;}
   const confirmedOrdinary=node.dataset.state==='ready'&&meta.revision===remote.revision&&model.equivalent(before.payload,remote.payload);
   if(!confirmedOrdinary){
    let held=false;try{held=await holdReleaseConflict(a,before,meta,remote)}catch{}
    if(!held){releaseMessage(available+' — تعذر تأكيد حفظ الاختلافات، راجع الإعدادات','attention');retry=3500;return;}
    releaseMessage(available+' — تم حفظ نسختي الاختلافات','available');
    if(!await queueReloadSafe(a)){releaseMessage(available+' — توجد عمليات أو مسودات تحتاج مراجعة','attention');retry=10000;return;}
   }
   if(!releaseIdle()||activity!==lastInteraction||revision!==storage.state.revision||before.revision!==revision||!sameOwner(a,await identity())){retry=2200;return;}
   if(!releaseIdle()||activity!==lastInteraction||revision!==storage.state.revision){retry=2200;return;}
   // The navigation retains the exact same origin, role cookie and history
   // entry. Version-specific URL prevents stale navigation caches; a fresh
   // header confirms activation, not a guessed displayed version.
   sessionStorage.setItem(key,JSON.stringify({count:prior.count+1,at:Date.now()}));
   const destination=new URL(location.href);destination.searchParams.set('_hani_open',next.sha);destination.searchParams.set('_hani_open_attempt',String(Date.now()));
   releaseMessage('جارٍ تطبيق '+nextLabel+'…','activating');reloadStarted=true;manualRelease=false;
   try{location.replace(destination.href)}catch(e){reloadStarted=false;throw e;}
  }catch(e){releaseMessage((nextLabel?'تحديث '+nextLabel+' متاح — ':'')+'تعذر تأكيد الإصدار؛ ستتم إعادة المحاولة','attention');retry=5000;}
  finally{releaseBusy=false;if(locked){releaseGate=false;if(!reloadStarted){pending=false;queue();}}if(retry&&!reloadStarted)retryRelease(retry);}
 }
 if(loadedRelease){setInterval(()=>void checkRelease(),10000);addEventListener('focus',()=>void checkRelease());addEventListener('pageshow',()=>void checkRelease());addEventListener('online',()=>void checkRelease());addEventListener('offline',()=>releaseMessage('غير متصل — سيُفحص الإصدار عند الاتصال','offline'));document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkRelease()});void checkRelease();}
 window.HaniRawCentralSync=Object.freeze({checkRelease,start:()=>tick(true),sync:()=>tick(true),confirmLogout,meetingPressActive:()=>navigationPresses.size>0,pendingSemesterSwitch:()=>pendingMeetingSemester});
})();
