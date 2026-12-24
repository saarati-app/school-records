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
function credentials(login,pw){controls.replaceChildren();status('تم حفظ الحساب التجريبي. انسخ بيانات الدخول الآن.');let q=document.createElement('p');q.textContent='معرف الدخول: '+login+' — الرمز المؤقت: '+pw;controls.append(q);action('نسخ بيانات الدخول',async()=>{await navigator.clipboard.writeText('منظومتي المدرسية — اختبار فقط\n'+p.name+'\n'+login+'\n'+pw+'\n'+new URL('teacher.html',location.href).href);status('تم النسخ')});action('إخفاء الرمز وتحديث الحساب',load)}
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
 const refs=(node,id,root=true)=>{if(node===null||typeof node!=='object')return ['string','number'].includes(typeof node)&&String(node)===id;if(Array.isArray(node))return node.some(v=>refs(v,id,false));return Object.entries(node).some(([k,v])=>!(root&&['staff','rawRemovalAudit2026','rawRetiredStaff2026','rawSyncRecovery2026','lastSync','lastAttempt'].includes(k))&&((k===id&&!empty(v))||refs(v,id,false)));};
 function vacancies2026(){
   const list=Array.isArray(db.rawRetiredStaff2026)?db.rawRetiredStaff2026:[];
   const activeIds=new Set(db.staff.map(p=>String(p.id)));
   const activeSources=new Set(db.staff.map(p=>String(p.id)));
   const unresolved=(v,item)=>{
    if(v.kind==='duty')return !db.staff.some(p=>Array.isArray(p.roles)&&p.roles.includes(v.role));
    const reference=db.v5TimetableReference,approved=db.v5ApprovedTimetableReference;
    if(v.scope==='draft-timetable'&&v.subjectKey)return !(reference?.assignments||[]).some(a=>a.grade===v.grade&&a.key===v.subjectKey&&a.account!==item.account);
    if(v.scope==='approved-timetable'){
     const next=approved?.reference,keys=Object.entries(next?.subjects||{}).filter(([,x])=>x.name===v.subject).map(([k])=>k);
     return !(approved?.effective&&item.day&&approved.effective>=item.day&&(next?.assignments||[]).some(a=>a.grade===Number(v.grade)&&keys.includes(a.key)&&a.account!==item.account));
    }
    if(v.kind==='lesson'&&v.scope==='current')return !Object.entries(db.plans||{}).some(([id,plan])=>{if(!activeIds.has(String(id)))return false;const x=plan?.[v.weekday]?.[v.period-1];return x?.subject===v.subject&&(v.grade==null||(x.grades||[x.grade]).map(String).includes(String(v.grade)));});
    if(v.kind==='assignment')return !Object.values(db.schedule20||{}).some(entry=>Object.entries(entry?.assign||{}).some(([id,assign])=>activeSources.has(String(id))&&Array.isArray(assign?.[v.subject])&&assign[v.subject].map(String).includes(String(v.grade))));
    return true;
   };
   const pendingVacancies=list.flatMap(item=>(item.vacancies||[]).filter(v=>!String(v.scope||'').startsWith('semester:')&&unresolved(v,item)).map(v=>({...v,teacherName:item.profile?.name||item.id})));
   const vacancyKey=v=>JSON.stringify(v.kind==='duty'?['duty',v.role]:[v.kind,v.day||v.weekday||'',v.period||'',String(v.grade??''),v.section||'',v.subject||'',v.effective&&v.effective>today()?v.effective:'']);
   const vacancyGroups=new Map();for(const v of pendingVacancies){const key=vacancyKey(v),old=vacancyGroups.get(key);if(old){if(!old.names.includes(v.teacherName))old.names.push(v.teacherName)}else vacancyGroups.set(key,{...v,names:[v.teacherName]})}
   const openVacancies=[...vacancyGroups.values()];
   return openVacancies;
 }
 function vacancyCandidates(v,reference,profiles,links,accounts){
  const active=new Set((accounts||[]).filter(a=>a.role==='teacher').map(a=>String(a.id))),bindings=(links||[]).filter(x=>x.active!==false&&active.has(String(x.target))),pupil=(profiles||[]).filter(x=>x.active!==false&&!x.retired),valid=pupil.flatMap(p=>{const matches=bindings.filter(x=>String(x.source)===String(p.id));return matches.length===1?[{profile:p,account:String(matches[0].target)}]:[]});
  if(v.kind==='duty')return {candidates:valid.map(x=>({id:String(x.profile.id),name:x.profile.name,manual:true})),reason:'اختيار صاحب المهمة مسؤولية المدير؛ لا يمكن تأكيد ملاءمة التكليف الإداري من الجدول وحده.'};
  if(!reference||!Array.isArray(reference.grades)||!Array.isArray(reference.periods)||!Array.isArray(reference.assignments)||!reference.subjects)return {candidates:[],reason:'لا يوجد جدول مركزي مؤكد يمكن حساب النصاب والتعارض منه.'};
  const g=reference.grades.find(x=>Number(x.grade)===Number(v.grade));if(!g||!Array.isArray(g.lessons))return {candidates:[],reason:'تعذر تحديد الصف في الجدول المركزي؛ راجع الجدول أولاً.'};
  const normal=x=>String(x??'').trim().replace(/\s+/g,' '),keys=[...new Set(g.lessons.flat().filter(Boolean))].filter(k=>k===v.subjectKey||[reference.subjects[k]?.name,reference.subjects[k]?.short].some(n=>normal(n)===normal(v.subject)));
  if(keys.length!==1)return {candidates:[],reason:'لم تتطابق المادة مع مادة واحدة في جدول الصف؛ راجع مسماها قبل الإسناد.'};
  const key=keys[0];if(reference.assignments.some(a=>Number(a.grade)===Number(g.grade)&&a.key===key))return {candidates:[],reason:'هذه المادة والصف مسندان بالفعل في الجدول المركزي؛ راجع الإسناد الحالي قبل أي تعديل.'};
  const slots=(grade,k)=>grade.lessons.flatMap((row,d)=>row.flatMap((x,i)=>x===k&&reference.periods[i]?.kind==='lesson'?[d+':'+i]:[])),needed=slots(g,key);
  if(!needed.length)return {candidates:[],reason:'لا توجد حصص فعلية للمادة في جدول الصف.'};
  const candidates=[],excluded=[];
  for(const {profile:p,account} of valid){const own=reference.assignments.filter(a=>String(a.account)===account),sameSubject=own.filter(a=>a.key===key||normal(reference.subjects[a.key]?.name)===normal(v.subject)),declared=[p.subject,...(Array.isArray(p.subjects)?p.subjects:[])].some(n=>normal(n)===normal(v.subject)||normal(n)===normal(reference.subjects[key]?.name)||normal(n)===normal(reference.subjects[key]?.short));
   if(!sameSubject.length&&!declared){excluded.push({name:p.name,reason:'المادة غير مثبتة في ملف المعلم أو جدول حصصه'});continue}
   const occupied=new Map();for(const a of own){const grade=reference.grades.find(x=>Number(x.grade)===Number(a.grade));if(!grade)continue;for(const slot of slots(grade,a.key)){if(!occupied.has(slot))occupied.set(slot,new Set());occupied.get(slot).add(a.key)}}
   const clash=needed.filter(slot=>occupied.has(slot)&&[...occupied.get(slot)].some(k=>k!==key));const added=needed.filter(slot=>!occupied.has(slot)).length,current=occupied.size;
   if(clash.length||current+added>24){excluded.push({name:p.name,reason:clash.length?'تعارض في '+clash.length+' حصة من حصص المادة':'يتجاوز النصاب: '+current+' + '+added+' > ٢٤'});continue}
   candidates.push({id:String(p.id),name:p.name,current,added,remaining:24-current-added,grades:[...new Set(sameSubject.map(a=>a.grade))],grade:g.grade,subject:reference.subjects[key]?.name||v.subject});
  }
  return {candidates:candidates.sort((a,b)=>b.remaining-a.remaining),excluded,reason:!valid.length?'لا يوجد معلم نشط بحساب مرتبط يمكن تأكيد جدوله.':'تُحسب جميع حصص المادة للصف وفق مسودة الجدول المركزي، مع السماح بدمج حصص المادة نفسها كما في محرك الجدول؛ لا يتم الإسناد إلا باختيارك ثم الحفظ.'};
 }
 function openVacancyTeacher(id,duty){if(!db.staff.some(p=>String(p.id)===id&&p.active!==false))return alert('لم يعد هذا المعلم نشطًا؛ حدّث التنبيهات.');if(duty){go('staff');[...document.querySelectorAll('[data-act="staffEdit"]')].find(x=>String(x.dataset.id)===id)?.click();}else (window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-v5-timetable.html?sourceStaff='+encodeURIComponent(id)+'&assignMatrix=1');}
 async function fillVacancySuggestions(notice,rows){
  const live=()=>notice.isConnected;try{const [me,ref,links,snapshot]=await Promise.all([request('me'),request('v5-timetable-reference'),request('legacy-stage/bindings'),request('legacy-stage')]);if(!live())return;if(!sameActor(me,await request('me'))||ref.actor!==me.id||ref.revision!==links.revision||ref.revision!==snapshot.revision||!Array.isArray(snapshot.payload?.staff))throw Error('تغيرت النسخة المركزية أو الحساب. حدّث الاقتراحات.');
  for(const {v,host} of rows){if(!live())return;host.replaceChildren();const result=vacancyCandidates(v,ref.reference,snapshot.payload.staff,links.bindings,ref.accounts);add(host,'p',result.reason);for(const c of result.candidates){const card=add(host,'div');card.style.cssText='background:#fff;border:1px solid #dce7e2;border-radius:10px;padding:8px;margin:5px 0';add(card,'strong',c.name);if(!c.manual)add(card,'p','نصابه الحالي: '+c.current+' حصة، المطلوبة: '+c.added+' إضافية، المتبقي بعد الإسناد: '+c.remaining+' من ٢٤. دون تعارض في المسودة المؤكدة. صفوف المادة الحالية: '+(c.grades.join('، ')||'المادة مثبتة في الملف'));const b=add(card,'button',c.manual?'فتح ملف المعلم لاختيار المهمة':'فتح إسناد المادة لهذا المعلم');b.type='button';b.dataset.haniVacancyCandidate=c.id;b.onclick=()=>openVacancyTeacher(c.id,c.manual)}
   if(!result.candidates.length)add(host,'p','لا يوجد اقتراح مؤكد الآن. يمكنك مراجعة منسوبي المدرسة أو تعديل الجدول؛ لن يُسند شيء تلقائيًا.');if(result.excluded?.length){const d=add(host,'details');add(d,'summary','أسباب استبعاد '+result.excluded.length+' من المعلمين');for(const x of result.excluded)add(d,'p',x.name+' — '+x.reason);}}
  }catch(e){if(live())for(const {host} of rows){host.replaceChildren();add(host,'p','تعذر تأكيد الجدول والحسابات الآن؛ لا يمكن اقتراح إسناد آمن. '+e.message);}}
 }
 window.HaniRetirementVacancies=Object.freeze({list:vacancies2026,candidates:vacancyCandidates,render(){const openVacancies=vacancies2026();   if(openVacancies.length){const notice=document.createElement('section');notice.id='teacherRetirementVacancies';notice.className='panel';notice.style.cssText='border:2px solid #e9a6a6;background:#fff5f5;color:#9b2424';add(notice,'h3','شواغر تحتاج إعادة الإسناد ('+openVacancies.length+')');const entries=add(notice,'ul'),rows=[];for(const v of openVacancies){const label=v.kind==='duty'?'مهمة: '+v.role:[v.day||'',v.period?'الحصة '+v.period:'',v.grade?'الصف '+v.grade:'',v.section?'الشعبة '+v.section:'',v.subject||''].filter(Boolean).join('، ');const li=add(entries,'li',label+(v.effective&&v.effective>today()?' — يبدأ '+v.effective:'')+' — بعد نقل '+v.names.join('، '));const host=add(li,'div','جارٍ التحقق من المعلمين المناسبين…');host.dataset.haniVacancySuggestions='1';rows.push({v,host});}const refresh=add(notice,'button','تحديث اقتراحات الإسناد');refresh.type='button';refresh.onclick=()=>void fillVacancySuggestions(notice,rows);queueMicrotask(()=>void fillVacancySuggestions(notice,rows));const open=add(notice,'button','إعادة الإسناد من منسوبي المدرسة');open.type='button';open.onclick=()=>go('staff');return notice;}
return null;}});
 const assignmentCss=document.createElement('style');assignmentCss.textContent='#centralTeacherAssignments{border:1px solid #bfd9c9!important;background:#f1f9f3!important;border-radius:16px;padding:15px!important;box-shadow:0 3px 0 #d3e5d9}#centralTeacherAssignments h3{font-size:20px;color:#17573c;margin:0 0 8px}#centralTeacherAssignments .central-assignment-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,185px),1fr));gap:9px;margin:10px 0}#centralTeacherAssignments .central-assignment-card{display:grid;gap:7px;padding:11px;background:white;border:1px solid #c6dfce;border-radius:13px;box-shadow:0 2px 0 #d5e9dc}#centralTeacherAssignments .central-assignment-card b{font-size:18px;color:#15523c}#centralTeacherAssignments .central-assignment-grades{display:flex;flex-wrap:wrap;gap:6px}#centralTeacherAssignments .central-assignment-grades span{border-radius:9px;background:#dff1e5;padding:5px 9px;font-weight:700;color:#174d36}#centralTeacherAssignments[data-state=unavailable]{background:#fff7f4!important}';document.head.append(assignmentCss);
 let activeAssignmentRefresh=null;window.addEventListener('hani-teacher-assignment-saved',e=>{const source=e.detail?.source;if(typeof source==='string')void activeAssignmentRefresh?.(source,e.detail?.revision)});window.addEventListener('focus',()=>void activeAssignmentRefresh?.());window.addEventListener('online',()=>void activeAssignmentRefresh?.());setInterval(()=>{if(!document.hidden)void activeAssignmentRefresh?.()},10000);
 function panel(){
  if(route==='staff'){
   if(app.querySelector('#retiredStaff2026'))return;
   const list=Array.isArray(db.rawRetiredStaff2026)?db.rawRetiredStaff2026:[];
   if(list.length){const details=add(app,'details');details.id='retiredStaff2026';details.className='panel';details.open=list.some(x=>x.vacancies?.length);add(details,'summary','المعلمون المؤرشفون والشواغر عند النقل ('+list.length+')');add(details,'p','السجلات السابقة محفوظة بالهوية الأصلية. الحسابات المؤرشفة لا تستطيع الدخول. الشواغر المسجلة عند النقل تظهر للتوثيق؛ راجع إعادة الإسناد من منسوبو المدرسة والجدول الدراسي.');for(const item of list){add(details,'h4',(item.profile?.name||item.id)+(item.account?' — حساب مغلق':' — بلا حساب بوابة'));if((db.events||[]).some(x=>String(x.absent)===String(item.id))||(db.late||[]).some(x=>String(x.teacher)===String(item.id))){const view=add(details,'button','عرض السجل التراكمي السابق');view.type='button';view.onclick=()=>showPreview(teacherDoc(item.profile?.id??item.id,'ledger'));}if(item.vacancies?.length){const box=add(details,'ul');box.dataset.retirementVacancies=item.id;for(const v of item.vacancies){const text=v.kind==='duty'?'مهمة: '+v.role:[v.day||'',v.period?'الحصة '+v.period:'',v.grade?'الصف '+v.grade:'',v.section?'الشعبة '+v.section:'',v.subject||'',v.scope==='approved-timetable'?'جدول معتمد سابقًا':''].filter(Boolean).join('، ');add(box,'li',text);}}}}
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
  const summary=document.createElement('section');summary.id='centralTeacherAssignments';summary.className='panel';summary.dataset.source=source;const summaryTitle=add(summary,'h3','المواد والصفوف المسندة لهذا المعلم');const summaryStatus=add(summary,'p','جارٍ التحقق من الجدول المركزي…');summaryStatus.setAttribute('role','status');const summaryGrid=add(summary,'div');summaryGrid.className='central-assignment-grid';section.before(summary);
  let summaryBusy=false,summaryPending=false,minRevision=0;
  const refreshSummary=async(expectedSource,revision)=>{
   if(!current()||expectedSource&&expectedSource!==source)return;if(Number.isSafeInteger(revision)&&revision>minRevision)minRevision=revision;if(summaryBusy){summaryPending=true;return}summaryBusy=true;
   try{
    if(!navigator.onLine)throw Error('لا يوجد اتصال للتحقق من الإسناد الحالي.');
    for(let attempt=0;attempt<3;attempt++){
     const [me,links,ref]=await Promise.all([request('me'),request('legacy-stage/bindings'),request('v5-timetable-reference')]);const again=await request('me');if(!current())return;
     if(!sameActor(me,again)||ref.actor!==me.id||!Number.isSafeInteger(ref.revision)||!Number.isSafeInteger(links.revision))throw Error('تعذر التحقق من الجلسة أو النسخة المركزية.');
     if(ref.revision!==links.revision||ref.revision<minRevision)continue;
     const found=links.bindings.filter(x=>String(x.source)===source);if(found.length>1)throw Error('تعذر تحديد ارتباط المعلم الفريد.');
     const binding=found[0],account=binding&&(links.accountDetails||[]).find(x=>x.id===binding.target);
     summaryGrid.replaceChildren();summary.dataset.revision=String(ref.revision);summary.dataset.state='ready';delete summary.dataset.boundAccount;
     if(!binding||!account?.active||binding.active!==true||!links.staff.some(x=>String(x.id)===source)){summaryStatus.textContent='اربط حساب معلم نشطًا بهذا الملف لعرض المواد والصفوف المسندة.';return;}
     summary.dataset.boundAccount=binding.target;
     const reference=ref.reference,own=(reference?.assignments||[]).filter(x=>x.account===binding.target);
     if(!own.length){summaryStatus.textContent=reference?'لا توجد مواد وصفوف مسندة لهذا المعلم في الجدول المركزي.':'لم يُحفظ جدول مركزي بعد.';return;}
     const groups=new Map();
     for(const assignment of own){const subject=reference.subjects?.[assignment.key],grade=reference.grades?.find(g=>Number(g.grade)===Number(assignment.grade));if(!subject?.name||!grade?.label)throw Error('تعذر التحقق من مسمى مادة أو صف في الجدول المركزي.');if(!groups.has(assignment.key))groups.set(assignment.key,{name:subject.name,grades:[]});groups.get(assignment.key).grades.push({number:Number(grade.grade),label:grade.label});}
     for(const [key,group] of groups){const card=add(summaryGrid,'div');card.className='central-assignment-card';card.dataset.subject=key;add(card,'b',group.name);const grades=add(card,'div');grades.className='central-assignment-grades';for(const grade of group.grades.sort((a,b)=>a.number-b.number)){const tag=add(grades,'span',grade.label);tag.dataset.grade=String(grade.number)}}
     summaryStatus.textContent='توزيع محفوظ في الجدول المركزي؛ اعتماد جدول الحضور والانتظار إجراء مستقل.';return;
    }
    throw Error('البيانات تتحدث حاليًا؛ ستتم إعادة التحقق تلقائيًا.');
   }catch(e){if(current()){summaryGrid.replaceChildren();summary.dataset.state='unavailable';delete summary.dataset.revision;delete summary.dataset.boundAccount;summaryStatus.textContent=e.message||'تعذر التحقق من الإسناد المركزي.'}}
   finally{summaryBusy=false;if(summaryPending){summaryPending=false;queueMicrotask(()=>void refreshSummary())}}
  };
  activeAssignmentRefresh=refreshSummary;void refreshSummary();
  const status=t=>{if(current())info.textContent=t};
  const button=(label,fn)=>{const b=add(controls,'button',label);b.type='button';b.className='primary';b.style.margin='5px';b.onclick=fn;return b};
  const open=()=>{if(current())(window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-v5-timetable.html?sourceStaff='+encodeURIComponent(source)+'&assignMatrix=1');};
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
     
     add(controls,'p','اسم المستخدم: '+(account?.login||binding.target));
     const link=add(controls,'p','رابط البوابة: '+location.origin+'/hani-portal.html');link.style.overflowWrap='anywhere';
     if(!valid){status('الحساب المرتبط: '+binding.target+' — تعذر التحقق من صحة الارتباط.');button('تحديث الحالة',()=>load());return}
     status((note?note+' — ':'')+'حالة حساب البوابة: '+(account.active?'نشط':'موقوف')+'؛ كلمة المرور الحالية لا تُعرض لحمايتها.');
     button('نسخ اسم المستخدم ورابط البوابة',()=>clipboard((account.login||binding.target)+'\n'+location.origin+'/hani-portal.html'));
     const loginLabel=add(controls,'label','اسم المستخدم الجديد');const login=add(loginLabel,'input');login.type='text';login.value=account.login||binding.target;login.autocomplete='off';login.autocapitalize='none';login.spellcheck=false;login.maxLength=64;login.setAttribute('aria-label','اسم مستخدم المعلم الجديد');add(controls,'small','اسم مختصر أو رقم جوال سعودي يبدأ بـ 05');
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
     section.dataset.boundAccount=binding.target;
     const remove=section.querySelector('[data-raw-delete-staff2026]');
     if(remove)remove.textContent='حذف المعلم وحساب البوابة';
     button('تحديث الحالة',()=>{void load();void refreshSummary()});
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
      if(!current()||!sameActor(me,await request('me')))return;controls.replaceChildren();status('تم الربط الدائم لهذا الملف.');void refreshSummary();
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
 const sameRow=(a,b)=>a&&b&&(window.HaniRawSyncModel?.canonical?window.HaniRawSyncModel.canonical(a)===window.HaniRawSyncModel.canonical(b):JSON.stringify(a)===JSON.stringify(b));
 const post=async(path,body)=>{const r=await fetch('/api/signing/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error'});const v=await r.json();if(!r.ok)throw Object.assign(Error(v.error||'تعذر تأكيد الحذف من الخادم'),{status:r.status});return v};
 const sameActor=(a,b)=>a?.role==='manager'&&b?.role==='manager'&&a.id===b.id&&a.school===b.school;
 async function state(me,id){
  for(let i=0;i<3;i++){
   const [access,links,remote,again]=await Promise.all([request('project-owner/access'),request('legacy-stage/bindings'),request('legacy-stage'),request('me')]);
   if(access.allowed!==true||access.nativeV5!==true||!sameActor(me,again))throw Error('تغير الحساب أو الصلاحيات؛ لم يُحذف أي شيء.');
   if(!Array.isArray(links.bindings)||!Number.isSafeInteger(remote.revision)||!Number.isSafeInteger(links.revision))throw Error('تعذر التحقق من الارتباطات');
   if(links.revision!==remote.revision)continue;
   const found=links.bindings.filter(x=>same(x.source,id)),matches=(remote.payload?.staff||[]).filter(x=>same(x.id,id));
   if(found.length>1||matches.length>1)throw Error('تعذر تحديد هوية المعلم؛ لم يُحذف أي شيء.');
   const binding=found[0],archive=(remote.payload?.rawRetiredStaff2026||[]).find(x=>same(x.id,id));
   const account=binding?(links.accountDetails||[]).find(x=>same(x.id,binding.target)):null;
   if(binding&&!archive&&(!account||matches.length!==1))throw Error('تعذر التحقق من الحساب المرتبط؛ لم يُحذف أي شيء.');
   return {links,remote,binding,account,archive,profile:matches[0]};
  }
  throw Error('تتغير البيانات على الخادم؛ جرّب الحذف بعد لحظات.');
 }
 function localRow(id){const rows=db.staff.filter(x=>same(x.id,id));return rows.length===1?rows[0]:null;}
 function hasRefs(snapshot,id,target){return refs(snapshot,id)||(target&&refs(snapshot,String(target)));}
 async function removeTeacher(id,control){
  if(deleting)return;
  const row=localRow(id);if(!row)return;
  if(!navigator.onLine){alert('اتصل بالإنترنت لإتمام حذف المعلم وحسابه بأمان.');return;}
  const initial={...row},fingerprint=window.HaniRawSyncModel?.canonical?.(row)||JSON.stringify(row),screen=route;
  const unchanged=()=>{const current=localRow(id);return !!current&&(window.HaniRawSyncModel?.canonical?.(current)||JSON.stringify(current))===fingerprint;};
  const stillHere=()=>route===screen&&(screen!=='staffForm'||same(draft?.id,id));
  deleting=true;if(control)control.disabled=true;
  try{
   const me=await request('me');if(me.role!=='manager'||!me.id||!me.school)throw Error('للمدير فقط');
   let before=await state(me,id);if(!unchanged()||!stillHere())throw Error('تغيرت بيانات المعلم؛ لم يُحذف أي شيء.');
   const target=before.binding?.target??null,wasArchived=!!before.archive&&!before.profile;
   const model=window.HaniRawSyncModel;if(!model?.retireProjection)throw Error('حدث الإصدار؛ تعذر تحميل محرك الحذف الآمن.');
   const confirmText='حذف المعلم «'+initial.name+'» من القائمة النشطة'+(target&&!wasArchived?' وإغلاق حساب بوابته «'+(before.account?.login||target)+'» وإلغاء جلساته':'')+'؟ ستبقى سجلاته السابقة محفوظة باسمه، وتصبح مهامه وحصصه الحالية شاغرة لإعادة الإسناد. لن يُحذف أي معلم آخر.';
   if(!confirm(confirmText))return;
   if(!unchanged()||!stillHere())throw Error('تغيرت بيانات المعلم قبل الحذف؛ لم يُحذف أي شيء.');
   const latest=await state(me,id);
   if((latest.binding?.target??null)!==target||!!latest.archive!==!!before.archive||(before.profile||latest.profile)&&!sameRow(before.profile,latest.profile)||target&&!wasArchived&&latest.account?.login!==before.account?.login)throw Error('تغير ارتباط المعلم أو حسابه بعد التأكيد؛ أعد فتح سجل المعلم.');
   if(!unchanged()||!stillHere())throw Error('تغير سجل المعلم؛ لم يُحذف أي شيء.');
   let archive=latest.archive;
   if(latest.profile&&!wasArchived){
    const payload={action:'retire',expectedAccount:me.id,revision:latest.links.revision,source:id,target,profileName:String(initial.name),deviceProfile:localRow(id)};
    let v;
    try{v=await post('legacy-stage/bindings',payload)}
    catch(e){
     if(e.status!==409)throw e;
     // The automatic sync may advance an unrelated snapshot revision while
     // confirmation is open. Retry only after verifying the same exact rows.
     const retry=await state(me,id);
     if(retry.archive&&!retry.profile&&same(retry.archive.account,target))v={retired:true,source:id,target,archive:retry.archive};
     else {
      if(retry.links.revision===latest.links.revision||(retry.binding?.target??null)!==target||retry.account?.login!==latest.account?.login||!sameRow(retry.profile,latest.profile)||!unchanged()||!stillHere())throw e;
      v=await post('legacy-stage/bindings',{...payload,revision:retry.links.revision});
     }
    }
    if(!v?.retired||!same(v.source,id)||v.target!==target||!v.archive||!same(v.archive.id,id)||v.archive.account!==target)throw Error('تعذر تأكيد الأرشفة؛ حدّث سجل المعلم.');
    archive=v.archive;
    if(!sameActor(me,await request('me'))||!unchanged()||!stillHere())throw Error('تمت أرشفة المعلم من القائمة على الخادم؛ ستتم المزامنة دون الكتابة فوق تغييراتك المحلية.');
   }
   // Protect history for a local-only identity that has never synchronized.
   if(!archive&&!latest.profile&&model.retiredRecordRefs(db,id,target).size)throw Error('لهذا المعلم سجلات محلية لم تُزامن بعد؛ يلزم حفظها على الخادم قبل حذف هويته.');
   const original=db,projected=model.retireProjection(db,id,target);
   const vacancies=[...new Map([...(archive?.vacancies||[]),...projected.vacancies].map(x=>[model.canonical(x),x])).values()];
   db=projected.payload;
   if(archive)db.rawRetiredStaff2026=[...(original.rawRetiredStaff2026||[]).filter(x=>!same(x.id,id)),archive];
   else db.rawRemovalAudit2026=[...(original.rawRemovalAudit2026||[]),{id:uid(),kind:'staff',removedId:id,at:new Date().toISOString(),actor:me.id,retiredDeviceProfile:row,vacancies}];
   if(!await save()){db=original;throw Error(archive?'تمت الأرشفة على الخادم؛ تعذر تحديث الجهاز. ستتم المزامنة عند توفر الحفظ.':'تعذر الحفظ؛ لم يتم الحذف.');}
   draft=null;renderedDraft=null;route='staff';draw();toast(archive?'تم حذف المعلم من القائمة'+(target?' وإغلاق حساب بوابته':'')+'؛ السجلات السابقة محفوظة':'تم حذف المعلم من هذا الجهاز؛ يزامَن تلقائياً مع مرفقي');
   if(vacancies.length){const format=v=>v.kind==='duty'?'مهمة: '+v.role:[v.day||'',v.period?'الحصة '+v.period:'',v.grade?'الصف '+v.grade:'',v.section?'الشعبة '+v.section:'',v.subject||''].filter(Boolean).join('، ');alert('تم حذف المعلم؛ يلزم مراجعة الشواغر لإعادة الإسناد:\n'+[...new Set(vacancies.map(format))].join('\n')+'\nلم تُمس السجلات السابقة، ولم يُسند شيء تلقائياً إلى معلم آخر.');}
   window.HaniRawCentralSync?.sync();
  }catch(e){alert(e.message)}finally{deleting=false;if(control?.isConnected)control.disabled=false;}
 }
 function button(label,id){
  const b=document.createElement('button');b.type='button';b.className='danger';b.textContent=label;b.dataset.rawDeleteStaff2026=id;
  b.onclick=()=>void removeTeacher(id,b);return b;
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
  if(route==='staffForm'&&draft?.id&&db.staff.some(x=>same(x.id,draft.id))&&!app.querySelector('[data-raw-delete-staff2026]')){const account=app.querySelector('#centralTeacherSchedule');(account||app).append(button(account?.dataset.boundAccount?'حذف المعلم وحساب البوابة':'حذف المعلم',String(draft.id)));}
 }
 const previous=draw;draw=function(){previous();decorate()};decorate();
})();
