'use strict';
(()=>{
 const $=id=>document.getElementById(id),api='/api/signing/school-notices',el=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n};
 let actor,edited,cursor,today,busy=false,epoch=0,polling=false,olderLoaded=false,firstIds=new Set(),lastList='',draftDirty=false;window.HaniNavigationDraft=()=>({pending:busy,dirty:draftDirty});$('editor').addEventListener('input',()=>draftDirty=true);$('editor').addEventListener('change',()=>draftDirty=true);
 function msg(t,err=false){$('status').textContent=t;$('status').dataset.error=err?'yes':'no';}
 async function req(url,data){const r=await fetch(url,{cache:'no-store',credentials:'same-origin',...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});const x=await r.json().catch(()=>null);if(!r.ok)throw Object.assign(Error(x?.error||'تعذر تحميل الإعلان'),{status:r.status});return x;}
 async function check(){const now=await req('/api/signing/me');if(!actor||actor.id!==now.id||actor.role!==now.role||actor.school!==now.school){clear();throw Object.assign(Error('تغيّر الحساب؛ أعد فتح الصفحة.'),{status:401});}}
 function clear(){draftDirty=false;epoch++;actor=null;edited=null;today=null;cursor=null;olderLoaded=false;firstIds=new Set();lastList='';$('editor').reset();$('new-notice').hidden=$('editor').hidden=$('more').hidden=true;delete $('editor').closest('main').dataset.noticeEditing;$('items').replaceChildren();}
 function closeEditor(){if(draftDirty&&!confirm('لديك تعديلات غير محفوظة. هل تريد تركها؟'))return false;draftDirty=false;edited=null;$('editor').reset();$('editor').hidden=true;delete $('editor').closest('main').dataset.noticeEditing;return true}
 function edit(x=null){
  if(draftDirty&&!confirm('لديك تعديلات غير محفوظة. هل تريد تركها؟'))return false;
  draftDirty=false;edited=x;$('editor').reset();$('mode').textContent=x?'تعديل الإعلان':'إعلان جديد';$('title').value=x?.title||'';$('body').value=x?.body||'';$('from').value=x?.from||today;$('through').value=x?.through||today;$('teacher').checked=!!x?.audienceTeacher;$('parent').checked=!!x?.audienceParent;$('published').checked=!!x?.published;$('remove-label').hidden=!(x?.attachments?.length);$('editor').hidden=false;$('editor').closest('main').dataset.noticeEditing='yes';return true;
 }
 function card(x){
  const a=el('article');a.dataset.noticeId=x.id;a.dataset.through=x.through;const date=el('p','مدة العرض: '),stamp=value=>{const b=el('bdi',window.HaniHijriDate?.format(value)||value);b.dir='ltr';return b};date.append(stamp(x.from),el('span',window.HaniHijriDate?' هـ إلى ':' إلى '),stamp(x.through));if(window.HaniHijriDate){date.append(el('span',' هـ'));const g=el('small');g.style.display='block';g.textContent='ميلادي: ';for(const [i,value] of [x.from,x.through].entries()){if(i)g.append(el('span',' إلى '));const b=el('bdi',window.HaniHijriDate.format(value,'gregory'));b.dir='ltr';g.append(b)}date.append(g)}date.className='notice-date';a.append(el('h3',x.title),el('p',x.body),date);
  for(const f of x.attachments||[]){const link=el('a','تنزيل المرفق: '+f.name);link.href=api+'/files/'+encodeURIComponent(x.id)+'/'+encodeURIComponent(f.id);if(f.mime==='application/pdf'){link.setAttribute('data-hani-pdf-preview','');link.textContent='معاينة PDF: '+f.name}a.append(link,el('br'));}
  if(actor.role==='manager'){
   const label=!x.published?'غير منشور':x.from>today?'مجدول':x.through<today?'منتهي ومحفوظ':'ظاهر في البوابات المحددة';
   a.append(el('p',label+' | '+[x.audienceTeacher?'المعلمون':'',x.audienceParent?'أولياء الأمور':''].filter(Boolean).join('، ')));
   const b=el('button','تعديل الإعلان أو إيقافه');b.onclick=()=>{if(!busy&&edit(x))$('title').focus();};a.append(b);
  }return a;
 }
 async function load(older=false,quiet=false){
  const e=epoch,session=actor;await check();const res=await req(api+(older&&cursor?'?before='+encodeURIComponent(cursor):''));await check();if(e!==epoch||session!==actor||(quiet&&busy))return;
  const fingerprint=JSON.stringify(res);if(quiet&&fingerprint===lastList)return;today=res.date;const rows=res.items.map(card);
  if(older){olderLoaded=true;$('items').append(...rows);cursor=res.next;}
  else {const prior=quiet&&olderLoaded&&actor.role==='manager'?[...$('items').querySelectorAll('[data-notice-id]')].filter(x=>!firstIds.has(x.dataset.noticeId)&&!res.items.some(r=>r.id===x.dataset.noticeId)):[];firstIds=new Set(res.items.map(x=>x.id));lastList=fingerprint;$('items').replaceChildren(...(rows.length||prior.length?[...rows,...prior]:[el('p','لا توجد إعلانات هنا.')]));if(!quiet||!olderLoaded||actor.role!=='manager'){cursor=res.next;olderLoaded=false}}
  $('more').hidden=!cursor;
 }
 async function run(fn){if(busy)return;busy=true;$('save').disabled=$('more').disabled=true;try{await fn();}catch(e){if([401,403].includes(e.status))clear();msg(e.message,true);}finally{busy=false;$('save').disabled=$('more').disabled=false;}}
 async function readFiles(){
  const fs=[...$('files').files];if(fs.length>3||fs.reduce((n,f)=>n+f.size,0)>5*1024*1024)throw Error('حد المرفقات ٣ ملفات بمجموع ٥ ميجابايت.');
  return Promise.all(fs.map(f=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve({name:f.name,type:f.type,data:String(r.result).split(',')[1]});r.onerror=()=>reject(Error('تعذرت قراءة ملف المرفق.'));r.readAsDataURL(f);})));
 }
 $('editor').onsubmit=e=>{e.preventDefault();run(async()=>{
  await check();if(actor.role!=='manager')throw Error('للإدارة فقط.');
  const files=await readFiles(),b={title:$('title').value,body:$('body').value,from:$('from').value,through:$('through').value,audienceTeacher:$('teacher').checked,audienceParent:$('parent').checked,published:$('published').checked};
  if(edited)Object.assign(b,{id:edited.id,revision:edited.revision});
  if(files.length||$('remove').checked)b.attachments=files;
  await check();await req(api,b);await load();draftDirty=false;closeEditor();msg('تم الحفظ. العرض في البوابات فقط ضمن الفترة المحددة.');
 });};
 $('new-notice').onclick=()=>{if(!busy&&edit())$('title').focus()};$('cancel').onclick=()=>closeEditor();$('more').onclick=()=>run(()=>load(true));
 async function start(){clear();actor=await req('/api/signing/me');if(!['manager','teacher','parent'].includes(actor.role))throw Error('لا يتاح عرض الإعلانات لهذا الحساب.');await load();if(actor.role==='manager'){$('new-notice').hidden=false;$('list-title').textContent='أرشيف إعلانات المدرسة';}}
 window.addEventListener('pagehide',clear);window.addEventListener('pageshow',e=>{if(e.persisted)run(start);});
 function refreshRecipient(manual=false){
  if(!actor||document.hidden||!navigator.onLine||polling||busy){if(manual)msg('التحديث يحتاج اتصالًا أو أن ينتهي الطلب الحالي.');return;}
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  const current=parts.year+'-'+parts.month+'-'+parts.day;
  if(actor.role!=='manager')for(const row of $('items').querySelectorAll('article[data-through]'))if(row.dataset.through<current)row.remove();
  polling=true;void load(false,true).then(()=>{if(manual)msg('تم تحديث الإعلانات دون إعادة فتح الصفحة.')}).catch(e=>{if([401,403].includes(e.status)){clear();msg(e.message,true)}else if(manual)msg('تعذر تحديث الإعلانات؛ بقي العرض الحالي.',true)}).finally(()=>{polling=false});
 }
 if($('refresh'))$('refresh').onclick=()=>refreshRecipient(true);window.addEventListener('focus',()=>refreshRecipient());window.addEventListener('online',()=>refreshRecipient());document.addEventListener('visibilitychange',()=>refreshRecipient());setInterval(()=>refreshRecipient(),5000);
 run(start);
})();
