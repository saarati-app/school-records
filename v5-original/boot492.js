// Raw HTML is served byte-for-byte. Only its legacy offline bootstrap is replaced in hosted execution.
function hostedV5BootText(text,pathname){
 if(!pathname.startsWith('/api/signing/v5-original/')&&!pathname.startsWith('/api/signing/v5/'))return text;
 const start=text.indexOf('let ready19=false,'),end=text.indexOf('// Web 5.0.0.0 — independent semester scheduling;',start);
 if(start<0)return text;if(end<0)throw Error('Unknown raw V5 offline block');
 const replacement=`function status19(){const el=document.getElementById('offlineText19');if(el)el.textContent=navigator.onLine?'متصل — جهّز نسخة اليوم للعمل عند انقطاع الإنترنت.':'غير متصل — افتح مساحة العمل المحفوظة لإرسالها لاحقًا.';}
window.addEventListener('online',status19);window.addEventListener('offline',status19);
const offlineButton19=document.getElementById('offlinePrepare19');if(offlineButton19){offlineButton19.textContent='تجهيز العمل دون إنترنت';offlineButton19.onclick=async()=>{if(!navigator.onLine){location.href='/hani-offline.html';return;}if(offlineButton19.disabled)return;offlineButton19.disabled=true;try{if(!window.HaniOfflinePrepare)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/hani-offline-queue.js';script.onload=resolve;script.onerror=()=>reject(Error('تعذر تحميل تجهيز العمل دون إنترنت'));document.head.append(script)});await window.HaniOfflinePrepare.show(offlineButton19)}catch(e){const el=document.getElementById('offlineText19');if(el)el.textContent=e.message;}finally{offlineButton19.disabled=false;}};}
status19();if('serviceWorker'in navigator&&window.isSecureContext&&navigator.onLine){navigator.serviceWorker.getRegistrations().then(async registrations=>{for(const r of registrations){const script=r.active?.scriptURL||r.waiting?.scriptURL||r.installing?.scriptURL;if(!script)continue;const u=new URL(script,location.origin);if(u.origin===location.origin&&['/api/signing/v5-original/sw.js','/api/signing/v5/sw.js'].includes(u.pathname))await r.unregister()}const existing=window.HaniRootWorkerRegistration;if(existing)return existing;const p=navigator.serviceWorker.register('/hani-push-worker.js?offline=6',{scope:'/',updateViaCache:'none'});window.HaniRootWorkerRegistration=p;p.finally(()=>{if(window.HaniRootWorkerRegistration===p)delete window.HaniRootWorkerRegistration}).catch(()=>{});return p}).catch(()=>{})}
`;
 return text.slice(0,start)+replacement+text.slice(end);
}
if(typeof module==='object'&&module.exports){module.exports={hostedV5BootText}}else (async()=>{
let cover=document.createElement('div');cover.style.cssText='position:fixed;inset:0;z-index:99999;background:#f3f7f6;color:#115b55;display:grid;place-items:center;text-align:center;padding:20px';cover.textContent='سجلاتي — جارٍ فتح التخزين والتحقق من البيانات…';document.body.append(cover);
let bootError=null;const watch=e=>{bootError=e.error||Error(e.message||'خطأ في بدء البرنامج')};window.addEventListener('error',watch);
try{
 // Fetch independent, authenticated code resources concurrently on the hosted path.
 // Preload does not execute scripts, persist private state, or remove the storage gate.
 // The replay below remains strictly ordered for the original V5 dependencies.
 if(/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname)){
  const resources=[...document.querySelectorAll('script[data-school-boot][data-src]')].map(el=>el.dataset.src).concat(['raw-central-sync-model.js','raw-central-sync.js']);
  for(const href of new Set(resources)){const link=document.createElement('link');link.rel='preload';link.as='script';link.href=href;document.head.append(link)}
 }
 await window.schoolStorage492.start();
 const ctx=window.SchoolFoundation.context(await window.schoolStorage492.foundationScope());
 window.schoolDataContext=ctx;
 window.schoolDataRepository=window.SchoolFoundation.repository(window.schoolStorage492,ctx);
 for(let old of document.querySelectorAll('script[data-school-boot]')){
  let s=document.createElement('script');if(old.dataset.src){await new Promise((res,rej)=>{s.src=old.dataset.src;s.onload=res;s.onerror=()=>rej(Error('تعذر تحميل '+old.dataset.src));document.head.append(s)})}else{s.text=hostedV5BootText(old.textContent,location.pathname);document.head.append(s)}
  if(bootError)throw bootError;
 }
 if(!window.schoolStorage492.state.revision){if(!(await save()))throw Error('تعذر حفظ البيانات الابتدائية')}
 if(/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname)){
  try{for(const file of ['raw-central-sync-model.js','raw-central-sync.js'])await new Promise((res,rej)=>{const el=document.createElement('script');el.src=file;el.onload=res;el.onerror=()=>rej(Error('تعذر تشغيل المزامنة المركزية'));document.head.append(el)});void window.HaniRawCentralSync?.start()}catch{}
 }

 cover.remove();
 // Optional blank-template previews; never delay the storage gate or raw startup.
 if(/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname)){
  try{const preview=document.createElement('script');preview.src='template-preview.js';document.head.append(preview)}catch{}
 }
}catch(e){cover.remove();window.schoolStorage492?.fail(e);if(!window.schoolStorage492){alert('تعذر بدء التخزين. لا تمسح بيانات Safari.')}}finally{window.removeEventListener('error',watch)}
})();
