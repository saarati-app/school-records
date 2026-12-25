'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const status=(text,kind='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('status'),text,kind):($('status').textContent=text);
  const allowed=new Set(['manager','teacher','parent']);
  const labels={'message-review':'مراسلة تنتظر الاعتماد','message':'مراسلة معتمدة','absence-review':'إفادة تنتظر الاعتماد','attendance-review':'رصد حصة ينتظر مراجعة المدير','day-inquiry':'غياب يوم كامل — طلب إفادة','daily-absence':'غياب الطالب — طلب إفادة يومية','period-absence':'غياب عن الحصة','leave':'استئذان الطالب','period-missing-submission':'حصة انتهت دون رصد متابعة','period-followup-review':'متابعة حصة تنتظر اعتماد المدير','period-followup-notice':'إشعار متابعة معتمد من المدير','period-followup-reply-review':'رد ولي أمر ينتظر الاعتماد','period-followup-reply':'رد ولي أمر معتمد'};
  const sameSession=(a,b)=>a.id===b.id&&a.role===b.role&&a.school===b.school&&allowed.has(a.role);
  let epoch=0,pending=null,active=true,lastRenderKey='';
  function invalidate(){
    epoch++;lastRenderKey='';closeMenu();closeDelete();
    pending?.abort();
    pending=null;
    $('items').replaceChildren();if($('empty-notice'))$('empty-notice').hidden=true;if($('manager-center')){$('manager-center').hidden=true;$('manager-tiles').replaceChildren();$('outgoing-items').replaceChildren()}
    $('items').setAttribute('aria-busy','false');
  }
  async function req(path,signal,body){
    const r=await fetch('/api/signing/'+path,{cache:'no-store',credentials:'same-origin',signal,...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:path==='notification-inbox'?{headers:{'X-Hani-Notification-State':'1'}}:{})});
    if(!r.ok){const v=await r.json().catch(()=>({}));const message=typeof v.error==='string'&&/[\u0600-\u06ff]/.test(v.error)?v.error:({401:'انتهت الجلسة؛ أعد الدخول من البوابة الصحيحة.',403:'لا توجد صلاحية لهذا الإجراء.',404:'المعاملة غير متاحة.',409:'تغيرت حالة المعاملة؛ حدّث القائمة وحاول مجددًا.'}[r.status]||'تعذر إكمال الإجراء؛ حاول مرة أخرى.');throw Object.assign(Error(message),{status:r.status});}
    return r.json();
  }
  function safeIdentity(item){
    const value=String(item.student??'');
    const digits=value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c>='۰'?0x06f0:0x0660))).replace(/[\s-]/g,'');
    return /^[0-9]{10}$/.test(digits)||/^[a-zA-Z0-9_-]{8,}$/.test(value)?'الطالب':String(item.studentLabel??item.student??'الطالب');
  }
  function hijriDay(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')||!Number.isFinite(Date.parse(value+'T12:00:00Z')))return '';
    try{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{calendar:'islamic-umalqura',numberingSystem:'arab',timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value+'T12:00:00Z')).map(x=>[x.type,x.value]));return [p.year,p.month,p.day].join('/')}catch{return ''}
  }
  function addDocumentDate(article,item){
    const day=hijriDay(item.documentDate),end=hijriDay(item.documentEndDate);if(!day)return;
    function numeral(value){const n=document.createElement('bdi');n.setAttribute('dir','ltr');n.textContent=value;return n}
    const label=document.createElement('span');label.setAttribute('class','notification-document-date');label.textContent=end?' من ':' بتاريخ ';label.append(numeral(day));if(end){const to=document.createElement('span');to.textContent=' إلى ';label.append(to,numeral(end))}article.append(label);
  }
  const params=new URLSearchParams(location.search),taskMode=params.get('view')==='tasks';
  // Paint the requested mode, never an unrelated notification heading. The host
  // retains its own mode-specific skeleton until this authenticated list is ready.
  $('page-title').textContent=taskMode?'مهامي':'الإشعارات';$('notice-area').hidden=taskMode;
  function prepared(actor){try{if(window.parent&&window.parent!==window&&window.parent.location.origin===location.origin)window.parent.HaniViewGuard?.markInboxPrepared?.(window,actor);}catch{}}
  let selectedGroup='mine',lastActor=null;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
  const roles={manager:'المدير',teacher:'المعلم',parent:'ولي الأمر'};
  const groups=[['mine','تنتظرني','✎','بانتظار توقيعي أو اعتمادي'],['outgoing','بانتظار المعلم','◷','بانتظار المعلمين أو الأطراف الأخرى'],['completed','مكتمل','✓','المعاملات المكتملة']];
  function waitingInfo(item){return item.documentPeriod&&item.documentGrade?'الحصة '+item.documentPeriod+' · الصف '+item.documentGrade+(item.documentSection?' / '+item.documentSection:'')+(item.documentSubject?' · '+item.documentSubject:''):''}
  function exactLink(id,role,physical=false){return '/hani-sequential-ui.html?portal=1&role='+encodeURIComponent(role)+'&record='+encodeURIComponent(id)+(physical?'&inPerson=1':'')+(role==='manager'?'&fromTasks=1':'')}
  function itemLink(item,role){
    if(['signature-request','signature-approval'].includes(item.kind))return exactLink(item.id,role);
    const path=item.kind==='period-missing-submission'?(role==='teacher'?'/hani-teacher-followup.html':'/hani-attendance-ui.html'):item.kind==='period-followup-reply'?'/hani-teacher-followup.html':item.kind.startsWith('period-followup-')?'/hani-student-communications.html':['day-inquiry','daily-absence','period-absence','leave'].includes(item.kind)?'/hani-parent-day.html':['absence-review','attendance-review'].includes(item.kind)?'/hani-attendance-ui.html':'/hani-messages.html';
    const query=new URLSearchParams({portal:'1',role});
    if(path!=='/hani-messages.html'&&/^\d{4}-\d{2}-\d{2}$/.test(item.date||'')&&Number.isFinite(Date.parse(item.date))&&new Date(item.date+'T00:00:00Z').toISOString().slice(0,10)===item.date){query.set('date',item.date);if(item.kind==='absence-review')query.set('review','1');if(item.kind==='period-missing-submission'&&role==='teacher'){for(const k of ['period','grade','section'])query.set(k,String(item[k]??''))}if(item.kind==='period-followup-reply')query.set('workflow','completed')}
    return path+'?'+query;
  }
  function itemTitle(item){if(['signature-request','signature-approval'].includes(item.kind))return item.documentTitle||'مستند مدرسي';return labels[item.kind]||'إشعار مدرسي'}
  function badge(text,cls){return el('span',text,'status-pill '+cls)}
  function noticeCard(item,role,account,task,owner){
    const article=el('article',undefined,'transaction-card notification-card');article.dataset.notificationState=item.state||'new';
    const icon=el('span',item.state==='completed'?'✓':item.state==='pending'?'◷':'▤','task-icon'),info=el('div',undefined,'task-info'),heading=el('strong',itemTitle(item),'task-title');icon.setAttribute('aria-hidden','true');
    info.append(heading);
    if(item.documentDate)addDocumentDate(info,item);else if(item.date){const day=hijriDay(item.date);if(day)info.append(el('small',day+' هـ','numeric-date'))}
    const detail=waitingInfo(item)||waitingInfo(task||{});
    if(detail)info.append(el('small',detail,'task-detail'));
    if(task?.participants?.length===1)info.append(el('small',task.participants[0].name,'task-detail'));
    else if(!['signature-request','signature-approval'].includes(item.kind))info.append(el('small',(item.kind==='period-missing-submission'?'الصف '+item.grade+' / '+item.section:safeIdentity(item))+(item.period?' · الحصة '+item.period:''),'task-detail'));
    const state=item.state||'new',stateText=state==='new'?'جديد':state==='pending'?'بانتظار الإنجاز':item.actionRequired?'مكتمل':'تم الاطلاع';
    const action=['signature-request','signature-approval'].includes(item.kind)?(item.kind==='signature-request'?'ينتظر توقيعك':'ينتظر اعتمادك'):'';
    if(action&&state!=='completed')info.append(el('small',action,'task-detail'));
    const link=el('a','فتح','open-task');link.href=itemLink(item,role);link.setAttribute('aria-label','فتح '+itemTitle(item));
    if(state==='new'&&item.notificationId)link.addEventListener('click',async e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();try{await req('notification-opened',undefined,{account,notificationId:item.notificationId});}catch{}if(window.HaniViewGuard?.navigate)window.HaniViewGuard.navigate(link.href);else location.assign(link.href)});
    const actions=el('div',undefined,'task-actions');actions.append(badge(stateText,state),link);article.append(icon,info,actions);if(role==='manager')recordMenu(article,owner,task||{documentTitle:itemTitle(item)},link);return article;
  }
  function render(items,role,account,records,owner){
    const byId=new Map((records||[]).map(r=>[r.id,r]));const cards=items.filter(item=>['signature-request','signature-approval'].includes(item.kind)||Object.hasOwn(labels,item.kind)).map(item=>noticeCard(item,role,account,byId.get(item.id),owner));
    $('items').replaceChildren(...cards);$('empty-notice').hidden=cards.length!==0;return cards.length;
  }
  async function remind(me,record,button){
    button.disabled=true;
    try{const now=await req('me');if(!sameSession(me,now))throw Error('تغير الحساب؛ لم يُرسل التذكير');const path=/^(absence|waiting)-[a-f0-9]{64}$/.test(record.id)?'staff-ledger/remind':'task-remind';
      const result=await req(path,undefined,{expectedAccount:me.id,record:record.id,version:record.version,slot:record.nextSlot});if(!result.queued)throw Error('لم يتأكد التذكير');status(result.duplicate?'تم إرسال تذكير حديث بالفعل':'تم تسجيل التذكير في البوابة','success');await load({quiet:true});
    }catch(e){status(e.message||'تعذر إرسال التذكير؛ حدّث القائمة','error')}finally{button.disabled=false}
  }

  // Every manager record has a fixed-size contextual menu. The full card remains
  // its primary open action; overlays never enlarge the card or fake completion.
  let openedMenu=null,deleteTarget=null,deletePosting=false;
  function closeMenu(){if(!openedMenu)return;openedMenu.menu.hidden=true;openedMenu.trigger.setAttribute('aria-expanded','false');openedMenu=null}
  document.addEventListener('pointerdown',e=>{if(openedMenu&&!openedMenu.wrap.contains(e.target))closeMenu()},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&openedMenu){const trigger=openedMenu.trigger;closeMenu();trigger.focus()}});
  const deletionMessage=()=>document.getElementById('task-delete-message');
  const deletionDialog=()=>document.getElementById('task-delete-dialog');
  const deletionConfirm=()=>document.getElementById('task-delete-confirm');
  function closeDelete(){if(deletePosting)return;deleteTarget=null;if(deletionDialog()?.open)deletionDialog().close()}
  function deleteError(e){if([401,403].includes(e.status)||/تغير الحساب|الجلسة/.test(e.message))return 'تغير الحساب؛ لم ننفذ حذفًا.';if(e.status===409||e.status===404)return 'تغيرت حالة السجل أو أصبح مكتملًا. حدّث القائمة؛ بقيت السجلات المحفوظة سليمة.';return 'تعذر تأكيد الحذف. أعد التحقق من السجل قبل المحاولة.'}
  async function beginDelete(me,r){
    if(deletePosting||deleteTarget||!r.canDeleteRecord&&!r.canWithdrawAbsence||!deletionDialog())return;
    closeMenu();const target={me,r,ready:false,absence:r.canWithdrawAbsence===true,body:{expectedAccount:me.id,version:r.version,reason:'إلغاء المعاملة من بطاقة المهام بأمر المدير'}};
    deleteTarget=target;$('task-delete-heading').textContent='حذف '+(r.documentTitle||'المعاملة');deletionMessage().textContent='جارٍ التحقق من حالة السجل…';deletionConfirm().disabled=true;$('task-delete-back').disabled=false;deletionDialog().showModal();
    try{
      const who=await req('me');if(!sameSession(me,who))throw Error('تغير الحساب');
      if(target.absence){
        target.body.record=r.id;let plan;
        try{plan=await req('staff-ledger/withdraw-absence',undefined,{...target.body,checkOnly:true})}catch(e){if(e.status!==409||!/انتظار معتمد|الحضور|متابعة للحصة|مراسلة مرتبطة|تم تسليم متابعة|تغير الجدول|تعارض انتظار سابق|حساب المعلم الأصلي/.test(e.message))throw e;if(deleteTarget!==target||!deletionDialog().open)return;plan=await req('staff-ledger/withdraw-absence',undefined,{...target.body,checkOnly:true,accountabilityOnly:true})}
        if(typeof plan.requiresFormal!=='boolean'||!Number.isInteger(plan.waitingCount)||plan.waitingCount<0)throw Error('تعذر تأكيد الحذف');
        target.body.formal=plan.requiresFormal;if(plan.accountabilityOnly===true){target.body.accountabilityOnly=true;target.accountabilityOnly=true}
        target.message=target.accountabilityOnly?'ستُحذف المساءلة فقط. الغياب والانتظار والتواقيع المكتملة تبقى محفوظة.':'سيُلغى الغياب من السجل'+(plan.waitingCount?' وتُلغى تكليفات الانتظار غير المعتمدة المرتبطة به.':'.')+(plan.requiresFormal?' التواقيع السابقة محفوظة للتدقيق.':'');
      }else{
        const current=await req('records/'+encodeURIComponent(r.id));if(current.id!==r.id||current.version!==r.version||current.approval||current.cancelled||current.history?.some(h=>h.snapshot?.approval))throw Object.assign(Error('تغيرت حالة السجل'),{status:409});
        target.message='ستُلغى هذه المعاملة وطلبات توقيعها المعلقة فقط. تبقى النسخ الرسمية السابقة والتواقيع المحفوظة سليمة.';
      }
      if(deleteTarget!==target||!deletionDialog().open)return;
      if(!sameSession(me,await req('me')))throw Error('تغير الحساب');
      target.ready=true;deletionMessage().textContent=target.message;deletionConfirm().disabled=false;
    }catch(e){if(deleteTarget===target&&deletionDialog().open)deletionMessage().textContent=deleteError(e)}
  }
  if($('task-delete-back'))$('task-delete-back').onclick=closeDelete;
  deletionDialog()?.addEventListener('cancel',e=>{e.preventDefault();closeDelete()});
  if(deletionConfirm())deletionConfirm().onclick=async()=>{
    const t=deleteTarget;if(!t?.ready||deletePosting||!deletionDialog().open)return;
    deletePosting=true;deletionConfirm().disabled=true;$('task-delete-back').disabled=true;
    try{
      if(!sameSession(t.me,await req('me')))throw Error('تغير الحساب');
      const v=await req(t.absence?'staff-ledger/withdraw-absence':'records/'+encodeURIComponent(t.r.id)+'/cancel',undefined,t.body),rec=t.absence?v.record:v;
      if(rec?.id!==t.r.id||!rec.cancelled||t.absence&&!!v.accountabilityOnly!==!!t.accountabilityOnly)throw Error('لم يتأكد الإلغاء');
      if(!sameSession(t.me,await req('me')))throw Error('تغير الحساب بعد الطلب');
      deletePosting=false;closeDelete();lastRenderKey='';await load({quiet:true});status('تم إلغاء المعاملة المحددة','success');
    }catch(e){if(deletionDialog().open){deletionMessage().textContent=deleteError(e);$('task-delete-back').disabled=false;}else status('تحقق من حالة المعاملة بعد فتح القائمة.','info')}finally{deletePosting=false}
  };
  function recordMenu(article,me,r,open){
    if(!me||me.role!=='manager')return;
    const wrap=el('div',undefined,'task-record-menu'),trigger=el('button','⋮','task-menu-trigger'),menu=el('div',undefined,'task-menu-popover');trigger.type='button';trigger.setAttribute('aria-label','خيارات '+(r?.documentTitle||'المعاملة'));trigger.setAttribute('aria-expanded','false');menu.hidden=true;
    const add=(label,run,cls='')=>{const b=el('button',label,cls);b.type='button';b.onclick=e=>{e.stopPropagation();closeMenu();run()};menu.append(b)};
    add(r?.group==='completed'?'عرض الملف':'فتح السجل',()=>open.click());
    if(r?.canReissue)add('تعديل وإعادة التوقيعات',()=>{const href='/hani-record-revision.html?portal=1&role=manager&record='+encodeURIComponent(r.id);if(window.HaniViewGuard?.navigate)window.HaniViewGuard.navigate(href);else location.assign(href)});
    if(deletionDialog()&&(r?.canDeleteRecord||r?.canWithdrawAbsence))add('حذف المعاملة',()=>void beginDelete(me,r),'task-delete-option');
    else if(r?.group==='completed')menu.append(el('small','السجل المعتمد محفوظ','task-menu-note'));
    trigger.onclick=e=>{e.stopPropagation();const was=openedMenu?.trigger===trigger;closeMenu();if(!was){menu.hidden=false;trigger.setAttribute('aria-expanded','true');openedMenu={wrap,trigger,menu}}};
    wrap.append(trigger,menu);article.append(wrap);article.classList.add('has-record-menu');
  }
  function recordCard(me,r){
    const article=el('article',undefined,'transaction-card');article.dataset.recordId=r.id;article.dataset.taskGroup=r.group;const icon=el('span',r.group==='completed'?'✓':'▤','task-icon'),info=el('div',undefined,'task-info');
    info.append(el('strong',r.documentTitle||'مستند مدرسي','task-title'));addDocumentDate(info,r);if(r.recordNumber)info.append(el('small','المعاملة رقم '+r.recordNumber,'task-detail'));
    const detail=waitingInfo(r);if(detail)info.append(el('small',detail,'task-detail'));
    if(r.participants?.length===1)info.append(el('small',r.participants[0].name,'task-detail'));else if(r.nextLabel&&r.group!=='completed')info.append(el('small','المطلوب الآن: '+r.nextLabel,'task-detail'));
    if(r.participantCount>0){const progress=el('div',undefined,'task-progress'),bar=el('i');bar.style.width=Math.min(100,100*r.signed/r.participantCount)+'%';progress.append(bar);info.append(el('small',r.signed+' من '+r.participantCount+' توقيع','task-detail'),progress)}
    if(r.participants?.length>1){const details=el('details'),summary=el('summary','الموقعون والمتبقون');details.append(summary);for(const p of r.participants){const row=el('div',undefined,'participant');row.append(el('span',p.name+(p.purpose?' — '+p.purpose:'')),badge(p.signed?'وقّع':'لم يوقّع',p.signed?'completed':'pending'));details.append(row)}info.append(details)}
    const actions=el('div',undefined,'task-actions'),open=el('a',r.group==='completed'?'عرض PDF':'فتح','open-task');open.href=exactLink(r.id,me.role)+(r.group==='completed'?'&viewPDF=1':'');open.setAttribute('aria-label',(r.group==='completed'?'عرض PDF ':'فتح ')+(r.documentTitle||'مستند مدرسي'));icon.setAttribute('aria-hidden','true');actions.append(badge(r.group==='completed'?'مكتمل':r.group==='mine'?'تنتظرني':'بانتظار '+(roles[r.nextRole]||'طرف آخر'),r.group==='completed'?'completed':r.group==='mine'?'mine':'outgoing'),open);
    if(r.canRemind){const b=el('button','🔔 تذكير','secondary-task');b.type='button';b.onclick=()=>void remind(me,r,b);if(r.remindedAt)b.title='تم تسجيل تذكير سابق';actions.append(b)}
    if(r.canSignInPerson){const a=el('a','توقيع حضوري','secondary-task');a.href=exactLink(r.id,me.role,true);actions.append(a)}
    article.append(icon,info,actions);recordMenu(article,me,r,open);return article;
  }
  function managerCenter(me,records,workflow,items){
    closeMenu();
    const box=$('manager-center');box.hidden=me.role!=='manager'||!taskMode;if(box.hidden)return;
    if(lastActor!==me.id){lastActor=me.id;selectedGroup='mine'}
    $('page-title').textContent='مهامي';$('notice-area').hidden=true;
    const byGroup={mine:[],outgoing:[],completed:[]};
    for(const r of [...(records||[])].sort((a,b)=>String(b.documentDate||'').localeCompare(String(a.documentDate||''))||(Number(b.recordNumber)||0)-(Number(a.recordNumber)||0)))if(Object.hasOwn(byGroup,r.group))byGroup[r.group].push(()=>recordCard(me,r));
    for(const i of items.filter(x=>!['signature-request','signature-approval'].includes(x.kind)&&x.actionRequired)){const group=i.state==='completed'?'completed':'mine';byGroup[group].push(()=>noticeCard(i,me.role,me.id,null,me))}
    for(const x of workflow?.items||[])if(x.status==='parent-notified'){byGroup.outgoing.push(()=>{const article=el('article',undefined,'transaction-card'),info=el('div',undefined,'task-info'),link=el('a','فتح','open-task'),actions=el('div',undefined,'task-actions');article.dataset.taskGroup='outgoing';info.append(el('strong','متابعة طالب — طلب رد ولي الأمر','task-title'),el('small','الحصة '+x.period+' · '+hijriDay(x.date)+' هـ','task-detail'));link.href='/hani-student-communications.html?portal=1&role=manager&date='+encodeURIComponent(x.date);link.setAttribute('aria-label','فتح متابعة الطالب');actions.append(badge('بانتظار ولي الأمر','outgoing'),link);article.append(el('span','▤','task-icon'),info,actions);recordMenu(article,me,{documentTitle:'متابعة الطالب'},link);return article})}
    const tiles=$('manager-tiles');tiles.replaceChildren();const out=$('outgoing-items');
    const show=()=>{for(const t of tiles.children){const yes=t.dataset.group===selectedGroup;t.classList.toggle('selected',yes);t.setAttribute('aria-pressed',String(yes))}const group=groups.find(x=>x[0]===selectedGroup);$('task-heading').textContent=group[3];out.replaceChildren(...byGroup[selectedGroup].map(f=>f()));if(!out.childElementCount)out.append(el('p',records?'لا توجد معاملات في هذه القائمة.':'تعذر تحميل المعاملات، حاول مرة أخرى.','empty-state'))};
    for(const [key,title,symbol] of groups){const b=el('button',undefined,'summary-tile '+key);b.type='button';b.dataset.group=key;const icon=el('span',symbol,'summary-icon');icon.setAttribute('aria-hidden','true');b.append(icon,el('strong',records?String(byGroup[key].length):'—'),el('span',title));b.onclick=()=>{selectedGroup=key;show()};tiles.append(b)}show();
  }
  async function load({quiet=false}={}){
    if(!active||document.hidden||quiet&&(openedMenu||deleteTarget))return;
    if(navigator.onLine===false){invalidate();status('الاتصال غير متاح. سيعاد التحقق عند عودته.','error');prepared(null);return}
    if(pending){if(quiet)return;invalidate()}
    const g=++epoch,controller=new AbortController();
    pending=controller;
    const timeout=window.setTimeout(()=>{if(g===epoch){invalidate();status('انتهت مهلة التحقق من الإشعارات. أعد المحاولة.','error');prepared(null)}},12000);
    if(!quiet){$('items').replaceChildren();status('','info')}
    $('items').setAttribute('aria-busy','true');
    try{
      const me=await req('me',controller.signal);
      if(!allowed.has(me.role))throw Error('غير مصرح بعرض الإشعارات');
      const manager=me.role==='manager'&&!!$('manager-center'),day=manager&&taskMode?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date()):'';
      // These read projections are independent. Fetch concurrently only after
      // identifying the actor; recheck the same actor before rendering anything.
      const [data,records,workflow]=await Promise.all([req('notification-inbox',controller.signal),manager?req('records?taskView=1',controller.signal).catch(()=>null):Promise.resolve(null),day?req('attendance/period-workflow?date='+encodeURIComponent(day),controller.signal).catch(()=>null):Promise.resolve(null)]);
      const again=await req('me',controller.signal);
      if(g!==epoch||!active||document.hidden)return;
      if(!sameSession(me,again)||!Array.isArray(data.items))throw Error('تغيرت الجلسة أو تعذر التحقق');
      const renderKey=JSON.stringify([me.id,me.school,me.role,data.items,records,workflow]);if(quiet&&renderKey===lastRenderKey){prepared(again);return;}lastRenderKey=renderKey;if(me.role==='manager'&&params.get('v5')==='1')$('back-link').href='/api/signing/v5-original/index.html';const managerTasks=taskMode&&me.role==='manager';$('notice-area').hidden=managerTasks;$('page-title').textContent=managerTasks?'مهامي':'الإشعارات';$('notice-count').textContent=managerTasks?'':(data.unfinishedCount??data.items.length)+' غير منجزة';const count=managerTasks?0:render(data.items,me.role,me.id,records,me);managerCenter(me,Array.isArray(records)?records:null,workflow,data.items);if(!quiet)status('','info');prepared(again);
    }catch(e){
      if(g===epoch&&!controller.signal.aborted){invalidate();status('تعذر التحقق من الإشعارات. أعد المحاولة بعد التحقق من الجلسة.','error');prepared(null)}
    }finally{
      window.clearTimeout(timeout);
      if(g===epoch){pending=null;$('items').setAttribute('aria-busy','false')}
    }
  }
  $('refresh').onclick=()=>load();
  window.addEventListener('pagehide',()=>{active=false;invalidate()});
  window.addEventListener('pageshow',e=>{active=true;if(e.persisted)load()});
  window.addEventListener('offline',()=>{invalidate();status('الاتصال غير متاح. سيعاد التحقق عند عودته.','error')});
  window.addEventListener('online',()=>load());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)invalidate();else load()});
  // In-app polling, not Web Push or proof of external delivery.
  window.setInterval(()=>load({quiet:true}),10000);
  load();
})();
