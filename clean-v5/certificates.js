import {certificateCSS,certificateMarkup,availableDesigns,optionsFor} from './certificates-design.mjs';
import {todayISO,schoolDateDefault,schoolDatePicker} from './dates.js';
const E=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
const B=(txt,fn,cls='btn')=>{const b=E('button',cls,txt);b.type='button';b.onclick=fn;return b};
const field=(name,input)=>{const l=E('label','certificate-field');l.append(E('span','',name),input);return l};
const option=(value,name)=>{const o=E('option','',name);o.value=value;return o};
const gradeNames={1:'الأول الابتدائي',2:'الثاني الابتدائي',3:'الثالث الابتدائي',4:'الرابع الابتدائي',5:'الخامس الابتدائي',6:'السادس الابتدائي'};
const logoSrc='/clean-v5/certificate-logo.png';
export async function mount(root,ctx,route){
 if(!['manager','teacher'].includes(ctx.me.role)||ctx.authority||ctx.me.role==='teacher'&&route.name!=='student-certificates')throw Error('هذا القسم متاح من الحساب الشخصي المصرح فقط.');
 const teacherMode=ctx.me.role==='teacher',endpoint=teacherMode?'certificates':'clean-documents';
 const role=route.name==='student-certificates'?'student':route.name==='teacher-certificates'?'teacher':null;
 if(!role)throw Error('قسم غير متاح');
 const isStudent=role==='student',personLabel=isStudent?'الطالب':'المعلم',title='شهادات '+(isStudent?'الطلاب':'المعلمين');
 let docs=await ctx.api(endpoint+'/catalog');if(ctx.signal?.aborted)return;
 let people=isStudent?(docs.students||[]).filter(p=>Number(p.grade)>=1&&Number(p.grade)<=6): (docs.roster||[]).filter(p=>p.role==='teacher').map(p=>({id:p.account,name:p.name}));
 if(!docs.school||!docs.director)throw Error('أكمل بيانات المدرسة والمدير في الإعدادات.');
 const header=E('header','certificate-intro'),heading=E('div');heading.append(E('small','','ملفات أخرى · '+title),E('h1','',title),E('p','','اختر المستفيد والتصميم والعبارة، ثم جهّز الشهادة للتوقيع والختم.'));
 const archiveButton=B('الشهادات المحفوظة',showArchive,'btn');header.append(heading,archiveButton);root.append(header);
 const layout=E('div','certificate-layout'),form=E('section','panel certificate-controls'),view=E('section','panel certificate-live'),previewTitle=E('div','certificate-preview-heading');previewTitle.append(E('h2','','معاينة الشهادة'),E('small','certificate-pill','مسودة غير معتمدة'));
 const previewOuter=E('div','certificate-preview-box'),stage=E('div','certificate-preview-stage');previewOuter.append(stage);
 const shadow=stage.attachShadow({mode:'open'}),style=E('style');style.textContent=certificateCSS;const art=E('div');shadow.append(style,art);
 view.append(previewTitle,previewOuter,E('p','certificate-note',teacherMode?'توقّع أنت أولًا ثم يعتمد مدير المدرسة ويضيف ختم المدرسة. بعد الاعتماد تظهر الشهادة في ملف الإنجاز (التحفيز والتكريم).':'يظهر توقيع المدير وختم المدرسة الحقيقي أسفل الشهادة بعد اعتمادك الشخصي.'));
 const footer=E('div','certificate-actions'),status=E('p','certificate-status'),submit=B(teacherMode?'إنشاء مسودة للتوقيع والإرسال':'إنشاء مسودة للتوقيع والختم',create,'btn primary certificate-create');footer.append(submit,status);
 layout.append(form,view);root.append(layout,footer);
 const classSel=E('select'),personSel=E('select'),reasonSel=E('select'),phrase=E('textarea'),date=schoolDatePicker({label:'تاريخ الشهادة',value:schoolDateDefault(todayISO(),ctx.term),min:ctx.term?.from,max:ctx.term?.to,signal:ctx.signal,onChange:()=>{dirty();if(teacherMode)void refreshTeacherDate();}});
 phrase.rows=3;phrase.maxLength=240;date.root.classList.add('certificate-date');
 let classes=[...new Set(people.map(p=>Number(p.grade)))].sort((a,b)=>a-b);const designBox=E('div','certificate-designs');let design='royal',reason='',grade=null,changed=false,busy=false,requestId=null,requestSnapshot=null;
 const groups=E('div','certificate-fields');if(isStudent){classSel.append(option('','اختر الصف الدراسي'),...classes.map(g=>option(String(g),'الصف '+gradeNames[g])));groups.append(field('الصف الدراسي',classSel));}groups.append(field('اسم '+personLabel,personSel));
 const p1=E('h2','','١. المستفيد'),p2=E('h2','','٢. تصميم الشهادة'),p3=E('h2','','٣. عبارة الشكر والتاريخ');
 form.append(p1,groups,p2,designBox,p3,field('المناسبة / عبارة الشكر',reasonSel),field('نص العبارة (قابل للتعديل)',phrase),date.root,E('div','certificate-identity', teacherMode?'🔒 اعتماد المدير وختم المدرسة بعد توقيعك وإرسال المسودة.':'🔒 توقيع المدير وختم المدرسة المحفوظان يُضافان بعد اعتمادك.'));
 const refreshPeople=()=>{const subset=isStudent&&grade?people.filter(x=>Number(x.grade)===grade):isStudent?[]:people;personSel.replaceChildren(option('',isStudent&&!grade?'اختر الصف أولًا':'اختر اسم '+personLabel),...subset.map(p=>option(p.id,p.name)));personSel.disabled=isStudent&&!grade||!subset.length;};
 let rosterSeq=0,rosterBusy=false;
 async function refreshTeacherDate(){const selected=date.value;if(!selected)return;const seq=++rosterSeq;rosterBusy=true;render();try{const fresh=await ctx.api(endpoint+'/catalog?date='+encodeURIComponent(selected));if(ctx.signal?.aborted||seq!==rosterSeq||date.value!==selected)return;docs=fresh;people=(fresh.students||[]).filter(p=>Number(p.grade)>=1&&Number(p.grade)<=6);classes=[...new Set(people.map(p=>Number(p.grade)))].sort((a,b)=>a-b);const prior=personSel.value;classSel.replaceChildren(option('','اختر الصف الدراسي'),...classes.map(g=>option(String(g),'الصف '+gradeNames[g])));if(!classes.includes(grade))grade=null;classSel.value=grade?String(grade):'';refreshPeople();if([...personSel.options].some(x=>x.value===prior))personSel.value=prior;paintDesigns();if(!optionsFor(role,design,grade).some(x=>x.id===reason))paintReasons(true);status.textContent='';}catch(e){if(seq===rosterSeq){people=[];refreshPeople();status.textContent=e.message;}}finally{if(seq===rosterSeq&&!ctx.signal?.aborted){rosterBusy=false;render();}}}
 const choices=()=>availableDesigns(role,grade);
 const paintDesigns=()=>{designBox.replaceChildren();const valid=choices();if(!valid.some(x=>x.id===design))design=valid[0]?.id||'royal';for(const d of valid){const card=B('',()=>{if(design===d.id)return;design=d.id;paintDesigns();paintReasons(true);dirty();},'certificate-design');card.dataset.design=d.id;card.setAttribute('aria-pressed',String(d.id===design));card.style.setProperty('--design-ink',d.color);card.style.setProperty('--design-accent',d.accent);const icon=E('span','certificate-mini',d.id==='graduation'?'🎓':d.id==='academic'?'🏆':d.id==='year-end'?'🏅':'✦');card.append(icon,E('strong','',d.name));designBox.append(card)}};
 const paintReasons=(reset=false)=>{const choices=optionsFor(role,design,grade);if(!choices.some(x=>x.id===reason)||reset)reason=choices[0]?.id||'';reasonSel.replaceChildren(...choices.map(x=>option(x.id,x.label)));reasonSel.value=reason;phrase.value=choices.find(x=>x.id===reason)?.text||'';};
 const data=()=>{const p=people.find(x=>x.id===personSel.value&&(!isStudent||Number(x.grade)===grade));const opt=optionsFor(role,design,grade).find(x=>x.id===reason);return {role,design,teacherName:teacherMode?docs.teacher:'',purpose:opt?.label||'عبارة الشكر',name:p?.name||'اسم '+personLabel,school:docs.school,director:docs.director,year:ctx.term?.academicYear||'',date:date.value,text:phrase.value.trim(),recipient:p?.id,grade:isStudent?grade:null,reason}};
 const render=()=>{const model=data();art.innerHTML=certificateMarkup(model,{logoSrc});const w=previewOuter.clientWidth;const scale=Math.min(1,w/1122);stage.style.transform='scale('+scale+')';previewOuter.style.height=Math.ceil(793*scale)+'px';submit.disabled=busy||rosterBusy||!model.recipient||!model.reason||!model.text||!model.date||!ctx.term;};
 function dirty(){changed=true;ctx.setDirty?.(true);render();}
 classSel.onchange=()=>{grade=Number(classSel.value)||null;refreshPeople();paintDesigns();paintReasons(true);dirty()};
 personSel.onchange=dirty;reasonSel.onchange=()=>{reason=reasonSel.value;phrase.value=optionsFor(role,design,grade).find(x=>x.id===reason)?.text||'';dirty()};phrase.oninput=dirty;
 refreshPeople();paintDesigns();paintReasons(true);const resize=new ResizeObserver(render);resize.observe(previewOuter);render();
 async function create(){
  if(busy)return;const m=data();if(!m.recipient||!m.text||!m.date)return;busy=true;ctx.setBusy?.(true);render();status.textContent='جارٍ تجهيز المسودة…';
  try{let seal={};if(!teacherMode){const identity=await ctx.api('manager-identity',{term:false});if(ctx.signal?.aborted)return;if(!identity.stamp||!Number.isSafeInteger(identity.revision))throw Error('أضف ختم المدرسة أولًا في الإعدادات ← التوقيع وختم المدرسة.');seal={stampRevision:identity.revision};}
   const fields={role,recipient:m.recipient,grade:m.grade,design:m.design,reason:m.reason,phrase:m.text,date:m.date,...seal};const snapshot=JSON.stringify(fields);if(!requestId||snapshot!==requestSnapshot){requestId=crypto.randomUUID();requestSnapshot=snapshot;}
   const r=await ctx.api(endpoint,{method:'POST',body:{kind:'certificate',requestId,expectedAccount:ctx.me.id,fields}});if(ctx.signal?.aborted)return;
   changed=false;ctx.setDirty?.(false);ctx.setBusy?.(false);ctx.notice(teacherMode?'حُفظت المسودة؛ وقّع شخصيًا لإرسالها إلى المدير.':'حُفظت المسودة؛ وقّع شخصيًا لإصدار الشهادة المختومة.');ctx.task(r.id);
  }catch(e){if(!ctx.signal?.aborted)status.textContent=e.message||'تعذر إنشاء المسودة.';}finally{busy=false;ctx.setBusy?.(false);if(!ctx.signal?.aborted)render();}
 }
 async function showArchive(){if(changed&&!confirm('ترك مسودة الإدخال الحالية؟'))return;const entries=await ctx.api(endpoint);if(ctx.signal?.aborted)return;
  const box=E('section','panel certificate-archive');box.append(E('h2','','الشهادات المحفوظة'),B('رجوع إلى إنشاء شهادة',()=>{box.remove();layout.hidden=false;footer.hidden=false;archiveButton.hidden=false;},'btn'));
  const list=entries.filter(r=>r.cleanDocument?.kind==='certificate'&&r.cleanDocument.fields?.role===role&&!r.cancelled);
  for(const r of list){const item=E('article','certificate-record');item.append(E('strong','',r.cleanDocument.fields.recipientName),E('small','',r.cleanDocument.title+' · '+(r.approval?'معتمدة':r.awaitingManager?'بانتظار اعتماد المدير':'مسودة')),B(r.approval?'فتح PDF':r.awaitingManager?'عرض الشهادة':'فتح المسودة',()=>r.approval?ctx.pdf('records/'+encodeURIComponent(r.id)+'/pdf?version='+r.version,r.cleanDocument.title):ctx.task(r.id)));box.append(item);}
  if(!list.length)box.append(E('p','muted','لا توجد شهادات محفوظة بعد.'));layout.hidden=true;footer.hidden=true;archiveButton.hidden=true;root.append(box);
 }
 if(route.params?.archive===true)await showArchive();
 return ()=>{resize.disconnect();};
}
