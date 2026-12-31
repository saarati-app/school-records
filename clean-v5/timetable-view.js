// The approved original V5 table geometry and A4 output, mounted directly in the
// clean shell. This file contains no login, old page, registration or write route.
const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(title,fn,cls='btn secondary')=>{const b=E('button',title,cls);b.type='button';b.onclick=fn;return b};
const ar=s=>String(s).replace(/\d/g,x=>'٠١٢٣٤٥٦٧٨٩'[x]);
const modes=[['classesAll','موحد الفصول'],['teachersAll','موحد المعلمين'],['classOne','حسب الفصل'],['teacherOne','حسب المعلم']];
const titles={classesAll:'الجدول الأسبوعي الموحد للفصول',teachersAll:'الجدول الأسبوعي الموحد للمعلمين',classOne:'جدول الفصل',teacherOne:'جدول المعلم'};
const gradeLabel=g=>String(g.label).replace(/\s*الابتدائي$/,'');
const gradeShort=g=>({1:'أول',2:'ثاني',3:'ثالث',4:'رابع',5:'خامس',6:'سادس'}[g.grade]||String(g.grade));
export function timetableModel(D,accounts,role,actor){
 const teachers=(accounts||[]).filter(a=>a.role==='teacher'||(role==='teacher'&&a.id===actor)).map(a=>({id:a.id,account:a.id,name:a.name&&a.name!==a.id?a.name:'معلم غير مرتبط',color:/^#[a-f0-9]{6}$/i.test(a.color||'')?a.color:'#d3e8f6',assignments:D.assignments.filter(x=>x.account===a.id)}));
 const classOwner=(grade,key)=>{const a=D.assignments.find(x=>x.grade===grade&&x.key===key);return teachers.find(t=>t.account===a?.account)};
 const classColor=(g,k)=>classOwner(g,k)?.color||'#e9eeed', sub=k=>D.subjects[k]||{short:'—',name:'—'};
 const slots=t=>D.days.map((_,i)=>D.periods.map((p,j)=>p.kind==='lesson'?D.grades.flatMap(g=>{const k=g.lessons[i]?.[j];return k&&t.assignments.some(a=>a.grade===g.grade&&a.key===k)?[{g,key:k}]:[]}):[]));
 return {D,teachers,classOwner,classColor,sub,slots};
}
// Server timetable semantics: exact same subject, teacher and period across different
// grades is an allowed combined lesson; different subjects in one slot conflict.
function slotState(items,p){if(p.kind!=='lesson'||new Set(items.map(a=>a.g.grade)).size<2)return 'single';return new Set(items.map(a=>a.key)).size>1?'conflict':'combined'}
function overlapCounts(model,entries){let conflict=0,combined=0;for(const t of entries)for(const row of model.slots(t))row.forEach((items,i)=>{const state=slotState(items,model.D.periods[i]);if(state==='conflict')conflict++;else if(state==='combined')combined++});return {conflict,combined}}
function periodHeadDom(p){const th=E('th',null,'tt-period'+(p.kind==='lesson'?'':' tt-nonlesson'));th.dataset.slot=String(p.slot);th.append(E('span',p.label,'tt-slot-name'));const time=E('span',null,'tt-time');for(const value of [p.start,p.end]){const clock=E('bdi',ar(String(value||'').replace(/^0/,'')));clock.dir='ltr';time.append(clock)}th.append(time);return th}
function classCellDom(model,g,key,p,compact){const td=E('td',null,p.kind!=='lesson'?'tt-nonlesson':!key?'tt-blank':'');if(!key){if(!compact)td.textContent=p.kind==='lesson'?'—':p.label;return td}const subject=model.sub(key);td.textContent=compact?subject.short:subject.name;td.title=subject.name+' — '+(model.classOwner(g.grade,key)?.name||'غير مسند');td.style.backgroundColor=model.classColor(g.grade,key);if(String(subject.short).length>5)td.classList.add('tt-long');td.dataset.subject=key;return td}
function teacherCellDom(model,t,items,p,compact){const td=E('td',null,items.length?'tt-teacher-cell':p.kind==='lesson'?'tt-blank':'tt-nonlesson');if(!items.length){if(!compact)td.textContent=p.kind==='lesson'?'—':p.label;return td}
 const state=slotState(items,p),conflict=state==='conflict',combined=state==='combined';td.style.backgroundColor=conflict?'#f8d8d3':t.color;if(conflict||combined){td.classList.add('tt-'+state);td.dataset.overlap=state;td.title=conflict?'تعارض: مواد مختلفة للمعلم في الحصة نفسها':'حصة مشتركة: المادة والتوقيت متطابقان للصفوف المعروضة'};
 items.forEach((a,i)=>{if(i)td.append(E('span',null,'tt-teacher-sep'));td.append(E('span',compact?gradeShort(a.g):gradeLabel(a.g),'tt-teacher-class'),E('span',compact?model.sub(a.key).short:model.sub(a.key).name,'tt-teacher-sub'));});if(conflict||combined)td.append(E('small',conflict?'تعارض':'مشتركة','tt-overlap-label'));return td
}
export function buildTimetableTable(model,mode,entry){
 const teacher=mode.startsWith('teacher'),unified=mode.endsWith('All'),{D,teachers}=model;
 const table=E('table',null,unified?'tt-all':'tt-weekly');table.dir='rtl';table.dataset.timetableMode=mode;
 const head=E('thead'),body=E('tbody');table.append(head,body);
 if(unified){
  const cols=E('colgroup'),g=E('col');g.className='tt-gradecol';cols.append(g);for(let k=0;k<D.days.length*D.periods.length;k++)cols.append(E('col'));table.prepend(cols);
  const days=E('tr'),label=E('th',teacher?'المعلم':'الصف','tt-group');label.rowSpan=2;days.append(label);const periods=E('tr');D.days.forEach(day=>{const th=E('th',day,'tt-group tt-groupend');th.colSpan=D.periods.length;days.append(th);D.periods.forEach((p,i)=>{const h=periodHeadDom(p);if(i===D.periods.length-1)h.classList.add('tt-groupend');periods.append(h)})});head.append(days,periods);
  for(const item of teacher?teachers:D.grades){const tr=E('tr'),th=E('th',teacher?item.name:gradeLabel(item),'tt-grade');th.dataset.entry=String(teacher?item.id:item.grade);if(teacher){th.style.backgroundColor=item.color;th.append(E('small',ar(model.slots(item).flat().filter(a=>a.length).length)+' حصة'));const counts=overlapCounts(model,[item]);if(counts.conflict)th.append(E('small','تعارض: '+ar(counts.conflict),'tt-row-conflict'));if(counts.combined)th.append(E('small','مشتركة: '+ar(counts.combined),'tt-row-combined'))}else th.append(E('small','الابتدائي'));tr.append(th);const rows=teacher?model.slots(item):item.lessons;rows.forEach(r=>r.forEach((v,i)=>{const td=teacher?teacherCellDom(model,item,v,D.periods[i],true):classCellDom(model,item,v,D.periods[i],true);if(i===D.periods.length-1)td.classList.add('tt-groupend');tr.append(td)}));body.append(tr)}
 }else if(entry){const hr=E('tr');hr.append(E('th','اليوم','tt-day'));for(const p of D.periods)hr.append(periodHeadDom(p));head.append(hr);const rows=teacher?model.slots(entry):entry.lessons;rows.forEach((r,day)=>{const tr=E('tr');tr.append(E('th',D.days[day],'tt-day'));r.forEach((v,i)=>tr.append(teacher?teacherCellDom(model,entry,v,D.periods[i],false):classCellDom(model,entry,v,D.periods[i],false)));body.append(tr)})}
 return table;
}
// Original approved A4 rendering functions, state passed as a parameter rather
// than importing the retired page or using its global session.
const exportFont='"Noto Naskh Arabic", Tahoma, Arial, sans-serif';
function exportRenderer(model,draft){
 const {D,teachers,classColor,sub,slots}=model,teacherMode=true,teacherShowingDraft=draft;
const paper={landscape:{w:3508,h:2480,pw:841.89,ph:595.276},portrait:{w:2480,h:3508,pw:595.276,ph:841.89}};
function drawText(c,t,x,y,size,max,color='#152a30',weight=700){
 c.font=weight+' '+size+'px '+exportFont;c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';c.direction='rtl';
 if(c.measureText(t).width>max)c.font=weight+' '+Math.max(12,Math.floor(size*max/c.measureText(t).width))+'px '+exportFont;
 c.fillText(t,x,y,max);
}
function rect(c,x,y,w,h,fill,line=3){c.fillStyle=fill;c.fillRect(x,y,w,h);c.strokeStyle='#30464a';c.lineWidth=line;c.strokeRect(x,y,w,h)}
function periodHead(c,p,x,y,w,h,compact){
 rect(c,x,y,w,h,p.kind==='lesson'?'#e8eeec':'#dce5e2');const cx=x+w/2;
 const parts=p.label.split(' ');const labelSize=compact?Math.min(w*.29,h*.14):Math.min(w*.16,h*.14);
 parts.forEach((s,i)=>drawText(c,s,cx,y+h*.14+i*h*.17,labelSize,w-6));
 drawText(c,ar(p.start.replace(/^0/,'')),cx,y+h*.57,Math.min(w*.43,h*.24),w-6);
 drawText(c,ar(p.end.replace(/^0/,'')),cx,y+h*.83,Math.min(w*.43,h*.24),w-6);
}
function classCell(c,v,p,x,y,w,h,small,grade){
 rect(c,x,y,w,h,v?classColor(grade,v):p.kind==='lesson'?'#fff':'#e9eeed');
 const value=v?sub(v).short:p.kind==='assembly'?'طابور':p.kind==='break'?'فسحة':'';
 drawText(c,value,x+w/2,y+h/2,small?Math.min(w*.37,h*.33):Math.min(w*.28,h*.28),w-7);
}
function teachCell(c,items,p,x,y,w,h,compact,teacherColor){
 const state=slotState(items,p),conflict=state==='conflict',combined=state==='combined';
 const col=conflict?'#f8d8d3':items.length?(teacherColor||sub(items[0].key).color):p.kind==='lesson'?'#fff':'#e9eeed';rect(c,x,y,w,h,col);
 if(!items.length){if(p.kind!=='lesson')drawText(c,p.kind==='assembly'?'طابور':'فسحة',x+w/2,y+h/2,Math.min(w*.22,h*.23),w-6);return}
 const step=h/(items.length+((conflict||combined)?.45:0));items.forEach((a,i)=>{
 drawText(c,compact?gradeShort(a.g):gradeLabel(a.g),x+w/2,y+step*(i+.34),Math.min(w*.25,step*.29),w-6);
 drawText(c,sub(a.key).short,x+w/2,y+step*(i+.71),Math.min(w*.25,step*.26),w-6);
 });if(conflict||combined)drawText(c,conflict?'تعارض':'مشتركة',x+w/2,y+h-step*.20,Math.min(w*.19,step*.23),w-6,conflict?'#a22222':'#194c44');
}
function banner(c,title,x,y,w,h){
 drawText(c,title,x+w/2,y+h*.29,Math.min(h*.40,w*.045),w-12);
 drawText(c,teacherMode&&teacherShowingDraft?'جدول مبدئي — غير معتمد للحضور والانتظار':'الجدول المدرسي، التوقيت المعتمد',x+w/2,y+h*.70,Math.min(h*.23,w*.025),w-12,'#425950',500);
}
function unifiedCanvas(teacher){
 const p=paper.landscape,cv=document.createElement('canvas');cv.width=p.w;cv.height=p.h;const c=cv.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,p.w,p.h);
 const entries=teacher?teachers:D.grades;if(!entries.length)throw Error('أضف المعلمين أولًا');
 const m=58,w=p.w-2*m,header=155,gcol=230,dayH=78,periodH=200,periodCount=D.periods.length,cw=(w-gcol)/(D.days.length*periodCount),top=m+header,rh=Math.min(360,(p.h-top-dayH-periodH-320)/entries.length);
 banner(c,teacher?'الجدول الأسبوعي الموحد للمعلمين':'الجدول الأسبوعي الموحد للفصول',m,m,w,header-15);
 rect(c,m+w-gcol,top,gcol,dayH+periodH,'#243b42',5);drawText(c,teacher?'المعلم':'الصف',m+w-gcol/2,top+(dayH+periodH)/2,48,gcol-12,'#fff');
 D.days.forEach((day,i)=>{const right=m+w-gcol-i*periodCount*cw;rect(c,right-periodCount*cw,top,periodCount*cw,dayH,'#243b42',5);drawText(c,day,right-periodCount*cw/2,top+dayH/2,38,periodCount*cw-12,'#fff');
 D.periods.forEach((q,j)=>periodHead(c,q,right-(j+1)*cw,top+dayH,cw,periodH,true));});
 entries.forEach((e,i)=>{const y=top+dayH+periodH+i*rh;rect(c,m+w-gcol,y,gcol,rh,teacher?e.color:'#e6eeeb',4);
 if(teacher)drawText(c,e.name,m+w-gcol/2,y+rh/2,Math.min(43,rh*.4),gcol-12);
 else{drawText(c,gradeLabel(e),m+w-gcol/2,y+rh*.43,36,gcol-12);drawText(c,'الابتدائي',m+w-gcol/2,y+rh*.61,32,gcol-12)}
 const rows=teacher?slots(e):e.lessons;rows.forEach((row,k)=>row.forEach((v,j)=>{const x=m+w-gcol-(k*periodCount+j+1)*cw;teacher?teachCell(c,v,D.periods[j],x,y,cw,rh,true,e.color):classCell(c,v,D.periods[j],x,y,cw,rh,true,e.grade)}));
 });
 const bottom=top+dayH+periodH+entries.length*rh;
 for(let k=0;k<=D.days.length;k++){const x=m+w-gcol-k*periodCount*cw;c.strokeStyle='#243b42';c.lineWidth=6;c.beginPath();c.moveTo(x,top);c.lineTo(x,bottom);c.stroke()}
 const kw=w/periodCount;D.periods.forEach((q,j)=>periodHead(c,q,m+w-(j+1)*kw,bottom+18,kw,165,false));
 drawText(c,teacher?'لون مستقل لكل معلم وفق الصف الملوّن':'لون مستقل لكل معلم، والمواد غير المسندة بالرمادي',p.w/2,bottom+212,32,w-15);
 drawText(c,'جميع الأوقات صباحًا، البداية أعلى والنهاية أسفل، الطابور والفسحة خارج النصاب',p.w/2,bottom+259,29,w-15);
 return cv;
}
function individualCard(c,e,teacher,x,y,w,h){
 const b=7;rect(c,x,y,w,h,'#fff',3);x+=b;y+=b;w-=2*b;h-=2*b;
 const title=teacher?'جدول المعلم: '+e.name:e.label,head=h*.135,ph=h*.22,rh=(h-head-ph-20)/5,dayW=w*.12,cw=(w-dayW)/D.periods.length;
 banner(c,title,x,y,w,head);const y0=y+head;rect(c,x+w-dayW,y0,dayW,ph,'#243b42');drawText(c,'اليوم',x+w-dayW/2,y0+ph/2,Math.min(dayW*.30,ph*.22),dayW-8,'#fff');
 D.periods.forEach((q,j)=>periodHead(c,q,x+w-dayW-(j+1)*cw,y0,cw,ph,false));
 (teacher?slots(e):e.lessons).forEach((row,i)=>{const yy=y0+ph+i*rh;rect(c,x+w-dayW,yy,dayW,rh,'#243b42');drawText(c,D.days[i],x+w-dayW/2,yy+rh/2,Math.min(dayW*.22,rh*.33),dayW-7,'#fff');row.forEach((v,j)=>{const xx=x+w-dayW-(j+1)*cw;teacher?teachCell(c,v,D.periods[j],xx,yy,cw,rh,false):classCell(c,v,D.periods[j],xx,yy,cw,rh,false,e.grade)})});
}
function individualCanvases(entries,teacher,n){
 const p=n===2?paper.portrait:paper.landscape, out=[];const cols=n===4?2:1,rows=n===1?1:2,margin=56,gap=28,w=(p.w-2*margin-(cols-1)*gap)/cols,h=(p.h-2*margin-(rows-1)*gap)/rows;
 for(let k=0;k<entries.length;k+=n){const cv=document.createElement('canvas');cv.width=p.w;cv.height=p.h;const c=cv.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,p.w,p.h);entries.slice(k,k+n).forEach((e,i)=>individualCard(c,e,teacher,margin+(cols-1-i%cols)*(w+gap),margin+Math.floor(i/cols)*(h+gap),w,h));
 c.setLineDash([12,9]);c.strokeStyle='#888';c.lineWidth=2;if(cols>1){c.beginPath();c.moveTo(p.w/2,margin);c.lineTo(p.w/2,p.h-margin);c.stroke()}if(rows>1){c.beginPath();c.moveTo(margin,p.h/2);c.lineTo(p.w-margin,p.h/2);c.stroke()}c.setLineDash([]);out.push(cv)}return out;
}
// Minimal standards-compliant PDF with one full-resolution JPEG per A4 page; no external library.
function pdfBytes(canvases){
 const enc=new TextEncoder(),parts=[],offsets=[0];let total=0;
 const append=v=>{const a=typeof v==='string'?enc.encode(v):v;parts.push(a);total+=a.length};
 const obj=(i,...values)=>{offsets[i]=total;append(i+' 0 obj\n');values.forEach(append);append('\nendobj\n')};
 append('%PDF-1.4\n%PDF\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+canvases.length+' /Kids ['+canvases.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 canvases.forEach((cv,i)=>{const p=cv.width>cv.height?paper.landscape:paper.portrait,base=3+i*3;
 const raw=atob(cv.toDataURL('image/jpeg',.96).split(',')[1]),bytes=Uint8Array.from(raw,s=>s.charCodeAt(0));
 const stream='q '+p.pw+' 0 0 '+p.ph+' 0 0 cm /Im0 Do Q\n';
 obj(base,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+p.pw+' '+p.ph+'] /Resources << /XObject << /Im0 '+(base+1)+' 0 R >> >> /Contents '+(base+2)+' 0 R >>');
 obj(base+1,'<< /Type /XObject /Subtype /Image /Width '+cv.width+' /Height '+cv.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n',bytes,'\nendstream');
 obj(base+2,'<< /Length '+enc.encode(stream).length+' >>\nstream\n'+stream+'endstream');
 });const xref=total;append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');offsets.slice(1).forEach(o=>append(String(o).padStart(10,'0')+' 00000 n \n'));append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(parts,{type:'application/pdf'});
}
 return {unifiedCanvas,individualCanvases,pdfBytes};
}
export function renderTimetable(root,ctx,initial,params={}){
 let model=initial.model,draft=initial.draft,mode=ctx.me.role==='teacher'?'teacherOne':params.teacher?'teacherOne':params.grade?'classOne':'classesAll',gid=String(params.grade||model.D.grades[0]?.grade||''),tid=String(params.teacher||model.teachers[0]?.id||''),zoom=null,dialog=null,url=null,exportBlob=null;
 const allowed=ctx.me.role==='teacher'?modes.filter(([k])=>k==='teacherOne'):modes;
 const bar=E('div',null,'tt-toolbar'),modeBar=E('div',null,'tt-tabs'),choose=E('select'),selection=E('label','', 'tt-choice'),title=E('h2',null,'tt-title'),summary=E('div',null,'tt-overlap-summary'),shell=E('section',null,'tt-board'),view=E('div',null,'tt-viewport'),space=E('div',null,'tt-space'),content=E('div',null,'tt-content');
 view.append(space);space.append(content);summary.setAttribute('role','status');summary.hidden=true;shell.append(title,summary,view);selection.append(E('span','الفصل'),choose);const canExport=ctx.me.role==='manager'&&!ctx.authority;const exportButton=btn('طباعة / حفظ PDF',showExport,'btn primary');bar.append(modeBar,selection);if(canExport)bar.append(exportButton);root.append(bar,shell);
 const modeButtons=new Map();for(const [key,label] of allowed){const b=btn(label,()=>{mode=key;draw()},'btn secondary');b.dataset.mode=key;modeBar.append(b);modeButtons.set(key,b)}
 const reset=btn('عرض كامل',()=>fit(),'btn secondary'),minus=btn('−',()=>apply(zoom?.scale/1.25),'btn secondary'),plus=btn('+',()=>apply(zoom?.scale*1.25),'btn secondary'),zoomBar=E('div',null,'tt-zoom-controls');zoomBar.append(minus,reset,plus);bar.append(zoomBar);
 const current=()=>mode.startsWith('teacher')?model.teachers.find(t=>t.id===tid)||model.teachers[0]:model.D.grades.find(g=>String(g.grade)===gid)||model.D.grades[0];
 function fit(){const table=content.querySelector('table');if(!table||!view.clientWidth)return;content.style.transform='none';const unified=mode.endsWith('All'),w=unified?2050:Math.max(900,view.clientWidth);table.style.width=w+'px';content.style.width=w+'px';table.style.removeProperty('--tt-row-height');const available=Math.max(150,(window.visualViewport?.height||innerHeight)-view.getBoundingClientRect().top-82),scale=view.clientWidth/w;
  if(unified){const h=table.tHead.getBoundingClientRect().height;table.style.setProperty('--tt-row-height',Math.max(116,Math.min(255,Math.floor((available/scale-h-4)/Math.max(1,table.tBodies[0].rows.length))))+'px')}
  zoom={w,h:table.offsetHeight,fit:scale,scale,available,drag:null};apply(scale);view.scrollLeft=0;view.scrollTop=0;
 }
 function apply(value,anchor){if(!zoom||!Number.isFinite(value))return;const old=zoom.scale,s=Math.max(zoom.fit,Math.min(zoom.fit*6,value)),x=anchor?(view.scrollLeft+anchor.x)*s/old-anchor.x:0,y=anchor?(view.scrollTop+anchor.y)*s/old-anchor.y:0;zoom.scale=s;space.style.width=Math.abs(s-zoom.fit)<1e-6?view.clientWidth+'px':Math.ceil(zoom.w*s)+'px';space.style.height=Math.ceil(zoom.h*s)+'px';content.style.transform='scale('+s+')';view.style.height=Math.ceil(Math.min(zoom.available,zoom.h*s))+'px';if(anchor){view.scrollLeft=Math.max(0,x);view.scrollTop=Math.max(0,y)}else if(s===zoom.fit){view.scrollLeft=0;view.scrollTop=0}}
 function draw(){for(const [key,b] of modeButtons){b.classList.toggle('active',key===mode);b.setAttribute('aria-pressed',String(key===mode))}const teacher=mode.startsWith('teacher'),unified=mode.endsWith('All'),entries=teacher?model.teachers:model.D.grades,entry=current();selection.hidden=unified||ctx.me.role==='teacher';selection.firstChild.textContent=teacher?'المعلم':'الفصل';choose.setAttribute('aria-label',teacher?'المعلم':'الفصل');choose.replaceChildren(...entries.map(e=>new Option(teacher?e.name:'الصف '+e.label,String(teacher?e.id:e.grade))));if(entry)choose.value=String(teacher?entry.id:entry.grade);choose.onchange=()=>{if(teacher)tid=choose.value;else gid=choose.value;draw()};title.textContent=titles[mode]+(!unified&&entry?' — '+(teacher?entry.name:entry.label):'');summary.replaceChildren();summary.hidden=!teacher||!entries.length;if(!summary.hidden){const counts=overlapCounts(model,unified?entries:entry?[entry]:[]);summary.append(E('span',counts.conflict?'تعارض الحصص: '+ar(counts.conflict):'لا يوجد تعارض',counts.conflict?'tt-row-conflict':'tt-row-clear'),E('span','الحصص المشتركة: '+ar(counts.combined),'tt-row-combined'));}content.replaceChildren();if(entries.length){content.append(buildTimetableTable(model,mode,entry));exportButton.disabled=false;requestAnimationFrame(()=>fit())}else{content.style.transform='none';content.style.width='100%';space.style.width='100%';space.style.height='auto';view.style.height='auto';content.append(E('p','لا توجد جداول لهذا العرض بعد.','muted'));exportButton.disabled=true;zoom=null}}
 let observer=new ResizeObserver(()=>{if(zoom&&zoom.scale===zoom.fit&&Math.abs(view.clientWidth-zoom.w*zoom.fit)>2)fit()});observer.observe(view);
 const dist=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),center=(a,b)=>{const r=view.getBoundingClientRect();return {x:(a.clientX+b.clientX)/2-r.left,y:(a.clientY+b.clientY)/2-r.top}};
 view.addEventListener('touchstart',e=>{if(!zoom)return;if(e.touches.length===2){const [a,b]=e.touches;e.preventDefault();zoom.drag={dist:Math.max(1,dist(a,b)),scale:zoom.scale,center:center(a,b),left:view.scrollLeft,top:view.scrollTop}}},{passive:false});
 view.addEventListener('touchmove',e=>{if(!zoom?.drag||e.touches.length!==2)return;e.preventDefault();const [a,b]=e.touches,c=center(a,b),d=zoom.drag,target=Math.max(zoom.fit,Math.min(zoom.fit*6,d.scale*dist(a,b)/d.dist));apply(target);view.scrollLeft=Math.max(0,(d.left+d.center.x)*target/d.scale-c.x);view.scrollTop=Math.max(0,(d.top+d.center.y)*target/d.scale-c.y)},{passive:false});
 for(const type of ['touchend','touchcancel'])view.addEventListener(type,()=>{if(zoom)zoom.drag=null});
 for(const type of ['gesturestart','gesturechange','gestureend'])view.addEventListener(type,e=>e.preventDefault(),{passive:false});
 view.addEventListener('wheel',e=>{if(!zoom||!e.ctrlKey)return;e.preventDefault();const r=view.getBoundingClientRect();apply(zoom.scale*Math.exp(-e.deltaY*.007),{x:e.clientX-r.left,y:e.clientY-r.top})},{passive:false});
 function cleanExport(){if(url){URL.revokeObjectURL(url);url=null}exportBlob=null;if(dialog){const d=dialog;dialog=null;d.remove()}}
 function showExport(){if(!canExport||dialog)return;const teacher=mode.startsWith('teacher'),unified=mode.endsWith('All'),entries=teacher?model.teachers:model.D.grades,selected=current(),snapshot=model,exportMode=mode;dialog=E('dialog',null,'tt-export');dialog.setAttribute('aria-label','خيارات تصدير الجدول');const header=E('div',null,'row');header.append(E('h2','طباعة / حفظ PDF'),btn('رجوع',()=>dialog.close()));dialog.append(header);const controls=E('div'),status=E('p',null,'muted'),results=E('div');dialog.append(controls,status,results);let per=null,copies=[];
  if(unified)controls.append(E('p','الجدول الموحد كاملًا في ورقة A4 أفقية واحدة.'));else{per=E('select');for(const [k,v] of [[1,'جدول واحد'],[2,'جدولان'],[4,'أربعة جداول']])per.append(new Option(v,String(k)));per.setAttribute('aria-label','عدد الجداول في الورقة');controls.append(E('p','عدد الجداول في الورقة'),per);const list=E('div',null,'tt-copies');for(const e of entries){const i=E('input');i.type='number';i.min='0';i.max='20';i.step='1';i.value=e===selected?'1':'0';const l=E('label',teacher?e.name:e.label);l.append(i);list.append(l);copies.push([e,i])}controls.append(list);if(entries.length>1)controls.append(btn('نسخة من كل جدول',()=>{for(const [,i] of copies)i.value='1'}));}
  const generate=btn('إنشاء PDF',async()=>{generate.disabled=true;results.replaceChildren();try{const faces=await Promise.all(['400','700'].map(weight=>document.fonts.load(weight+' 16px '+exportFont,'مدرسة ومنظومة')));if(faces.some(x=>!x.length))throw Error('تعذر تحميل خط المنظومة، أعد المحاولة.');await document.fonts.ready;const renderer=exportRenderer(snapshot,draft);let pages;if(unified)pages=[renderer.unifiedCanvas(teacher)];else{const chosen=[];for(const [e,i] of copies){const n=Number(i.value);if(!Number.isInteger(n)||n<0||n>20)throw Error('حدد عدد النسخ من صفر إلى ٢٠');for(let j=0;j<n;j++)chosen.push(e)}if(!chosen.length||Math.ceil(chosen.length/Number(per.value))>8)throw Error('اختر من صفحة إلى ثماني صفحات لكل تصدير.');pages=renderer.individualCanvases(chosen,teacher,Number(per.value))}const blob=renderer.pdfBytes(pages);if(!dialog?.isConnected||ctx.signal?.aborted)return;if(url)URL.revokeObjectURL(url);exportBlob=blob;url=URL.createObjectURL(blob);const download=E('a','تنزيل PDF','btn primary');download.href=url;download.download=teacher?'الجدول-المدرسي-للمعلمين.pdf':'الجدول-المدرسي-للفصول.pdf';download.dataset.timetableDownload='true';results.append(download);if(ctx.previewBytes)results.append(btn('معاينة PDF الكامل',async()=>{const bytes=await blob.arrayBuffer();dialog?.close();if(!ctx.signal?.aborted)await ctx.previewBytes(bytes,titles[exportMode],'application/pdf')}));const file=new File([blob],download.download,{type:'application/pdf'});if(navigator.canShare?.({files:[file]}))results.append(btn('مشاركة PDF',()=>navigator.share({files:[file],title:titles[exportMode]}).catch(()=>{})));const image=E('img');image.src=pages[0].toDataURL('image/jpeg',.85);image.alt='معاينة الصفحة الأولى من ملف PDF';results.append(image);status.textContent='تم تجهيز '+ar(pages.length)+' صفحة A4.';results.dataset.pages=String(pages.length)}catch(e){status.textContent=e.message||'تعذر تجهيز الجدول'}finally{generate.disabled=false}},'btn primary');controls.append(generate);dialog.addEventListener('close',cleanExport,{once:true});document.body.append(dialog);dialog.showModal();
 }
 function destroy(){observer.disconnect();if(dialog?.open)dialog.close();cleanExport()}
 ctx.signal?.addEventListener('abort',destroy,{once:true});draw();
 return {update(next){if(dialog)return;model=next.model;draft=next.draft;draw()},destroy,exportOpen:()=>!!dialog};
}
