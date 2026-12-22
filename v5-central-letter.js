'use strict';
(()=>{
 const makeDate=()=>{const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}),p=Object.fromEntries(fmt.formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
 window.HaniCentralLetterToday=makeDate;
 const req=(suffix,options)=>fetch('/api/signing/'+suffix,{credentials:'same-origin',cache:'no-store',...options});
 window.HaniConfirmCentralLetter=async id=>{
  const d=db.letters?.find(x=>String(x.id)===String(id));
  if(!d||!d.centralLetterNumberRequired)throw Error('المسودة غير موجودة.');
  if(d.transactionNumber)return;
  if(!navigator.onLine)throw Error('الخطاب محفوظ كمسودة؛ يلزم الاتصال لاعتماد رقم الإصدار.');
  const session=await req('me');if(!session.ok)throw Error('سجّل الدخول لاعتماد الخطاب.');
  const owner=(await session.json()).id;
  if(d.centralLetterOwner&&d.centralLetterOwner!==owner)throw Error('هذه المسودة مرتبطة بحساب آخر.');
  d.centralLetterOwner=owner;await writeSchool49(db);
  const letter=Object.fromEntries(['id','assignment','title','recipient','body','teacher','reason','details','from','to'].filter(k=>d[k]!==undefined).map(k=>[k,d[k]]));
  const r=await req('legacy-stage/letter',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedAccount:owner,letter})});
  if(!r.ok)throw Error('الخطاب محفوظ كمسودة؛ لم يؤكد المركز الرقم بعد.');
  const n=await r.json(),after=await req('me');
  if(!after.ok||(await after.json()).id!==owner||n.id!==String(id)||typeof n.number!=='string'||!/^\d+$/.test(n.number)||!/^\d{4}-\d{2}-\d{2}$/.test(n.date))throw Error('تعذر التحقق من الرقم المركزي لهذا الحساب.');
  d.transactionNumber=n.number;d.date=n.date;
  try{await writeSchool49(db);}catch(e){delete d.transactionNumber;throw e;}
 };

 // New assignment letters use the same canonical native reference in the central
 // signing engine. A manager explicitly opens the signing flow; no signature
 // is inferred, uploaded in another person's name, or sent through old demo adapters.
 const getJson=async(suffix,options)=>{const r=await req(suffix,options);if(!r.ok)throw Object.assign(Error('تعذر فتح مسار التوقيع المركزي ('+r.status+')'),{status:r.status});return r.json()};
 const centralRef=async(owner,id)=>'v5-native-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner+'\nletters\n'+id))),n=>n.toString(16).padStart(2,'0')).join('');
 const base64=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(blob)});
 let assignmentBusy=false;
 window.HaniOpenCentralAssignment=async id=>{
  if(assignmentBusy)return;assignmentBusy=true;
  try{
   const d=db.letters?.find(x=>String(x.id)===String(id));
   if(!d||!d.assignment||d.letterIdentityVersion!==1)throw Error('التكليف المعتمد غير موجود.');if(d.cancelled2026)throw Error('هذا التكليف ملغى؛ افتح تكليفًا جديدًا عند التصحيح.');
   if(!navigator.onLine)throw Error('يلزم الاتصال بمرفقي لفتح التوقيع التتابعي.');
   await window.HaniConfirmCentralLetter(d.id);
   const actor=await getJson('me');if(actor.role!=='manager'||!actor.id||d.centralLetterOwner&&d.centralLetterOwner!==actor.id)throw Error('يلزم حساب مدير المدرسة نفسه.');
   const recordId=await centralRef(actor.id,d.id);
   const read=async()=>{try{return await getJson('records/'+recordId)}catch(e){if(e.status===404)return null;throw e}};
   let record=await read(),expectedTeacher=null;
   if(!record){
    const directory=await getJson('legacy-stage/bindings');
    const source=String(d.teacher??'');
    const staff=(directory.staff||[]).filter(x=>String(x.id)===source);
    const binding=(directory.bindings||[]).filter(x=>String(x.source)===source&&x.active===true&&(directory.accounts||[]).some(a=>a.id===x.target));
    if(staff.length!==1||binding.length!==1)throw Error('اربط المعلم المختار بحسابه الفعلي النشط أولاً من إدارة الحسابات.');
    const teacher=binding[0].target;expectedTeacher=teacher;
    const unsigned=doc('letters',{...d,signature:null,signatures4951:{}});
    if(!unsigned.pages?.[0]?.letterIdentity?.assignment)throw Error('تعذرت معاينة نموذج التكليف المعتمد.');
    for(const p of unsigned.pages){delete p.signature;delete p.teacherMarks12;if(p.letterIdentity)p.letterIdentity.centralSource=true;}
    unsigned.letterUnsignedSource=true;
    // The raw renderer writes signature positions onto this exact doc; do not call legacy mark wrappers that copy it or replay saved signatures.
    const blob=await basePdf12(unsigned);
    const positions=unsigned.letterSigningPositions;
    if(!(blob instanceof Blob)||!Array.isArray(positions)||positions.length!==2||positions[0].slot!=='manager'||positions[1].slot!=='teacher'||positions.some(p=>!Number.isInteger(p.page)||p.page<1||!['x','y','w','h'].every(k=>Number.isFinite(p[k]))||p.x<0||p.y<0||p.w<=0||p.h<=0||p.x+p.w>1||p.y+p.h>1))throw Error('تعذر تحديد مواضع التوقيع في النموذج؛ لم يُرسل شيء.');
    const data=await base64(blob);if(!data||data.length>3130292)throw Error('المستند أكبر من الحد المسموح للتوقيع.');
    const after=await getJson('me');if(after.id!==actor.id||after.role!=='manager')throw Error('تغيرت الجلسة قبل الإنشاء.');
    const body='تكليف معلم بالقيام بأعمال مدير المدرسة\n'+unsigned.pages[0].lines.join('\n');
    try{record=await getJson('records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:recordId,body,slots:[{id:'manager',account:actor.id,role:'manager'},{id:'teacher',account:teacher,role:'teacher'}],source:{pdf:data,positions}})})}catch(e){record=await read();if(!record)throw e;}
   }
   if(record.cancelled)throw Error('هذا الطلب ملغى؛ لا يمكن إرساله مجددًا.');
   if(record.id!==recordId||String(record.transactionNumber)!==String(d.transactionNumber)||record.slots?.length!==2||record.slots[0]?.id!=='manager'||record.slots[0]?.account!==actor.id||record.slots[1]?.id!=='teacher'||record.slots[1]?.role!=='teacher'||(expectedTeacher&&record.slots[1]?.account!==expectedTeacher)||!record.source||!record.body?.startsWith('تكليف معلم بالقيام بأعمال مدير المدرسة\n'))throw Error('لم يطابق المستند المركزي التكليف؛ لم يُرسل شيء.');
   const finalActor=await getJson('me');if(finalActor.id!==actor.id)throw Error('تغيرت الجلسة؛ افتح التكليف مجدداً.');
   window.HaniViewGuard?.remember();location.assign('/hani-sequential-ui.html?portal=1&v5=1&record='+encodeURIComponent(recordId));
  }finally{assignmentBusy=false;}
 };
 function mountAssignmentSigning(){
  if(typeof route==='undefined'||typeof draft==='undefined'||route!=='preview'||!draft?.pages?.[0]?.letterIdentity?.assignment)return;
  const l=draft.pages[0].letterIdentity,id=String(draft.id??l.id??'');
  if(!id||!db.letters?.some(x=>String(x.id)===id&&x.assignment&&x.letterIdentityVersion===1))return;
  const app=document.getElementById('app');if(!app)return;
  let b=app.querySelector('[data-sign4951]')||app.querySelector('#v5-assignment-central-sign');
  if(!b){b=document.createElement('button');b.type='button';b.className='primary';b.id='v5-assignment-central-sign';(app.querySelector('.toolbar')||app).prepend(b);}
  b.textContent='فتح التوقيع التتابعي والاعتماد';b.onclick=async()=>{b.disabled=true;try{await window.HaniOpenCentralAssignment(id)}catch(e){alert(e.message)}finally{b.disabled=false}};
  const download=app.querySelector('[data-act="downloadPDF"]');if(download)download.textContent='تنزيل معاينة غير معتمدة';
 }
 // The raw V5 boot loader evaluates the original runtime after this hosted script.
 // Install only after draw exists, and observe the entry point for subsequent redraws.
 function showNativeCancellation(){
  if(typeof route==='undefined'||typeof db==='undefined')return;
  const app=document.getElementById('app');if(!app)return;
  for(const node of app.querySelectorAll('[data-kind][data-id]')){
   const row=db[node.dataset.kind]?.find?.(x=>String(x.id)===node.dataset.id);
   if(row?.cancelled2026&&!node.dataset.cancelledNative){node.dataset.cancelledNative='1';const label=document.createElement('small');label.textContent='ملغى — الرقم محفوظ';node.append(label);}
  }
  if(route!=='preview'||!draft)return;
  const cancelled=['letters','meetings','duties'].flatMap(k=>db[k]||[]).find(x=>x.cancelled2026&&(String(draft.id??'')===String(x.id)||String(draft.path||'').endsWith('/'+x.id+'.pdf')));
  if(!cancelled)return;
  for(const button of app.querySelectorAll('button'))if(button.matches('[data-act="downloadPDF"],[data-sign4951],#v5-assignment-central-sign')||['تعديل الاجتماع والموعد القادم','حذف الاجتماع'].includes(button.textContent.trim()))button.hidden=true;
  const banner=document.createElement('p');banner.style.cssText='background:#fbe8e8;color:#8d3030;padding:12px;border-radius:8px';banner.textContent='مستند ملغى — '+String(cancelled.cancelled2026.reason||'')+' (الرقم والتاريخ محفوظان)';
  if(!app.querySelector('[data-native-cancel-banner]')){banner.dataset.nativeCancelBanner='1';app.prepend(banner);}
 }
 function installAssignmentMount(){if(typeof draw!=='function')return false;const previousDraw=draw;draw=function(){previousDraw();mountAssignmentSigning();showNativeCancellation()};mountAssignmentSigning();showNativeCancellation();return true;}
 if(!installAssignmentMount()){let checks=0;const timer=setInterval(()=>{if(installAssignmentMount()||++checks>300)clearInterval(timer)},100);}
})();
