// Exact local PDF bytes only; official originals are not re-hosted.
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn)=>{const n=el('button',text);n.className='btn';n.type='button';n.onclick=fn;return n;};
export async function mount(root,ctx){
 const state=await ctx.api('curriculum-library');if(ctx.signal?.aborted)return;
 const section=el('section'),status=el('p');section.className='curriculum-library';status.setAttribute('role','status');root.replaceChildren(section);section.append(el('h1','كتبي الدراسية'),el('p','الكتب الرسمية وفق جدولك والفصل المختار. ملاحظات القلم خاصة بحسابك؛ لا تغير ملف الوزارة.'),status);
 const view=el('section');let generation=0,doc=null;
 function clear(){generation++;doc?.destroy();doc=null;view.replaceChildren();ctx.setDirty?.(false);}
 for(const a of state.assignments){const card=el('section');card.className='card';card.append(el('h2','الصف '+a.grade+' / '+a.section+' — '+a.subject));for(const book of a.books){const row=el('div');row.append(el('strong',book.label+' · طبعة '+book.academicEdition+' · '));
 if(book.status!=='verified'){row.append(el('span','بانتظار مطابقة الفصل والنسخة الرسمية'));}else row.append(button('فتح الكتاب والكتابة',()=>open(book)));card.append(row);}if(!a.books.length)card.append(el('p','لا توجد طبعة رسمية مطابقة لهذا الفصل حتى الآن.'));section.append(card);}
 if(!state.assignments.length)section.append(el('p','لا توجد مواد من المكتبة ضمن تكليفك الحالي.'));section.append(view);
 function open(book){if(!ctx.signal?.aborted&&view.querySelector('canvas')&& !confirm('فتح كتاب آخر؟ احفظ ملاحظاتك قبل المغادرة.'))return;clear();const g=generation;const title=el('h2',book.label),link=el('a','تنزيل الأصل من عين');link.href=book.fileUrl;link.target='_blank';link.rel='noopener noreferrer';const file=el('input');file.type='file';file.accept='application/pdf,.pdf';view.append(title,link,el('p','افتح النسخة الرسمية التي نزلتها من عين؛ يتحقق النظام من تطابقها قبل عرض الصفحة.'),file);
 file.onchange=async()=>{try{const f=file.files[0];if(!f||f.size!==book.bytes)throw Error('هذا الملف لا يطابق النسخة الرسمية.');status.textContent='جارٍ مطابقة الكتاب…';const bytes=await f.arrayBuffer(),digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');if(digest!==book.sha256)throw Error('بصمة الملف غير مطابقة للنسخة الرسمية.');if(g!==generation||ctx.signal?.aborted)return;
 const pdf=await import('/hani-pdf-engine/pdf.mjs');pdf.GlobalWorkerOptions.workerSrc='/hani-pdf-engine/pdf.worker.mjs';
 doc=await pdf.getDocument({data:bytes,cMapUrl:'/hani-pdf-engine/cmaps/',cMapPacked:true,standardFontDataUrl:'/hani-pdf-engine/standard_fonts/',wasmUrl:'/hani-pdf-engine/wasm/',isEvalSupported:false,disableFontFace:true}).promise;
 if(doc.numPages!==book.pages)throw Error('عدد الصفحات لا يطابق المصدر المراجع.');if(g!==generation)return;file.disabled=true;await render(book,g);
 }catch(e){status.textContent=e.message||'تعذر فتح الكتاب.';}};
 }
 async function render(book,g){
 let page=1,revision=0,strokes=[],current=null,dirty=false,busy=false;
 const tools=el('div'),label=el('span'),color=el('select');for(const [value,name] of [['#174eb0','أزرق'],['#b91c1c','أحمر'],['#16352a','أخضر'],['#111827','أسود']])color.append(new Option(name,value));const wrap=el('div');wrap.style.cssText='position:relative;max-width:100%;width:900px;margin:auto';const paper=el('canvas'),overlay=el('canvas');paper.style.cssText='display:block;width:100%;height:auto';overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;touch-action:none';wrap.append(paper,overlay);view.append(tools,wrap);
 const redraw=()=>{const c=overlay.getContext('2d');c.clearRect(0,0,overlay.width,overlay.height);for(const s of [...strokes,...(current?[current]:[])]){c.strokeStyle=s.color;c.lineWidth=s.width*overlay.width;c.lineCap='round';c.lineJoin='round';c.beginPath();const [x,y]=s.points[0];c.moveTo(x*overlay.width,y*overlay.height);for(const [px,py] of s.points)c.lineTo(px*overlay.width,py*overlay.height);if(s.points.length===1)c.lineTo(x*overlay.width+0.1,y*overlay.height+0.1);c.stroke();}};
 const point=e=>{const r=overlay.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))].map(x=>Math.round(x*100000)/100000);};
 overlay.onpointerdown=e=>{if(busy||strokes.length>=400||current)return;e.preventDefault();overlay.setPointerCapture(e.pointerId);current={color:color.value,width:0.003,points:[point(e)]};redraw();};
 overlay.onpointermove=e=>{if(!current||!overlay.hasPointerCapture(e.pointerId)||current.points.length>=1000)return;current.points.push(point(e));redraw();};
 const end=()=>{if(current){strokes.push(current);current=null;dirty=true;ctx.setDirty?.(true);redraw();}};overlay.onpointerup=end;overlay.onpointercancel=end;
 async function save(){if(!dirty)return;const result=await ctx.api('curriculum-library/ink',{method:'POST',body:{expectedAccount:state.account,bookId:book.id,page,expectedRevision:revision,strokes}});revision=result.revision;dirty=false;ctx.setDirty?.(false);status.textContent='حُفظت ملاحظاتك الخاصة.';}
 async function load(next){if(busy||next<1||next>book.pages)return;busy=true;try{await save();const p=await doc.getPage(next),v=p.getViewport({scale:1.4});const ink=await ctx.api('curriculum-library/ink?bookId='+book.id+'&page='+next);if(g!==generation||ctx.signal?.aborted)return;paper.width=overlay.width=Math.round(v.width);paper.height=overlay.height=Math.round(v.height);await p.render({canvas:paper,canvasContext:paper.getContext('2d'),viewport:v}).promise;page=next;revision=ink.revision;strokes=ink.strokes;dirty=false;label.textContent='صفحة '+page+' / '+book.pages;redraw();status.textContent='الكتاب مطابق للنسخة المراجعة.';}catch(e){status.textContent=e.message;}finally{busy=false;}}
 tools.append(button('السابقة',()=>load(page-1)),label,button('التالية',()=>load(page+1)),color,button('تراجع',()=>{if(!busy&&strokes.length){strokes.pop();dirty=true;ctx.setDirty?.(true);redraw();}}),button('حفظ القلم',async()=>{if(busy)return;busy=true;try{await save();}catch(e){status.textContent=e.message;}finally{busy=false;}}));await load(1);
 }
 ctx.signal?.addEventListener('abort',clear,{once:true});return clear;
}
