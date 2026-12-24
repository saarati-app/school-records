'use strict';
(()=>{
const $=id=>document.getElementById(id),endpoint='/attendance/period-workflow';
let actor,loaded,busy=false,epoch=0,polling=false,dirty=false,draftRevision=0,lastPayload='';
window.HaniNavigationDraft=()=>({pending:busy,dirty});const drafting=()=>dirty||!!document.querySelector('#workflow-items textarea:focus,#workflow-items input:focus,#absence-items textarea:focus,#direct-form :focus');
function draftChanged(e){if(e.target.closest('#workflow-items,#absence-items,#direct-form')){dirty=true;draftRevision++}}
document.addEventListener('input',draftChanged);document.addEventListener('change',draftChanged);document.addEventListener('pointerdown',e=>{if(e.target.matches('canvas'))draftChanged(e)});
const el=(type,value)=>{const e=document.createElement(type);if(value!=null)e.textContent=String(value);return e;};
const msg=(t,error=false)=>{$('status').textContent=t;$('status').dataset.error=String(error);};
const label=(s,control)=>{const l=el('label',s);l.append(control);return l;};
async function req(path,data){
 const r=await fetch('/api/signing'+path,{credentials:'same-origin',cache:'no-store',method:data?'POST':'GET',...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const value=await r.json().catch(()=>null);if(!r.ok)throw Object.assign(Error(r.status===401?'انتهت الجلسة. سجّل الدخول مجددًا.':r.status===403?'هذه العملية غير متاحة لهذا الحساب.':r.status===409?'تغيّرت حالة الطلب؛ اعرض اليوم من جديد.':value?.error||'تعذر إتمام الطلب.'),{status:r.status});return value;
}
function clear(){closeReview();epoch++;actor=null;loaded=null;dirty=false;draftRevision++;lastPayload='';$('direct-form').reset();for(const n of ['absence-items','workflow-items'])$(n).replaceChildren();for(const n of ['controls','absence','workflow','day-link','direct-evidence'])$(n).hidden=true;}
async function check(){const current=await req('/me');if(!actor||current.id!==actor.id||current.school!==actor.school||current.role!==actor.role){clear();throw Object.assign(Error('تغيّر الحساب. اعرض الصفحة مجددًا.'),{status:401});}}
async function act(fn){if(busy)return;busy=true;const b=[...document.querySelectorAll('button')].filter(x=>!x.disabled);b.forEach(x=>x.disabled=true);try{await fn();}catch(e){if([401,403].includes(e.status))clear();msg(e.message,true);}finally{b.forEach(x=>x.disabled=false);busy=false;}}
let reviewUrl=null,reviewGeneration=0;
function closeReview(){reviewGeneration++;if(reviewUrl)URL.revokeObjectURL(reviewUrl);reviewUrl=null;const dlg=$('reply-preview');if(dlg?.open)dlg.close();$('reply-preview-pages')?.replaceChildren();$('reply-preview-frame')?.removeAttribute('src');}
async function openReview(query){await check();closeReview();const g=reviewGeneration,session=actor;const r=await fetch('/api/signing/attendance/review-pdf?'+new URLSearchParams({...query,expectedAccount:actor.id}),{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Object.assign(Error(r.status===409?'تغيرت الإفادة. حدّث القائمة أولاً.':'تعذرت معاينة الإفادة'),{status:r.status});const bytes=await r.arrayBuffer();await check();if(g!==reviewGeneration||actor!==session)return;reviewUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));$('reply-preview-download').href=reviewUrl;$('reply-preview').showModal();if(window.HaniPdfPreview){$('reply-preview-frame').hidden=true;try{await window.HaniPdfPreview.renderBytes(new Uint8Array(bytes),$('reply-preview-pages'));}catch{if(g===reviewGeneration)$('reply-preview-pages').textContent='تعذر رسم الصفحات؛ يمكن تنزيل PDF الكامل.';}}else{$('reply-preview-frame').hidden=false;$('reply-preview-frame').src=reviewUrl;}}
$('reply-preview-close').onclick=closeReview;$('reply-preview').addEventListener('cancel',e=>{e.preventDefault();closeReview();});
const button=(title,run,primary=false)=>{const b=el('button',title);b.type='button';if(primary)b.dataset.primary='';b.onclick=()=>act(run);return b;};
const status={submitted:'بانتظار مراجعة المدير',internal:'محفوظ داخليًا ولم يُرسل', 'parent-notified':'أُرسل لولي الأمر',replied:'وصل رد ولي الأمر',forwarded:'تم اعتماد الرد وإرساله للمعلم',pending:'بانتظار اعتماد المدير',approved:'معتمدة في سجل الغياب',rejected:'غير معتمدة',unseen:'لم يطّلع ولي الأمر',seen:'اطّلع ولي الأمر'};
const desc={lateMinutes:'دقائق التأخر',learning:'متابعة تعليمية',homeworkNote:'ملاحظة الواجب',assessment:'التقييم',comment:'التعليق',educational:'المتابعة التعليمية',note:'ملاحظة',notes:'ملاحظات',academic:'متابعة تعليمية',participation:'المشاركة',homework:'الواجب',recitation:'التسميع',behavior:'السلوك',test:'اختبار',instructions:'التعليمات',performance:'الأداء'};
function attachments(card,list,path){for(const f of Array.isArray(list)?list:[]){if(!f?.name)continue;const a=el(path&&f.id?'a':'p','المرفق: '+f.name);if(a.tagName==='A')a.href=path(f.id);card.append(a);}}
async function files(input){
 const entries=[...input.files];if(entries.length>2||entries.reduce((n,f)=>n+f.size,0)>4*1024*1024)throw Error('أرفق ملفين بحد أقصى، ومجموعهما لا يتجاوز ٤ ميجابايت.');
 return Promise.all(entries.map(f=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve({name:f.name,type:f.type,data:String(r.result).split(',')[1]});r.onerror=()=>reject(Error('تعذرت قراءة المرفق.'));r.readAsDataURL(f);})));
}
function workflow(x){
 const a=el('article'),row={date:x.date||loaded,grade:x.grade,section:x.section,period:x.period,noticeId:x.id};
 const original=id=>'/api/signing/attendance/period-workflow/files/'+encodeURIComponent(x.id)+'/'+encodeURIComponent(id);
 if(actor.role==='manager'&&['absence-evidence','education-evidence'].includes(x.kind)){
  a.append(el('h3',(x.studentName||x.student)+' • إثبات مباشر'),el('p',x.body||x.note||''));
  attachments(a,x.attachments,original);return a;
 }
 a.append(el('h3',(x.studentName||x.student)+' • الحصة '+x.period),el('p',status[x.status]||'طلب متابعة'));
 for(const [k,v] of Object.entries(x.fields||{}))if(Object.hasOwn(desc,k)&&['string','number'].includes(typeof v)&&v!=='')a.append(el('p',desc[k]+': '+({present:'حاضر',absent:'غائب','excused-leave':'مستأذن',unrecorded:'لم يرصد',partial:'حاضر جزئياً',completed:'تم','not-completed':'لم يتم','not-applicable':'لا ينطبق'}[v]||v)));
 const update=async(action,extra={},feedback='تم حفظ الإجراء.')=>{await check();await req(endpoint,{action,...row,...extra});await load(feedback);};
 if(actor.role==='manager'){
  a.append(button('معاينة المستند الكامل PDF',()=>openReview({kind:'followup',date:row.date,id:x.id,revision:x.revision})));if(x.waitingNote)a.append(el('p','ملاحظة الانتظار: '+x.waitingNote));
  if(['submitted','internal'].includes(x.status)){
   if(x.status==='submitted')a.append(button('حفظ داخلي دون إشعار',()=>update('internal-save',{},'تم الحفظ داخليًا دون إرسال إشعار.')));
   const panel=el('fieldset'),p=el('input'),signatureRequired=el('input');signatureRequired.type='checkbox';signatureRequired.style.width='auto';p.maxLength=128;p.autocomplete='off';panel.append(el('legend','إرسال متابعة معتمدة'),label('معرّف ولي الأمر عند تعدد الحسابات المرتبطة',p),label('طلب توقيع ولي الأمر على الرد',signatureRequired));
   panel.append(button('اعتماد وإرسال لولي الأمر',()=>update('notify-parent',{...(p.value.trim()?{parent:p.value.trim()}:{}),requiresSignature:signatureRequired.checked},'تم تسجيل الإشعار المعتمد لولي الأمر.'),true));a.append(panel);
  }
  if(x.status==='replied')a.append(button('اعتماد الرد وإرساله للمعلم المعني',()=>update('forward-reply',{},'تم اعتماد الرد للمعلم المعني.'),true));
 }
 if(x.parentReply){a.append(el('p','رد ولي الأمر: '+(x.parentReply.body||'')));if(x.parentReply.signature?.strokes?.length)a.append(el('p','الرد موقّع من ولي الأمر.'));attachments(a,x.parentReply.attachments,original);}
 if(actor.role==='parent'&&x.status==='parent-notified'){
  const b=el('textarea'),f=el('input'),p=el('fieldset');b.maxLength=2000;b.rows=3;f.type='file';f.multiple=true;f.accept='image/jpeg,image/png,application/pdf';
  p.append(el('legend','رد ولي الأمر'),label('نص الرد',b),label('مرفق صورة أو PDF (اختياري)',f));
  let pad;if(x.requiresSignature===true){const c=el('canvas');c.setAttribute('aria-label','لوحة التوقيع المطلوبة');p.append(el('p','التوقيع مطلوب لهذا الإشعار.'),c,button('مسح التوقيع',()=>pad?.clear()));queueMicrotask(()=>{if(c.isConnected)pad=window.SchoolInk496?.pad(c);});}
  p.append(button('إرسال الرد للمدير',async()=>{const body=b.value.trim();const extra={body,attachments:await files(f)};if(x.requiresSignature===true){extra.signature=pad?.vector();if(!extra.signature?.strokes?.length||extra.signature.legacy)throw Error('أضف التوقيع المطلوب قبل الإرسال.');}await update('parent-reply',extra,'أُرسل الرد للمدير للمراجعة.');},true));a.append(p);
 }
 return a;
}
function absence(x){
 const a=el('article'),student=x.student,day=String(x.day||loaded).slice(0,10);
 a.append(el('h3',x.studentName||student),el('p',status[x.status]||'إفادة غياب'),el('p',x.body));
 attachments(a,x.attachments,id=>'/api/signing/attendance/absence-file/'+encodeURIComponent(id));
 if(['pending','approved','rejected'].includes(x.status))a.append(button('معاينة الإفادة والمرفقات PDF',()=>openReview({kind:'absence',date:day,student,parent:x.parent})));if(x.status==='pending'){
  const r=el('textarea');r.maxLength=1000;a.append(label('ملاحظات القرار (سبب الرفض مطلوب)',r));
  const decide=async decision=>{if(decision==='rejected'&&!r.value.trim())throw Error('اكتب سبب الرفض.');await check();await req('/attendance/absence-decision',{student,date:day,parent:x.parent,decision,reason:r.value.trim()});await load(decision==='approved'?'اعتُمدت الإفادة وربطت بسجل غياب الطالب.':'حُفظ قرار رفض الإفادة.');};
  a.append(button('اعتماد الإفادة وربطها بسجل الغياب',()=>decide('approved'),true),button('رفض مع سبب',()=>decide('rejected')));
 }
 return a;
}
function fill(n,data,render){$(n).replaceChildren(...(data.length?data.map(render):[el('p','لا توجد طلبات في هذا اليوم.')]));}
let directRoster=new Map();
function directPeriods(){const row=directRoster.get($('direct-student').value),kind=$('direct-kind').value,out=$('direct-period');out.replaceChildren();for(const slot of row?.slots||[]){if(kind==='absence'&&slot.status!=='absent')continue;const o=el('option','الحصة '+slot.period+' · '+(slot.subject||''));o.value=slot.period;out.append(o)}}
$('direct-student').onchange=directPeriods;$('direct-kind').onchange=directPeriods;
function directOptions(rows){
 const pick=$('direct-student'),prior=pick.value;directRoster=new Map();
 const placeholder=el('option','اختر الطالب');placeholder.value='';pick.replaceChildren(placeholder);
 for(const r of Array.isArray(rows)?rows:[]){
  const id=r.student||r.id;
  if(typeof id!=='string'||!id||directRoster.has(id))continue;
  directRoster.set(id,r);const option=el('option',r.name||r.studentName||id);option.value=id;pick.append(option);
 }
 if(directRoster.has(prior))pick.value=prior;directPeriods();
 $('direct-evidence').hidden=actor.role!=='manager'||!directRoster.size;
}
$('direct-form').onsubmit=e=>{
 e.preventDefault();act(async()=>{
  if(actor?.role!=='manager'||!loaded||$('date').value!==loaded)throw Error('اعرض اليوم أولًا.');
  const student=$('direct-student').value,row=directRoster.get(student);
  if(!row)throw Error('اختر طالبًا مرتبطًا.');
  const body=$('direct-body').value.trim(),attachments=await files($('direct-files'));
  if(!body&&!attachments.length)throw Error('أضف ملاحظة أو ارفع إثباتًا.');
  await check();
  const period=Number($('direct-period').value),kind=$('direct-kind').value;if(!Number.isInteger(period)||period<1||period>7)throw Error('اختر الحصة');await req(endpoint,{action:kind==='education'?'education-evidence':'absence-evidence',date:loaded,student,period,body,attachments});
  $('direct-form').reset();await load('اعتُمد الإثبات المباشر.');
 });
};
async function load(feedback,quiet=false){
 const revision=draftRevision,session=actor;await check();if(quiet&&(!session||actor!==session||busy||drafting()||draftRevision!==revision||loaded!==$('date').value))return;
 const e=++epoch,date=$('date').value;if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('اختر اليوم.');
 const q='?date='+encodeURIComponent(date),[w,a,roster]=await Promise.all([req(endpoint+q),actor.role==='manager'?req('/attendance/absence-replies'+q):[],actor.role==='manager'?req('/attendance'+q):[]]);
 await check();if(e!==epoch||actor!==session||(quiet&&(busy||drafting()||draftRevision!==revision||$('date').value!==date)))return;
 const fingerprint=JSON.stringify([date,w,a,roster]);if(quiet&&lastPayload===fingerprint)return;lastPayload=fingerprint;dirty=false;loaded=date;
 fill('workflow-items',Array.isArray(w?.items)?w.items.filter(x=>actor.role==='manager'||['parent-notified','replied','forwarded'].includes(x.status)):[],workflow);
 if(actor.role==='manager'){const replies=Array.isArray(a)?a:a?.items||[];fill('absence-items',replies,absence);directOptions((Array.isArray(roster)?roster:[]).filter(x=>x.state?.slots?.length).map(x=>({student:x.state.student,name:x.state.profile?.name,slots:x.state.slots.filter(s=>s.period<=7)})));}
 if(!quiet)msg(feedback||'تم عرض طلبات اليوم.');
}
async function start(){clear();const me=await req('/me');if(!['manager','parent'].includes(me.role))throw Error('هذه الصفحة للمدير وولي الأمر فقط.');actor=me;await window.HaniAcademicTerm?.prepareDateInputs?.(['date'],{explicit:!!selectedDate});$('heading').textContent=me.role==='parent'?'إشعارات أبنائي والإفادات':'مراجعة إشعارات الطلاب والإفادات';$('controls').hidden=$('workflow').hidden=false;$('absence').hidden=me.role!=='manager';$('day-link').hidden=me.role!=='parent';await load();}
const today=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
const selectedDate=new URLSearchParams(location.search).get('date');$('date').value=/^\d{4}-\d{2}-\d{2}$/.test(selectedDate||'')?selectedDate:today.year+'-'+today.month+'-'+today.day;$('refresh').onclick=()=>act(async()=>{if(!actor)return start();await check();if(drafting())return msg('مسودتك باقية؛ احفظها قبل تحديث عرض الطلبات.');await load();});async function poll(){if(polling||!actor||document.hidden||!navigator.onLine)return;polling=true;try{await check();if(!busy&&!drafting()&&loaded===$('date').value)await load(undefined,true)}catch(e){if([401,403].includes(e.status)){clear();msg(e.message,true)}}finally{polling=false}}
 window.addEventListener('focus',()=>void poll());window.addEventListener('online',()=>void poll());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void poll()});setInterval(()=>void poll(),5000);
 window.addEventListener('pagehide',clear);window.addEventListener('pageshow',e=>{if(e.persisted)act(start);});act(start);
})();
