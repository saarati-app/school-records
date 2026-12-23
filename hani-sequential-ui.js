'use strict';
(()=>{const $=s=>document.querySelector(s);let sourceUrl=null,family=null,sourceEpoch=0;let token='',record='',actor=null,current=null,busy=false,pad=null,poll=null,inboxVersion='';const status=(s,kind='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('#status'),s,kind):($('#status').textContent=s);const labels={manager:'المدير',teacher:'المعلم',supervisor:'المشرف',parent:'ولي الأمر',student:'الطالب'};
const cleanV5=new URLSearchParams(location.search).get('v5')==='1';
function setupCleanV5(){
 if(!cleanV5)return;
 document.title='التوقيع التتابعي — سجلاتي المدرسية V5';
 $('#signing-heading').textContent='التوقيع التتابعي';
 $('#signing-description').textContent='إرسال المستند للموقّعين بالترتيب، ثم اعتماده وتصديره.';
 $('#v5-signing-file-label').hidden=false;
 $('#v5-signing-back').onclick=()=>{
  if(hasDraft()&&!confirm('الرجوع دون حفظ ما كتبته أو رسمته؟'))return;
  location.assign('/api/signing/v5-original/index.html');
 };
 $('#v5-signing-file').addEventListener('change',()=>{
  const supplied=!!$('#v5-signing-file').files?.[0];
  $('#template').disabled=supplied;$('#template-preview').disabled=supplied;
 });
}
async function sourceForV5(positions){
 const file=cleanV5?$('#v5-signing-file').files?.[0]:null;
 if(!file)return {templateId:$('#template').value,positions};
 if(file.size>2*1024*1024)throw Error('حجم PDF يتجاوز ٢ ميجابايت؛ اختر نسخة أصغر.');
 const raw=new Uint8Array(await file.arrayBuffer());
 if(raw.length<5||String.fromCharCode(...raw.slice(0,5))!=='%PDF-')throw Error('اختر ملف PDF صالحًا.');
 // Convert in bounded chunks; the server validates content, positions and ownership.
 let encoded='';for(let at=0;at<raw.length;at+=16384)encoded+=String.fromCharCode(...raw.subarray(at,at+16384));
 return {source:{pdf:btoa(encoded),positions}};
}
setupCleanV5();
let networkState=navigator.onLine===false?'offline':'online';
function showNetwork(state){
 networkState=state;
 const notice=$('#connection-status');
 notice.hidden=state==='online';
 notice.textContent=state==='offline'?'الاتصال بالخادم متوقف. الكتابة والرسم تبقى في هذه الصفحة فقط؛ لا تُرسل تلقائيًا. لا تغلق الصفحة.':state==='checking'?'عاد الاتصال. جارٍ التحقق من أحدث نسخة قبل السماح بالحفظ.':'';
}
async function request(path,method='GET',data){
 let response;
 try{response=await fetch('/api/signing'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store'});}
 catch(e){if(actor&&record){showNetwork('offline');throw Object.assign(Error('تعذر الاتصال بالخادم؛ راجع النسخة قبل محاولة الحفظ مجددًا.'),{connectionFailed:true});}throw e;}
 const v=await response.json();if(!response.ok)throw Object.assign(Error(v.error||'تعذر الإجراء'),{status:response.status});return v;
}
function renderInk(container,ink,size){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 600 220');svg.setAttribute('role','img');svg.setAttribute('aria-label','توقيع محفوظ باللون الأزرق');svg.style.cssText='display:block;width:100%;max-width:480px;height:auto;border:1px solid #d8e5dd;background:white';const g=document.createElementNS(ns,'g'),scale=size||1;g.setAttribute('transform','translate('+300*(1-scale)+' '+110*(1-scale)+') scale('+scale+')');for(const stroke of ink.strokes){const path=document.createElementNS(ns,'path');const pts=stroke.points;path.setAttribute('d',pts.map((q,i)=>(i?'L':'M')+q[0]*600+' '+q[1]*220).join(' ')+(pts.length===1?' l0.01 0':''));path.setAttribute('stroke','#194da6');path.setAttribute('stroke-width',stroke.width*600);path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');path.setAttribute('fill','none');g.append(path)}svg.append(g);container.append(svg);}
async function downloadPdf(version,id=record){const suffix=version===undefined?'':'?version='+encodeURIComponent(version);const response=await fetch('/api/signing/records/'+encodeURIComponent(id)+'/pdf'+suffix,{headers:{...(token?{Authorization:'Bearer '+token}:{})},cache:'no-store'});if(!response.ok)throw Object.assign(Error('تعذر تصدير النسخة المعتمدة'),{status:response.status});const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download=id+(version===undefined?'-signatures':'-v'+version)+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function closeSource(){sourceEpoch++;if(sourceUrl)URL.revokeObjectURL(sourceUrl);sourceUrl=null;$('#source-frame').removeAttribute('src');$('#source-pages')?.replaceChildren();$('#source-view').hidden=true;}
const accountability=r=>r?.accountability?.schema===1?r.accountability:null;
let accountabilityStale=false;
function renderAccountability(a,next,own,approved){
 accountabilityStale=false;
 const fmt=new Intl.DateTimeFormat('ar-SA',{timeZone:'Asia/Riyadh',calendar:'islamic-umalqura',year:'numeric',month:'2-digit',day:'2-digit',numberingSystem:'arab'});
 const labelDate=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return 'غير متاح';const d=new Date(s+'T12:00:00Z');if(!Number.isFinite(+d))return 'غير متاح';const p=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value]));return '\u2066'+[p.year,p.month,p.day].join('-')+'\u2069 هـ · \u2066'+s+'\u2069 م'};
 $('#accountability-origin').hidden=!a;
 $('#accountability-origin-teacher').textContent=a?(a.teacherName||a.teacher):'';
 $('#accountability-origin-from').textContent=a?labelDate(a.from):'';
 $('#accountability-origin-to').textContent=a?labelDate(a.to):'';
 $('#sign').classList.toggle('accountability-required',!!a&&!approved&&own&&['manager','teacher'].includes(next?.role));
 $('#approve').classList.toggle('accountability-required',!!a&&!approved&&!next&&actor?.role==='manager');
 $('#accountability-saved').hidden=!a||!(a.reply||a.decision);
 for(const k of ['reply','decision']){
  const v=a?.[k]||'';
  const el=$('#accountability-saved-'+k);
  el.textContent=v;el.hidden=!v;$('#accountability-saved-'+k+'-label').hidden=!v;
  $('#accountability-'+k).value='';
 }
 $('#accountability-reply-area').hidden=!(a&&!approved&&own&&next?.role==='teacher'&&actor?.id===a.teacher);
 const attachmentArea=$('#accountability-attachment-area'),attachmentList=$('#accountability-attachment-list');
 attachmentArea.hidden=$('#accountability-reply-area').hidden;$('#accountability-attachments').value='';
 attachmentList.hidden=!a?.attachments?.length;attachmentList.replaceChildren();if(a?.attachments?.length){const h=document.createElement('h3');h.textContent='مرفقات إفادة المعلم';attachmentList.append(h);}
 for(const f of a?.attachments||[]){const link=document.createElement('button');link.type='button';link.textContent='تنزيل المرفق: '+f.name;link.onclick=()=>{const bytes=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0)),u=URL.createObjectURL(new Blob([bytes],{type:f.type})),a=document.createElement('a');a.href=u;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)};attachmentList.append(link)}

 $('#accountability-decision-area').hidden=!(a&&!approved&&!next&&actor?.role==='manager');
}
function markAccountabilityStale(){
 accountabilityStale=true;
 $('#sync-notice').textContent='تغيّر المستند على الخادم. المسودة هنا لم تُرسل تلقائيًا؛ انسخ ما تحتاجه قبل تحميل النسخة الأحدث.';
 $('#sync-notice').hidden=false;$('#sync-reload').hidden=false;
}
async function verifyAccountabilitySession(){
 const fresh=await request('/me');if(!actor||fresh.id!==actor.id||fresh.role!==actor.role){reset();throw Error('تغيرت جلسة الدخول؛ افتح المساءلة مجددًا');}
}
const nativeAssignment=r=>!!(r?.source&&/^v5-native-[a-f0-9]{64}$/.test(r.id)&&r.body?.startsWith('تكليف معلم بالقيام بأعمال مدير المدرسة\n')&&r.slots?.length===2&&r.slots[0].role==='manager'&&r.slots[1].role==='teacher');
const nativeTableLetter=r=>!!(r?.source&&/^v5-native-[a-f0-9]{64}$/.test(r.id)&&r.body?.startsWith('خطاب رسمي بجدول توقيع\n')&&r.slots?.length>0&&r.slots[0].role==='manager'&&r.slots.slice(1).every(s=>/^cell-[1-9][0-9]*-[1-9][0-9]*$/.test(s.id)));
const paperAttendance=r=>r?.paperAttendance?.schema===1?r.paperAttendance:null;
const protectedDraft=r=>!!(accountability(r)||paperAttendance(r));
const isPaperTimeSlot=s=>s?.id==='arrival'||s?.id==='departure';
const paperSlotName=s=>({arrival:'الحضور',departure:'الانصراف',manager:'المدير'})[s.id]||labels[s.role];
function renderPaper(p,next,own,approved){
 const summary=$('#paper-attendance-saved');summary.hidden=!p;summary.replaceChildren();
 if(p){
  summary.append(document.createTextNode('من: مدير مدرسة الحني الابتدائية | إلى: '+(p.recipient||'—')+' | المعلم: '+p.displayName+' | التاريخ: '));
  for(const [value,label] of [[p.date,' | الحضور: '],[p.arrival,' | الانصراف: '],[p.departure,'']]){
   const n=document.createElement('bdi');if(value)n.dir='ltr';n.textContent=value||'لم يسجل';summary.append(n,document.createTextNode(label));
  }
  if(p.notes)summary.append(document.createTextNode(' | الملاحظات: '+p.notes));
 }
 $('#paper-time-area').hidden=!(p&&!approved&&own&&isPaperTimeSlot(next));
 $('#paper-time-label').textContent=next?.id==='departure'?'وقت الانصراف':'وقت الحضور';
 $('#paper-time').value='';
}
function clearPaperCreate(){document.body.classList.remove('paper-focused');$('#paper-attendance-create').hidden=true;$('#paper-teacher').replaceChildren();$('#paper-date').value='';$('#paper-recipient').value='';$('#paper-notes').value='';$('#paper-fields').disabled=false;$('#paper-all').hidden=true;$('#paper-availability').hidden=true;$('#paper-availability').textContent='';}
async function setupPaperCreate(){
 clearPaperCreate();if(actor.role!=='manager')return;
 const focused=new URLSearchParams(location.search).get('paper')==='1';
 function unavailable(message){if(!focused)return;document.body.classList.add('paper-focused');$('#paper-attendance-create').hidden=false;$('#paper-all').hidden=false;$('#paper-fields').disabled=true;$('#paper-availability').hidden=false;$('#paper-availability').textContent=message;}
 let o;try{o=await request('/paper-attendance');}catch(e){if(e.status===403||e.status===404){unavailable('سجل تعطل حضوري غير متاح لهذا الحساب حالياً.');return;}throw e;}
 if(!Array.isArray(o.teachers)||!o.teachers.length){unavailable('لا توجد حسابات معلمين مرتبطة ومفعلة. اربط المعلم أولاً من إدارة الحسابات.');return;}
 const list=$('#paper-teacher');list.append(new Option('اختر المعلم',''));
 for(const t of o.teachers)list.append(new Option(t.name||t.id,t.id));
 $('#paper-date').value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());$('#paper-attendance-create').hidden=false;
 if(focused){document.body.classList.add('paper-focused');$('#paper-all').hidden=false;$('#paper-attendance-create').scrollIntoView({block:'start'});}
}
$('#paper-create').onclick=()=>run(async()=>{
 if(actor?.role!=='manager'||$('#paper-attendance-create').hidden||$('#paper-fields').disabled)return;
 if(hasDraft())return status('احفظ ما كتبته أو رسمته، أو امسحه، قبل فتح سجل آخر','error');
 const teacher=$('#paper-teacher').value,date=$('#paper-date').value;
 if(!teacher||!/^\d{4}-\d{2}-\d{2}$/.test(date))return status('اختر المعلم وحدد تاريخ السجل','error');
 await verifyAccountabilitySession();
 const recipient=$('#paper-recipient').value.trim(),notes=$('#paper-notes').value.trim();
 const opened=await request('/paper-attendance','POST',{teacher,date,recipient,notes});
 if(!paperAttendance(opened)||!opened.id)throw Error('تعذر فتح سجل الحضور الورقي');
 record=opened.id;current=opened;render();await receipts();await inbox();status('تم إرسال طلب تسجيل الدخول والخروج إلى المعلم، ويعود إليك بعد توقيعه','success');
});
function render(){const r=current;if(!r)return;void refreshSupervisorReview(true);const cancelled=!!r.cancelled;const canCancel=actor.role==='manager'&&!cancelled&&!r.approval&&!r.student&&!r.accountability&&!r.paperAttendance&&!r.appreciation&&!/^(?:absence|waiting|paper-attendance|appreciation)-/.test(r.id);$('#cancel-area').hidden=!canCancel;$('#cancel-reason').value='';$('#sync-notice').hidden=true;$('#sync-reload').hidden=true;$('#ack-area').hidden=actor.role==='manager'||cancelled;$('#receipts-area').hidden=actor.role!=='manager';$('#receipts-list').replaceChildren();closeSource();const fullDocument=canPreviewFull(r);$('#source-preview').hidden=cancelled||!fullDocument;$('#source-preview').textContent=r.approval?'معاينة المستند المعتمد PDF':'معاينة المستند الكامل PDF قبل الاعتماد';if(fullDocument&&!cancelled&&actor.role!=='manager'&&!!(r.source||r.accountability||r.paperAttendance))void openSourcePdf().catch(e=>{if(current===r)status(e.status===409?'تغير المستند؛ حدّث المعاينة':'تعذر فتح PDF؛ استخدم زر عرض المستند الكامل','error')});$('#document').hidden=false;$('#body').textContent=r.body;const num=$('#transaction-number');if(num){num.hidden=!r.transactionNumber;num.textContent=r.transactionNumber?'رقم المعاملة: '+r.transactionNumber:'';}$('#steps').replaceChildren(...r.slots.map(s=>{const li=document.createElement('li');li.textContent=(s.ink?'✓ ':'○ ')+(paperAttendance(r)?paperSlotName(s):(labels[s.role]||s.role)+' — '+s.id);return li}));$('#saved-ink').replaceChildren();for(const slot of r.slots.filter(s=>s.ink)){const label=document.createElement('p');label.textContent=(labels[slot.role]||slot.role)+' — '+(slot.method==='proxy'?'بالنيابة — المنفذ: '+slot.signedBy:slot.method==='in-person'?'حضوري':'عن بُعد');$('#saved-ink').append(label);renderInk($('#saved-ink'),slot.ink,slot.size);}const next=cancelled?null:r.slots.find(s=>!s.ink);$('#state').textContent=cancelled?'ملغى — '+String(r.cancelled.reason||''):r.approval?'معتمد ومقفل':next?'بانتظار '+(paperAttendance(r)?paperSlotName(next):labels[next.role]):'بانتظار الاعتماد النهائي';const own=!!next&&next.account===actor.id&&next.role===actor.role,proxy=!!next&&actor.role==='manager'&&next.delegation?.account===actor.id&&!(accountability(r)&&next.role==='teacher')&&!paperAttendance(r);renderPaper(paperAttendance(r),next,own,!!r.approval);renderAccountability(accountability(r),next,own,!!r.approval);$('#sign-area').hidden=!!r.approval||(!own&&!proxy);$('#delegate-area').hidden=!!r.approval||!own||actor.role==='manager'||protectedDraft(r);$('#revoke-delegate').hidden=!next?.delegation;for(const opt of $('#method').options)opt.hidden=opt.value==='proxy'?!proxy:!own;if(proxy&&!own)$('#method').value='proxy';else if($('#method').value==='proxy')$('#method').value='remote';$('#grant-area').hidden=actor.role!=='manager'||!!paperAttendance(r);const official=!r.student&&!r.paperAttendance&&!r.appreciation&&r.slots.length>0&&r.slots.every(s=>['manager','teacher'].includes(s.role))&&(/^v5-(?:meeting|editorial|native)-[a-f0-9]{64}$/.test(r.id)||!!r.accountability||!!r.source?.templateId);const visibility=r.supervisorVisibility||(r.readGrants?'explicit':official?'school':'explicit');$('#supervisor-visibility-state').textContent=visibility==='school'?'متاح للمشرفين في المدرسة إلا المستبعدين':visibility==='hidden'?'مخفي عن جميع المشرفين':'متاح للمشرفين المحددين فقط';$('#supervisor-show-school').hidden=!official;$('#granted-list').textContent='المحددون: '+(r.readGrants||[]).map(g=>g.account).join('، ')+' · المستبعدون: '+(r.supervisorExclusions||[]).join('، ');$('#export-pdf').hidden=!r.approval;$('#export-pdf').textContent=r.source||protectedDraft(r)?'تنزيل المستند المعتمد PDF':'تنزيل ملحق التوقيعات المعتمد PDF';$('#archive-pdf').replaceChildren(...(r.history||[]).map(h=>{const b=document.createElement('button');b.type='button';b.textContent=(paperAttendance(h.snapshot)?'الحضور الورقي المعتمد السابق — ':accountability(h.snapshot)?'المساءلة المعتمدة السابقة — ':'ملحق النسخة المعتمدة السابقة — ')+h.snapshot.version;b.onclick=()=>run(()=>downloadPdf(h.snapshot.version));return b}));$('#approve').hidden=cancelled||!!r.approval||!!next||actor.role!=='manager';$('#reopen-area').hidden=!r.approval||actor.role!=='manager';if(!$('#sign-area').hidden&&!pad){pad=SchoolInk496.pad($('#pad'));}if(pad)pad.clear();}
async function inbox(){const rows=await request('/records');if(!actor)return;const pending=rows.filter(r=>r.next||r.canApprove).length;const version=JSON.stringify(rows);if(version===inboxVersion)return;inboxVersion=version;$('#notice').textContent=pending?'لديك '+pending+' مستند بانتظار إجراء منك':'لا توجد مستندات بانتظار إجراء منك';$('#inbox-list').replaceChildren(...rows.map(r=>{const b=document.createElement('button');b.type='button';b.dataset.record=r.id;b.dataset.state=r.cancelled?'cancelled':r.approved?'approved':r.next||r.canApprove?'pending':'waiting';b.textContent=(r.title||r.id)+' — '+(r.cancelled?'ملغى':r.approved?'معتمد':r.next?'بانتظار توقيعك':r.canApprove?'بانتظار اعتمادك':'بانتظار إجراء آخر');b.onclick=()=>run(async()=>{if(hasDraft())return status('احفظ ما كتبته أو رسمته، أو امسحه، قبل فتح مستند آخر','error');const next=await request('/records/'+encodeURIComponent(r.id));record=r.id;current=next;render();await receipts();status('تم فتح المستند','success')});return b}));$('#inbox').hidden=false;filterInbox();}
function filterInbox(){const q=$('#inbox-search').value.trim().toLowerCase(),state=$('#inbox-filter').value;for(const b of $('#inbox-list').children)b.hidden=!!(q&&!b.textContent.toLowerCase().includes(q)||state&&b.dataset.state!==state)}$('#inbox-search').oninput=filterInbox;$('#inbox-filter').onchange=filterInbox;
function addSlot(){const row=document.createElement('fieldset');row.innerHTML='<legend>موضع توقيع</legend><label>اختيار صاحب التوقيع<select data-f="account"></select></label><label>الدور<select data-f="role"><option value="manager">المدير</option><option value="teacher">المعلم</option><option value="supervisor">المشرف</option><option value="parent">ولي الأمر</option><option value="student">الطالب</option></select></label><label>الصفحة<input data-f="page" type="number" min="1" value="1"></label><label>الموضع الأفقي %<input data-f="x" type="number" min="0" max="100" value="10"></label><label>الموضع الرأسي %<input data-f="y" type="number" min="0" max="100" value="70"></label><label>العرض %<input data-f="w" type="number" min="1" max="100" value="25"></label><label>الارتفاع %<input data-f="h" type="number" min="1" max="100" value="8"></label>';const remove=document.createElement('button');remove.textContent='حذف الموضع';remove.onclick=()=>row.remove();row.append(remove);const role=row.querySelector('[data-f="role"]'),account=row.querySelector('[data-f="account"]');const fill=()=>{const previous=account.value;const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='اختر الحساب';account.replaceChildren(placeholder,...(family?.accounts||[]).filter(a=>a.role===role.value).map(a=>{const o=document.createElement('option');o.value=a.id;o.textContent=a.name||a.id;return o}));if([...account.options].some(o=>o.value===previous))account.value=previous;else if(role.value==='manager'&&actor?.role==='manager'&&[...account.options].some(o=>o.value===actor.id))account.value=actor.id;};role.addEventListener('change',fill);row.refreshAccounts=fill;fill();$('#new-slots').append(row);}
async function familyDirectory(){if(actor.role!=='manager')return;family=await request('/parent-link');for(const row of $('#new-slots').children)row.refreshAccounts?.();const options=(role,placeholder)=>{const o=document.createElement('option');o.value='';o.textContent=placeholder;return [o,...family.accounts.filter(a=>a.role===role).map(a=>{const o=document.createElement('option');o.value=a.id;o.textContent=a.id;return o})]};for(const [id,role,placeholder] of [['#family-parent','parent','اختر ولي الأمر'],['#family-student','student','اختر الطالب'],['#new-student','student','بدون طالب']]){const el=$(id),old=el.value;el.replaceChildren(...options(role,placeholder));if([...el.options].some(o=>o.value===old))el.value=old;}$('#family-list').replaceChildren(...family.links.map(l=>{const p=document.createElement('p');p.textContent=l.parent+' — '+l.student;return p}));$('#family-area').hidden=cleanV5;}
async function familyChange(enabled){const parent=$('#family-parent').value,student=$('#family-student').value;if(!parent||!student)return status('اختر ولي الأمر والطالب','error');await request('/parent-link','POST',{parent,student,enabled});await familyDirectory();status(enabled?'تم اعتماد ربط ولي الأمر':'تم إلغاء ربط ولي الأمر','success');}
$('#family-link').onclick=()=>run(()=>familyChange(true));$('#family-unlink').onclick=()=>run(()=>familyChange(false));
async function receipts(){if(actor.role!=='manager'||!current)return;const rows=await request('/records/'+encodeURIComponent(record)+'/receipts');$('#receipts-list').replaceChildren(...rows.map(r=>{const p=document.createElement('p');p.textContent=r.actor+' — الإصدار '+r.version+' — '+new Date(r.viewed_at).toLocaleString('ar-SA');return p}));if(!rows.length)$('#receipts-list').textContent='لا توجد تأكيدات اطلاع بعد';}
$('#ack-read').onclick=()=>run(async()=>{await request('/records/'+encodeURIComponent(record)+'/ack','POST',{version:current.version});status('تم تسجيل تأكيد الاطلاع','success');});
async function setupCreate(){if(actor.role!=='manager')return;const rows=await request('/templates');const groups=new Map();for(const r of rows){if(!groups.has(r.category)){const g=document.createElement('optgroup');g.label=r.category;groups.set(r.category,g)}const o=document.createElement('option');o.value=r.id;o.textContent=r.title;groups.get(r.category).append(o)}$('#template').replaceChildren(...groups.values());$('#new-slots').replaceChildren();addSlot();$('#create-area').hidden=false;if(cleanV5){$('#v5-signing-file').value='';$('#template').disabled=false;$('#template-preview').disabled=false;$('#new-id').value='v5-signature-'+crypto.randomUUID();}}
$('#add-slot').onclick=addSlot;
$('#template-preview').onclick=()=>run(async()=>{const r=await fetch('/api/signing/templates/'+encodeURIComponent($('#template').value)+'/pdf',{headers:{...(token?{Authorization:'Bearer '+token}:{})}});if(!r.ok)throw Error('تعذر فتح القالب');const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download=$('#template').value+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);});
$('#create-record').onclick=()=>run(async()=>{const fields=[...$('#new-slots').children].map(el=>Object.fromEntries([...el.querySelectorAll('[data-f]')].map(i=>[i.dataset.f,i.value.trim()])));const slots=fields.map((f,i)=>({id:'slot-'+(i+1),account:f.account,role:f.role}));const positions=fields.map((f,i)=>({slot:slots[i].id,page:Number(f.page),x:Number(f.x)/100,y:Number(f.y)/100,w:Number(f.w)/100,h:Number(f.h)/100}));const id=$('#new-id').value.trim(),body=$('#new-body').value.trim();if(!id||!body||!slots.length||slots.some(s=>!s.account))return status('أكمل بيانات المستند والموقّعين','error');const sourceInput=await sourceForV5(positions);if(cleanV5)await verifyAccountabilitySession();current=await request('/records','POST',{id,body,slots,...sourceInput,student:$('#new-student').value||null});record=id;if(cleanV5){$('#v5-signing-file').value='';$('#template').disabled=false;$('#template-preview').disabled=false;$('#new-id').value='v5-signature-'+crypto.randomUUID();}render();await receipts();await inbox();status('تم إنشاء مستند التوقيع','success');});
async function cloudArchive(){if(actor.role!=='manager')return;const rows=await request('/archive');$('#cloud-list').replaceChildren(...rows.map(r=>{const item=document.createElement('div'),b=document.createElement('button');b.type='button';b.textContent=r.filename+' — '+Math.ceil(r.bytes/1024)+' KB';b.onclick=()=>run(()=>downloadPdf(r.version,r.record));const prepare=document.createElement('button');prepare.type='button';prepare.textContent='تجهيز للأرشفة في iCloud';prepare.dataset.archiveRecord=r.record;prepare.onclick=()=>run(async()=>{const owner=actor?.id;if(actor?.role!=='manager')throw Error('الأرشفة للمدير فقط');const response=await fetch('/api/signing/records/'+encodeURIComponent(r.record)+'/pdf?version='+encodeURIComponent(r.version),{headers:{...(token?{Authorization:'Bearer '+token}:{})},cache:'no-store'});if(!response.ok)throw Error('تعذر تجهيز الأرشيف');const bytes=await response.arrayBuffer();const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(digest!==r.byte_digest||bytes.byteLength!==Number(r.bytes))throw Error('لم تتطابق سلامة ملف الأرشيف');if(actor?.id!==owner||actor?.role!=='manager')throw Error('تغيرت الجلسة');const file=new File([bytes],r.filename,{type:'application/pdf'});const share=document.createElement('button');share.type='button';share.textContent='مشاركة PDF إلى الملفات';share.onclick=async()=>{if(actor?.id!==owner||actor?.role!=='manager'||!share.isConnected)return;try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});status('انتهت المشاركة؛ تحقق من حفظ الملف في iCloud','pending')}else{const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);status('تم تجهيز التنزيل؛ احفظه في مجلد سجلاتي','pending')}}catch(e){if(e.name!=='AbortError')status('تعذرت المشاركة؛ استخدم التنزيل','error')}};item.querySelector('[data-archive-share]')?.remove();share.dataset.archiveShare='1';item.append(share);status('تم التحقق من سلامة PDF؛ اختر المشاركة إلى الملفات','success')});item.append(b,prepare);return item}));if(rows.length){const group=document.createElement('div'),prepare=document.createElement('button');prepare.type='button';prepare.id='archive-batch-prepare';prepare.textContent='تجهيز دفعة الأرشيف (حتى 20 ملفًا)';const select=document.createElement('select');select.setAttribute('aria-label','دفعة الأرشيف');for(let i=0;i<rows.length;i+=20){const opt=document.createElement('option');opt.value=String(i);opt.textContent=(i+1)+' – '+Math.min(i+20,rows.length);select.append(opt)}group.append(select,prepare);$('#cloud-list').prepend(group);prepare.onclick=()=>run(async()=>{const owner=actor?.id;if(actor?.role!=='manager')throw Error('الأرشفة للمدير فقط');group.querySelector('[data-batch-share]')?.remove();const offset=Number(select.value),batch=rows.slice(offset,offset+20);if(batch.reduce((sum,r)=>sum+Number(r.bytes),0)>50*1024*1024)throw Error('الدفعة كبيرة؛ استخدم تصدير المستندات منفردة');const files=[];for(const r of batch){const response=await fetch('/api/signing/records/'+encodeURIComponent(r.record)+'/pdf?version='+encodeURIComponent(r.version),{headers:{...(token?{Authorization:'Bearer '+token}:{})},cache:'no-store'});if(!response.ok)throw Error('تعذر تجهيز الدفعة؛ لم تتم المشاركة');const bytes=await response.arrayBuffer(),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(digest!==r.byte_digest||bytes.byteLength!==Number(r.bytes))throw Error('فشل التحقق من سلامة الدفعة');files.push(new File([bytes],r.filename,{type:'application/pdf'}))}if(actor?.id!==owner||actor?.role!=='manager'||!group.isConnected)throw Error('تغيرت الجلسة');const share=document.createElement('button');share.type='button';share.dataset.batchShare='1';share.textContent='مشاركة '+files.length+' ملفات PDF إلى iCloud';select.onchange=()=>share.remove();share.onclick=async()=>{if(actor?.id!==owner||actor?.role!=='manager'||!share.isConnected)return;try{if(!navigator.canShare?.({files}))throw Error('المتصفح لا يدعم مشاركة عدة ملفات؛ استخدم التصدير الفردي');await navigator.share({files});status('انتهت المشاركة؛ تحقق من حفظ الملفات في iCloud','pending')}catch(e){if(e.name!=='AbortError')status(e.message,'error')}};group.append(share);status('تم التحقق من سلامة دفعة الأرشيف: '+files.length+' ملفات')})}if(!rows.length)$('#cloud-list').textContent='لا توجد نسخ معتمدة بعد';$('#cloud-archive').hidden=false;}
$('#archive-refresh').onclick=()=>run(cloudArchive);
function roleHome(){const descriptions={manager:'إدارة المستندات والتوقيعات والاعتماد النهائي',teacher:'المستندات المسندة إليك وطلبات التوقيع',supervisor:'السجلات المدرسية المتاحة للاطلاع، المنفذة وغير المعتمدة، وفق إعداد المدير',parent:'المستندات المسندة إلى حسابك فقط',student:'المستندات المسندة إلى حسابك فقط'};$('#role-title').textContent='بوابة '+labels[actor.role];$('#role-description').textContent=descriptions[actor.role];$('#go-create').hidden=actor.role!=='manager';$('#role-home').hidden=false;}
$('#go-inbox').onclick=()=>$('#inbox').scrollIntoView({block:'start'});$('#go-create').onclick=()=>$('#create-area').scrollIntoView({block:'start'});
// Optional, separately stored supervisor review attestation, never an approval slot.
let reviewPad=null,reviewRecord='',reviewVersion=null,reviewRequestId=null,reviewRequestFingerprint='',reviewLoading=false,reviewEpoch=0,reviewFingerprint='';
function reviewDraft(){return !!$('#supervisor-review-form')&&!$('#supervisor-review-form').hidden&&(!!$('#supervisor-review-name').value.trim()||!!reviewPad?.vector()?.strokes?.length)}
function clearReviewDraft(){reviewPad?.clear();if($('#supervisor-review-name'))$('#supervisor-review-name').value='';reviewRequestId=null;reviewRequestFingerprint=''}
function clearSupervisorReview(){if(!$('#supervisor-review-area'))return;reviewEpoch++;reviewRecord='';reviewVersion=null;reviewFingerprint='';clearReviewDraft();$('#supervisor-review-list').replaceChildren();$('#supervisor-review-form').hidden=true;$('#supervisor-review-area').hidden=true;$('#supervisor-review-status').textContent=''}
function reviewStatus(text){$('#supervisor-review-status').textContent=text}
async function downloadReview(id,version,hasArchive){const selected=record,who=actor?.id,school=actor?.school,role=actor?.role,sourceToken=token;const check=async()=>{const a=await request('/me');if(a.id!==who||a.school!==school||a.role!==role){reset();throw Object.assign(Error('تغير الحساب؛ أعد فتح المستند'),{status:401})}};await check();const res=await fetch('/api/signing/records/'+encodeURIComponent(selected)+'/supervisor-reviews/'+encodeURIComponent(id)+'/pdf',{headers:{...(sourceToken?{Authorization:'Bearer '+sourceToken}:{})},cache:'no-store'});if(!res.ok)throw Object.assign(Error('تعذر تنزيل إثبات الاطلاع'),{status:res.status});const blob=await res.blob();await check();if(record!==selected||actor?.id!==who||token!==sourceToken)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(hasArchive?'reviewed-':'review-')+selected+'-v'+version+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function showReviews(rows){const fingerprint=JSON.stringify(rows);if(fingerprint===reviewFingerprint)return;reviewFingerprint=fingerprint;const list=$('#supervisor-review-list');list.replaceChildren();for(const r of rows){const item=document.createElement('article');item.style.cssText='padding:10px;margin:8px 0;border:1px solid #b7d1c5;border-radius:8px;background:white';const name=document.createElement('strong');name.textContent=r.declaredName+' — مشرف (اسم مُدخل ذاتياً)';const detail=document.createElement('p');detail.textContent='الإصدار '+r.version+' · الحساب: '+r.actor+' · '+new Date(r.reviewedAt).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh'});const version=document.createElement('p');version.textContent=r.version===current?.version?'إثبات اطلاع على الإصدار الحالي':'إثبات اطلاع على إصدار سابق — لا يعني توقيع النسخة الحالية';const b=document.createElement('button');b.type='button';b.textContent=r.archiveDigest?'تنزيل المستند المعتمد مع ملحق الاطلاع PDF':'تنزيل إثبات الاطلاع لهذا الإصدار PDF';b.onclick=()=>run(()=>downloadReview(r.id,r.version,!!r.archiveDigest));item.append(name,detail,version);renderInk(item,r.ink,1);item.append(b);list.append(item)}}
async function refreshSupervisorReview(force=false){
 if(!$('#supervisor-review-area'))return;
 if(!actor||!current||!['manager','supervisor'].includes(actor.role)){clearSupervisorReview();return}
 if(reviewRecord!==record){clearSupervisorReview();reviewRecord=record}
 if(reviewLoading||!navigator.onLine)return;reviewLoading=true;const g=reviewEpoch,id=record,who=actor.id;
 try{const v=await request('/records/'+encodeURIComponent(id)+'/supervisor-reviews');if(g!==reviewEpoch||id!==record||who!==actor?.id||v.record!==id||!Array.isArray(v.rows))return;if(v.account!==actor.id||v.role!==actor.role||v.school!==actor.school){reset();status('تغير الحساب؛ أعد فتح المستند','error');return}reviewVersion=v.recordVersion;
  const supervisor=actor.role==='supervisor'&&!current.cancelled;$('#supervisor-review-area').hidden=!supervisor&&!v.rows.length;$('#supervisor-review-form').hidden=!supervisor;
  if(supervisor&&!reviewPad)reviewPad=SchoolInk496.pad($('#supervisor-review-pad'));
  if(force)reviewFingerprint='';showReviews(v.rows);
  if(supervisor&&reviewVersion!==current.version){reviewStatus('تغير إصدار المستند. لم يُحفظ توقيعك؛ امسح المسودة وافتح الإصدار الحالي قبل التوقيع.');$('#supervisor-review-save').disabled=true}
  else {$('#supervisor-review-save').disabled=false;if(supervisor&&!reviewDraft())reviewStatus('يمكنك إضافة توقيع الاطلاع اختياريًا على الإصدار '+reviewVersion)}
 }catch(e){if(g!==reviewEpoch||id!==record||who!==actor?.id)return;if([403,404,401].includes(e.status)){clearSupervisorReview();try{await request('/records/'+encodeURIComponent(id))}catch(access){if([401,403,404].includes(access.status)&&record===id){closeSource();$('#body').textContent='';$('#saved-ink').replaceChildren();current=null;record='';$('#document').hidden=true;status('لم تعد صلاحية الوصول إلى المستند متاحة','error')}}}else if(!$('#supervisor-review-area').hidden)reviewStatus('تعذر تحديث إثباتات المشرف؛ أعد المحاولة عند الاتصال.')}
 finally{reviewLoading=false}
}
if($('#supervisor-review-clear'))$('#supervisor-review-clear').onclick=()=>{clearReviewDraft();reviewStatus('تم مسح المسودة غير المحفوظة');void refreshSupervisorReview(true)};
if($('#supervisor-review-save'))$('#supervisor-review-save').onclick=()=>run(async()=>{if(actor?.role!=='supervisor'||!current||!record||reviewVersion!==current.version)return reviewStatus('افتح الإصدار الحالي للمستند أولًا');const name=$('#supervisor-review-name').value.trim(),ink=reviewPad?.vector();if(!name||!ink?.strokes?.length)return reviewStatus('أدخل اسمك ووقّع في المربع أولًا');if(!navigator.onLine)return reviewStatus('يحتاج حفظ توقيع المشرف إلى اتصال بالخادم');const fingerprint=JSON.stringify([record,current.version,name,ink]);if(fingerprint!==reviewRequestFingerprint){reviewRequestId=crypto.randomUUID();reviewRequestFingerprint=fingerprint}try{await request('/records/'+encodeURIComponent(record)+'/supervisor-reviews','POST',{requestId:reviewRequestId,version:current.version,expectedAccount:actor.id,name,ink});clearReviewDraft();await refreshSupervisorReview(true);reviewStatus('تم حفظ توقيع اطلاع المشرف دون تعديل المستند')}catch(e){reviewStatus(e.message);if([401,403,404].includes(e.status))await refreshSupervisorReview(true)}});
function hasDraft(){
 return reviewDraft()||!$('#cancel-area').hidden&&!!$('#cancel-reason').value.trim()||!!pad?.vector()?.strokes?.length&&!$('#sign-area').hidden||
  !!accountability(current)&&(!$('#accountability-attachment-area').hidden&&$('#accountability-attachments').files?.length||['reply','decision'].some(k=>!$('#accountability-'+k+'-area').hidden&&$('#accountability-'+k).value.length>0))||
  !!paperAttendance(current)&&!$('#paper-time-area').hidden&&!!$('#paper-time').value;
}
async function syncOpen(){
 if(!record||!current)return;
 let latest;try{
  if(protectedDraft(current))await verifyAccountabilitySession();
  latest=await request('/records/'+encodeURIComponent(record));
 }catch(e){
  if(e.status!==404&&e.status!==403)throw e;
  clearSupervisorReview();closeSource();current=null;record='';renderAccountability(null);renderPaper(null);if(pad)pad.clear();$('#document').hidden=true;status('لم تعد صلاحية الوصول إلى المستند متاحة','error');return;
 }
 if(JSON.stringify(latest)===JSON.stringify(current))return;
 if(hasDraft()){
  if(protectedDraft(current))markAccountabilityStale();
  else{$('#sync-notice').textContent='وصل تحديث من جهاز آخر. الرسم غير محفوظ في الخادم؛ راجع قبل إعادة تحميل المستند.';$('#sync-notice').hidden=false;$('#sync-reload').hidden=false;}
  return;
 }
 current=latest;render();await receipts();
}
function pollNow(){
 if(!busy&&actor&&current&&navigator.onLine!==false)void refreshSupervisorReview();
 if(busy||!actor||navigator.onLine===false||(!protectedDraft(current)&&hasDraft()&&networkState==='online'))return;
 run(async()=>{await syncOpen();if(actor)await inbox();showNetwork('online');},true);
}
function startPoll(){clearInterval(poll);poll=setInterval(()=>{if(!document.hidden)pollNow();},5000);}
window.addEventListener('offline',()=>{if(actor&&record)showNetwork('offline');});
window.addEventListener('online',()=>{if(actor&&record){showNetwork('checking');pollNow();}});

$('#sync-reload').onclick=()=>run(async()=>{
 if(hasDraft()){
  if(!protectedDraft(current))return status('احفظ التوقيع أو امسحه قبل تحديث المستند','error');
  if(!confirm('إعادة التحميل تمسح الوقت أو النص والرسم غير المحفوظ في هذه الصفحة. هل تريد المتابعة؟'))return;
 }
 await refresh();await inbox();showNetwork('online');status('تم تحديث المستند','success');
});
async function refresh(){if(protectedDraft(current))await verifyAccountabilitySession();current=await request('/records/'+encodeURIComponent(record));render();await receipts();}
function reset(){clearSupervisorReview();$('#cancel-area').hidden=true;$('#cancel-reason').value='';$('#v5-signing-back').hidden=true;$('#v5-signing-file').value='';$('#template').disabled=false;$('#template-preview').disabled=false;showNetwork('online');renderAccountability(null);renderPaper(null);clearPaperCreate();$('#cloud-archive').hidden=true;$('#cloud-list').replaceChildren();family=null;$('#family-area').hidden=true;$('#family-list').replaceChildren();$('#receipts-list').replaceChildren();$('#role-home').hidden=true;$('#role-title').textContent='';$('#role-description').textContent='';closeSource();$('#create-area').hidden=true;$('#new-slots').replaceChildren();$('#new-id').value='';$('#new-body').value='';clearInterval(poll);poll=null;inboxVersion='';$('#inbox-search').value='';$('#inbox-filter').value='';$('#inbox').hidden=true;$('#inbox-list').replaceChildren();$('#notice').textContent='';token='';record='';actor=null;current=null;$('#document').hidden=true;$('#connection').hidden=false;$('#token').value='';$('#login-password').value='';if(pad)pad.clear();}
let activeOperation=null, pollingOperation=false, queuedUser=false;
async function run(fn,background=false){if(busy){if(background||!pollingOperation||queuedUser)return;queuedUser=true;const sessionActor=actor,sessionToken=token;try{await activeOperation;}finally{queuedUser=false;}if(actor!==sessionActor||token!==sessionToken)return;return run(fn);}busy=true;pollingOperation=background;if(!background)for(const b of document.querySelectorAll('button'))b.disabled=true;activeOperation=(async()=>{try{await fn()}catch(e){if(e.status===401)reset();if(!background||!e.connectionFailed)status(e.status===409?'تغيرت حالة المستند. حدّث المستند قبل المحاولة مجدداً.':e.message,'error')}finally{busy=false;pollingOperation=false;if(!background)for(const b of document.querySelectorAll('button'))b.disabled=false;}})();await activeOperation;}
async function enter(){record=$('#record').value.trim()||new URLSearchParams(location.search).get('record')||'';actor=await request('/me');await inbox();await setupCreate();if(!cleanV5)await setupPaperCreate();await familyDirectory();await cloudArchive();roleHome();$('#v5-signing-back').hidden=!(cleanV5&&actor.role==='manager');if(record)await refresh();showNetwork('online');$('#connection').hidden=true;$('#token').value='';startPoll();status(record?'تم فتح المستند':'تم فتح قائمة المستندات','success');}
$('#open').onclick=()=>run(async()=>{token=$('#token').value.trim();await enter();});
$('#login').onclick=()=>run(async()=>{token='';const account=$('#login-account').value.trim(),password=$('#login-password').value;$('#login-password').value='';await request('/login','POST',{account,password});await enter();});
(async()=>{try{await request('/me');await run(enter);}catch{}})();
function canPreviewFull(r){return !!(r&&!r.cancelled&&(r.approval||r.source||accountability(r)||paperAttendance(r)||/^offline-request-[a-f0-9]{36}$/i.test(r.id)||/^v5-meeting-[a-f0-9]{64}$/.test(r.id)));}
async function openSourcePdf(){closeSource();const generation=sourceEpoch,opened=record,version=current.version,viewer=actor.id;if(!canPreviewFull(current))throw Error('المستند الكامل غير متاح لهذا السجل');const response=await fetch('/api/signing/records/'+encodeURIComponent(opened)+'/preview-pdf?version='+version,{headers:{...(token?{Authorization:'Bearer '+token}:{})},cache:'no-store'});if(!response.ok)throw Object.assign(Error('تعذر فتح المستند الأصلي'),{status:response.status});const blob=await response.blob();if(sourceEpoch!==generation||actor?.id!==viewer||record!==opened||current?.version!==version)return;sourceUrl=URL.createObjectURL(blob);$('#source-view').hidden=false;const pages=$('#source-pages');if(pages&&window.HaniPdfPreview){const holder=document.createElement('div');pages.replaceChildren(holder);$('#source-frame').hidden=true;try{await window.HaniPdfPreview.renderBytes(new Uint8Array(await blob.arrayBuffer()),holder);}catch{if(sourceEpoch===generation&&current?.version===version){holder.textContent='تعذر رسم صفحات PDF هنا؛ يمكنك تنزيل الملف الأصلي من نفس المعاينة.';}}}else{$('#source-frame').hidden=false;$('#source-frame').src=sourceUrl;}}
$('#source-preview').onclick=()=>run(openSourcePdf);$('#close-source').onclick=closeSource;$('#source-download').onclick=()=>{if(sourceUrl){const a=document.createElement('a');a.href=sourceUrl;a.download=record+(current?.approval?'-approved.pdf':'-preview.pdf');a.click();}};
$('#refresh').onclick=()=>run(async()=>{if(hasDraft())return status('احفظ ما كتبته أو رسمته، أو امسحه، قبل تحديث المستند','error');await refresh();await inbox();status('تم التحديث','success');});
$('#clear').onclick=()=>{if(!busy)pad?.clear()};
async function change(action,input){
 if(navigator.onLine===false||networkState!=='online'){
  if(navigator.onLine===false)showNetwork('offline');
  else pollNow();
  throw Error('لا يمكن الحفظ الآن. تحقق من الاتصال والنسخة الأحدث؛ المسودة ما زالت في هذه الصفحة.');
 }
 if(protectedDraft(current)){
  if(accountabilityStale)throw Error('تغيّر المستند. أعد تحميله قبل الحفظ.');
  await verifyAccountabilitySession();
 }
 try{current=await request('/records/'+encodeURIComponent(record)+'/'+action,'POST',{version:current.version,...input});}
 catch(e){if(protectedDraft(current)){if(e.status===409)markAccountabilityStale();if(e.status===403||e.status===404){renderAccountability(null);renderPaper(null);current=null;record='';$('#document').hidden=true;if(pad)pad.clear();}}throw e;}
 render();await receipts();await inbox();if(actor.role==='manager'&&['approve','reopen'].includes(action))await cloudArchive();
}
$('#sign').onclick=()=>run(async()=>{
 const next=current.slots.find(s=>!s.ink),needsReply=!!accountability(current)&&next?.role==='teacher',reply=$('#accountability-reply').value.trim();
 if(needsReply&&!reply)return status('اكتب إفادة المعلم قبل التوقيع','error');
 const needsTime=!!paperAttendance(current)&&isPaperTimeSlot(next),attendanceTime=$('#paper-time').value;
 if(needsTime&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(attendanceTime))return status('حدد وقت '+paperSlotName(next)+' قبل التوقيع','error');
 const ink=pad?.vector();if(!ink?.strokes?.length||ink.legacy)return status('ارسم توقيعاً صالحاً أولاً','error');
 let replyAttachments=[];if(needsReply){const files=[...$('#accountability-attachments').files];if(files.length>3||files.reduce((n,f)=>n+f.size,0)>550*1024)return status('المرفقات لا تتجاوز ثلاثة ملفات وإجمالي 550 كيلوبايت','error');for(const f of files){if(!['application/pdf','image/png','image/jpeg'].includes(f.type))return status('اختر PDF أو صورة PNG أو JPEG','error');const bytes=new Uint8Array(await f.arrayBuffer());let data='';for(let i=0;i<bytes.length;i+=16384)data+=String.fromCharCode(...bytes.subarray(i,i+16384));replyAttachments.push({name:f.name,type:f.type,data:btoa(data)})}await verifyAccountabilitySession();}
 await change('sign',{slot:next.id,ink,method:$('#method').value,size:Number($('#signature-size').value)/100,...(needsReply?{reply,replyAttachments}:{}),...(needsTime?{attendanceTime}:{})});
 status('تم حفظ التوقيع في الخادم','success');
});
$('#delegate').onclick=()=>run(async()=>{const account=$('#delegate-account').value.trim(),reason=$('#delegate-reason').value.trim();if(!account||!reason)return status('أدخل حساب المدير وسبب التفويض','error');await change('delegate',{slot:current.slots.find(s=>!s.ink).id,account,reason});status('تم توثيق التفويض','success');});$('#revoke-delegate').onclick=()=>run(async()=>{await change('delegate',{slot:current.slots.find(s=>!s.ink).id,account:null});status('تم إلغاء التفويض','success');});
async function grant(enabled){if(protectedDraft(current)&&hasDraft())return status('احفظ رأي المدير أو امسحه قبل تعديل الصلاحية','error');const account=$('#grant-account').value.trim();if(!account)return status('أدخل معرف حساب المشرف','error');await request('/records/'+encodeURIComponent(record)+'/grant','POST',{account,enabled});await refresh();status(enabled?'تم منح الاطلاع فقط':'تم إلغاء الاطلاع','success');}
async function setVisibility(mode){if(protectedDraft(current)&&hasDraft())return status('احفظ المسودة قبل تعديل الصلاحية','error');await request('/records/'+encodeURIComponent(record)+'/supervisor-visibility','POST',{mode});await refresh();status(mode==='school'?'تم فتح الاطلاع للمشرفين المسموحين':'تم إخفاء السجل عن جميع المشرفين','success');}$('#supervisor-show-school').onclick=()=>run(()=>setVisibility('school'));$('#supervisor-hide-school').onclick=()=>run(()=>setVisibility('hidden'));$('#grant-read').onclick=()=>run(()=>grant(true));$('#revoke-read').onclick=()=>run(()=>grant(false));
$('#export-pdf').onclick=()=>run(()=>downloadPdf());
$('#approve').onclick=()=>run(async()=>{const scoped=!!accountability(current),decision=$('#accountability-decision').value.trim();if(scoped&&!decision)return status('اكتب رأي المدير قبل الاعتماد','error');await change('approve',scoped?{decision}:{});status('تم الاعتماد النهائي','success');});
$('#cancel-record').onclick=()=>run(async()=>{const reason=$('#cancel-reason').value.trim();if(!reason||reason.length>500)return status('اكتب سبب الإلغاء','error');if(!confirm('إلغاء المستند وإيقاف طلبات توقيعه مع حفظ الرقم والأصل والتوقيعات السابقة؟'))return;await change('cancel',{reason});status('تم إلغاء المستند وأُزيل من مهام التوقيع','success');});$('#reopen').onclick=()=>run(async()=>{const reason=$('#reason').value.trim();if(!reason)return status('اكتب سبب إعادة الفتح','error');await change('reopen',{reason});$('#reason').value='';status('تم حفظ النسخة السابقة وإعادة فتح المستند','success');});
$('#inbox-refresh').onclick=()=>run(async()=>{await inbox();status('تم تحديث القائمة','success')});$('#inbox-logout').onclick=$('#logout').onclick=()=>run(async()=>{if(hasDraft()&&!confirm('الخروج دون حفظ ما كتبته أو رسمته؟'))return;await request('/logout','POST');if(new URLSearchParams(location.search).get('portal')==='1'){location.replace('/hani-portal.html');return}reset();status('تم تسجيل الخروج');});
window.addEventListener('pagehide',()=>{clearSupervisorReview();if(protectedDraft(current)){reset();$('#body').textContent='';$('#saved-ink').replaceChildren();}});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
})();
