(()=>{'use strict';
const app=document.getElementById('app'), key='school-manager-session39';
let trusted=false, lastPersisted=''; const read=()=>{try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}};
const persist=()=>{if(trusted&&bridge27.session){try{const s=bridge27.session;const serialized=JSON.stringify({access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at,user:{id:s.user?.id}});if(serialized!==lastPersisted){localStorage.setItem(key,serialized);lastPersisted=serialized}}catch{}}};
const connect=bridgeConnect27, disconnect=bridgeDisconnect27, request=bridgeRequest27;
let refresh=null;
async function ensure(){if(!bridge27.session)return; if(bridge27.session.expires_at*1000>Date.now()+90000)return; if(!refresh){refresh=(async()=>{const run=async()=>{let saved=trusted?read():null;if(saved&&saved.user?.id===bridge27.session?.user?.id&&saved.expires_at*1000>Date.now()+90000){bridge27.session=saved;return}let s=bridge27.session,g=bridge27.generation;if(!s)return;let next=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:s.refresh_token},false);if(g!==bridge27.generation)throw Error('انتهت الجلسة');bridge27.session=next;persist()};return navigator.locks? navigator.locks.request(key,run):run()})().finally(()=>refresh=null)}return refresh}
bridgeRequest27=async function(path,method='GET',payload,auth=true){if(auth)await ensure();let result=await request(path,method,payload,auth);if(auth)persist();return result};
bridgeConnect27=async function(email,password){await connect(email,password);if(bridge27.session){trusted=confirm('هل هذا جهازك الخاص؟ احفظ جلسة المدير على هذا الجهاز لتجنب تسجيل الدخول كل مرة. لا تستخدم هذا الخيار على جهاز مشترك.');if(trusted)persist();else localStorage.removeItem(key)}};
bridgeDisconnect27=function(){trusted=false;lastPersisted='';localStorage.removeItem(key);return disconnect()};
window.addEventListener('storage',e=>{if(e.key===key&&!e.newValue&&trusted){trusted=false;++bridge27.generation;bridge27.session=null;bridge27.last='غير متصل';clearTimeout(bridge27.timer);if(!document.querySelector('dialog[open]'))draw()}});
async function restore(){let s=read();if(!s?.refresh_token||!s.user?.id)return;trusted=true;lastPersisted=JSON.stringify(s);bridge27.session=s;try{await ensure();let m=await request('/rest/v1/school_members?select=role&id=eq.'+encodeURIComponent(bridge27.session.user.id));if(m[0]?.role!=='manager')throw Error('ليست جلسة مدير');bridge27.last='متصل';persist();if(!document.querySelector('dialog[open]')&&!app.querySelector('#editor'))draw();bridgeSchedule27()}catch(e){bridge27.session=null;bridge27.last='تعذر استعادة الجلسة — اتصل مجددًا';if(navigator.onLine&&/invalid|expired|refresh token|ليست جلسة/i.test(e.message)){trusted=false;localStorage.removeItem(key)}if(!document.querySelector('dialog[open]'))draw()}}
const add=(parent,label,fn)=>{let b=document.createElement('button');b.type='button';b.className='primary';b.textContent=label;b.style.margin='5px';b.onclick=fn;parent.append(b);return b};
const section=(title)=>{let s=document.createElement('section');s.className='panel';let h=document.createElement('h3');h.textContent=title;s.append(h);app.append(s);return s};
function accounts(p){
let s=section('حساب منصة المعلم'), info=document.createElement('p'), controls=document.createElement('div');s.append(info,controls);let id43=String(p.id);let delivery=document.createElement('button');delivery.type='button';delivery.textContent=db.deliveryPaused43?.[id43]?'استئناف إرسال الطلبات لهذا المعلم':'إيقاف إرسال الطلبات الجديدة لهذا المعلم';delivery.onclick=async ()=>{db.deliveryPaused43??={};db.deliveryPaused43[id43]=!db.deliveryPaused43[id43];if(!db.deliveryPaused43[id43])for(let ev of db.events)window.queue43?.(ev);if(!(await save()))return;draw()};s.append(delivery);let hint=document.createElement('p');hint.textContent='هذا الخيار يوقف إرسال الطلبات الجديدة محليًا، ولا يعطل تسجيل الدخول للحساب أو يلغي الطلبات المرسلة.';s.append(hint);
const call=b=>bridgeRequest27('/functions/v1/school-accounts','POST',b), test=/اختبار|تجريب|وهمي/.test(p.name), id=String(p.id);
let busy=false; const status=t=>{if(s.isConnected)info.textContent=t};
function action(label,fn){return add(controls,label,async()=>{if(busy)return;busy=true;for(let b of controls.querySelectorAll('button'))b.disabled=true;try{await fn()}catch(e){status('تعذر الإجراء: '+e.message);if(!controls.querySelector('button'))action('إعادة المحاولة',load)}finally{busy=false;for(let b of controls.querySelectorAll('button'))b.disabled=false}})}
function code(login){let v;do{v=Array.from(crypto.getRandomValues(new Uint32Array(12)),n=>String(n%10)).join('')}while(v===login||/^(\d)\1+$/.test(v));return v}
function credentials(login,pw){controls.replaceChildren();status('تم حفظ الحساب التجريبي. انسخ بيانات الدخول الآن.');let q=document.createElement('p');q.textContent='معرف الدخول: '+login+' — الرمز المؤقت: '+pw;controls.append(q);action('نسخ بيانات الدخول',async()=>{await navigator.clipboard.writeText('سجلاتي — اختبار فقط\n'+p.name+'\n'+login+'\n'+pw+'\n'+new URL('teacher.html',location.href).href);status('تم النسخ')});action('إخفاء الرمز وتحديث الحساب',load)}
async function load(){status('جارٍ قراءة الحساب…');controls.replaceChildren();let r=await call({action:'list'});if(!s.isConnected)return;let list=r.accounts||[], linked=list.find(t=>String(t.local_teacher_id)===id);status(linked?'معرف الدخول: '+linked.login:'لا يوجد حساب مرتبط بهذا الملف');if(!test){let q=document.createElement('p');q.textContent='الربط الحقيقي غير متاح في بيئة الاختبار. استخدم ملف معلم وهمي مستقل.';controls.append(q);action('تحديث الحالة',load);return}if(linked){action('نسخ رابط البوابة',async()=>{await navigator.clipboard.writeText(new URL('teacher.html',location.href).href);status('تم نسخ الرابط')});action('إعادة تعيين رمز الاختبار',async()=>{if(!confirm('تغيير رمز دخول الحساب التجريبي؟'))return;let pw=code(linked.login);await call({action:'reset',id:linked.id,password:pw});credentials(linked.login,pw)});}else{action('إنشاء حساب اختبار مرتبط',async()=>{let login=prompt('معرف رقمي وهمي فريد (٤–١٥ رقمًا)، ليس رقم هوية');if(login===null)return;login=login.trim();if(!/^[0-9]{4,15}$/.test(login)||list.some(t=>String(t.login)===login))throw Error('معرف غير صالح أو مستخدم');if(!confirm('إنشاء حساب وهمي وربطه بهذا الملف؟'))return;let pw=code(login);await call({action:'create',name:p.name,login,local_teacher_id:id,password:pw});credentials(login,pw)});let options=list.filter(t=>!t.local_teacher_id&&/اختبار|تجريب|وهمي/.test(t.display_name));if(options.length){let sel=document.createElement('select');for(let t of options){let o=document.createElement('option');o.value=t.id;o.textContent=t.display_name+' — '+t.login;sel.append(o)}controls.append(sel);action('ربط حساب الاختبار المحدد',async()=>{if(!confirm('ربط الحساب الوهمي المحدد؟'))return;await call({action:'link',id:sel.value,local_teacher_id:id});await load()})}}action('تحديث الحالة',load)}
if(bridge27.session){status('عرض حالة الحساب عند الطلب');action('عرض حساب المنصة',load)}else{status('اتصل بحساب المدير من الإعدادات أولًا');add(controls,'اتصال بحساب المدير',bridgeLogin27)}}
function roleStatus(){const editor=app.querySelector('#editor');if(!editor)return;const principal=route==='schoolForm';if(!principal&&route!=='staffForm')return;const id=principal?'principal':draft?.id;if(principal){let group=document.createElement('div');let h=document.createElement('h3');h.textContent='المسميات والتكليفات الإضافية للمدير';group.append(h);for(let r of roles){let l=document.createElement('label');l.className='check';let c=document.createElement('input');c.type='checkbox';c.name='directorRoles40';c.value=r;c.checked=(db.directorRoles40||[]).includes(r);l.append(c,document.createTextNode(r));group.append(l)}editor.insertBefore(group,editor.lastElementChild)}for(let c of editor.querySelectorAll('input[name=roles],input[name=directorRoles40]')){let l=c.closest('label'),r=c.value;let owners=[{id:'principal',name:db.director,roles:db.directorRoles40||[]},...db.staff].filter(p=>p.roles?.includes(r));let other=owners.filter(p=>String(p.id)!==String(id));let note=document.createElement('span');note.className='role40';note.textContent=owners.length?owners.map(p=>p.name).join('، '):'غير مسند';if(!owners.length)note.classList.add('unassigned40');l.append(note);c.addEventListener('change',()=>{if(c.checked&&other.length&&!confirm('المسمى مسند إلى '+other.map(p=>p.name).join('، ')+'؛ هل تريد إسنادًا مشتركًا؟'))c.checked=false})}}
const oldDraw=draw;
function decorate(){roleStatus();const hosted=location.pathname.startsWith('/api/signing/v5-original/')||location.pathname.startsWith('/api/signing/v5/');if(route==='home'&&!hosted&&!bridge27.session){let s=document.createElement('section');s.className='panel';s.textContent='بوابة المعلمين: سجل دخول المدير لتفعيل المزامنة التلقائية. ';add(s,'تسجيل الدخول',bridgeLogin27);app.prepend(s)}if(route==='settings'){app.querySelectorAll('[data-bridge27=toggle]').forEach(b=>b.remove())}if(route==='eventDetail'){app.querySelectorAll('[data-bridge27=link]').forEach(b=>b.remove())}if(route==='attendance'){app.querySelectorAll('.attendance31').forEach(x=>x.remove());app.querySelectorAll('[data-bridge27="connect"]').forEach(b=>b.closest('.panel')?.remove());let seen=new Set();for(let b of app.querySelectorAll('button[data-go]')){if(['waiting','inquiries','ledger'].includes(b.dataset.go)){if(seen.has(b.dataset.go))b.remove();else seen.add(b.dataset.go)}}}if(route==='settings'){for(let b of app.querySelectorAll('button'))if(['إدارة حسابات المعلمين (اختبار)','التوقيع والختم المحفوظان','التوقيعات وختم المدرسة'].includes(b.textContent.trim()))b.remove();let p=section('اتصال المدير');p.insertAdjacentHTML('beforeend',bridgePanel27());let panels=[...app.querySelectorAll('[data-bridge27="connect"]')];if(panels.length>1)p.remove();}if(route==='staff'){for(let b of app.querySelectorAll('button'))if(b.textContent.trim()==='إدارة حسابات المعلمين (اختبار)')b.remove()}if(route==='schoolForm'){let s=section('توقيعات المدير وختم المدرسة');add(s,'إدارة التوقيعات والختم',()=>window.openMarks39('school'))}if(route==='staffForm'&&draft?.id&&db.staff.some(t=>t.id===draft.id)){let p=db.staff.find(t=>t.id===draft.id);let s=section('توقيعات المعلم');add(s,'إدارة التوقيعات المحفوظة',()=>window.openMarks39(p.id));let t=section('جدول المعلم');let table=document.createElement('table');let header=table.insertRow();['اليوم',...Array.from({length:8},(_,i)=>String(i+1))].forEach(v=>header.insertCell().textContent=v);for(let [i,d] of ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'].entries()){let r=table.insertRow();r.insertCell().textContent=d;for(let j=0;j<8;j++){let v=db.plans[p.id]?.[i]?.[j];r.insertCell().textContent=v?v.subject+' '+(v.grades||[]).join('+'):'—'}}let wrap=document.createElement('div');wrap.className='tablewrap';wrap.append(table);t.append(wrap);if(!/^\/api\/signing\/v5(?:-original)?\//.test(location.pathname))accounts(p)}}
draw=function(){oldDraw();decorate();app.querySelectorAll("[data-bridge27=toggle]").forEach(b=>b.remove())};draw();setTimeout(restore,0);window.addEventListener('online',()=>{if(!bridge27.session)restore()});
})();

// Hosted original V5: teacher settings open the existing central timetable
// using the server's immutable source-staff/account binding. The standalone
// copy keeps its original local timetable and account settings unchanged.
(()=>{'use strict';
 if(!location.pathname.startsWith('/api/signing/v5-original/')&&!location.pathname.startsWith('/api/signing/v5/'))return;
 const app=document.getElementById('app');
 const request=async(path,body)=>{const r=await fetch('/api/signing/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store',redirect:'error'});const v=await r.json();if(!r.ok)throw Error(v.error||'تعذر الوصول إلى الخادم');return v};
 const add=(parent,tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n};
 const sameActor=(a,b)=>a?.role==='manager'&&b?.role==='manager'&&a.id===b.id&&a.school===b.school;
 const empty=v=>v==null||v===''||typeof v==='object'&&Object.values(v).every(empty);
 const refs=(node,id,root=true)=>{if(node===null||typeof node!=='object')return ['string','number'].includes(typeof node)&&String(node)===id;if(Array.isArray(node))return node.some(v=>refs(v,id,false));return Object.entries(node).some(([k,v])=>!(root&&['staff','rawRemovalAudit2026','rawRetiredStaff2026','lastSync','lastAttempt'].includes(k))&&((k===id&&!empty(v))||refs(v,id,false)));};
 function panel(){
  if(route==='staff'){
   if(app.querySelector('#retiredStaff2026'))return;
   const list=Array.isArray(db.rawRetiredStaff2026)?db.rawRetiredStaff2026:[];
   if(list.length){const details=add(app,'details');details.id='retiredStaff2026';details.className='panel';add(details,'summary','المعلمون المؤرشفون ('+list.length+')');add(details,'p','للتوثيق فقط. الحسابات مرتبطة بالهوية الأصلية وموقوفة، والسجلات السابقة محفوظة.');for(const item of list)add(details,'p',(item.profile?.name||item.id)+' — حساب موقوف: '+item.account+' — '+item.id);}
   return;
  }
  if(route!=='staffForm'||!draft?.id)return;
  const profile=db.staff.find(t=>String(t.id)===String(draft.id));
  if(app.querySelector('#centralTeacherSchedule'))return;if(!profile||!profile.name){const editor=app.querySelector('#editor');if(editor){const note=document.createElement('p');note.id='centralTeacherSchedule';note.className='panel muted';note.textContent='احفظ بيانات المعلم أولًا، ثم افتح سجله لتعيين اسم المستخدم وكلمة المرور للبوابة.';editor.after(note);}return}
  for(const h of app.querySelectorAll('section h3'))if(['جدول المعلم','حساب منصة المعلم'].includes(h.textContent.trim()))h.closest('section')?.remove();
  const source=String(profile.id),section=document.createElement('section'),h=document.createElement('h3'),info=document.createElement('p'),controls=document.createElement('div');
  section.id='centralTeacherSchedule';section.className='panel';h.textContent='حساب بوابة المعلم';info.setAttribute('role','status');section.append(h,info,controls);
  const editor=app.querySelector('#editor');if(editor)editor.after(section);else app.append(section);
  let busy=false;
  const current=()=>section.isConnected&&route==='staffForm'&&String(draft?.id)===source;
  const status=t=>{if(current())info.textContent=t};
  const button=(label,fn)=>{const b=add(controls,'button',label);b.type='button';b.className='primary';b.style.margin='5px';b.onclick=fn;return b};
  const open=()=>{if(current())(window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-v5-timetable.html?sourceStaff='+encodeURIComponent(source));};
  const disable=value=>{for(const x of controls.querySelectorAll('button,input,select'))x.disabled=value};
  async function clipboard(text){try{await navigator.clipboard.writeText(text);status('تم النسخ.')}catch{status('تعذر النسخ التلقائي؛ يمكنك نسخ المعلومات الظاهرة يدوياً.');}}
  async function load(note=''){
   if(busy||!current())return;status('جارٍ التحقق من الحساب المرتبط…');controls.replaceChildren();
   try{
    const [me,links]=await Promise.all([request('me'),request('legacy-stage/bindings')]);const verify=await request('me');
    if(!current())return;if(!sameActor(me,verify))throw Error('يتطلب الربط جلسة المدير الحالية');
    const found=links.bindings.filter(x=>x.source===source),binding=found.length===1?found[0]:null;
    if(found.length>1)throw Error('تعذر التحقق من معرف المعلم الفريد؛ راجع السجل.');
    if(binding){
     const account=(links.accountDetails||[]).find(x=>x.id===binding.target),valid=!!account&&links.staff.some(x=>x.id===source);
     add(controls,'p','معرف سجل المعلم: '+source);
     add(controls,'p','اسم المستخدم: '+(account?.login||binding.target));
     const link=add(controls,'p','رابط البوابة: '+location.origin+'/hani-portal.html');link.style.overflowWrap='anywhere';
     if(!valid){status('الحساب المرتبط: '+binding.target+' — تعذر التحقق من صحة الارتباط.');button('تحديث الحالة',()=>load());return}
     status((note?note+' — ':'')+'حالة حساب البوابة: '+(account.active?'نشط':'موقوف')+'؛ كلمة المرور الحالية لا تُعرض لحمايتها.');
     button('نسخ اسم المستخدم ورابط البوابة',()=>clipboard((account.login||binding.target)+'\n'+location.origin+'/hani-portal.html'));
     const loginLabel=add(controls,'label','اسم المستخدم الجديد');const login=add(loginLabel,'input');login.type='text';login.value=account.login||binding.target;login.autocomplete='off';login.autocapitalize='none';login.spellcheck=false;login.maxLength=64;login.setAttribute('aria-label','اسم مستخدم المعلم الجديد');add(controls,'small','٣ إلى ٦٤ حرفًا إنجليزيًا أو رقمًا، ويمكن استخدام . _ -');
     const passLabel=add(controls,'label','كلمة المرور الجديدة (٨ أحرف أو أرقام فأكثر)');const pw=add(passLabel,'input');pw.type='password';pw.placeholder='كلمة مرور جديدة (لا نعرض السابقة)';pw.autocomplete='new-password';pw.minLength=8;pw.maxLength=128;pw.setAttribute('aria-label','كلمة مرور المعلم الجديدة');add(controls,'small','يمكن أن تكون أرقامًا فقط أو حروفًا فقط؛ لا يلزم مزج الرموز. اختر كلمة غير شائعة.');
     async function act(action){
      if(busy||!current())return;
      if(action==='disable'&&!confirm('إيقاف حساب المعلم «'+profile.name+'» ('+(account.login||binding.target)+') وإلغاء جلساته؟ تبقى سجلاته السابقة محفوظة.'))return;
      if(action==='enable'&&!confirm('إعادة تفعيل حساب المعلم المحدد فقط؟'))return;
      const password=action==='password'?pw.value:'';if(action==='password'&&Array.from(password).length<8){status('أدخل كلمة مرور من ٨ أحرف أو أرقام على الأقل.');return}const loginName=login.value.trim().toLowerCase();if(action==='username'&&!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(loginName)){status('اختر اسم مستخدم إنجليزيًا أو رقميًا من ٣ إلى ٦٤ خانة.');return}if(action==='username'&&loginName===(account.login||binding.target).toLowerCase()){status('لم تغير اسم المستخدم.');return}
      if(action==='password'&&!confirm('تغيير كلمة مرور هذا الحساب وإلغاء جلساته الحالية؟'))return;
      if(action==='username'&&!confirm('تغيير اسم المستخدم لهذا المعلم فقط وإلغاء جلساته الحالية؟ تبقى هويته وسجلاته كما هي.'))return;
      if(action==='password')pw.value='';
      busy=true;disable(true);
      try{
       if(!sameActor(me,await request('me'))||!current())throw Error('تغير الحساب؛ أعد فتح سجل المعلم.');
       await request('account-admin',{action,id:binding.target,role:'teacher',expectedSource:source,expectedManager:me.id,...(action==='password'?{password}:action==='username'?{loginName,expectedLogin:account.login||binding.target}:{})});
       if(!sameActor(me,await request('me')))throw Error('تغيرت الجلسة؛ تحقق من حالة الحساب لاحقاً.');
       busy=false;await load(action==='password'?'تم تعيين كلمة المرور الجديدة وإلغاء الجلسات':action==='username'?'تم تغيير اسم المستخدم وإلغاء الجلسات دون تغيير هوية المعلم':action==='disable'?'تم إيقاف الحساب وإلغاء الجلسات':'تم تفعيل الحساب');
      }catch(e){status(e.message)}finally{busy=false;if(current())disable(false)}
     }
     button('تغيير اسم المستخدم',()=>act('username'));
     button('تعيين كلمة مرور جديدة',()=>act('password'));
     button(account.active?'إيقاف حساب البوابة':'إعادة تفعيل حساب البوابة',()=>act(account.active?'disable':'enable'));
     if(account.active)button('تعديل المواد والصفوف وجدول هذا المعلم',open);
     const retire=button('حذف المعلم الزائد من القائمة وأرشفة حسابه',async()=>{
      if(busy||!current())return;
      if(refs(db,source)||refs(db,binding.target)){status('المعلم مرتبط بسجلات أو جدول على الجهاز؛ يمكنك إيقاف الحساب فقط مع الاحتفاظ بهويته.');return}
      if(!confirm('إزالة سجل «'+profile.name+'» (المعرف '+source+'، الحساب '+(account.login||binding.target)+') من قائمة المعلمين النشطين؟ سيُوقف الحساب ويُحفظ سجل هويته. لن يُمس أي معلم آخر.'))return;
      busy=true;disable(true);
      try{
       if(!sameActor(me,await request('me'))||!current()||db.staff.find(x=>String(x.id)===source)!==profile||refs(db,source)||refs(db,binding.target))throw Error('تغير السجل؛ راجع الصفحة قبل الحذف.');
       const v=await request('legacy-stage/bindings',{action:'retire',expectedAccount:me.id,revision:links.revision,source,target:binding.target,profileName:String(profile.name),deviceProfile:profile});
       if(!v.retired||v.source!==source||v.target!==binding.target||!v.archive)throw Error('تعذر تأكيد الأرشفة؛ حدّث بياناتك.');
       if(!sameActor(me,await request('me'))||!current()||db.staff.find(x=>String(x.id)===source)!==profile||refs(db,source)||refs(db,binding.target))throw Error('تمت الأرشفة على الخادم؛ بقيت التعديلات المحلية محفوظة للمراجعة والمزامنة.');
       const before=db.staff,oldArchive=db.rawRetiredStaff2026;db.staff=before.filter(x=>String(x.id)!==source);db.rawRetiredStaff2026=[...(oldArchive||[]).filter(x=>x.id!==source),v.archive];
       if(!await save()){db.staff=before;if(oldArchive===undefined)delete db.rawRetiredStaff2026;else db.rawRetiredStaff2026=oldArchive;throw Error('تمت الأرشفة مركزياً؛ تعذر تحديث الجهاز؛ أعد فتح السجل دون مسح البيانات.');}
       draft=null;renderedDraft=null;route='staff';draw();toast('تم إيقاف المعلم الزائد وأرشفة هويته دون حذف السجلات');
      }catch(e){status(e.message)}finally{busy=false;if(current())disable(false)}
     });retire.className='danger';retire.dataset.rawBoundRetire=source;
     button('تحديث الحالة',()=>load());
     return;
    }
    status('لا يوجد حساب بوابة مرتبط بهذا المعلم. اختر اسم المستخدم وكلمة المرور لإنشاء حسابه أو اربط حسابًا موجودًا.');
    const reserved=new Set(links.bindings.map(x=>x.target)),available=links.accounts.filter(x=>!reserved.has(x.id));let select;
    const nameLabel=add(controls,'label','اسم المستخدم للبوابة');const chosenLogin=add(nameLabel,'input');chosenLogin.type='text';chosenLogin.autocomplete='off';chosenLogin.autocapitalize='none';chosenLogin.spellcheck=false;chosenLogin.maxLength=64;chosenLogin.setAttribute('aria-label','اسم المستخدم للحساب الجديد');chosenLogin.placeholder='teacher.name أو 829104';
    const passLabel=add(controls,'label','كلمة المرور للحساب الجديد (٨ أحرف أو أرقام فأكثر)');const chosenPW=add(passLabel,'input');chosenPW.type='password';chosenPW.autocomplete='new-password';chosenPW.minLength=8;chosenPW.maxLength=128;chosenPW.setAttribute('aria-label','كلمة المرور للحساب الجديد');add(controls,'small','يمكن اختيار أرقام فقط أو حروف فقط، دون اشتراط رموز. لا تستخدم كلمة شائعة أو اسم المستخدم.');
    async function bind(generate){
     if(busy||!current())return;const target=select?.value;if(!generate&&!target)return;const loginName=chosenLogin.value.trim().toLowerCase(),password=chosenPW.value;if(generate){if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(loginName)){status('اختر اسم مستخدم فريدًا من ٣ إلى ٦٤ خانة بالإنجليزية أو الأرقام.');return}if(Array.from(password).length<8){status('اختر كلمة مرور من ٨ أحرف أو أرقام على الأقل.');return}chosenPW.value='';}busy=true;disable(true);
     try{
      if(!sameActor(me,await request('me'))||!current())throw Error('تغير الحساب');
      const payload={expectedAccount:me.id,revision:links.revision,source,...(generate?{generate:true,loginName,password}:{target}),...(!links.staff.some(x=>x.id===source)?{profileName:String(profile.name)}:{})};
      const v=await request('legacy-stage/bindings',payload);
      if(generate&&(!v.generated||v.loginName!==loginName))throw Error('تعذر تأكيد اسم المستخدم الجديد؛ حدّث سجل المعلم.');
      if(!current()||!sameActor(me,await request('me')))return;controls.replaceChildren();status('تم الربط الدائم لهذا الملف.');
      if(v.generated&&v.loginName){if(v.loginName!==loginName)throw Error('تعذر تأكيد اسم المستخدم؛ حدّث الحساب.');busy=false;await load('تم إنشاء حساب البوابة وربطه بمعرف المعلم؛ كلمة المرور التي اخترتها لا تُعرض');return}
      button('تعديل المواد والصفوف وجدول هذا المعلم',open);button('عرض إجراءات الحساب',()=>load());
     }catch(e){status(e.message);button('تحديث حالة الربط',()=>load());}finally{busy=false;if(current())disable(false)}
    }
    if(available.length){select=add(controls,'select');select.append(new Option('اختر معرف حساب المعلم الموجود',''));for(const a of available){const detail=(links.accountDetails||[]).find(x=>x.id===a.id);select.append(new Option(detail?.login||a.id,a.id));}button('ربط الحساب المحدد',()=>bind(false));}
    button('إنشاء الحساب وربطه بالمعلم',()=>bind(true));
   }catch(e){status(e.message);button('إعادة المحاولة',load);}
  }
  load();
 }
 const previous=draw;draw=function(){previous();panel()};panel();
 const source=new URLSearchParams(location.search).get('staffSettings');
 if(source){history.replaceState(null,'',location.pathname+location.hash);const p=db.staff.find(x=>String(x.id)===source);if(p){draft={...p};go('staffForm');}}
})();

/* Individual raw-V5 removals: exact IDs, manager only, no official templates or linked history. */
(()=>{
 'use strict';
 const app=document.getElementById('app');
 const hosted=/^\/api\/signing\/v5(?:-original)?\//.test(location.pathname);
 if(!hosted)return;
 let deleting=false;
 const same=(a,b)=>String(a)===String(b);
 const empty=v=>v==null||v===''||typeof v==='object'&&Object.values(v).every(empty);
 const refs=(node,id,root=true)=>{if(node===null||typeof node!=='object')return ['string','number'].includes(typeof node)&&String(node)===id;
  if(Array.isArray(node))return node.some(v=>refs(v,id,false));
  return Object.entries(node).some(([k,v])=>!(root&&['staff','rawRemovalAudit2026','rawRetiredStaff2026','lastSync','lastAttempt'].includes(k))&&((k===id&&!empty(v))||refs(v,id,false)));
 };
 const request=async(path)=>{const r=await fetch('/api/signing/'+path,{credentials:'same-origin',cache:'no-store',redirect:'error'});if(!r.ok)throw Error('تعذر التحقق من الخادم');return r.json()};
 async function removeTeacher(id){
  if(deleting)return;
  if(route==='staffForm'){const boundAction=[...app.querySelectorAll('[data-raw-bound-retire]')].find(x=>x.dataset.rawBoundRetire===id);if(boundAction){boundAction.scrollIntoView({block:'center'});if(!boundAction.disabled)boundAction.click();return;}}
  const row=db.staff.find(x=>same(x.id,id));if(!row)return;
  if(refs(db,id)){alert('المعلم مرتبط بسجلات أو جدول محفوظ. لا يمكن حذف هويته؛ يمكن إيقاف حسابه من قسم حساب بوابة المعلم في سجله مع بقاء السجلات.');return;}
  if(!navigator.onLine){alert('اتصل بالإنترنت للتحقق من عدم وجود ارتباطات قبل الحذف.');return;}
  if(!confirm('حذف المعلم «'+row.name+'» فقط؟ لن تُحذف القوالب أو السجلات المرتبطة.'))return;
  deleting=true;try{
   const me=await request('me');
   if(me.role!=='manager'||!me.id||!me.school)throw Error('للمدير فقط');
   const [access,links,remote]=await Promise.all([request('project-owner/access'),request('legacy-stage/bindings'),request('legacy-stage')]);
   const again=await request('me');
   if(access.allowed!==true||access.nativeV5!==true||again.id!==me.id||again.school!==me.school||again.role!=='manager')throw Error('تغير الحساب');
   if(!Array.isArray(links.bindings)||!Number.isSafeInteger(remote.revision))throw Error('تعذر التحقق من الارتباطات');
   const archived=(links.retired||[]).some(x=>same(x.id,id))&&!(remote.payload?.staff||[]).some(x=>same(x.id,id));
   if(links.bindings.some(x=>same(x.source,id))&&!archived){if(route==='staffForm')app.querySelector('#centralTeacherSchedule')?.scrollIntoView({block:'start'});throw Error('المعلم مرتبط بحساب مركزي. افتح قسم حساب بوابة المعلم في سجله للإيقاف أو الحذف الآمن من القائمة.');}
   if(refs(remote.payload,id)||refs(db,id))throw Error('المعلم مرتبط بسجلات أو جدول؛ لم يحذف.');
   if(db.staff.find(x=>same(x.id,id))!==row)throw Error('تغيرت بيانات المعلم؛ راجعها مجدداً.');
   const before=db.staff,oldAudit=db.rawRemovalAudit2026;
   db.staff=before.filter(x=>!same(x.id,id));
   db.rawRemovalAudit2026=[...(oldAudit||[]),{id:uid(),kind:'staff',removedId:id,at:new Date().toISOString(),actor:me.id,...(archived?{retiredDeviceProfile:row}:{})}];
   if(!await save()){db.staff=before;if(oldAudit===undefined)delete db.rawRemovalAudit2026;else db.rawRemovalAudit2026=oldAudit;throw Error('تعذر الحفظ');}
   draft=null;renderedDraft=null;route='staff';draw();toast('تم حذف المعلم من هذا الجهاز؛ يزامَن تلقائياً مع مرفقي');
  }catch(e){alert(e.message)}finally{deleting=false;}
 }
 function button(label,id){
  const b=document.createElement('button');b.type='button';b.className='danger';b.textContent=label;b.dataset.rawDeleteStaff2026=id;
  b.onclick=()=>void removeTeacher(id);return b;
 }
 async function removeEntry(id){
  if(deleting)return;
  const x=(db.entries13||[]).find(v=>same(v.id,id));if(!x)return;
  if(!confirm('حذف هذه التعبئة فقط مع إبقاء القالب؟'))return;
  deleting=true;try{
   const me=await request('me'),access=await request('project-owner/access'),again=await request('me');
   if(me.role!=='manager'||me.id!==again.id||me.school!==again.school||access.allowed!==true||access.nativeV5!==true)throw Error('تغير الحساب أو الصلاحيات');
   if(db.entries13.find(y=>same(y.id,id))!==x)throw Error('تغير السجل؛ راجعه مرة أخرى');
   const before=db.entries13,oldAudit=db.rawRemovalAudit2026;
   db.entries13=before.filter(y=>!same(y.id,id));db.rawRemovalAudit2026=[...(oldAudit||[]),{id:uid(),kind:'custom-entry',removedId:id,at:new Date().toISOString(),actor:me.id}];
   if(!await save()){db.entries13=before;if(oldAudit===undefined)delete db.rawRemovalAudit2026;else db.rawRemovalAudit2026=oldAudit;throw Error('تعذر الحفظ');}
   draw();toast('تم حذف التعبئة؛ القالب محفوظ');
  }catch(e){alert(e.message)}finally{deleting=false}
 }
 function decorate(){
  if(route==='custom13')for(const b of app.querySelectorAll('[data-a13="edit"][data-id]')){
   const row=b.closest('.listrow');if(row&&!row.querySelector('[data-raw-delete-entry2026]')){const del=document.createElement('button');del.type='button';del.className='danger';del.textContent='حذف التعبئة';del.dataset.rawDeleteEntry2026=b.dataset.id;del.onclick=()=>void removeEntry(String(b.dataset.id));row.append(del);}
  }
  if(route==='staff')for(const b of app.querySelectorAll('[data-act="staffEdit"][data-id]')){
   const row=b.closest('.listrow');if(row&&!row.querySelector('[data-raw-delete-staff2026]'))row.append(button('حذف',String(b.dataset.id)));
  }
  if(route==='staffForm'&&draft?.id&&db.staff.some(x=>same(x.id,draft.id))&&!app.querySelector('[data-raw-delete-staff2026]'))app.append(button('حذف المعلم',String(draft.id)));
 }
 const previous=draw;draw=function(){previous();decorate()};decorate();
})();
