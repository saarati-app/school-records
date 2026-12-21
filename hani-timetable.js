'use strict';
// Private draft format. Never persist source data or infer a teacher from a subject.
function parsePrivateTimetable(input){
 const fail=msg=>{throw Error(msg)}, dayNames=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'];
 const arabic=s=>s.replace(/[إأآ]/g,'ا').trim();
 const minute=s=>{if(typeof s!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s))fail('وقت غير صحيح في ملف الجدول');return Number(s.slice(0,2))*60+Number(s.slice(3));};
 if(!input||input.schema!=='hani-timetable-preparation-v2'||!Array.isArray(input.days)||input.days.length!==5||input.days.some((d,i)=>typeof d!=='string'||arabic(d)!==arabic(dayNames[i]))||!Array.isArray(input.periods)||input.periods.length>16||!Array.isArray(input.grades)||!input.grades.length||input.grades.length>6||!input.subjects||typeof input.subjects!=='object')fail('صيغة ملف الجدول غير صحيحة');
 let last=-1,period=0;const slots=input.periods.map((p,i)=>{
  if(!p||p.slot!==i+1||!['assembly','break','lesson'].includes(p.kind))fail('ترتيب خانات الجدول غير صحيح');
  const start=minute(p.start),end=minute(p.end);if(start<last||end<=start)fail('تداخل أوقات الجدول');last=end;
  if(p.kind==='lesson'){if(p.period!==++period||period>7)fail('أرقام الحصص غير صحيحة');return {period,start,end};}
  if(p.period!==null)fail('الطابور والفسحة ليسا حصة');return null;
 });
 if(!period)fail('لا توجد حصص');
 const result=new Map(),seen=new Set();let count=0;
 for(const g of input.grades){
  if(!g||!Number.isInteger(g.grade)||g.grade<1||g.grade>6||seen.has(g.grade)||!Array.isArray(g.lessons)||g.lessons.length!==5)fail('صف دراسي غير صحيح أو مكرر');
  seen.add(g.grade);g.lessons.forEach((day,i)=>{
   if(!Array.isArray(day)||day.length!==slots.length)fail('صف اليوم لا يطابق توقيت الحصص');
   const periods=[];let ended=false;
   day.forEach((code,j)=>{
    const slot=slots[j];if(!slot){if(code!==null)fail('الطابور أو الفسحة يحتوي مادة');return;}
    if(code===null){ended=true;return;}if(ended)fail('فراغ بين الحصص؛ راجع مصدر الجدول');
    if(typeof code!=='string'||!Object.hasOwn(input.subjects,code))fail('مادة غير معروفة');
    const name=input.subjects[code]?.name;
    if(typeof name!=='string'||!name.trim()||name.length>160||/[\p{Cc}\p{Cf}]/u.test(name))fail('اسم المادة غير صحيح');
    periods.push({...slot,subject:name.trim(),teacher:null});count++;
   });
   if(!periods.length)fail('يوم بلا حصص؛ راجع مصدر الجدول');
   result.set(g.grade+':'+i,periods);
  });
 }
 return {grades:[...seen].sort((a,b)=>a-b),count,days:result};
}
if(typeof module!=='undefined'&&module.exports){module.exports={parsePrivateTimetable};}else(()=>{
 const $=id=>document.getElementById(id);
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el};
 const notice=(text,kind='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('status'),text,kind):($('status').textContent=text);
 const scopeIds=['grade','section','weekday','effective'],portalMode=new URLSearchParams(location.search).get('portal')==='1';
 let token='',busy=false,teachers=[],classes=[],manager=null,epoch=0,loaded=null,imported=null,importOwner=null,importAssignments=new Map(),loadedDraft=false,teacherNames=new Map();
 const scope=()=>({grade:Number($('grade').value),section:$('section').value.trim(),weekday:Number($('weekday').value),effective:$('effective').value});
 const key=q=>JSON.stringify([q.grade,q.section,q.weekday,q.effective]);
 const current=e=>e===epoch&&navigator.onLine!==false;
 const canEdit=()=>manager&&loaded===key(scope())&&navigator.onLine!==false;
 function controls(){
  document.querySelectorAll('button,input,select').forEach(el=>{el.disabled=busy});
  for(const id of ['save','add','remove'])$(id).disabled=busy||!canEdit();
  $('draftOpen').disabled=busy||!manager||!imported; $('assignSubject').disabled=busy||!manager||!imported||!loadedDraft;
 }
 function empty(text='اختر النطاق ثم اعرض الجدول قبل تحريره'){
  epoch++;loaded=null;loadedDraft=false;$('rows').replaceChildren();$('revision').textContent=text;controls();
 }
 function clear(text){
  token='';manager=null;teachers=[];classes=[];imported=null;importOwner=null;importAssignments.clear();teacherNames.clear();$('draftFile').value='';$('draftInfo').textContent='';$('draftSubject').replaceChildren();$('draftTeacher').replaceChildren();$('class-list').replaceChildren();$('token').value='';$('portal').hidden=true;$('login').hidden=false;empty(text);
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
  const td=node('td'),sel=node('select');sel.dataset.field='teacher';option(sel,'','غير مسند — اختر المعلم');
  for(const t of teachers)option(sel,t.id,(teacherNames.get(t.id)||t.id)+(t.role==='manager'?' (مدير)':''));
  if(p.teacher&&!teachers.some(x=>x.id===p.teacher))option(sel,p.teacher,p.teacher+' (غير نشط)');
  sel.value=p.teacher||'';sel.onchange=()=>{if(loadedDraft)importAssignments.set(assignmentKey(scope(),n+1),sel.value)};td.append(sel);tr.append(td);$('rows').append(tr);
 }
 async function load(){
  const q=scope(),e=epoch,stamp=key(q);
  if(!q.section||!q.effective)throw Error('حدد الفصل وتاريخ السريان');
  await check(e);
  const r=await req('/attendance/timetable?'+new URLSearchParams({...q,date:q.effective}));
  await check(e);
  if(stamp!==key(scope()))return;
  $('rows').replaceChildren();
  loadedDraft=false;if(r){for(const p of r.periods)add(p);$('revision').textContent='النسخة المعتمدة: '+r.effective}
  else{add();$('revision').textContent='لا يوجد جدول معتمد لهذه الفترة'}
  loaded=stamp;notice('تم عرض الجدول','success');
 }
 async function enter(){
  const e=epoch,me=await req('/me');
  if(!current(e)||!me.id||me.role!=='manager')throw Object.assign(Error('هذه الصفحة للمدير فقط'),{status:403});
  manager=me.id;
  const d=await req('/attendance/timetable-directory');await check(e);
  teachers=d.teachers;classes=d.classes;await loadNames(e);refreshDraftTeacherOptions();$('login').hidden=true;$('portal').hidden=false;$('token').value='';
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
   if(!p.teacher||!teachers.some(t=>t.id===p.teacher))throw Error('اختر حساب معلم نشط للحصة '+p.period);
  }
  if(loadedDraft&&importOwner!==manager)throw Error('تغيرت جلسة المسودة');
  notice('جارٍ اعتماد نسخة الجدول','pending');await check(e);
  if(stamp!==key(scope()))return;
  await req('/attendance/timetable','POST',{...q,periods});
  try{await check(e);await load()}catch(error){
   if(error.status===401||error.status===403)clear();
   notice('تم اعتماد نسخة الجدول؛ تعذر تحديث العرض، أعد تحميله','info');return;
  }
  notice('تم اعتماد نسخة الجدول','success');
 }

 const assignmentKey=(q,n)=>JSON.stringify([q.grade,q.section,q.weekday,q.effective,n]);
 async function loadNames(e){
  teacherNames.clear();
  try{const binding=await req('/legacy-stage/bindings');if(!current(e))return;for(const x of binding.bindings||[]){const staff=binding.staff?.find(y=>y.id===x.source);if(x.active&&staff?.name)teacherNames.set(x.target,staff.name)}}catch{}
 }
 function refreshDraftTeacherOptions(){
  const sel=$('draftTeacher');sel.replaceChildren();option(sel,'','اختر الحساب الفعلي');
  for(const t of teachers)option(sel,t.id,(teacherNames.get(t.id)||t.id)+(t.role==='manager'?' (مدير)':''));
 }
 function showDraft(){
  if(!imported||importOwner!==manager)throw Error('استورد ملف الجدول أولاً');
  const q=scope();if(!q.section||!q.effective)throw Error('حدد الفصل وتاريخ السريان');
  const periods=imported.days.get(q.grade+':'+q.weekday);
  if(!periods)throw Error('لا يوجد جدول مستورد لهذا الصف واليوم');
  $('rows').replaceChildren();loaded=key(q);loadedDraft=true;
  for(const p of periods)add({...p,teacher:importAssignments.get(assignmentKey(q,p.period))||null});
  const subjects=new Set();for(let i=0;i<5;i++)for(const p of imported.days.get(q.grade+':'+i)||[])subjects.add(p.subject);
  $('draftSubject').replaceChildren();for(const v of subjects)option($('draftSubject'),v,v);
  $('revision').textContent='مسودة مستوردة، لم تعتمد بعد. اختر المعلمين قبل الاعتماد.';
  notice('تم عرض مسودة اليوم؛ لم يرسل أي جدول إلى الخادم','info');
 }
 async function importDraft(){
  const file=$('draftFile').files?.[0],e=epoch;if(!file||file.size>200000)throw Error('اختر ملف JSON للجدول (حتى 200 كيلوبايت)');
  await check(e);const data=parsePrivateTimetable(JSON.parse(await file.text()));await check(e);
  imported=data;importOwner=manager;importAssignments.clear();$('draftInfo').textContent=data.grades.length+' صفوف · '+data.count+' حصة — محفوظة في مسودة الجلسة فقط';
  if(!data.grades.includes(Number($('grade').value)))$('grade').value=String(data.grades[0]);
  const matches=classes.filter(c=>c.grade===Number($('grade').value));if(matches.length===1)$('section').value=matches[0].section;
  classSuggestions();showDraft();
 }
 function assignSubject(){
  if(!loadedDraft||!imported||importOwner!==manager)throw Error('اعرض المسودة أولاً');
  const q=scope(),subject=$('draftSubject').value,teacher=$('draftTeacher').value;
  if(!subject||!teachers.some(t=>t.id===teacher))throw Error('اختر المادة وحساب المعلم الفعلي');
  let assigned=0;
  for(let i=0;i<5;i++)for(const p of imported.days.get(q.grade+':'+i)||[])if(p.subject===subject){importAssignments.set(assignmentKey({...q,weekday:i},p.period),teacher);assigned++;}
  showDraft();notice('تم إسناد '+assigned+' حصة في مسودة هذا الصف فقط. يُفحص التعارض عند الاعتماد','info');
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
 $('draftImport').onclick=()=>act(importDraft);$('draftOpen').onclick=()=>act(async()=>{await check(epoch);showDraft()});
 $('assignSubject').onclick=()=>act(async()=>{await check(epoch);assignSubject()});
 $('refreshTeachers').onclick=()=>act(async()=>{const e=epoch;await check(e);const d=await req('/attendance/timetable-directory');await check(e);teachers=d.teachers;classes=d.classes;await loadNames(e);await check(e);refreshDraftTeacherOptions();if(loadedDraft)showDraft();else empty('تم تحديث الحسابات؛ اعرض جدول اليوم');});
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

