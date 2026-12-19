(async()=>{
let cover=document.createElement('div');cover.style.cssText='position:fixed;inset:0;z-index:99999;background:#f3f7f6;color:#115b55;display:grid;place-items:center;text-align:center;padding:20px';cover.textContent='سجلاتي — جارٍ فتح التخزين والتحقق من البيانات…';document.body.append(cover);
let bootError=null;const watch=e=>{bootError=e.error||Error(e.message||'خطأ في بدء البرنامج')};window.addEventListener('error',watch);
try{
 await window.schoolStorage492.start();
 const ctx=window.SchoolFoundation.context(await window.schoolStorage492.foundationScope());
 window.schoolDataContext=ctx;
 window.schoolDataRepository=window.SchoolFoundation.repository(window.schoolStorage492,ctx);
 for(let old of document.querySelectorAll('script[data-school-boot]')){
  let s=document.createElement('script');if(old.dataset.src){await new Promise((res,rej)=>{s.src=old.dataset.src;s.onload=res;s.onerror=()=>rej(Error('تعذر تحميل '+old.dataset.src));document.head.append(s)})}else{s.text=old.textContent;document.head.append(s)}
  if(bootError)throw bootError;
 }
 if(!window.schoolStorage492.state.revision){if(!(await save()))throw Error('تعذر حفظ البيانات الابتدائية')}
 // Optional acceptance navigation; never blocks legacy startup or transfers session data.
 // Explicit build-time configuration. No production endpoint or credentials are embedded.
 const centralConfig=window.HANI_CENTRAL_CONFIG||Object.freeze({enabled:false,environment:'acceptance',origin:''});
 if(centralConfig.enabled===true){
  try{
   const script=document.createElement('script');
   script.src=new URL('hani-central-link.js',document.baseURI).href;
   script.onload=()=>{try{
    if(!window.HaniCentralLink?.target(centralConfig))return;
    const host=document.createElement('aside');host.id='hani-central-entry';host.hidden=true;
    host.style.cssText='margin:12px;padding:12px;text-align:center;border:1px solid #bdd8cc;border-radius:12px;background:#edf5f0';
    const app=document.getElementById('app');if(!app)return;app.before(host);
    window.HaniCentralLink.mount(document,centralConfig);
    if(typeof window.HaniCentralLink.mountModules==='function'){
     const modules=document.createElement('nav');modules.id='hani-central-modules';modules.hidden=true;modules.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin:12px';app.before(modules);window.HaniCentralLink.mountModules(document,centralConfig);
    }
   }catch{}};
   document.head.append(script);
  }catch{}
 }
 cover.remove();
}catch(e){cover.remove();window.schoolStorage492?.fail(e);if(!window.schoolStorage492){alert('تعذر بدء التخزين. لا تمسح بيانات Safari.')}}finally{window.removeEventListener('error',watch)}
})();
