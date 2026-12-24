// Raw manager path also works when an older prepared shell lacks the new head script.
if(typeof window!=='undefined'&&/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname)&&!window.HaniRoleSession){try{sessionStorage.setItem('hani-tab-role-v1','manager')}catch{}window.HaniRoleSession={role:'manager'};const nativeRoleFetch=window.fetch.bind(window);window.fetch=(input,init={})=>{try{const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);if(url.origin===location.origin&&url.pathname.startsWith('/api/signing/')){const headers=new Headers(init.headers||(input instanceof Request?input.headers:undefined));headers.set('X-Hani-Role','manager');return nativeRoleFetch(input,{...init,headers})}}catch{}return nativeRoleFetch(input,init)}}
// Raw HTML is served byte-for-byte. Only its legacy offline bootstrap is replaced in hosted execution.
function hostedV5BootText(text,pathname){
 if(!pathname.startsWith('/api/signing/v5-original/')&&!pathname.startsWith('/api/signing/v5/'))return text;
 const start=text.indexOf('let ready19=false,'),end=text.indexOf('// Web 5.0.0.0 — independent semester scheduling;',start);
 if(start<0)return text;if(end<0)throw Error('Unknown raw V5 offline block');
 const replacement=`function status19(){const el=document.getElementById('offlineText19');if(el)el.textContent=navigator.onLine?'متصل — جهّز نسخة اليوم للعمل عند انقطاع الإنترنت.':'غير متصل — افتح مساحة العمل المحفوظة لإرسالها لاحقًا.';}
window.addEventListener('online',status19);window.addEventListener('offline',status19);
const offlineButton19=document.getElementById('offlinePrepare19');if(offlineButton19){offlineButton19.textContent='تجهيز العمل دون إنترنت';offlineButton19.onclick=async()=>{if(offlineButton19.disabled)return;offlineButton19.disabled=true;try{if(!window.HaniOfflinePrepare)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/hani-offline-queue.js';script.onload=resolve;script.onerror=()=>reject(Error('تعذر تحميل تجهيز العمل دون إنترنت'));document.head.append(script)});await window.HaniOfflinePrepare.show(offlineButton19)}catch(e){const el=document.getElementById('offlineText19');if(el)el.textContent=e.message;offlineButton19.dataset.offlineFailure='true';}finally{offlineButton19.disabled=false;}};}
status19();if('serviceWorker'in navigator&&window.isSecureContext&&navigator.onLine){navigator.serviceWorker.getRegistrations().then(async registrations=>{for(const r of registrations){const script=r.active?.scriptURL||r.waiting?.scriptURL||r.installing?.scriptURL;if(!script)continue;const u=new URL(script,location.origin);if(u.origin===location.origin&&['/api/signing/v5-original/sw.js','/api/signing/v5/sw.js'].includes(u.pathname))await r.unregister()}const existing=window.HaniRootWorkerRegistration;if(existing)return existing;const p=navigator.serviceWorker.register('/hani-push-worker.js?offline=11',{scope:'/',updateViaCache:'none'});window.HaniRootWorkerRegistration=p;p.finally(()=>{if(window.HaniRootWorkerRegistration===p)delete window.HaniRootWorkerRegistration}).catch(()=>{});return p}).catch(()=>{})}
`;
 return text.slice(0,start)+replacement+text.slice(end);
}
if(typeof module==='object'&&module.exports){module.exports={hostedV5BootText}}else (async()=>{
const hosted=/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname);
if(hosted&&window.__haniReleaseBootFailure)return;
const cover=document.createElement('div');cover.id='hani-boot-cover';cover.setAttribute('role','status');cover.setAttribute('aria-live','polite');cover.style.cssText='position:fixed;inset:0;z-index:2147483646;background:#f3f7f6;color:#115b55;display:flex;flex-direction:column;gap:14px;justify-content:center;align-items:center;padding:24px;text-align:center;direction:rtl';document.body.append(cover);
function bootNotice(text,state='loading'){cover.dataset.haniBootState=state;cover.replaceChildren(document.createTextNode(text))}
bootNotice('منظومتي المدرسية — جارٍ فتح التخزين والتحقق من البيانات…');
let bootError=null,storageVerified=false;const watch=e=>{bootError=e.error||Error(e.message||'خطأ في بدء البرنامج')};window.addEventListener('error',watch);
const exactRelease=document.getElementById('haniPublishedRelease')?.dataset.release,releaseBound=hosted&&/^[a-f0-9]{40}$/.test(exactRelease||'')&&document.querySelector('meta[name="hani-release-bound"]')?.content===exactRelease;
const loaded=new Set(),pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));let retrySerial=0;const retryEpoch=globalThis.crypto?.randomUUID?.()||String(Date.now());
function assetURL(path){
 const u=new URL(path,location.href);
 if(hosted){const root=new URL('./',location.href);
  if(u.origin!==root.origin||!u.pathname.startsWith(root.pathname)||!/^[a-zA-Z0-9_.-]+\.js$/.test(u.pathname.slice(root.pathname.length))||u.hash)throw Error('مسار ملف تشغيل غير صالح');
 }
 if(releaseBound)u.searchParams.set('_hani_release',exactRelease);
 return u.href;
}
function removePreload(url){for(const link of document.querySelectorAll('link[rel=preload][as=script]'))if(link.href===url)link.remove()}
function loadOnce(url,retry=false){
 if(loaded.has(url))return Promise.resolve();
 // WebKit/Edge may negatively cache a failed preload. Retry only the exact
 // approved filename on the same origin, with the original version query
 // unchanged and a fresh request nonce; the execution key remains canonical.
 const request=new URL(url);if(hosted&&retry)request.searchParams.set('_hani_boot_retry',retryEpoch+'-'+(++retrySerial));
 return new Promise((resolve,reject)=>{const s=document.createElement('script');s.async=false;s.src=request.href;
  s.onload=()=>{s.onload=s.onerror=null;loaded.add(url);resolve()};
  s.onerror=()=>{s.onload=s.onerror=null;s.remove();removePreload(url);reject(Object.assign(Error('تعذر تحميل '+new URL(url).pathname.split('/').pop()),{bootAsset:true}))};
  document.head.append(s);
 });
}
function waitForConnection(path,first){
 bootNotice('تعذر تحميل ملف تشغيل منظومتي المدرسية مؤقتاً. بيانات الجهاز لم تُحذف؛ ستتم إعادة المحاولة عند عودة الاتصال.','waiting');
 const b=document.createElement('button');b.type='button';b.textContent='إعادة المحاولة';cover.append(b);
 return new Promise(resolve=>{let timer=null,done=false;
  const wake=()=>{if(done||!navigator.onLine)return;done=true;clearTimeout(timer);window.removeEventListener('online',wake);window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',visible);b.onclick=null;bootNotice('جارٍ استكمال فتح منظومتي المدرسية…');resolve()};
  const visible=()=>{if(!document.hidden)wake()};
  window.addEventListener('online',wake);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',visible);b.onclick=wake;
  // One extra automatic maintenance recovery, then only reconnect/focus or the
  // explicit retry button. No reload, cache purge or duplicate executed code.
  if(first&&navigator.onLine)timer=setTimeout(wake,10000);
 });
}
async function checkBootAuthorization(){
 if(!navigator.onLine)return;
 let r;try{r=await fetch('/api/signing/me',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)})}catch{return}
 if(r.status===401)throw Object.assign(Error('انتهت جلسة الدخول إلى منظومتي المدرسية.'),{bootAuth:true});
 if(r.status===403)throw Object.assign(Error('الحساب الحالي غير مخول بفتح منظومتي المدرسية.'),{bootAuth:true});
 if(!r.ok)return;
 let actor;try{actor=await r.json()}catch{return}
 if(actor?.role!=='manager')throw Object.assign(Error('الحساب الحالي غير مخول بفتح منظومتي المدرسية.'),{bootAuth:true});
 let access;try{access=await fetch('/api/signing/project-owner/access',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)})}catch{return}
 if(access.status===401||access.status===403)throw Object.assign(Error('تعذر إذن فتح منظومتي المدرسية لهذا الحساب.'),{bootAuth:true});
 if(access.ok){let grant;try{grant=await access.json()}catch{return}if(grant.allowed!==true||grant.nativeV5!==true)throw Object.assign(Error('الحساب الحالي غير مخول بفتح منظومتي المدرسية.'),{bootAuth:true})}
}
async function releaseChanged(){if(!releaseBound||!navigator.onLine)return false;try{const r=await fetch(new URL('release.json',location.href),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3500)});if(!r.ok)return false;const x=await r.json();return /^[a-f0-9]{40}$/.test(x.sha||'')&&x.sha!==exactRelease}catch{return false}}
async function loadBootAsset(path,required=true){
 const url=assetURL(path);let rounds=0;
 for(;;){for(let n=0;n<(hosted?3:1);n++){
   try{await loadOnce(url,n>0||rounds>0);return}catch(e){
    if(!e.bootAsset||bootError||!hosted)throw bootError||e;
    if(await releaseChanged())throw Object.assign(Error('تم نشر إصدار جديد؛ أعد فتح منظومتي المدرسية. لم تُحذف بيانات الجهاز.'),{releaseMismatch:true});
    if(n<2)await pause(n===0?350:900);
    else if(!required)throw e;
   }
  }
  if(bootError)throw bootError;
  if(hosted)await checkBootAuthorization();await waitForConnection(path,rounds++===0);if(bootError)throw bootError;
 }
}
// Optional central scripts recover independently once the local V5 shell is safe.
// Failure here never faults verified storage or prevents local work.
function startCentral(){
 let running=false,done=false,index=0,timer=null;const files=['raw-central-sync-model.js','raw-central-sync.js'];
 const pending=document.createElement('p');pending.id='hani-central-sync-pending';pending.setAttribute('role','status');pending.style.cssText='color:#9a3030;background:#fff0f0;padding:6px 14px;margin:0;font:13px system-ui';
 function label(){pending.textContent=window.schoolStorage492?.state.revision?'المزامنة غير متاحة مؤقتاً — آخر نسخة محفوظة على الجهاز':'المزامنة غير متاحة مؤقتاً';}
 async function boot(){if(running||done||window.schoolStorage492?.failed)return;clearTimeout(timer);running=true;
  try{while(index<files.length){await loadBootAsset(files[index],false);index++}
   if(!window.HaniRawCentralSync?.start)throw Error('لم تبدأ وحدة المزامنة');
   done=true;pending.remove();window.removeEventListener('online',boot);window.removeEventListener('focus',boot);document.removeEventListener('visibilitychange',visible);void window.HaniRawCentralSync.start();
  }catch(e){label();if(e.releaseMismatch){done=true;pending.textContent='تم نشر إصدار جديد — بيانات الجهاز محفوظة. أكمل حفظ عملك ثم أعد فتح منظومتي المدرسية.';window.removeEventListener('online',boot);window.removeEventListener('focus',boot);document.removeEventListener('visibilitychange',visible)}if(!pending.isConnected)document.body.prepend(pending);if(!e.releaseMismatch&&navigator.onLine&&index<files.length)timer=setTimeout(boot,8000)}finally{running=false}}
 const visible=()=>{if(!document.hidden)void boot()};window.addEventListener('online',boot);window.addEventListener('focus',boot);document.addEventListener('visibilitychange',visible);void boot();
}
function startPreviews(){let running=false,done=false,timer=null;const visible=()=>{if(!document.hidden)void retry()};async function retry(){if(running||done||window.schoolStorage492?.failed)return;clearTimeout(timer);running=true;try{await loadBootAsset('template-preview.js',false);done=true;window.removeEventListener('online',retry);window.removeEventListener('focus',retry);document.removeEventListener('visibilitychange',visible)}catch(e){if(e.releaseMismatch){done=true;window.removeEventListener('online',retry);window.removeEventListener('focus',retry);document.removeEventListener('visibilitychange',visible);if(typeof toast==='function')toast('تم نشر إصدار جديد — أعد فتح منظومتي المدرسية بعد حفظ عملك.')}else if(navigator.onLine)timer=setTimeout(retry,8000)}finally{running=false}}window.addEventListener('online',retry);window.addEventListener('focus',retry);document.addEventListener('visibilitychange',visible);void retry()}
try{
 // Fetch independent, authenticated code resources concurrently on the hosted path.
 // Ordered script execution uses the same exact URL and never reexecutes a loaded file.
 if(hosted){
  const resources=[...document.querySelectorAll('script[data-school-boot][data-src]')].map(el=>el.dataset.src).concat(['raw-central-sync-model.js','raw-central-sync.js']);
  for(const href of new Set(resources)){const link=document.createElement('link');link.rel='preload';link.as='script';link.href=assetURL(href);document.head.append(link)}
 }
 await window.schoolStorage492.start();
 const ctx=window.SchoolFoundation.context(await window.schoolStorage492.foundationScope());
 window.schoolDataContext=ctx;
 window.schoolDataRepository=window.SchoolFoundation.repository(window.schoolStorage492,ctx);storageVerified=true;
 for(let old of document.querySelectorAll('script[data-school-boot]')){
  if(old.dataset.src){await loadBootAsset(old.dataset.src)}else{let s=document.createElement('script');s.text=hostedV5BootText(old.textContent,location.pathname);document.head.append(s)}
  if(bootError)throw bootError;
 }
 if(!window.schoolStorage492.state.revision){if(!(await save())){const e=Error('تعذر حفظ البيانات الابتدائية');window.schoolStorage492.fail(e);throw e}}
 cover.remove();
 if(hosted){startCentral();
  // Optional blank-template previews; never delay the storage gate or raw startup.
  startPreviews();
 }
}catch(e){
 if(!storageVerified||window.schoolStorage492?.failed||!hosted){cover.remove();window.schoolStorage492?.fail(e);if(!window.schoolStorage492){alert('تعذر بدء التخزين. لا تمسح بيانات Safari.')}}
 else{
  // Executed-code failures are not storage corruption. Fail closed behind the
  // boot cover; preserve the last verified snapshot and allow a safe reload.
  bootNotice((e.bootAuth||e.releaseMismatch?e.message+' ': 'تعذر تشغيل واجهة منظومتي المدرسية. ')+(window.schoolStorage492?.state.revision?'آخر نسخة مؤكدة محفوظة على الجهاز. ':'')+'لم يتم حذف البيانات.','error');
  const reload=document.createElement('button');reload.type='button';reload.textContent='إعادة فتح منظومتي المدرسية';reload.onclick=()=>location.reload();cover.append(reload);
  if(window.schoolStorage492?.state.revision){const backup=document.createElement('button');backup.type='button';backup.textContent='تنزيل آخر نسخة مؤكدة';backup.onclick=()=>window.schoolStorage492.exportCommitted();cover.append(backup)}
 }
}finally{window.removeEventListener('error',watch)}
})();
