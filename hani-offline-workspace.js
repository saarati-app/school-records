'use strict';
(()=>{
const t=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e};
function field(root,label,element){const wrap=t('label',label);wrap.style.display='block';wrap.append(element);root.append(wrap);return element;}
function select(root,label,options,value){const s=t('select');for(const [key,name] of Object.entries(options)){const o=t('option',name);o.value=key;s.append(o)}s.value=Object.hasOwn(options,value)?value:Object.keys(options)[0];return field(root,label,s)}
const marks={unrecorded:'لم يرصد',completed:'تم','not-completed':'لم يتم','not-applicable':'لا ينطبق'};
const att={unrecorded:'لم يرصد',present:'حاضر',absent:'غائب','excused-leave':'مستأذن',partial:'حاضر جزئيًا'};
const attach=async files=>{const list=[...files];if(list.length>3||list.reduce((n,f)=>n+f.size,0)>5*1024*1024)throw Error('حتى ثلاثة ملفات بإجمالي 5 ميغابايت');return Promise.all(list.map(f=>new Promise((resolve,reject)=>{const read=new FileReader();read.onerror=()=>reject(Error('تعذرت قراءة المرفق'));read.onload=()=>resolve({name:f.name,type:f.type,data:String(read.result).split(',')[1]});read.readAsDataURL(f)})))};
const previewURLs=new Set();function revokePreviews(){for(const url of previewURLs)URL.revokeObjectURL(url);previewURLs.clear();}
window.addEventListener('hani-offline-device-locked',revokePreviews);window.addEventListener('pagehide',revokePreviews);
function addSequential(view,snap,queued,q){
 const seq=snap.sequential;if(!seq)return;
 const zone=t('section');zone.id='offlineSequential';zone.append(t('h2',snap.role==='manager'?'أوامر وطلبات توقيع المعلمين':'الطلبات والإفادات المستلمة'));view.append(zone);
 if(snap.role==='manager'){
  if(!seq.teachers.length){zone.append(t('p','لا توجد حسابات معلمين مرتبطة في النسخة المحفوظة.'));return;}
  const teacher=t('select');teacher.id='offlineRequestTeacher';for(const p of seq.teachers){const o=t('option',p.displayName);o.value=p.account;teacher.append(o)}field(zone,'المعلم المستلم',teacher);
  const body=field(zone,'محتوى طلب التوقيع',t('textarea'));body.id='offlineRequestBody';body.maxLength=4000;
  zone.append(t('p','يُنشأ طلب التوقيع في الخادم عند عودة الاتصال، ويظهر للمعلم المعني. لا يُرسل قبل تأكيد الخادم.'));
  const b=t('button','حفظ طلب التوقيع في الطابور'),note=t('p');note.setAttribute('role','status');b.type='button';b.id='offlineRequestQueue';b.onclick=async()=>{b.disabled=true;try{await q.enqueue({action:'record-create',teacher:teacher.value,body:body.value});body.value='';note.textContent='حُفظ الطلب محليًا، بانتظار الاتصال.';window.dispatchEvent(new Event('hani-offline-changed'));}catch(e){note.textContent=e.message;}finally{b.disabled=false}};zone.append(b,note);return;
 }
 if(!seq.records.length)zone.append(t('p','لا توجد طلبات توقيع شخصية مجهزة لهذا المعلم.'));
 if(seq.omitted)zone.append(t('p','بعض المستندات لم تُجهّز بالكامل؛ تُفتح عند الاتصال.'));
 for(const r of seq.records){
  const card=t('article');card.className='offline-sequential-card';card.dataset.record=r.id;
  const heading=t('h3',r.accountability?'مساءلة غياب — إفادة وتوقيع': 'طلب توقيع من المدير');const note=t('p');note.setAttribute('role','status');
  card.append(heading,t('p',r.body));if(r.transactionNumber)card.append(t('p','رقم المعاملة: '+r.transactionNumber));
  if(r.accountability){
   card.append(t('p','الفترة: '+r.accountability.from+' إلى '+r.accountability.to));
   if(r.preview){const details=t('details'),summary=t('summary','عرض المساءلة PDF المحفوظة (قبل الاعتماد)');details.append(summary);
    details.addEventListener('toggle',()=>{if(!details.open||details.querySelector('iframe'))return;try{const bytes=Uint8Array.from(atob(r.preview),x=>x.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));previewURLs.add(url);const frame=t('iframe');frame.title='معاينة المساءلة المحفوظة';frame.src=url;frame.style.cssText='width:100%;min-height:420px;border:1px solid #c2cdca';const a=t('a','فتح الـPDF المحفوظ');a.href=url;a.target='_blank';a.rel='noopener';details.append(frame,a);}catch{note.textContent='تعذر فتح المستند المحفوظ.'}});card.append(details);}
  }
  if(queued.some(x=>x.recordId===r.id&&x.state!=='confirmed')){card.append(t('p','هذا الطلب محفوظ بالفعل في الطابور.'));zone.append(card);continue;}
  let reply=null,files=null;
  if(r.accountability){reply=field(card,'إفادة المعلم',t('textarea'));reply.maxLength=2000;files=field(card,'المرفقات (اختياري، PDF أو صور، حتى ٥٥٠ كيلوبايت)',t('input'));files.type='file';files.multiple=true;files.accept='application/pdf,image/png,image/jpeg';}
  if(!window.SchoolInk496){card.append(t('p','لوحة التوقيع غير متاحة؛ افتح المستند بعد عودة الاتصال.'));zone.append(card);continue;}
  const canvas=field(card,'التوقيع الشخصي',t('canvas'));canvas.width=640;canvas.height=240;canvas.style.cssText='width:100%;height:140px;max-width:100%;border:1px solid #afc6bd;touch-action:none';const pad=SchoolInk496.pad(canvas);
  const clear=t('button','مسح التوقيع'),b=t('button',r.accountability?'حفظ الإفادة والتوقيع في الطابور':'حفظ التوقيع في الطابور');clear.type=b.type='button';clear.onclick=()=>pad.clear();
  b.onclick=async()=>{b.disabled=true;try{const ink=pad.vector();if(!ink?.strokes?.length||ink.legacy)throw Error('ارسم توقيعك الشخصي');let attachments=[];if(files){const fs=[...files.files];if(fs.some(f=>!['application/pdf','image/png','image/jpeg'].includes(f.type))||fs.reduce((n,f)=>n+f.size,0)>550*1024)throw Error('المرفقات PDF أو صورة بإجمالي ٥٥٠ كيلوبايت');attachments=await attach(fs);}
   await q.enqueue({action:'record-sign',recordId:r.id,version:r.version,slot:r.slot,ink,...(reply?{reply:reply.value,replyAttachments:attachments}:{})});note.textContent='حُفظ محليًا؛ لا يزال بانتظار تأكيد الخادم.';for(const el of card.querySelectorAll('input,textarea,button,canvas')){el.disabled=true;if(el.tagName==='CANVAS')el.style.pointerEvents='none'}window.dispatchEvent(new Event('hani-offline-changed'));
  }catch(e){note.textContent=e.message;b.disabled=false}};
  card.append(clear,b,note);zone.append(card);
 }
}
async function mount(root){
 const q=window.HaniOfflineQueue;if(!q)return;
 revokePreviews();root.replaceChildren();const heading=t('h2','متابعة اليوم دون اتصال'),status=t('p'),view=t('div'),grab=t('button','تجهيز بيانات اليوم لهذا الجهاز');heading.id='offlineWorkspaceHeading';status.setAttribute('role','status');root.append(heading,grab,status,view);
 const show=async()=>{const snap=await q.snapshot();if(!root.contains(view))return;revokePreviews();view.replaceChildren();if(!snap)return view.append(t('p','جهّز بيانات اليوم وأنت متصل بالحساب المرتبط، ثم افتحها هنا دون إنترنت.'));view.append(t('p','نسخة مجمّدة بتاريخ '+snap.date+'؛ الحفظ هنا محلي حتى يؤكده الخادم.'));
 const rows=t('section');rows.id='offlineRows';view.append(rows);const shownStudents=new Set();for(const r of snap.rows){const card=t('article');card.append(t('h3',r.name||'متابعة الطالب'),t('p',[r.grade!=null?'الصف '+r.grade:'',r.section||'',r.period?'الحصة '+r.period:'',r.subject||'',r.waiting?'انتظار':''].filter(Boolean).join(' · ')));const message=t('p');message.setAttribute('role','status');rows.append(card);
 const base={date:snap.date};let produce;
 if(snap.role==='parent'){
  card.append(t('p',r.notice));for(const [k,label] of [['attendanceStatus','الحضور'],['participation','المشاركة'],['homework','الواجب'],['recitation','التسميع']])if(r.fields?.[k])card.append(t('p',label+': '+(att[r.fields[k]]||marks[r.fields[k]]||r.fields[k])));
  const reply=field(card,'الإفادة المكتوبة (اختيارية)',t('textarea'));reply.maxLength=2000;
  const f=field(card,'مرفقات اختيارية',t('input'));f.type='file';f.multiple=true;f.accept='image/*,application/pdf,audio/*';let pad=null;
  if(r.requiresSignature&&window.SchoolInk496){const canvas=field(card,'التوقيع المطلوب',t('canvas'));canvas.width=640;canvas.height=240;canvas.style.cssText='max-width:100%;border:1px solid;touch-action:none';pad=SchoolInk496.pad(canvas)}
  if(r.requiresSignature&&!pad)card.append(t('p','يتطلب هذا الطلب توقيعًا. افتحه من البوابة المتصلة إذا لم تتوفر لوحة التوقيع.'));
  produce=async()=>{const body=reply.value.trim(),signature=pad?.vector();if(r.requiresSignature&&(!signature?.strokes?.length||signature.legacy))throw Error('أضف التوقيع المطلوب');return {...base,action:'parent-reply',noticeId:r.noticeId,body,attachments:await attach(f.files),...(r.requiresSignature?{signature}:{})}};
 }else{
  const choice=select(card,'الحضور',att,r.status);choice.disabled=!!r.locked;
  for(const o of choice.options)if(!['present','absent','excused-leave'].includes(o.value)&&o.value!==r.status)o.disabled=true;
  if(snap.role==='manager'){
   produce=async()=>{if(!['present','absent','excused-leave'].includes(choice.value)||choice.value===r.status)throw Error('اختر حالة حضور جديدة');return {...base,action:'mark',student:r.student,version:r.version,period:r.period,status:choice.value}};
   if(!shownStudents.has(r.student)){shownStudents.add(r.student);const fieldset=t('fieldset');fieldset.append(t('legend','إجراء يومي للحصص المسندة لك فقط'));const enqueue=async data=>{try{await q.enqueue({...base,student:r.student,version:r.version,...data});message.textContent='حُفظ مشفرًا على هذا الجهاز. لم يُرسل إلى الخادم.';for(const b of fieldset.querySelectorAll('button'))b.disabled=true;window.dispatchEvent(new Event('hani-offline-changed'))}catch(e){message.textContent=e.message}};
    for(const [value,label] of [['present','حضور اليوم'],['absent','غياب اليوم']]){const b=t('button',label);b.type='button';b.onclick=()=>enqueue({action:'mark-day',status:value});fieldset.append(b)}
    const time=field(fieldset,'وقت الاستئذان',t('input'));time.type='time';const recipient=field(fieldset,'المستلم (اختياري)',t('input'));recipient.maxLength=200;const reason=field(fieldset,'السبب (اختياري)',t('textarea'));reason.maxLength=1000;const leave=t('button','حفظ الاستئذان محليًا');leave.type='button';leave.onclick=()=>{if(!/^\d{2}:\d{2}$/.test(time.value)){message.textContent='حدد وقت الاستئذان';return}const [hour,min]=time.value.split(':').map(Number);void enqueue({action:'mark-leave',minute:hour*60+min,recipient:recipient.value,reason:reason.value})};fieldset.append(leave);card.append(fieldset);
   }
  }
  else{
   const participation=select(card,'المشاركة',marks,r.fields?.participation),homework=select(card,'الواجب',marks,r.fields?.homework),recitation=select(card,'التسميع',marks,r.fields?.recitation);
   const note=field(card,'ملاحظات المتابعة',t('textarea'));note.maxLength=2000;note.value=r.fields?.note||'';
   const late=field(card,'دقائق التأخر',t('input'));late.type='number';late.min='0';late.max='180';late.value=r.fields?.lateMinutes||'0';
   const w=r.waiting?field(card,'ما نفذ في الانتظار',t('textarea')):null;if(w)w.maxLength=2000;
   const f=field(card,'مرفقات اختيارية',t('input'));f.type='file';f.multiple=true;f.accept='image/*,application/pdf,audio/*';
   produce=async()=>{const changed=!choice.disabled&&choice.value!==r.status;if(changed&&!['present','absent','excused-leave'].includes(choice.value))throw Error('اختر حالة حضور صحيحة');const n=Number(late.value);if(!Number.isInteger(n)||n<0||n>180)throw Error('دقائق التأخر غير صحيحة');const present=['present','partial'].includes(choice.value);return {...base,action:'submit',grade:r.grade,section:r.section,period:r.period,student:r.student,version:r.version,expectedWorkflowRevision:r.revision,fields:{participation:present?participation.value:'not-applicable',homework:present?homework.value:'not-applicable',recitation:present?recitation.value:'not-applicable',note:note.value,lateMinutes:n},...(changed?{attendanceStatus:choice.value}:{}),...(w?.value.trim()?{waitingNote:w.value.trim()}:{}),attachments:await attach(f.files)}};
  }
 }
 const button=t('button','حفظ محلي دون اتصال');button.type='button';button.onclick=async()=>{button.disabled=true;try{await q.enqueue(await produce());if(!card.isConnected)return;message.textContent='حُفظ مشفرًا على هذا الجهاز. لم يُرسل إلى الخادم.';for(const el of card.querySelectorAll('input,select,textarea,button'))el.disabled=true;window.dispatchEvent(new Event('hani-offline-changed'));}catch(e){message.textContent=e.message;button.disabled=false}};card.append(button,message);
 }
 if(!snap.rows.length)rows.append(t('p','لا توجد متابعة طلاب مسندة لهذا الحساب في نسخة اليوم.'));const queued=(await q.list()).items;if(root.contains(view))addSequential(view,snap,queued,q);
 };
 grab.type='button';if(!navigator.onLine||document.documentElement.dataset.haniNetwork==='offline'){grab.disabled=true;grab.title='تجهيز بيانات جديدة يحتاج اتصالًا بالخادم';}grab.onclick=async()=>{grab.disabled=true;try{const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());await q.capture(day);if(root.contains(view)){await show();status.textContent='جُهزت نسخة مشفرة من بيانات اليوم لهذا الحساب';}}catch(e){status.textContent=e.message}finally{grab.disabled=false}};
 try{await show()}catch(e){status.textContent=e.message;}
}
window.HaniOfflineWorkspace=Object.freeze({mount,unmount:root=>{revokePreviews();root.replaceChildren();}});
})();
