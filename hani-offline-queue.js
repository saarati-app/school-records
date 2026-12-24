'use strict';
// Cold offline shell has no dynamic HTML injection; preserve the tab role for replay.
if(!window.HaniRoleSession){try{const explicit=new URLSearchParams(location.search).get('role'),allowed=['manager','teacher','parent'];const role=/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname)?'manager':allowed.includes(explicit)?explicit:sessionStorage.getItem('hani-tab-role-v1');if(allowed.includes(explicit))localStorage.setItem('hani-role-isolation-v1','1');if(allowed.includes(role)){sessionStorage.setItem('hani-tab-role-v1',role);window.HaniRoleSession={role};const original=window.fetch.bind(window);window.fetch=(input,init={})=>{try{const u=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);if(u.origin===location.origin&&u.pathname.startsWith('/api/signing/')){const headers=new Headers(init.headers||(input instanceof Request?input.headers:undefined));headers.set('X-Hani-Role',role);return original(input,{...init,headers})}}catch{}return original(input,init)}}}catch{}}
(()=>{
if(window.HaniOfflineQueue)return;
const preparedMarker='hani-offline-device-prepared-v1';const markPrepared=()=>{try{localStorage.setItem(preparedMarker,'1')}catch{}};
const dbName='hani-private-offline-v1',lockName=dbName+':guard',trustKey='device-trust',trustDays=7*86400000,endpoint='/api/signing/attendance/period-workflow';
const enc=new TextEncoder(),dec=new TextDecoder(),aad=enc.encode(dbName),maxBytes=25*1024*1024;
const recordEndpoint='/api/signing/offline/records';
const forms={mark:['date','student','version','period','status'],'mark-day':['date','student','version','status'],'mark-leave':['date','student','version','minute','recipient','reason'],'parent-reply':['date','noticeId','body','attachments','signature'],submit:['date','grade','section','period','student','version','attendanceStatus','fields','waitingNote','attachments','expectedWorkflowRevision']};
let secret=null,generation=0;
const same=(a,b)=>a&&b&&a.id===b.id&&a.school===b.school&&a.role===b.role;
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());
function locked(fn){
 if(!navigator.locks||!crypto.subtle||!globalThis.indexedDB)throw Error('الحفظ دون اتصال غير متاح في هذا المتصفح');
 const control=new AbortController(),timer=setTimeout(()=>control.abort(),5000);
 return navigator.locks.request(lockName,{signal:control.signal},async()=>{clearTimeout(timer);return fn()}).catch(e=>{if(control.signal.aborted)throw Error('الجهاز مشغول بعملية حفظ أخرى. أعد المحاولة بعد انتهاء الحفظ.');throw e}).finally(()=>clearTimeout(timer));
}
function db(){return new Promise((resolve,reject)=>{const q=indexedDB.open(dbName,1);let finished=false;const end=(err,value)=>{if(finished){value?.close();return;}finished=true;clearTimeout(timer);err?reject(err):resolve(value)};const timer=setTimeout(()=>end(Error('لم يفتح تخزين الجهاز خلال المهلة؛ حاول مجددًا دون مسح البيانات.')),5000);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains('vault'))q.result.createObjectStore('vault')};q.onsuccess=()=>end(null,q.result);q.onerror=()=>end(q.error);q.onblocked=()=>end(Error('تخزين الجهاز مشغول بتبويب آخر.'));})}
async function record(value,entry='only'){const connection=await db();try{return await new Promise((resolve,reject)=>{const tx=connection.transaction('vault',value?'readwrite':'readonly'),store=tx.objectStore('vault'),q=value?store.put(value,entry):store.get(entry);const timer=setTimeout(()=>{try{tx.abort()}catch{}reject(Error('تخزين الجهاز استغرق وقتًا غير معتاد. لم تُمسح السجلات.'))},5000);tx.oncomplete=()=>{clearTimeout(timer);resolve(q.result)};tx.onerror=tx.onabort=()=>{clearTimeout(timer);reject(tx.error||Error('تعذر حفظ الطابور محليًا'))}})}finally{connection.close()}}
async function keyFor(pass,salt){if(typeof pass!=='string'||[...pass].length<12||[...pass].length>256)throw Error('اختر عبارة محلية من 12 حرفًا على الأقل');const seed=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function decrypt(row,key){if(!row)throw Error('لا يوجد طابور محلي مسجل');try{return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:aad},key,row.cipher)))}catch{throw Error('تعذر فتح نسخة العمل المحلية. لا تُحذف بيانات الجهاز.')}}
async function save(v,salt,key,check,device=false){const bound=enc.encode(JSON.stringify(v));if(bound.byteLength>maxBytes)throw Error('مساحة الطابور المحلية ممتلئة');const iv=bytes(12),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bound);if(check!==generation)throw Error('أُغلق الطابور');await record(device?{mode:'device',key,iv,cipher}:{salt,iv,cipher});}
const deviceMode=row=>row?.mode==='device';
const trustValid=t=>!!t?.enabled&&Number.isFinite(t.until)&&Date.now()<t.until;
const marker=()=>record(undefined,trustKey);
const disableTrust=async()=>{let role;try{role=window.HaniRoleSession?.role||sessionStorage.getItem('hani-tab-role-v1')}catch{}if(role){const trust=await marker();let bound=trust?.role;if(!bound){const row=await record();if(deviceMode(row))try{bound=(await readDevice(row)).account?.role}catch{}}if(bound&&bound!==role){lock();return;}}await record({enabled:false,until:0,epoch:crypto.randomUUID(),role},trustKey);lock();window.dispatchEvent(new Event('hani-offline-device-locked'));};
async function renewTrust(expected,role){
 const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction('vault','readwrite'),s=tx.objectStore('vault'),r=s.get(trustKey);let changed=false;const timer=setTimeout(()=>{try{tx.abort()}catch{}reject(Error('تأخر اعتماد الجهاز؛ حاول مرة أخرى.'))},5000);r.onsuccess=()=>{const current=r.result;if((current?.epoch||'')!==(expected?.epoch||'')){changed=true;tx.abort();return;}s.put({enabled:true,until:Date.now()+trustDays,epoch:current?.epoch||crypto.randomUUID(),role},trustKey)};tx.oncomplete=()=>{clearTimeout(timer);resolve()};tx.onerror=tx.onabort=()=>{clearTimeout(timer);reject(changed?Error('تغيرت جلسة الجهاز أثناء التجهيز؛ حاول مرة أخرى.'):tx.error||Error('تعذر اعتماد تجهيز الجهاز'))};})}finally{d.close()}
}
async function opened(fn){return locked(async()=>{const k=secret,g=generation;if(!k)throw Error('افتح العمل دون إنترنت أولًا');const row=await record(),device=deviceMode(row);if(device&&!trustValid(await marker())){lock();throw Error('انتهت صلاحية تجهيز الجهاز؛ افتح حسابك أثناء الاتصال ثم جهّز الجهاز مجددًا.')}const v=await decrypt(row,k);if(g!==generation)throw Error('أُغلق الطابور');return fn(v,()=>save(v,row.salt,k,g,device),g)})}
async function verify(){let r;try{r=await fetch('/api/signing/me',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(6000)})}catch(e){throw Object.assign(Error('تعذر الاتصال بالخادم'),{network:true})}if(r.status===503&&r.headers.get('X-Hani-Maintenance')==='1')throw Object.assign(Error('الخادم في الصيانة'),{network:true});if(!r.ok)throw Object.assign(Error(r.status===401?'انتهت جلسة تسجيل الدخول فعليًا؛ افتح الموقع بالحساب نفسه ثم أعد التجهيز.':r.status===403?'هذا الحساب غير مخول للعمل دون اتصال.':'تعذر التحقق من جلسة الحساب (الخادم '+r.status+')؛ لا تُعد إدخال كلمة المرور دون الحاجة.'),{status:r.status});const p=await r.json();if(!p.id||!p.school||!['manager','teacher','parent'].includes(p.role))throw Object.assign(Error('هوية الحساب غير متاحة للطابور'),{status:403});return {id:p.id,school:p.school,role:p.role};}
async function eligible(account){const r=await fetch(endpoint+'?date='+encodeURIComponent(today()),{haniAcademicScope:false,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok||!(await r.json()).offlineReplay)throw Error('لم يفعّل الخادم الاستئناف الآمن لهذا الحساب');if(!same(account,await verify()))throw Error('تغير الحساب');}
async function newDeviceKey(){return crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function readDevice(row){if(!deviceMode(row)||!row.key||row.key.type!=='secret'||row.key.extractable!==false||row.key.algorithm?.name!=='AES-GCM')throw Error('لا يمكن فتح مفتاح الجهاز.');return decrypt(row,row.key);}
async function prepareDevice(pass){
 lock();return locked(async()=>{
  const g=generation,expectedTrust=await marker();let account;try{account=await verify()}catch(e){if(e.status===401||e.status===403)await disableTrust();throw e;}let row=await record(),v,k;
  if(row){if(deviceMode(row)){v=await readDevice(row);k=row.key;}else{if(!pass)throw Error('لهذا الجهاز نسخة قديمة محمية. أدخل عبارتها السابقة مرة واحدة لترحيلها.');v=await decrypt(row,await keyFor(pass,row.salt));}
   if(!same(v.account,account)){if(v.account?.role===account.role)await disableTrust();throw Error('هذه النسخة مرتبطة بحساب آخر؛ سجّل الدخول بالحساب نفسه.')}
  }else v={account,items:[]};
  const requestedPath=location.pathname==='/api/signing/v5-original/index.html'||location.pathname==='/api/signing/v5/index.html'?'/api/signing/v5-original/index.html':location.pathname==='/hani-portal.html'?'/hani-portal.html':null;
  const changedPath=!!requestedPath&&v.returnPath!==requestedPath;if(changedPath)v.returnPath=requestedPath;
  if(!k){k=await newDeviceKey();try{await save(v,null,k,g,true);const reread=await record();await readDevice(reread);k=reread.key;}catch(err){if(row)await record(row);throw err;}}else if(changedPath)await save(v,null,k,g,true);
  if(g!==generation)throw Error('أُغلق الطابور');await renewTrust(expectedTrust,account.role);try{localStorage.setItem('hani-role-account:'+account.role,account.id)}catch{}secret=k;markPrepared();return true;
 });
}
async function unlockDevice({reauthorize=false}={}){
 let scopedRole,scopedActor,isolated=false;try{scopedRole=window.HaniRoleSession?.role||sessionStorage.getItem('hani-tab-role-v1');scopedActor=scopedRole&&localStorage.getItem('hani-role-account:'+scopedRole);isolated=localStorage.getItem('hani-role-isolation-v1')==='1'}catch{}if(isolated&&!scopedRole)throw Error('اختر بوابتك أثناء الاتصال أولاً. لا يمكن فتح نسخة حساب غير محدد.');lock();return locked(async()=>{
  const g=generation,row=await record(),v=await readDevice(row),expectedTrust=await marker();let trusted=trustValid(expectedTrust);let tabRole;try{tabRole=window.HaniRoleSession?.role||sessionStorage.getItem('hani-tab-role-v1')}catch{}if(tabRole&&tabRole!==v.account.role)throw Error('النسخة المحفوظة تخص بوابة أخرى؛ استخدم هذه البوابة أثناء الاتصال.');if(scopedActor&&scopedActor!==v.account.id)throw Error('النسخة المحفوظة تخص حسابًا آخر في هذه البوابة.');if(isolated&&!scopedActor&&!navigator.onLine)throw Error('سجّل الدخول بالحساب نفسه أثناء الاتصال لتأكيد النسخة المحفوظة.');
  if(!trusted&&!reauthorize)throw Error('الجهاز غير مجهز الآن. سجّل الدخول بالحساب نفسه وأعد التجهيز أثناء الاتصال.');
  if(navigator.onLine){try{const actor=await verify();if(!same(v.account,actor)){if(v.account.role===actor.role)await disableTrust();throw Object.assign(Error('هذه نسخة جهاز تخص حسابًا مختلفًا.'),{otherRole:v.account.role!==actor.role})}await renewTrust(expectedTrust,actor.role);trusted=true;}catch(err){if(!err.network){if(!err.otherRole)await disableTrust();throw err;}}}
  if(!trusted||g!==generation)throw Error('الجهاز غير مجهز الآن. سجّل الدخول بالحساب نفسه وأعد التجهيز أثناء الاتصال.');
  secret=row.key;markPrepared();
 });
}

const rawPath=()=>/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname);
const ownerDraftError=()=>Error('لا توجد نسخة مسودات مرتبطة بمدير هذه المدرسة؛ جهّزها من منظومتي المدرسية الأصلية أثناء الاتصال.');
const ownerMatch=(m,a)=>m?.id===a?.id&&m?.school===a?.school;
async function nativeDraftSource(expected,includeRows=false){
 // Read both the ownership stamp and local snapshot in one read-only transaction.
 // Never call the raw migration/bootstrap or create its database from a public shell.
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open('school-records-durable-492');let settled=false,conn=null;
  const finish=(e,value)=>{if(settled){conn?.close();return}settled=true;clearTimeout(timer);conn?.close();e?reject(e):resolve(value)};
  const timer=setTimeout(()=>finish(ownerDraftError()),3500);
  r.onupgradeneeded=()=>{try{r.transaction.abort()}catch{}};
  r.onerror=r.onblocked=()=>finish(ownerDraftError());
  r.onsuccess=()=>{conn=r.result;if(settled){conn.close();return}try{
   const tx=conn.transaction('snapshots','readonly'),st=tx.objectStore('snapshots'),m=st.get('central-sync-base-v1');let stamp=null,rawRecord=null;
   m.onsuccess=()=>{const meta=m.result;if(expected?.role!=='manager'||!ownerMatch(meta?.owner,expected)||!Number.isSafeInteger(meta.revision)||meta.revision<0){try{tx.abort()}catch{}return;}stamp=meta;if(includeRows){const c=st.get('current');c.onsuccess=()=>{rawRecord=c.result};}};
   tx.oncomplete=()=>{try{const meta=stamp;if(!meta||!ownerMatch(meta.owner,expected))throw ownerDraftError();if(!includeRows)return finish(null,{owner:meta.owner,centralRevision:meta.revision});const raw=rawRecord;if(!raw||!Number.isSafeInteger(raw.rev)||typeof raw.json!=='string'||enc.encode(raw.json).length>2_000_000)throw ownerDraftError();const data=JSON.parse(raw.json);if(data.schema!==1||!Array.isArray(data.staff)||!Array.isArray(data.events))throw ownerDraftError();const retired=new Set(Array.isArray(data.rawRetiredStaff2026)?data.rawRetiredStaff2026.map(x=>String(x.source||x.sourceId||x.id||'')):Object.keys(data.rawRetiredStaff2026||{}));const ids=new Set(),teachers=[],counts=new Map();for(const p of data.staff)counts.set(p.id,(counts.get(p.id)||0)+1);for(const p of data.staff){const id=typeof p.id==='string'?p.id:'',name=typeof p.name==='string'?p.name.trim():'';if(!id||id==='principal'||id.length>128||/\p{Cc}/u.test(id)||!name||name.length>200||ids.has(id)||counts.get(id)!==1||retired.has(id)||p.active===false)continue;ids.add(id);teachers.push({id,name});}if(teachers.length>250)throw Error('قائمة المعلمين أكبر من الحد المخصص لمسودات الجهاز');finish(null,{owner:meta.owner,centralRevision:meta.revision,localRevision:raw.rev,teachers})}catch(e){finish(e)}};
   tx.onerror=tx.onabort=()=>finish(ownerDraftError());
  }catch(e){finish(ownerDraftError())}};
 });
}
async function ownerGrant(account){
 let actor;try{actor=await verify()}catch(e){if(!e.network)await disableTrust();throw e}
 if(!same(account,actor)||actor.role!=='manager'){await disableTrust();throw ownerDraftError()}
 let r;try{r=await fetch('/api/signing/project-owner/access',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)})}catch(e){throw Object.assign(Error('لا يوجد اتصال للتحقق من صلاحية المدير'),{network:true})}
 if(r.status===503&&r.headers.get('X-Hani-Maintenance')==='1')throw Object.assign(Error('الخادم في الصيانة'),{network:true});
 if(!r.ok){if(r.status===401||r.status===403)await disableTrust();throw ownerDraftError()}
 const g=await r.json();if(g.allowed!==true||g.nativeV5!==true){await disableTrust();throw ownerDraftError()}let again;try{again=await verify()}catch(e){if(!e.network)await disableTrust();throw e;}if(!same(account,again)){await disableTrust();throw ownerDraftError()}
}
async function ownerDraftScope(v,{requireOnline=false,source=false}={}){
 if(v.account?.role!=='manager'||!deviceMode(await record()))throw ownerDraftError();
 if(requireOnline||navigator.onLine){try{await ownerGrant(v.account)}catch(e){if(requireOnline||!e.network)throw e}}
 const native=await nativeDraftSource(v.account,source);
 if(!ownerMatch(native.owner,v.account))throw ownerDraftError();
 const p=v.ownerDraftProjection;
 if(!source&&(!p||!same(p.account,v.account)||!Number.isFinite(p.capturedAt)||Date.now()<p.capturedAt||Date.now()-p.capturedAt>=trustDays))throw ownerDraftError();
 return native;
}
const draftDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function ownerDraftFields(p,teachers){
 const bounded=(x,n,required=false)=>{if(typeof x!=='string'||x.length>n||required&&!x.trim())throw Error('راجع الحقول المطلوبة وحدود طول النص');return x.trim()};
 if(p?.kind==='letter')return {kind:'letter',recipient:bounded(p.recipient,200,true),title:bounded(p.title,200,true),body:bounded(p.body,4000,true)};
 if(p?.kind==='absence'){
  if(!teachers.some(x=>x.id===p.teacher))throw Error('المعلم غير موجود بالمعرف المحدد في القائمة المجهزة');
  if(!draftDate(p.from)||!draftDate(p.to)||p.from>p.to||Date.parse(p.to)-Date.parse(p.from)>366*86400000)throw Error('اختر فترة غياب صحيحة من وإلى');
  const chosen=teachers.find(x=>x.id===p.teacher);const fields={kind:'absence',teacher:p.teacher,from:p.from,to:p.to,notes:bounded(p.notes||'',1000),...(chosen?.target?{expectedTeacher:chosen.target}:{})};if(p.sendIntent!==undefined){if(p.sendIntent!==ownerSignedIntent||!chosen?.target||!validOwnerInk(p.ink)||Date.parse(p.to)-Date.parse(p.from)>30*86400000)throw Error('للإرسال التلقائي يلزم حساب معلم مرتبط وتوقيعك الحقيقي وفترة لا تتجاوز ٣١ يومًا؛ يمكنك حفظ مسودة للمراجعة.');fields.sendIntent=ownerSignedIntent;fields.ink=p.ink;}return fields;
 }
 throw Error('هذا النوع من المسودات غير متاح');
}

const ownerSignedIntent='sign-and-send-on-reconnect';
function validOwnerInk(v){return v?.version===1&&!v.legacy&&Array.isArray(v.strokes)&&v.strokes.length>=1&&v.strokes.length<=100&&v.strokes.some(x=>Array.isArray(x.points)&&x.points.length>=2)&&v.strokes.every(x=>Number.isFinite(x.width)&&x.width>=.001&&x.width<=.1&&Array.isArray(x.points)&&x.points.length>=1&&x.points.length<=1200&&x.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))&&v.strokes.reduce((n,x)=>n+x.points.length,0)<=12000;}
async function ownerDraftRequest(account,path,payload){
 await ownerGrant(account);
 let response;try{response=await fetch('/api/signing/legacy-stage/absence-drafts'+path,{credentials:'same-origin',cache:'no-store',redirect:'error',method:payload?'POST':'GET',headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify({expectedAccount:account.id,expectedSchool:account.school,...payload}):undefined,signal:AbortSignal.timeout(path==='/replay'?45000:12000)})}catch{throw Object.assign(Error('بانتظار تأكيد الخادم؛ لا تحذف المسودة'),{network:true});}
 const v=await response.json().catch(()=>null);if(!response.ok)throw Object.assign(Error(v?.error||'تعذر تأكيد المسودة من الخادم'),{status:response.status,network:response.status>=500||response.status===429});
 await ownerGrant(account);return v;
}
function ownerDraftSummary(v){const a=(v.ownerDraftItems||[]).filter(x=>x.kind==='absence');return {pending:a.filter(x=>!x.syncState||['pending','sending'].includes(x.syncState)).length,review:a.filter(x=>['synced','conflict','blocked'].includes(x.syncState)).length,sent:a.filter(x=>x.syncState==='sent').length};}
async function flushOwnerAbsences(v,save,g){
 let ownerSynced=0,ownerSent=0,ownerChanged=0;
 if(v.account?.role!=='manager'||!deviceMode(await record())||!(v.ownerDraftItems||[]).some(x=>x.kind==='absence'&&(!x.syncState||['pending','sending'].includes(x.syncState))))return {ownerSynced,ownerSent,ownerChanged};
 await ownerDraftScope(v,{requireOnline:true});
 for(const d of v.ownerDraftItems){if(d.kind!=='absence'||d.syncState&&!['pending','sending'].includes(d.syncState))continue;
  if(g!==generation)break;
  d.syncState='sending';await save();
  try{
   const result=await ownerDraftRequest(v.account,'',{action:'queue',id:d.id,source:d.teacher,from:d.from,to:d.to,notes:d.notes,...(d.expectedTeacher?{expectedTeacher:d.expectedTeacher}:{})});
   const ack=result?.item;
   if(!ack||ack.id!==d.id||ack.actor!==v.account.id||ack.school!==v.account.school||ack.source!==d.teacher||ack.from!==d.from||ack.to!==d.to||ack.notes!==String(d.notes||'').trim()||typeof ack.teacher!=='string'||d.expectedTeacher&&ack.teacher!==d.expectedTeacher)throw Error('لم يؤكد الخادم هوية المسودة نفسها');
   if(ack.status==='cancelled')throw Object.assign(Error('ألغيت المسودة من جهاز آخر؛ لم تُرسل'),{status:409});
   d.centralFingerprint=ack.fingerprint;d.centralTeacher=ack.teacher;d.centralStatus=ack.status;d.centralReceivedAt=ack.receivedAt;await save();
   if(d.sendIntent===ownerSignedIntent){
    if(!d.expectedTeacher||!validOwnerInk(d.ink))throw Object.assign(Error('لم يُثبت توقيع أو ربط المعلم من نسخة الجهاز؛ تحتاج مراجعة'),{status:409});
    const sent=await ownerDraftRequest(v.account,'/replay',{id:d.id,fingerprint:ack.fingerprint,intent:ownerSignedIntent,ink:d.ink});
    if(sent?.item?.id!==d.id||sent.item.actor!==v.account.id||sent.item.school!==v.account.school||sent.item.teacher!==ack.teacher||sent.item.status!=='sent-for-teacher'||!sent.item.recordId)throw Error('لم يؤكد الخادم إرسال المساءلة');
    d.syncState='sent';d.centralStatus=sent.item.status;d.recordId=sent.item.recordId;d.waitingSummary=sent.item.waitingSummary;d.sentAt=sent.item.sentAt;delete d.ink;ownerSent++;
   }else if(ack.status==='sent-for-teacher'){d.syncState='sent';d.recordId=ack.recordId;d.sentAt=ack.sentAt;ownerSent++;}
   else if(ack.status==='pending-review'){d.syncState='synced';ownerSynced++;}
   else throw Object.assign(Error('حالة المسودة تحتاج مراجعتك'),{status:409});
   delete d.syncError;ownerChanged++;await save();
  }catch(e){if(g!==generation)throw e;if(e.network)break;if([400,403,404,409,422].includes(e.status)){d.syncState='conflict';d.syncError=String(e.message||'تعذر إرسال المسودة').slice(0,300);ownerChanged++;await save();continue;}break;}
 }
 return {ownerSynced,ownerSent,ownerChanged};
}
const timetableError=()=>Error('لم تُجهّز نسخة جدول موثوقة لهذا الحساب.');
async function timetableScope(v,onlineRequired=false){
 if(!['manager','teacher'].includes(v.account?.role)||!deviceMode(await record()))throw timetableError();
 if(v.account.role==='manager'){
  if(onlineRequired||navigator.onLine)try{await ownerGrant(v.account)}catch(e){if(onlineRequired||!e.network)throw e;}
  await nativeDraftSource(v.account,false);
 }else if(onlineRequired||navigator.onLine)try{if(!same(v.account,await verify())){await disableTrust();throw timetableError()}}catch(e){if(!e.network&&[401,403].includes(e.status))await disableTrust();if(onlineRequired||!e.network)throw e;}
}
function vettedTimetable(response,account){
 if(response?.actor!==account.id||!Number.isSafeInteger(response.revision)||response.revision<0)throw timetableError();
 const teacher=account.role==='teacher',draft=teacher&&!response.approvedReference,ref=teacher?(response.approvedReference||response.reference):response.reference;
 if(!ref)return null;
 const days=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],safe=(x,n)=>typeof x==='string'&&x.length>0&&x.length<=n&&!/[<>\x00-\x1f\x7f]/.test(x),time=x=>typeof x==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(x);
 if(ref.schema!=='hani-timetable-preparation-v2'||!Array.isArray(ref.days)||ref.days.length!==5||ref.days.some((x,i)=>String(x).replace(/[أإآ]/g,'ا')!==days[i].replace(/[أإآ]/g,'ا'))||!Array.isArray(ref.periods)||ref.periods.length!==9||!Array.isArray(ref.grades)||ref.grades.length>6||!ref.subjects||typeof ref.subjects!=='object'||!Array.isArray(ref.assignments)||ref.assignments.length>210||!Array.isArray(response.accounts)||response.accounts.length>300)throw timetableError();
 const subjects=Object.create(null);for(const [key,x] of Object.entries(ref.subjects)){if(!/^[A-Z0-9]{1,8}$/.test(key)||!safe(x?.name,160)||!safe(x?.short,24)||!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(x?.color||''))throw timetableError();subjects[key]={name:x.name,short:x.short,color:x.color};}
 if(Object.keys(subjects).length>35)throw timetableError();
 let n=0,assembly=0,rest=0,last='00:00';const periods=ref.periods.map((p,i)=>{if(p?.slot!==i+1||!safe(p.label,40)||!time(p.start)||!time(p.end)||p.start<last||p.end<=p.start||!['lesson','assembly','break'].includes(p.kind))throw timetableError();last=p.end;if(p.kind==='lesson'){if(p.period!==++n)throw timetableError();}else{if(p.period!==null)throw timetableError();p.kind==='assembly'?assembly++:rest++;}return {slot:p.slot,period:p.period,kind:p.kind,label:p.label,start:p.start,end:p.end};});
 if(n!==7||assembly!==1||rest!==1||periods[0].kind!=='assembly')throw timetableError();
 const seen=new Set(),grades=ref.grades.map(g=>{if(!Number.isInteger(g?.grade)||g.grade<1||g.grade>6||seen.has(g.grade)||!safe(g.label,60)||!Array.isArray(g.lessons)||g.lessons.length!==5)throw timetableError();seen.add(g.grade);return {grade:g.grade,label:g.label,lessons:g.lessons.map(row=>{if(!Array.isArray(row)||row.length!==9||row.some((k,i)=>k!==null&&(periods[i].kind!=='lesson'||!Object.hasOwn(subjects,k))))throw timetableError();return [...row]})};});
 const accounts=new Map();for(const a of response.accounts){if(!safe(a?.id,128)||!['teacher','manager'].includes(a.role)||accounts.has(a.id)||teacher&&(a.id!==account.id||a.role!=='teacher'))throw timetableError();accounts.set(a.id,a);}
 if(teacher&&!accounts.has(account.id))throw timetableError();
 const pairs=new Set(),assignments=[];for(const a of ref.assignments){const pair=a?.grade+':'+a?.key,g=grades.find(x=>x.grade===a?.grade);if(!accounts.has(a?.account)||teacher&&a.account!==account.id||!g||!g.lessons.some(row=>row.includes(a.key))||pairs.has(pair))throw timetableError();pairs.add(pair);assignments.push({account:a.account,grade:a.grade,key:a.key});}
 if(teacher&&grades.some(g=>g.lessons.some(row=>row.some(k=>k!==null&&!assignments.some(a=>a.grade===g.grade&&a.key===k&&a.account===account.id)))))throw timetableError();
 if(!grades.length)return null;
 const roster=[...accounts.values()].filter(a=>a.role==='teacher'&&assignments.some(x=>x.account===a.id)&&safe(a.name,200)&&a.name!==a.id).map(a=>({id:a.id,name:a.name,color:/^(?:#[0-9a-f]{6}|hsl\([0-9.]+ 65% 83%\))$/i.test(a.color||'')?a.color:'#c8e9c1'}));
 return {account:{...account},capturedAt:Date.now(),revision:response.revision,kind:teacher?(draft?'draft':'approved'):'central',effective:/^\d{4}-\d{2}-\d{2}$/.test(response.approvedEffective||'')?response.approvedEffective:null,days,periods,subjects,grades,assignments,roster};
}
async function captureTimetable(){
 return opened(async(v,save,g)=>{
  if(v.account.role==='parent')return false;if(v.account.role==='manager'&&(!rawPath()||!window.schoolStorage492))throw timetableError();
  await timetableScope(v,true);
  const r=await fetch('/api/signing/v5-timetable-reference',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok){if(r.status===401||r.status===403)await disableTrust();throw timetableError();}
  const response=await r.json();if(response?.actor!==v.account.id){await disableTrust();throw timetableError();}const p=vettedTimetable(response,v.account);await timetableScope(v,true);
  if(g!==generation)throw timetableError();v.timetableProjection=p;await save();return !!p;
 });
}
async function readTimetable(){
 return opened(async(v,save,g)=>{
  const p=v.timetableProjection;if(!p||!same(p.account,v.account)||!Number.isFinite(p.capturedAt)||Date.now()<p.capturedAt||Date.now()-p.capturedAt>=trustDays)return null;
  await timetableScope(v);if(g!==generation||!secret)throw timetableError();return p;
 });
}

const archiveError=()=>Error('الأرشيف المحفوظ متاح فقط لمدير المدرسة على الجهاز المجهز.');
async function archiveScope(v,requireOnline=false){
 if(v.account?.role!=='manager'||!deviceMode(await record()))throw archiveError();
 if(requireOnline||navigator.onLine)try{await ownerGrant(v.account)}catch(e){if(requireOnline||!e.network)throw e;}
 await nativeDraftSource(v.account,false);
}
const archiveKey=r=>r.record+'@'+r.version;
const ARCHIVE_INDEX='archive-v2-index',ARCHIVE_AUTO_LIMIT=24,ARCHIVE_LIMIT=60,ARCHIVE_BYTES=48*1024*1024,ARCHIVE_FILE=8*1024*1024;
const archiveAAD=(account,part)=>enc.encode(JSON.stringify([dbName,'archive-v2',account.id,account.school,account.role,part]));
async function digestHex(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')}
function archiveMeta(x){
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(x?.record||'')||!Number.isSafeInteger(x.version)||x.version<1||!/^([a-f0-9]{64})$/.test(x.byte_digest||'')||!Number.isSafeInteger(x.bytes)||x.bytes<5||x.bytes>ARCHIVE_FILE||!Number.isFinite(Date.parse(x.created_at)))return null;
 return {record:x.record,version:x.version,digest:x.byte_digest,bytes:x.bytes,createdAt:x.created_at,title:typeof x.title==='string'?x.title.slice(0,160):'مستند معتمد',category:typeof x.category==='string'?x.category.slice(0,40):'document'};
}
async function archiveEncrypt(key,account,part,data){const iv=bytes(12),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:archiveAAD(account,part)},key,data);return {iv,cipher};}
async function archiveDecrypt(key,account,part,row){try{return await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:archiveAAD(account,part)},key,row.cipher)}catch{throw archiveError()}}
async function archiveStorageIds(){const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction('vault','readonly'),r=tx.objectStore('vault').getAllKeys();tx.oncomplete=()=>resolve(new Set(r.result));tx.onerror=tx.onabort=()=>reject(archiveError());})}finally{d.close();}}
async function archiveIndexData(v){
 const raw=await record(undefined,ARCHIVE_INDEX);
 if(!raw)return {version:2,account:v.account,capturedAt:0,availableCount:0,catalog:[],entries:[],excluded:[]};
 const p=JSON.parse(dec.decode(await archiveDecrypt(secret,v.account,'index',raw)));
 if(p.version!==2||!same(p.account,v.account)||!Array.isArray(p.entries)||p.entries.length>ARCHIVE_LIMIT||!Array.isArray(p.catalog)||p.catalog.length>250)throw archiveError();
 const ids=await archiveStorageIds();return {...p,entries:p.entries.filter(x=>ids.has(x.storageId)),excluded:Array.isArray(p.excluded)?p.excluded.filter(x=>typeof x==='string').slice(-250):[]};
}
const archiveBlobPart=x=>'pdf:'+x.storageId+':'+archiveKey(x)+':'+x.digest;
async function commitArchive(v,p,g,blob=null,remove=null){
 const k=secret,trust=await marker();
 if(!k||g!==generation||!trustValid(trust))throw archiveError();
 const packed=await archiveEncrypt(k,v.account,'index',enc.encode(JSON.stringify(p)));
 const dbConn=await db();
 try{await new Promise((resolve,reject)=>{const tx=dbConn.transaction('vault','readwrite'),st=tx.objectStore('vault'),check=st.get(trustKey);
 const timer=setTimeout(()=>{try{tx.abort()}catch{}},5000);
 check.onsuccess=()=>{if(g!==generation||!trustValid(check.result)||check.result.epoch!==trust.epoch){tx.abort();return;}if(blob)st.put(blob.row,blob.id);if(remove)st.delete(remove);st.put(packed,ARCHIVE_INDEX);};
 tx.oncomplete=()=>{clearTimeout(timer);resolve()};tx.onabort=tx.onerror=()=>{clearTimeout(timer);reject(tx.error||archiveError())};
 });}finally{dbConn.close();}
}
function archiveLegacy(v){const p=v.archiveProjection;return p&&same(p.account,v.account)&&Number.isFinite(p.capturedAt)&&Date.now()>=p.capturedAt&&Date.now()-p.capturedAt<trustDays&&Array.isArray(p.entries)?p:null;}
async function archiveStoredBytes(v,x){const row=await record(undefined,x.storageId);if(!row)throw archiveError();const raw=new Uint8Array(await archiveDecrypt(secret,v.account,archiveBlobPart(x),row));if(raw.length!==x.bytes||dec.decode(raw.slice(0,5))!=='%PDF-'||await digestHex(raw)!==x.digest)throw archiveError();return raw;}
function archiveVisible(p){return p.entries.filter(x=>!p.catalog.some(y=>archiveKey(y)===archiveKey(x)&&y.digest!==x.digest)&&Number.isFinite(x.verifiedAt)&&Date.now()>=x.verifiedAt&&Date.now()-x.verifiedAt<trustDays);}
async function archiveRoom(p,size){
 const used=p.entries.reduce((n,x)=>n+x.bytes,0);if(p.entries.length>=ARCHIVE_LIMIT||used+size>ARCHIVE_BYTES)return false;
 try{const e=await navigator.storage?.estimate?.();if(Number.isFinite(e?.quota)&&e.quota>0&&Number.isFinite(e.usage)&&e.quota-e.usage-size<Math.min(16*1024*1024,e.quota*.1))return false;}catch{}
 return true;
}
async function archiveSave(v,p,x,raw,g){
 if(raw.byteLength!==x.bytes||dec.decode(new Uint8Array(raw,0,5))!=='%PDF-'||await digestHex(raw)!==x.digest)throw Error('لم تتطابق النسخة مع بصمة المستند المعتمد.');
 if(!await archiveRoom(p,raw.byteLength))throw Error('بلغ الجهاز حد الأرشيف المحفوظ. بقيت الملفات السابقة محفوظة.');
 const entry={...x,storageId:'archive-v2-pdf-'+crypto.randomUUID(),verifiedAt:Date.now()};
 const sealed=await archiveEncrypt(secret,v.account,archiveBlobPart(entry),raw);
 const next={...p,entries:[...p.entries,entry],excluded:(p.excluded||[]).filter(k=>k!==archiveKey(x))};
 await commitArchive(v,next,g,{id:entry.storageId,row:sealed});return next;
}
async function captureArchive(options={}){
 return opened(async(v,save,g)=>{
  await archiveScope(v,true);
  const params=new URLSearchParams({extended:'1'});if(options?.record&&Number.isSafeInteger(options.version)){params.set('record',options.record);params.set('version',String(options.version));}const rr=await fetch('/api/signing/offline/archive?'+params,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)});if(!rr.ok){if(rr.status===401||rr.status===403)await disableTrust();throw archiveError()}
  const result=await rr.json(),rows=Array.isArray(result)?result:result?.entries;if(!Array.isArray(rows)||rows.length>250)throw archiveError();
  const catalog=[],seen=new Set();for(const row of rows){const x=archiveMeta(row);if(x&&!seen.has(archiveKey(x))){seen.add(archiveKey(x));catalog.push(x)}}
  let p=await archiveIndexData(v),legacy=archiveLegacy(v);
  const now=Date.now(),availableCount=Array.isArray(result)?catalog.length:result.eligibleCount;
  if(!Number.isSafeInteger(availableCount)||availableCount<catalog.length)throw archiveError();
  // Refresh authorization/digest for the exact approved versions in the current server catalog.
  p={...p,capturedAt:now,availableCount,catalog,entries:p.entries.map(x=>catalog.some(y=>archiveKey(y)===archiveKey(x)&&y.digest===x.digest&&y.bytes===x.bytes)?{...x,verifiedAt:now}:x)};
  await commitArchive(v,p,g);
  // Migrate previously prepared exact documents without another private network download.
  if(legacy){let migrated=true,migrationIssue=false;for(const x of legacy.entries){if(p.excluded?.includes(archiveKey(x))){migrated=false;continue;}
   const existing=p.entries.find(y=>archiveKey(y)===archiveKey(x)&&y.digest===x.digest&&y.bytes===x.bytes);
   if(existing){try{await archiveStoredBytes(v,existing)}catch{migrated=false;migrationIssue=true;if(!secret||g!==generation)throw archiveError()}continue;}
   const meta=catalog.find(y=>archiveKey(y)===archiveKey(x)&&y.digest===x.digest&&y.bytes===x.bytes);if(!meta||!x.pdf){migrated=false;continue;}
   try{const raw=Uint8Array.from(atob(x.pdf),c=>c.charCodeAt(0));p=await archiveSave(v,p,meta,raw.buffer,g);const stored=p.entries.find(y=>archiveKey(y)===archiveKey(x)&&y.digest===x.digest);if(!stored)throw archiveError();await archiveStoredBytes(v,stored)}catch{migrated=false;migrationIssue=true;if(!secret||g!==generation)throw archiveError()}
  }if(migrated){delete v.archiveProjection;await save();}if(!!p.migrationIssue!==migrationIssue){p={...p,migrationIssue};await commitArchive(v,p,g);}}

  const target=options?.record&&Number.isSafeInteger(options.version)?catalog.find(x=>x.record===options.record&&x.version===options.version):null;
  if(options?.record&&!target)throw Error('هذا الإصدار غير متاح في فهرس الجهاز؛ حدّث الفهرس أثناء الاتصال.');
  const selected=target?[target]:catalog.slice(0,options?.more===true?catalog.length:ARCHIVE_AUTO_LIMIT),deadline=Date.now()+6000;let added=0,skipped=0,full=false;
  for(const x of selected){if(added>=4||Date.now()>=deadline)break;if(p.entries.some(y=>archiveKey(y)===archiveKey(x))){if(target&&p.entries.some(y=>archiveKey(y)===archiveKey(x)&&y.digest!==x.digest))throw Error('بصمة هذا الإصدار تغيرت؛ افتح السجل المركزي للتحقق.');continue;}if(!target&&p.excluded?.includes(archiveKey(x)))continue;
   if(!await archiveRoom(p,x.bytes)){full=true;skipped++;if(target)break;continue;}
   try{
    const res=await fetch('/api/signing/records/'+encodeURIComponent(x.record)+'/pdf?version='+x.version,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(Math.max(1,deadline-Date.now()))});
    if(res.status===401){await disableTrust();throw archiveError()}
    if(!res.ok||!res.headers.get('content-type')?.includes('application/pdf')){skipped++;continue;}
    const raw=await res.arrayBuffer();await archiveScope(v,true);p=await archiveSave(v,p,x,raw,g);added++;
   }catch(e){if(!secret||g!==generation)throw e;skipped++;if(e.name==='QuotaExceededError'||/حد الأرشيف/.test(e.message||''))full=true;if(target)throw e}
  }
  if(!!p.blockedByQuota!==full){p={...p,blockedByQuota:full};await commitArchive(v,p,g);}return {count:archiveVisible(p).length+(archiveLegacy(v)?.entries||[]).filter(x=>!p.excluded?.includes(archiveKey(x))&&!p.entries.some(y=>archiveKey(y)===archiveKey(x)&&y.digest===x.digest)).length,capturedAt:p.capturedAt,availableCount,added,skipped,full};
 });
}
async function readArchive(){
 return opened(async(v,save,g)=>{await archiveScope(v);const p=await archiveIndexData(v),old=archiveLegacy(v);if(g!==generation||!secret)throw archiveError();if(!p.capturedAt&&!old)return null;
 const entries=archiveVisible(p).map(({storageId,verifiedAt,...x})=>({...x,localCopy:true}));
 for(const x of old?.entries||[])if(!p.excluded?.includes(archiveKey(x))&&!p.catalog.some(y=>archiveKey(y)===archiveKey(x)&&y.digest!==x.digest)&&!entries.some(y=>archiveKey(y)===archiveKey(x)&&y.digest===x.digest)){const {pdf,...meta}=x;entries.push({...meta,localCopy:true});}
 const current=p.capturedAt&&Date.now()-p.capturedAt<trustDays;
 const legacyBytes=(old?.entries||[]).reduce((n,x)=>n+(Number.isSafeInteger(x.bytes)&&x.bytes>0?x.bytes:0),0),storedBytes=p.entries.reduce((n,x)=>n+x.bytes,0)+legacyBytes,available=current?p.catalog.filter(x=>!entries.some(y=>archiveKey(y)===archiveKey(x)&&y.digest===x.digest)):[],autoPending=current&&!p.blockedByQuota&&entries.length<ARCHIVE_LIMIT&&p.catalog.slice(0,ARCHIVE_AUTO_LIMIT).some(x=>x.bytes+storedBytes<=ARCHIVE_BYTES&&!p.excluded?.includes(archiveKey(x))&&!p.entries.some(y=>archiveKey(y)===archiveKey(x)));return {capturedAt:p.capturedAt||old?.capturedAt,entries,availableCount:current?p.availableCount:null,maxBytes:ARCHIVE_BYTES,maxEntries:ARCHIVE_LIMIT,storedBytes,legacyBytes,available,autoPending,quotaFull:!!p.blockedByQuota,migrationIssue:!!p.migrationIssue};});
}
async function readArchivePdf(recordId,version){
 return opened(async(v,save,g)=>{await archiveScope(v);const p=await archiveIndexData(v);let x=archiveVisible(p).find(x=>x.record===recordId&&x.version===version),raw;
 if(x){try{raw=await archiveStoredBytes(v,x)}catch{const old=archiveLegacy(v)?.entries.find(y=>y.record===x.record&&y.version===x.version&&y.digest===x.digest&&y.bytes===x.bytes);if(!old?.pdf||!secret||g!==generation)throw archiveError();raw=Uint8Array.from(atob(old.pdf),c=>c.charCodeAt(0));}}
 else{x=archiveLegacy(v)?.entries.find(x=>x.record===recordId&&x.version===version);if(!x?.pdf||p.excluded?.includes(archiveKey(x))||p.catalog.some(y=>archiveKey(y)===archiveKey(x)&&y.digest!==x.digest))throw archiveError();raw=Uint8Array.from(atob(x.pdf),c=>c.charCodeAt(0));}
 if(raw.length!==x.bytes||dec.decode(raw.slice(0,5))!=='%PDF-'||await digestHex(raw)!==x.digest||g!==generation||!secret)throw archiveError();
 const pdf=await new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(String(f.result).split(',')[1]);f.onerror=reject;f.readAsDataURL(new Blob([raw],{type:'application/pdf'}))});
 if(g!==generation||!secret)throw archiveError();return {record:x.record,version:x.version,title:x.title,pdf};});
}
async function removeArchivePdf(recordId,version){
 return opened(async(v,save,g)=>{await archiveScope(v);const p=await archiveIndexData(v),x=p.entries.find(x=>x.record===recordId&&x.version===version),legacy=archiveLegacy(v),old=legacy?.entries.find(x=>x.record===recordId&&x.version===version);if(!x&&!old)throw archiveError();
 // Explicit user removal only: discard the same version from the legacy queue
 // first (if present), preserving every other draft and PDF. A successful
 // encrypted index tombstone prevents automatic preparation from restoring it.
 if(old){v.archiveProjection={...legacy,entries:legacy.entries.filter(y=>y.record!==recordId||y.version!==version)};await save();}
 const key=archiveKey(x||old);await commitArchive(v,{...p,entries:p.entries.filter(y=>y!==x),excluded:[...new Set([...(p.excluded||[]),key])].slice(-250),blockedByQuota:false},g,null,x?.storageId||null);return true;});
}
function form(payload,role){if(!payload||!Object.hasOwn(forms,payload.action))throw Error('هذا الإجراء غير مدعوم دون اتصال');const {action}=payload;if((action==='parent-reply')!==(role==='parent')||action==='submit'&&role!=='teacher')throw Error('هذا الإجراء غير متاح لهذه البوابة');const data={action};for(const k of forms[action])if(Object.hasOwn(payload,k))data[k]=payload[k];if(!/^\d{4}-\d{2}-\d{2}$/.test(data.date||''))throw Error('التاريخ مطلوب');if(action==='parent-reply'?typeof data.noticeId!=='string':!Number.isSafeInteger(data.version)||!data.student)throw Error('مرجع النسخة المعروضة مطلوب ليُرسل الحفظ بأمان');if(action==='submit'&&!(typeof data.expectedWorkflowRevision==='string'||data.expectedWorkflowRevision===null))throw Error('مرجع المتابعة مطلوب');return data;}
function lock(){secret=null;generation++;}
window.addEventListener('pagehide',lock);
if(navigator.serviceWorker)navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='hani-offline-device-locked'){if(e.data.role&&window.HaniRoleSession?.role&&e.data.role!==window.HaniRoleSession.role)return;lock();window.dispatchEvent(new Event('hani-offline-device-locked'));}});
window.HaniOfflineQueue=Object.freeze({lock,prepareDevice,unlockDevice,isOpen:()=>!!secret,

 captureTimetable, timetable:readTimetable,captureArchive,archiveIndex:readArchive,archivePdf:readArchivePdf,removeArchivePdf,
 async captureOwnerDrafts(){return opened(async(v,save)=>{if(!rawPath()||!window.schoolStorage492)throw ownerDraftError();const native=await ownerDraftScope(v,{requireOnline:true,source:true});await ownerGrant(v.account);const response=await fetch('/api/signing/legacy-stage/bindings',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});if(!response.ok)throw ownerDraftError();const links=await response.json();await ownerGrant(v.account);const teachers=native.teachers.map(p=>{const found=(links.bindings||[]).filter(x=>x.source===p.id&&x.active===true);return found.length===1?{...p,target:found[0].target}:p});v.ownerDraftProjection={account:{...v.account},capturedAt:Date.now(),sourceRevision:native.centralRevision,localRevision:native.localRevision,teachers};if(!Array.isArray(v.ownerDraftItems))v.ownerDraftItems=[];await save();return true;})},
 async ownerDrafts(){return opened(async(v,save,g)=>{if(v.account?.role!=='manager'||!v.ownerDraftProjection)return null;await ownerDraftScope(v);if(g!==generation)throw Error('أُغلق الطابور');return {teachers:v.ownerDraftProjection.teachers,capturedAt:v.ownerDraftProjection.capturedAt,drafts:(v.ownerDraftItems||[]).map(x=>({...x}))}})},
 async saveOwnerDraft(p){return opened(async(v,save)=>{await ownerDraftScope(v);const list=v.ownerDraftItems||[],fields=ownerDraftFields(p,v.ownerDraftProjection.teachers),old=p.id?list.find(x=>x.id===p.id):null;if(p.id&&!old)throw Error('لم تعد المسودة موجودة');if(old&&old.kind!==fields.kind)throw Error('نوع المسودة ثابت');if(old?.kind==='absence'&&old.syncState&&!['pending'].includes(old.syncState))throw Error('هذه المسودة بانتظار تأكيد الخادم أو وصلت إليه؛ راجعها بدل استبدال البيانات');if(!old&&list.length>=40)throw Error('بلغت الحد المسموح للمسودات المحلية');const now=new Date().toISOString(),item={id:old?.id||crypto.randomUUID(),...fields,created:old?.created||now,updated:now,...(fields.kind==='absence'?{syncState:'pending'}:{})};v.ownerDraftItems=old?list.map(x=>x.id===old.id?item:x):[...list,item];await save();return item.id})},
 async removeOwnerDraft(id){return opened(async(v,save)=>{await ownerDraftScope(v);const list=v.ownerDraftItems||[],item=list.find(x=>x.id===id);if(!item)throw Error('لم تعد المسودة موجودة');if(item.kind==='absence'&&['sending','synced','conflict','blocked'].includes(item.syncState)){if(!navigator.onLine)throw Error('اتصل بالخادم قبل إلغاء مسودة قد وصلت إليه');try{const result=await ownerDraftRequest(v.account,'',{action:'cancel',id:item.id});if(result?.item?.id!==id||result.item.status!=='cancelled')throw Error('لم يؤكد الخادم إلغاء المسودة');}catch(e){if(e.status!==404)throw e;}}v.ownerDraftItems=list.filter(x=>x.id!==id);await save();})},
 async retryOwnerDraft(id){return opened(async(v,save)=>{await ownerDraftScope(v,{requireOnline:true});const item=(v.ownerDraftItems||[]).find(x=>x.id===id&&x.kind==='absence');if(!item||!['conflict','blocked','sending'].includes(item.syncState))throw Error('لا توجد مسودة معلقة لإعادة المحاولة');item.syncState='pending';delete item.syncError;await save();})},
 async reviewOwnerDraft(id){return opened(async(v,save)=>{if(!rawPath()||!window.schoolStorage492)throw Error('افتح منظومتي المدرسية الأصلية بالحساب نفسه ثم افتح المسودات من طابور العمل دون إنترنت');await ownerDraftScope(v,{requireOnline:true});const native=await ownerDraftScope(v,{requireOnline:true,source:true});const item=(v.ownerDraftItems||[]).find(x=>x.id===id);if(!item)throw Error('لم تعد المسودة موجودة');if(item.kind==='absence'&&item.syncState==='sent')throw Error('أرسلت المساءلة بالفعل؛ افتح المستند الفعلي');ownerDraftFields(item.kind==='absence'?{...item,sendIntent:undefined}:item,native.teachers);const response=await fetch('/api/signing/legacy-stage',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});if(!response.ok)throw Error('لم يتم التحقق من السجل الحالي في مرفقي');const central=await response.json();if(!Number.isSafeInteger(central.revision)||!central.payload)throw Error('تعذر تأكيد النسخة المركزية');if(item.kind==='absence'&&central.payload.staff?.filter(x=>String(x.id)===item.teacher&&x.active!==false).length!==1)throw Error('لم يؤكد مرفقي هذا المعلم بالمعرف نفسه؛ راجع المزامنة قبل فتح نموذج الغياب.');if(item.kind==='letter'&&central.payload.letters?.some(x=>String(x.id)===item.id))throw Error('يوجد خطاب رسمي بالمعرّف نفسه؛ لا تعد إصداره. راجع السجل الأصلي.');await ownerGrant(v.account);item.reviewedAt=new Date().toISOString();await save();return {...item,teacherName:native.teachers.find(x=>x.id===item.teacher)?.name};})},
 async mode(){return locked(async()=>{const row=await record();return !row?'none':deviceMode(row)?'device':'legacy';})},
 async safeReload(account){return locked(async()=>{const row=await record();if(!row)return true;if(!deviceMode(row))return false;const v=await readDevice(row);return same(v.account,account)&&!(v.items||[]).some(x=>x.state!=='confirmed')&&!(v.ownerDraftItems||[]).some(x=>x.kind!=='absence'||x.syncState!=='sent');});},
 async guardLogout(account){lock();return locked(async()=>{if(!navigator.onLine||!same(account,await verify()))throw Error('تعذر تأكيد الحساب الحالي. لم يتم تسجيل الخروج.');const row=await record();if(deviceMode(row)){const v=await readDevice(row);if(same(v.account,account)){const pending=(v.items||[]).some(x=>x.state!=='confirmed')||(v.ownerDraftItems||[]).some(x=>x.kind!=='absence'||x.syncState!=='sent');if(pending)throw Error('لديك عمليات أو مسودات محفوظة تحتاج إرسالاً أو مراجعة. افتح طابور العمليات من الإعدادات ثم أعد تسجيل الخروج. لم تُحذف أي بيانات.');}}await disableTrust();return true;});},
 async suspendDevice(){lock();return locked(async()=>{await disableTrust();});},
 async hasVault(){return locked(async()=>!!(await record()));},
 async enroll(pass){return locked(async()=>{if(await record())throw Error('هذا الجهاز مرتبط بطابور سابق. افتح القفل أولًا.');const g=generation,account=await verify(),r=await fetch(endpoint+'?date='+encodeURIComponent(today()),{haniAcademicScope:false,credentials:'same-origin',cache:'no-store',redirect:'error'});if(!r.ok||!(await r.json()).offlineReplay)throw Error('لم يفعّل الخادم الاستئناف الآمن لهذا الحساب');if(!same(account,await verify()))throw Error('تغير الحساب');const salt=bytes(16),k=await keyFor(pass,salt);await save({account,items:[]},salt,k,g);if(g===generation)secret=k;});},
 async unlock(pass){lock();return locked(async()=>{const g=generation,r=await record();if(!r)throw Error('لم يسجل هذا الجهاز بعد');if(deviceMode(r))throw Error('استخدم فتح الجهاز دون عبارة إضافية');const k=await keyFor(pass,r.salt);await decrypt(r,k);if(g!==generation)throw Error('أُغلق الطابور');secret=k;});},
 snapshot(){return opened(v=>v.snapshot&&Date.now()-v.snapshot.capturedAt<7*86400000?v.snapshot:null);},
 capture(date){return opened(async(v,save)=>{
 if(date!==today())throw Error('يُتاح تجهيز تاريخ اليوم فقط');if(v.items.some(i=>i.state!=='confirmed'))throw Error('أرسل العمليات المعلقة أو عالج التعارض قبل تجهيز كشف جديد');if(!same(v.account,await verify()))throw Error('تغير الحساب');
 const read=async path=>{const r=await fetch('/api/signing'+path,{haniAcademicScope:false,cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('تعذر تجهيز نسخة اليوم');return r.json()};
 const [w,r,planResponse]=await Promise.all([read('/attendance/period-workflow?date='+encodeURIComponent(date)),v.account.role==='teacher'?read('/attendance/lessons?date='+encodeURIComponent(date)):v.account.role==='manager'?read('/attendance?date='+encodeURIComponent(date)):Promise.resolve([]),['manager','teacher'].includes(v.account.role)?fetch(recordEndpoint,{haniAcademicScope:false,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)}).catch(()=>null):Promise.resolve(null)]);
 if(!w.offlineReplay)throw Error('الخادم لم يؤكد تفعيل الاستئناف الآمن.');
 const selectFields=x=>({participation:x?.participation,homework:x?.homework,recitation:x?.recitation,note:x?.note,lateMinutes:x?.lateMinutes,attendanceStatus:x?.attendanceStatus});
 const rows=v.account.role==='manager'?r.flatMap(({state,version})=>(state?.slots||[]).filter(s=>s.period>=1&&s.period<=7).map(s=>({student:state.student,name:state.profile?.name||state.student,grade:state.profile?.grade,section:state.profile?.section,version,period:s.period,subject:s.subject,status:s.status,locked:s.teacher!==v.account.id||!!state.leave||!!state.dayDecision}))):v.account.role==='teacher'?r.flatMap(l=>(l.students||[]).map(s=>{const item=w.items?.find(a=>a.teacher===v.account.id&&a.student===s.student&&a.period===l.period&&a.grade===l.grade&&a.section===l.section);return {student:s.student,name:s.name,grade:l.grade,section:l.section,version:s.version,period:l.period,subject:l.subject,status:s.status,locked:!!s.attendanceLocked,waiting:!!l.waiting,fields:selectFields(item?.fields),revision:item?String(item.revision):null,workflowStatus:item?.status||null};}).filter(s=>s.revision!=='undefined'&&(!s.workflowStatus||s.workflowStatus==='submitted'))):(w.items||[]).filter(a=>a.status==='parent-notified'&&a.id).map(a=>({noticeId:a.id,student:a.student,name:a.studentName||a.student,period:a.period,fields:selectFields(a.fields),notice:String(a.fields?.note||''),requiresSignature:a.requiresSignature===true}));
 // The server advertises the narrow sequential replay capability and returns
 // only verified bound teachers or personal next-stage tasks.
 let sequential=null;
 if(['manager','teacher'].includes(v.account.role)){
  try{
   if(planResponse?.ok){const plan=await planResponse.json();if(plan.offlineReplay===true&&plan.role===v.account.role){
    if(v.account.role==='manager'&&Array.isArray(plan.teachers))sequential={teachers:plan.teachers.filter(x=>typeof x.account==='string'&&typeof x.displayName==='string').slice(0,250).map(x=>({account:x.account,displayName:x.displayName})),records:[]};
    if(v.account.role==='teacher'&&Array.isArray(plan.records)){
     const records=[];let previewBytes=0;const previewDeadline=Date.now()+6500;
     for(const r of plan.records.slice(0,24)){
      if(typeof r.id!=='string'||!Number.isSafeInteger(r.version)||typeof r.body!=='string'||typeof r.slot!=='string')continue;
      let preview=null;
      // Every personal signature requires its exact current, full PDF. Keep
      // unsupported or unavailable requests visible, but never enable signing.
      if(Date.now()<previewDeadline&&previewBytes<7500000){try{const res=await fetch('/api/signing/records/'+encodeURIComponent(r.id)+'/preview-pdf?version='+r.version,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(Math.max(1,previewDeadline-Date.now()))});if(res.ok&&res.headers.get('content-type')?.includes('application/pdf')){const blob=await res.blob();if(blob.size>0&&blob.size<=2500000&&previewBytes+blob.size<=7500000&&await blob.slice(0,5).text()==='%PDF-'){const value=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob)});if(value){preview=value;previewBytes+=blob.size}}}}catch{}}
      records.push({id:r.id,version:r.version,body:r.body,slot:r.slot,accountability:r.accountability||null,transactionNumber:r.transactionNumber||null,...(preview?{preview}:{})});
     }
     sequential={teachers:[],records,omitted:Math.max(0,plan.records.length-records.length)+records.filter(r=>!r.preview).length};
    }
   }}
  }catch{}
 }
 if(!same(v.account,await verify()))throw Error('تغير الحساب');
 v.snapshot={date,role:v.account.role,rows,capturedAt:Date.now(),...(sequential?{sequential}:{})};await save();return v.snapshot;
 });},
 list(){return opened(v=>({account:v.account,ownerDraftSummary:ownerDraftSummary(v),returnPath:v.returnPath==='/api/signing/v5-original/index.html'?v.returnPath:'/hani-portal.html',items:v.items.map(({id,created,state,data})=>({id,created,state,action:data.action,...(data.recordId?{recordId:data.recordId}:{}),...(data.action==='record-create'&&data.body?{label:data.body.slice(0,120)}:{})}))}));},
 enqueue(payload){return opened(async(v,save)=>{
 if(['record-create','record-sign'].includes(payload?.action)){
  const snap=v.snapshot,seq=snap?.sequential;if(!seq||Date.now()-snap.capturedAt>=trustDays)throw Error('جهّز نسخة حديثة من الطلبات أثناء الاتصال');
  if(v.items.filter(i=>i.state!=='confirmed').length>=50)throw Error('الطابور ممتلئ');
  const id=crypto.randomUUID();let data;
  if(payload.action==='record-create'){
   if(v.account.role!=='manager'||!seq.teachers.some(t=>t.account===payload.teacher))throw Error('المعلم غير مرتبط بالنسخة المحفوظة');
   const body=String(payload.body||'').trim();if(!body||body.length>4000)throw Error('اكتب طلب التوقيع بحد أقصى ٤٠٠٠ حرف');
   data={action:'record-create',recordId:'offline-request-'+id.toLowerCase(),teacher:payload.teacher,body};
  }else{
   if(v.account.role!=='teacher')throw Error('الرد والتوقيع الشخصي للمعلم فقط');
   const r=seq.records.find(x=>x.id===payload.recordId&&x.version===payload.version&&x.slot===payload.slot);if(!r)throw Error('لم يتم تجهيز النسخة المحددة من الطلب');
   if(v.items.some(i=>i.state!=='confirmed'&&i.data.recordId===r.id))throw Error('هذا الطلب محفوظ بالفعل في الطابور');
   if(!payload.ink||payload.ink.version!==1||!Array.isArray(payload.ink.strokes)||!payload.ink.strokes.length)throw Error('ارسم توقيعك الشخصي أولاً');
   if(!r.preview)throw Error('لم تُجهز النسخة الكاملة PDF لهذا الطلب؛ افتحه أثناء الاتصال.');
   const reply=r.accountability?String(payload.reply||'').trim():null;if(r.accountability&&(!reply||reply.length>2000))throw Error('راجع المستند المحفوظ واكتب إفادتك');
   data={action:'record-sign',recordId:r.id,version:r.version,slot:r.slot,ink:payload.ink,...(r.accountability?{reply,replyAttachments:payload.replyAttachments||[]}: {})};
  }
  v.items.push({id,data,created:new Date().toISOString(),state:'pending'});await save();return id;
 }
 const data=form(payload,v.account.role);if(!v.snapshot||v.snapshot.date!==data.date||Date.now()-v.snapshot.capturedAt>=7*86400000)throw Error('جهّز نسخة متابعة حديثة أولًا');if(v.items.filter(i=>i.state!=='confirmed').length>=50)throw Error('الطابور ممتلئ');const prior=v.items.filter(i=>i.state!=='confirmed'&&(data.student&&i.data.student===data.student&&i.data.date===data.date||data.noticeId&&i.data.noticeId===data.noticeId));
 if(prior.some(i=>i.state==='conflict'||i.state==='blocked'||data.noticeId||i.data.period===data.period||['mark-day','mark-leave'].includes(i.data.action)||['mark-day','mark-leave'].includes(data.action)))throw Error('توجد عملية محفوظة لهذا الإجراء أو تعارض. أرسلها أو عالجها أولًا.');
 if(data.student){const row=v.snapshot.rows.find(x=>x.student===data.student&&(!data.period||x.period===data.period)&&(v.account.role!=='manager'||!x.locked));if(!row||row.version!==data.version)throw Error('تغيرت نسخة الطالب؛ أعد عرض كشف اليوم');data.version=row.version+prior.filter(i=>i.data.action==='mark'||i.data.action==='mark-day'||i.data.action==='mark-leave'||i.data.action==='submit'&&i.data.attendanceStatus!==undefined).length}
 const id=crypto.randomUUID();v.items.push({id,data,created:new Date().toISOString(),state:'pending'});await save();return id;});},
 discard(id){return opened(async(v,save)=>{const item=v.items.find(x=>x.id===id);if(item?.state==='sending')throw Error('لا تحذف عملية ربما وصلت للخادم؛ أعد المحاولة للتحقق');if(item?.data.student&&v.items.some(i=>i.id!==id&&i.state!=='confirmed'&&i.data.student===item.data.student&&i.data.date===item.data.date&&i.data.version>item.data.version))throw Error('ألغ العمليات التابعة الأحدث أولًا حتى لا تختلف النسخ');v.items=v.items.filter(i=>i.id!==id);await save();});},
 flush(){return opened(async(v,save,g)=>{let confirmed=0;for(const i of v.items){if(i.state==='confirmed')continue;if(['blocked','conflict'].includes(i.state))break;let actor;try{actor=await verify()}catch(e){if(!e.network&&deviceMode(await record()))await disableTrust();throw e;}if(!same(v.account,actor)||g!==generation){if(deviceMode(await record()))await disableTrust();throw Error('لم يُرسل شيء بالحساب المختلف؛ افتح البوابة بالحساب المرتبط');}i.state='sending';await save();if(g!==generation)break;let r;try{
 const replay={key:i.id,actor:v.account.id,school:v.account.school,role:v.account.role};let target=endpoint,payload;
 if(i.data.action==='record-create'){target='/api/signing/records';payload={id:i.data.recordId,body:i.data.body,slots:[{id:'teacher',account:i.data.teacher,role:'teacher'}],replay};}
 else if(i.data.action==='record-sign'){target='/api/signing/records/'+encodeURIComponent(i.data.recordId)+'/sign';payload={version:i.data.version,slot:i.data.slot,ink:i.data.ink,method:'remote',size:1,...(i.data.reply!==undefined?{reply:i.data.reply,replyAttachments:i.data.replyAttachments}:{}),replay};}
 else{const {expectedWorkflowRevision,...body}=i.data;payload={...body,replay:{...replay,...(i.data.action==='parent-reply'?{expectedStatus:'parent-notified'}:{}),...(i.data.action==='submit'?{expectedWorkflowRevision}:{})}};}
 r=await fetch(target,{haniAcademicScope:false,method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
 }catch{break;}
 if(r.ok&&r.headers.get('content-type')?.includes('application/json')){const ack=await r.json();if(ack.operationKey!==i.id)throw Error('لم يؤكد الخادم معرّف العملية');const d=i.data;if(d.action==='record-sign'&&v.snapshot?.sequential)v.snapshot.sequential.records=v.snapshot.sequential.records.filter(x=>x.id!==d.recordId);if(v.snapshot?.date===d.date){if(d.noticeId)v.snapshot.rows=v.snapshot.rows.filter(x=>x.noticeId!==d.noticeId);if(d.student){const increments=d.action==='mark'||d.action==='mark-day'||d.action==='mark-leave'||d.action==='submit'&&d.attendanceStatus!==undefined;for(const row of v.snapshot.rows.filter(x=>x.student===d.student)){if(increments)row.version=d.version+1;if(row.period===d.period&&(d.status||d.attendanceStatus))row.status=d.status||d.attendanceStatus;}if(d.action==='submit')v.snapshot.rows=v.snapshot.rows.filter(x=>x.student!==d.student||x.period!==d.period);if(['mark-day','mark-leave'].includes(d.action))v.snapshot.rows=v.snapshot.rows.filter(x=>x.student!==d.student)}}i.state='confirmed';i.data={action:d.action};confirmed++;await save();continue;}
 if(r.status===409){i.state='conflict';await save();}else if([400,403,404,422].includes(r.status)){i.state='blocked';await save();}break;
 }const old=v.items.filter(i=>i.state==='confirmed').slice(0,-50);if(old.length){v.items=v.items.filter(i=>!old.includes(i));await save()}const owner=await flushOwnerAbsences(v,save,g);return {confirmed,...(owner.ownerChanged?owner:{})};});}
});

const offlineURL='/hani-offline.html';
let preparing=false,preparationHost=null,inlinePanel=null,inlineOpening=false,inlineFlushing=false;
const scriptLoads=new Map();
function loadPublic(path,ready){
 if(ready())return Promise.resolve();
 if(scriptLoads.has(path))return scriptLoads.get(path);
 const p=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=path;script.onload=()=>ready()?resolve():reject(Error('تعذر فتح ملف التشغيل المحفوظ'));script.onerror=()=>reject(Error('هذا الجهاز يحتاج تجهيز ملفات التشغيل أثناء الاتصال'));document.head.append(script);});
 scriptLoads.set(path,p);p.catch(()=>scriptLoads.delete(path));return p;
}
function summarize(items){return {pending:items.filter(x=>x.state==='pending'||x.state==='sending').length,needsReview:items.filter(x=>x.state==='conflict'||x.state==='blocked').length,confirmed:items.filter(x=>x.state==='confirmed').length};}
function notifySummary(summary){window.dispatchEvent(new CustomEvent('hani-offline-queue-summary',{detail:summary}));}
async function openInlineWorkspace(){
 if(inlineOpening||inlinePanel?.open)return;
 if(preparing){return;}
 inlineOpening=true;
 const q=window.HaniOfflineQueue,make=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
 const dialog=make('dialog');dialog.id='hani-inline-offline';dialog.dir='rtl';dialog.setAttribute('aria-label','متابعة اليوم وطابور العمل دون اتصال');dialog.style.cssText='width:min(880px,94vw);max-width:94vw;height:auto;max-height:86dvh;overflow:auto;border:2px solid #a1192e;border-radius:14px;background:#fff7f8;color:#521223;padding:16px;box-sizing:border-box';
 const close=make('button','إغلاق والعودة إلى مكانك');close.type='button';close.setAttribute('aria-label','إغلاق');close.onclick=()=>dialog.close();
 const title=make('h2','متابعة اليوم وطابور العمليات'),note=make('p','البيانات المؤهلة المحفوظة فقط. الاعتماد النهائي، الأرشيف الكامل وإجراءات الخادم الأخرى تحتاج اتصالاً.');const state=make('p','جارٍ فتح النسخة المشفرة…');state.setAttribute('role','status');const counts=make('p'),items=make('ul'),view=make('div');view.id='haniInlineOfflineWorkspace';
 dialog.append(close,title,note,state,counts,items,view);document.body.append(dialog);inlinePanel=dialog;
 const names={'record-create':'طلب توقيع','record-sign':'توقيع أو إفادة','mark':'حضور الحصة','mark-day':'حضور اليوم','mark-leave':'استئذان','submit':'متابعة الطالب','parent-reply':'إفادة ولي الأمر'};
 async function update(){
  if(!dialog.open||!q.isOpen())return;
  const stateList=await q.list(),list=stateList.items,summary=summarize(list);summary.pending+=stateList.ownerDraftSummary?.pending||0;summary.needsReview+=stateList.ownerDraftSummary?.review||0;summary.confirmed+=stateList.ownerDraftSummary?.sent||0;
  if(!dialog.open)return;
  counts.textContent='بانتظار الإرسال: '+summary.pending+' | تحتاج مراجعة: '+summary.needsReview+' | أكد الخادم: '+summary.confirmed;notifySummary(summary);
  items.replaceChildren();for(const item of list){const li=make('li',(names[item.action]||'مسودة')+' — '+({pending:'محفوظ محليًا',sending:'بانتظار تأكيد الخادم',confirmed:'أكد الخادم',blocked:'يحتاج مراجعة',conflict:'تعارض'}[item.state]||'غير مؤكد'));if(item.state==='pending'){const discard=make('button','إلغاء المسودة المحلية');discard.type='button';discard.onclick=async()=>{if(confirm('إلغاء المسودة المحلية؟ لا يلغي ذلك أي إجراء وصل للخادم.'))try{await q.discard(item.id);await update();}catch(e){state.textContent=e.message}};li.append(discard)}items.append(li);}
 }
 async function flushInline(){
  if(inlineFlushing||!dialog.open||!navigator.onLine||document.documentElement.dataset.haniNetwork==='offline'||!q.isOpen())return;
  inlineFlushing=true;try{const result=await q.flush();if(dialog.open&&q.isOpen()){await update();if(result.confirmed||result.ownerChanged){state.textContent='أكد الخادم '+(result.confirmed||0)+' عملية، '+(result.ownerSynced||0)+' مسودة غياب للمراجعة، و'+(result.ownerSent||0)+' مساءلة مرسلة.';window.dispatchEvent(new Event('hani-owner-drafts-synced'));}}}catch(e){if(dialog.open)state.textContent=e.message||'لم يُرسل الطابور؛ تبقى المسودات محفوظة.';}finally{inlineFlushing=false;}
 }
 const changed=()=>{void update().catch(e=>{if(dialog.open)state.textContent=e.message});if(navigator.onLine)void flushInline();};
 const reconnected=()=>void flushInline();
 const lockInline=()=>{if(dialog.open)dialog.close();};
 const hidden=()=>{if(document.hidden)lockInline();};
 const cleanup=()=>{q.lock();if(inlinePanel===dialog)inlinePanel=null;window.HaniOfflineWorkspace?.unmount(view);view.replaceChildren();items.replaceChildren();dialog.remove();window.removeEventListener('hani-offline-changed',changed);window.removeEventListener('hani-owner-drafts-changed',changed);window.removeEventListener('online',reconnected);window.removeEventListener('hani-network-restored',reconnected);window.removeEventListener('hani-offline-device-locked',lockInline);document.removeEventListener('visibilitychange',hidden);if(navigator.onLine)void resumePending();};
 dialog.addEventListener('close',cleanup,{once:true});dialog.showModal();
 window.addEventListener('hani-offline-changed',changed);window.addEventListener('hani-owner-drafts-changed',changed);window.addEventListener('online',reconnected);window.addEventListener('hani-network-restored',reconnected);window.addEventListener('hani-offline-device-locked',lockInline);document.addEventListener('visibilitychange',hidden);
 try{
  if(await q.mode()!=='device')throw Error('جهّز هذا الجهاز أولًا أثناء الاتصال بالحساب نفسه.');
  if(!dialog.open)return;
  await q.unlockDevice();
  if(!dialog.open){q.lock();return;}
  await Promise.all([loadPublic('/ink496.js',()=>!!window.SchoolInk496),loadPublic('/hani-offline-workspace.js',()=>!!window.HaniOfflineWorkspace)]);
  if(!dialog.open)return;
  await window.HaniOfflineWorkspace.mount(view);if(!dialog.open)return;await update();state.textContent='هذه النافذة داخل الصفحة نفسها. الحفظ محلي حتى يؤكد الخادم الاستلام.';if(navigator.onLine)void flushInline();
 }catch(e){if(dialog.open){q.lock();view.replaceChildren();items.replaceChildren();state.textContent=e.message||'تعذر فتح نسخة العمل المحفوظة.';}}
 finally{inlineOpening=false;}
}

// One native registration job per page. Raw boot and push setup share this
// promise; Chromium can serialize the jobs while an earlier install is pending.
function requestRootRegistration(){
 if(window.HaniRootWorkerRegistration)return window.HaniRootWorkerRegistration;
 const p=Promise.resolve().then(()=>navigator.serviceWorker.register('/hani-push-worker.js?offline=11',{scope:'/',updateViaCache:'none'}));
 window.HaniRootWorkerRegistration=p;
 p.finally(()=>{if(window.HaniRootWorkerRegistration===p)delete window.HaniRootWorkerRegistration}).catch(()=>{});
 return p;
}
let shellReadyPromise=null,publicVersionVerified=false;
function shellReady(){
 if(shellReadyPromise)return shellReadyPromise;
 const p=prepareShellVersion();shellReadyPromise=p;
 p.then(()=>{publicVersionVerified=true;},()=>{publicVersionVerified=false;}).finally(()=>{if(shellReadyPromise===p)shellReadyPromise=null;}).catch(()=>{});return p;
}
async function prepareShellVersion(){
 if(!navigator.serviceWorker||!window.isSecureContext)throw Error('المتصفح لا يسمح بالعمل دون اتصال؛ تحقق من أمان اتصال الموقع.');
 const version='hani-offline-public-shell-v11',script='/hani-push-worker.js?offline=11',scriptURL=new URL(script,location.origin).href,rootScope=new URL('/',location.origin).href,paths=['/hani-offline.html','/hani-offline-shell.js','/hani-offline-queue.js','/hani-offline-workspace.js','/ink496.js','/hani-native-records.js','/hani-native-records-frame.html'];
 const bounded=(p,ms,message='انتهت مهلة تجهيز ملفات التشغيل')=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(message)),ms);Promise.resolve(p).then(x=>{clearTimeout(timer);resolve(x)},e=>{clearTimeout(timer);reject(e)})});
 const active=reg=>reg?.scope===rootScope&&reg.active?.scriptURL===scriptURL&&reg.active.state==='activated';
 const staticOK=(path,res)=>res?.ok&&!res.redirected&&res.headers.get('X-Hani-Offline-Static')==='1'&&res.headers.get('X-Hani-Offline-Static-Version')==='11'&&(res.headers.get('Content-Type')||'').startsWith(path.endsWith('.html')?'text/html':'text/javascript');
 const getRoot=()=>bounded(navigator.serviceWorker.getRegistration('/'),3000,'تعذر التحقق من عامل التشغيل');
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function ensureCache(reg){
  let workerFailure='';async function workerCheck(type){if(typeof MessageChannel!=='function')throw Error('تعذر التحقق من عامل التشغيل');const channel=new MessageChannel();try{return await bounded(new Promise(resolve=>{channel.port1.onmessage=e=>{const ok=e.data?.ok===true&&e.data.cacheVersion===version;if(!ok)workerFailure=String(e.data?.error||e.data?.missing?.join(', ')||'not confirmed').slice(0,180);resolve(ok)};reg.active.postMessage({type},[channel.port2])}),type==='hani-offline-prepare-public'?12000:3500);}finally{channel.port1.close()}}
  // The active worker serves every cold navigation. Its own versioned cache
  // verification is authoritative, including WebKit's separate page cache view.
  try{if(await workerCheck('hani-offline-public-status'))return;if(await workerCheck('hani-offline-prepare-public')&&await workerCheck('hani-offline-public-status'))return;}catch{}
  // Secondary repair only for exactly tagged PUBLIC static files. Still require
  // the serving worker to confirm every asset before reporting readiness.
  const cache=await bounded(caches.open(version),3000,'تعذر فتح تخزين ملفات التشغيل');
  const existing=await bounded(Promise.all(paths.map(path=>cache.match(new URL(path,location.origin).href))),3000);
  const missing=paths.filter((path,i)=>!staticOK(path,existing[i]));
  if(missing.length){const responses=await Promise.all(missing.map(async path=>{const address=new URL(path,location.origin).href;const res=await fetch(address,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000)});if(!staticOK(path,res))throw Error('تعذر حفظ ملف التشغيل العام لهذا الإصدار: '+path);return [address,res]}));await bounded(Promise.all(responses.map(([address,res])=>cache.put(address,res))),5000,'تعذر تثبيت ملفات التشغيل العامة');}
  if(await workerCheck('hani-offline-public-status'))return;
  if(!await workerCheck('hani-offline-prepare-public')||!await workerCheck('hani-offline-public-status'))throw Error('لم يؤكد عامل التشغيل النسخة العامة المحفوظة. '+workerFailure);
 }
 const registrations=await bounded(navigator.serviceWorker.getRegistrations(),3000,'تعذر التحقق من التسجيلات السابقة');
 await bounded(Promise.all(registrations.filter(reg=>{const old=reg.active||reg.waiting||reg.installing;if(!old)return false;const u=new URL(old.scriptURL,location.origin);return u.origin===location.origin&&['/api/signing/v5-original/sw.js','/api/signing/v5/sw.js'].includes(u.pathname)}).map(reg=>reg.unregister())),5000,'تعذر إغلاق عامل التشغيل القديم');
 const ownedRoot=reg=>reg?.scope===rootScope&&[reg.active,reg.waiting,reg.installing].filter(Boolean).length>0&&[reg.active,reg.waiting,reg.installing].filter(Boolean).every(x=>{const u=new URL(x.scriptURL,location.origin);return u.origin===location.origin&&u.pathname==='/hani-push-worker.js'});
 let reg=await getRoot(),registrationError=null;
 const request=()=>{registrationError=null;void requestRootRegistration().catch(error=>{registrationError=error})};
 async function observe(until){
  while(!active(reg)&&Date.now()<until){
   if(reg?.waiting?.scriptURL===scriptURL)try{reg.waiting.postMessage({type:'hani-offline-activate'})}catch{}
   if(registrationError&&!reg?.installing&&!reg?.waiting)break;
   await wait(250);try{reg=await getRoot()}catch{if(Date.now()>=until)break}
  }
 }
 if(!active(reg)){
  request();await observe(Date.now()+18000);
  if(!active(reg)&&ownedRoot(reg)&&!['SecurityError','NotAllowedError'].includes(registrationError?.name)){
   // Retry the project's own obsolete root only; do not unregister a live push
   // subscription, a foreign worker, or clear any private device storage.
   let subscribed=true;try{subscribed=!!(await bounded(reg.pushManager?.getSubscription()||Promise.resolve(null),2500))}catch{}
   if(!subscribed){
    const removed=await bounded(reg.unregister(),4000,'تعذر إعادة تسجيل عامل التشغيل السابق؛ أغلق تبويبات الموقع الأخرى ثم أعد المحاولة.');
    if(removed){delete window.HaniRootWorkerRegistration;reg=await getRoot();request()}
   }else{try{void reg.update().catch(()=>{})}catch{}}
   await observe(Date.now()+15000);
  }else if(!active(reg)&&!registrationError){await observe(Date.now()+15000)}
 }
 if(!active(reg)){
  const kind=registrationError?.name||'';
  if(kind==='SecurityError'||kind==='NotAllowedError')throw Error('المتصفح رفض تفعيل عامل التشغيل (أمان الاتصال أو إعدادات المتصفح). نسخة اليوم محفوظة؛ لا تمسح بياناتك.');
  const phase=reg?.installing?'التثبيت':reg?.waiting?'الانتظار':reg?.active?'نسخة قديمة':'لا يوجد عامل نشط';
  throw Error('تم حفظ نسخة اليوم، ولم يفعّل المتصفح ملفات التشغيل ('+phase+'). أغلق تبويبات منظومتي المدرسية الأخرى ثم أعد التجهيز؛ بياناتك محفوظة.');
 }
 await ensureCache(reg);
 if(!active(await getRoot()))throw Error('تغيرت نسخة عامل التشغيل أثناء التجهيز. أعد المحاولة.');
}

let nativeLoad=null,nativeCaptureAt=0,nativeAttemptAt=0;
async function captureNativeRecords(force=false){
 if(!navigator.onLine||!rawPath()||!window.schoolStorage492)return false;
 if(!force&&Date.now()-nativeCaptureAt<300000)return true;
 if(!force&&Date.now()-nativeAttemptAt<30000)return false;
 nativeAttemptAt=Date.now();
 try{
  if(!window.HaniNativeRecords){nativeLoad??=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/hani-native-records.js';script.onload=resolve;script.onerror=reject;document.head.append(script)}).catch(e=>{nativeLoad=null;throw e});await nativeLoad;}
  if(!window.HaniNativeRecords?.capture)return false;await window.HaniNativeRecords.capture();nativeCaptureAt=Date.now();return true;
 }catch{return false;}
}

async function showPreparation(button){
 if(!navigator.onLine||document.documentElement.dataset.haniNetwork==='offline'){await openInlineWorkspace();return;}
 if(preparing)return;preparing=true;
 const q=window.HaniOfflineQueue,el=(tag,caption)=>{const n=document.createElement(tag);if(caption!==undefined)n.textContent=caption;return n};
 if(preparationHost?.isConnected)preparationHost.remove();
 const host=el('span');preparationHost=host;host.id='haniOfflineInline';host.dir='rtl';host.style.cssText='display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:min(100%,520px);padding:4px 7px;font:inherit;vertical-align:middle';
 const progress=el('progress');progress.max=3;progress.value=0;progress.style.cssText='width:72px;height:12px;accent-color:#16804b';progress.setAttribute('aria-label','مراحل تجهيز الجهاز');
 const percent=el('strong','٠٪'),state=el('span','جارٍ التحقق من الجهاز…');state.setAttribute('role','status');state.setAttribute('aria-live','polite');state.style.cssText='font-size:.86em;color:#46655b;';
 const form=el('form'),pass=el('input'),send=el('button','ترحيل النسخة القديمة');form.hidden=true;form.style.cssText='display:none;gap:5px;align-items:center';pass.type='password';pass.autocomplete='off';pass.maxLength=128;pass.id='haniOfflineLocalPass';pass.placeholder='عبارة النسخة القديمة (مرة واحدة فقط)';pass.setAttribute('aria-label','عبارة النسخة القديمة');send.type='submit';form.append(pass,send);
 const open=el('button','فتح الطابور');open.type='button';open.onclick=()=>void openInlineWorkspace();open.hidden=true;open.style.cssText='display:none;color:#145a39;font-weight:bold';
 host.append(progress,percent,state,form,open);button.after(host);button.disabled=true;
 delete button.dataset.offlineReady;button.textContent='جارٍ تجهيز العمل دون إنترنت';button.style.removeProperty('background');button.style.removeProperty('color');
 let mode='none';button.dataset.offlineStage='0';delete button.dataset.offlineFailure;
 function stage(value,message){button.dataset.offlineStage=String(value);progress.value=value;percent.textContent=['٠٪','٣٣٪','٦٧٪','١٠٠٪'][value];state.textContent=message;}
 function release(){q.lock();preparing=false;button.disabled=false;}
 function fail(error){button.dataset.offlineFailure='true';button.dataset.offlineStage='0';state.textContent=error?.message||'تعذر التجهيز؛ حاول مجددًا.';state.style.color='#a1192e';button.textContent='إعادة تجهيز العمل دون إنترنت';delete button.dataset.offlineReady;release();}
 async function prepare(oldPass){
  delete button.dataset.offlineFailure;stage(0,'١. التحقق من الحساب وحماية الجهاز…');
  const staticResult=shellReady().then(()=>({ok:true}),error=>({ok:false,error}));
  try{
   await q.prepareDevice(oldPass);mode='device';if(rawPath()&&window.schoolStorage492)try{await q.captureOwnerDrafts()}catch{}try{await q.captureTimetable()}catch{}const nativeReady=await captureNativeRecords(true);form.hidden=true;form.style.display='none';
   stage(1,'٢. تجهيز بيانات اليوم والطلبات المدعومة…');
   const current=await q.list(),pending=current.items.some(i=>i.state!=='confirmed');
   const saved=await q.snapshot();const recent=!!saved&&saved.date===today()&&Date.now()-saved.capturedAt<120000;const snapshot=pending||recent?saved:await q.capture(today());
   stage(2,'٣. تثبيت ملفات التشغيل العامة والتحقق منها…');const installed=await staticResult;if(!installed.ok){if(snapshot){open.hidden=false;open.style.display='inline';}throw installed.error;}
   if(!snapshot){open.hidden=false;open.style.display='inline';throw Error('توجد عمليات معلقة محفوظة؛ افتح الطابور ثم جهّز نسخة جديدة.');}
   if(pending||rawPath()){open.hidden=false;open.style.display='inline';}
   if(rawPath()&&window.schoolStorage492&&!nativeReady)throw Error('تم حفظ نسخة اليوم وتجهيز الطابور، لكن لم يتأكد تجهيز عرض السجلات الأصلية على الجهاز. افتح الطابور أو أعد التجهيز عند الاتصال.');
   stage(3,(pending?'النسخة السابقة محفوظة، والطابور بانتظار الإرسال.':'تم حفظ نسخة اليوم على هذا الجهاز'+(recent?' (مجهزة مسبقًا).':'.'))+(rawPath()?(nativeReady?' السجلات الأصلية المجهزة متاحة للعرض.':' عرض السجلات الأصلية لم يُجهّز؛ الأعمال المدعومة محفوظة.'):''));
   button.textContent='جاهز للعمل بدون إنترنت ✓';button.dataset.offlineReady='true';button.style.setProperty('background','#16794a','important');button.style.setProperty('color','#ffffff','important');state.style.color='#16794a';release();setTimeout(()=>void resumeBackground(),500);
  }catch(e){if(mode==='legacy'){form.hidden=false;form.style.display='inline-flex';send.disabled=false;}fail(e);}
 }
 try{
  mode=await q.mode();if(mode==='legacy'){
   button.dataset.offlineFailure='true';stage(0,'للنسخة القديمة فقط: أدخل عبارتها مرة واحدة لترحيل المسودات.');form.hidden=false;form.style.display='inline-flex';send.disabled=false;
   form.addEventListener('submit',e=>{e.preventDefault();if(!preparing)preparing=true;button.disabled=send.disabled=true;const value=pass.value;pass.value='';void prepare(value)});
   return;
  }
  await prepare('');
 }catch(e){fail(e)}
}
let backgroundBusy=false;
async function resumePending(){
 if(backgroundBusy||preparing||inlineOpening||inlinePanel?.open||secret||!navigator.onLine||document.documentElement.dataset.haniNetwork==='offline'||document.hidden||location.pathname==='/hani-offline.html'||document.getElementById('offlineWorkspace'))return;
 try{if(localStorage.getItem(preparedMarker)!=='1')return;}catch{return;}
 backgroundBusy=true;
 try{if(await window.HaniOfflineQueue.mode()!=='device'||preparing||secret)return;await window.HaniOfflineQueue.unlockDevice();if(rawPath()&&window.schoolStorage492){let resumeId;try{resumeId=sessionStorage.getItem('hani-resume-owner-draft-v1');if(resumeId)sessionStorage.removeItem('hani-resume-owner-draft-v1')}catch{}if(resumeId){try{await loadPublic('/hani-offline-workspace.js',()=>!!window.HaniOfflineWorkspace);await window.HaniOfflineWorkspace.resumeOwnerDraft(resumeId)}catch{}}}const before=await window.HaniOfflineQueue.list();if(before.items.some(x=>x.state==='pending'||x.state==='sending')||before.ownerDraftSummary?.pending){const result=await window.HaniOfflineQueue.flush();if(result.ownerChanged)window.dispatchEvent(new Event('hani-owner-drafts-synced'));}if(['manager','teacher'].includes(before.account.role)&&!preparing){try{const current=await window.HaniOfflineQueue.timetable();if(!current||Date.now()-current.capturedAt>300000)await window.HaniOfflineQueue.captureTimetable()}catch{}}if(before.account.role==='manager'&&!preparing){await captureNativeRecords();try{const a=await window.HaniOfflineQueue.archiveIndex();if(!a||Date.now()-a.capturedAt>(a.autoPending?30000:300000))await window.HaniOfflineQueue.captureArchive()}catch{}}const after=await window.HaniOfflineQueue.list();if(!after.items.some(x=>x.state!=='confirmed')){try{const snap=await window.HaniOfflineQueue.snapshot(),age=Date.now()-(snap?.capturedAt||0);if(!snap||snap.date!==today()||age>(before.account.role==='teacher'?60000:10000))await window.HaniOfflineQueue.capture(today())}catch{}}if(before.account.role==='manager'&&rawPath()&&window.schoolStorage492){try{const drafts=await window.HaniOfflineQueue.ownerDrafts();if(!drafts||Date.now()-drafts.capturedAt>60000)await window.HaniOfflineQueue.captureOwnerDrafts()}catch{}}window.dispatchEvent(new CustomEvent('hani-offline-queue-summary',{detail:{pending:after.items.filter(x=>x.state==='pending'||x.state==='sending').length+(after.ownerDraftSummary?.pending||0),needsReview:after.items.filter(x=>x.state==='conflict'||x.state==='blocked').length+(after.ownerDraftSummary?.review||0)}}));}catch{}finally{if(!preparing&&!inlineOpening&&!inlinePanel?.open)window.HaniOfflineQueue.lock();backgroundBusy=false;}
}
let lastPublicCheck=0,lastPublicFailure='';
async function refreshPreparedPublic(force=false){
 if(!navigator.onLine||(!force&&document.documentElement.dataset.haniNetwork==='offline')||document.hidden){lastPublicFailure='network or hidden';return false;}
 if(!force&&publicVersionVerified&&Date.now()-lastPublicCheck<30000)return true;
 try{if(location.pathname!=='/hani-offline.html'&&localStorage.getItem(preparedMarker)!=='1')return false;await shellReady();lastPublicCheck=Date.now();lastPublicFailure='';return true;}catch(e){lastPublicFailure=String(e?.message||'not ready').slice(0,200);return false}
}
function resumeBackground(){void refreshPreparedPublic();return resumePending();}
window.HaniOfflinePrepare=Object.freeze({show:showPreparation,resume:resumeBackground,registerWorker:requestRootRegistration,openInlineWorkspace,refreshPublic:()=>refreshPreparedPublic(true),publicReadiness:()=>({verified:publicVersionVerified,lastCheck:lastPublicCheck,failure:lastPublicFailure})});
window.addEventListener('online',()=>void resumeBackground());window.addEventListener('focus',()=>void resumeBackground());setTimeout(()=>void resumeBackground(),350);setInterval(()=>{if(!document.hidden)void resumeBackground()},10000);

const portalButton=document.getElementById("haniOfflinePrepareButton");if(portalButton)portalButton.onclick=()=>showPreparation(portalButton);
})();
