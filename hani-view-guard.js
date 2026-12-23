'use strict';
(()=>{
if(window.HaniViewGuard)return;
const doc=document,trailKey='hani-view-trail-v1',skipKey=trailKey+':back',selection='dialog[open],[data-hani-modal][aria-modal="true"]';
const central=/^\/(?:hani-[a-z0-9-]+|staff-reconciliation)\.html$/;
const raw=/^\/api\/signing\/v5(?:-original)?\/index\.html$/;
const excluded=new Set(['/hani-account-recovery.html','/hani-offline.html','/hani-supervisor-login.html']);
const portalPath=p=>p==='/'||p==='/hani-portal.html';
const known=p=>!excluded.has(p)&&(central.test(p)||raw.test(p)||portalPath(p)||p==='/api/signing/owner-project.html');
const safe=url=>{try{const u=new URL(url,location.href);if(u.origin!==location.origin||!known(u.pathname))return null;const q=new URLSearchParams();for(const k of ['portal','v5','daily'])if(u.searchParams.get(k)==='1')q.set(k,'1');const date=u.searchParams.get('date');if(/^\d{4}-\d{2}-\d{2}$/.test(date||''))q.set('date',date);const view=u.searchParams.get('view');if(['absence','waiting','ledger','day'].includes(view))q.set('view',view);return u.pathname+(String(q)?'?'+q:'')}catch{return null}};
function trail(){try{const parsed=JSON.parse(sessionStorage.getItem(trailKey)||'[]');return Array.isArray(parsed)?parsed.filter(x=>typeof x==='string'&&safe(x)===x).slice(-24):[]}catch{return []}}
function write(t){try{sessionStorage.setItem(trailKey,JSON.stringify(t.slice(-24)))}catch{}}
let active=[],saved=null,outside=new Map(),strip=null,backButton=null,modalBack=null,scheduled=false,touch=null,authenticated=false,checking=false,portalRequested=false,navigating=false;
let timetablePanel=null,timetableOpening=false,timetableReturning=false;
const style=(el,name,value)=>el.style.setProperty(name,value,'important');
function lock(){if(saved)return;const body=doc.body,html=doc.documentElement;const props=[[body,'position','fixed'],[body,'top','-'+window.scrollY+'px'],[body,'left','-'+window.scrollX+'px'],[body,'width','100%'],[body,'overflow','hidden'],[html,'overflow','hidden'],[html,'overscroll-behavior','none']];saved={x:window.scrollX,y:window.scrollY,css:props.map(([el,k])=>[el,k,el.style.getPropertyValue(k),el.style.getPropertyPriority(k)])};for(const [el,k,v] of props)style(el,k,v)}
function restoreOutside(){for(const [el,previous] of outside){if(!previous)el.removeAttribute('inert')}outside.clear()}
function unlock(){if(!saved)return;const previous=saved;saved=null;for(const [el,k,val,pri] of previous.css){if(val)el.style.setProperty(k,val,pri);else el.style.removeProperty(k)}window.scrollTo(previous.x,previous.y)}
function restrain(top){restoreOutside();for(let child=top;child?.parentElement&&child!==doc.body;child=child.parentElement){for(const sibling of child.parentElement.children){if(sibling===child||outside.has(sibling))continue;outside.set(sibling,sibling.hasAttribute('inert'));sibling.setAttribute('inert','')}}}
const visible=el=>el.isConnected&&!el.hidden&&getComputedStyle(el).display!=='none'&&getComputedStyle(el).visibility!=='hidden';
function closeTop(){const top=active.at(-1);if(!top)return false;if(top===timetablePanel?.dialog)return returnTimetable('back',timetablePanel.frame.contentWindow);const duplicate=top.querySelector('[data-hani-duplicate-modal]');if(duplicate){duplicate.click();return true;}if(top.id==='exportPanel'&&top.querySelector('#closeExport')){top.querySelector('#closeExport').click();return true}if(typeof top.requestClose==='function'&&top.open){top.requestClose();return true}if(typeof top.close==='function'&&top.open){const e=new Event('cancel',{cancelable:true});if(top.dispatchEvent(e))top.close();return true;}const control=top.querySelector('[data-hani-modal-close], [data-close], button[aria-label="إغلاق"]');if(control){control.click();return true;}top.dispatchEvent(new CustomEvent('hani-close-modal',{bubbles:true}));return true;}
function sync(){const found=[...doc.querySelectorAll(selection)].filter(visible);const prev=active.at(-1);active=active.filter(x=>found.includes(x));for(const el of found)if(!active.includes(el))active.push(el);const top=active.at(-1);
 if(top){if(top.id!=='exportPanel')lock();if(top!==prev){restrain(top);modalBack?.remove();modalBack=null;const b=makeBack();b.addEventListener('click',closeTop);b.className='hani-modal-back';top.prepend(b);modalBack=b;for(const control of top.querySelectorAll('button'))if(control!==b&&/^(?:رجوع|رجوع إلى سجلاتي|العودة إلى سجلاتي)$/.test(control.textContent.trim()))control.setAttribute('data-hani-duplicate-modal','');}}
 else{modalBack?.remove();modalBack=null;restoreOutside();unlock();}refresh();}
function schedule(){if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;sync()})}
function authPortal(a){return !portalPath(a.pathname)||(portalPath(location.pathname)&&doc.querySelector('#home:not([hidden])'))}
function staffBackTarget(){if(location.pathname!=='/hani-v5-timetable.html')return null;const source=new URLSearchParams(location.search).get('sourceStaff'),a=doc.querySelector('#backRaw');if(!source||source.length>128||!a)return null;try{const target=new URL(a.href,location.href);if(target.origin===location.origin&&raw.test(target.pathname)&&target.searchParams.get('staffSettings')===source)return target.pathname+'?staffSettings='+encodeURIComponent(source)}catch{}return null;}
const offline=()=>!navigator.onLine||doc.documentElement.dataset.haniNetwork==='offline';
const offlineRoutes=new Set(['/hani-attendance-ui.html','/hani-teacher-followup.html','/hani-parent-day.html','/hani-sequential-ui.html','/hani-messages.html','/hani-student-communications.html','/hani-notification-inbox.html','/hani-offline.html']);
let offlineLoader=null;
async function openOffline(){try{if(!window.HaniOfflinePrepare){offlineLoader??=new Promise((resolve,reject)=>{const s=doc.createElement('script');s.src='/hani-offline-queue.js';s.onload=resolve;s.onerror=reject;doc.head.append(s)}).catch(error=>{offlineLoader=null;throw error});await offlineLoader;}if(!window.HaniOfflinePrepare?.openInlineWorkspace)throw Error('يحتاج الجهاز إعادة تجهيز ملفات التشغيل أثناء الاتصال.');await window.HaniOfflinePrepare.openInlineWorkspace();}catch(error){offlineMessage(error.message||'تعذر فتح الطابور المحلي.');}}
function offlineMessage(message){const p=doc.querySelector('#hani-network-notice span');if(p)p.textContent='🔴 '+message;else alert(message);}
function navigate(target){
 const u=new URL(target,location.href);
 if(offline()&&u.origin===location.origin){const view=u.searchParams.get('nav')||u.hash.slice(1)||'home';if(raw.test(u.pathname)&&raw.test(location.pathname)&&window.schoolLocalViewOpen?.(view))return false;if(portalPath(u.pathname)&&portalPath(location.pathname)&&portalSection(view))return false;if(offlineRoutes.has(u.pathname)){void openOffline();return false;}offlineMessage('هذه الصفحة تحتاج اتصالًا بالخادم. ما زلت في صفحتك الحالية؛ يمكنك فتح الطابور للعمل المدعوم.');return false;}
 if(raw.test(location.pathname)&&u.origin===location.origin&&u.pathname==='/hani-v5-timetable.html'&&typeof window.schoolLocalViewOpen==='function'){void openTimetable(u);return false;}
 remember();location.assign(target);return true;
}
function back(){sync();if(closeTop())return true;
 const related=doc.querySelector('#app [data-hani-duplicate-page]:not([disabled])');
 if(related&&raw.test(location.pathname)){related.click();return true;}
 if(window.schoolLocalViewBack?.())return true;const signedBack=doc.querySelector('#v5-signing-back:not([hidden])');if(signedBack){signedBack.click();return true;}try{if(window.parent!==window&&window.parent.location.origin===location.origin){if(window.parent.HaniViewGuard?.returnTimetable('back',window))return true;if(window.parent.HaniViewGuard?.closeModal())return true;}}catch{}const previous=trail();const here=safe(location.href);const staff=staffBackTarget();if(staff){if(offline()){offlineMessage('الانتقال إلى الصفحة السابقة يحتاج اتصالًا؛ بقيت في مكانك.');return true;}while(previous.at(-1)===here||previous.at(-1)===safe(staff))previous.pop();write(previous);try{sessionStorage.setItem(skipKey,safe(staff))}catch{}location.assign(staff);return true;}while(previous.at(-1)===here)previous.pop();const next=previous.pop();if(next){if(offline()){if(portalPath(new URL(next,location.href).pathname)&&portalSection('home'))return true;offlineMessage('الانتقال إلى الصفحة السابقة يحتاج اتصالًا؛ بقيت في مكانك.');return true;}write(previous);try{sessionStorage.setItem(skipKey,next)}catch{}if(portalPath(new URL(next,location.href).pathname)&&!portalPath(location.pathname)){void destination('home');return true;}location.assign(next);return true;}try{if(window.parent!==window&&window.parent.location.origin===location.origin&&window.parent.HaniViewGuard?.back())return true}catch{}return false;}
function makeBack(){const b=doc.createElement('button');b.type='button';b.textContent='‹';b.setAttribute('aria-label','رجوع خطوة واحدة');b.title='رجوع';return b}
function actorRequest(path){return fetch('/api/signing/'+path,{credentials:'same-origin',cache:'no-store'}).then(r=>{if(!r.ok)throw Object.assign(Error('session'),{status:r.status});return r.json()})}
const sameActor=(x,y)=>!!x&&!!y&&x.id===y.id&&x.school===y.school&&x.role===y.role;
async function currentOwner(expected){
 const who=await actorRequest('me');
 if(!who?.id||!who?.school||who.role!=='manager'||expected&&!sameActor(who,expected))throw Object.assign(Error('session changed'),{status:403});
 const access=await actorRequest('project-owner/access'),again=await actorRequest('me');
 if(!sameActor(who,again)||!access?.allowed||access.nativeV5!==true)throw Object.assign(Error('session changed'),{status:403});
 return again;
}
const sessionRejected=e=>[401,403,428].includes(e?.status);
async function openTimetable(url){
 if(timetableOpening||timetablePanel)return;timetableOpening=true;
 try{
  const actor=await currentOwner();
  if(!raw.test(location.pathname)||url.origin!==location.origin||url.pathname!=='/hani-v5-timetable.html')return;
  const dialog=doc.createElement('dialog'),frame=doc.createElement('iframe');
  dialog.id='hani-timetable-panel';dialog.setAttribute('aria-label','الجدول الدراسي');frame.title='الجدول الدراسي';frame.src=url.pathname+url.search+url.hash;
  dialog.append(frame);timetablePanel={dialog,frame,actor};doc.body.append(dialog);
  dialog.addEventListener('cancel',e=>{e.preventDefault();returnTimetable('back',frame.contentWindow)});
  dialog.addEventListener('close',()=>{if(timetablePanel?.dialog===dialog)timetablePanel=null;dialog.remove();schedule();},{once:true});
  dialog.showModal();sync();
 }catch(e){if(timetablePanel&&!timetablePanel.dialog.open){timetablePanel.dialog.remove();timetablePanel=null;schedule();}if(sessionRejected(e)){location.replace('/hani-portal.html');return;}offlineMessage('تعذر فتح الجدول الدراسي؛ بقيت في صفحتك الحالية.');}
 finally{timetableOpening=false;}
}
function markTimetableReady(source){if(timetablePanel?.frame.contentWindow!==source)return false;timetablePanel.dialog.classList.add('hani-timetable-ready');return true;}
function returnTimetable(view,source){
 const panel=timetablePanel;if(!panel||panel.frame.contentWindow!==source||!['home','favorites','settings','back'].includes(view))return false;
 if(timetableReturning)return true;timetableReturning=true;
 (async()=>{try{
  // The retained native document was authorized when opened. Before revealing it,
  // recheck the same account and the owner grant; never trust a frame or stale hint.
  await currentOwner(panel.actor);if(timetablePanel!==panel)return;
  if(view==='back'){panel.dialog.close();return;}
  if(!window.schoolLocalViewOpen?.(view))throw Error('local destination unavailable');
 }catch(e){if(sessionRejected(e)){location.replace('/hani-portal.html');return;}
  try{const status=source.document.querySelector('#persistStatus');if(status)status.textContent='تعذر تأكيد الجلسة؛ بقيت في الجدول الدراسي. حاول مجددًا عند الاتصال.';else offlineMessage('تعذر تأكيد الجلسة؛ بقيت في الجدول الدراسي.')}catch{offlineMessage('تعذر تأكيد الجلسة؛ بقيت في الجدول الدراسي.')}
 }finally{timetableReturning=false;}})();return true;
}

async function ownerDestination(view){
 const [who,access]=await Promise.all([actorRequest('me'),actorRequest('project-owner/access').catch(()=>null)]);if(!who||!who.id||!who.school||!who.role)throw Error('session');
 if(who.role==='manager'){
  if(!access)throw Error('session');const again=await actorRequest('me');
  if(again.id!==who.id||again.school!==who.school||again.role!==who.role)throw Error('session changed');
  if(access.allowed===true&&access.nativeV5===true)return '/api/signing/v5-original/index.html'+(view==='home'?'':'?nav='+view);
 }
 return '/hani-portal.html'+(view==='home'?'':'#'+view);
}
function portalSection(view){const box=doc.querySelector('#home:not([hidden])');if(!box)return false;if(view==='home'){box.scrollIntoView({block:'start'});return true;}const target=view==='favorites'?doc.querySelector('#favoriteControls')?.closest('details'):doc.querySelector('#passwordControls:not([hidden])')||doc.querySelector('#supervisorControls:not([hidden])')||box.querySelector('.home-header');if(!target)return false;if(target.tagName==='DETAILS')target.open=true;target.scrollIntoView({block:'start'});return true;}
async function destination(view){
 if(navigating)return;
 const legacy=doc.querySelector('#v5-signing-back:not([hidden])');if(view==='home'&&legacy){legacy.click();return;}
 if(raw.test(location.pathname)&&window.schoolLocalViewOpen?.(view))return;
 try{if(window.parent!==window&&window.parent.location.origin===location.origin){if(window.parent.HaniViewGuard?.returnTimetable(view,window))return;if(window.parent.schoolLocalViewOpen?.(view))return;}}catch{}
 if(offline()){if(portalPath(location.pathname)&&portalSection(view))return;offlineMessage('هذه الصفحة تحتاج اتصالًا بالخادم؛ بقيت في مكانك.');return;}
 navigating=true;try{const next=await ownerDestination(view);if(portalPath(location.pathname)&&next.startsWith('/hani-portal.html')&&portalSection(view))return;remember();location.assign(next)}
 catch{window.dispatchEvent(new CustomEvent('hani-navigation-unavailable'));window.alert('تعذر تأكيد جلسة سجلاتي. تحقق من اتصالك ثم حاول مرة أخرى. لم تُغلق أعمالك الحالية.')}finally{navigating=false}
}
function suppressDuplicateLinks(){if(!authenticated)return;
 if(raw.test(location.pathname))for(const b of doc.querySelectorAll('#app button')){if(b.closest('dialog')||b===backButton||strip?.contains(b))continue;const t=b.textContent.trim();if(b.dataset.go==='home'){b.setAttribute('data-hani-duplicate-return','');continue;}if(b.hasAttribute('data-back')||/^(?:[‹↩›]\s*)?رجوع(?:\s*[‹↩›])?$/.test(t)){b.setAttribute('data-hani-duplicate-page','');}}
 const legacy=doc.querySelector('#v5-signing-back');if(legacy)legacy.setAttribute('data-hani-duplicate-return','');
 for(const a of doc.querySelectorAll('a[href]')){if(strip?.contains(a)||a.closest('dialog'))continue;let u;try{u=new URL(a.href,location.href)}catch{continue}const label=a.textContent.trim();if(u.origin===location.origin&&(portalPath(u.pathname)||raw.test(u.pathname))&&(/^(?:رجوع إلى سجلاتي|العودة (?:إلى البوابة(?: الرئيسية)?|للبوابة|لمساحة العمل)|سجلاتي المدرسية)$/.test(label)||a.id==='backRaw')){if(!a.hasAttribute('data-hani-duplicate-return'))a.setAttribute('data-hani-duplicate-return','');}}}
function setAuthenticated(value){if(value)try{if(window.parent!==window&&window.parent.location.origin===location.origin)window.parent.HaniViewGuard?.markTimetableReady(window)}catch{}if(authenticated!==value)authenticated=value;if(strip){if(strip.hidden===value)strip.hidden=!value;if(doc.body.classList.contains('hani-view-active')!==value)doc.body.classList.toggle('hani-view-active',value);}if(backButton&&!raw.test(location.pathname)){if(backButton.hidden===value)backButton.hidden=!value;}}
async function checkAuth(){if(checking||raw.test(location.pathname)||excluded.has(location.pathname))return;checking=true;try{const who=await actorRequest('me');setAuthenticated(!!who.id&&!!who.role&&(!portalPath(location.pathname)||!!doc.querySelector('#home:not([hidden])')))}catch{setAuthenticated(false)}finally{checking=false;refresh()}}
function refresh(){
 if(portalPath(location.pathname)){const ready=!!doc.querySelector('#home:not([hidden])');if(!ready){setAuthenticated(false);portalRequested=false;}else if(!portalRequested){portalRequested=true;void checkAuth();}if(ready&&authenticated&&['#favorites','#settings'].includes(location.hash)&&!strip?.dataset.sectionOpened){strip.dataset.sectionOpened='1';requestAnimationFrame(()=>portalSection(location.hash.slice(1)));}}
 if(backButton&&!raw.test(location.pathname)){let embedded=false;try{embedded=window.parent!==window&&window.parent.location.origin===location.origin&&!!window.parent.HaniViewGuard}catch{}backButton.disabled=!active.length&&!embedded&&!staffBackTarget()&&!trail().some(p=>p!==safe(location.href));}
 if(raw.test(location.pathname)){const daily=doc.querySelector('#app>[data-pilot494]'),badge=doc.querySelector('#portalBadge47');if(daily&&badge&&badge.parentElement!==daily)daily.append(badge);}
 suppressDuplicateLinks();
}
function nav(){
 if(excluded.has(location.pathname))return;
 const isRaw=raw.test(location.pathname);
 strip=isRaw?doc.querySelector('body>.nav'):doc.createElement('nav');if(!strip)return;
 strip.classList.add('hani-view-controls','hani-bottom-nav');strip.setAttribute('aria-label','التنقل في سجلاتي');strip.replaceChildren();
 for(const [view,label,icon] of [['home','الرئيسية','⌂'],['favorites','المفضلة','★'],['settings','الإعدادات','⚙']]){const b=doc.createElement('button');b.type='button';b.dataset.haniDestination=view;b.setAttribute('aria-label',label);const symbol=doc.createElement('span');symbol.setAttribute('aria-hidden','true');symbol.textContent=icon;const title=doc.createElement('span');title.textContent=label;b.append(symbol,title);b.addEventListener('click',()=>void destination(view));strip.append(b);}
 if(!isRaw){doc.body.append(strip);backButton=makeBack();backButton.className='hani-floating-back';backButton.addEventListener('click',back);doc.body.append(backButton);setAuthenticated(false);void checkAuth();}
 else{doc.body.classList.add('hani-hosted-raw');backButton=doc.querySelector('#back');backButton?.classList.add('hani-floating-back');setAuthenticated(true);}
}
function movement(start,dx,dy){const top=active.at(-1);if(!top)return true;if(!(start instanceof Element)||!top.contains(start))return false;const vertical=Math.abs(dy)>=Math.abs(dx),delta=vertical?dy:dx;for(let p=start;p&&top.contains(p);p=p.parentElement){const css=getComputedStyle(p);if(/auto|scroll/.test(vertical?css.overflowY:css.overflowX)){const position=vertical?p.scrollTop:Math.abs(p.scrollLeft),range=vertical?p.scrollHeight-p.clientHeight:p.scrollWidth-p.clientWidth;const rtl=!vertical&&css.direction==='rtl';if(range>1&&((rtl?-delta:delta)<0?position>1:position<range-1))return true;}if(p===top)break;}return !delta;}
function setupNetworkNotice(){
 if(doc.getElementById('hani-network-notice'))return;
 const css=doc.createElement('style');css.id='hani-network-style';css.textContent=`@media screen{#hani-network-notice[hidden]{display:none!important}#hani-network-notice{position:sticky;top:0;z-index:125;display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:8px;background:#a1192e;color:white;padding:9px 58px 9px 18px;text-align:center;font:700 15px/1.5 system-ui,sans-serif;direction:rtl;box-shadow:0 3px 8px #861a3340}#hani-network-notice[data-kind=queue]{background:#8b5700;box-shadow:none}#hani-network-notice button{background:#fff;color:#9f1239;border-radius:7px;padding:4px 12px;font:inherit;text-decoration:none;white-space:nowrap}html[data-hani-network="offline"] body{background:#fff1f2!important;color:#521223!important}html[data-hani-network="offline"] body>header,html[data-hani-network="offline"] .hani-bottom-nav{background:#a1192e!important;color:#fff!important;border-color:#e27b88!important}html[data-hani-network="offline"] .hani-bottom-nav button{color:#fff!important}html[data-hani-network="offline"] .hani-floating-back{background:#a1192e!important;top:calc(52px + env(safe-area-inset-top,0px))!important}html[data-hani-network="offline"] #app,html[data-hani-network="offline"] main{border-color:#e27b88!important}html[data-hani-network="offline"] button.primary{background:#a1192e!important;color:#fff!important}}@media print{#hani-network-notice{display:none!important}}`;doc.head.append(css);
 const bar=doc.createElement('aside');bar.id='hani-network-notice';bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');bar.hidden=true;
 const msg=doc.createElement('span'),link=doc.createElement('button');link.type='button';link.textContent='فتح الطابور في هذه الصفحة';link.onclick=()=>void openOffline();bar.append(msg,link);doc.body.prepend(bar);
 let generation=0,loadingQueue=null,offlineNow=false,count=null;
 async function resumePrepared(){try{if(localStorage.getItem('hani-offline-device-prepared-v1')!=='1'||location.pathname==='/hani-offline.html')return;if(!window.HaniOfflinePrepare){loadingQueue??=new Promise((resolve,reject)=>{const script=doc.createElement('script');script.src='/hani-offline-queue.js';script.onload=resolve;script.onerror=reject;doc.head.append(script)}).catch(()=>{loadingQueue=null});await loadingQueue;}await window.HaniOfflinePrepare?.resume();}catch{}}
 function paint(off){const wasOffline=offlineNow;offlineNow=off;doc.documentElement.dataset.haniNetwork=off?'offline':'online';const outstanding=count?(count.pending+count.needsReview):0;bar.hidden=!off&&!outstanding;bar.dataset.kind=off?'offline':'queue';msg.textContent=off?'🔴 بدون إنترنت — الأعمال المدعومة تُحفظ في الطابور حتى تأكيد الخادم'+(count?' | بانتظار الإرسال: '+count.pending:''):'متصل — بانتظار الإرسال: '+(count?.pending||0)+' | تحتاج مراجعة: '+(count?.needsReview||0);if(wasOffline&&!off)window.dispatchEvent(new Event('hani-network-restored'));}
 async function check(){const g=++generation;if(!navigator.onLine){paint(true);return;}try{const r=await fetch('/healthz',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000)});if(g!==generation)return;const offline=r.status===503&&r.headers.get('X-Hani-Maintenance')==='1';paint(offline);if(!offline)void resumePrepared();}catch{if(g===generation)paint(true)}}
 window.addEventListener('hani-offline-queue-summary',e=>{if(Number.isSafeInteger(e.detail?.pending)&&Number.isSafeInteger(e.detail?.needsReview)){count=e.detail;paint(offlineNow);}});
 window.addEventListener('offline',()=>{generation++;paint(true)});window.addEventListener('online',()=>void check());window.addEventListener('focus',()=>void check());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void check()});paint(!navigator.onLine);void check();
}
function start(){const ref=safe(doc.referrer),here=safe(location.href);let cameBack=false;try{cameBack=sessionStorage.getItem(skipKey)===here;sessionStorage.removeItem(skipKey)}catch{}if(!cameBack&&ref&&here&&ref!==here&&!trail().length&&!portalPath(new URL(ref,location.href).pathname))write([ref]);const css=doc.createElement('style');css.textContent=':root{--hani-bottom-nav-height:calc(52px + env(safe-area-inset-bottom,0px))}body.hani-view-active:not(.hani-hosted-raw){padding-bottom:var(--hani-bottom-nav-height)!important}.hani-bottom-nav[hidden],.hani-floating-back[hidden],body.hani-view-active [data-hani-duplicate-return],body.hani-view-active [data-hani-duplicate-page],body.hani-view-active .back35,body.hani-view-active [data-hani-duplicate-modal]{display:none!important}.hani-bottom-nav{position:fixed!important;inset:auto 0 0!important;z-index:120!important;display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:4px!important;box-sizing:border-box;height:var(--hani-bottom-nav-height)!important;padding:4px max(8px,env(safe-area-inset-right)) calc(4px + env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left))!important;background:#f5fbf7!important;border-top:1px solid #b7d3c4!important;border-bottom:0!important;box-shadow:0 -3px 14px #18353218;direction:rtl!important}.hani-bottom-nav button{display:grid!important;justify-items:center!important;align-content:center!important;gap:0!important;min-height:44px!important;font:inherit;font-size:13px!important;line-height:1.25!important;padding:2px 4px!important;color:#175f40!important;background:transparent!important;border:0!important;border-radius:10px!important}.hani-bottom-nav button span:first-child{font-size:19px!important;line-height:1!important}.hani-bottom-nav button:active{background:#dcece0!important}.hani-floating-back,.hani-modal-back{display:grid!important;place-items:center;box-sizing:border-box;width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important;padding:0!important;font:700 32px/1 system-ui,sans-serif!important;color:#fff!important;background:#175f40!important;border:0!important;border-radius:50%!important;direction:ltr;box-shadow:0 2px 9px #18353233}.hani-floating-back{position:fixed!important;top:max(8px,env(safe-area-inset-top))!important;left:max(8px,env(safe-area-inset-left))!important;right:auto!important;z-index:121!important}.hani-floating-back:disabled{opacity:.45;pointer-events:none!important;visibility:hidden}.hani-modal-back{position:sticky;top:0;left:0;margin:0 auto 4px 0;z-index:4}.hani-hosted-raw body>header,.hani-hosted-raw>header{padding-inline-end:58px}.hani-hosted-raw>header button[data-go=settings]{display:none!important}.hani-hosted-raw #app>[data-pilot494]:has(#portalBadge47){display:flex!important;flex-wrap:wrap;gap:8px;align-items:center}.hani-hosted-raw #app>[data-pilot494]>button{flex:1 1 235px}.hani-hosted-raw #app #portalBadge47{position:static!important;width:auto!important;margin:0!important;box-shadow:none!important}#hani-inline-offline .hani-modal-back{position:static!important}dialog[open],[data-hani-modal][aria-modal=true]{overscroll-behavior:contain}@media print{.hani-view-controls,.hani-floating-back,.hani-modal-back{display:none!important}}';doc.head.append(css);const timetableCss=doc.createElement('style');timetableCss.textContent='#hani-timetable-panel[open]{position:fixed!important;inset:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;overflow:hidden!important;background:#f3f6f5!important}#hani-timetable-panel::backdrop{background:#f3f6f5}#hani-timetable-panel>iframe{display:block;width:100%;height:100%;border:0}#hani-timetable-panel>.hani-modal-back{position:absolute!important;top:8px!important;left:8px!important;margin:0!important;z-index:6!important}#hani-timetable-panel.hani-timetable-ready>.hani-modal-back{display:none!important}';doc.head.append(timetableCss);nav();setupNetworkNotice();
 new MutationObserver(schedule).observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','style','class','aria-modal']});doc.addEventListener('close',schedule,true);doc.addEventListener('cancel',schedule,true);window.addEventListener('pageshow',schedule);
 doc.addEventListener('click',e=>{if(!offline()||!(e.target instanceof Element)||e.defaultPrevented)return;const a=e.target.closest('a[href]');if(!a||a.hasAttribute('download')||(a.target&&a.target!=='_self'))return;const u=new URL(a.href,location.href);if(u.origin!==location.origin||u.hash&&u.pathname===location.pathname||!known(u.pathname)&&!offlineRoutes.has(u.pathname))return;e.preventDefault();e.stopImmediatePropagation();navigate(u.href);},true);
 doc.addEventListener('click',e=>{if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||!(e.target instanceof Element))return;const a=e.target.closest('a[href]');if(!a||a.hasAttribute('download')||(a.target&&a.target!=='_self'))return;const target=safe(a.href),here=safe(location.href);if(!target||!here||target===here||!authPortal(new URL(here,location.href)))return;const xs=trail();if(xs.at(-1)!==here)xs.push(here);write(xs);},false);
 doc.addEventListener('wheel',e=>{if(e.cancelable&&!movement(e.target,e.deltaX,e.deltaY))e.preventDefault()},{capture:true,passive:false});
 doc.addEventListener('touchstart',e=>{touch=e.touches.length===1?[e.touches[0].clientX,e.touches[0].clientY]:null;},{capture:true,passive:true});
 doc.addEventListener('touchmove',e=>{const current=e.touches[0],last=touch;touch=current?[current.clientX,current.clientY]:null;if(e.cancelable&&active.length&&(!active.at(-1).contains(e.target)||last&&current&&!movement(e.target,last[0]-current.clientX,last[1]-current.clientY)))e.preventDefault()},{capture:true,passive:false});sync();
}
function remember(){const here=safe(location.href);if(!here||!authPortal(new URL(here,location.href)))return;const xs=trail();if(xs.at(-1)!==here)xs.push(here);write(xs)}
window.HaniViewGuard=Object.freeze({back,sync,remember,navigate,openOffline,returnTimetable,markTimetableReady,closeModal:()=>{sync();return closeTop()}});if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
