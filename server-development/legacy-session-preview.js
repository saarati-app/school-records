'use strict';
(()=>{
 const bar=document.createElement('aside');bar.setAttribute('aria-label','الجلسة المركزية');bar.style.cssText='position:fixed;bottom:0;right:0;left:0;z-index:99998;background:#174c43;color:white;padding:8px;text-align:center;font:14px system-ui';
 const status=document.createElement('span'),link=document.createElement('a');link.href='/hani-portal.html';link.textContent='البوابة المركزية';link.style.cssText='color:white;margin-inline:12px;text-decoration:underline';
 const save=document.createElement('button'),download=document.createElement('button');save.textContent='حفظ نسخة تجريبية مركزية';download.textContent='تنزيل النسخة المركزية';save.hidden=download.hidden=true;save.disabled=download.disabled=true;bar.append(status,link,save,download);document.body.append(bar);
 let revision=null,busy=false,account=null,epoch=0,central=null,owned=null;
 const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
 async function request(path,options={}){return fetch('/api/signing/'+path,{credentials:'same-origin',cache:'no-store',...options})}
 async function local(){const storage=window.schoolStorage492;await storage.idle();await storage.verify();const payload=storage.readInitial();if(!payload)throw Error('لا توجد نسخة محلية مؤكدة');return payload}
 async function sameAccount(owner){const me=await request('me');return me.ok&&(await me.json()).id===owner}
 function controls(){save.disabled=busy||revision===null;download.disabled=busy||!central?.payload}
 async function refresh(){if(busy)return;const generation=++epoch;revision=null;account=null;central=null;save.hidden=download.hidden=true;controls();status.textContent='معاينة محلية — البيانات غير متزامنة';try{
 const r=await request('me');if(!r.ok)return;const a=await r.json();if(generation!==epoch)return;if(a.role!=='manager'){status.textContent='جلسة مركزية أخرى — لا يوجد ربط ببيانات المعاينة';return}
 status.textContent='جلسة المدير المركزية متصلة — المعاينة محلية فقط';const stage=await request('legacy-stage');if(!stage.ok)return;const snapshot=await stage.json();if(generation!==epoch)return;
 account=a.id;central=snapshot;save.hidden=false;download.hidden=!snapshot.payload;
 if(snapshot.revision===0||(owned?.account===a.id&&owned.revision===snapshot.revision))revision=snapshot.revision;
 else{try{if(canonical(await local())===canonical(snapshot.payload))revision=snapshot.revision}catch{}}
 if(generation!==epoch)return;if(revision===null)status.textContent='نسخة مركزية مختلفة — الحفظ محظور حتى مراجعتها';controls();
 }catch{}}
 save.onclick=async()=>{if(busy||revision===null||!account)return;const expected=revision,owner=account,generation=epoch;busy=true;controls();try{const payload=await local();if(!(await sameAccount(owner))||epoch!==generation)throw Error('تغيرت الجلسة');const result=await request('legacy-stage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:expected,payload})});if(result.status===409){revision=null;owned=null;throw Error('توجد نسخة مركزية أحدث؛ لم تستبدل البيانات')}if(!result.ok)throw Error('تعذر الحفظ المركزي؛ النسخة المحلية محفوظة');const next=await result.json();if(epoch===generation){revision=next.revision;owned={account:owner,revision};central={revision,payload};download.hidden=false;status.textContent='تم حفظ النسخة التجريبية المركزية — إصدار '+revision}}catch(e){status.textContent=e.message}finally{busy=false;controls()}};
 download.onclick=async()=>{if(busy||!account)return;const owner=account;busy=true;controls();try{if(!(await sameAccount(owner)))throw Error('تغيرت الجلسة');const r=await request('legacy-stage');if(!r.ok)throw Error('تعذر استرجاع النسخة المركزية');const snapshot=await r.json();if(!snapshot.payload||!(await sameAccount(owner)))throw Error('لا توجد نسخة متاحة');window.schoolStorage492.exportText(JSON.stringify(snapshot.payload),'School-Central-Stage-'+snapshot.revision+'.json');status.textContent='تم تجهيز النسخة المركزية للتنزيل — دون تغيير البيانات المحلية'}catch(e){status.textContent=e.message}finally{busy=false;controls()}};
 window.addEventListener('pageshow',refresh);window.addEventListener('focus',refresh);refresh();
})();
