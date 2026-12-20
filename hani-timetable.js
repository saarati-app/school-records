'use strict';(()=>{
 const $=id=>document.getElementById(id);
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el};
 const notice=(text,kind='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('status'),text,kind):($('status').textContent=text);
 const scopeIds=['grade','section','weekday','effective'],portalMode=new URLSearchParams(location.search).get('portal')==='1';
 let token='',busy=false,teachers=[],classes=[],manager=null,epoch=0,loaded=null;
 const scope=()=>({grade:Number($('grade').value),section:$('section').value.trim(),weekday:Number($('weekday').value),effective:$('effective').value});
 const key=q=>JSON.stringify([q.grade,q.section,q.weekday,q.effective]);
 const current=e=>e===epoch&&navigator.onLine!==false;
 const canEdit=()=>manager&&loaded===key(scope())&&navigator.onLine!==false;
 function controls(){
  document.querySelectorAll('button,input,select').forEach(el=>{el.disabled=busy});
  for(const id of ['save','add','remove'])$(id).disabled=busy||!canEdit();
 }
 function empty(text='اختر النطاق ثم اعرض الجدول قبل تحريره'){
  epoch++;loaded=null;$('rows').replaceChildren();$('revision').textContent=text;controls();
 }
 function clear(text){
  token='';manager=null;teachers=[];classes=[];$('class-list').replaceChildren();$('token').value='';$('portal').hidden=true;$('login').hidden=false;empty(text);
 }
 async function req(path,method='GET',data){
  const r=await fetch('/api/signing'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,cache:'no-store'});
  const v=await r.json();if(!r.ok)throw Object.assign(Error(v.error||'تعذر الإجراء'),{status:r.status});return v;
 }
 async function check(e){
  const me=await req('/me');
  if(!current(e)||!manager||me.id!==manager||me.role!=='manager')throw Object.assign(Error('تغيرت جلسة الجدول؛ أعد الدخول'),{status:401});
 }
 function classSuggestions(){const list=$('class-list');list.replaceChildren();for(const c of classes.filter(c=>c.grade===Number($('grade').value))){const o=node('option');o.value=c.section;list.append(o)}}
 function option(select,value,label){const o=node('option',label);o.value=value;select.append(o)}
 function time(n){return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
 function minute(x){const [h,m]=x.split(':').map(Number);return h*60+m}
 function add(p={}){
  const n=$('rows').children.length;if(n>=8)return;
  const tr=node('tr');tr.append(node('td',String(n+1)));
  for(const [k,type,value] of [['start','time',time(p.start??420+n*45)],['end','time',time(p.end??465+n*45)],['subject','text',p.subject||'']]){
   const td=node('td'),input=node('input');input.type=type;input.dataset.field=k;input.value=value;td.append(input);tr.append(td);
  }
  const td=node('td'),sel=node('select');sel.dataset.field='teacher';option(sel,'','المدير (إسناد افتراضي)');
  for(const t of teachers)option(sel,t.id,t.id+(t.role==='manager'?' (مدير)':''));
  if(p.teacher&&!teachers.some(x=>x.id===p.teacher))option(sel,p.teacher,p.teacher+' (غير نشط)');
  sel.value=p.teacher||'';td.append(sel);tr.append(td);$('rows').append(tr);
 }
 async function load(){
  const q=scope(),e=epoch,stamp=key(q);
  if(!q.section||!q.effective)throw Error('حدد الفصل وتاريخ السريان');
  await check(e);
  const r=await req('/attendance/timetable?'+new URLSearchParams({...q,date:q.effective}));
  await check(e);
  if(stamp!==key(scope()))return;
  $('rows').replaceChildren();
  if(r){for(const p of r.periods)add(p);$('revision').textContent='النسخة المعتمدة: '+r.effective}
  else{add();$('revision').textContent='لا يوجد جدول معتمد لهذه الفترة'}
  loaded=stamp;notice('تم عرض الجدول','success');
 }
 async function enter(){
  const e=epoch,me=await req('/me');
  if(!current(e)||!me.id||me.role!=='manager')throw Object.assign(Error('هذه الصفحة للمدير فقط'),{status:403});
  manager=me.id;
  const d=await req('/attendance/timetable-directory');await check(e);
  teachers=d.teachers;classes=d.classes;$('login').hidden=true;$('portal').hidden=false;$('token').value='';
  if(d.classes.length){$('grade').value=String(d.classes[0].grade);$('section').value=d.classes[0].section}
  classSuggestions();await load();
 }
 async function save(){
  if(!canEdit())throw Error('اعرض هذا الجدول قبل الاعتماد');
  const q=scope(),e=epoch,stamp=loaded;
  const periods=[...$('rows').children].map((r,i)=>{const v=k=>r.querySelector('[data-field='+k+']').value;return {period:i+1,start:minute(v('start')),end:minute(v('end')),subject:v('subject').trim(),teacher:v('teacher')||null}});
  if(!periods.length||periods.some(p=>!p.subject||!Number.isInteger(p.start)||!Number.isInteger(p.end)))throw Error('أكمل بيانات الحصص');
  for(const [i,p] of periods.entries()){
   if(p.start<0||p.end>1440||p.start>=p.end)throw Error('وقت بداية ونهاية الحصة '+p.period+' غير صحيح');
   if(i&&periods[i-1].end>p.start)throw Error('تداخل وقت الحصة '+p.period+' مع الحصة السابقة');
   if(p.teacher&&!teachers.some(t=>t.id===p.teacher))throw Error('اختر حساب معلم نشط للحصة '+p.period);
  }
  notice('جارٍ اعتماد نسخة الجدول','pending');await check(e);
  if(stamp!==key(scope()))return;
  await req('/attendance/timetable','POST',{...q,periods});
  try{await check(e);await load()}catch(error){
   if(error.status===401||error.status===403)clear();
   notice('تم اعتماد نسخة الجدول؛ تعذر تحديث العرض، أعد تحميله','info');return;
  }
  notice('تم اعتماد نسخة الجدول','success');
 }
 async function act(fn){
  if(busy||navigator.onLine===false)return;
  busy=true;controls();
  try{notice('جارٍ تنفيذ الإجراء…','pending');await fn()}
  catch(error){if(error.status===401||error.status===403)clear();notice(error.message,'error')}
  finally{busy=false;controls()}
 }
 for(let g=1;g<=6;g++)option($('grade'),g,'الصف '+g);
 ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'].forEach((d,i)=>option($('weekday'),i,d));
 $('effective').value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 for(const id of scopeIds)$(id).addEventListener('input',()=>{if(id==='grade')classSuggestions();empty('تغير الصف أو اليوم أو تاريخ السريان؛ اعرض الجدول مجددًا');notice('لم تُنقل التعديلات إلى الجدول الآخر')});
 $('open').onclick=()=>act(async()=>{token=$('token').value.trim();await enter()});
 $('load').onclick=()=>act(load);
 $('add').onclick=()=>{if(canEdit())add()};
 $('remove').onclick=()=>{if(canEdit()&&$('rows').children.length>1)$('rows').lastElementChild.remove()};
 $('save').onclick=()=>act(save);
 window.addEventListener('offline',()=>{empty();notice('انقطع الاتصال؛ أُخفيت المسودة ولن يُرسل شيء تلقائيًا','error')});
 window.addEventListener('online',()=>{controls();notice('عاد الاتصال؛ اعرض الجدول قبل تحريره')});
 window.addEventListener('pagehide',()=>clear());
 window.addEventListener('pageshow',event=>{if(event.persisted&&portalMode)act(enter)});
 controls();
 if(portalMode)act(enter);
})();
