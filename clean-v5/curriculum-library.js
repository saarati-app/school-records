// Exact local PDF bytes only; official originals are not re-hosted.
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn)=>{const n=el('button',text);n.className='btn';n.type='button';n.onclick=fn;return n;};
export async function mount(root,ctx){
 const state=await ctx.api('curriculum-library');if(ctx.signal?.aborted)return;
 const section=el('section'),status=el('p');section.className='curriculum-library';status.setAttribute('role','status');root.replaceChildren(section);
 const official=(url,label)=>{const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';return a;};
 const term='العام '+state.academicYear+' هـ · الفصل '+state.semester;
 if(state.role==='manager'){
  section.append(el('h1','الكتب الدراسية الرسمية'),el('p',term),official(state.officialService,'خدمة مقرراتي الرسمية – وزارة التعليم'),el('p','المعلم يفتح مصدر الوزارة بحسابه ويختار PDF من جهازه. لا نحفظ كلمات مرور الوزارة أو ملفات الكتب على خادم المدرسة. لا يُعد الملف رسميًا قبل مطابقة الإصدار والفصل.'));
  const count=state.slots.filter(x=>x.verified>0).length,readySlots=state.slots.filter(x=>x.verifiedBooks?.length&&x.assignedTeachers>0);section.append(el('strong','المواد ذات نسخة مطابقة: '+count+' من '+state.slots.length),el('p','تظهر النسخ المعتمدة تلقائيًا للمعلمين المكلّفين في صفوفهم، ولا تعني أن ملفات PDF محفوظة في أجهزتهم. فهرس التجهيز يجمع المراجع المعتمدة فقط؛ ملفات الوزارة تبقى محلية.'));
 const bulk=button('تنزيل فهرس الكتب المطابقة للتكليفات',()=>{const payload={format:'HANI_REVIEWED_CURRICULUM_ASSIGNMENT_REFERENCES_V1',academicYear:state.academicYear,semester:state.semester,slots:readySlots.map(x=>({grade:x.grade,subject:x.subject,sections:x.sections,assignedTeachers:x.assignedTeachers,verifiedBooks:x.verifiedBooks})),note:'فهرس مراجع فقط؛ لا يحتوي ملفات PDF أو أسماء المعلمين ولا يثبت أن الإصدار هو الأحدث. تُنزّل الكتب المأذونة من مصدرها الرسمي وتُطابق محليًا.'};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='فهرس تجهيز الكتب المعتمدة - عام '+state.academicYear+' - الفصل '+state.semester+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});bulk.disabled=!readySlots.length;section.append(bulk);if(!readySlots.length)section.append(el('p','لا توجد كتب معتمدة مطابقة للتكليفات. لا يمكن تجهيزها قبل إثبات الإصدار والفصل والملف الرسمي.','muted'));
  for(const x of state.slots){const card=el('section');card.className='card';card.append(el('h2','الصف '+x.grade+' · '+x.subject),el('p','المعلمون المكلفون: '+x.assignedTeachers+' · النسخ المطابقة: '+x.verified),el('p',x.verified?'مطابقة لإصدار مرجعي معروف؛ لا توجد شهادة بتحديث المصدر حتى اليوم.':'لا توجد نسخة مطابقة لهذا الفصل حتى الآن.'));for(const b of x.verifiedBooks||[]){card.append(official(b.fileUrl,'تحميل '+b.label+' من المصدر الرسمي'),el('p','الصفحات: '+b.pages+' · فصل '+b.semester+' · الشُّعب المكلّفة: '+(x.sections.join('، ')||'لا توجد تكليفات')));}section.append(card);}return;
 }
 section.append(el('h1','كتبي الدراسية'),el('p',term+' · افتح المصدر الرسمي، سجّل الدخول بنفسك إن طُلب، وحمّل كتاب صفك ومادتك. ثم اختر ملف PDF لفحصه. لا تُرسل بيانات الدخول أو ملف الكتاب إلى منظومتنا.'),status);
 const view=el('section');let generation=0,doc=null,loading=null,renderTask=null,unsavedInk=false;
 function clear(){generation++;renderTask?.cancel?.();renderTask=null;void loading?.destroy?.().catch(()=>{});loading=null;void doc?.destroy().catch(()=>{});doc=null;view.replaceChildren();unsavedInk=false;ctx.setDirty?.(false);}
 for(const a of state.assignments){
  const card=el('section');card.className='card';card.append(el('h2','الصف '+a.grade+' / '+a.section+' — '+a.subject));
  const reference=a.books.find(b=>b.catalogVerifiedAt&&b.detailUrl);
  card.append(official(reference?.detailUrl||state.officialService,reference?'عين – صفحة هذا الصف (اختر الفصل والمادة)':'مقرراتي – المصدر الرسمي (اختر الصف والفصل والمادة)'));
  const approved=a.books.filter(b=>b.status==='verified');for(const b of approved)card.append(official(b.fileUrl,'تحميل '+b.label+' · نسخة مرجعية مطابقة'));
  card.append(el('p',approved.length?'توجد نسخة مرجعية موثقة؛ لا نؤكد أنها أحدث إصدار اليوم.':'بانتظار مطابقة الفصل والنسخة الرسمية. رابط الفهرس ليس إثباتًا لإصدار الفصل.'));
  const file=el('input');file.type='file';file.accept='application/pdf,.pdf';file.setAttribute('aria-label','اختيار PDF للفحص: الصف '+a.grade+' / '+a.section+' — '+a.subject);file.hidden=true;
  const choose=button('اختيار PDF وفحصه',()=>file.click());card.append(choose,file);file.onchange=()=>{const f=file.files[0];file.value='';if(f)void inspect(a,f);};section.append(card);
 }
 if(!state.assignments.length)section.append(el('p','لا توجد مواد من المكتبة ضمن تكليفك الحالي.'));section.append(view);
 async function inspect(a,f){
  if(ctx.signal?.aborted)return;if(unsavedInk&&!confirm('فتح ملف آخر؟ احفظ ملاحظاتك قبل المغادرة.'))return;clear();const g=generation;
  const title=el('h2','فحص كتاب الصف '+a.grade+' — '+a.subject);view.append(title);status.textContent='جارٍ فحص الملف محليًا…';
  try{
   if(f.size<8||f.size>100000000)throw Error('اختر PDF بحجم لا يتجاوز 100 ميغابايت.');const bytes=await f.arrayBuffer(),head=new Uint8Array(bytes,0,5);if(String.fromCharCode(...head)!=='%PDF-')throw Error('الملف ليس PDF صالحًا.');
   const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');if(g!==generation||ctx.signal?.aborted)return;
   const pdf=await import('/hani-pdf-engine/pdf.mjs');if(g!==generation||ctx.signal?.aborted)return;pdf.GlobalWorkerOptions.workerSrc='/hani-pdf-engine/pdf.worker.mjs';const task=pdf.getDocument({data:bytes,cMapUrl:'/hani-pdf-engine/cmaps/',cMapPacked:true,standardFontDataUrl:'/hani-pdf-engine/standard_fonts/',wasmUrl:'/hani-pdf-engine/wasm/',isEvalSupported:false,disableFontFace:true,stopAtErrors:true});loading=task;const loaded=await task.promise;if(loading===task)loading=null;if(g!==generation||ctx.signal?.aborted){await loaded.destroy();return;}doc=loaded;if(doc.numPages<1||doc.numPages>2000)throw Error('عدد صفحات غير مدعوم.');
   const result=await ctx.api('curriculum-library/check',{method:'POST',body:{expectedAccount:state.account,grade:a.grade,section:a.section,subject:a.subject,sha256:digest,bytes:f.size,pages:doc.numPages}});if(g!==generation||ctx.signal?.aborted)return;
   if(result.status==='verified'){view.append(el('p','مطابق لنسخة مرجعية معتمدة للعام والفصل والمادة. لا يُثبت هذا أنها أحدث طبعة منشورة اليوم.'));await render(result.book,g);return;}
   if(result.status==='not-matched'){status.textContent='الملف لا يطابق النسخة المرجعية لهذا الصف والمادة والفصل. ارجع للمصدر الرسمي.';return;}
   status.textContent='الملف سليم للمعاينة، لكن لا توجد بصمة مرجعية معتمدة لهذا الفصل. لا يمكن إثبات العام أو الفصل أو الصف أو المادة أو حداثة الطبعة.';view.append(el('p','معاينة الغلاف فقط · نسخة شخصية غير معتمدة. تحقق من الغلاف والمصدر؛ لن يُحفظ الكتاب أو يُستخدم لتوليد الاختبارات.'));
   const p=await doc.getPage(1),v=p.getViewport({scale:.9}),cover=el('canvas');if(g!==generation)return;cover.width=Math.round(v.width);cover.height=Math.round(v.height);cover.style.cssText='max-width:100%;height:auto';view.append(cover);renderTask=p.render({canvas:cover,canvasContext:cover.getContext('2d'),viewport:v});await renderTask.promise;
  }catch(e){if(g===generation&&!ctx.signal?.aborted)status.textContent=e.message||'تعذر فحص الملف.';}
 }
 async function render(book,g){
 let page=1,revision=0,strokes=[],current=null,dirty=false,busy=false;
 const tools=el('div'),label=el('span'),color=el('select');for(const [value,name] of [['#174eb0','أزرق'],['#b91c1c','أحمر'],['#16352a','أخضر'],['#111827','أسود']])color.append(new Option(name,value));const wrap=el('div');wrap.style.cssText='position:relative;max-width:100%;width:900px;margin:auto';const paper=el('canvas'),overlay=el('canvas');paper.style.cssText='display:block;width:100%;height:auto';overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;touch-action:none';wrap.append(paper,overlay);view.append(tools,wrap);
 const redraw=()=>{const c=overlay.getContext('2d');c.clearRect(0,0,overlay.width,overlay.height);for(const s of [...strokes,...(current?[current]:[])]){c.strokeStyle=s.color;c.lineWidth=s.width*overlay.width;c.lineCap='round';c.lineJoin='round';c.beginPath();const [x,y]=s.points[0];c.moveTo(x*overlay.width,y*overlay.height);for(const [px,py] of s.points)c.lineTo(px*overlay.width,py*overlay.height);if(s.points.length===1)c.lineTo(x*overlay.width+0.1,y*overlay.height+0.1);c.stroke();}};
 const point=e=>{const r=overlay.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))].map(x=>Math.round(x*100000)/100000);};
 overlay.onpointerdown=e=>{if(busy||strokes.length>=400||current)return;e.preventDefault();overlay.setPointerCapture(e.pointerId);current={color:color.value,width:0.003,points:[point(e)]};redraw();};
 overlay.onpointermove=e=>{if(!current||!overlay.hasPointerCapture(e.pointerId)||current.points.length>=1000)return;current.points.push(point(e));redraw();};
 const end=()=>{if(current){strokes.push(current);current=null;dirty=true;unsavedInk=true;ctx.setDirty?.(true);redraw();}};overlay.onpointerup=end;overlay.onpointercancel=end;
 async function save(){if(!dirty)return;const result=await ctx.api('curriculum-library/ink',{method:'POST',body:{expectedAccount:state.account,bookId:book.id,page,expectedRevision:revision,strokes}});revision=result.revision;dirty=false;unsavedInk=false;ctx.setDirty?.(false);status.textContent='حُفظت ملاحظاتك الخاصة.';}
 async function load(next){if(busy||next<1||next>book.pages)return;busy=true;try{await save();const p=await doc.getPage(next),v=p.getViewport({scale:1.4});const ink=await ctx.api('curriculum-library/ink?bookId='+book.id+'&page='+next);if(g!==generation||ctx.signal?.aborted)return;paper.width=overlay.width=Math.round(v.width);paper.height=overlay.height=Math.round(v.height);renderTask=p.render({canvas:paper,canvasContext:paper.getContext('2d'),viewport:v});await renderTask.promise;if(g!==generation||ctx.signal?.aborted)return;page=next;revision=ink.revision;strokes=ink.strokes;dirty=false;label.textContent='صفحة '+page+' / '+book.pages;redraw();status.textContent='الكتاب مطابق للنسخة المراجعة.';}catch(e){status.textContent=e.message;}finally{busy=false;}}
 tools.append(button('السابقة',()=>load(page-1)),label,button('التالية',()=>load(page+1)),color,button('تراجع',()=>{if(!busy&&strokes.length){strokes.pop();dirty=true;unsavedInk=true;ctx.setDirty?.(true);redraw();}}),button('حفظ القلم',async()=>{if(busy)return;busy=true;try{await save();}catch(e){status.textContent=e.message;}finally{busy=false;}}));await load(1);
 }
 ctx.signal?.addEventListener('abort',clear,{once:true});return clear;
}
