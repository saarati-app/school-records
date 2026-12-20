'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const status=(text,kind='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('status'),text,kind):($('status').textContent=text);
  const allowed=new Set(['manager','teacher','parent']);
  const labels={'message-review':'مراسلة تنتظر الاعتماد','message':'مراسلة معتمدة','absence-review':'إفادة تنتظر الاعتماد','attendance-review':'رصد حصة ينتظر مراجعة المدير','day-inquiry':'غياب يوم كامل — طلب إفادة','period-absence':'غياب عن الحصة','leave':'استئذان الطالب'};
  const sameSession=(a,b)=>a.id===b.id&&a.role===b.role&&a.school===b.school&&allowed.has(a.role);
  let epoch=0,pending=null,active=true;
  function invalidate(){
    epoch++;
    pending?.abort();
    pending=null;
    $('items').replaceChildren();
    $('items').setAttribute('aria-busy','false');
  }
  async function req(path,signal){
    const r=await fetch('/api/signing/'+path,{cache:'no-store',credentials:'same-origin',signal});
    if(!r.ok)throw Error('تعذر التحقق من الجلسة');
    return r.json();
  }
  function safeIdentity(item){
    const value=String(item.student??'');
    const digits=value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c>='۰'?0x06f0:0x0660))).replace(/[\s-]/g,'');
    return /^[0-9]{10}$/.test(digits)?'الطالب':String(item.studentLabel??item.student??'الطالب');
  }
  function render(items){
    const cards=[];
    for(const item of items){
      const article=document.createElement('article'),link=document.createElement('a');
      if(['signature-request','signature-approval'].includes(item.kind)){
        article.textContent=item.kind==='signature-request'?'مستند ينتظر توقيعك — ':'مستند ينتظر اعتمادك — ';
        link.href='/hani-sequential-ui.html?portal=1&record='+encodeURIComponent(item.id);
        link.textContent='فتح المستند';
      }else{
        if(!Object.hasOwn(labels,item.kind))continue;
        article.textContent=labels[item.kind]+' — '+(item.date??'')+' — '+safeIdentity(item)+(item.period?' — الحصة '+item.period:'')+' ';
        const path=['day-inquiry','period-absence','leave'].includes(item.kind)?'/hani-parent-day.html':['absence-review','attendance-review'].includes(item.kind)?'/hani-attendance-ui.html':'/hani-messages.html';
        let query='?portal=1';
        if(path!=='/hani-messages.html'&&/^\d{4}-\d{2}-\d{2}$/.test(item.date||'')&&Number.isFinite(Date.parse(item.date))&&new Date(item.date+'T00:00:00Z').toISOString().slice(0,10)===item.date){
          query+='&date='+item.date;
          if(item.kind==='absence-review')query+='&review=1';
        }
        link.href=path+query;
        link.textContent='فتح';
      }
      article.append(link);
      cards.push(article);
    }
    $('items').replaceChildren(...cards);
    return cards.length;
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
      const data=await req('notification-inbox',controller.signal),again=await req('me',controller.signal);
      if(g!==epoch||!active||document.hidden)return;
      if(!sameSession(me,again)||!Array.isArray(data.items))throw Error('تغيرت الجلسة أو تعذر التحقق');
      const count=render(data.items);
      status(count?'عدد الإشعارات: '+count:'لا توجد إشعارات','info');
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
