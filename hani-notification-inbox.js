'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const status=(text,kind='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('status'),text,kind):($('status').textContent=text);
  const allowed=new Set(['manager','teacher','parent']);
  const labels={'message-review':'مراسلة تنتظر الاعتماد','message':'مراسلة معتمدة','absence-review':'إفادة تنتظر الاعتماد','attendance-review':'رصد حصة ينتظر مراجعة المدير','day-inquiry':'غياب يوم كامل — طلب إفادة','daily-absence':'غياب الطالب — طلب إفادة يومية','period-absence':'غياب عن الحصة','leave':'استئذان الطالب','period-missing-submission':'حصة انتهت دون رصد متابعة','period-followup-review':'متابعة حصة تنتظر اعتماد المدير','period-followup-notice':'إشعار متابعة معتمد من المدير','period-followup-reply-review':'رد ولي أمر ينتظر الاعتماد','period-followup-reply':'رد ولي أمر معتمد'};
  const sameSession=(a,b)=>a.id===b.id&&a.role===b.role&&a.school===b.school&&allowed.has(a.role);
  let epoch=0,pending=null,active=true;
  function invalidate(){
    epoch++;
    pending?.abort();
    pending=null;
    $('items').replaceChildren();if($('manager-center')){$('manager-center').hidden=true;$('manager-tiles').replaceChildren();$('outgoing-items').replaceChildren()}
    $('items').setAttribute('aria-busy','false');
  }
  async function req(path,signal,body){
    const r=await fetch('/api/signing/'+path,{cache:'no-store',credentials:'same-origin',signal,...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:path==='notification-inbox'?{headers:{'X-Hani-Notification-State':'1'}}:{})});
    if(!r.ok)throw Object.assign(Error('تعذر التحقق من الجلسة'),{status:r.status});
    return r.json();
  }
  function safeIdentity(item){
    const value=String(item.student??'');
    const digits=value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c>='۰'?0x06f0:0x0660))).replace(/[\s-]/g,'');
    return /^[0-9]{10}$/.test(digits)?'الطالب':String(item.studentLabel??item.student??'الطالب');
  }
  function hijriDay(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')||!Number.isFinite(Date.parse(value+'T12:00:00Z')))return '';
    try{const p=Object.fromEntries(new Intl.DateTimeFormat('ar-SA',{calendar:'islamic-umalqura',numberingSystem:'arab',timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value+'T12:00:00Z')).map(x=>[x.type,x.value]));return [p.year,p.month,p.day].join('/')}catch{return ''}
  }
  function addDocumentDate(article,item){
    const day=hijriDay(item.documentDate),end=hijriDay(item.documentEndDate);if(!day)return;
    function numeral(value){const n=document.createElement('bdi');n.setAttribute('dir','ltr');n.textContent=value;return n}
    const label=document.createElement('span');label.setAttribute('class','notification-document-date');label.textContent=end?' من ':' بتاريخ ';label.append(numeral(day));if(end){const to=document.createElement('span');to.textContent=' إلى ';label.append(to,numeral(end))}article.append(label);
  }
  function render(items,role,account){
    const cards=[];
    for(const item of items){
      const article=document.createElement('article'),link=document.createElement('a');
      if(['signature-request','signature-approval'].includes(item.kind)){
        article.textContent=item.documentTitle||'';
        addDocumentDate(article,item);
        const action=document.createElement('span');action.textContent=(item.documentTitle?' — ':'')+(item.kind==='signature-request'?'مستند ينتظر توقيعك — ':'مستند ينتظر اعتمادك — ');article.append(action);
        link.href='/hani-sequential-ui.html?portal=1&record='+encodeURIComponent(item.id);
        link.textContent='فتح المستند';
      }else{
        if(!Object.hasOwn(labels,item.kind))continue;
        article.textContent=labels[item.kind]+' — '+(item.date??'')+' — '+(item.kind==='period-missing-submission'?'الصف '+item.grade+' / '+item.section:safeIdentity(item))+(item.period?' — الحصة '+item.period:'')+' ';
        const path=item.kind==='period-missing-submission'?(role==='teacher'?'/hani-teacher-followup.html':'/hani-attendance-ui.html'):item.kind==='period-followup-reply'?'/hani-teacher-followup.html':item.kind.startsWith('period-followup-')?'/hani-student-communications.html':['day-inquiry','daily-absence','period-absence','leave'].includes(item.kind)?'/hani-parent-day.html':['absence-review','attendance-review'].includes(item.kind)?'/hani-attendance-ui.html':'/hani-messages.html';
        let query='?portal=1';
        if(path!=='/hani-messages.html'&&/^\d{4}-\d{2}-\d{2}$/.test(item.date||'')&&Number.isFinite(Date.parse(item.date))&&new Date(item.date+'T00:00:00Z').toISOString().slice(0,10)===item.date){
          query+='&date='+item.date;
          if(item.kind==='absence-review')query+='&review=1';if(item.kind==='period-missing-submission'&&role==='teacher')query+='&period='+encodeURIComponent(item.period)+'&grade='+encodeURIComponent(item.grade)+'&section='+encodeURIComponent(item.section);if(item.kind==='period-followup-reply')query+='&workflow=completed';
        }
        link.href=path+query;
        link.textContent='فتح';
      }
      if(item.state){const badge=document.createElement('strong');badge.textContent=item.state==='new'?'جديد':item.state==='pending'?'بانتظار الإنجاز':item.actionRequired?'مكتمل':'تم الاطلاع';badge.style.cssText='display:inline-block;margin:4px;padding:5px 10px;border-radius:9px;color:white;background:'+({new:'#157f3b',pending:'#b91c1c',completed:'#1d4ed8'}[item.state]);article.dataset.notificationState=item.state;article.append(badge);
        if(item.state==='new'&&item.notificationId)link.addEventListener('click',async e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();try{await req('notification-opened',undefined,{account,notificationId:item.notificationId});}catch{}if(window.HaniViewGuard?.navigate)window.HaniViewGuard.navigate(link.href);else location.assign(link.href)});
      }
      article.append(link);
      cards.push(article);
    }
    $('items').replaceChildren(...cards);
    return cards.length;
  }
  function managerCenter(me,records,workflow,items){
    const box=$('manager-center');if(!box)return;
    box.hidden=me.role!=='manager';if(box.hidden)return;
    if(new URLSearchParams(location.search).get('v5')==='1'){$('back-link').href='/api/signing/v5-original/index.html';$('back-link').textContent='العودة إلى منظومتي المدرسية'}
    const el=(name,text)=>{const e=document.createElement(name);e.textContent=text;return e};
    const tiles=$('manager-tiles');tiles.replaceChildren();
    const add=(title,value,href)=>{const a=el('a','');a.href=href;a.append(el('strong',value),el('span',title));tiles.append(a)};
    add('الواردة والتنبيهات',items.filter(x=>x.state!=='completed').length,'#items');add('مستندات تنتظر توقيعي أو اعتمادي',records?records.filter(x=>x.next||x.canApprove).length:'—','/hani-sequential-ui.html?portal=1');
    add('المعاملات المكتملة',records?records.filter(x=>x.approved).length:'—','/hani-sequential-ui.html?portal=1&filter=approved');
    add('طلبات وإفادات الطلاب اليوم',workflow?.items?.filter(x=>['submitted','replied'].includes(x.status)).length??'—','/hani-student-communications.html?portal=1');
    add('غياب المعلمين والانتظار','فتح','/hani-staff-ledger.html?portal=1&view=absence');add('الرسائل والمراسلات','فتح','/hani-messages.html?portal=1');
    const out=$('outgoing-items');out.replaceChildren();
    for(const x of (records||[]).filter(x=>!x.cancelled&&!x.approved&&!x.next&&!x.canApprove)){const a=el('a','معاملة بانتظار توقيع أو إجراء طرف آخر — '+x.id);a.href='/hani-sequential-ui.html?portal=1&record='+encodeURIComponent(x.id);out.append(a)}
    for(const x of workflow?.items||[])if(['parent-notified','replied'].includes(x.status)){const a=el('a',(x.status==='parent-notified'?'إشعار مُرسل لولي الأمر':'رد ولي الأمر لدى المدير')+' — الحصة '+x.period);a.href='/hani-student-communications.html?portal=1&date='+encodeURIComponent(x.date);out.append(a)}
    if(!out.childElementCount)out.append(el('p',records?'لا توجد معاملات صادرة معلقة في العرض الحالي.':'تعذر التحقق من المعاملات الصادرة.'));
  }
  async function load({quiet=false}={}){
    if(!active||document.hidden)return;
    if(navigator.onLine===false){invalidate();status('الاتصال غير متاح. سيعاد التحقق عند عودته.','error');return}
    if(pending){if(quiet)return;invalidate()}
    const g=++epoch,controller=new AbortController();
    pending=controller;
    const timeout=window.setTimeout(()=>{if(g===epoch){invalidate();status('انتهت مهلة التحقق من الإشعارات. أعد المحاولة.','error')}},12000);
    if(!quiet){$('items').replaceChildren();status('جارٍ التحقق من الإشعارات…','pending')}
    $('items').setAttribute('aria-busy','true');
    try{
      const me=await req('me',controller.signal);
      if(!allowed.has(me.role))throw Error('غير مصرح بعرض الإشعارات');
      const data=await req('notification-inbox',controller.signal);
      let records=null,workflow=null;if(me.role==='manager'&&$('manager-center')){const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());[records,workflow]=await Promise.all([req('records',controller.signal).catch(()=>null),req('attendance/period-workflow?date='+encodeURIComponent(day),controller.signal).catch(()=>null)]);}
      const again=await req('me',controller.signal);
      if(g!==epoch||!active||document.hidden)return;
      if(!sameSession(me,again)||!Array.isArray(data.items))throw Error('تغيرت الجلسة أو تعذر التحقق');
      const count=render(data.items,me.role,me.id);managerCenter(me,Array.isArray(records)?records:null,workflow,data.items);
      status(count?'الإشعارات غير المنجزة: '+(data.unfinishedCount??count)+' / إجمالي العرض: '+count:'لا توجد إشعارات','info');
    }catch(e){
      if(g===epoch&&!controller.signal.aborted){$('items').replaceChildren();status('تعذر التحقق من الإشعارات. أعد المحاولة بعد التحقق من الجلسة.','error')}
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
