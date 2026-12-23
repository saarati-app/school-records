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
  if(r.accountability)card.append(t('p','الفترة: '+r.accountability.from+' إلى '+r.accountability.to));
  if(r.preview){const details=t('details'),summary=t('summary','معاينة المستند الكامل PDF المحفوظ');details.append(summary);
   details.addEventListener('toggle',()=>{if(!details.open||details.querySelector('iframe'))return;try{const bytes=Uint8Array.from(atob(r.preview),x=>x.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));previewURLs.add(url);const frame=t('iframe');frame.title='معاينة المستند الكامل المحفوظ';frame.src=url;frame.style.cssText='width:100%;min-height:420px;border:1px solid #c2cdca';const a=t('a','تنزيل PDF الكامل');a.href=url;a.download='المستند-'+r.id+'.pdf';a.rel='noopener';details.append(frame,a);}catch{note.textContent='تعذر فتح المستند المحفوظ.'}});card.append(details);
  }else{card.append(t('p','لم تُجهز النسخة الكاملة PDF لهذا الطلب. افتحه عند الاتصال لمراجعته وتوقيعه.'));}
  if(queued.some(x=>x.recordId===r.id&&x.state!=='confirmed')){card.append(t('p','هذا الطلب محفوظ بالفعل في الطابور.'));zone.append(card);continue;}
  if(!r.preview){zone.append(card);continue;}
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

const nativeFormPath=()=>/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname)&&!!window.schoolStorage492;
function nativeDraftForm(item){
 if(!nativeFormPath()||typeof go!=='function'||typeof uid!=='function'||typeof route==='undefined')throw Error('افتح منظومتي المدرسية الأصلية أولًا');
 if(!['home','letters','attendance','ledger','inquiries','waiting'].includes(route)&&typeof draft!=='undefined'&&draft)throw Error('أكمل النموذج المفتوح أولًا، ثم أعد فتح المسودة');
 // Letters retain their unique draft ID for duplicate detection; nothing is issued here.
 // No submit, signature, approval, number reservation, or data write is triggered here.
 if(item.kind==='letter'){
  if(db.letters?.some(x=>String(x.id)===item.id))throw Error('يوجد خطاب بالمعرف نفسه في منظومتي المدرسية؛ لا تعد إصداره.');draft={id:item.id,assignment:false,number:db.serial,date:today(),from:today(),to:today(),recipient:item.recipient,title:item.title,body:item.body};go('letterForm');
 }else{
  if(!db.staff.some(p=>String(p.id)===item.teacher))throw Error('المعلم غير موجود بالمعرف نفسه في منظومتي المدرسية الحالية');
  draft={id:uid(),date:item.from,absent:item.teacher,status:'غياب',notes:item.notes};go('eventForm');
 }
 const form=document.getElementById('editor');if(!form)throw Error('لم يتم فتح النموذج؛ بقيت المسودة محفوظة.');
 const set=(query,value)=>{const x=form.querySelector(query);if(!x)return false;x.value=value;x.dispatchEvent(new Event('input',{bubbles:true}));x.dispatchEvent(new Event('change',{bubbles:true}));return x.value===value};
 let transferred=true;
 if(item.kind==='letter'){
  transferred=set('[name=recipient]',item.recipient)&&set('[name=title]',item.title)&&set('[name=body]',item.body);
 }else{
  const batch=[...form.querySelectorAll('[name=batch44]')];if(batch.length){for(const c of batch)c.checked=c.value===item.teacher;transferred=batch.some(c=>c.checked)}else transferred=set('[name=absent]',item.teacher);
  const mode=form.querySelector('#calendar4933');if(mode&&[...mode.options].some(x=>x.value==='g')){mode.value='g';mode.dispatchEvent(new Event('change',{bubbles:true}))}
  const from=set('[name=from], [name=date]',item.from),to=set('[name=to]',item.to);
  if(item.notes)set('[name=notes]',item.notes);
  transferred=transferred&&from&&(item.from===item.to||to);
 }
 const box=t('section');box.id='haniResumedLocalDraft';box.dir='rtl';box.style.cssText='padding:12px;background:#fff4db;border:1px solid #d6a751;border-radius:12px;margin:10px 0;white-space:pre-wrap;overflow-wrap:anywhere';
 box.append(t('strong','مراجعة مسودة محلية — لم تصدر ولم تُرسل'));
 if(item.kind==='letter')box.append(t('p','إلى: '+item.recipient+'\nالموضوع: '+item.title+'\n'+item.body));
 else box.append(t('p','المعلم: '+item.teacherName+'\nمن: '+item.from+' — إلى: '+item.to+'\n'+item.notes));
 box.append(t('p',transferred?'راجع الحقول قبل متابعة الإجراء الرسمي. المسودة الأصلية ما زالت محفوظة حتى تحذفها بنفسك.':'لم يتوفر حقل مطابق لبعض البيانات في النموذج الحالي. تُعرض جميع البيانات أعلاه؛ راجعها وأدخل ما بقي يدويًا قبل الإجراء الرسمي.'));
 form.prepend(box);
 document.getElementById('hani-inline-offline')?.close();
}
async function ownerDraftZone(zone,q){
 zone.replaceChildren();const note=t('p');note.setAttribute('role','status');zone.append(t('h2','مسودات منظومتي المدرسية غير الصادرة'),note);
 const capture=t('button','تجهيز قائمة المعلمين لمسودات الجهاز');capture.type='button';capture.hidden=!nativeFormPath()||!navigator.onLine;zone.append(capture);
 capture.onclick=async()=>{capture.disabled=true;try{await q.captureOwnerDrafts();await ownerDraftZone(zone,q)}catch(e){note.textContent=e.message;capture.disabled=false}};
 let pack;try{pack=await q.ownerDrafts()}catch(e){note.textContent=e.message;return}
 if(!zone.isConnected||!q.isOpen())return;
 if(!pack){note.textContent='جهّز المسودات من منظومتي المدرسية الأصلية أثناء الاتصال بالحساب المرتبط.';return}
 note.textContent='مسودات الغياب غير الموقعة تحفظ مشفرة ثم تتزامن للمراجعة. إذا رسمت توقيعك واخترت الإرسال التلقائي، يسجل غياب المعلم وتُرسل مساءلته عند عودة الاتصال بالحساب نفسه؛ يُحتسب الانتظار من الجدول المركزي، ولا يصدر اعتماد نهائي تلقائيًا. الخطابات تبقى مسودات للمراجعة.';
 const list=t('div'),editor=t('div');zone.append(list,editor);editor.dataset.ownerDraftEditor='1';
 if(!zone.dataset.replayListener){zone.dataset.replayListener='1';const refresh=()=>{if(!zone.isConnected){window.removeEventListener('hani-owner-drafts-synced',refresh);return}if(!zone.querySelector('[data-owner-draft-editor] input,[data-owner-draft-editor] textarea,[data-owner-draft-editor] select'))void ownerDraftZone(zone,q)};window.addEventListener('hani-owner-drafts-synced',refresh);}
 const edit=item=>{
  editor.replaceChildren();const title=t('h3',item?.id?'تعديل المسودة':item.kind==='letter'?'مسودة خطاب فارغ':'مسودة غياب معلم');editor.append(title);
  const values={kind:item.kind,...(item.id?{id:item.id}:{})};let fields={};
  const text=(name,label,value,max,tag='input')=>{const x=field(editor,label,t(tag));x.value=value||'';x.maxLength=max;x.name=name;fields[name]=x;return x};
  if(item.kind==='letter'){text('recipient','إلى',item.recipient,200);text('title','عنوان الخطاب',item.title,200);text('body','نص الخطاب',item.body,4000,'textarea')}
  else{const teacher=field(editor,'المعلم',t('select'));teacher.name='teacher';teacher.id='offlineAbsenceTeacher';const placeholder=t('option','اختر المعلم');placeholder.value='';teacher.append(placeholder);for(const p of pack.teachers){const o=t('option',p.name+' ('+p.id+')');o.value=p.id;teacher.append(o)}teacher.value=item.teacher||'';fields.teacher=teacher;for(const [name,label] of [['from','من'],['to','إلى']]){const x=field(editor,label,t('input'));x.name=name;x.type='date';x.value=item[name]||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());fields[name]=x}text('notes','سبب الغياب / ملاحظات (اختياري)',item.notes,1000,'textarea')}
  const save=t('button','حفظ المسودة على الجهاز'),cancel=t('button','إلغاء التعديل');save.type=cancel.type='button';
  let pad=null,signed=null;
  if(item.kind==='absence'&&window.SchoolInk496){
   const canvas=field(editor,'توقيع المدير الشخصي (اختياري للإرسال التلقائي)',t('canvas'));canvas.width=640;canvas.height=240;canvas.style.cssText='width:100%;height:180px;max-width:100%;border:1px solid #afc6bd;touch-action:none;background:white';canvas.id='offlineAbsenceInk';pad=SchoolInk496.pad(canvas);
   const clear=t('button','مسح التوقيع');clear.type='button';clear.onclick=()=>pad.clear();editor.append(clear,t('p','التوقيع وإرسال الغياب إجراء رسمي عند عودة الاتصال. لن تُرسل مساءلة غير موقعة؛ حصص الانتظار تتولد من الجدول المركزي وقد تحتاج بعض الحصص إلى مراجعتك.'));
   signed=t('button','توقيع وحفظ للإرسال تلقائيًا عند الاتصال');signed.type='button';signed.id='offlineQueueSignedAbsence';
  }
  async function saveIntent(send=false){save.disabled=true;if(signed)signed.disabled=true;try{for(const [name,x] of Object.entries(fields))values[name]=x.value;
   if(send){const ink=pad?.vector();if(!ink?.strokes?.some(x=>x.points?.length>=2)||ink.legacy)throw Error('ارسم توقيعك الشخصي قبل الإرسال');if(!pack.teachers.find(x=>x.id===values.teacher)?.target)throw Error('المعلم غير مرتبط بحساب مؤكد في هذه النسخة؛ احفظ المسودة دون إرسال.');values.sendIntent='sign-and-send-on-reconnect';values.ink=ink;}
   else {delete values.sendIntent;delete values.ink;}
   await q.saveOwnerDraft(values);editor.replaceChildren();await ownerDraftZone(zone,q);window.dispatchEvent(new Event('hani-owner-drafts-changed'));
  }catch(e){note.textContent=e.message;save.disabled=false;if(signed)signed.disabled=false;}}
  save.onclick=()=>void saveIntent(false);if(signed)signed.onclick=()=>void saveIntent(true);
  cancel.onclick=()=>editor.replaceChildren();editor.append(save);if(signed)editor.append(signed);editor.append(cancel);
 };
 const letter=t('button','＋ مسودة خطاب فارغ'),absence=t('button','＋ مسودة غياب معلم');letter.type=absence.type='button';letter.id='offlineNewLetterDraft';absence.id='offlineNewAbsenceDraft';letter.onclick=()=>edit({kind:'letter'});absence.disabled=!pack.teachers.length;absence.onclick=()=>edit({kind:'absence'});zone.insertBefore(letter,list);zone.insertBefore(absence,list);
 for(const item of pack.drafts){
  const card=t('article');card.dataset.draftId=item.id;
  const state=item.kind==='absence'?({pending:item.sendIntent?'موقّعة — بانتظار الإرسال تلقائيًا':'محفوظة على الجهاز — بانتظار المزامنة للمراجعة',sending:'بانتظار تأكيد الخادم؛ لا تكرر التسجيل',synced:'متزامنة مع مرفقي — تحتاج مراجعة وتوقيع المدير',sent:'تم تسجيل الغياب وإرسال المساءلة للمعلم؛ ليست معتمدة نهائيًا',conflict:'تحتاج مراجعة — لم يتأكد الإرسال',blocked:'تحتاج مراجعة'}[item.syncState]||'لم يصدر ولم يرسل.'):(item.reviewedAt?'فُتح للمراجعة سابقًا؛ لا يعني أنه صدر.':'لم يصدر ولم يرسل.');
  card.append(t('h3',item.kind==='letter'?item.title:'غياب '+(pack.teachers.find(x=>x.id===item.teacher)?.name||item.teacher)),t('p',item.kind==='letter'?'إلى: '+item.recipient:item.from+' — '+item.to),t('small',state));
  if(item.syncError)card.append(t('p',item.syncError));if(item.waitingSummary){const w=item.waitingSummary;card.append(t('p','الانتظار: '+w.assignments+' مجموعات، '+w.unassigned+' دون بديل، '+w.missing+' طلاب بلا جدول، '+w.skipped+' أيام تحتاج مراجعة'))}
  const update=t('button','تعديل'),remove=t('button',item.syncState==='sent'?'إخفاء الإيصال من الجهاز':'حذف المسودة'),review=t('button',item.kind==='absence'&&item.syncState==='synced'?'فتح المسودة المركزية والتوقيع':item.syncState==='sent'?'فتح المساءلة المرسلة':nativeFormPath()?'فتح للمراجعة في النموذج الأصلي':'العودة لمنظومتي المدرسية لمراجعتها');update.type=remove.type=review.type='button';
  update.disabled=item.kind==='absence'&&item.syncState&&!['pending'].includes(item.syncState);
  update.onclick=()=>edit(item);remove.onclick=async()=>{if(confirm(item.syncState==='sent'?'إخفاء الإيصال المحلي فقط؟ يبقى سجل الغياب والمسألة على الخادم.':'إلغاء المسودة غير الصادرة؟ لا يحذف هذا أي سجل رسمي.'))try{await q.removeOwnerDraft(item.id);await ownerDraftZone(zone,q);window.dispatchEvent(new Event('hani-owner-drafts-changed'))}catch(e){note.textContent=e.message}};
  const navigate=path=>(window.HaniViewGuard?.navigate||location.assign.bind(location))(path);
  review.onclick=async()=>{if(!navigator.onLine||document.documentElement.dataset.haniNetwork==='offline'){note.textContent='المسودة محفوظة؛ افتحها للمراجعة عند عودة الاتصال.';return}
   if(item.kind==='absence'&&item.syncState==='sent'){if(item.recordId)navigate('/hani-sequential-ui.html?portal=1&record='+encodeURIComponent(item.recordId));return;}
   if(item.kind==='absence'&&item.syncState==='synced'){navigate('/hani-staff-ledger.html?portal=1&v5=1&pendingDraft='+encodeURIComponent(item.id));return;}
   if(item.kind==='absence'&&(item.syncState==='sending'||['conflict','blocked'].includes(item.syncState)&&item.centralFingerprint)){note.textContent='أعد محاولة التحقق من الطابور قبل فتح النموذج حتى لا تكرر المساءلة.';return;}
   if(!nativeFormPath()){try{sessionStorage.setItem('hani-resume-owner-draft-v1',item.id)}catch{}location.assign('/api/signing/v5-original/index.html');return}if(item.reviewedAt&&!confirm('فُتحت هذه المسودة للمراجعة سابقًا. تأكد من عدم إصدارها قبل إعادة فتح النموذج.'))return;review.disabled=true;try{nativeDraftForm(await q.reviewOwnerDraft(item.id))}catch(e){note.textContent=e.message;review.disabled=false}
  };
  if(item.kind==='absence'&&['conflict','blocked','sending'].includes(item.syncState)){const retry=t('button','إعادة محاولة التحقق');retry.type='button';retry.onclick=async()=>{try{await q.retryOwnerDraft(item.id);await ownerDraftZone(zone,q);window.dispatchEvent(new Event('hani-owner-drafts-changed'))}catch(e){note.textContent=e.message}};card.append(retry);}
  card.append(update,remove,review);list.append(card);
 }
}
async function mount(root){
 const q=window.HaniOfflineQueue;if(!q)return;
 revokePreviews();root.replaceChildren();const heading=t('h2','متابعة اليوم دون اتصال'),status=t('p'),view=t('div'),grab=t('button','تجهيز بيانات اليوم لهذا الجهاز');heading.id='offlineWorkspaceHeading';status.setAttribute('role','status');const ownerZone=t('section');ownerZone.id='offlineOwnerDrafts';root.append(heading,grab,status,view,ownerZone);const account=(await q.list()).account;if(account?.role==='manager'){try{await ownerDraftZone(ownerZone,q)}catch(e){if(!q.isOpen())throw e;ownerZone.replaceChildren(t('p','تعذر فتح مسودات المعلمين: '+e.message));}}else ownerZone.hidden=true;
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
  const choice=select(card,'الحضور',att,r.status);choice.disabled=!!r.locked;if(r.locked)card.append(t('p','عرض فقط — الحصة غير مسندة لك أو سبق اعتماد إجراء اليوم.'));
  for(const o of choice.options)if(!['present','absent','excused-leave'].includes(o.value)&&o.value!==r.status)o.disabled=true;
  if(snap.role==='manager'){
   produce=async()=>{if(!['present','absent','excused-leave'].includes(choice.value)||choice.value===r.status)throw Error('اختر حالة حضور جديدة');return {...base,action:'mark',student:r.student,version:r.version,period:r.period,status:choice.value}};
   if(!r.locked&&!shownStudents.has(r.student)){shownStudents.add(r.student);const fieldset=t('fieldset');fieldset.append(t('legend','إجراء يومي للحصص المسندة لك فقط'));const enqueue=async data=>{try{await q.enqueue({...base,student:r.student,version:r.version,...data});message.textContent='حُفظ مشفرًا على هذا الجهاز. لم يُرسل إلى الخادم.';for(const b of fieldset.querySelectorAll('button'))b.disabled=true;window.dispatchEvent(new Event('hani-offline-changed'))}catch(e){message.textContent=e.message}};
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
 const button=t('button','حفظ محلي دون اتصال');button.type='button';if(snap.role==='manager'&&r.locked)button.disabled=true;button.onclick=async()=>{button.disabled=true;try{await q.enqueue(await produce());if(!card.isConnected)return;message.textContent='حُفظ مشفرًا على هذا الجهاز. لم يُرسل إلى الخادم.';for(const el of card.querySelectorAll('input,select,textarea,button'))el.disabled=true;window.dispatchEvent(new Event('hani-offline-changed'));}catch(e){message.textContent=e.message;button.disabled=false}};card.append(button,message);
 }
 if(!snap.rows.length)rows.append(t('p','لا توجد بيانات طلاب في كشف اليوم المحفوظ. عند الاتصال، تُحدّث البيانات تلقائيًا إذا لم توجد عمليات معلقة.'));const queued=(await q.list()).items;if(root.contains(view))addSequential(view,snap,queued,q);
 };
 grab.type='button';if(!navigator.onLine||document.documentElement.dataset.haniNetwork==='offline'){grab.disabled=true;grab.title='تجهيز بيانات جديدة يحتاج اتصالًا بالخادم';}grab.onclick=async()=>{grab.disabled=true;try{const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());await q.capture(day);if(root.contains(view)){await show();status.textContent='جُهزت نسخة مشفرة من بيانات اليوم لهذا الحساب';}}catch(e){status.textContent=e.message}finally{grab.disabled=false}};
 try{await show()}catch(e){status.textContent=e.message;}
}
window.HaniOfflineWorkspace=Object.freeze({mount,resumeOwnerDraft:async id=>{if(!nativeFormPath()||!/^[0-9a-f-]{36}$/.test(id))throw Error('المسودة غير متاحة');const q=window.HaniOfflineQueue,pack=await q.ownerDrafts(),item=pack?.drafts?.find(x=>x.id===id);if(!item)throw Error('المسودة غير متاحة للحساب الحالي');if(item.kind==='absence'&&item.syncState==='synced'){(window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-staff-ledger.html?portal=1&v5=1&pendingDraft='+encodeURIComponent(item.id));return}if(item.kind==='absence'&&item.syncState==='sent')throw Error('المسودة أرسلت بالفعل؛ افتح المساءلة من الإيصال');if(item.reviewedAt&&!confirm('فُتحت هذه المسودة للمراجعة سابقًا. تأكد من عدم إصدارها قبل إعادة فتح النموذج.'))return;nativeDraftForm(await q.reviewOwnerDraft(id))},unmount:root=>{revokePreviews();root.replaceChildren();}});
})();
