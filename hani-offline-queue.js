'use strict';
(()=>{
const dbName='hani-private-offline-v1',lockName=dbName+':guard',trustKey='device-trust',trustDays=7*86400000,endpoint='/api/signing/attendance/period-workflow';
const enc=new TextEncoder(),dec=new TextDecoder(),aad=enc.encode(dbName),maxBytes=25*1024*1024;
const forms={mark:['date','student','version','period','status'],'mark-day':['date','student','version','status'],'mark-leave':['date','student','version','minute','recipient','reason'],'parent-reply':['date','noticeId','body','attachments','signature'],submit:['date','grade','section','period','student','version','attendanceStatus','fields','waitingNote','attachments','expectedWorkflowRevision']};
let secret=null,generation=0;
const same=(a,b)=>a&&b&&a.id===b.id&&a.school===b.school&&a.role===b.role;
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());
function locked(fn){if(!navigator.locks||!crypto.subtle||!globalThis.indexedDB)throw Error('الحفظ دون اتصال غير متاح في هذا المتصفح');return navigator.locks.request(lockName,fn)}
function db(){return new Promise((resolve,reject)=>{const q=indexedDB.open(dbName,1);q.onupgradeneeded=()=>q.result.createObjectStore('vault');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
async function record(value,entry='only'){const connection=await db();try{return await new Promise((resolve,reject)=>{const tx=connection.transaction('vault',value?'readwrite':'readonly'),store=tx.objectStore('vault'),q=value?store.put(value,entry):store.get(entry);tx.oncomplete=()=>resolve(q.result);tx.onerror=tx.onabort=()=>reject(tx.error||Error('تعذر حفظ الطابور محليًا'))})}finally{connection.close()}}
async function keyFor(pass,salt){if(typeof pass!=='string'||[...pass].length<12||[...pass].length>256)throw Error('اختر عبارة محلية من 12 حرفًا على الأقل');const seed=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function decrypt(row,key){if(!row)throw Error('لا يوجد طابور محلي مسجل');try{return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:aad},key,row.cipher)))}catch{throw Error('تعذر فتح نسخة العمل المحلية. لا تُحذف بيانات الجهاز.')}}
async function save(v,salt,key,check,device=false){const bound=enc.encode(JSON.stringify(v));if(bound.byteLength>maxBytes)throw Error('مساحة الطابور المحلية ممتلئة');const iv=bytes(12),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bound);if(check!==generation)throw Error('أُغلق الطابور');await record(device?{mode:'device',key,iv,cipher}:{salt,iv,cipher});}
const deviceMode=row=>row?.mode==='device';
const trustValid=t=>!!t?.enabled&&Number.isFinite(t.until)&&Date.now()<t.until;
const marker=()=>record(undefined,trustKey);
const disableTrust=async()=>{await record({enabled:false,until:0,epoch:crypto.randomUUID()},trustKey);lock();window.dispatchEvent(new Event('hani-offline-device-locked'));};
async function renewTrust(expected){
 const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction('vault','readwrite'),s=tx.objectStore('vault'),r=s.get(trustKey);let changed=false;r.onsuccess=()=>{const current=r.result;if((current?.epoch||'')!==(expected?.epoch||'')){changed=true;tx.abort();return;}s.put({enabled:true,until:Date.now()+trustDays,epoch:current?.epoch||crypto.randomUUID()},trustKey)};tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(changed?Error('تغيرت جلسة الجهاز أثناء التجهيز؛ حاول مرة أخرى.'):tx.error||Error('تعذر اعتماد تجهيز الجهاز'));})}finally{d.close()}
}
async function opened(fn){return locked(async()=>{const k=secret,g=generation;if(!k)throw Error('افتح العمل دون إنترنت أولًا');const row=await record(),device=deviceMode(row);if(device&&!trustValid(await marker())){lock();throw Error('انتهت صلاحية تجهيز الجهاز؛ افتح حسابك أثناء الاتصال ثم جهّز الجهاز مجددًا.')}const v=await decrypt(row,k);if(g!==generation)throw Error('أُغلق الطابور');return fn(v,()=>save(v,row.salt,k,g,device),g)})}
async function verify(){let r;try{r=await fetch('/api/signing/me',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(6000)})}catch(e){throw Object.assign(Error('تعذر الاتصال بالخادم'),{network:true})}if(r.status===503&&r.headers.get('X-Hani-Maintenance')==='1')throw Object.assign(Error('الخادم في الصيانة'),{network:true});if(!r.ok)throw Object.assign(Error('سجّل الدخول بالحساب نفسه قبل الإرسال'),{status:r.status});const p=await r.json();if(!p.id||!p.school||!['manager','teacher','parent'].includes(p.role))throw Object.assign(Error('هوية الحساب غير متاحة للطابور'),{status:403});return {id:p.id,school:p.school,role:p.role};}
async function eligible(account){const r=await fetch(endpoint+'?date='+encodeURIComponent(today()),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok||!(await r.json()).offlineReplay)throw Error('لم يفعّل الخادم الاستئناف الآمن لهذا الحساب');if(!same(account,await verify()))throw Error('تغير الحساب');}
async function newDeviceKey(){return crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function readDevice(row){if(!deviceMode(row)||!row.key||row.key.type!=='secret'||row.key.extractable!==false||row.key.algorithm?.name!=='AES-GCM')throw Error('لا يمكن فتح مفتاح الجهاز.');return decrypt(row,row.key);}
async function prepareDevice(pass){
 lock();return locked(async()=>{
  const g=generation,expectedTrust=await marker();let account;try{account=await verify();await eligible(account)}catch(e){if(e.status===401||e.status===403)await disableTrust();throw e;}let row=await record(),v,k;
  if(row){if(deviceMode(row)){v=await readDevice(row);k=row.key;}else{if(!pass)throw Error('لهذا الجهاز نسخة قديمة محمية. أدخل عبارتها السابقة مرة واحدة لترحيلها.');v=await decrypt(row,await keyFor(pass,row.salt));}
   if(!same(v.account,account)){await disableTrust();throw Error('هذه النسخة مرتبطة بحساب آخر؛ سجّل الدخول بالحساب نفسه.')}
  }else v={account,items:[]};
  const requestedPath=location.pathname==='/api/signing/v5-original/index.html'||location.pathname==='/api/signing/v5/index.html'?'/api/signing/v5-original/index.html':location.pathname==='/hani-portal.html'?'/hani-portal.html':null;
  const changedPath=!!requestedPath&&v.returnPath!==requestedPath;if(changedPath)v.returnPath=requestedPath;
  if(!k){k=await newDeviceKey();try{await save(v,null,k,g,true);const reread=await record();await readDevice(reread);k=reread.key;}catch(err){if(row)await record(row);throw err;}}else if(changedPath)await save(v,null,k,g,true);
  if(g!==generation)throw Error('أُغلق الطابور');await renewTrust(expectedTrust);secret=k;return true;
 });
}
async function unlockDevice({reauthorize=false}={}){
 lock();return locked(async()=>{
  const g=generation,row=await record(),v=await readDevice(row),expectedTrust=await marker();let trusted=trustValid(expectedTrust);
  if(!trusted&&!reauthorize)throw Error('الجهاز غير مجهز الآن. سجّل الدخول بالحساب نفسه وأعد التجهيز أثناء الاتصال.');
  if(navigator.onLine){try{const actor=await verify();if(!same(v.account,actor)){await disableTrust();throw Error('هذه نسخة جهاز تخص حسابًا مختلفًا.')}await renewTrust(expectedTrust);trusted=true;}catch(err){if(!err.network){await disableTrust();throw err;}}}
  if(!trusted||g!==generation)throw Error('الجهاز غير مجهز الآن. سجّل الدخول بالحساب نفسه وأعد التجهيز أثناء الاتصال.');
  secret=row.key;
 });
}
function form(payload,role){if(!payload||!Object.hasOwn(forms,payload.action))throw Error('هذا الإجراء غير مدعوم دون اتصال');const {action}=payload;if((action==='parent-reply')!==(role==='parent')||action==='submit'&&role!=='teacher')throw Error('هذا الإجراء غير متاح لهذه البوابة');const data={action};for(const k of forms[action])if(Object.hasOwn(payload,k))data[k]=payload[k];if(!/^\d{4}-\d{2}-\d{2}$/.test(data.date||''))throw Error('التاريخ مطلوب');if(action==='parent-reply'?typeof data.noticeId!=='string':!Number.isSafeInteger(data.version)||!data.student)throw Error('مرجع النسخة المعروضة مطلوب ليُرسل الحفظ بأمان');if(action==='submit'&&!(typeof data.expectedWorkflowRevision==='string'||data.expectedWorkflowRevision===null))throw Error('مرجع المتابعة مطلوب');return data;}
function lock(){secret=null;generation++;}
window.addEventListener('pagehide',lock);
if(navigator.serviceWorker)navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='hani-offline-device-locked'){lock();window.dispatchEvent(new Event('hani-offline-device-locked'));}});
window.HaniOfflineQueue=Object.freeze({lock,prepareDevice,unlockDevice,isOpen:()=>!!secret,
 async mode(){return locked(async()=>{const row=await record();return !row?'none':deviceMode(row)?'device':'legacy';})},
 async suspendDevice(){lock();return locked(async()=>{await disableTrust();});},
 async hasVault(){return locked(async()=>!!(await record()));},
 async enroll(pass){return locked(async()=>{if(await record())throw Error('هذا الجهاز مرتبط بطابور سابق. افتح القفل أولًا.');const g=generation,account=await verify(),r=await fetch(endpoint+'?date='+encodeURIComponent(today()),{credentials:'same-origin',cache:'no-store',redirect:'error'});if(!r.ok||!(await r.json()).offlineReplay)throw Error('لم يفعّل الخادم الاستئناف الآمن لهذا الحساب');if(!same(account,await verify()))throw Error('تغير الحساب');const salt=bytes(16),k=await keyFor(pass,salt);await save({account,items:[]},salt,k,g);if(g===generation)secret=k;});},
 async unlock(pass){lock();return locked(async()=>{const g=generation,r=await record();if(!r)throw Error('لم يسجل هذا الجهاز بعد');if(deviceMode(r))throw Error('استخدم فتح الجهاز دون عبارة إضافية');const k=await keyFor(pass,r.salt);await decrypt(r,k);if(g!==generation)throw Error('أُغلق الطابور');secret=k;});},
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
 list(){return opened(v=>({account:v.account,returnPath:v.returnPath==='/api/signing/v5-original/index.html'?v.returnPath:'/hani-portal.html',items:v.items.map(({id,created,state,data})=>({id,created,state,action:data.action}))}));},
 enqueue(payload){return opened(async(v,save)=>{const data=form(payload,v.account.role);if(!v.snapshot||v.snapshot.date!==data.date||Date.now()-v.snapshot.capturedAt>=7*86400000)throw Error('جهّز نسخة متابعة حديثة أولًا');if(v.items.filter(i=>i.state!=='confirmed').length>=50)throw Error('الطابور ممتلئ');const prior=v.items.filter(i=>i.state!=='confirmed'&&(data.student&&i.data.student===data.student&&i.data.date===data.date||data.noticeId&&i.data.noticeId===data.noticeId));
 if(prior.some(i=>i.state==='conflict'||i.state==='blocked'||data.noticeId||i.data.period===data.period||['mark-day','mark-leave'].includes(i.data.action)||['mark-day','mark-leave'].includes(data.action)))throw Error('توجد عملية محفوظة لهذا الإجراء أو تعارض. أرسلها أو عالجها أولًا.');
 if(data.student){const row=v.snapshot.rows.find(x=>x.student===data.student&&(!data.period||x.period===data.period));if(!row||row.version!==data.version)throw Error('تغيرت نسخة الطالب؛ أعد عرض كشف اليوم');data.version=row.version+prior.filter(i=>i.data.action==='mark'||i.data.action==='mark-day'||i.data.action==='mark-leave'||i.data.action==='submit'&&i.data.attendanceStatus!==undefined).length}
 const id=crypto.randomUUID();v.items.push({id,data,created:new Date().toISOString(),state:'pending'});await save();return id;});},
 discard(id){return opened(async(v,save)=>{const item=v.items.find(x=>x.id===id);if(item?.state==='sending')throw Error('لا تحذف عملية ربما وصلت للخادم؛ أعد المحاولة للتحقق');if(item?.data.student&&v.items.some(i=>i.id!==id&&i.state!=='confirmed'&&i.data.student===item.data.student&&i.data.date===item.data.date&&i.data.version>item.data.version))throw Error('ألغ العمليات التابعة الأحدث أولًا حتى لا تختلف النسخ');v.items=v.items.filter(i=>i.id!==id);await save();});},
 flush(){return opened(async(v,save,g)=>{let confirmed=0;for(const i of v.items){if(i.state==='confirmed')continue;if(['blocked','conflict'].includes(i.state))break;let actor;try{actor=await verify()}catch(e){if(!e.network&&deviceMode(await record()))await disableTrust();throw e;}if(!same(v.account,actor)||g!==generation){if(deviceMode(await record()))await disableTrust();throw Error('لم يُرسل شيء بالحساب المختلف؛ افتح البوابة بالحساب المرتبط');}i.state='sending';await save();if(g!==generation)break;let r;try{const {expectedWorkflowRevision,...body}=i.data;r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,replay:{key:i.id,actor:v.account.id,school:v.account.school,role:v.account.role,...(i.data.action==='parent-reply'?{expectedStatus:'parent-notified'}:{}),...(i.data.action==='submit'?{expectedWorkflowRevision}:{})}})});}catch{break;}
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
  for(const name of cacheNames.filter(n=>n==='hani-offline-public-shell-v4')){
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
 const intro=el('p','حفظ نسخة اليوم على جهازك الشخصي بمفتاح محلي مشفّر، دون كلمة مرور إضافية. احمِ الجهاز بقفل الشاشة.');
 const form=el('form'),label=el('label'),pass=el('input');pass.type='password';pass.autocomplete='off';pass.maxLength=128;pass.id='haniOfflineLocalPass';label.htmlFor=pass.id;label.hidden=true;label.style.display='none';
 const save=el('button','تجهيز الجهاز'),close=el('button','إغلاق'),open=el('a','فتح مساحة العمل'),state=el('p','جارٍ تجهيز الجهاز…');save.type='submit';save.hidden=true;close.type='button';close.disabled=true;open.href=offlineURL;open.hidden=true;state.setAttribute('role','status');
 label.append(document.createTextNode('عبارة النسخة القديمة (مرة واحدة فقط للترحيل)'),pass);form.append(label,save,close);dialog.append(title,intro,form,state,open);document.body.append(dialog);
 let busy=false,disposed=false,mode='none';
 close.onclick=()=>{if(!busy)dialog.close()};
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 dialog.addEventListener('close',()=>{disposed=true;pass.value='';q.lock();dialog.remove();dialog=null;button?.focus()},{once:true});
 dialog.showModal();
 async function prepare(){
  if(busy||disposed)return;busy=true;save.disabled=close.disabled=true;state.textContent='جارٍ تنزيل النسخة الآمنة من الخادم…';const oldPass=pass.value;pass.value='';
  try{
   await q.prepareDevice(oldPass);mode='device';label.hidden=save.hidden=true;label.style.display='none';pass.required=false;
   await shellReady();open.hidden=false;
   try{await q.flush()}catch{}
   const snapshot=await q.capture(today());
   if(disposed)return;state.textContent='تم تجهيز هذا الجهاز للعمل دون إنترنت حتى عودة الاتصال. نسخة اليوم: '+snapshot.date+'.';
   button.textContent='جاهز للعمل دون إنترنت ✓';button.dataset.offlineReady='true';close.textContent='تم';
  }catch(e){if(!disposed){state.textContent=e.message||'تعذر تجهيز النسخة؛ حاول مرة أخرى.';save.hidden=false;save.textContent='إعادة المحاولة';save.disabled=false;if(mode==='legacy'){label.hidden=false;label.style.display='block';}}}
  finally{q.lock();busy=false;close.disabled=false;}
 }
 form.addEventListener('submit',async e=>{e.preventDefault();await prepare()});
 (async()=>{try{mode=await q.mode();if(disposed)return;if(mode==='legacy'){label.hidden=false;label.style.display='block';pass.required=true;save.hidden=false;save.textContent='ترحيل النسخة القديمة';state.textContent='أدخل عبارة الحماية السابقة مرة واحدة فقط للحفاظ على المسودات القديمة. لن تُطلب بعدها.';close.disabled=false;}else{pass.required=false;await prepare();}}catch(e){if(!disposed){state.textContent=e.message;close.disabled=false;}}})();
}
window.HaniOfflinePrepare=Object.freeze({show:showPreparation});
const portalButton=document.getElementById("haniOfflinePrepareButton");if(portalButton)portalButton.onclick=()=>showPreparation(portalButton);
})();
