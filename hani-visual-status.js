'use strict';
/* Explicit outcome states: only callers that receive a server acknowledgement pass success. */
(()=>{
  const labels={info:'تنبيه',pending:'قيد الانتظار',success:'تم بنجاح',error:'تعذر الإجراء'};
  const hosts=new WeakMap(),noticeMs=12000;
  function stopTimer(entry){if(entry.timer!==null){clearTimeout(entry.timer);entry.timer=null}}
  function timedHide(entry){stopTimer(entry);entry.timer=setTimeout(()=>{entry.timer=null;entry.host.hidden=true;entry.reopen.hidden=true;},noticeMs)}
  const css=`
  .hani-visual-status[hidden],.hani-visual-reopen[hidden]{display:none!important}
  .hani-visual-reopen{display:block!important;position:sticky;top:8px;z-index:19;background:#ffe7e7!important;color:#86242b!important;border:1px solid #b33b42!important;border-radius:10px;min-height:44px;padding:8px 14px;margin:8px 0;font:inherit;cursor:pointer}
  .hani-visual-status{position:sticky;top:max(8px,env(safe-area-inset-top));z-index:20;display:flex;gap:10px;align-items:flex-start;padding:14px 16px;margin:10px 0 14px;border:2px solid var(--notice-edge);border-inline-start-width:6px;border-radius:14px;background:var(--notice-bg);color:var(--notice-ink);box-shadow:0 3px 12px #16352b1c;min-width:0;text-align:start;overflow-wrap:anywhere}
  .hani-visual-status[data-kind=info]{--notice-bg:#e9f1fd;--notice-edge:#31639e;--notice-ink:#194779}
  .hani-visual-status[data-kind=pending]{position:static;--notice-bg:#edf5f0;--notice-edge:#728e80;--notice-ink:#34564a;box-shadow:none;border-width:1px;padding:6px 10px;margin:6px 0}
  .hani-visual-status[data-kind=pending] strong{display:none}
  .hani-visual-status[data-kind=pending] output{font-size:13px;font-weight:500}
  .hani-visual-status[data-kind=success]{--notice-bg:#e1f4e8;--notice-edge:#2c8950;--notice-ink:#14532d}
  .hani-visual-status[data-kind=error]{--notice-bg:#ffe7e7;--notice-edge:#b33b42;--notice-ink:#86242b}
  .hani-visual-status .hani-visual-copy{flex:1;min-width:0}
  .hani-visual-status strong{display:block;font-size:18px;font-weight:800;line-height:1.5;margin:0 0 3px}
  .hani-visual-status output{display:block!important;font-size:17px;font-weight:600;line-height:1.6;color:inherit;min-height:0!important}
  .hani-visual-status .hani-visual-dismiss{background:transparent!important;color:inherit!important;border:1px solid currentColor!important;min-height:44px;min-width:44px;font-size:20px;border-radius:10px;cursor:pointer;margin:0}
  /* The fixed one-step Back control occupies the physical left lane on compact screens. Keep notice text and its dismiss/reopen buttons independently tappable. */
  @media screen and (max-width:920px){body.hani-view-active:not(.hani-hosted-raw):has(.hani-floating-back:not([hidden]):not([disabled])) main>.hani-visual-status,body.hani-view-active:not(.hani-hosted-raw):has(.hani-floating-back:not([hidden]):not([disabled])) main>.hani-visual-reopen{margin-left:52px!important;max-width:calc(100% - 52px);box-sizing:border-box}}
  @media print{.hani-visual-status,.hani-visual-reopen{display:none!important}}
  `;
  function mount(output){
    const old=hosts.get(output);if(old)return old;
    const main=output.closest('main');if(!main)return null;
    if(!document.getElementById('hani-visual-style')){const style=document.createElement('style');style.id='hani-visual-style';style.textContent=css;document.head.append(style)}
    const host=document.createElement('div');host.className='hani-visual-status';host.hidden=true;
    const copy=document.createElement('div');copy.className='hani-visual-copy';
    const title=document.createElement('strong');title.setAttribute('aria-hidden','true');
    const close=document.createElement('button');close.type='button';close.className='hani-visual-dismiss';close.textContent='×';close.setAttribute('aria-label','إخفاء التنبيه');
    const reopen=document.createElement('button');reopen.type='button';reopen.className='hani-visual-reopen';reopen.textContent='إعادة عرض الخطأ';reopen.hidden=true;
    close.addEventListener('click',()=>{stopTimer(entry);host.hidden=true;reopen.hidden=host.dataset.kind!=='error';if(!reopen.hidden){reopen.focus();timedHide(entry);}});
    reopen.addEventListener('click',()=>{reopen.hidden=true;host.hidden=false;close.focus();timedHide(entry);});
    copy.append(title,output);host.append(copy,close);main.prepend(host,reopen);
    const entry={host,title,reopen,timer:null};hosts.set(output,entry);return entry;
  }
  function show(output,message,kind='info'){
    if(!output)return;
    kind=Object.hasOwn(labels,kind)?kind:'info';
    const text=String(message??'');
    const entry=mount(output);
    // Keep the original status output intact for screen readers, printing, and existing tests.
    output.setAttribute('role','status');
    output.setAttribute('aria-live',kind==='error'?'assertive':'polite');
    output.setAttribute('aria-atomic','true');
    output.textContent=text;
    if(!entry)return;
    stopTimer(entry);entry.reopen.hidden=true;entry.host.dataset.kind=kind;entry.title.textContent=labels[kind];entry.host.hidden=!text;
    // Hide transient feedback only; never change task, save, notification or request state.
    if(text)timedHide(entry);
  }
  function clearPending(output){const entry=output&&hosts.get(output);if(entry?.host.dataset.kind==='pending')show(output,'','info');}
  window.HaniVisualStatus=Object.freeze({show,clearPending});
})();
