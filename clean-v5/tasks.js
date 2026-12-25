// Clean, independently mounted task and notification views. No legacy DOM or navigation.
const roles={manager:'المدير',teacher:'المعلم',parent:'ولي الأمر',supervisor:'المشرف',student:'الطالب'};
const notifLabels={'signature-request':'طلب توقيع','signature-approval':'طلب اعتماد','period-missing-submission':'متابعة حصة لم تكتمل','period-followup-reply':'رد ولي الأمر على متابعة الحصة','period-followup-submitted':'متابعة الحصة','period-followup-parent-notified':'متابعة الطالب','period-followup-parent-reply':'رد ولي الأمر','period-followup-forwarded':'إفادة ولي الأمر','absence-review':'إفادة غياب طالب','attendance-review':'مراجعة غياب الطلاب','day-inquiry':'طلب إفادة عن غياب','daily-absence':'غياب يوم كامل','period-absence':'غياب حصة','leave':'استئذان طالب','message':'مراسلة معتمدة','message-review':'مراسلة تنتظر الاعتماد','period-followup-outgoing':'متابعة طالب بانتظار ولي الأمر','period-followup-review':'متابعة حصة تنتظر اعتماد المدير','period-followup-notice':'إشعار متابعة معتمد من المدير','period-followup-reply-review':'رد ولي أمر ينتظر الاعتماد'};
const types={'present':'حاضر','absent':'غائب','unrecorded':'لم يرصد','excused-leave':'مستأذن','partial':'حاضر جزئياً',completed:'تم','not-completed':'لم يتم','not-applicable':'لا ينطبق'};
const fields={participation:'المشاركة',homework:'الواجب',recitation:'التسميع',behavior:'السلوك',skills:'المهارات',notes:'ملاحظات',learning:'متابعة تعليمية',homeworkNote:'ملاحظة الواجب',assessment:'التقييم',comment:'التعليق',lateMinutes:'دقائق التأخر',educational:'المتابعة التعليمية',note:'ملاحظة',academic:'متابعة تعليمية',test:'اختبار',instructions:'التعليمات',performance:'الأداء'};
const workflowStates={submitted:'بانتظار مراجعة المدير',internal:'محفوظ داخليًا','parent-notified':'بانتظار ولي الأمر',replied:'الرد بانتظار مراجعة المدير',forwarded:'تم إرسال الرد للمعلم',pending:'بانتظار اعتماد المدير',approved:'معتمدة',rejected:'غير معتمدة',unseen:'لم يطلع ولي الأمر',seen:'بانتظار إفادة ولي الأمر'};
const enc=encodeURIComponent, today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date());
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const dateLabel=v=>validDate(v)?new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric',numberingSystem:'arab'}).format(new Date(v+'T12:00:00Z'))+' · '+v:'';
const elem=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined&&txt!==null)n.textContent=String(txt);if(cls)n.className=cls;return n;};
function button(txt,fn,primary=false){const b=elem('button',txt,'btn'+(primary?' primary':''));b.type='button';b.onclick=fn;return b}
function heading(txt,sub){const h=elem('header',null,'clean-task-heading');h.append(elem('h2',txt));if(sub)h.append(elem('p',sub,'muted'));return h}
function label(txt,n){const l=elem('label',txt,'clean-task-field');l.append(n);return l}
function input(type,value=''){const x=elem('input');x.type=type;x.value=value;return x}
function area(max=2000,placeholder=''){const x=elem('textarea');x.maxLength=max;x.rows=3;x.placeholder=placeholder;return x}
function options(entries,current=''){const x=elem('select');for(const [id,name] of entries){const o=elem('option',name);o.value=id;x.append(o)}x.value=current;return x}
const badge=(txt,k)=>elem('span',txt,'clean-task-badge '+k);
const base=r=>'records/'+enc(r.id);
const approved=r=>!!(r.approval||r.approved||r.group==='completed');
const cancelledOfficial=r=>r.formalCancellationRef||(r.formalCancellation?.original===r.id?r.formalCancellation:null);
const formalAbsence=r=>/^absence-[a-f0-9]{64}$/.test(r.id)&&approved(r)&&!cancelledOfficial(r)&&(r.canFormalCancelAbsence===true||r.canFormalCancelAbsence===undefined&&!!r.accountability);
const pdfPath=r=>r.cleanDocument?.kind==='weekly'&&r.cleanDocument?.completion==='weekly-row-signature'?'clean-documents/weekly/'+enc(r.id)+'/cumulative.pdf?version='+enc(r.version):base(r)+'/'+(approved(r)?'pdf':'preview-pdf')+'?version='+enc(r.version);
const taskTitle=r=>r.cleanDocument?.title||r.documentTitle||r.title||(r.accountability?'مساءلة غياب المعلم':r.waitingDuty?'حصة انتظار':r.paperAttendance?'تعطل حضوري للمعلم':String(r.body||'مستند مدرسي').split('\n')[0].slice(0,120));
const taskDate=r=>r.cleanDocument?.date||r.documentDate||r.date||r.accountability?.from||r.waitingDuty?.date||r.paperAttendance?.date||String(r.body||'').match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
const dutyText=r=>{const w=r.waitingDuty||r.waiting;if(!w||!w.period)return '';return 'الحصة '+w.period+' · الصف '+w.grade+(w.section?' / '+w.section:'')+(w.subject?' · '+w.subject:'')};
const special=r=>r.cleanDocument?.schema===1;
const missing=r=>(r.slots||[]).filter(s=>!s.ink);
function eligible(r){const slots=missing(r);if(!special(r))return slots.slice(0,1);const manager=r.slots.find(s=>s.role==='manager');if(r.cleanDocument.kind!=='weekly'){if(manager&&!manager.ink)return [manager];return slots.filter(s=>s.role!=='manager')}return slots.slice(0,1)}
function ownSlot(r,me,wanted){return eligible(r).find(s=>s.account===me.id&&s.role===me.role&&(!wanted||wanted===s.id))||null}
function displaySlot(r,s,roster){return r.cleanDocument?.participants?.find(p=>p.slot===s.id)?.name||((s.role==='teacher'&&r.accountability?.teacher===s.account)?r.accountability.teacherName:null)||((s.role==='teacher'&&r.paperAttendance?.teacher===s.account)?r.paperAttendance.displayName:null)||roster?.find(x=>x.id===s.account||x.account===s.account)?.name||roles[s.role]||'الموقّع'}
const slotPurpose=(r,s)=>r.cleanDocument?.participants?.find(p=>p.slot===s.id)?.purpose||(s.id==='arrival'?'توقيع الحضور':s.id==='departure'?'توقيع الانصراف':s.id.startsWith('attendance-')?'توقيع الحضور':s.id.startsWith('duty-')?'إقرار المهام':'توقيع المستند');
const same=(a,b)=>a?.id===b?.id&&a?.school===b?.school&&a?.role===b?.role;
async function verify(ctx){if(!same(await ctx.api('me'),ctx.me))throw Object.assign(Error('تغير الحساب؛ أعد فتح المعاملة.'),{status:401})}
async function write(ctx,path,body){await verify(ctx);const out=await ctx.api(path,{method:'POST',body});await verify(ctx);return out}
function lock(btn,fn,ctx,err){return async()=>{if(btn.disabled)return;btn.disabled=true;try{await fn()}catch(e){if(e.name!=='AbortError')err?err(e.message):ctx.notice(e.message||'تعذر إتمام الإجراء','error')}finally{if(btn.isConnected)btn.disabled=false}}}
function action(txt,fn,ctx,primary=false,err){const b=button(txt,null,primary);b.onclick=lock(b,fn,ctx,err);return b}
function dirty(ctx,n){n.addEventListener('input',()=>ctx.setDirty?.(true));n.addEventListener('change',()=>ctx.setDirty?.(true));return n}
function fileControl(ctx,{limit=3,bytes=5*1024*1024,audio=false}={}){
 const root=elem('div',null,'clean-task-files'),menu=elem('div',null,'clean-task-filemenu'),list=elem('div',null,'clean-task-filelist'),files=[],audioTypes=['audio/mpeg','audio/wav','audio/mp4','audio/webm','audio/ogg'],allowed=['application/pdf','image/jpeg','image/png',...(audio?audioTypes:[])];
 const toggle=button('إضافة مرفق',()=>{menu.hidden=!menu.hidden;toggle.setAttribute('aria-expanded',String(!menu.hidden))});toggle.setAttribute('aria-expanded','false');menu.hidden=true;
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
function signature(ctx,container,title='توقيعك'){
 const c=elem('canvas');c.className='clean-task-ink';c.setAttribute('aria-label','مساحة '+title);c.width=900;c.height=300;const wrap=elem('section',null,'clean-task-signature');wrap.append(elem('strong',title),c);container.append(wrap);const pad=ctx.signature(c,{onChange:()=>ctx.setDirty?.(true)});wrap.append(button('مسح التوقيع',()=>pad.clear()));return {ink(){const ink=pad.vector();if(!ink?.strokes?.length||ink.legacy)throw Error('ارسم توقيعك الشخصي أولًا.');return ink},clear(){pad.clear()}};
}
function preview(ctx,r){const tile=button('',()=>ctx.pdf(pdfPath(r),taskTitle(r)));tile.classList.add('clean-task-pdf');const thumb=elem('span','PDF','clean-task-thumb');const info=elem('span',null,'clean-task-preview-label');info.append(elem('strong',r.cleanDocument?.kind==='weekly'?'معاينة السجل التراكمي':'معاينة المستند'),elem('small',approved(r)?'عرض الملف الرسمي':'عرض المستند الفعلي'));tile.append(thumb,info);tile.verified=new Promise(resolve=>{tile.onclick=async()=>{try{if(await ctx.pdf(pdfPath(r),taskTitle(r))===true){tile.dataset.actualPdf='true';resolve(true)}}catch(e){ctx.notice(e.message,'error')}};if(!r.cancelled&&ctx.thumbnail)void ctx.thumbnail(pdfPath(r),{record:r.id,version:r.version}).then(canvas=>{if(tile.isConnected&&canvas instanceof HTMLCanvasElement){thumb.replaceChildren(canvas);tile.dataset.actualPdf='true';resolve(true)}}).catch(()=>{})});return tile}
function modal(root,title){const d=elem('dialog',null,'clean-task-dialog');const close=button('رجوع',()=>d.close());d.append(heading(title),close);root.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d}
async function formalCancel(root,ctx,r,onDone){
 if(ctx.me.role!=='manager'||!formalAbsence(r))return;
 const d=modal(root,'الإلغاء الرسمي للمساءلة'),info=elem('p','جارٍ التحقق من الأصل الرسمي…','muted');d.append(info);const common={expectedAccount:ctx.me.id,record:r.id,version:r.version},path='staff-ledger/formal-cancel-absence';
 try{const plan=await write(ctx,path,{...common,checkOnly:true});if(plan.existing&&plan.formalCancellation){info.textContent='سبق إلغاء هذه المساءلة رسميًا؛ الأصل محفوظ.';d.append(button('معاينة قرار الإلغاء',()=>ctx.pdf('records/'+enc(plan.formalCancellation.id)+'/pdf?version='+enc(plan.formalCancellation.version),'قرار الإلغاء الرسمي')));return}if(!plan.allowed||plan.original!==r.id||plan.originalVersion!==r.version||!plan.preservesFact||!plan.preservesWaiting||!plan.preservesOriginal)throw Error('تعذر التحقق من أثر الإلغاء الرسمي.');info.textContent='تحفظ واقعة الغياب والانتظار والنسخة الرسمية السابقة؛ يصدر قرار إلغاء منفصل موقع من المدير.';const reason=dirty(ctx,area(500,'سبب الإلغاء الرسمي'));d.append(label('سبب الإلغاء الرسمي',reason));const pad=signature(ctx,d,'توقيع المدير على قرار الإلغاء');d.append(action('تأكيد الإلغاء الرسمي وحفظ القرار',async()=>{if(!reason.value.trim())throw Error('اكتب سبب الإلغاء الرسمي.');const result=await write(ctx,path,{...common,reason:reason.value.trim(),confirmed:true,ink:pad.ink()});if(result.original!==r.id||!result.record?.id||!result.record.approval)throw Error('لم يتأكد إصدار قرار الإلغاء.');ctx.setDirty?.(false);d.close();ctx.notice('تم إصدار قرار الإلغاء الرسمي؛ الأصل والوقائع محفوظة.','success');ctx.task(result.record.id)},ctx,true,e=>info.textContent=e));}catch(e){info.textContent=e.message}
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
function menu(root,ctx,r,refresh){const box=elem('details',null,'clean-task-menu');const trigger=elem('summary','⋮');trigger.setAttribute('aria-label','خيارات المعاملة');box.append(trigger);const pop=elem('div',null,'clean-task-popup');pop.append(button('فتح السجل',()=>ctx.task(r.id)));if(!r.cancelled&&Number.isInteger(r.version))pop.append(button('معاينة الملف',()=>ctx.pdf(pdfPath(r),taskTitle(r))));if(ctx.me.role==='manager'&&!r.cancelled){
 if(formalAbsence(r))pop.append(button('إلغاء المساءلة رسميًا',()=>{box.open=false;void formalCancel(root,ctx,r,refresh)}));
 if(cancelledOfficial(r)){const ref=cancelledOfficial(r);pop.append(button('معاينة قرار الإلغاء',()=>ctx.pdf('records/'+enc(ref.id)+'/pdf?version='+enc(ref.version),'قرار الإلغاء الرسمي')));box.append(pop);return box;}
 const cleanRoute=r.paperAttendance||/^paper-attendance-[a-f0-9]{64}$/.test(r.id)?'hodoor':{meeting:'meeting',letter:'blank-letter',assignment:'assignment-letter',weekly:'weekly'}[r.cleanDocument?.kind];const edit=button('تعديل وإعادة التوقيع',()=>ctx.navigate(cleanRoute||'record-edit',cleanRoute?{id:r.id,edit:true}:{id:r.id}));edit.hidden=!cleanRoute;pop.append(edit);let checked=!!cleanRoute;box.addEventListener('toggle',()=>{if(box.open&&!checked){checked=true;void ctx.api(base(r)+'/reissue').then(x=>{if(box.isConnected&&x.id===r.id&&x.version===r.version)edit.hidden=false}).catch(()=>{})}});
 const canDelete=special(r)||r.paperAttendance||/^paper-attendance-[a-f0-9]{64}$/.test(r.id)||r.canDeleteRecord===true||r.canWithdrawAbsence===true||(r.canDeleteRecord===undefined&&!approved(r)&&!r.cancelled&&((/^absence-[a-f0-9]{64}$/.test(r.id)&&r.accountability)||(!r.student&&!r.accountability&&!r.paperAttendance&&!r.appreciation&&!/^(absence|waiting|paper-attendance|appreciation)-/.test(r.id))));
 if(canDelete)pop.append(button('حذف المعاملة',()=>{box.open=false;void cancellation(root,ctx,r,refresh)}));
 if(r.waitingDuty?.date)pop.append(button('فتح واقعة الغياب المرتبطة',()=>ctx.navigate('absence-day',{date:r.waitingDuty.date})));else if(/^waiting-/.test(r.id)&&validDate(taskDate(r)))pop.append(button('عرض غياب اليوم',()=>ctx.navigate('absence-day',{date:taskDate(r)})));if(approved(r))pop.append(elem('small','النسخة الرسمية محفوظة','muted'));
 }box.append(pop);return box}
function routeNotice(ctx,item){
 const p={date:validDate(item.date)?item.date:undefined,grade:item.grade,section:item.section,period:item.period,noticeId:item.kind.startsWith('period-followup-')?item.noticeId||item.id:undefined,student:item.student};
 if(['signature-request','signature-approval'].includes(item.kind)&&validId(item.id))return ctx.task(item.id,{notificationId:item.state==='new'?item.notificationId:undefined});
 if(['message','message-review'].includes(item.kind))return ctx.navigate('messages',{id:item.id});if(ctx.me.role==='parent')return ctx.navigate('parent-records',p);
 if(item.kind==='period-missing-submission')return ctx.navigate(ctx.me.role==='teacher'?'class-followup':'student-attendance',p);
 if(item.kind==='period-followup-reply'&&ctx.me.role==='teacher')return ctx.navigate('class-followup',p);
 if(item.kind.startsWith('period-followup-')||item.kind==='absence-review')return ctx.navigate('student-review',p);
 if(item.kind==='attendance-review')return ctx.navigate('student-attendance',p);
 return ctx.notice('الإشعار محفوظ؛ افتح السجل المختص من القائمة.','info');
}
function listView(root,ctx,route){
 if(ctx.me.role==='supervisor'){root.append(heading(route.name==='notifications'?'الإشعارات':'مهامي'),elem('p','بوابة المشرف مخصصة للاطلاع، ولا توجد فيها مهام تنفيذية حاليًا.','muted'),button('السجلات المصرح بها',()=>ctx.navigate('supervisor-records')));return}
 let active=true,busy=false,selected=route.params?.group||'mine',nextTimer,fp='',last;
 const header=heading(route.name==='notifications'?'الإشعارات':'مهامي'),count=elem('p','','muted'),tabs=elem('div',null,'clean-task-tabs'),list=elem('div',null,'clean-task-list');
 root.append(header,count,tabs,list);header.append(button('تحديث',()=>load(true)));
 const groupNames={mine:ctx.me.role==='manager'?'تنتظرني':'تحتاج توقيعك',outgoing:ctx.me.role==='manager'?'بانتظار الآخرين':'بانتظار الإجراء التالي',completed:'مكتملة'};
 const isBell=route.name==='notifications';
 const groups=rows=>Object.fromEntries(Object.keys(groupNames).map(g=>[g,rows.filter(r=>(r.group|| (r.approved||r.approval?'completed':r.next||r.canApprove?'mine':'outgoing'))===g&&!r.cancelled)]));
 function openItem(item){return action('فتح المعاملة',async()=>{if(!['signature-request','signature-approval'].includes(item.kind)&&item.state==='new'&&item.notificationId)try{await ctx.api('notification-opened',{method:'POST',body:{account:ctx.me.id,notificationId:item.notificationId}})}catch{}routeNotice(ctx,item)},ctx)}
 function notificationCard(i){const card=elem('article',null,'card clean-task-card');card.dataset.notificationState=i.state||'new';if(['signature-request','signature-approval'].includes(i.kind))card.dataset.recordId=i.id;const title=i.documentTitle||notifLabels[i.kind]||'إشعار مدرسي';const k=i.state==='completed'?'complete':i.state==='new'?'new':'pending';const open=openItem(i);open.classList.add('clean-task-open');open.textContent=title;card.addEventListener('click',e=>{if(!e.target.closest('button,details,a'))open.click()});card.append(open,badge(k==='complete'?'مكتمل':k==='new'?'جديد':'بانتظار الإجراء',k));if(i.documentDate||i.date)card.append(elem('small',dateLabel(i.documentDate||i.date),'muted'));if(dutyText(i))card.append(elem('small',dutyText(i)));return card}
 function taskCard(r){const card=elem('article',null,'card clean-task-card');card.dataset.recordId=r.id;card.dataset.taskGroup=r.group||'';const open=button(taskTitle(r),()=>((approved(r)||r.group==='completed')&&Number.isInteger(r.version)?ctx.pdf(pdfPath({...r,approved:true}),taskTitle(r)):ctx.task(r.id)));open.classList.add('clean-task-open');card.addEventListener('click',e=>{if(!e.target.closest('button,details,a'))open.click()});card.append(open,badge(cancelledOfficial(r)?'ملغاة رسميًا':approved(r)||r.group==='completed'?'مكتمل':r.group==='mine'||r.next||r.canApprove?'تنتظرني':'بانتظار الآخرين',approved(r)||r.group==='completed'?'complete':'pending'));
 const detail=[dateLabel(taskDate(r)),dutyText(r),r.recordNumber?'المعاملة '+r.recordNumber:'',r.participants?.length===1?r.participants[0].name:r.nextLabel||''].filter(Boolean);if(detail.length)card.append(elem('small',detail.join(' · '),'muted'));if(r.participantCount)card.append(elem('p',r.signed+' من '+r.participantCount+' توقيع'));
 if(ctx.me.role==='manager'&&r.group==='outgoing'){if(r.canRemind)card.append(action('تذكير',async()=>{const result=await write(ctx,/^(absence|waiting)-/.test(r.id)?'staff-ledger/remind':'task-remind',{expectedAccount:ctx.me.id,record:r.id,version:r.version,slot:r.nextSlot});if(!result.queued)throw Error('لم يتأكد تسجيل التذكير');ctx.notice(result.duplicate?'سبق تسجيل تذكير حديث':'تم تسجيل التذكير في البوابة','success')},ctx));if(r.canSignInPerson)card.append(button('توقيع حضوري',()=>ctx.task(r.id,{inPerson:true})));}
 if(ctx.me.role==='manager')card.append(menu(root,ctx,r,()=>load(true)));return card}
 function render(data,rs,workflow=[]){if(!active||!root.isConnected)return;count.textContent=(data.unfinishedCount??data.items.filter(x=>x.state!=='completed').length)+' غير منجز';last={data,rs,workflow};
  if(isBell){tabs.hidden=true;list.replaceChildren(...data.items.map(notificationCard));if(!list.childElementCount)list.append(elem('p','لا توجد إشعارات.','muted'));return}
  const gg=groups(rs);for(const w of workflow.filter(x=>x.status==='parent-notified'))gg.outgoing.push({id:w.id,noticeId:w.id,kind:'period-followup-outgoing',date:w.date||today(),period:w.period,student:w.student,state:'pending',_notice:true});for(const i of data.items.filter(x=>!['signature-request','signature-approval'].includes(x.kind)&&x.actionRequired)){gg[i.state==='completed'?'completed':'mine'].push({...i,_notice:true})}
  tabs.replaceChildren();for(const [g,name] of Object.entries(groupNames)){const b=button('',()=>{selected=g;render(data,rs,workflow)});b.setAttribute('aria-pressed',String(selected===g));b.append(elem('strong',gg[g].length),elem('span',name));tabs.append(b)}list.replaceChildren(...(gg[selected]||gg.mine).map(r=>r._notice?notificationCard(r):taskCard(r)));if(!list.childElementCount)list.append(elem('p','لا توجد معاملات في هذه القائمة.','muted'));
 }
 async function load(force=false){if(!active||busy||document.hidden||!navigator.onLine||(!force&&root.querySelector('details[open],dialog[open]')))return;busy=true;try{await verify(ctx);const [data,rawRows,teacherTasks,workflowData]=await Promise.all([ctx.api('notification-timeline'),isBell?Promise.resolve([]):ctx.api(ctx.me.role==='manager'?'records?taskView=1':'records'),!isBell&&ctx.me.role==='teacher'?ctx.api('teacher-tasks'):Promise.resolve(null),!isBell&&ctx.me.role==='manager'?ctx.api('attendance/period-workflow?date='+enc(today())).catch(()=>({items:[]})):Promise.resolve({items:[]})]);const workflow=workflowData?.items||[];const projections=new Map((teacherTasks?.items||[]).filter(x=>x.kind==='record').map(x=>[x.record,x]));const rs=Array.isArray(rawRows)?rawRows.map(r=>{const t=projections.get(r.id);return t?{...r,...t,id:r.id,group:t.state==='pending'?'mine':t.state==='completed'?'completed':'outgoing'}:r}):rawRows;await verify(ctx);if(!Array.isArray(data?.items)||!Array.isArray(rs))throw Error('تعذر تحميل القائمة');const next=JSON.stringify([data,rs,workflow]);if(next!==fp||force||!last){fp=next;render(data,rs,workflow)}}catch(e){if(e.name!=='AbortError'&&force)ctx.notice(e.message||'تعذر تحديث القائمة','error')}finally{busy=false}}
 void load(true);nextTimer=setInterval(()=>load(false),10000);return()=>{active=false;clearInterval(nextTimer)}
}
async function recordView(root,ctx,route){
 const id=route.params?.id||route.params?.record;if(!validId(id))throw Error('مرجع المعاملة غير صحيح.');
 let current=await ctx.api('records/'+enc(id));await verify(ctx);if(current.id!==id)throw Error('المعاملة غير مطابقة.');if(route.params?.notificationId)void ctx.api('notification-opened',{method:'POST',body:{account:ctx.me.id,notificationId:route.params.notificationId}}).catch(()=>{});
 let active=true,dirtyForm=false,witness=null,autoWitness=[true,'true','1'].includes(route.params?.inPerson),polling=false,autoFormal=[true,'true','1'].includes(route.params?.formalCancel);
 const markDraft=e=>{if(e.type!=='pointerdown'||e.target.tagName==='CANVAS')dirtyForm=true};root.addEventListener('input',markDraft);root.addEventListener('change',markDraft);root.addEventListener('pointerdown',markDraft);
 const errors=elem('p',null,'clean-task-error');errors.setAttribute('role','alert');
 const err=m=>{errors.textContent=m;ctx.notice(m,'error')};
 const refresh=()=>ctx.navigate('task',{id});
 async function completed(result){if(!result||result.id!==id)throw Error('تعذر تأكيد الحفظ');ctx.setDirty?.(false);dirtyForm=false;ctx.notice(approved(result)?'تم التوقيع والحفظ — مكتمل':'تم حفظ الإجراء وإرساله','success');render(result)}
 const signable=(r,s,pv)=>{const form=elem('div',null,'panel clean-task-form');const a=r.accountability,pa=r.paperAttendance;const needsReply=!!a&&s.role==='teacher',needsTime=!!pa&&['arrival','departure'].includes(s.id);
  let reply,files,time;if(needsTime){time=dirty(ctx,input('time'));form.append(label('وقت '+(s.id==='arrival'?'الحضور':'الانصراف'),time))}
  if(needsReply){reply=dirty(ctx,area(2000,'اكتب إفادتك هنا'));files=fileControl(ctx);form.append(label('الإفادة (اختياري)',reply),files.root)}
  const pad=signature(ctx,form,slotPurpose(r,s));
  form.append(action(needsTime?(s.id==='arrival'?'حفظ توقيع الحضور':'حفظ توقيع الانصراف وإرسال للمدير'):(pa&&s.role==='manager'?'توقيع واعتماد سجل الحضور':special(r)&&r.cleanDocument.kind==='weekly'&&s.role==='manager'?'توقيع واعتماد المتابعة':'حفظ التوقيع وإرسال'),async()=>{
    if(pv.dataset.actualPdf!=='true')throw Error('افتح معاينة المستند الفعلي أولًا.');const b={version:r.version,slot:s.id,ink:pad.ink(),method:'remote',size:1};if(needsReply){b.reply=reply.value.trim();b.replyAttachments=await files.data()}if(needsTime){if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time.value))throw Error('حدد الوقت الفعلي أولًا.');b.attendanceTime=time.value}
    let res=await write(ctx,base(r)+'/sign',b);if(pa&&s.role==='manager'&&!approved(res)&&!missing(res).length){try{res=await write(ctx,base(r)+'/approve',{version:res.version})}catch(e){ctx.setDirty?.(false);render(res);err('تم حفظ التوقيع؛ تعذر اعتماد السجل، يمكنك إعادة محاولة الاعتماد.');return}}
    await completed(res)
  },ctx,true,err));return form
 };
 async function closeWitness(){if(witness){const x=witness;witness=null;if(x.challenge)try{await write(ctx,x.closePath,{challenge:x.challenge})}catch{}x.dialog.close();dirtyForm=false;ctx.setDirty?.(false)}}
 async function openWitness(r,s,person){
  if(ctx.me.role!=='manager'||!eligible(r).some(x=>x.id===s.id&&x.role==='teacher'))return;
  if(witness)return;
  const d=modal(root,'توقيع حضوري — '+person);const close=d.querySelector('button');close.onclick=()=>void closeWitness();d.addEventListener('cancel',e=>{e.preventDefault();void closeWitness()});
  const info=elem('p','جارٍ مطابقة المعلم والمستند…','muted');d.append(info);
  const qpath='in-person/records/'+enc(id)+'/witness?version='+r.version+(special(r)?'&slot='+enc(s.id):''),closePath='in-person/records/'+enc(id)+'/witness/close?version='+r.version+(special(r)?'&slot='+enc(s.id):'');
  const state={dialog:d,closePath,challenge:null};witness=state;
  try{
   const x=await ctx.api(qpath);await verify(ctx);if(witness!==state||!active)return;
   if(!x.ready||x.version!==r.version||x.slot!==s.id||x.teacher!==s.account||!/^[a-f0-9]{64}$/.test(x.challenge))throw Error('تعذر مطابقة المعلم المطلوب.');
   state.challenge=x.challenge;info.textContent=taskTitle(r)+' · '+dateLabel(taskDate(r));const pv=preview(ctx,r);d.append(pv);
   const form=elem('div',null,'clean-task-form');d.append(form);let reply,files,time;
   if(r.accountability){reply=dirty(ctx,area(2000,'إفادة المعلم'));files=fileControl(ctx);form.append(label('الإفادة (اختياري)',reply),files.root)}
   if(r.paperAttendance&&['arrival','departure'].includes(s.id)){time=dirty(ctx,input('time'));form.append(label('وقت '+(s.id==='arrival'?'الحضور':'الانصراف'),time))}
   const pad=signature(ctx,form,'المعلم يرسم توقيعه بنفسه');const consent=input('checkbox');consent.required=true;form.append(label('أشهد أن المعلم حاضر ووقع أمامي',consent));
   form.append(action('حفظ التوقيع والعودة',async()=>{if(pv.dataset.actualPdf!=='true')throw Error('افتح معاينة المستند الفعلي أولًا.');if(!consent.checked)throw Error('أكد حضور المعلم وتوقيعه أمامك.');const b={challenge:state.challenge,version:r.version,slot:s.id,teacher:s.account,consent:true,attested:true,ink:pad.ink()};
    if(reply){b.reply=reply.value.trim();b.replyAttachments=await files.data()}if(time){if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time.value))throw Error('حدد الوقت الفعلي');b.attendanceTime=time.value}
    const res=await write(ctx,qpath,b);witness=null;d.close();await completed(res)
   },ctx,true,e=>{info.textContent=e;ctx.notice(e,'error')}));
  }catch(e){info.textContent=e.message}
 }
 function decisionForm(r,pv){
  const box=elem('section',null,'panel clean-task-form'),a=r.accountability;box.append(elem('h3','قرار المدير'));
  const decision=dirty(ctx,options([['','اختر القرار'],['accept','قبول العذر'],['reject','رفض العذر']])),classification=dirty(ctx,options([['','اختر نوع الغياب'],['إجازة مرضية','إجازة مرضية'],['إجازة اضطرارية','إجازة اضطرارية'],['إجازة مرافق مريض','إجازة مرافق مريض'],['إجازة رياضية','إجازة رياضية'],['غياب بعذر','غياب بعذر'],['غياب دون عذر','غياب دون عذر']]));
  const needsReason=a.approvalContract==='classified-signature-v2';const reason=dirty(ctx,area(500,'سبب الرفض')),reasonLabel=label('سبب الرفض (إلزامي)',reason);reasonLabel.hidden=true;
  decision.addEventListener('change',()=>{const reject=decision.value==='reject';classification.value=reject?'غياب دون عذر':'';classification.disabled=reject;reasonLabel.hidden=!reject||!needsReason});
  box.append(label('قبول أو رفض',decision),label('تصنيف الغياب',classification),reasonLabel);
  const pad=signature(ctx,box,'التوقيع النهائي للمدير');box.append(action('حفظ القرار واعتماد المساءلة',async()=>{
   if(pv.dataset.actualPdf!=='true')throw Error('افتح معاينة المستند الفعلي أولًا.');if(!decision.value||!classification.value)throw Error('اختر القرار وتصنيف الغياب.');const rejected=decision.value==='reject';if(rejected&&needsReason&&!reason.value.trim())throw Error('اكتب سبب رفض العذر.');
   const b={version:r.version,decision:{accepted:!rejected,classification:classification.value,ink:pad.ink(),...(rejected&&needsReason?{reason:reason.value.trim()}:{})}};
   await completed(await write(ctx,base(r)+'/approve',b))
  },ctx,true,err));return box
 }
 function supervisorReview(r){
  const b=button('توقيع الاطلاع',()=>{const d=modal(root,'إثبات اطلاع المشرف');const name=dirty(ctx,input('text'));name.maxLength=150;d.append(label('اسم المشرف',name));const pad=signature(ctx,d,'توقيع المشرف');const reqId=crypto.randomUUID();d.append(action('حفظ الاطلاع',async()=>{if(!name.value.trim())throw Error('اكتب اسم المشرف.');await write(ctx,base(r)+'/supervisor-reviews',{requestId:reqId,version:r.version,expectedAccount:ctx.me.id,name:name.value.trim(),ink:pad.ink()});ctx.setDirty?.(false);d.close();ctx.notice('تم حفظ إثبات الاطلاع دون تعديل الأصل','success');render(r)},ctx,true,err));d.addEventListener('close',()=>{dirtyForm=false;ctx.setDirty?.(false)},{once:true})});return b
 }
 async function supervisorProofs(r,root){try{const data=await ctx.api(base(r)+'/supervisor-reviews');if(!active||current!==r||!root.isConnected||data.record!==r.id||data.account!==ctx.me.id||data.role!==ctx.me.role||data.school!==ctx.me.school||!Array.isArray(data.rows)||!data.rows.length)return;const box=elem('section',null,'panel clean-task-proof');box.append(elem('h3','إثباتات اطلاع المشرف'));for(const proof of data.rows){box.append(elem('p',proof.declaredName+' · إصدار '+proof.version),button('معاينة إثبات الاطلاع',()=>ctx.pdf(base(r)+'/supervisor-reviews/'+enc(proof.id)+'/pdf','إثبات اطلاع المشرف')))}root.append(box)}catch{}}
 async function evidence(f){if(!f?.data||!['application/pdf','image/jpeg','image/png'].includes(f.type))throw Error('المرفق غير متاح.');const bytes=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0));const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(digest!==f.sha)throw Error('تعذر التحقق من المرفق الأصلي.');await ctx.previewBytes(bytes,f.name,f.type)}
 function render(r){
  if(!active||!root.isConnected)return;current=r;root.replaceChildren();const title=heading(taskTitle(r),[dateLabel(taskDate(r)),dutyText(r)].filter(Boolean).join(' · '));root.append(title,errors);errors.textContent='';
  if(r.cancelled){root.append(elem('p','معاملة ملغاة. الأصل وسجل الإجراءات محفوظان.','muted'));for(const h of r.history||[])if(h.snapshot?.approval)root.append(button('معاينة الملف الرسمي السابق · '+h.snapshot.version,()=>ctx.pdf(base(r)+'/pdf?version='+h.snapshot.version,'النسخة الرسمية السابقة')));return}
  if(ctx.me.role==='manager')title.append(menu(root,ctx,r,refresh));const pv=preview(ctx,r);root.append(pv);if(ctx.me.role==='supervisor'){const own=ownSlot(r,ctx.me,route.params?.slot);if(!approved(r)&&own){root.append(signable(r,own,pv));return}root.append(badge(approved(r)?'ملف رسمي':'قيد الإجراء',approved(r)?'complete':'pending'),supervisorReview(r));void supervisorProofs(r,root);return}if(r.accountability){const a=r.accountability;const info=elem('div',null,'clean-task-info');if(a.teacherName)info.append(elem('strong',a.teacherName));if(a.to&&a.to!==a.from)info.append(elem('p','إلى '+dateLabel(a.to)));if(typeof a.reply==='string')info.append(elem('p','إفادة المعلم: '+(a.reply||'لم يضف إفادة')));for(const f of a.attachments||[])info.append(action('معاينة المرفق: '+f.name,()=>evidence(f),ctx));if(a.decision)info.append(elem('p','القرار: '+a.decision));root.append(info)}
  if(approved(r)){const ref=cancelledOfficial(r);root.append(badge(ref?'ملغاة رسميًا — الأصل محفوظ':'مكتمل','complete'));if(ref)root.append(button('معاينة قرار الإلغاء الرسمي',()=>ctx.pdf('records/'+enc(ref.id)+'/pdf?version='+enc(ref.version),'قرار الإلغاء الرسمي')));if(ctx.me.role==='manager'&&!r.paperAttendance)void supervisorProofs(r,root);return}
  const own=ownSlot(r,ctx.me,route.params?.slot);if(own){root.append(signable(r,own,pv));return}
  if(ctx.me.role==='manager'){
   if(!missing(r).length){if(r.accountability)root.append(decisionForm(r,pv));else if(!special(r)||r.cleanDocument.completion==='manager-approval')root.append(action('اعتماد المستند',async()=>completed(await write(ctx,base(r)+'/approve',{version:r.version})),ctx,true,err));else root.append(elem('p','جارٍ اكتمال الأرشفة وفق التواقيع الفعلية.'));return}
   const panel=elem('section',null,'panel clean-task-people');panel.append(elem('h3','التوقيعات'));
   const namesPromise=Promise.all([ctx.api('staff-directory').catch(()=>[]),ctx.api('paper-attendance').catch(()=>({teachers:[]}))]).then(([basic,paper])=>{const arr=Array.isArray(basic)?basic:basic?.accounts||[];return [...(paper.teachers||[]),...arr.filter(x=>!(paper.teachers||[]).some(p=>p.id===x.id))]});
   void namesPromise.then(roster=>{if(!active||!panel.isConnected||current!==r)return;for(const s of r.slots){const card=elem('article',null,'card clean-task-person'),name=displaySlot(r,s,Array.isArray(roster)?roster:roster?.accounts);card.append(elem('strong',name),elem('small',slotPurpose(r,s)),badge(s.ink?'تم التوقيع':'بانتظار التوقيع',s.ink?'complete':'pending'));if(!s.ink&&s.role==='teacher'&&eligible(r).some(x=>x.id===s.id)){card.append(button('توقيع حضوري',()=>void openWitness(r,s,name)),action('تذكير',async()=>{const result=await write(ctx,/^(absence|waiting)-/.test(id)?'staff-ledger/remind':'task-remind',{expectedAccount:ctx.me.id,record:id,version:r.version,slot:s.id});if(!result.queued)throw Error('لم يتأكد تسجيل التذكير');ctx.notice(result.duplicate?'سبق تسجيل تذكير حديث':'تم تسجيل التذكير','success')},ctx))}panel.append(card)}const next=eligible(r).find(s=>s.role==='teacher'&&(!route.params?.slot||s.id===route.params.slot));if(autoWitness&&next){autoWitness=false;void openWitness(r,next,displaySlot(r,next,Array.isArray(roster)?roster:roster?.accounts))}});
   root.append(panel);return
  }
  root.append(elem('p','تم تنفيذ المطلوب منك، وبانتظار المرحلة التالية.','muted'))
 }
 render(current);if(autoFormal&&ctx.me.role==='manager'){autoFormal=false;if(formalAbsence(current))void formalCancel(root,ctx,current,refresh);else ctx.notice('لا يتاح الإلغاء الرسمي لهذه النسخة.','warning')}const timer=setInterval(async()=>{if(!active||polling||dirtyForm||document.hidden||!navigator.onLine||document.querySelector('dialog[open]')||root.querySelector('button:disabled'))return;polling=true;try{const fresh=await ctx.api(base(current));await verify(ctx);if(active&&root.isConnected&&!dirtyForm&&fresh.id===id&&fresh.version!==current.version&&!document.querySelector('dialog[open]')&&!root.querySelector('button:disabled'))render(fresh)}catch(e){if(active&&!dirtyForm&&[401,403,404].includes(e.status)){root.replaceChildren(heading('المعاملة غير متاحة'),button('رجوع',()=>ctx.back()));active=false}}finally{polling=false}},10000);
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
 const directory=await ctx.api('paper-attendance');await verify(ctx);const teachers=directory.teachers||[];
 const form=elem('section',null,'panel clean-task-form'),pick=dirty(ctx,options([['','اختر المعلم'],...teachers.map(x=>[x.id||x.account,x.name||'معلم'])])),day=dirty(ctx,input('date',validDate(route.params?.date)?route.params.date:new Date(today()+'T12:00:00Z').getUTCDay()<5?today():'')),notes=dirty(ctx,area(400,'ملاحظة، إن وجدت')),status=elem('p',null,'clean-task-error');form.append(label('اسم المعلم',pick),label('تاريخ الحضور',day),label('ملاحظات (اختياري)',notes),status);if(!day.value)form.insertBefore(elem('p','اليوم عطلة أسبوعية؛ اختر تاريخ يوم الدوام المطلوب.','muted'),status);
 form.append(action('إرسال طلب تسجيل الدخول والخروج',async()=>{if(!pick.value||!validDate(day.value)||new Date(day.value+'T12:00:00Z').getUTCDay()>4)throw Error('اختر المعلم وتاريخ يوم دوام فعلي (الأحد إلى الخميس).');const res=await write(ctx,'paper-attendance',{teacher:pick.value,date:day.value,recipient:'مدير المدرسة',notes:notes.value.trim()});if(!res.id)throw Error('تعذر التأكد من إرسال الطلب.');ctx.setDirty?.(false);ctx.notice('تم إرسال طلب الحضور للمعلم','success');ctx.task(res.id)},ctx,true,e=>status.textContent=e));root.append(form);
 const records=await ctx.api('records?taskView=1');if(!root.isConnected)return;const paper=records.filter(r=>/تعطل حضوري/.test(taskTitle(r)));if(paper.length){root.append(elem('h3','الطلبات المسجلة'));for(const r of paper){const c=elem('article',null,'card clean-task-card');c.append(button(taskTitle(r)+' · '+dateLabel(taskDate(r)),()=>ctx.task(r.id)),badge(r.group==='completed'?'مكتمل':'قيد الإجراء',r.group==='completed'?'complete':'pending'),menu(root,ctx,r,()=>ctx.navigate('hodoor')));root.append(c)}}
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
  if(c.dayDecision==='absent'||c.dailyRelease){b.append(elem('p',c.dayDecision==='absent'?'غياب اليوم الكامل':'إفادة عن غياب اليوم'));if(c.dailyRelease)b.append(button('معاينة سجل الغياب PDF',()=>ctx.pdf('attendance/parent-daily.pdf?'+new URLSearchParams({date:d,student:c.student,expectedAccount:ctx.me.id}),'سجل غياب الطالب')));
   const rep=c.absenceReply;if(!rep)b.append(action('فتح طلب الإفادة',()=>apply(()=>write(ctx,'attendance/absence-seen',{student:c.student,date:d})),ctx,true));else if(rep.status==='seen'){
    const box=elem('section',null,'clean-task-form'),body=dirtyField(area(4000,'سبب الغياب')),files=fileControl(ctx);files.root.addEventListener('change',mark);box.append(label('سبب الغياب',body),files.root,action('إرسال الإفادة للمدير',()=>apply(async()=>{const attachments=await files.data();if(!body.value.trim()&&!attachments.length)throw Error('أضف إفادة أو مرفقًا');await write(ctx,'attendance/absence-reply',{student:c.student,date:d,body:body.value,attachments});ctx.notice('أرسلت الإفادة للمراجعة','success')}),ctx,true));b.append(box)
   }else b.append(badge(workflowStates[rep.status]||'محفوظ',rep.status==='approved'?'complete':'pending'),elem('p',rep.decision_reason||''));
  }
  for(const s of c.slots||[]){const lesson=elem('section',null,'panel clean-task-lesson');lesson.append(elem('strong','الحصة '+s.period+' · '+(s.subject||'')),badge(types[s.status]||'لم يرصد',s.status==='present'?'complete':'pending'));for(const [k,labelText] of Object.entries(fields))if(s.followup?.[k])lesson.append(elem('small',labelText+': '+(types[s.followup[k]]||s.followup[k])));b.append(lesson)}
  if(!c.slots?.length)b.append(elem('p','لا يوجد سجل مرصود لهذا اليوم.','muted'));return b
 }
 function followup(x,d){
  const b=elem('article',null,'card clean-task-student');b.dataset.noticeId=x.id;b.append(elem('h3',(x.studentName||'الطالب')+' · الحصة '+x.period),badge(workflowStates[x.status]||'متابعة',x.status==='forwarded'?'complete':'pending'));
  for(const [k,v] of Object.entries(x.fields||{}))if(Object.hasOwn(fields,k)&&['string','number'].includes(typeof v)&&v!=='')b.append(elem('p',fields[k]+': '+(types[v]||v)));
  if(x.parentReply)b.append(elem('p','رد ولي الأمر: '+(x.parentReply.body||'')));
  for(const f of x.parentReply?.attachments||[])if(f.id)b.append(button('معاينة المرفق: '+f.name,()=>ctx.pdf('attendance/period-workflow/files/'+enc(x.id)+'/'+enc(f.id),f.name)));
  if(x.status==='parent-notified'){
   const body=dirtyField(area(2000,'اكتب ردك')),files=fileControl(ctx,{limit:2,bytes:4*1024*1024}),form=elem('div',null,'clean-task-form');files.root.addEventListener('change',mark);form.append(label('رد ولي الأمر',body),files.root);let pad;if(x.requiresSignature){pad=signature(ctx,form,'توقيع ولي الأمر');form.addEventListener('pointerdown',e=>{if(e.target.tagName==='CANVAS')mark()})}
   form.append(action('إرسال الرد للمدير',()=>apply(async()=>{const extra={body:body.value.trim(),attachments:await files.data()};if(x.requiresSignature)extra.signature=pad.ink();await write(ctx,'attendance/period-workflow',{action:'parent-reply',date:x.date||d,grade:x.grade,section:x.section,period:x.period,noticeId:x.id,...extra});ctx.notice('تم إرسال الرد للمراجعة','success')}),ctx,true));b.append(form)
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
