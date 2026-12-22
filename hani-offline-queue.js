'use strict';
(()=>{
const dbName='hani-private-offline-v1',lockName=dbName+':guard',endpoint='/api/signing/attendance/period-workflow';
const enc=new TextEncoder(),dec=new TextDecoder(),aad=enc.encode(dbName),maxBytes=25*1024*1024;
const forms={mark:['date','student','version','period','status'],'mark-day':['date','student','version','status'],'mark-leave':['date','student','version','minute','recipient','reason'],'parent-reply':['date','noticeId','body','attachments','signature'],submit:['date','grade','section','period','student','version','attendanceStatus','fields','waitingNote','attachments','expectedWorkflowRevision']};
let secret=null,generation=0;
const same=(a,b)=>a&&b&&a.id===b.id&&a.school===b.school&&a.role===b.role;
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());
function locked(fn){if(!navigator.locks||!crypto.subtle||!globalThis.indexedDB)throw Error('الحفظ دون اتصال غير متاح في هذا المتصفح');return navigator.locks.request(lockName,fn)}
function db(){return new Promise((resolve,reject)=>{const q=indexedDB.open(dbName,1);q.onupgradeneeded=()=>q.result.createObjectStore('vault');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
async function record(value){const connection=await db();try{return await new Promise((resolve,reject)=>{const tx=connection.transaction('vault',value?'readwrite':'readonly'),store=tx.objectStore('vault'),q=value?store.put(value,'only'):store.get('only');tx.oncomplete=()=>resolve(q.result);tx.onerror=tx.onabort=()=>reject(tx.error||Error('تعذر حفظ الطابور محليًا'))})}finally{connection.close()}}
async function keyFor(pass,salt){if(typeof pass!=='string'||[...pass].length<12||[...pass].length>256)throw Error('اختر عبارة محلية من 12 حرفًا على الأقل');const seed=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function decrypt(row,key){if(!row)throw Error('لا يوجد طابور محلي مسجل');try{return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:aad},key,row.cipher)))}catch{throw Error('تعذر فتح الطابور. راجع عبارة القفل المحلية.')}}
async function save(v,salt,key,check){const bound=enc.encode(JSON.stringify(v));if(bound.byteLength>maxBytes)throw Error('مساحة الطابور المحلية ممتلئة');const iv=bytes(12),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bound);if(check!==generation)throw Error('أُغلق الطابور');await record({salt,iv,cipher});}
async function opened(fn){return locked(async()=>{const k=secret,g=generation; if(!k)throw Error('افتح قفل الطابور أولًا');const row=await record(),v=await decrypt(row,k);if(g!==generation)throw Error('أُغلق الطابور');return fn(v,()=>save(v,row.salt,k,g),g)})}
async function verify(){const r=await fetch('/api/signing/me',{cache:'no-store',credentials:'same-origin',redirect:'error'});if(!r.ok)throw Error('سجّل الدخول بالحساب نفسه قبل الإرسال');const p=await r.json();if(!p.id||!p.school||!['manager','teacher','parent'].includes(p.role))throw Error('هوية الحساب غير متاحة للطابور');return {id:p.id,school:p.school,role:p.role};}
function form(payload,role){if(!payload||!Object.hasOwn(forms,payload.action))throw Error('هذا الإجراء غير مدعوم دون اتصال');const {action}=payload;if((action==='parent-reply')!==(role==='parent')||action==='submit'&&role!=='teacher')throw Error('هذا الإجراء غير متاح لهذه البوابة');const data={action};for(const k of forms[action])if(Object.hasOwn(payload,k))data[k]=payload[k];if(!/^\d{4}-\d{2}-\d{2}$/.test(data.date||''))throw Error('التاريخ مطلوب');if(action==='parent-reply'?typeof data.noticeId!=='string':!Number.isSafeInteger(data.version)||!data.student)throw Error('مرجع النسخة المعروضة مطلوب ليُرسل الحفظ بأمان');if(action==='submit'&&!(typeof data.expectedWorkflowRevision==='string'||data.expectedWorkflowRevision===null))throw Error('مرجع المتابعة مطلوب');return data;}
function lock(){secret=null;generation++;}
window.addEventListener('pagehide',lock);
window.HaniOfflineQueue=Object.freeze({lock,
 async hasVault(){return locked(async()=>!!(await record()));},
 async enroll(pass){return locked(async()=>{if(await record())throw Error('هذا الجهاز مرتبط بطابور سابق. افتح القفل أولًا.');const g=generation,account=await verify(),r=await fetch(endpoint+'?date='+encodeURIComponent(today()),{credentials:'same-origin',cache:'no-store',redirect:'error'});if(!r.ok||!(await r.json()).offlineReplay)throw Error('لم يفعّل الخادم الاستئناف الآمن لهذا الحساب');if(!same(account,await verify()))throw Error('تغير الحساب');const salt=bytes(16),k=await keyFor(pass,salt);await save({account,items:[]},salt,k,g);if(g===generation)secret=k;});},
 async unlock(pass){lock();return locked(async()=>{const g=generation,r=await record();if(!r)throw Error('لم يسجل هذا الجهاز بعد');const k=await keyFor(pass,r.salt);await decrypt(r,k);if(g!==generation)throw Error('أُغلق الطابور');secret=k;});},
 snapshot(){return opened(v=>v.snapshot&&Date.now()-v.snapshot.capturedAt<7*86400000?v.snapshot:null);},
 capture(date){return opened(async(v,save)=>{
 if(date!==today())throw Error('يُتاح تجهيز تاريخ اليوم فقط');if(v.items.some(i=>i.state!=='confirmed'))throw Error('أرسل العمليات المعلقة أو عالج التعارض قبل تجهيز كشف جديد');if(!same(v.account,await verify()))throw Error('تغير الحساب');
 const read=async path=>{const r=await fetch('/api/signing'+path,{cache:'no-store',credentials:'same-origin',redirect:'error'});if(!r.ok)throw Error('تعذر تجهيز نسخة اليوم');return r.json()};
 const [w,r]=await Promise.all([read('/attendance/period-workflow?date='+encodeURIComponent(date)),v.account.role==='teacher'?read('/attendance/lessons?date='+encodeURIComponent(date)):v.account.role==='manager'?read('/attendance?date='+encodeURIComponent(date)):Promise.resolve([])]);
 if(!same(v.account,await verify()))throw Error('تغير الحساب');
 const selectFields=x=>({participation:x?.participation,homework:x?.homework,recitation:x?.recitation,note:x?.note,lateMinutes:x?.lateMinutes,attendanceStatus:x?.attendanceStatus});
 const rows=v.account.role==='manager'?r.flatMap(({state,version})=>(state?.slots||[]).filter(s=>s.teacher===v.account.id&&s.period>=1&&s.period<=7&&!state.leave&&!state.dayDecision).map(s=>({student:state.student,name:state.profile?.name||state.student,grade:state.profile?.grade,section:state.profile?.section,version,period:s.period,subject:s.subject,status:s.status}))):v.account.role==='teacher'?r.flatMap(l=>(l.students||[]).map(s=>{const item=w.items?.find(a=>a.teacher===v.account.id&&a.student===s.student&&a.period===l.period&&a.grade===l.grade&&a.section===l.section);return {student:s.student,name:s.name,grade:l.grade,section:l.section,version:s.version,period:l.period,subject:l.subject,status:s.status,locked:!!s.attendanceLocked,waiting:!!l.waiting,fields:selectFields(item?.fields),revision:item?String(item.revision):null,workflowStatus:item?.status||null};}).filter(s=>s.revision!=='undefined'&&(!s.workflowStatus||s.workflowStatus==='submitted'))):(w.items||[]).filter(a=>a.status==='parent-notified'&&a.id).map(a=>({noticeId:a.id,student:a.student,name:a.studentName||a.student,period:a.period,fields:selectFields(a.fields),notice:String(a.fields?.note||''),requiresSignature:a.requiresSignature===true}));
 v.snapshot={date,role:v.account.role,rows,capturedAt:Date.now()};await save();return v.snapshot;
 });},
 list(){return opened(v=>({account:v.account,items:v.items.map(({id,created,state,data})=>({id,created,state,action:data.action}))}));},
 enqueue(payload){return opened(async(v,save)=>{const data=form(payload,v.account.role);if(!v.snapshot||v.snapshot.date!==data.date||Date.now()-v.snapshot.capturedAt>=7*86400000)throw Error('جهّز نسخة متابعة حديثة أولًا');if(v.items.filter(i=>i.state!=='confirmed').length>=50)throw Error('الطابور ممتلئ');const prior=v.items.filter(i=>i.state!=='confirmed'&&(data.student&&i.data.student===data.student&&i.data.date===data.date||data.noticeId&&i.data.noticeId===data.noticeId));
 if(prior.some(i=>i.state==='conflict'||i.state==='blocked'||data.noticeId||i.data.period===data.period||['mark-day','mark-leave'].includes(i.data.action)||['mark-day','mark-leave'].includes(data.action)))throw Error('توجد عملية محفوظة لهذا الإجراء أو تعارض. أرسلها أو عالجها أولًا.');
 if(data.student){const row=v.snapshot.rows.find(x=>x.student===data.student&&(!data.period||x.period===data.period));if(!row||row.version!==data.version)throw Error('تغيرت نسخة الطالب؛ أعد عرض كشف اليوم');data.version=row.version+prior.filter(i=>i.data.action==='mark'||i.data.action==='mark-day'||i.data.action==='mark-leave'||i.data.action==='submit'&&i.data.attendanceStatus!==undefined).length}
 const id=crypto.randomUUID();v.items.push({id,data,created:new Date().toISOString(),state:'pending'});await save();return id;});},
 discard(id){return opened(async(v,save)=>{const item=v.items.find(x=>x.id===id);if(item?.state==='sending')throw Error('لا تحذف عملية ربما وصلت للخادم؛ أعد المحاولة للتحقق');if(item?.data.student&&v.items.some(i=>i.id!==id&&i.state!=='confirmed'&&i.data.student===item.data.student&&i.data.date===item.data.date&&i.data.version>item.data.version))throw Error('ألغ العمليات التابعة الأحدث أولًا حتى لا تختلف النسخ');v.items=v.items.filter(i=>i.id!==id);await save();});},
 flush(){return opened(async(v,save,g)=>{let confirmed=0;for(const i of v.items){if(i.state==='confirmed')continue;if(['blocked','conflict'].includes(i.state))break;if(!same(v.account,await verify())||g!==generation)throw Error('لم يُرسل شيء بالحساب المختلف؛ افتح البوابة بالحساب المرتبط');i.state='sending';await save();if(g!==generation)break;let r;try{const {expectedWorkflowRevision,...body}=i.data;r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,replay:{key:i.id,actor:v.account.id,school:v.account.school,role:v.account.role,...(i.data.action==='parent-reply'?{expectedStatus:'parent-notified'}:{}),...(i.data.action==='submit'?{expectedWorkflowRevision}:{})}})});}catch{break;}
 if(r.ok&&r.headers.get('content-type')?.includes('application/json')){const ack=await r.json();if(ack.operationKey!==i.id)throw Error('لم يؤكد الخادم معرّف العملية');const d=i.data;if(v.snapshot?.date===d.date){if(d.noticeId)v.snapshot.rows=v.snapshot.rows.filter(x=>x.noticeId!==d.noticeId);if(d.student){const increments=d.action==='mark'||d.action==='mark-day'||d.action==='mark-leave'||d.action==='submit'&&d.attendanceStatus!==undefined;for(const row of v.snapshot.rows.filter(x=>x.student===d.student)){if(increments)row.version=d.version+1;if(row.period===d.period&&(d.status||d.attendanceStatus))row.status=d.status||d.attendanceStatus;}if(d.action==='submit')v.snapshot.rows=v.snapshot.rows.filter(x=>x.student!==d.student||x.period!==d.period);if(['mark-day','mark-leave'].includes(d.action))v.snapshot.rows=v.snapshot.rows.filter(x=>x.student!==d.student)}}i.state='confirmed';i.data={action:d.action};confirmed++;await save();continue;}
 if(r.status===409){i.state='conflict';await save();}else if([400,403,404,422].includes(r.status)){i.state='blocked';await save();}break;
 }const old=v.items.filter(i=>i.state==='confirmed').slice(0,-50);if(old.length){v.items=v.items.filter(i=>!old.includes(i));await save()}return {confirmed};});}
});

const offlineURL='/hani-offline.html';
let dialog=null;
async function shellReady(){
 if(!navigator.serviceWorker||!window.isSecureContext)throw Error('هذا المتصفح لا يدعم تجهيز الصفحة دون اتصال');
 await navigator.serviceWorker.register('/hani-push-worker.js',{scope:'/',updateViaCache:'none'});
 const deadline=Date.now()+20000;
 while(Date.now()<deadline){
  const cacheNames=await caches.keys();
  for(const name of cacheNames.filter(n=>n==='hani-offline-public-shell-v3')){
   const cache=await caches.open(name);
   const paths=['/hani-offline.html','/hani-offline-shell.js','/hani-offline-queue.js','/hani-offline-workspace.js','/ink496.js'];
   if((await Promise.all(paths.map(path=>cache.match(new URL(path,location.origin).href)))).every(r=>r?.ok&&r.headers.get('X-Hani-Offline-Static')==='1'))return;
  }
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 throw Error('لم يكتمل تنزيل ملفات العمل دون اتصال. حاول مرة أخرى وأنت متصل.');
}
function showPreparation(button){
 if(!navigator.onLine){location.href=offlineURL;return;}
 if(dialog?.isConnected){dialog.focus();return;}
 const q=window.HaniOfflineQueue,el=(tag,caption)=>{const n=document.createElement(tag);if(caption!==undefined)n.textContent=caption;return n};
 dialog=el('dialog');dialog.className='hani-offline-preparation';dialog.dir='rtl';dialog.setAttribute('aria-labelledby','haniOfflineTitle');dialog.style.cssText='border:1px solid #b5cfbf;border-radius:16px;padding:20px;width:min(92vw,400px);max-height:80dvh;overflow:auto;color:#143d36;background:white;font:inherit;text-align:right';
 const title=el('h2','العمل دون إنترنت');title.id='haniOfflineTitle';title.style.margin='0 0 12px';
 const intro=el('p','جهّز نسخة اليوم على هذا الجهاز. تبقى بياناتك مشفّرة، ولا تُرسل المسودات إلا بعد عودة الاتصال.');
 const form=el('form'),label=el('label'),pass=el('input');pass.type='password';pass.autocomplete='off';pass.required=true;pass.minLength=12;pass.maxLength=128;pass.id='haniOfflineLocalPass';label.htmlFor=pass.id;label.style.display='block';pass.style.cssText='width:100%;box-sizing:border-box;padding:10px;margin:8px 0;font:inherit';
 const save=el('button','تجهيز الجهاز'),close=el('button','تم / إغلاق'),open=el('a','فتح مساحة العمل');save.type='submit';save.disabled=true;close.type='button';open.href=offlineURL;open.hidden=true;open.style.cssText='display:block;margin-top:12px';open.style.setProperty('display','none');
 const state=el('p','جارٍ التحقق من الجهاز…');state.setAttribute('role','status');label.append(pass);form.append(label,save,close);dialog.append(title,intro,form,state,open);document.body.append(dialog);
 let existing=false,busy=false,disposed=false;
 const readyThisPage=button.dataset.offlineReady==='true';
 function dismiss(){if(busy)return;dialog.close();}
 close.onclick=dismiss;
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 dialog.addEventListener('close',()=>{disposed=true;pass.value='';q.lock();dialog.remove();dialog=null;button?.focus()},{once:true});
 dialog.showModal();
 (async()=>{try{existing=await q.hasVault();if(disposed)return;label.insertBefore(document.createTextNode(existing?'رمز حماية النسخة المحلية':'اختر عبارة حماية محلية (12 حرفًا على الأقل؛ ليست كلمة مرور الموقع)'),pass);save.textContent=existing?'تحديث نسخة اليوم':'حفظ وتجهيز الجهاز';state.textContent=readyThisPage&&existing?'نسخة اليوم جاهزة على هذا الجهاز. يمكنك إغلاق النافذة أو تحديثها بعد تغييرات جديدة.':existing?'أدخل عبارة الحماية لتحديث نسخة اليوم.':'تُستخدم عبارة الحماية لفتح البيانات إذا انقطع الإنترنت.';if(readyThisPage&&existing){open.hidden=false;open.style.display='block';close.textContent='تم';}save.disabled=false;}
 catch(e){if(!disposed)state.textContent=e.message}})();
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy||save.disabled)return;busy=true;save.disabled=close.disabled=true;state.textContent='جارٍ تنزيل النسخة الآمنة من الخادم…';const secret=pass.value;pass.value='';
 try{
  await (existing?q.unlock(secret):q.enroll(secret));existing=true;
  try{await q.flush();}catch{} // capture refuses to overwrite any unconfirmed operation.
  const snapshot=await q.capture(today());await shellReady();
  if(disposed)return;state.textContent='تم تجهيز نسخة اليوم '+snapshot.date+' على هذا الجهاز. يمكنك متابعة العمل هنا، وفتح المساحة عند انقطاع الإنترنت.';
  button.textContent='جاهز للعمل دون إنترنت';button.dataset.offlineReady='true';
  label.hidden=save.hidden=true;label.style.display='none';open.hidden=false;open.style.display='block';close.textContent='تم';
 }catch(e){if(!disposed){state.textContent=e.message||'تعذر تجهيز النسخة؛ حاول مرة أخرى.';save.disabled=false;}}
 finally{q.lock();busy=false;close.disabled=false;}
 });
}
window.HaniOfflinePrepare=Object.freeze({show:showPreparation});
const portalButton=document.getElementById("haniOfflinePrepareButton");if(portalButton)portalButton.onclick=()=>showPreparation(portalButton);
})();
