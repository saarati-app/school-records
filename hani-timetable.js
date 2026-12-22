'use strict';
(function(root){
 const days=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'];
 const ord=['','الأولى','الثانية','الثالثة','الرابعة','الخامسة','السادسة','السابعة'];
 const clock=n=>Number.isInteger(n)?String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'):'—';
 const bound=n=>Math.max(0.65,Math.min(3,n));
 const labelSlot=s=>s.kind==='assembly'?'طابور':s.kind==='break'?'فسحة':'الحصة '+ord[s.period];
 const palette=[['لغتي','#b9dcf6'],['اللغة العربية','#b9dcf6'],['رياضيات','#c8e9c1'],['علوم','#ffedab'],['قرآن','#e6d3f5'],['إسلامية','#e6d3f5'],['إنجليزية','#f8d6eb'],['بدنية','#f7d3ba'],['فنية','#d5e8f7'],['حياتية','#d7e8c1'],['رقمية','#cfe5ef'],['اجتماعية','#f5dfb8'],['نشاط','#e5e9e6']];
 const compactSubject=s=>({'القرآن الكريم والدراسات الإسلامية':'قرآن وإسلامية','التربية البدنية والدفاع عن النفس':'بدنية','المهارات الحياتية والأسرية':'مهارات حياتية','الدراسات الاجتماعية':'اجتماعيات','اللغة الإنجليزية':'إنجليزي','المهارات الرقمية':'رقمية','التربية الفنية':'فنية','الرياضيات':'رياضيات'}[s]||s);
 const color=p=>/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:(palette.find(([v])=>p.subject?.includes(v))?.[1]||'#fff');
 function decodeTimetableFile(text){
  let data=text.trim();
  if(data.startsWith('{'))return JSON.parse(data);
  if(!/^<!doctype html|^<html/i.test(data))throw Error('اختر ملف الجدول التفاعلي HTML أو JSON');
  const match=/\bconst\s+D\s*=\s*(\{)/.exec(data);
  if(!match)throw Error('لم يعثر على بيانات الجدول داخل الملف التفاعلي');
  const start=match.index+match[0].length-1;
  let quoted=false,escaped=false,depth=0;
  for(let i=start;i<data.length;i++){const c=data[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}
   if(c==='"'){quoted=true;continue;}if(c==='{')depth++;if(c==='}'&&!--depth)return JSON.parse(data.slice(start,i+1));}
  throw Error('بيانات الجدول في الملف غير مكتملة');
 }
 function unifiedRows(cards,slots){return cards.map(card=>({title:card.title,days:card.rows.map(row=>slots.map(slot=>slot.kind==='lesson'?row.lessons.filter(p=>p.period===slot.period):[]))}));}
 function buildCards(data,mode,teacherId){
  const classes=data.classes||[], roster=data.teachers||[], lookup=new Map(roster.map(t=>[t.id,t.label]));
  const ids=mode==='teacher'?roster.filter(t=>!teacherId||t.id===teacherId):classes;
  return ids.map(item=>{
   const rows=days.map((day,i)=>{
    const lessons=[];
    for(const cls of mode==='teacher'?classes:[item]){
     for(const p of cls.days[i]||[]){
      if(mode==='teacher'&&p.teacher!==item.id)continue;
      if(p.period>=1&&p.period<=7)lessons.push({...p,classLabel:cls.label,teacherLabel:lookup.get(p.teacher)||('غير مسند')});
     }
    }
    return {day,lessons};
   });
   return {title:mode==='teacher'?'جدول المعلم: '+item.label:'جدول الفصل: '+item.label,rows};
  });
 }

 function pdfFromCanvases(pages){
  const enc=new TextEncoder(),chunks=[],offsets=[0];let size=0;
  function add(v){const b=typeof v==='string'?enc.encode(v):v;chunks.push(b);size+=b.length}
  function obj(i,...values){offsets[i]=size;add(i+' 0 obj\n');values.forEach(add);add('\nendobj\n')}
  add('%PDF-1.4\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
  pages.forEach(({width,height,bytes},i)=>{const base=3+i*3,stream='q 841.89 0 0 595.276 0 0 cm /Im0 Do Q\n';
   obj(base,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.276] /Resources << /XObject << /Im0 '+(base+1)+' 0 R >> >> /Contents '+(base+2)+' 0 R >>');
   obj(base+1,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n',bytes,'\nendstream');
   obj(base+2,'<< /Length '+enc.encode(stream).length+' >>\nstream\n'+stream+'endstream');
  });
  const start=size;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');offsets.slice(1).forEach(v=>add(String(v).padStart(10,'0')+' 00000 n \n'));add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');return new Blob(chunks,{type:'application/pdf'});
 }
 function renderPdfPages(sheet){
  const pages=[...sheet.querySelectorAll('.tv-page')];
  if(!pages.length||pages.length>72)throw Error('اختر عدد نسخ أقل أو اعرض الجدول أولاً');
  let totalBytes=0;return pages.map(page=>{
   const cv=document.createElement('canvas');cv.width=3508;cv.height=2480;const ctx=cv.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);ctx.textAlign='center';ctx.textBaseline='middle';ctx.direction='rtl';
   const cards=[...page.querySelectorAll('.tv-card')],four=sheet.classList.contains('four'),cols=four?2:1,rows=four?2:1,margin=48,gap=30,W=(cv.width-2*margin-(cols-1)*gap)/cols,H=(cv.height-2*margin-(rows-1)*gap)/rows;
   function text(t,x,y,w,h,max){const lines=t.split(/\n+/).map(v=>v.trim()).filter(Boolean);if(!lines.length)return;let font=Math.min(max,h/(lines.length+1));ctx.fillStyle='#16342f';ctx.font='bold '+font+'px Arial';const widest=Math.max(...lines.map(v=>ctx.measureText(v).width),1);font=Math.max(8,font*Math.min(1,(w-4)/widest));ctx.font='bold '+font+'px Arial';lines.forEach((v,i)=>ctx.fillText(v,x+w/2,y+h/2+(i-(lines.length-1)/2)*font*1.15,w-3));}
   cards.forEach((card,k)=>{
    const x=margin+(cols-1-k%cols)*(W+gap),y=margin+Math.floor(k/cols)*(H+gap),table=card.querySelector('table'),all=[...table.rows],n=Math.max(...all.map(r=>[...r.cells].reduce((v,c)=>v+c.colSpan,0))),unified=card.classList.contains('tv-unified'),labelW=W*(unified?.07:.12),cw=(W-labelW)/(n-1),titleH=H*.1,rowH=(H-titleH)/all.length,occupied=Array.from({length:all.length},()=>Array(n).fill(false));
    text(card.querySelector('h3').innerText,x,y,W,titleH,60);
    const left=i=>i===0?x+W-labelW:x+W-labelW-i*cw;
    all.forEach((row,i)=>{let j=0;for(const cell of row.cells){while(occupied[i][j])j++;const span=cell.colSpan,rs=cell.rowSpan,w=j===0?labelW+(span-1)*cw:span*cw,xx=left(j)-(span-1)*cw,yy=y+titleH+i*rowH,h=rowH*rs;for(let r=i;r<Math.min(i+rs,all.length);r++)for(let c=j;c<Math.min(j+span,n);c++)occupied[r][c]=true;j+=span;
     const colored=cell.querySelector('.tv-lesson'),bg=getComputedStyle(cell).backgroundColor,fg=colored&&getComputedStyle(colored).backgroundColor;ctx.fillStyle=bg==='rgba(0, 0, 0, 0)'?(fg&&fg!=='rgba(0, 0, 0, 0)'?fg:'#fff'):bg;ctx.fillRect(xx,yy,w,h);ctx.strokeStyle='#34544b';ctx.lineWidth=2;ctx.strokeRect(xx,yy,w,h);text(cell.innerText,xx,yy,w,h,unified?30:44);
    }});
   });const width=cv.width,height=cv.height,bytes=Uint8Array.from(atob(cv.toDataURL('image/jpeg',.95).split(',')[1]),v=>v.charCodeAt(0));cv.width=cv.height=1;totalBytes+=bytes.length;if(totalBytes>30*1024*1024)throw Error('ملف PDF كبير؛ اختر عدد نسخ أقل');return {width,height,bytes};
  });
 }
 function mount(host){
  const $=id=>host.querySelector('#'+id);
  const el=(tag,str)=>{const n=document.createElement(tag);if(str!==undefined)n.textContent=str;return n;};
  const frame=$('tvFrame'),sheet=$('tvSheet'),scaleLabel=$('tvScale'),print=$('tvPrint'),select=$('tvTeacher'),copy=$('tvCopies'),layout=$('tvLayout');
  let data=null,scale=1,touches=new Map(),pinch=null,touchStart=null,pdfUrl=null;const classSelect=$('tvClass');
  function revokePdf(){if(pdfUrl)URL.revokeObjectURL(pdfUrl);pdfUrl=null;$('tvPdfOpen').hidden=true;$('tvPdfDownload').hidden=true;}
  function apply(value){scale=sheet.classList.contains('unified')?Math.max(.15,Math.min(3,value)):bound(value);sheet.style.zoom=String(scale);scaleLabel.textContent=Math.round(scale*100)+'٪';}
  function clear(){revokePdf();data=null;touches.clear();pinch=null;touchStart=null;sheet.replaceChildren();select.replaceChildren();classSelect.replaceChildren();$('tvInfo').textContent='';host.hidden=true;apply(1);}
  function set(next){
   data=next;host.hidden=false;select.replaceChildren();classSelect.replaceChildren();const allClasses=el('option','جميع الفصول');allClasses.value='';classSelect.append(allClasses);for(const c of next.classes){const o=el('option',c.label);o.value=c.label;classSelect.append(o);}
   const all=el('option','جميع المعلمين');all.value='';select.append(all);
   for(const t of next.teachers){const o=el('option',t.label);o.value=t.id;select.append(o);}
   $('tvInfo').textContent=next.label;apply(1);render();
  }
  function render(){
   if(!data)return;revokePdf();
   const mode=$('tvMode').value;for(const b of host.querySelectorAll('[data-tt-mode]'))b.setAttribute('aria-pressed',String(b.dataset.ttMode===mode));const teacherMode=mode==='teacher'||mode==='unified-teacher',unified=mode.startsWith('unified-');select.hidden=!teacherMode||unified;classSelect.hidden=teacherMode||unified;
   let cards=buildCards(data,teacherMode?'teacher':'class',unified?'':select.value);
   if(!teacherMode&&!unified&&classSelect.value)cards=cards.filter(c=>c.title==='جدول الفصل: '+classSelect.value);
   sheet.classList.toggle('unified',unified);layout.disabled=unified;copy.disabled=unified;
   if(unified){renderUnified(cards,teacherMode);return;}
   if(scale<.65)apply(1);
   sheet.replaceChildren();
   const copies=Math.max(1,Math.min(12,Number(copy.value)||1));
   sheet.classList.toggle('four',layout.value==='4');
   let page=null,index=0;const perPage=layout.value==='4'?4:1;
   for(const card of cards)for(let c=0;c<copies;c++){
    if(index++%perPage===0){page=el('div');page.className='tv-page';sheet.append(page);}
    const article=el('article');article.className='tv-card';article.append(el('h3',card.title));
    const table=el('table'),head=el('thead'),tr=el('tr');tr.append(el('th','اليوم'));
    const slots=data.slots?.length?data.slots:Array.from({length:7},(_,i)=>({kind:'lesson',period:i+1}));
    for(const slot of slots){const th=el('th',labelSlot(slot));if(Number.isInteger(slot.start)&&Number.isInteger(slot.end)){const times=el('span');times.className='tv-time';times.append(el('span',clock(slot.start)),el('span',clock(slot.end)));th.append(times)}tr.append(th);}
    head.append(tr);table.append(head);const tb=el('tbody');
    for(const row of card.rows){const line=el('tr');line.append(el('th',row.day));for(const slot of slots){const td=el('td');if(slot.kind!=='lesson'){td.className='tv-break';td.textContent=labelSlot(slot);}else{const found=row.lessons.filter(p=>p.period===slot.period);for(const p of found){const item=el('div');item.className='tv-lesson';item.style.backgroundColor=color(p);item.append(el('strong',p.subject),el('span',teacherMode?p.classLabel:p.teacherLabel));if(!Number.isInteger(slot.start)||slot.start!==p.start||slot.end!==p.end){const times=el('span');times.className='tv-time';times.append(el('span',clock(p.start)),el('span',clock(p.end)));item.append(times);}td.append(item);}if(!found.length)td.textContent='—';}line.append(td);}tb.append(line);}
    table.append(tb);article.append(table);page.append(article);
   }
   print.disabled=!cards.length;
  }
  const allSlots=()=>data.slots?.length?data.slots:Array.from({length:7},(_,i)=>({kind:'lesson',period:i+1}));
  function renderUnified(cards,teacherMode){
   sheet.replaceChildren();sheet.classList.remove('four');
   const slots=allSlots(),page=el('div'),article=el('article'),table=el('table'),head=el('thead'),top=el('tr'),bottom=el('tr');page.className='tv-page';article.className='tv-card tv-unified';article.append(el('h3',teacherMode?'الجدول الأسبوعي الموحد للمعلمين':'الجدول الأسبوعي الموحد للفصول'));
   const cols=el('colgroup'),firstCol=el('col');firstCol.className='tv-label-col';cols.append(firstCol);for(let i=0;i<days.length*slots.length;i++)cols.append(el('col'));table.append(cols);
   table.style.setProperty('--tt-grid-width',Math.max(1700,110+days.length*slots.length*44)+'px');
   const first=el('th',teacherMode?'المعلم':'الفصل');first.rowSpan=2;first.className='tv-unified-label';top.append(first);
   for(const day of days){const h=el('th',day);h.colSpan=slots.length;h.className='tv-day-group';top.append(h);for(const slot of slots){const th=el('th');th.className='tv-period';th.append(el('span',labelSlot(slot)));if(Number.isInteger(slot.start)&&Number.isInteger(slot.end)){const t=el('span');t.className='tv-time';t.append(el('span',clock(slot.start)),el('span',clock(slot.end)));th.append(t)}bottom.append(th)}}
   head.append(top,bottom);table.append(head);const body=el('tbody');
   for(const row of unifiedRows(cards,slots)){const line=el('tr');line.append(el('th',row.title.replace(/^جدول (الفصل|المعلم): /,'')));for(const cells of row.days)cells.forEach((found,i)=>{const td=el('td');if(slots[i].kind!=='lesson'){td.className='tv-break';td.textContent=labelSlot(slots[i]);}else if(found.length){td.style.backgroundColor=found.length>1?'#f8d8d3':color(found[0]);for(const p of found){const n=el('div');n.className='tv-lesson';n.append(el('strong',p.short||compactSubject(p.subject)));n.title=p.subject;if(teacherMode)n.append(el('span',p.classLabel));if(!Number.isInteger(slots[i].start)||slots[i].start!==p.start||slots[i].end!==p.end)n.append(el('span',clock(p.start)+' – '+clock(p.end)));td.append(n)}if(found.length>1)td.append(el('strong','تعارض'));}else td.textContent='—';line.append(td)});body.append(line)}
   table.append(body);article.append(table);page.append(article);sheet.append(page);print.disabled=!cards.length;
   apply(Math.min(1,Math.max(.15,frame.clientWidth/Math.max(table.scrollWidth,1700))));
  }
  function distance(){const [a,b]=[...touches.values()];return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;}
  frame.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')return;touches.set(e.pointerId,{x:e.clientX,y:e.clientY});if(touches.size===2){pinch={distance:distance(),scale};try{for(const id of touches.keys())frame.setPointerCapture(id)}catch{} }});
  frame.addEventListener('pointermove',e=>{if(!touches.has(e.pointerId))return;touches.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&touches.size===2&&pinch.distance>0){e.preventDefault();apply(pinch.scale*distance()/pinch.distance);}});
  function end(e){touches.delete(e.pointerId);if(touches.size!==2)pinch=null;}
  ['pointerup','pointercancel','lostpointercapture'].forEach(name=>frame.addEventListener(name,end));
  // Safari may cancel pointer streams during native gestures; non-passive touch handling is scoped to the grid.
  const touchDistance=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  frame.addEventListener('touchstart',e=>{if(e.touches.length===2){e.preventDefault();touchStart={distance:touchDistance(e.touches),scale};}}, {passive:false});
  frame.addEventListener('touchmove',e=>{if(e.touches.length===2&&touchStart&&touchStart.distance>0){e.preventDefault();apply(touchStart.scale*touchDistance(e.touches)/touchStart.distance);}}, {passive:false});
  ['touchend','touchcancel'].forEach(name=>frame.addEventListener(name,e=>{if(e.touches.length<2)touchStart=null;}));
  for(const b of host.querySelectorAll('[data-tt-mode]'))b.onclick=()=>{$('tvMode').value=b.dataset.ttMode;render()};
  for(const id of ['tvMode','tvTeacher','tvClass','tvCopies','tvLayout'])$(id).addEventListener('change',render);
  $('tvPlus').onclick=()=>apply(scale+.15);$('tvMinus').onclick=()=>apply(scale-.15);$('tvReset').onclick=()=>apply(1);
  print.onclick=()=>{if(data&&sheet.children.length)window.print();};
  $('tvPdf').onclick=()=>{if(!data||!sheet.querySelector('tbody tr'))return;try{revokePdf();const blob=pdfFromCanvases(renderPdfPages(sheet));pdfUrl=URL.createObjectURL(blob);const open=$('tvPdfOpen'),download=$('tvPdfDownload');open.href=download.href=pdfUrl;open.hidden=download.hidden=false;download.click();}catch(e){$('tvInfo').textContent=e.message;}};
  window.addEventListener('pagehide',revokePdf);
  return {set,clear};
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={buildCards,clock,bound,decodeTimetableFile,unifiedRows};
 else root.HaniTimetableView={mount,decodeTimetableFile};
})(typeof window!=='undefined'?window:globalThis);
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
 const result=new Map(),seen=new Set(),appearance=new Map();let count=0;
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
    const meta=input.subjects[code],short=typeof meta.short==='string'&&meta.short.length<=24&&!/[\p{Cc}\p{Cf}]/u.test(meta.short)?meta.short:name.trim();const color=typeof meta.color==='string'&&/^#[0-9a-f]{6}$/i.test(meta.color)?meta.color:null;periods.push({...slot,subject:name.trim(),teacher:null});if(!appearance.has(name.trim()))appearance.set(name.trim(),{short,color});count++;
   });
   if(!periods.length)fail('يوم بلا حصص؛ راجع مصدر الجدول');
   result.set(g.grade+':'+i,periods);
  });
 }
 return {grades:[...seen].sort((a,b)=>a-b),count,days:result,appearance,slots:input.periods.map(p=>({kind:p.kind,period:p.period,start:minute(p.start),end:minute(p.end)}))};
}
if(typeof module!=='undefined'&&module.exports){module.exports={...module.exports,parsePrivateTimetable};}else(()=>{
 const $=id=>document.getElementById(id);
 const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el};
 const notice=(text,kind='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('status'),text,kind):($('status').textContent=text);
 const weekly=window.HaniTimetableView.mount($('tvPreview'));
 const scopeIds=['grade','section','weekday','effective'],portalMode=new URLSearchParams(location.search).get('portal')==='1';
 let token='',busy=false,teachers=[],classes=[],manager=null,epoch=0,loaded=null,imported=null,importOwner=null,importAssignments=new Map(),loadedDraft=false,teacherNames=new Map(),swapOptions=[];
 const scope=()=>({grade:Number($('grade').value),section:$('section').value.trim(),weekday:Number($('weekday').value),effective:$('effective').value});
 const key=q=>JSON.stringify([q.grade,q.section,q.weekday,q.effective]);
 const current=e=>e===epoch&&navigator.onLine!==false;
 const canEdit=()=>manager&&loaded===key(scope())&&navigator.onLine!==false;
 function controls(){
  document.querySelectorAll('button,input,select').forEach(el=>{el.disabled=busy});
  for(const id of ['save','add','remove'])$(id).disabled=busy||!canEdit();
  $('swapToggle').disabled=busy||!manager||swapOptions.length<2;$('swapApply').disabled=busy||!manager||swapOptions.length<2;
  $('viewDraftWeek').disabled=busy||!manager||!imported; $('viewApprovedWeek').disabled=busy||!manager; $('draftOpen').disabled=busy||!manager||!imported; $('assignSubject').disabled=busy||!manager||!imported||!loadedDraft;
 }
 function empty(text='اختر النطاق ثم اعرض الجدول قبل تحريره'){
  clearSwap();weekly.clear();epoch++;loaded=null;loadedDraft=false;$('rows').replaceChildren();$('revision').textContent=text;controls();
 }
 function clear(text){
  token='';manager=null;teachers=[];classes=[];imported=null;importOwner=null;importAssignments.clear();teacherNames.clear();$('draftFile').value='';$('draftInfo').textContent='';$('assignmentRows').replaceChildren();$('draftLoad').replaceChildren();$('approvedLoad').replaceChildren();$('assignMatrix').hidden=true;$('draftSubject').replaceChildren();$('draftTeacher').replaceChildren();$('class-list').replaceChildren();$('token').value='';$('portal').hidden=true;$('login').hidden=false;empty(text);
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
  const n=$('rows').children.length;if(n>=7)return;
  const tr=node('tr');tr.append(node('td',String(n+1)));
  for(const [k,type,value] of [['start','time',time(p.start??420+n*45)],['end','time',time(p.end??465+n*45)],['subject','text',p.subject||'']]){
   const td=node('td'),input=node('input');input.type=type;input.dataset.field=k;input.value=value;td.append(input);tr.append(td);
  }
  const td=node('td'),sel=node('select');sel.dataset.field='teacher';option(sel,'','غير مسند — اختر المعلم');
  for(const t of teachers)option(sel,t.id,(teacherNames.get(t.id)||t.id)+(t.role==='manager'?' (مدير)':''));
  if(p.teacher&&!teachers.some(x=>x.id===p.teacher))option(sel,p.teacher,p.teacher+' (غير نشط)');
  sel.value=p.teacher||'';sel.onchange=()=>{if(loadedDraft){importAssignments.set(assignmentKey(scope(),n+1),sel.value);weekly.clear()}};td.append(sel);tr.append(td);$('rows').append(tr);
 }
 async function load(){
  weekly.clear();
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
  classSuggestions();$('tvMode').value='unified-class';await previewApprovedWeek();$('ttSetup').open=false;
  const requestedTeacher=new URLSearchParams(location.search).get('teacher');
  if(requestedTeacher&&[...$('tvTeacher').options].some(o=>o.value===requestedTeacher)){ $('tvTeacher').value=requestedTeacher;$('tvMode').value='teacher';$('tvMode').dispatchEvent(new Event('change'));}
  if(new URLSearchParams(location.search).get('assign')==='1')$('ttSetup').open=true;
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
  clearSwap();weekly.clear();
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
  const file=$('draftFile').files?.[0],e=epoch;if(!file||file.size>200000)throw Error('اختر ملف HTML أو JSON للجدول (حتى 200 كيلوبايت)');
  await check(e);const data=parsePrivateTimetable(window.HaniTimetableView.decodeTimetableFile(await file.text()));await check(e);
  imported=data;importOwner=manager;importAssignments.clear();$('draftInfo').textContent=data.grades.length+' صفوف · '+data.count+' حصة — محفوظة في مسودة الجلسة فقط';
  if(!data.grades.includes(Number($('grade').value)))$('grade').value=String(data.grades[0]);
  const matches=classes.filter(c=>c.grade===Number($('grade').value));if(matches.length===1)$('section').value=matches[0].section;
  classSuggestions();showDraft();renderAssignmentMatrix();$('tvMode').value='unified-class';await previewDraftWeek();
 }
 function assignSubject(){
  if(!loadedDraft||!imported||importOwner!==manager)throw Error('اعرض المسودة أولاً');
  const q=scope(),subject=$('draftSubject').value,teacher=$('draftTeacher').value;
  if(!subject||!teachers.some(t=>t.id===teacher))throw Error('اختر المادة وحساب المعلم الفعلي');
  let assigned=0;
  for(let i=0;i<5;i++)for(const p of imported.days.get(q.grade+':'+i)||[])if(p.subject===subject){importAssignments.set(assignmentKey({...q,weekday:i},p.period),teacher);assigned++;}
  showDraft();renderAssignmentMatrix();notice('تم إسناد '+assigned+' حصة في مسودة هذا الصف فقط. يُفحص التعارض عند الاعتماد','info');
 }
 function weekRoster(groups=[]){
  const assigned=new Set(groups.flatMap(c=>c.days.flatMap(day=>day.map(p=>p.teacher).filter(Boolean))));
  return teachers.filter(t=>t.role==='teacher'&&(teacherNames.has(t.id)||assigned.has(t.id))||t.role==='manager'&&assigned.has(t.id)).map(t=>({id:t.id,label:(teacherNames.get(t.id)||t.id)+(t.role==='manager'?' (تغطية المدير)':'')}));
 }
 function renderAssignmentMatrix(){
  const host=$('assignmentRows');host.replaceChildren();
  if(!imported||importOwner!==manager){$('assignMatrix').hidden=true;return;}
  $('assignMatrix').hidden=false;const effective=$('effective').value;
  for(const grade of imported.grades){
   const sections=classes.filter(c=>c.grade===grade);
   if(!sections.length){const row=node('tr');const cell=node('td','الصف '+grade+' — لا يوجد فصل مربوط مركزيًا');cell.colSpan=4;row.append(cell);host.append(row);continue;}
   for(const cls of sections){
    const subjectCounts=new Map();for(let weekday=0;weekday<5;weekday++)for(const p of imported.days.get(grade+':'+weekday)||[])subjectCounts.set(p.subject,(subjectCounts.get(p.subject)||0)+1);
    for(const [subject,count] of subjectCounts){
     const tr=node('tr');tr.append(node('td','الصف '+grade+' / '+cls.section),node('td',subject),node('td',String(count)));
     const td=node('td'),sel=node('select');sel.setAttribute('aria-label','إسناد '+subject+' للصف '+grade+' / '+cls.section);option(sel,'','غير مسند');
     for(const t of teachers.filter(t=>t.role==='teacher'))option(sel,t.id,teacherNames.get(t.id)||t.id+' (غير مربوط بالاسم)');
     const keys=[];for(let weekday=0;weekday<5;weekday++)for(const p of imported.days.get(grade+':'+weekday)||[])if(p.subject===subject)keys.push(assignmentKey({grade,section:cls.section,weekday,effective},p.period));
     const prior=new Set(keys.map(k=>importAssignments.get(k)||''));if(prior.size===1)sel.value=[...prior][0];
     else if(prior.size>1){option(sel,'__mixed','إسناد متنوع — لا يُغيّر إلا باختيارك');sel.value='__mixed';}
     sel.onchange=()=>{if(busy||!manager||importOwner!==manager||sel.value==='__mixed')return;for(const k of keys){if(sel.value)importAssignments.set(k,sel.value);else importAssignments.delete(k);}refreshDraftLoad();if(loadedDraft)showDraft();void act(previewDraftWeek);};
     td.append(sel);tr.append(td);host.append(tr);
    }
   }
  }
  refreshDraftLoad();
 }
 function refreshDraftLoad(){
  const host=$('draftLoad');host.replaceChildren();
  if(!imported)return;
  const counts=new Map(),effective=$('effective').value;
  for(const [k,id] of importAssignments){if(!id||JSON.parse(k)[3]!==effective)continue;counts.set(id,(counts.get(id)||0)+1);}
  for(const t of teachers.filter(t=>t.role==='teacher')){const n=counts.get(t.id)||0;const li=node('li',(teacherNames.get(t.id)||t.id)+' — '+n+' حصة أسبوعيًا'+(n>24?' (يتجاوز 24 حصة)':''));host.append(li);}
 }
 function approvedLoad(groups){const host=$('approvedLoad');host.replaceChildren();const roster=weekRoster(groups);for(const t of roster){const items=new Map();let count=0;for(const c of groups)for(const day of c.days)for(const p of day)if(p.teacher===t.id){const k=c.label+' — '+p.subject;items.set(k,(items.get(k)||0)+1);count++;}const box=node('details'),summary=node('summary',t.label+' — '+count+' حصة معتمدة أسبوعيًا');box.append(summary);const list=node('ul');for(const [k,n] of items)list.append(node('li',k+' ('+n+')'));box.append(list);host.append(box);}}
 async function previewDraftWeek(){
  clearSwap();const e=epoch,q=scope();await check(e);
  if(!imported||importOwner!==manager)throw Error('استورد ملف الجدول أولاً');
  const groups=imported.grades.flatMap(grade=>{
   const matches=classes.filter(c=>c.grade===grade);
   const section=grade===q.grade?q.section:(matches.length===1?matches[0].section:null);
   const eligible=matches.length?matches.map(c=>c.section):[section];return eligible.map(section=>({label:'الصف '+grade+(section?' / '+section:''),days:Array.from({length:5},(_,weekday)=>(imported.days.get(grade+':'+weekday)||[]).map(p=>({...p,...imported.appearance.get(p.subject),teacher:section?importAssignments.get(assignmentKey({...q,grade,section,weekday},p.period))||null:null})))}));
  });
  weekly.set({label:'مسودة خاصة — غير معتمدة؛ المعلمون غير المسندين لا يظهرون في جدول المعلم.',classes:groups,teachers:weekRoster(groups),slots:imported.slots});
 }
 function approvedSlots(groups){
  const by=new Map();for(const c of groups)for(const day of c.days)for(const p of day){const a=by.get(p.period)||[];a.push(p);by.set(p.period,a);}
  const slots=[];let last=null;for(let period=1;period<=7;period++){const entries=by.get(period)||[],a=entries[0],uniform=!!a&&entries.every(p=>p.start===a.start&&p.end===a.end);if(last&&uniform&&a.start-last.end>=5)slots.push({kind:'break',period:null,start:last.end,end:a.start});slots.push({kind:'lesson',period,...(uniform?{start:a.start,end:a.end}:{})});last=uniform?a:null;}return slots;
 }
 async function previewApprovedWeek(){
  const e=epoch,q=scope();if(!q.effective)throw Error('حدد تاريخ السريان');await check(e);
  const groups=[],eligible=[];
  for(const c of classes){
   const days=[];
   for(let weekday=0;weekday<5;weekday++){
    const r=await req('/attendance/timetable?'+new URLSearchParams({grade:c.grade,section:c.section,weekday,effective:q.effective,date:q.effective}));
    if(!current(e))return;days.push(r?.periods||[]);
    if(r?.effective)for(const p of r.periods||[])if(swapSubject(p.subject)&&teachers.some(t=>t.id===p.teacher&&t.role==='teacher'))eligible.push({grade:c.grade,section:c.section,weekday,period:p.period,teacher:p.teacher,subject:p.subject,expectedEffective:r.effective});
   }
   groups.push({label:'الصف '+c.grade+' / '+c.section,days});
  }
  await check(e);setSwapOptions(eligible);const count=groups.reduce((n,c)=>n+c.days.filter(d=>d.length).length,0);weekly.set({label:count?'الجداول المعتمدة بتاريخ '+q.effective+' — '+count+' من '+groups.length*5+' أيام فصل معتمدة':'لا توجد جداول معتمدة بتاريخ '+q.effective,classes:groups,teachers:weekRoster(groups),slots:approvedSlots(groups)});approvedLoad(groups);
 }
 const swapSubject=s=>typeof s==='string'&&new Set(['لغة','لغة عربية','اللغة العربية','لغتي','لغتي الجميلة','رياضيات','الرياضيات','علوم','العلوم']).has(s.trim().replace(/\s+/g,' '));
 const swapDays=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'];
 const swapLabel=s=>swapDays[s.weekday]+' — الصف '+s.grade+' / '+s.section+' — الحصة '+s.period+' — '+s.subject+' — '+(teacherNames.get(s.teacher)||s.teacher);
 function clearSwap(){swapOptions=[];$('swapPanel').hidden=true;$('swapStatus').textContent='';$('swapToggle').disabled=true;$('swapFirst').replaceChildren();$('swapSecond').replaceChildren();}
 function setSwapOptions(eligible){clearSwap();swapOptions=eligible;for(const id of ['swapFirst','swapSecond']){option($(id),'','اختر الحصة');eligible.forEach((s,i)=>option($(id),String(i),swapLabel(s)));}}
 $('swapToggle').onclick=()=>{if(!manager||swapOptions.length<2)return;$('swapPanel').hidden=!$('swapPanel').hidden;$('swapStatus').textContent='';if(!$('swapPanel').hidden){$('swapEffective').value=$('effective').value; $('swapFirst').focus();}};
 $('swapCancel').onclick=()=>{$('swapPanel').hidden=true;$('swapStatus').textContent='';};
 $('swapApply').onclick=()=>act(async()=>{
  const e=epoch;await check(e);const i=$('swapFirst').value,k=$('swapSecond').value,first=swapOptions[Number(i)],second=swapOptions[Number(k)],effective=$('swapEffective').value;
  if(!i||!k||!first||!second||i===k||first.teacher===second.teacher){$('swapStatus').textContent='اختر حصتين مختلفتين لمعلّمين مختلفين.';return;}
  if(!effective||effective<=first.expectedEffective||effective<=second.expectedEffective){$('swapStatus').textContent='حدد تاريخ سريان بعد نسختي الجدول الأصليتين.';return;}
  if(!confirm('تبديل: '+swapLabel(first)+' ↔ '+swapLabel(second)+'، بدءًا من '+effective+'؟'))return;
  try{await req('/attendance/timetable-swap','POST',{expectedAccount:manager,mode:'weekly-revision',effective,first,second});await check(e);}
  catch(err){let message=err.message;for(const [id,name] of teacherNames)message=message.split(id).join(name);$('swapStatus').textContent=message;throw Object.assign(Error(message),{status:err.status});}
  $('effective').value=effective;await previewApprovedWeek();$('swapStatus').textContent='تم اعتماد التبديل وحفظ النسخة الجديدة.';notice('تم اعتماد التبديل وحفظ النسخة الجديدة.','success');
 });
 async function act(fn){
  if(busy||navigator.onLine===false)return;
  busy=true;controls();
  try{notice('جارٍ تنفيذ الإجراء…','pending');await fn()}
  catch(error){if(error.status===401||error.status===403)clear();notice(error.message,'error')}
  finally{window.HaniVisualStatus?.clearPending?.($('status'));busy=false;controls()}
 }
 for(let g=1;g<=6;g++)option($('grade'),g,'الصف '+g);
 ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'].forEach((d,i)=>option($('weekday'),i,d));
 $('effective').value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 for(const id of scopeIds)$(id).addEventListener('input',()=>{if(id==='grade')classSuggestions();empty('تغير الصف أو اليوم أو تاريخ السريان؛ اعرض الجدول مجددًا');if(id==='effective')renderAssignmentMatrix();notice('لم تُنقل التعديلات إلى الجدول الآخر')});
 $('viewDraftWeek').onclick=()=>act(previewDraftWeek);$('viewApprovedWeek').onclick=()=>act(previewApprovedWeek);
 $('open').onclick=()=>act(async()=>{token=$('token').value.trim();await enter()});
 $('load').onclick=()=>act(load);
 $('draftImport').onclick=()=>act(importDraft);$('draftOpen').onclick=()=>act(async()=>{await check(epoch);showDraft()});
 $('assignSubject').onclick=()=>act(async()=>{await check(epoch);assignSubject()});
 $('refreshTeachers').onclick=()=>act(async()=>{const e=epoch;await check(e);const d=await req('/attendance/timetable-directory');await check(e);teachers=d.teachers;classes=d.classes;await loadNames(e);await check(e);refreshDraftTeacherOptions();if(loadedDraft)showDraft();else empty('تم تحديث الحسابات؛ اعرض جدول اليوم');renderAssignmentMatrix();});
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


