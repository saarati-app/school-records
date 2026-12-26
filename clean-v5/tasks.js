import {positionPopup} from './popup.js';
import {isolatedDate,todayISO} from './dates.js';
// Clean, independently mounted task and notification views. No legacy DOM or navigation.
const roles={manager:'المدير',teacher:'المعلم',parent:'ولي الأمر',supervisor:'المشرف',student:'الطالب'};
const notifLabels={'authority-acting':'إنابة مؤقتة عن مدير المدرسة','authority-responsibility':'تكليف مسؤولية سجل أو فريق','signature-request':'طلب توقيع','signature-approval':'طلب اعتماد','period-missing-submission':'متابعة حصة لم تكتمل','period-followup-reply':'رد ولي الأمر على متابعة الحصة','period-followup-submitted':'متابعة الحصة','period-followup-parent-notified':'متابعة الطالب','period-followup-parent-reply':'رد ولي الأمر','period-followup-forwarded':'إفادة ولي الأمر','absence-review':'إفادة غياب طالب','attendance-review':'مراجعة غياب الطلاب','day-inquiry':'طلب إفادة عن غياب','daily-absence':'غياب يوم كامل','period-absence':'غياب حصة','leave':'استئذان طالب','message':'مراسلة معتمدة','message-review':'مراسلة تنتظر الاعتماد','period-followup-outgoing':'متابعة طالب بانتظار ولي الأمر','period-followup-review':'متابعة حصة تنتظر اعتماد المدير','period-followup-notice':'إشعار متابعة معتمد من المدير','period-followup-reply-review':'رد ولي أمر ينتظر الاعتماد'};
const types={'present':'حاضر','absent':'غائب','unrecorded':'لم يرصد','excused-leave':'مستأذن','partial':'حاضر جزئياً',completed:'تم','not-completed':'لم يتم','not-applicable':'لا ينطبق'};
const fields={participation:'المشاركة',homework:'الواجب',recitation:'التسميع',behavior:'السلوك',skills:'المهارات',notes:'ملاحظات',learning:'متابعة تعليمية',homeworkNote:'ملاحظة الواجب',assessment:'التقييم',comment:'التعليق',lateMinutes:'دقائق التأخر',educational:'المتابعة التعليمية',note:'ملاحظة',academic:'متابعة تعليمية',test:'اختبار',instructions:'التعليمات',performance:'الأداء'};
const workflowStates={submitted:'بانتظار مراجعة المدير',internal:'محفوظ داخليًا','parent-notified':'بانتظار ولي الأمر',replied:'الرد بانتظار مراجعة المدير',forwarded:'تم إرسال الرد للمعلم',pending:'بانتظار اعتماد المدير',approved:'معتمدة',rejected:'غير معتمدة',unseen:'لم يطلع ولي الأمر',seen:'بانتظار إفادة ولي الأمر'};
const enc=encodeURIComponent, today=todayISO;
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const dateLabel=v=>validDate(v)?isolatedDate(v)+' · '+isolatedDate(v,'gregory'):'';
const elem=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined&&txt!==null)n.textContent=String(txt);if(cls)n.className=cls;return n;};
function button(txt,fn,primary=false){const b=elem('button',txt,'btn'+(primary?' primary':''));b.type='button';b.onclick=fn;return b}
function heading(txt,sub){const h=elem('header',null,'clean-task-heading');h.append(elem('h2',txt));if(sub)h.append(elem('p',sub,'muted'));return h}
function label(txt,n){const l=elem('label',txt,'clean-task-field');l.append(n);return l}
function input(type,value=''){const x=elem('input');x.type=type;x.value=value;return x}
function area(max=2000,placeholder=''){const x=elem('textarea');x.maxLength=max;x.rows=3;x.placeholder=placeholder;return x}
function options(entries,current=''){const x=elem('select');for(const [id,name] of entries){const o=elem('option',name);o.value=id;x.append(o)}x.value=current;return x}
const badge=(txt,k)=>elem('span',txt,'clean-task-badge '+k);
const base=r=>'records/'+enc(r.id);
const approved=r=>!!(r.approval||r.approved||r.group==='completed'&&!r.personalCompleted);
const cancelledOfficial=r=>r.formalCancellationRef||(r.formalCancellation?.original===r.id?r.formalCancellation:null);
const formalWaiting=r=>/^waiting-[a-f0-9]{64}$/.test(r.id)&&approved(r)&&!cancelledOfficial(r)&&(r.canFormalCancelWaiting===true||r.canFormalCancelWaiting===undefined&&!!r.waitingDuty);
const formalAbsence=r=>/^absence-[a-f0-9]{64}$/.test(r.id)&&approved(r)&&!cancelledOfficial(r)&&(r.canFormalCancelAbsence===true||r.canFormalCancelAbsence===undefined&&!!r.accountability);
const pdfPath=r=>r.cleanDocument?.kind==='weekly'&&r.cleanDocument?.completion==='weekly-row-signature'?'clean-documents/weekly/'+enc(r.id)+'/cumulative.pdf?version='+enc(r.version):base(r)+'/'+(approved(r)?'pdf':'preview-pdf')+'?version='+enc(r.version);
const taskTitle=r=>r.cleanDocument?.title||r.documentTitle||r.title||(r.accountability?'مساءلة غياب المعلم':(r.waitingDuty||r.waitingReissue)?'حصة انتظار':r.paperAttendance?'تعطل حضوري للمعلم':String(r.body||'مستند مدرسي').split('\n')[0].slice(0,120));
const taskDate=r=>r.cleanDocument?.date||r.documentDate||r.date||r.accountability?.from||r.waitingDuty?.date||r.waitingReissue?.waiting?.date||r.paperAttendance?.date||String(r.body||'').match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
const dutyText=r=>{const w=r.waitingDuty||r.waitingReissue?.waiting||r.waiting||(r.documentPeriod?{period:r.documentPeriod,grade:r.documentGrade,section:r.documentSection,subject:r.documentSubject}:null);if(!w||!w.period)return '';return 'الحصة '+w.period+' · الصف '+w.grade+(w.section?' / '+w.section:'')+(w.subject?' · '+w.subject:'')};
const special=r=>r.cleanDocument?.schema===1;
const missing=r=>(r.slots||[]).filter(s=>!s.ink);
function eligible(r){const slots=missing(r);if(!special(r))return slots.slice(0,1);const manager=r.slots.find(s=>s.role==='manager');if(r.cleanDocument.kind!=='weekly'){if(manager&&!manager.ink)return [manager];return slots.filter(s=>r.cleanDocument.kind==='meeting'?s.id!=='manager':s.role!=='manager')}return slots.slice(0,1)}
function ownSlot(r,me,wanted){return eligible(r).find(s=>s.account===me.id&&s.role===me.role&&(!wanted||wanted===s.id))||null}
function displaySlot(r,s,roster){return r.cleanDocument?.participants?.find(p=>p.slot===s.id)?.name||((s.role==='teacher'&&r.accountability?.teacher===s.account)?r.accountability.teacherName:null)||((s.role==='teacher'&&r.paperAttendance?.teacher===s.account)?r.paperAttendance.displayName:null)||roster?.find(x=>x.id===s.account||x.account===s.account)?.name||roles[s.role]||'الموقّع'}
const slotPurpose=(r,s)=>{const purpose=r.cleanDocument?.participants?.find(p=>p.slot===s.id)?.purpose;if(purpose)return purpose.startsWith('توقيع')?purpose:'توقيع '+purpose;return (r.accountability&&s.role==='teacher'?'إفادة الغياب وتوقيع المعلم':(r.waitingDuty||r.waitingReissue)&&s.role==='teacher'?'توقيع حصة الانتظار':s.id==='arrival'?'توقيع الحضور':s.id==='departure'?'توقيع الانصراف':s.id.startsWith('attendance-')?'توقيع الحضور':s.id.startsWith('duty-')?'إقرار المهام':'توقيع المستند')};

// A compact, typed action row uses authorized record metadata, not guesses from arbitrary visible titles.
function taskType(r){
 if(r.documentType)return r.documentType;
 if(r.accountability||/^absence-/.test(r.id||''))return 'مساءلة غياب';
 if(r.waitingDuty||r.waitingReissue||/^waiting-/.test(r.id||''))return 'حصة انتظار';
 if(r.paperAttendance||/^paper-attendance-/.test(r.id||''))return 'تعطل حضوري';
 const d=r.cleanDocument,f=d?.fields||{};
 if(d?.kind==='meeting'){if(f.committee)return /^فريق/.test(f.committee)?'فريق عمل':'لجنة مدرسية';if(f.roleName)return 'توزيع مهام';if([18,19,20].includes(Number(f.templateId)))return Number(f.templateId)===20?'توزيع مهام':'تشكيل اللجان والفرق';return 'اجتماع مدرسي'}
 if(r.kind==='period-missing-submission'||r.kind==='period-followup-reply')return 'متابعة الطلاب';
 return ({assignment:'تكليف معلم',letter:'خطاب رسمي',weekly:'متابعة الأعمال التحريرية','weekly-footer':'السجل التراكمي'})[d?.kind]||notifLabels[r.kind]||'مستند مدرسي';
}
function actionableText(r,purpose){
 const type=taskType(r);if(r.kind==='period-missing-submission')return 'تعبئة سجل الحصة ومتابعة الطلاب';if(r.kind==='period-followup-reply')return 'متابعة إفادة ولي الأمر';if(type==='مساءلة غياب')return 'تعبئة إفادتك وتوقيع المساءلة';if(type==='متابعة الأعمال التحريرية')return 'الاطلاع على سجل المتابعة وتوقيعه';
 if(purpose){if(/^(?:توقيع|تسجيل|تعبئة|إفادة|الاطلاع|متابعة)/.test(purpose))return purpose;if(purpose==='حضور الاجتماع')return 'توقيع حضور الاجتماع';return 'توقيع '+purpose}
 return 'الاطلاع على المستند وتوقيعه';
}
function intentRow(r,purpose,{active=true}={}){
 const row=elem('div',null,'clean-task-intent'),type=taskType(r);const chip=elem('span',type,'clean-task-type');chip.dataset.type=type;row.append(chip);
 if(purpose&&active)row.append(elem('strong','المطلوب منك: '+actionableText(r,purpose),'clean-task-intent-action'));return row;
}
function meetingSignatureProgress(plan){
 if(!Array.isArray(plan)||plan.length<2)return null;
 const box=elem('div',null,'clean-task-signature-plan');box.dataset.teacherSignaturePlan='true';
 const remaining=plan.filter(s=>!s.signed).length;
 box.append(elem('strong',plan.length===2?'توقيعان مستقلان في هذه المعاملة':'التواقيع المطلوبة: '+plan.length),elem('small','المتبقي: '+remaining+' من '+plan.length,'muted'));
 for(const s of plan){const row=elem('div',null,'row');row.dataset.slot=s.slot;row.dataset.state=s.signed?'signed':'pending';row.append(elem('span',s.purpose),badge(s.signed?'تم التوقيع':'متبقي',s.signed?'complete':'pending'));box.append(row)}
 return box
}
function meetingSignaturePlan(r,me){
 if(me.role!=='teacher'||r.cleanDocument?.kind!=='meeting')return null;
 return (r.slots||[]).filter(s=>s.account===me.id&&s.role===me.role).map(s=>({slot:s.id,purpose:slotPurpose(r,s),signed:!!s.ink}));
}
const same=(a,b)=>a?.id===b?.id&&a?.school===b?.school&&a?.role===b?.role;
async function verify(ctx){if(!same(await ctx.api('me'),ctx.me))throw Object.assign(Error('تغير الحساب؛ أعد فتح المعاملة.'),{status:401})}
async function write(ctx,path,body){await verify(ctx);const out=await ctx.api(path,{method:'POST',body});await verify(ctx);return out}
function lock(btn,fn,ctx,err){return async()=>{if(btn.disabled)return;btn.disabled=true;try{await fn()}catch(e){if(e.name!=='AbortError')err?err(e.message):ctx.notice(e.message||'تعذر إتمام الإجراء','error')}finally{if(btn.isConnected)btn.disabled=false}}}
function action(txt,fn,ctx,primary=false,err){const b=button(txt,null,primary);b.onclick=lock(b,fn,ctx,err);return b}
function dirty(ctx,n){n.addEventListener('input',()=>ctx.setDirty?.(true));n.addEventListener('change',()=>ctx.setDirty?.(true));return n}
function fileControl(ctx,{limit=3,bytes=5*1024*1024,audio=false}={}){
 const root=elem('div',null,'clean-task-files'),menu=elem('div',null,'clean-task-filemenu'),list=elem('div',null,'clean-task-filelist'),files=[],audioTypes=['audio/mpeg','audio/wav','audio/mp4','audio/webm','audio/ogg'],allowed=['application/pdf','image/jpeg','image/png',...(audio?audioTypes:[])];
 const toggle=button('إضافة مرفق أو صورة أو تصوير',()=>{menu.hidden=!menu.hidden;toggle.setAttribute('aria-expanded',String(!menu.hidden))});toggle.setAttribute('aria-label','إضافة مرفق');toggle.classList.add('clean-task-add-file');toggle.setAttribute('aria-expanded','false');menu.hidden=true;
 function show(){list.replaceChildren();for(const [i,f] of files.entries()){const row=elem('div',null,'row');row.append(elem('span',f.name),button('معاينة',async()=>{try{if(f.type.startsWith('audio/'))openAudio(root,f,f.name);else await ctx.previewBytes(new Uint8Array(await f.arrayBuffer()),f.name,f.type)}catch(e){ctx.notice(e.message,'error')}}),button('حذف',()=>{files.splice(i,1);ctx.setDirty?.(true);show()}));list.append(row)}}
 for(const [title,accept,capture,multi] of [['صورة من الألبوم','image/jpeg,image/png',null,true],['التقاط صورة','image/jpeg,image/png','environment',false],['ملف PDF أو صورة','application/pdf,image/jpeg,image/png',null,true],...(audio?[['ملف صوتي',audioTypes.join(','),null,true]]:[])]){
  const x=input('file');x.accept=accept;x.multiple=multi;if(capture)x.setAttribute('capture',capture);x.hidden=true;
  x.addEventListener('change',()=>{const selected=[...x.files],all=[...files,...selected];x.value='';if(!selected.length)return;if(selected.some(f=>!f.size||!allowed.includes(f.type))||all.length>limit||all.reduce((n,f)=>n+f.size,0)>bytes){ctx.notice('المرفقات: صور JPEG أو PNG وPDF فقط (الحد '+limit+' ملفات و'+Math.floor(bytes/1024/1024)+' ميغابايت).','error');return}files.push(...selected);ctx.setDirty?.(true);show()});
  menu.append(button(title,()=>{menu.hidden=true;toggle.setAttribute('aria-expanded','false');x.click()}),x);
 }
 root.append(toggle,menu,list);
 return {root,files,async data(){return await Promise.all(files.map(async f=>{const a=new Uint8Array(await f.arrayBuffer());let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return{name:f.name,type:f.type,data:btoa(s)}}))}};
}
function openAudio(root,blob,title){const d=modal(root,title),u=URL.createObjectURL(blob),a=elem('audio');a.controls=true;a.src=u;d.append(a);d.addEventListener('close',()=>{a.pause();URL.revokeObjectURL(u)},{once:true});if(!root.isConnected){d.close();return}}
function signature(ctx,container,title='توقيعك',allowSaved=false){
 const c=elem('canvas');c.className='clean-task-ink';c.setAttribute('aria-label','مساحة '+title);c.width=900;c.height=300;
 const wrap=elem('section',null,'clean-task-signature'),frame=elem('div',null,'clean-task-ink-frame'),hint=elem('span','وقّع هنا','clean-task-ink-hint');hint.setAttribute('aria-hidden','true');frame.append(c,hint);wrap.append(elem('strong',title),frame);container.append(wrap);
 const pad=ctx.signature(c,{onChange:()=>{hint.hidden=!!pad.vector()?.strokes?.length;ctx.setDirty?.(true)}});c.addEventListener('pointerdown',()=>{hint.hidden=true});const clear=()=>{pad.clear();hint.hidden=false};const tools=elem('div',null,'manager-ink-actions');tools.append(button('مسح التوقيع',clear));if(allowSaved&&ctx.me.role==='manager'&&ctx.useSavedSignature)tools.append(action('استخدام توقيعي المحفوظ',()=>ctx.useSavedSignature(pad),ctx));wrap.append(tools);return {ink(){const ink=pad.vector();if(!ink?.strokes?.length||ink.legacy)throw Error('ارسم توقيعك الشخصي أولًا.');return ink},clear};
}
function approvalStampPicker(ctx,container){
 const root=elem('section',null,'clean-task-stamp'),thumb=elem('img'),hint=elem('small','اختر ختم المدرسة قبل الاعتماد','muted');let revision=undefined,bytes=null,busy=false;
 thumb.alt='معاينة ختم المدرسة المختار';thumb.hidden=true;thumb.style.cssText='max-width:110px;max-height:70px;object-fit:contain';const clear=button('إعادة اختيار الختم',()=>{revision=undefined;bytes=null;thumb.removeAttribute('src');thumb.hidden=true;clear.hidden=false;hint.textContent='لم يتم اختيار الختم بعد';root.dispatchEvent(new Event('input',{bubbles:true}));ctx.setDirty?.(true)});clear.hidden=false;
 const choose=button('استخدام ختم المدرسة المحفوظ',async()=>{if(busy)return;busy=true;choose.disabled=true;try{const data=await ctx.api('manager-identity',{term:false});if(!root.isConnected)return;if(!Number.isSafeInteger(data.revision)||data.revision<1||data.stamp?.type!=='image/png'||!data.stamp.data)throw Error('أضف ختم المدرسة من الإعدادات ← التوقيع وختم المدرسة، ثم أعد اختيار الختم.');bytes=Uint8Array.from(atob(data.stamp.data),c=>c.charCodeAt(0));revision=data.revision;thumb.src='data:image/png;base64,'+data.stamp.data;thumb.hidden=false;clear.hidden=false;hint.textContent='تم اختيار الختم لهذه المعاملة';root.dispatchEvent(new Event('input',{bubbles:true}));ctx.setDirty?.(true)}catch(e){ctx.notice(e.message,'error')}finally{busy=false;choose.disabled=false}});
 thumb.tabIndex=0;thumb.setAttribute('role','button');thumb.onclick=()=>{if(bytes)void ctx.previewBytes(bytes,'ختم المدرسة','image/png')};thumb.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();thumb.click()}};
 root.append(elem('strong','ختم المدرسة'),hint,choose,thumb,clear);container.append(root);
 return {revision(){if(!Number.isSafeInteger(revision))throw Error('اختر ختم المدرسة المحفوظ.');return revision}};
}
function taskFooter(root,...regions){
 const footer=elem('footer',null,'clean-task-footer'),actions=elem('div',null,'clean-task-footer-actions'),previews=elem('div',null,'clean-task-footer-previews');
 for(const region of regions.filter(Boolean)){for(const item of [...region.querySelectorAll('.clean-task-pdf,.clean-task-evidence,.clean-task-filelist')])previews.append(item);for(const item of [...region.children])if(item.matches('button.primary'))actions.append(item)}
 if(!previews.childElementCount)previews.hidden=true;if(!actions.childElementCount)actions.hidden=true;footer.append(actions,previews);if(!previews.hidden||!actions.hidden)root.append(footer);
}
function splitTask(root,right,left){const grid=elem('section',null,'clean-task-split');right.classList.add('clean-task-material','panel');left.classList.add('clean-task-sign-side','panel');grid.append(right,left);root.append(grid);taskFooter(root,right,left);return grid}
function previewCard(title,subtitle,fn){const tile=button('',fn);tile.classList.add('clean-task-evidence');const icon=elem('span','ملف','clean-task-thumb'),info=elem('span',null,'clean-task-preview-label');info.append(elem('strong',title),elem('small',subtitle||'اضغط لفتح الملف كاملًا'));tile.append(icon,info);return tile}
function preview(ctx,r){const tile=button('',()=>ctx.pdf(pdfPath(r),taskTitle(r)));tile.classList.add('clean-task-pdf');const thumb=elem('span','PDF','clean-task-thumb');const info=elem('span',null,'clean-task-preview-label');info.append(elem('strong',r.cleanDocument?.kind==='weekly'?'معاينة السجل التراكمي':r.accountability?'معاينة المساءلة':'معاينة المستند'),elem('small','اضغط لفتح المستند كاملًا'));tile.append(thumb,info);tile.verified=new Promise(resolve=>{tile.onclick=async()=>{try{if(await ctx.pdf(pdfPath(r),taskTitle(r))===true){tile.dataset.actualPdf='true';resolve(true)}}catch(e){ctx.notice(e.message,'error')}};if(!r.cancelled&&ctx.thumbnail)void ctx.thumbnail(pdfPath(r),{record:r.id,version:r.version}).then(canvas=>{if(tile.isConnected&&canvas instanceof HTMLCanvasElement){thumb.replaceChildren(canvas);tile.dataset.actualPdf='true';resolve(true)}}).catch(()=>{})});return tile}
function modal(root,title){const d=elem('dialog',null,'clean-task-dialog');const close=button('رجوع',()=>d.close());d.append(heading(title),close);root.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d}
async function formalCancel(root,ctx,r,onDone){
 if(ctx.me.role!=='manager'||!(formalAbsence(r)||formalWaiting(r)))return;
 const waiting=formalWaiting(r),d=modal(root,waiting?'الإلغاء الرسمي لمستند الانتظار':'الإلغاء الرسمي للمساءلة'),info=elem('p','جارٍ التحقق من الأصل الرسمي…','muted');d.append(info);const common={expectedAccount:ctx.me.id,record:r.id,version:r.version},path=waiting?'staff-ledger/formal-cancel-waiting':'staff-ledger/formal-cancel-absence';
 try{const plan=await write(ctx,path,{...common,checkOnly:true});if(plan.existing&&plan.formalCancellation){info.textContent='سبق إلغاء المستند رسميًا؛ الأصل محفوظ.';d.append(button('معاينة قرار الإلغاء',()=>ctx.pdf('records/'+enc(plan.formalCancellation.id)+'/pdf?version='+enc(plan.formalCancellation.version),'قرار الإلغاء الرسمي')));return}if(!plan.allowed||plan.original!==r.id||plan.originalVersion!==r.version||!plan.preservesFact||!plan.preservesWaiting||!plan.preservesOriginal||(waiting&&plan.documentOnly!==true))throw Error('تعذر التحقق من أثر الإلغاء الرسمي.');info.textContent=waiting?'إلغاء مستند التوقيع فقط؛ التكليف الأصلي والانتظار الفعلي محفوظان. يصدر قرار مستقل موقع من المدير.':'تحفظ واقعة الغياب والانتظار والنسخة الرسمية السابقة؛ يصدر قرار إلغاء منفصل موقع من المدير.';const reason=dirty(ctx,area(500,'سبب الإلغاء الرسمي')),right=elem('div',null,'clean-task-material'),left=elem('section',null,'clean-task-form');right.append(label('سبب الإلغاء الرسمي',reason),preview(ctx,r));const pad=signature(ctx,left,'توقيع المدير على قرار الإلغاء',true),stamp=plan.approvalStampRequired?approvalStampPicker(ctx,left):null;left.append(action('تأكيد الإلغاء الرسمي وحفظ القرار',async()=>{if(!reason.value.trim())throw Error('اكتب سبب الإلغاء الرسمي.');const result=await write(ctx,path,{...common,reason:reason.value.trim(),confirmed:true,ink:pad.ink(),...(stamp?{stampRevision:stamp.revision()}:{})});if(result.original!==r.id||!result.record?.id||!result.record.approval)throw Error('لم يتأكد إصدار قرار الإلغاء.');ctx.setDirty?.(false);d.close();ctx.notice('تم إصدار قرار الإلغاء الرسمي؛ الأصل والوقائع محفوظة.','success');ctx.task(result.record.id)},ctx,true,e=>info.textContent=e));splitTask(d,right,left)}catch(e){info.textContent=e.message}
}
async function reissueWaitingDocument(root,ctx,r){
 if(ctx.me.role!=='manager'||!/^waiting-[a-f0-9]{64}$/.test(r.id)||!cancelledOfficial(r))return;
 const d=modal(root,'إصدار مستند توقيع انتظار بديل'),info=elem('p','جارٍ مطابقة التكليف والمستند السابق…','muted'),path='staff-ledger/reissue-waiting-document',common={expectedAccount:ctx.me.id,record:r.id,version:r.version};d.append(info);
 try{const p=await write(ctx,path,{...common,checkOnly:true});if(!p.allowed||p.original!==r.id||p.originalVersion!==r.version||p.sameAssignment!==true||p.preservesFact!==true||p.preservesOriginal!==true)throw Error('تعذر التحقق من مستند الانتظار البديل.');info.textContent='يصدر طلب توقيع جديد للمعلم نفسه على الحصة نفسها. التكليف والنسخة الملغاة محفوظان، ولا يلزم اعتماد المدير بعد توقيع المعلم.';d.append(action('إصدار الطلب الجديد وإرساله',async()=>{const result=await write(ctx,path,{...common,confirmed:true});if(result.original!==r.id||!result.record?.id)throw Error('لم يتأكد إصدار المستند البديل.');d.close();ctx.notice('تم إرسال مستند الانتظار البديل للتوقيع.','success');ctx.task(result.record.id)},ctx,true,e=>info.textContent=e))}catch(e){info.textContent=e.message}
}
async function cancellation(root,ctx,r,onDone){
 if(ctx.me.role!=='manager'||(approved(r)&&!special(r)&&!r.paperAttendance&&!/^paper-attendance-/.test(r.id))||r.cancelled)return;
 const reason='إلغاء المعاملة بطلب مدير المدرسة';const body={expectedAccount:ctx.me.id,version:r.version,reason};
 const d=modal(root,'حذف المعاملة');const info=elem('p','جارٍ التحقق من الارتباطات…');d.append(info);let path=base(r)+'/cancel',allowed=false;
 try{
  if(r.paperAttendance||/^paper-attendance-[a-f0-9]{64}$/.test(r.id)){path='clean-hodoor/'+enc(r.id)+'/modify';body.action='cancel';info.textContent='إلغاء سجل تعطل حضوري فقط، مع حفظ التوقيعات وملف PDF الرسمي السابق إن صدر.';}else if(special(r)){path='clean-documents/'+enc(r.id)+'/modify';body.action='cancel';info.textContent=approved(r)?'سيُلغى المستند رسميًا مع حفظ PDF الأصل والتواقيع في الأرشيف.':'إلغاء المستند وإيقاف طلبات التوقيع مع حفظ أصل المعاملة.';}else if(/^absence-[a-f0-9]{64}$/.test(r.id)&&r.accountability){path='staff-ledger/withdraw-absence';body.record=r.id;let plan;
   try{plan=await write(ctx,path,{...body,checkOnly:true})}catch(e){if(e.status!==409||!/انتظار معتمد|الحضور|متابعة للحصة|مراسلة مرتبطة|تم تسليم متابعة|تغير الجدول|تعارض انتظار سابق|حساب المعلم الأصلي/.test(e.message))throw e;plan=await write(ctx,path,{...body,checkOnly:true,accountabilityOnly:true})}
   if(typeof plan.requiresFormal!=='boolean')throw Error('تعذر التحقق من حالة المساءلة');body.formal=plan.requiresFormal;if(plan.accountabilityOnly)body.accountabilityOnly=true;
   info.textContent=body.accountabilityOnly?'إلغاء المساءلة وحدها مع حفظ الغياب والانتظار المكتمل والتواقيع السابقة.':'إلغاء واقعة الغياب والمهام غير المكتملة المرتبطة بها، مع حفظ أثر الإلغاء والتواقيع الأصلية.';
  }else{
   if(/^waiting-/.test(r.id)||r.waitingDuty||r.paperAttendance)throw Error('هذا السجل مرتبط بواقعة؛ ألغِ الواقعة من مكانها الرسمي.');
   info.textContent='ستُلغى هذه المعاملة وتُوقف طلبات توقيعها فقط. السجلات الأخرى والتواقيع السابقة محفوظة.';
  }
  allowed=true
 }catch(e){info.textContent=e.message||'تعذر التحقق من الحذف.'}
 if(allowed&&d.open)d.append(action('تأكيد الحذف',async()=>{const output=await write(ctx,path,body),record=output.record||output;if(record.id!==r.id||!record.cancelled)throw Error('تعذر تأكيد الإلغاء');d.close();ctx.setDirty?.(false);ctx.notice('تم إلغاء المعاملة فقط؛ الأصل محفوظ.','success');onDone()},ctx,true,e=>info.textContent=e))
}
function menu(root,ctx,r,refresh){const box=elem('details',null,'clean-task-menu');const trigger=elem('summary','⋮');trigger.setAttribute('aria-label','خيارات المعاملة');box.append(trigger);const pop=elem('div',null,'clean-task-popup');positionPopup(box,trigger,pop);pop.append(button('فتح السجل',()=>ctx.task(r.id)));if(!r.cancelled&&Number.isInteger(r.version))pop.append(button('معاينة الملف',()=>ctx.pdf(pdfPath(r),taskTitle(r))));if(ctx.me.role==='manager'&&!r.cancelled){
 if(formalAbsence(r)||formalWaiting(r))pop.append(button(formalWaiting(r)?'إلغاء مستند الانتظار رسميًا':'إلغاء المساءلة رسميًا',()=>{box.open=false;void formalCancel(root,ctx,r,refresh)}));
 if(cancelledOfficial(r)){const ref=cancelledOfficial(r);pop.append(button('معاينة قرار الإلغاء',()=>ctx.pdf('records/'+enc(ref.id)+'/pdf?version='+enc(ref.version),'قرار الإلغاء الرسمي')));if(/^waiting-[a-f0-9]{64}$/.test(r.id)&&(r.canReissueWaitingDocument===true||r.canReissueWaitingDocument===undefined&&r.waitingDuty?.completion==='cover-signature-v1'))pop.append(button('إصدار مستند انتظار بديل',()=>{box.open=false;void reissueWaitingDocument(root,ctx,r)}));box.append(pop);return box;}
 if(r.cleanDocument?.kind==='weekly-footer'){if(r.cleanDocument.fields?.teacher)pop.append(button('إنشاء سجل تراكمي جديد',()=>ctx.navigate('weekly',{teacher:r.cleanDocument.fields.teacher})));if(!r.cancelled)pop.append(button('إلغاء المستند',()=>{box.open=false;void cancellation(root,ctx,r,refresh)}));box.append(pop);return box;}
 const cleanRoute=r.paperAttendance||/^paper-attendance-[a-f0-9]{64}$/.test(r.id)?'hodoor':{meeting:'meeting',letter:'blank-letter',assignment:'assignment-letter',weekly:'weekly'}[r.cleanDocument?.kind];const edit=button('تعديل وإعادة التوقيع',()=>ctx.navigate(cleanRoute||'record-edit',cleanRoute?{id:r.id,edit:true}:{id:r.id}));edit.hidden=!cleanRoute;pop.append(edit);let checked=!!cleanRoute;box.addEventListener('toggle',()=>{if(box.open&&!checked){checked=true;void ctx.api(base(r)+'/reissue').then(x=>{if(box.isConnected&&x.id===r.id&&x.version===r.version)edit.hidden=false}).catch(()=>{})}});
 const canDelete=special(r)||r.paperAttendance||/^paper-attendance-[a-f0-9]{64}$/.test(r.id)||r.canDeleteRecord===true||r.canWithdrawAbsence===true||(r.canDeleteRecord===undefined&&!approved(r)&&!r.cancelled&&((/^absence-[a-f0-9]{64}$/.test(r.id)&&r.accountability)||(!r.student&&!r.accountability&&!r.paperAttendance&&!r.appreciation&&!/^(absence|waiting|paper-attendance|appreciation)-/.test(r.id))));
 if(canDelete)pop.append(button('حذف المعاملة',()=>{box.open=false;void cancellation(root,ctx,r,refresh)}));
 if(r.waitingDuty?.date)pop.append(button('فتح واقعة الغياب المرتبطة',()=>ctx.navigate('absence-day',{date:r.waitingDuty.date})));else if(/^waiting-/.test(r.id)&&validDate(taskDate(r)))pop.append(button('عرض غياب اليوم',()=>ctx.navigate('absence-day',{date:taskDate(r)})));if(approved(r))pop.append(elem('small','النسخة الرسمية محفوظة','muted'));
 }box.append(pop);return box}
function routeNotice(ctx,item){
 if(item.kind==='authority-acting'||item.kind==='authority-responsibility'){
  if(ctx.me.role!=='teacher'||item.current===false)return ctx.notice('انتهت صلاحية هذا التكليف.','info');
  return ctx.navigate(item.kind==='authority-acting'?'authority-choose':'authority-workspace',item.kind==='authority-acting'?{}:{authorityMode:'responsibility'});
 }
 const p={date:validDate(item.date)?item.date:undefined,grade:item.grade,section:item.section,period:item.period,noticeId:item.kind.startsWith('period-followup-')?item.noticeId||item.id:undefined,student:item.student};
 if(['signature-request','signature-approval'].includes(item.kind)&&validId(item.id))return ctx.task(item.id,{slot:item.slot,notificationId:item.state==='new'?item.notificationId:undefined});
 if(['message','message-review'].includes(item.kind))return ctx.navigate('messages',{id:item.id});if(ctx.me.role==='parent')return ctx.navigate('parent-records',p);
 if(item.kind==='period-missing-submission')return ctx.navigate(ctx.me.role==='teacher'?'class-followup':'student-attendance',p);
 if(item.kind==='period-followup-reply'&&ctx.me.role==='teacher')return ctx.navigate('class-followup',p);
 if(item.kind.startsWith('period-followup-')||item.kind==='daily-absence-outgoing'||item.kind==='absence-review')return ctx.navigate('student-review',p);
 if(item.kind==='attendance-review')return ctx.navigate('student-attendance',p);
 return ctx.notice('الإشعار محفوظ؛ افتح السجل المختص من القائمة.','info');
}
// One task projection for both the dashboard counts and the lists they open.
function groupTasks(data,rows,workflow=[]){
 const groups={mine:[],outgoing:[],completed:[]};
 for(const r of rows){if(r.cancelled)continue;const group=r.group||(r.approved||r.approval?'completed':r.next||r.canApprove?'mine':'outgoing');if(Object.hasOwn(groups,group))groups[group].push(r);}
 for(const w of workflow.filter(x=>['parent-notified','parent-absence-pending'].includes(x.status)))groups.outgoing.push({id:w.id,noticeId:w.id,kind:w.status==='parent-absence-pending'?'daily-absence-outgoing':'period-followup-outgoing',date:w.date||today(),period:w.period,student:w.student,studentName:w.studentName,grade:w.grade,section:w.section,requiresSignature:w.requiresSignature===true,state:'pending',_notice:true});
 for(const i of data.items.filter(x=>!['signature-request','signature-approval'].includes(x.kind)&&x.actionRequired))groups[i.state==='completed'?'completed':'mine'].push({...i,_notice:true});
 return groups;
}
async function loadTaskData(ctx,isBell=false){
 await verify(ctx);
 const [data,rawRows,teacherTasks,workflowData]=await Promise.all([ctx.api('notification-timeline'),isBell?Promise.resolve([]):ctx.api(ctx.me.role==='manager'?'records?taskView=1&summary=1':'records'),!isBell&&ctx.me.role==='teacher'?ctx.api('teacher-tasks'):Promise.resolve(null),!isBell&&ctx.me.role==='manager'?ctx.api('attendance/period-workflow/pending').catch(e=>{if(e.status===404)return {items:[]};throw e;}):Promise.resolve({items:[]})]);
 const workflow=workflowData?.items||[],projections=new Map((teacherTasks?.items||[]).filter(x=>x.kind==='record').map(x=>[x.record,x]));
 const summary=ctx.me.role==='manager'&&!Array.isArray(rawRows)?rawRows?.summary:null,sourceRows=Array.isArray(rawRows)?rawRows:rawRows?.records;
 const rs=Array.isArray(sourceRows)?sourceRows.filter(r=>ctx.me.role!=='teacher'||projections.has(r.id)).map(r=>{const t=projections.get(r.id);return t?{...r,...t,id:r.id,group:t.state==='pending'?'mine':t.state==='completed'?'completed':'outgoing'}:r}):sourceRows;
 await verify(ctx);if(!Array.isArray(data?.items)||!Array.isArray(rs))throw Error('تعذر تحميل القائمة');
 return {data,rs,workflow,summary};
}
const arabicCount=n=>new Intl.NumberFormat('ar-SA',{useGrouping:false}).format(n);
function outgoingMetrics(gg,summary){
 const parentWork=gg.outgoing.filter(r=>r._notice&&['period-followup-outgoing','daily-absence-outgoing'].includes(r.kind)),parentReplies=parentWork.filter(r=>!r.requiresSignature).length,parentSignatureRequests=parentWork.filter(r=>r.requiresSignature).length;
 const recordCount=gg.outgoing.filter(r=>!r._notice).length,valid=summary&&summary.outgoingTransactions===recordCount&&summary.pendingParentSignatureRequests===parentSignatureRequests&&['pendingSignatures','pendingPeople','pendingTeachers','pendingParents','pendingOther'].every(k=>Number.isSafeInteger(summary[k])&&summary[k]>=0)&&summary.pendingPeople===summary.pendingTeachers+summary.pendingParents+summary.pendingOther&&summary.pendingPeople<=summary.pendingSignatures;
 return valid?{...summary,transactions:gg.outgoing.length,parentReplies}:null;
}
export function outgoingCountLabel(m,{includeTransactions=false}={}){if(!m)return null;return [includeTransactions?'المعاملات: '+arabicCount(m.transactions):'معاملات', 'التواقيع: '+arabicCount(m.pendingSignatures),'الأشخاص: '+arabicCount(m.pendingPeople),...(m.parentReplies?['إفادات أولياء الأمور: '+arabicCount(m.parentReplies)]:[])].join(' · ');}
function teacherWaiting(r){return r?.teacherTaskStage||{label:'لا إجراء مطلوب منك الآن',noAction:'لا إجراء مطلوب منك الآن'};}
export function teacherWaitingGroup(){return 'بانتظار اعتماد المدير';}
export async function taskCounts(ctx){const {data,rs,workflow,summary}=await loadTaskData(ctx),groups=groupTasks(data,rs,workflow),counts=Object.fromEntries(Object.entries(groups).map(([key,rows])=>[key,rows.length]));return ctx.me.role==='manager'?{...counts,outgoingMetrics:outgoingMetrics(groups,summary)}:ctx.me.role==='teacher'?{...counts,teacherOutgoingLabel:teacherWaitingGroup(groups.outgoing)}:counts;}
function listView(root,ctx,route){
 if(ctx.me.role==='supervisor'){root.append(heading(route.name==='notifications'?'الإشعارات':'مهامي'),elem('p','بوابة المشرف مخصصة للاطلاع، ولا توجد فيها مهام تنفيذية حاليًا.','muted'),button('السجلات المصرح بها',()=>ctx.navigate('supervisor-records')));return}
 let active=true,busy=false,selected=route.params?.group||'mine',nextTimer,fp='',last;
 const header=heading(route.name==='notifications'?'الإشعارات':'مهامي'),count=elem('p','','muted'),tabs=elem('div',null,'clean-task-tabs'),list=elem('div',null,'clean-task-list');
 root.append(header,count,tabs,list);header.append(button('تحديث',()=>load(true)));
 const groupNames={mine:ctx.me.role==='manager'?'تنتظرني':ctx.me.role==='teacher'?'تحتاج إجراءك':'تحتاج توقيعك',outgoing:ctx.me.role==='teacher'?'بانتظار اعتماد المدير':'بانتظار الآخرين',completed:'مكتملة'};
 const isBell=route.name==='notifications';
 const teacherPersonal=ctx.me.role==='teacher'&&!isBell;if(teacherPersonal){header.classList.add('clean-teacher-task-heading');count.classList.add('clean-teacher-task-count');tabs.classList.add('clean-teacher-task-tabs');list.classList.add('clean-teacher-task-list');}
 function openItem(item){return action('فتح المعاملة',async()=>{if(!['signature-request','signature-approval'].includes(item.kind)&&item.state==='new'&&item.notificationId)try{await ctx.api('notification-opened',{method:'POST',body:{account:ctx.me.id,notificationId:item.notificationId}})}catch{}routeNotice(ctx,item)},ctx)}
 function notificationCard(i){const card=elem('article',null,'card clean-task-card');card.dataset.notificationState=i.state||'new';if(['signature-request','signature-approval'].includes(i.kind))card.dataset.recordId=i.id;const title=i.documentTitle||(['period-followup-outgoing','daily-absence-outgoing'].includes(i.kind)&&i.studentName?(i.kind==='daily-absence-outgoing'?'غياب الطالب — ':'متابعة الطالب — ')+i.studentName:null)||notifLabels[i.kind]||'إشعار مدرسي';const k=i.state==='completed'?'complete':i.state==='new'?'new':'pending';const open=openItem(i);open.classList.add('clean-task-open');open.textContent=title;card.addEventListener('click',e=>{if(!e.target.closest('button,details,a'))open.click()});card.append(open,badge(k==='complete'?'مكتمل':k==='new'?'جديد':'بانتظار الإجراء',k));if(ctx.me.role==='teacher')card.append(intentRow(i,i.documentPurpose||(['period-missing-submission','period-followup-reply'].includes(i.kind)?'متابعة':'')|| (i.kind==='signature-request'?'توقيع المستند':''),{active:k!=='complete'}));else if(i.documentPurpose)card.append(elem('strong',i.documentPurpose.startsWith('توقيع')?i.documentPurpose:'توقيع '+i.documentPurpose,'clean-task-purpose'));if(teacherPersonal){const details=[dateLabel(i.documentDate||i.date),dutyText(i)||(['period-followup-outgoing','daily-absence-outgoing'].includes(i.kind)?(i.requiresSignature?'بانتظار إفادة ولي الأمر وتوقيعه':'بانتظار إفادة ولي الأمر')+(i.period?' · الحصة '+i.period:'')+' · الصف '+i.grade+' / '+i.section:'')].filter(Boolean);if(details.length)card.append(elem('small',details.join(' · '),'muted'));}else{if(i.documentDate||i.date)card.append(elem('small',dateLabel(i.documentDate||i.date),'muted'));if(dutyText(i))card.append(elem('small',dutyText(i)));else if(['period-followup-outgoing','daily-absence-outgoing'].includes(i.kind))card.append(elem('small',(i.requiresSignature?'بانتظار إفادة ولي الأمر وتوقيعه':'بانتظار إفادة ولي الأمر')+(i.period?' · الحصة '+i.period:'')+' · الصف '+i.grade+' / '+i.section,'muted'));}return card}
 function taskCard(r){const card=elem('article',null,'card clean-task-card');card.dataset.recordId=r.id;card.dataset.taskGroup=r.group||'';const open=button(taskTitle(r),()=>r.personalCompleted?(async()=>{try{const current=await ctx.api('records/'+enc(r.id));await verify(ctx);await ctx.pdf(pdfPath(current),approved(current)?taskTitle(current):'معاينة النسخة الحالية — '+taskTitle(current))}catch(e){ctx.notice(e.message||'تعذر فتح المستند','error')}})():((approved(r)||r.group==='completed')&&Number.isInteger(r.version)?ctx.pdf(pdfPath({...r,approved:true}),taskTitle(r)):ctx.task(r.id)));open.classList.add('clean-task-open');card.addEventListener('click',e=>{if(!e.target.closest('button,details,a'))open.click()});card.append(open,badge(cancelledOfficial(r)?'ملغاة رسميًا':r.personalCompleted?'تم المطلوب منك':approved(r)||r.group==='completed'?'مكتمل':ctx.me.role==='teacher'&&r.group==='outgoing'?teacherWaiting(r).label:r.group==='mine'||r.next||r.canApprove?teacherPersonal?'تحتاج إجراءك':'تنتظرني':'بانتظار الآخرين',approved(r)||r.group==='completed'?'complete':'pending'));
 if(ctx.me.role==='teacher')card.append(intentRow(r,r.documentPurpose||r.signaturePlan?.find(s=>!s.signed)?.purpose||'توقيع المستند',{active:r.group==='mine'}));const detail=[dateLabel(taskDate(r)),dutyText(r),r.recordNumber?'المعاملة '+r.recordNumber:'',r.group==='outgoing'&&r.nextLabel?'بانتظار: '+r.nextLabel:r.participants?.length===1?r.participants[0].name:r.nextLabel||''].filter(Boolean);if(detail.length)card.append(elem('small',detail.join(' · '),'muted clean-teacher-task-detail'));if(ctx.me.role==='manager'&&r.group==='outgoing'&&Number.isSafeInteger(r.pendingSignatures)&&Number.isSafeInteger(r.pendingPeople)){card.append(elem('p','التواقيع المتبقية: '+arabicCount(r.pendingSignatures)+' · الأشخاص: '+arabicCount(r.pendingPeople),'clean-task-pending-counts'));}else if(r.participantCount&&!teacherPersonal)card.append(elem('p',r.signed+' من '+r.participantCount+' توقيع'));if(ctx.me.role==='teacher'){if(r.group==='outgoing'&&!teacherPersonal)card.append(elem('small',teacherWaiting(r).noAction||'لا إجراء مطلوب منك الآن','muted'));const progress=meetingSignatureProgress(r.signaturePlan);if(progress)card.append(progress);}
 if(ctx.me.role==='manager'&&r.group==='outgoing'){if(r.canRemind)card.append(action('تذكير',async()=>{const result=await write(ctx,/^(absence|waiting)-/.test(r.id)?'staff-ledger/remind':'task-remind',{expectedAccount:ctx.me.id,record:r.id,version:r.version,slot:r.nextSlot});if(!result.queued)throw Error('لم يتأكد تسجيل التذكير');ctx.notice(result.duplicate?'سبق تسجيل تذكير حديث':'تم تسجيل التذكير في البوابة','success')},ctx));if(r.canSignInPerson)card.append(button('توقيع حضوري',()=>ctx.task(r.id,{inPerson:true})));}
 if(ctx.me.role==='manager')card.append(menu(root,ctx,r,()=>load(true)));return card}
 function outgoingCategory(r){if(['period-followup-outgoing','daily-absence-outgoing'].includes(r.kind))return 'بانتظار أولياء الأمور';if(/^absence-/.test(r.id)||r.accountability)return 'مساءلات الغياب';if(/^waiting-/.test(r.id)||r.waitingDuty||r.waitingReissue)return 'حصص الانتظار';const kind=r.cleanDocument?.kind;if(kind==='meeting')return 'الاجتماعات والتكليفات';if(kind==='letter'||kind==='assignment')return 'الخطابات';if(kind==='weekly'||kind==='weekly-footer')return 'متابعة الأعمال التحريرية';if(/^paper-attendance-/.test(r.id))return 'تعطل حضوري';return r.nextRole==='parent'?'بانتظار أولياء الأمور':'معاملات أخرى';}
 function outgoingList(rows){const categories=new Map();for(const r of [...rows].sort((a,b)=>String(taskDate(b)||'').localeCompare(String(taskDate(a)||'')))){const key=outgoingCategory(r);if(!categories.has(key))categories.set(key,[]);categories.get(key).push(r);}const order=['مساءلات الغياب','حصص الانتظار','الاجتماعات والتكليفات','متابعة الأعمال التحريرية','الخطابات','تعطل حضوري','بانتظار أولياء الأمور','معاملات أخرى'];return order.flatMap(key=>{const rows=categories.get(key);if(!rows?.length)return [];const sec=elem('section',null,'clean-task-category');sec.append(elem('h3',key+' · '+rows.length));for(const r of rows)sec.append(r._notice?notificationCard(r):taskCard(r));return [sec];});}
 function render(data,rs,workflow=[],summary=null){if(!active||!root.isConnected)return;count.textContent=(data.unfinishedCount??data.items.filter(x=>x.state!=='completed').length)+' غير منجز';last={data,rs,workflow,summary};
  if(isBell){tabs.hidden=true;list.replaceChildren(...data.items.map(notificationCard));if(!list.childElementCount)list.append(elem('p','لا توجد إشعارات.','muted'));return}
  const gg=groupTasks(data,rs,workflow),metrics=ctx.me.role==='manager'?outgoingMetrics(gg,summary):null;
  count.textContent=ctx.me.role==='teacher'&&selected==='outgoing'?'لا إجراء مطلوب منك الآن':ctx.me.role==='manager'&&selected==='outgoing'?(outgoingCountLabel(metrics,{includeTransactions:true})||'المعاملات: '+arabicCount(gg.outgoing.length)+' · تعذر تحديث عدد التواقيع والأشخاص'):gg.mine.length+' تحتاج إجراءك';
  tabs.replaceChildren();for(const [g,name] of Object.entries(groupNames)){const b=button('',()=>{selected=g;render(data,rs,workflow,summary)});b.setAttribute('aria-pressed',String(selected===g));b.append(elem('strong',gg[g].length),elem('span',ctx.me.role==='teacher'&&g==='outgoing'?teacherWaitingGroup(gg.outgoing):name));tabs.append(b)}const rows=gg[selected]||gg.mine;list.replaceChildren(...(ctx.me.role==='manager'&&selected==='outgoing'?outgoingList(rows):rows.map(r=>r._notice?notificationCard(r):taskCard(r))));if(!list.childElementCount)list.append(elem('p','لا توجد معاملات في هذه القائمة.','muted'));
 }
 async function load(force=false){if(!active||busy||document.hidden||!navigator.onLine||(!force&&root.querySelector('details[open],dialog[open]')))return;busy=true;try{const {data,rs,workflow,summary}=await loadTaskData(ctx,isBell);const next=JSON.stringify([data,rs,workflow,summary]);if(next!==fp||force||!last){fp=next;render(data,rs,workflow,summary)}}catch(e){if(e.name!=='AbortError'&&force)ctx.notice(e.message||'تعذر تحديث القائمة','error')}finally{busy=false}}
 const synced=()=>void load(false);document.addEventListener('hani-clean-sync',synced);void load(true);nextTimer=setInterval(synced,10000);return()=>{active=false;clearInterval(nextTimer);document.removeEventListener('hani-clean-sync',synced)}
}
async function recordView(root,ctx,route){
 const id=route.params?.id||route.params?.record;if(!validId(id))throw Error('مرجع المعاملة غير صحيح.');
 let current=await ctx.api('records/'+enc(id));await verify(ctx);if(current.id!==id)throw Error('المعاملة غير مطابقة.');if(route.params?.notificationId)void ctx.api('notification-opened',{method:'POST',body:{account:ctx.me.id,notificationId:route.params.notificationId}}).catch(()=>{});
 let requestedSlot=route.params?.slot,active=true,dirtyForm=false,witness=null,autoWitness=[true,'true','1'].includes(route.params?.inPerson),polling=false,autoFormal=[true,'true','1'].includes(route.params?.formalCancel),autoWaitingReissue=[true,'true','1'].includes(route.params?.waitingReissue),paperPresent=[true,'true','1'].includes(route.params?.paperInPerson);
 const markDraft=e=>{if(e.type!=='pointerdown'||e.target.tagName==='CANVAS')dirtyForm=true};root.addEventListener('input',markDraft);root.addEventListener('change',markDraft);root.addEventListener('pointerdown',markDraft);
 const errors=elem('p',null,'clean-task-error');errors.setAttribute('role','alert');
 const err=m=>{errors.textContent=m;ctx.notice(m,'error')};
 const refresh=()=>ctx.navigate('task',{id});
 async function completed(result,remoteSlot=null){
  if(!result||result.id!==id)throw Error('تعذر تأكيد الحفظ');
  const teacherSubmission=!!remoteSlot&&ctx.me.role==='teacher';
  if(teacherSubmission){const signed=result.slots?.find(s=>s.id===remoteSlot.id&&s.account===ctx.me.id&&s.role==='teacher');if(!signed?.ink||signed.signedBy!==ctx.me.id)throw Error('تعذر تأكيد توقيع المعلم.')}
  if(!active||!root.isConnected)return;
  ctx.setDirty?.(false);dirtyForm=false;ctx.notice(approved(result)?'تم التوقيع والحفظ — مكتمل':'تم حفظ الإجراء وإرساله','success');
  if(teacherSubmission){
   // Ordinary records return directly to a freshly loaded actionable task list.
   // Only the typed two-stage attendance flow keeps its immediate departure stage.
   const next=ownSlot(result,ctx.me);
   if(!(result.paperAttendance&&remoteSlot.id==='arrival'&&next?.id==='departure')){ctx.navigate('tasks',{group:'mine'});return}
   requestedSlot=undefined;
  }
  render(result);
 }
 const signable=(r,s,pv,right)=>{const form=elem('div',null,'panel clean-task-form');const a=r.accountability,pa=r.paperAttendance;const needsReply=!!a&&s.role==='teacher',needsTime=!!pa&&['arrival','departure'].includes(s.id);
  const fields=right||form;const progress=meetingSignatureProgress(meetingSignaturePlan(r,ctx.me));if(progress)fields.append(progress);const purpose=elem('strong',r.accountability&&s.role==='teacher'?'إفادة المعلم':slotPurpose(r,s),'clean-task-purpose');if(ctx.me.role==='teacher')fields.append(intentRow(r,slotPurpose(r,s)));else fields.append(purpose);let reply,files,time;if(needsTime){time=dirty(ctx,input('time'));fields.append(label('وقت '+(s.id==='arrival'?'الحضور':'الانصراف'),time))}
  if(needsReply){reply=dirty(ctx,area(2000,'اكتب إفادتك هنا'));files=fileControl(ctx);fields.append(label('الإفادة (اختياري)',reply),files.root)}
  const pad=signature(ctx,form,r.accountability&&s.role==='teacher'?'توقيع المعلم':slotPurpose(r,s),s.role==='manager'&&s.account===ctx.me.id),stamp=r.approvalStampRequired&&s.role==='manager'&&(pa||r.cleanDocument?.kind==='weekly-footer'||r.cleanDocument?.completion==='manager-approval')?approvalStampPicker(ctx,form):null;
  form.append(action(needsTime?(s.id==='arrival'?'حفظ توقيع الحضور':'حفظ توقيع الانصراف وإرسال للمدير'):(pa&&s.role==='manager'?'توقيع واعتماد سجل الحضور':special(r)&&r.cleanDocument.kind==='weekly'&&s.role==='manager'?'توقيع واعتماد المتابعة':'حفظ التوقيع وإرسال'),async()=>{
    if(pv.dataset.actualPdf!=='true')throw Error('افتح معاينة المستند الفعلي أولًا.');const b={version:r.version,slot:s.id,ink:pad.ink(),method:'remote',size:1};if(needsReply){b.reply=reply.value.trim();b.replyAttachments=await files.data()}if(needsTime){if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time.value))throw Error('حدد الوقت الفعلي أولًا.');b.attendanceTime=time.value}
    const stampRevision=stamp?stamp.revision():null;if(stamp&&(r.cleanDocument||r.accountability))b.stampRevision=stampRevision;let res=await write(ctx,base(r)+'/sign',b);if(pa&&s.role==='manager'&&!approved(res)&&!missing(res).length){try{res=await write(ctx,base(r)+'/approve',{version:res.version,...(stamp?{stampRevision}:{})})}catch(e){ctx.setDirty?.(false);render(res);err('تم حفظ التوقيع؛ تعذر اعتماد السجل، يمكنك إعادة محاولة الاعتماد.');return}}
    await completed(res,s)
  },ctx,true,err));return form
 };
 async function closeWitness(){if(witness){const x=witness;witness=null;if(x.challenge)try{await write(ctx,x.closePath,{challenge:x.challenge})}catch{}x.dialog.close();dirtyForm=false;ctx.setDirty?.(false)}}
 async function openWitness(r,s,person){
  if(ctx.me.role!=='manager'||!eligible(r).some(x=>x.id===s.id&&x.role==='teacher'))return;
  if(witness)return;
  const d=modal(root,'توقيع حضوري — '+person);d.classList.add('clean-task-witness');const close=d.querySelector('button');close.onclick=()=>void closeWitness();d.addEventListener('cancel',e=>{e.preventDefault();void closeWitness()});
  const info=elem('p','جارٍ مطابقة المعلم والمستند…','muted');d.append(info);
  const qpath='in-person/records/'+enc(id)+'/witness?version='+r.version+(special(r)?'&slot='+enc(s.id):''),closePath='in-person/records/'+enc(id)+'/witness/close?version='+r.version+(special(r)?'&slot='+enc(s.id):'');
  const state={dialog:d,closePath,challenge:null};witness=state;
  try{
   const x=await ctx.api(qpath);await verify(ctx);if(witness!==state||!active)return;
   if(!x.ready||x.version!==r.version||x.slot!==s.id||x.teacher!==s.account||!/^[a-f0-9]{64}$/.test(x.challenge))throw Error('تعذر مطابقة المعلم المطلوب.');
   state.challenge=x.challenge;info.textContent=taskTitle(r)+' · '+dateLabel(taskDate(r));const pv=preview(ctx,r),material=elem('div',null,'clean-task-material');material.append(pv,elem('strong',slotPurpose(r,s),'clean-task-purpose'));
   const form=elem('div',null,'clean-task-form');let reply,files,time;
   if(r.accountability){reply=dirty(ctx,area(2000,'إفادة المعلم'));files=fileControl(ctx);material.append(label('الإفادة (اختياري)',reply),files.root)}
   if(r.paperAttendance&&['arrival','departure'].includes(s.id)){time=dirty(ctx,input('time'));material.append(label('وقت '+(s.id==='arrival'?'الحضور':'الانصراف'),time))}
   const pad=signature(ctx,form,'المعلم يرسم توقيعه بنفسه');const consent=input('checkbox');consent.required=true;material.append(label('أشهد أن المعلم حاضر ووقع أمامي',consent));
   form.append(action('حفظ التوقيع والعودة',async()=>{if(pv.dataset.actualPdf!=='true')throw Error('افتح معاينة المستند الفعلي أولًا.');if(!consent.checked)throw Error('أكد حضور المعلم وتوقيعه أمامك.');const b={challenge:state.challenge,version:r.version,slot:s.id,teacher:s.account,consent:true,attested:true,ink:pad.ink()};
    if(reply){b.reply=reply.value.trim();b.replyAttachments=await files.data()}if(time){if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time.value))throw Error('حدد الوقت الفعلي');b.attendanceTime=time.value}
    const res=await write(ctx,qpath,b);witness=null;d.close();await completed(res)
   },ctx,true,e=>{info.textContent=e;ctx.notice(e,'error')}));splitTask(d,material,form);
  }catch(e){info.textContent=e.message}
 }
 function paperPresentForm(r,pv,right){
  const pane=elem('section',null,'panel clean-task-form'),person=r.paperAttendance.displayName;
  right.append(elem('strong','التوقيع الحضوري — '+person,'clean-task-purpose'),elem('p','المعلم نفسه يرسم كل توقيع في وقته الفعلي. لا يلزم تسجيل الدخول بحسابه.','muted'));
  const stage=r.slots.find(x=>!x.ink);if(!stage||stage.role!=='teacher')return pane;
  for(const slot of r.slots.filter(x=>x.role==='teacher')){
   const title=slot.id==='arrival'?'الحضور':'الانصراف';
   if(slot.ink){right.append(badge('تم توقيع '+title,'complete'));continue}
   if(slot.id!==stage.id){right.append(badge('الانصراف بعد تسجيل الحضور','pending'));continue}
   const time=dirty(ctx,input('time')),checked=input('checkbox');right.append(label('وقت '+title+' الفعلي',time));const pad=signature(ctx,pane,'توقيع المعلم – '+title);right.append(label('أشهد أن المعلم حاضر ووقّع أمامي',checked));
   pane.append(action('حفظ توقيع '+title,async()=>{
    if(pv.dataset.actualPdf!=='true')throw Error('اعرض المستند الفعلي أولًا.');if(!checked.checked)throw Error('أكد حضور المعلم وتوقيعه أمامك.');if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time.value))throw Error('حدد الوقت الفعلي أولًا.');const ink=pad.ink(),path='in-person/records/'+enc(id)+'/witness?version='+r.version;
    const x=await ctx.api(path);await verify(ctx);if(!x.ready||x.version!==r.version||x.slot!==slot.id||x.teacher!==slot.account||!/^[a-f0-9]{64}$/.test(x.challenge))throw Error('تعذر مطابقة مرحلة التوقيع.');const n=await write(ctx,path,{challenge:x.challenge,version:r.version,slot:slot.id,teacher:slot.account,consent:true,attested:true,ink,attendanceTime:time.value});await completed(n)
   },ctx,true,err));
  }
  return pane
 }
 function decisionForm(r,pv,right){
  const box=elem('section',null,'panel clean-task-form'),a=r.accountability;(right||box).append(elem('h3','قرار المدير'));
  const decision=dirty(ctx,options([['','اختر القرار'],['accept','قبول العذر'],['reject','رفض العذر']])),classification=dirty(ctx,options([['','اختر نوع الغياب'],['إجازة مرضية','إجازة مرضية'],['إجازة اضطرارية','إجازة اضطرارية'],['إجازة مرافق مريض','إجازة مرافق مريض'],['إجازة رياضية','إجازة رياضية'],['غياب بعذر','غياب بعذر'],['غياب دون عذر','غياب دون عذر']]));
  classification.setAttribute('aria-label','تصنيف الغياب');const needsReason=a.approvalContract==='classified-signature-v2';const reason=dirty(ctx,area(500,'سبب الرفض')),reasonLabel=label('سبب الرفض (إلزامي)',reason);reasonLabel.hidden=true;
  decision.hidden=true;const decisionCards=elem('div',null,'clean-task-decision-choices');decisionCards.setAttribute('role','group');decisionCards.setAttribute('aria-label','قرار قبول أو رفض العذر');for(const [value,title] of [['accept','قبول العذر'],['reject','رفض العذر']]){const choose=button(title,()=>{decision.value=value;decision.dispatchEvent(new Event('change',{bubbles:true}))});choose.dataset.decision=value;choose.setAttribute('aria-pressed','false');decisionCards.append(choose)}
  decision.addEventListener('change',()=>{const reject=decision.value==='reject';classification.value=reject?'غياب دون عذر':'';classification.disabled=reject;reasonLabel.hidden=!reject||!needsReason;for(const b of decisionCards.children)b.setAttribute('aria-pressed',String(b.dataset.decision===decision.value))});
  (right||box).append(decision,decisionCards,label('تصنيف الغياب',classification),reasonLabel);
  const pad=signature(ctx,box,'التوقيع النهائي للمدير',true),stamp=r.approvalStampRequired?approvalStampPicker(ctx,box):null;box.append(action('حفظ القرار واعتماد المساءلة',async()=>{
   if(pv.dataset.actualPdf!=='true')throw Error('افتح معاينة المستند الفعلي أولًا.');if(!decision.value||!classification.value)throw Error('اختر القرار وتصنيف الغياب.');const rejected=decision.value==='reject';if(rejected&&needsReason&&!reason.value.trim())throw Error('اكتب سبب رفض العذر.');
   const b={version:r.version,decision:{accepted:!rejected,classification:classification.value,ink:pad.ink(),...(rejected&&needsReason?{reason:reason.value.trim()}:{})},...(stamp?{stampRevision:stamp.revision()}:{})};
   await completed(await write(ctx,base(r)+'/approve',b))
  },ctx,true,err));return box
 }
 function supervisorReview(r){
  const b=button('توقيع الاطلاع',()=>{const d=modal(root,'إثبات اطلاع المشرف');const name=dirty(ctx,input('text')),right=elem('div',null,'clean-task-material'),left=elem('section',null,'clean-task-form');name.maxLength=150;right.append(label('اسم المشرف',name),preview(ctx,r));const pad=signature(ctx,left,'توقيع المشرف');const reqId=crypto.randomUUID();left.append(action('حفظ الاطلاع',async()=>{if(!name.value.trim())throw Error('اكتب اسم المشرف.');await write(ctx,base(r)+'/supervisor-reviews',{requestId:reqId,version:r.version,expectedAccount:ctx.me.id,name:name.value.trim(),ink:pad.ink()});ctx.setDirty?.(false);d.close();ctx.notice('تم حفظ إثبات الاطلاع دون تعديل الأصل','success');render(r)},ctx,true,err));splitTask(d,right,left);d.addEventListener('close',()=>{dirtyForm=false;ctx.setDirty?.(false)},{once:true})});return b
 }
 async function supervisorProofs(r,root){try{const data=await ctx.api(base(r)+'/supervisor-reviews');if(!active||current!==r||!root.isConnected||data.record!==r.id||data.account!==ctx.me.id||data.role!==ctx.me.role||data.school!==ctx.me.school||!Array.isArray(data.rows)||!data.rows.length)return;const box=elem('section',null,'panel clean-task-proof');box.append(elem('h3','إثباتات اطلاع المشرف'));for(const proof of data.rows){box.append(elem('p',proof.declaredName+' · إصدار '+proof.version),button('معاينة إثبات الاطلاع',()=>ctx.pdf(base(r)+'/supervisor-reviews/'+enc(proof.id)+'/pdf','إثبات اطلاع المشرف')))}root.append(box)}catch{}}
 async function evidence(f){if(!f?.data||!['application/pdf','image/jpeg','image/png'].includes(f.type))throw Error('المرفق غير متاح.');const bytes=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0));const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(digest!==f.sha)throw Error('تعذر التحقق من المرفق الأصلي.');await ctx.previewBytes(bytes,f.name,f.type)}
 function render(r){
  if(!active||!root.isConnected)return;current=r;root.classList.toggle('clean-task-meeting',r.cleanDocument?.kind==='meeting');root.replaceChildren();const title=heading(taskTitle(r),[dateLabel(taskDate(r)),dutyText(r)].filter(Boolean).join(' · '));root.append(title,errors);errors.textContent='';
  if(r.cancelled){root.append(elem('p','معاملة ملغاة. الأصل وسجل الإجراءات محفوظان.','muted'));for(const h of r.history||[])if(h.snapshot?.approval)root.append(button('معاينة الملف الرسمي السابق · '+h.snapshot.version,()=>ctx.pdf(base(r)+'/pdf?version='+h.snapshot.version,'النسخة الرسمية السابقة')));return}
  if(ctx.me.role==='manager')title.append(menu(root,ctx,r,refresh));const pv=preview(ctx,r),right=elem('div',null,'clean-task-material');right.append(pv);root.append(right);if(ctx.me.role==='supervisor'){const own=ownSlot(r,ctx.me,requestedSlot);if(!approved(r)&&own){splitTask(root,right,signable(r,own,pv,right));return}root.append(badge(approved(r)?'ملف رسمي':'قيد الإجراء',approved(r)?'complete':'pending'),supervisorReview(r));void supervisorProofs(r,root);return}if(r.accountability){const a=r.accountability;const info=elem('div',null,'clean-task-info');if(a.teacherName)info.append(elem('strong',a.teacherName));if(a.to&&a.to!==a.from)info.append(elem('p','إلى '+dateLabel(a.to)));if(typeof a.reply==='string')info.append(elem('h3','إفادة المعلم'),elem('p',a.reply||'لم يضف إفادة','clean-task-reply'));for(const f of a.attachments||[])right.append(previewCard('عرض المرفق',f.name,async()=>{try{await evidence(f)}catch(e){ctx.notice(e.message,'error')}}));if(a.decision)info.append(elem('p','القرار: '+a.decision));right.append(info)}
  if(approved(r)){const ref=cancelledOfficial(r);root.append(badge(ref?'ملغاة رسميًا — الأصل محفوظ':'مكتمل','complete'));if(ref)root.append(button('معاينة قرار الإلغاء الرسمي',()=>ctx.pdf('records/'+enc(ref.id)+'/pdf?version='+enc(ref.version),'قرار الإلغاء الرسمي')));if(ctx.me.role==='manager'&&!r.paperAttendance)void supervisorProofs(r,root);return}
  const own=ownSlot(r,ctx.me,requestedSlot);if(own){splitTask(root,right,signable(r,own,pv,right));return}
  if(ctx.me.role==='manager'){
   if(paperPresent&&r.paperAttendance&&eligible(r).some(x=>x.role==='teacher')){splitTask(root,right,paperPresentForm(r,pv,right));return}
   if(!missing(r).length){if(r.accountability)splitTask(root,right,decisionForm(r,pv,right));else if(!special(r)||r.cleanDocument.completion==='manager-approval'){if(r.approvalStampRequired){const form=elem('section',null,'panel clean-task-form'),hasManagerInk=r.slots.some(s=>s.role==='manager'&&s.account===ctx.me.id&&s.signedBy===ctx.me.id&&s.ink&&s.method!=='proxy'),pad=hasManagerInk?null:signature(ctx,form,'التوقيع النهائي للمدير',true),stamp=approvalStampPicker(ctx,form);if(hasManagerInk)form.prepend(badge('تم حفظ توقيع المدير','complete'));form.append(action('اعتماد المستند',async()=>{if(pv.dataset.actualPdf!=='true')throw Error('افتح معاينة المستند الفعلي أولًا.');await completed(await write(ctx,base(r)+'/approve',{version:r.version,stampRevision:stamp.revision(),...(pad?{approvalInk:pad.ink()}:{})}))},ctx,true,err));splitTask(root,right,form)}else root.append(action('اعتماد المستند',async()=>completed(await write(ctx,base(r)+'/approve',{version:r.version})),ctx,true,err));}else root.append(elem('p','جارٍ اكتمال الأرشفة وفق التواقيع الفعلية.'));return}
   const panel=elem('section',null,'panel clean-task-people');panel.append(elem('h3','التوقيعات'));
   const namesPromise=Promise.all([ctx.api('staff-directory').catch(()=>[]),ctx.api('paper-attendance').catch(()=>({teachers:[]}))]).then(([basic,paper])=>{const arr=Array.isArray(basic)?basic:basic?.accounts||[];return [...(paper.teachers||[]),...arr.filter(x=>!(paper.teachers||[]).some(p=>p.id===x.id))]});
   void namesPromise.then(roster=>{if(!active||!panel.isConnected||current!==r)return;for(const s of r.slots){const card=elem('article',null,'card clean-task-person'),name=displaySlot(r,s,Array.isArray(roster)?roster:roster?.accounts);card.append(elem('strong',name),elem('small',slotPurpose(r,s)),badge(s.ink?'تم التوقيع':'بانتظار التوقيع',s.ink?'complete':'pending'));if(!s.ink&&s.role==='teacher'&&eligible(r).some(x=>x.id===s.id)){card.append(button('توقيع حضوري',()=>void openWitness(r,s,name)),action('تذكير',async()=>{const result=await write(ctx,/^(absence|waiting)-/.test(id)?'staff-ledger/remind':'task-remind',{expectedAccount:ctx.me.id,record:id,version:r.version,slot:s.id});if(!result.queued)throw Error('لم يتأكد تسجيل التذكير');ctx.notice(result.duplicate?'سبق تسجيل تذكير حديث':'تم تسجيل التذكير','success')},ctx))}panel.append(card)}const next=eligible(r).find(s=>s.role==='teacher'&&(!route.params?.slot||s.id===route.params.slot));if(autoWitness&&next){autoWitness=false;void openWitness(r,next,displaySlot(r,next,Array.isArray(roster)?roster:roster?.accounts))}});
   root.append(panel);return
  }
  if(ctx.me.role==='teacher'){const stage=teacherWaiting(r);root.append(badge(r.personalCompleted?'تم المطلوب منك':stage.label||'لا إجراء مطلوب منك الآن',r.personalCompleted?'complete':'pending'),elem('p',r.personalCompleted?'معاينة النسخة الحالية للمستند':stage.noAction||'لا إجراء مطلوب منك الآن','muted'));}else root.append(elem('p','لا إجراء مطلوب منك الآن.','muted'))
 }
 render(current);if(autoFormal&&ctx.me.role==='manager'){autoFormal=false;if(formalAbsence(current)||formalWaiting(current))void formalCancel(root,ctx,current,refresh);else ctx.notice('لا يتاح الإلغاء الرسمي لهذه النسخة.','warning')}if(autoWaitingReissue&&ctx.me.role==='manager'){autoWaitingReissue=false;void reissueWaitingDocument(root,ctx,current)}const timer=setInterval(async()=>{if(!active||polling||dirtyForm||document.hidden||!navigator.onLine||document.querySelector('dialog[open]')||root.querySelector('button:disabled'))return;polling=true;try{const fresh=await ctx.api(base(current));await verify(ctx);if(active&&root.isConnected&&!dirtyForm&&fresh.id===id&&fresh.version!==current.version&&!document.querySelector('dialog[open]')&&!root.querySelector('button:disabled'))render(fresh)}catch(e){if(active&&!dirtyForm&&[401,403,404].includes(e.status)){root.replaceChildren(heading('المعاملة غير متاحة'),button('رجوع',()=>ctx.back()));active=false}}finally{polling=false}},10000);
 return()=>{active=false;clearInterval(timer);root.removeEventListener('input',markDraft);root.removeEventListener('change',markDraft);root.removeEventListener('pointerdown',markDraft);if(witness){const x=witness;witness=null;try{x.dialog.close()}catch{}if(x.challenge)void ctx.api(x.closePath,{method:'POST',body:{challenge:x.challenge}}).catch(()=>{})}}
}

async function revisionView(root,ctx,route){
 const id=route.params?.id;if(ctx.me.role!=='manager'||!validId(id))throw Error('هذا الإجراء للمدير فقط.');const model=await ctx.api('records/'+enc(id)+'/reissue');await verify(ctx);if(model.id!==id||!model.fields||typeof model.fields!=='object')throw Error('المعاملة غير متاحة للتعديل.');
 root.append(heading('تعديل وإعادة إصدار',model.title||'المستند'),elem('p','نسخة '+model.version+' · '+model.signatures+' من '+model.total+' توقيع','muted'));
 const form=elem('div',null,'panel clean-task-form'),value={},labels={correctionNote:'إيضاح مدير المدرسة',body:'نص المستند',agenda:'محاور الاجتماع',recommendations:'التوصيات المقترحة',decisions:'القرارات المعتمدة',title:'عنوان المستند'};
 for(const [k,v] of Object.entries(model.fields)){const a=dirty(ctx,area(k==='body'?4000:2000));a.value=v;value[k]=a;form.append(label(labels[k]||'محتوى المستند',a))}
 const reason=dirty(ctx,area(500,'سبب التعديل'));form.append(label('سبب التعديل',reason));let key=crypto.randomUUID();form.addEventListener('input',()=>key=crypto.randomUUID());const status=elem('p',null,'clean-task-error');
 form.append(status,action('حفظ النسخة الجديدة وإعادة التوقيع',async()=>{if(!reason.value.trim())throw Error('حدد سبب التعديل.');const result=await write(ctx,'records/'+enc(id)+'/reissue',{version:model.version,expectedAccount:ctx.me.id,requestId:key,reason:reason.value,fields:Object.fromEntries(Object.entries(value).map(([k,n])=>[k,n.value]))});if(result.id!==id)throw Error('تعذر تأكيد التعديل');ctx.setDirty?.(false);ctx.notice('تم حفظ الإصدار الجديد مع حفظ الأصل','success');ctx.task(id)},ctx,true,e=>status.textContent=e));root.append(button('معاينة النسخة الحالية',()=>ctx.pdf('records/'+enc(id)+'/'+(model.approved?'pdf':'preview-pdf')+'?version='+model.version,'النسخة الحالية')),form);
 for(const h of model.history||[])if(h.approved)root.append(button('النسخة الرسمية السابقة · '+h.version,()=>ctx.pdf('records/'+enc(id)+'/pdf?version='+h.version,'النسخة السابقة')));
}
async function hodoorView(root,ctx,route){
 root.append(heading('تعطل حضوري للمعلم'));
 if(ctx.me.role==='manager'&&[true,'true','1'].includes(route.params?.edit)&&validId(route.params.id)){const r=await ctx.api('records/'+enc(route.params.id));if(!r.paperAttendance||r.cancelled)throw Error('السجل غير قابل للتعديل.');const p=r.paperAttendance,form=elem('section',null,'panel clean-task-form'),recipient=dirty(ctx,input('text',p.recipient||'')),notes=dirty(ctx,area(400,'ملاحظات')),reason=dirty(ctx,area(500,'سبب التعديل')),status=elem('p',null,'clean-task-error');recipient.maxLength=160;notes.value=p.notes||'';form.append(elem('strong',p.displayName+' · '+dateLabel(p.date)),label('الجهة المستلمة',recipient),label('الملاحظات',notes),label('سبب التعديل وإعادة التوقيعات',reason),status,action('إصدار النسخة المصححة',async()=>{if(!reason.value.trim())throw Error('حدد سبب التعديل.');const result=await write(ctx,'clean-hodoor/'+enc(r.id)+'/modify',{expectedAccount:ctx.me.id,version:r.version,reason:reason.value,action:'edit',recipient:recipient.value,notes:notes.value});if(result.id!==r.id)throw Error('تعذر تأكيد التصحيح.');ctx.setDirty?.(false);ctx.notice('تم حفظ نسخة جديدة، والتوقيعات السابقة محفوظة','success');ctx.task(r.id)},ctx,true,e=>status.textContent=e));root.append(preview(ctx,r),form);return}
 if(ctx.me.role!=='manager'){const records=await ctx.api('records');await verify(ctx);const filtered=records.filter(r=>/تعطل حضوري|الحضور البديل/.test(taskTitle(r)));for(const r of filtered)root.append(button(taskTitle(r)+' · '+(r.approved?'مكتمل':'قيد الإجراء'),()=>ctx.task(r.id)));if(!filtered.length)root.append(elem('p','لا توجد طلبات تعطل حضوري.','muted'));return}
 const mode=route.params?.mode||'',hpath='clean-hodoor/archive',paperLink=r=>ctx.navigate('task',{id:r.id,...(!r.approved?{paperInPerson:'1'}:{})});
 const groups=async()=>{const x=await ctx.api(hpath);await verify(ctx);if(!Array.isArray(x.records)||!Array.isArray(x.teachers))throw Error('تعذر تحميل السجل.');return x};
 const list=(model,teacher)=>{const items=model.records.filter(r=>!teacher||r.teacher===teacher);const cards=elem('div',null,'clean-task-list');for(const r of items){const c=elem('article',null,'card clean-task-card');c.append(button(r.name+' · '+dateLabel(r.date),()=>r.approved?ctx.pdf('records/'+enc(r.id)+'/pdf?version='+r.version,r.name+' · تعطل حضوري'):paperLink(r)),badge(r.approved?'مكتمل':r.departure?'توقيع المدير':r.arrival?'بانتظار الانصراف':'بانتظار الحضور',r.approved?'complete':'pending'),button('خيارات السجل',()=>ctx.task(r.id)));cards.append(c)}if(!items.length)cards.append(elem('p','لا توجد سجلات في هذه القائمة.','muted'));root.append(cards)};
 if(mode==='new'){
  const directory=await ctx.api('paper-attendance');await verify(ctx);const teachers=directory.teachers||[];
  const form=elem('section',null,'panel clean-task-form'),pick=dirty(ctx,options([['','اختر المعلم'],...teachers.map(x=>[x.id||x.account,x.name||'معلم'])])),day=dirty(ctx,input('date',validDate(route.params?.date)?route.params.date:new Date(today()+'T12:00:00Z').getUTCDay()<5?today():'')),notes=dirty(ctx,area(400,'ملاحظة، إن وجدت')),status=elem('p',null,'clean-task-error');form.append(label('اسم المعلم',pick),label('تاريخ الحضور',day),label('ملاحظات (اختياري)',notes),status);if(!day.value)form.insertBefore(elem('p','اليوم عطلة أسبوعية؛ اختر تاريخ يوم الدوام المطلوب.','muted'),status);
  const create=async present=>{if(!pick.value||!validDate(day.value)||new Date(day.value+'T12:00:00Z').getUTCDay()>4)throw Error('اختر المعلم وتاريخ يوم دوام فعلي (الأحد إلى الخميس).');const res=await write(ctx,'paper-attendance',{teacher:pick.value,date:day.value,recipient:'مدير المدرسة',notes:notes.value.trim()});if(!res.id)throw Error('تعذر التأكد من إرسال الطلب.');ctx.setDirty?.(false);ctx.notice(present?'تم إنشاء سجل الحضور للتوقيع الحضوري':'تم إرسال طلب الحضور للمعلم','success');ctx.navigate('task',{id:res.id,...(present?{paperInPerson:'1'}:{})})};
  const controls=elem('div',null,'row');controls.append(action('تسجيل وتوقيع حضوري',()=>create(true),ctx,true,e=>status.textContent=e),action('إرسال طلب تسجيل الدخول والخروج',()=>create(false),ctx,true,e=>status.textContent=e));form.append(controls);root.append(form);return
 }
 const model=await groups();if(!root.isConnected)return;
 if(mode==='teacher'){const t=model.teachers.find(x=>x.teacher===route.params?.teacher);if(!t)throw Error('ملف المعلم غير متاح.');root.append(elem('h3',t.name),elem('p',t.count+' سجل مكتمل · '+t.pending+' قيد الإجراء'),button('معاينة ملف المعلم PDF كامل',()=>ctx.pdf(hpath+'.pdf?teacher='+enc(t.teacher),'تعطل حضوري — '+t.name)));if(t.dates.length)root.append(elem('p',t.dates.map(dateLabel).join(' · '),'muted'));list(model,t.teacher);return}
 if(mode==='teachers'){const cards=elem('div',null,'grid');for(const t of model.teachers){const b=button('',()=>ctx.navigate('hodoor',{mode:'teacher',teacher:t.teacher}),'card folder');b.append(elem('strong',t.name),elem('p',t.count+' سجل مكتمل · '+t.pending+' قيد الإجراء'),elem('small',t.dates.map(dateLabel).join(' · ')||'لا توجد سجلات مكتملة'));cards.append(b)}if(!cards.childElementCount)cards.append(elem('p','لا توجد سجلات للمعلمين.','muted'));root.append(cards);return}
 const cards=elem('div',null,'grid');for(const [title,subtitle,fn] of [['تسجيل تعطل حضوري','سجل جديد أو توقيع حضوري',()=>ctx.navigate('hodoor',{mode:'new'})],['السجل الكامل PDF',model.count+' سجل مكتمل لجميع الأيام',()=>ctx.pdf(hpath+'.pdf','سجل تعطل حضوري الكامل')],['حسب المعلم',model.teachers.length+' ملف معلم',()=>ctx.navigate('hodoor',{mode:'teachers'})]]){const b=button('',fn,'card folder');b.append(elem('strong',title),elem('small',subtitle));cards.append(b)}root.append(cards);
 const pending=model.records.filter(r=>!r.approved);if(pending.length){root.append(elem('h3','قيد الإجراء'));list({...model,records:pending})}
}
async function parentView(root,ctx,route){
 if(ctx.me.role!=='parent')throw Error('هذه الشاشة لولي الأمر فقط.');
 const head=heading('سجلات الأبناء والمتابعة'),date=input('date',validDate(route.params?.date)?route.params.date:today()),day=elem('div',null,'row'),contents=elem('div',null,'clean-task-list'),alerts=elem('details');alerts.append(elem('summary','التنبيهات السابقة'));root.append(head,day,contents,alerts);day.append(label('التاريخ',date));let active=true,fetching=false,editing=false,sending=false,fp='',generation=0;const focusNotice=route.params?.noticeId,focusStudent=route.params?.student;if(focusNotice||focusStudent)head.append(button('كل سجلات الأبناء',()=>ctx.navigate('parent-records',{date:date.value})));
 function clear(){ctx.setDirty?.(false);editing=false}
 const mark=()=>{editing=true;ctx.setDirty?.(true)};
 function dirtyField(n){n.addEventListener('input',mark);n.addEventListener('change',mark);return n}
 const apply=async(fn)=>{if(sending)return;sending=true;try{await fn();clear();await load(true)}finally{sending=false}};
 function student(c,d){
  const b=elem('article',null,'card clean-task-student');b.dataset.student=c.student;b.append(elem('h3',c.profile?.name||'الطالب'),elem('small','الصف '+(c.profile?.grade||'')+' / '+(c.profile?.section||''),'muted'));
  if(c.dayDecision==='absent'||c.dailyRelease){b.append(elem('p',c.dayDecision==='absent'?'غياب اليوم الكامل':'إفادة عن غياب اليوم'));if(c.dailyRelease)b.append(previewCard('معاينة سجل الغياب','PDF · الملف المعتمد',()=>ctx.pdf('attendance/parent-daily.pdf?'+new URLSearchParams({date:d,student:c.student,expectedAccount:ctx.me.id}),'سجل غياب الطالب')));
   const rep=c.absenceReply;if(!rep)b.append(action('فتح طلب الإفادة',()=>apply(()=>write(ctx,'attendance/absence-seen',{student:c.student,date:d})),ctx,true));else if(rep.status==='seen'){
    const box=elem('section',null,'clean-task-form'),body=dirtyField(area(4000,'سبب الغياب')),files=fileControl(ctx);files.root.addEventListener('change',mark);box.append(label('سبب الغياب',body),files.root,action('إرسال الإفادة للمدير',()=>apply(async()=>{const attachments=await files.data();if(!body.value.trim()&&!attachments.length)throw Error('أضف إفادة أو مرفقًا');await write(ctx,'attendance/absence-reply',{student:c.student,date:d,body:body.value,attachments});ctx.notice('أرسلت الإفادة للمراجعة','success')}),ctx,true));b.append(box);taskFooter(b,b,box)
   }else b.append(badge(workflowStates[rep.status]||'محفوظ',rep.status==='approved'?'complete':'pending'),elem('p',rep.decision_reason||''));
  }
  for(const s of c.slots||[]){const lesson=elem('section',null,'panel clean-task-lesson');lesson.append(elem('strong','الحصة '+s.period+' · '+(s.subject||'')),badge(types[s.status]||'لم يرصد',s.status==='present'?'complete':'pending'));for(const [k,labelText] of Object.entries(fields))if(s.followup?.[k])lesson.append(elem('small',labelText+': '+(types[s.followup[k]]||s.followup[k])));b.append(lesson)}
  if(!c.slots?.length)b.append(elem('p','لا يوجد سجل مرصود لهذا اليوم.','muted'));return b
 }
 function followup(x,d){
  const b=elem('article',null,'card clean-task-student');b.dataset.noticeId=x.id;b.append(elem('h3',(x.studentName||'الطالب')+' · الحصة '+x.period),badge(workflowStates[x.status]||'متابعة',x.status==='forwarded'?'complete':'pending'));
  for(const [k,v] of Object.entries(x.fields||{}))if(Object.hasOwn(fields,k)&&['string','number'].includes(typeof v)&&v!=='')b.append(elem('p',fields[k]+': '+(types[v]||v)));
  if(x.parentReply)b.append(elem('p','رد ولي الأمر: '+(x.parentReply.body||'')));
  for(const f of x.parentReply?.attachments||[])if(f.id)b.append(previewCard('عرض المرفق',f.name,()=>ctx.pdf('attendance/period-workflow/files/'+enc(x.id)+'/'+enc(f.id),f.name)));
  if(x.status==='parent-notified'){
   const body=dirtyField(area(2000,'اكتب ردك')),files=fileControl(ctx,{limit:2,bytes:4*1024*1024}),form=elem('div',null,'clean-task-form'),right=elem('div',null,'clean-task-material');files.root.addEventListener('change',mark);right.append(label('رد ولي الأمر',body),files.root);let pad;if(x.requiresSignature){pad=signature(ctx,form,'توقيع ولي الأمر');form.addEventListener('pointerdown',e=>{if(e.target.tagName==='CANVAS')mark()})}
   form.append(action('إرسال الرد للمدير',()=>apply(async()=>{const extra={body:body.value.trim(),attachments:await files.data()};if(x.requiresSignature)extra.signature=pad.ink();await write(ctx,'attendance/period-workflow',{action:'parent-reply',date:x.date||d,grade:x.grade,section:x.section,period:x.period,noticeId:x.id,...extra});ctx.notice('تم إرسال الرد للمراجعة','success')}),ctx,true));if(x.requiresSignature){for(const card of [...b.querySelectorAll('.clean-task-evidence')])right.append(card);splitTask(b,right,form)}else{b.append(right,form);taskFooter(b,b,right,form)}
  }return b
 }
 async function load(force=false){if(!active||fetching||!validDate(date.value)||(!force&&(editing||sending||document.hidden||!navigator.onLine)))return;fetching=true;const d=date.value,gen=++generation;try{
  await verify(ctx);const from=new Date(Date.parse(d+'T12:00:00Z')-29*86400000).toISOString().slice(0,10);const [children,period,notices]=await Promise.all([ctx.api('attendance/parent-day?date='+enc(d)),ctx.api('attendance/period-workflow?date='+enc(d)),ctx.api('attendance/parent-alerts?'+new URLSearchParams({from,to:d}))]);await verify(ctx);
  if(!active||gen!==generation||d!==date.value||(!force&&editing))return;const next=JSON.stringify([d,children,period,notices]);if(next===fp&&!force)return;fp=next;const visibleChildren=focusNotice?[]:focusStudent?children.filter(x=>x.student===focusStudent):children;const workflows=(period.items||[]).filter(x=>['parent-notified','replied','forwarded'].includes(x.status)&&(!focusNotice||x.id===focusNotice)&&(!focusStudent||x.student===focusStudent));contents.replaceChildren(...visibleChildren.map(x=>student(x,d)),...workflows.map(x=>followup(x,d)));if(!contents.childElementCount)contents.append(elem('p','لا توجد سجلات مصرح بها لهذا الاختيار.','muted'));
  alerts.hidden=!!(focusNotice||focusStudent);const sum=alerts.querySelector('summary');alerts.replaceChildren(sum,...notices.map(x=>button((x.name||'تنبيه الطالب')+' · '+dateLabel(x.date),()=>{if(editing&&!confirm('ترك الرد غير المحفوظ؟'))return;clear();date.value=x.date;void load(true)})));
  const target=route.params?.noticeId?Array.from(contents.querySelectorAll('[data-notice-id]')).find(n=>n.dataset.noticeId===route.params.noticeId):route.params?.student?Array.from(contents.querySelectorAll('[data-student]')).find(n=>n.dataset.student===route.params.student):null;if(force&&target)target.scrollIntoView({block:'start'});
 }catch(e){if(e.name!=='AbortError'&&force)ctx.notice(e.message,'error')}finally{fetching=false}}
 let lastDate=date.value;date.addEventListener('change',()=>{if(editing&&!confirm('ترك الرد غير المحفوظ؟')){date.value=lastDate;return}clear();lastDate=date.value;void load(true)});day.append(button('عرض اليوم',()=>{if(editing)return ctx.notice('احفظ ردك قبل التحديث.','info');void load(true)}));await load(true);const timer=setInterval(()=>load(false),10000);return()=>{active=false;clearInterval(timer)}
}
async function supervisorView(root,ctx){
 if(ctx.me.role!=='supervisor')throw Error('هذه الشاشة للمشرف التربوي فقط.');
 root.append(heading('السجلات المدرسية المصرح بها'));const rows=await ctx.api('records');await verify(ctx);const list=elem('div',null,'grid');root.append(list);for(const r of rows.filter(x=>!x.cancelled)){
  const c=elem('article',null,'card clean-task-card');c.append(button(taskTitle(r),()=>r.approved&&Number.isInteger(r.version)?ctx.pdf(pdfPath(r),taskTitle(r)):ctx.task(r.id)),elem('small',dateLabel(taskDate(r)),'muted'),badge(r.approved?'ملف رسمي':'قيد الإجراء',r.approved?'complete':'pending'));if(r.approved)c.append(button('إثبات الاطلاع',()=>ctx.task(r.id)));list.append(c)
 }if(!list.childElementCount)list.append(elem('p','لا توجد سجلات مصرح بها.','muted'))
}

async function messagesView(root,ctx,route){
 if(!['manager','teacher','parent'].includes(ctx.me.role))throw Error('المراسلات للأطراف المعنية فقط.');
 const requested=validId(route.params?.id)?route.params.id:null;
 const head=heading(ctx.me.role==='manager'?'اعتماد المراسلات':ctx.me.role==='teacher'?'مراسلات المعلم':'مراسلات ولي الأمر'),contents=elem('div',null,'clean-task-list');root.append(head,contents);
 let live=true,working=false,drafting=false,version='',sent=false;
 const mark=()=>{drafting=true;ctx.setDirty?.(true)};
 const reset=()=>{drafting=false;ctx.setDirty?.(false)};
 const dirtyInput=n=>{n.addEventListener('input',mark);n.addEventListener('change',mark);return n};
 async function send(payload){
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([ctx.me.school,ctx.me.id,ctx.me.role,payload])))),b=>b.toString(16).padStart(2,'0')).join('');
  let bag={};try{bag=JSON.parse(sessionStorage.getItem('clean-v5-message-retry')||'{}')}catch{};
  let requestId=bag[fingerprint];if(!/^[0-9a-f-]{36}$/i.test(requestId||'')){requestId=crypto.randomUUID();bag[fingerprint]=requestId;try{sessionStorage.setItem('clean-v5-message-retry',JSON.stringify(Object.fromEntries(Object.entries(bag).slice(-100))))}catch{}}
  const output=await write(ctx,'attendance/messages',{...payload,expectedAccount:ctx.me.id,requestId});
  try{delete bag[fingerprint];sessionStorage.setItem('clean-v5-message-retry',JSON.stringify(bag))}catch{}return output
 }
 async function update(fn){if(working)return;working=true;try{await fn();reset();await load(true)}finally{working=false}}
 async function attachment(m,f){await verify(ctx);const blob=await ctx.api('attendance/message-file/'+enc(m.id)+'/'+enc(f.id),{response:'blob'});await verify(ctx);if(!live)return;if(f.mime?.startsWith('audio/'))openAudio(root,blob,f.name);else await ctx.previewBytes(new Uint8Array(await blob.arrayBuffer()),f.name,blob.type||f.mime)}
 function entry(m){
  const c=elem('article',null,'card clean-task-student');c.dataset.message=m.id;const state={pending:'بانتظار اعتماد المدير',approved:'تم اعتماد المراسلة',rejected:'مرفوضة'}[m.status]||'محفوظة';
  c.append(elem('h3',(m.studentName||m.student_name||'مراسلة طالب')+' · الحصة '+m.period),elem('small',dateLabel(String(m.day).slice(0,10)),'muted'),badge(state,m.status==='approved'?'complete':'pending'));const incoming=ctx.me.id===m.recipient;
  if(!incoming||m.seen_at){c.append(elem('p',m.body));for(const f of m.attachments||[])c.append(action('معاينة المرفق: '+f.name,()=>attachment(m,f),ctx))}
  if(m.decision_reason)c.append(elem('p','سبب القرار: '+m.decision_reason));
  if(ctx.me.role==='manager'&&m.status==='pending'){
   const r=dirtyInput(area(1000,'سبب الرفض (إلزامي)'));c.append(label('سبب الرفض، إن رُفضت',r),action('اعتماد وإرسال',()=>update(async()=>{await write(ctx,'attendance/message-decision',{id:m.id,decision:'approved'});ctx.notice('تم اعتماد المراسلة','success')}),ctx,true),action('رفض',()=>update(async()=>{if(!r.value.trim())throw Error('اكتب سبب الرفض');await write(ctx,'attendance/message-decision',{id:m.id,decision:'rejected',reason:r.value});ctx.notice('حُفظ قرار الرفض','success')}),ctx));
  }
  if(incoming&&m.status==='approved'){if(!m.seen_at)c.append(action('فتح المراسلة',()=>update(()=>write(ctx,'attendance/message-seen',{id:m.id})),ctx,true));else{
   const reply=dirtyInput(area(4000,'نص الرد')),files=fileControl(ctx,{audio:true});files.root.addEventListener('change',mark);c.append(label('رد على المراسلة',reply),files.root,action('إرسال الرد للمدير',()=>update(async()=>{const a=await files.data();if(!reply.value.trim()&&!a.length)throw Error('اكتب الرد أو أضف مرفقًا.');await send({replyTo:m.id,body:reply.value,attachments:a});ctx.notice('أرسل الرد للمراجعة','success')}),ctx,true));
  }}
  return c
 }
 async function load(force=false){if(!live||(!force&&(working||drafting||document.hidden||!navigator.onLine)))return;try{await verify(ctx);let rs=await ctx.api('attendance/messages');await verify(ctx);if(!live||(!force&&drafting))return;if(requested){const pick=rs.find(r=>r.id===requested);if(!pick)throw Error('المراسلة غير متاحة لهذا الحساب.');if(!sent&&ctx.me.id===pick.recipient&&pick.status==='approved'&&!pick.seen_at){sent=true;await write(ctx,'attendance/message-seen',{id:pick.id});rs=await ctx.api('attendance/messages')}rs=rs.filter(x=>x.id===requested)}
 const next=JSON.stringify(rs);if(next===version&&!force)return;version=next;contents.replaceChildren(...rs.map(entry));if(!contents.childElementCount)contents.append(elem('p','لا توجد مراسلات.','muted'))}catch(e){if(force&&live)contents.replaceChildren(elem('p',e.message,'clean-task-error'))}}
 head.append(button('تحديث',()=>{if(drafting)return ctx.notice('احفظ المسودة قبل التحديث.','info');void load(true)}));if(requested)head.append(button('كل المراسلات',()=>ctx.navigate('messages')));
 if(ctx.me.role==='teacher'&&!requested){const form=elem('section',null,'panel clean-task-form'),d=dirtyInput(input('date',today())),target=dirtyInput(options([['','اختر الطالب والحصة']])),text=dirtyInput(area(4000,'اكتب المراسلة')),files=fileControl(ctx,{audio:true});files.root.addEventListener('change',mark);let targets=[];
  const targetLoad=async()=>{if(!validDate(d.value))return;targets=await ctx.api('attendance/message-targets?date='+enc(d.value));if(!live)return;target.replaceChildren(...options([['','اختر الطالب والحصة'],...targets.map((x,i)=>[String(i),(x.name||'الطالب')+' · الحصة '+x.period+' · '+(x.subject||'')])]).options)};
  d.addEventListener('change',()=>void targetLoad().catch(e=>ctx.notice(e.message,'error')));form.append(elem('h3','مراسلة جديدة'),label('تاريخ الحصة',d),label('الطالب والحصة',target),label('المراسلة',text),files.root,action('إرسال للمدير للمراجعة',()=>update(async()=>{const x=target.value===''?null:targets[Number(target.value)],a=await files.data();if(!x||(!text.value.trim()&&!a.length))throw Error('اختر الطالب وأضف نصًا أو مرفقًا.');await send({student:x.student,date:d.value,period:x.period,recipient:x.recipient,body:text.value,attachments:a});text.value='';reset();ctx.notice('تم إرسال المراسلة للمراجعة','success');ctx.navigate('messages')}),ctx,true));root.insertBefore(form,contents);void targetLoad().catch(e=>ctx.notice(e.message,'error'));
 }
 await load(true);const timer=setInterval(()=>load(false),10000);return()=>{live=false;clearInterval(timer);for(const dialog of root.querySelectorAll('dialog[open]'))dialog.close()}
}

export async function mount(root,ctx,route){
 try{
  if(!root||!ctx.me)throw Error('يلزم حساب صالح.');
  switch(route.name){case 'tasks':case 'notifications':return listView(root,ctx,route);case 'task':return await recordView(root,ctx,route);case 'record-edit':return await revisionView(root,ctx,route);case 'messages':return await messagesView(root,ctx,route);case 'hodoor':return await hodoorView(root,ctx,route);case 'parent-records':return await parentView(root,ctx,route);case 'supervisor-records':return await supervisorView(root,ctx);default:throw Error('الصفحة غير متاحة.')}
 }catch(e){if(e.name!=='AbortError'&&root.isConnected){root.replaceChildren(heading('تعذر عرض المعاملة'),elem('p',e.message||'أعد المحاولة.','clean-task-error'),button('رجوع',()=>ctx.back()))}}
}
