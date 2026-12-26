import {positionPopup} from './popup.js';
import {calendarParts,isolatedDate,todayISO} from './dates.js';
/* Clean, same-document manager absence workflow. No legacy or hidden forms. */
const dayMs=86400000;
const names=new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'Asia/Riyadh'});
const ar=value=>String(value).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
const parts=calendarParts;
const hijri=day=>validDay(day)?isolatedDate(day):'غير محدد';
const shift=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*dayMs).toISOString().slice(0,10);
const weekday=day=>new Date(day+'T12:00:00Z').getUTCDay();
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
const workingDay=d=>validDay(d)&&weekday(d)<5;
const today=todayISO;
const dayLabel=d=>validDay(d)?names.format(new Date(d+'T12:00:00Z'))+' — '+hijri(d):'غير محدد';
const inTerm=(d,t)=>validDay(d)&&(!t?.from||d>=t.from)&&(!t?.to||d<=t.to);
export function defaultAbsenceDay(now,term){
 let start=now;if(!inTerm(start,term))return '';
 while(!workingDay(start)){start=shift(start,1);if(!inTerm(start,term))return '';}
 return start;
}
export function absenceDateError(from,to,term){
 if(!inTerm(from,term)||!inTerm(to,term))return 'اختر تاريخًا ضمن الفصل الدراسي المفعّل.';
 if(from>to)return 'تاريخ النهاية قبل البداية.';
 if(shift(from,5)<=to)return 'الفترة تشمل عطلة أسبوعية؛ سجّل أيام الدوام فقط في كل طلب.';
 for(let d=from;d<=to;d=shift(d,1))if(!workingDay(d))return 'الجمعة والسبت عطلة أسبوعية؛ اختر أيام الدوام فقط.';
 return '';
}
const E=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const B=(text,fn,cls='btn')=>{const b=E('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;};
const section=(title,cls='panel')=>{const n=E('section',cls);if(title)n.append(E('h2','',title));return n};
const empty=(text)=>E('p','muted absence-empty',text);
const enc=encodeURIComponent;
const query=obj=>new URLSearchParams(obj).toString();
const post=(ctx,path,body)=>ctx.api(path,{method:'POST',body});
const report=(ctx,kind,filter={})=>'staff-ledger/archive.pdf?'+query({kind,...filter,expectedAccount:ctx.me.id});
const blankPdf='staff-ledger/preview-template.pdf?kind=accountability';
const docPdf=d=>'records/'+enc(d.id)+(d.approved?'/pdf?version=':'/preview-pdf?version=')+d.version;
const approved=e=>e?.draft?.approved===true;
const events=t=>(t.events||[]).filter(e=>!e.accountabilityCancelled);
const roster=data=>data.roster||data.teachers||[];
const draftState=d=>{if(!d)return 'غير مرتبطة بمستند';if(d.approved)return 'مكتملة';const s=d.signers?.find(x=>x.role==='teacher');return s?.state==='signed'?(d.signatureOnly?'موقعة':'وقّع المعلم — بانتظار إجراء المدير'):s?.state==='opened'?'فتح المعلم ولم يوقّع':'بانتظار التوقيع'};
const nameOf=(data,id,ctx)=>id===ctx.me.id?'مدير المدرسة':data.names?.[id]||roster(data).find(x=>x.id===id)?.name||'معلم غير متاح';
const errorText=e=>/Invalid teacher|Teacher unavailable/.test(e.message||'')?'حساب المعلم غير متاح؛ راجع ملفه في الإعدادات.':/Overlapping absence/.test(e.message||'')?'يوجد غياب محفوظ لهذه الفترة؛ افتح سجل المعلم أولًا.':/Invalid|Forbidden|Account changed|Session/.test(e.message||'')?'تعذر الإجراء؛ تحقق من حسابك والتاريخ ثم أعد المحاولة.':e.message||'تعذر استكمال الإجراء، حاول مرة أخرى.';
const activeMounts=new WeakMap();
function life(root,ctx,route){
 const token={};activeMounts.set(root,token);return {root,ctx,route,live:()=>activeMounts.get(root)===token&&root.isConnected&&!ctx.signal?.aborted};
}
function display(view,title,body){
 if(!view.live())return;const content=E('div','absence-page');content.dataset.absenceView=view.route.name;content.append(E('h1','',title),body);view.root.replaceChildren(content);
}
function menuCard(title,sub,open,actions=[],thumbnail=null){
 const wrap=E('div','absence-card-shell'),card=B(title,open,'card absence-card');card.append(E('small','muted',sub));wrap.append(card);if(thumbnail){const holder=E('span','absence-thumb');holder.textContent='معاينة الملف';holder.setAttribute('aria-label','معاينة المستند');card.prepend(holder);thumbnail(holder);}
 if(actions.length){const options=E('details','absence-actions'),summary=E('summary','','⋮');summary.setAttribute('aria-label','خيارات '+title);options.append(summary);const menu=E('div','absence-menu');for(const [label,action,cls] of actions){menu.append(B(label,()=>{options.open=false;action()},'btn '+(cls||'')))}options.append(menu);positionPopup(options,summary,menu,{width:220});wrap.append(options);}
 return wrap;
}
let thumbQueue=Promise.resolve();function previewThumb(view,path){return holder=>{if(!view.ctx.thumbnail)return;const observe=()=>{thumbQueue=thumbQueue.catch(()=>{}).then(async()=>{if(view.live()&&holder.isConnected){const match=path.match(/^records\/([^/]+)\/(?:preview-pdf|pdf)\?version=(\d+)$/);const canvas=await view.ctx.thumbnail(path,match?{record:decodeURIComponent(match[1]),version:Number(match[2])}:{});if(view.live()&&holder.isConnected&&canvas instanceof HTMLElement){holder.replaceChildren(canvas);holder.dataset.actualPdf='1';}}}).catch(()=>{});};if(typeof IntersectionObserver==='function'){const observer=new IntersectionObserver(changes=>{if(changes.some(x=>x.isIntersecting)){observer.disconnect();observe()}},{rootMargin:'100px'});observer.observe(holder);view.ctx.signal?.addEventListener('abort',()=>observer.disconnect(),{once:true})}else queueMicrotask(observe);};}
function headerActions(...buttons){const n=E('div','row absence-top-actions');n.append(...buttons);return n;}
function statusBox(message){const dialog=E('dialog','absence-dialog');dialog.setAttribute('aria-label',message);dialog.append(E('h2','',message));document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});return dialog;}
async function confirmWithdrawal(view,t,e){
 const {ctx}=view,d=e.draft;if(!d?.id||!d.version||d.approved||!/^absence-[a-f0-9]{64}$/.test(d.id))return;
 const dialog=statusBox('حذف المساءلة؟'),desc=E('p','','جارٍ التحقق من أثر الحذف…'),submit=B('حذف المساءلة',()=>{},'btn danger'),cancel=B('تراجع',()=>dialog.close());submit.disabled=true;dialog.append(E('p','muted',t.name+' · '+dayLabel(e.from)),desc,headerActions(submit,cancel));dialog.showModal();
 let input={expectedAccount:ctx.me.id,record:d.id,version:d.version,reason:'إلغاء المساءلة بأمر المدير'},plan;
 try{
  try{plan=await post(ctx,'staff-ledger/withdraw-absence',{...input,checkOnly:true})}
  catch(err){if(err.status!==409||!/انتظار معتمد|الحضور|متابعة للحصة|مراسلة مرتبطة|تم تسليم متابعة|تغير الجدول|تعارض انتظار سابق|حساب المعلم الأصلي/.test(err.message||''))throw err;plan=await post(ctx,'staff-ledger/withdraw-absence',{...input,checkOnly:true,accountabilityOnly:true});}
  if(!view.live()||!dialog.open){if(dialog.open)dialog.close();return;}
  if(typeof plan.requiresFormal!=='boolean'||!Number.isInteger(plan.waitingCount))throw Error('لم يتأكد أثر الحذف');
  desc.textContent=plan.accountabilityOnly?'ستُحذف المساءلة فقط، ويبقى الغياب والانتظار وتواقيعه محفوظة. يمكنك إعادة إصدار المساءلة لاحقًا.':'سيُلغى الغياب وتكليفات الانتظار غير المعتمدة المرتبطة به. تبقى النسخ الرسمية والتواقيع السابقة محفوظة للتدقيق.';
  submit.disabled=false;
  submit.onclick=async()=>{submit.disabled=cancel.disabled=true;try{const result=await post(ctx,'staff-ledger/withdraw-absence',{...input,formal:plan.requiresFormal,...(plan.accountabilityOnly?{accountabilityOnly:true}:{})});if(result.record?.id!==d.id||!result.record.cancelled)throw Error('لم يتأكد الحذف');dialog.close();if(view.live()){ctx.notice(plan.accountabilityOnly?'تم حذف المساءلة فقط':'تم إلغاء الغياب والمساءلة','success');ctx.navigate(view.route.name==='absence-open'?'absence-open':'absence-teacher',view.route.name==='absence-open'?view.route.params:{teacher:t.id})}}catch(err){desc.textContent=errorText(err);cancel.disabled=false}};
 }catch(err){desc.textContent=errorText(err)}
}
async function openOriginalCancellation(view,c,t){
 const {ctx}=view;if(!c?.original||!Number.isInteger(c.originalVersion))return;
 try{if(view.live())await ctx.pdf('records/'+enc(c.original)+'/pdf?version='+c.originalVersion,'أصل المساءلة المعتمدة — '+t.name)}
 catch(err){ctx.notice(errorText(err),'error')}
}
const assignment=(ctx,id)=>ctx.authorityAssignment?.(id?{name:'task',params:{id}}:{name:'absence',params:{}})||null;
const assignedAction=(ctx,action,id)=>assignment(ctx,id)?.scope?.actions?.includes(action)||assignment(ctx)?.scope?.actions?.includes(action);
const mayIssue=ctx=>ctx.authority?ctx.authority.scope?.actions?.includes('issue'):!assignedAction(ctx,'issue');
const mayFill=ctx=>ctx.authority?mayIssue(ctx)||ctx.authority.scope?.actions?.includes('fill'):mayIssue(ctx)&&!assignedAction(ctx,'fill');
const mayApprove=(ctx,id)=>ctx.authority?ctx.authority.scope?.actions?.includes('approve'):!assignedAction(ctx,'approve',id);
const recordLocked=(ctx,id)=>!ctx.authority&&(assignedAction(ctx,'issue',id)||assignedAction(ctx,'approve',id));
function authorityPath(path,ctx){
 const u=new URL(path,'http://authority.local/'),p=u.pathname.replace(/^\//,'');
 if(p.startsWith('staff-ledger/')){const action=p.slice('staff-ledger/'.length);if(!['archive','archive.pdf','waiting-plan','batch-absence','preview-template.pdf'].includes(action))throw Error('هذا الإجراء غير متاح للتكليف');return 'authority-workspace/teacher-absence/'+(action==='waiting-plan'&&!mayIssue(ctx)?'prepare':action)+(u.search||'');}
 const match=p.match(/^records\/([a-zA-Z0-9_-]{1,128})\/(pdf|preview-pdf)$/);
 if(match){u.searchParams.set('id',match[1]);return 'authority-workspace/teacher-absence/'+match[2]+'?'+u.searchParams;}
 throw Error('هذا المسار خارج التكليف');
}
const scopedContexts=new WeakSet();
function authorityContext(ctx){
 if(!ctx.authority||scopedContexts.has(ctx))return ctx;
 const scoped=Object.create(ctx,{api:{value:(p,o)=>ctx.api(authorityPath(p,ctx),o)},pdf:{value:(p,t)=>ctx.pdf(authorityPath(p,ctx),t)},thumbnail:{value:ctx.thumbnail?(p,o)=>ctx.thumbnail(authorityPath(p,ctx),o):null}});scopedContexts.add(scoped);return scoped;
}
const readyForDecision=d=>d&&!d.approved&&d.signed===d.total&&d.total>0;
function taskOptions(view,t,e){
 const {ctx}=view,d=e.draft,options=[];
 if(e.accountabilityCancelled){if(e.formalCancellation?.id){const c=e.formalCancellation;options.push(['وثيقة الإلغاء الرسمي PDF',()=>ctx.pdf('records/'+enc(c.id)+'/pdf?version='+c.version,'الإلغاء الرسمي — '+t.name)]);if(c.original)options.push(['الأصل المعتمد محفوظ',()=>openOriginalCancellation(view,c,t)])}if(t.active&&!ctx.authority&&!recordLocked(ctx,e.formalCancellation?.original||d?.id))options.push(['إعادة إصدار المساءلة',()=>ctx.navigate('absence-new',{teacher:t.id,from:e.from,to:e.to})]);return options}
 if(d?.id){options.push(['معاينة PDF',()=>ctx.pdf(docPdf(d),'مساءلة غياب — '+t.name)]);if(ctx.authority||recordLocked(ctx,d.id)){if(readyForDecision(d)&&mayApprove(ctx,d.id))options.push(['اعتماد المساءلة',()=>ctx.task(d.id)]);return options}if(!d.approved){options.push(['فتح المساءلة',()=>ctx.task(d.id)]);options.push(['مراجعة إمكانية التعديل',()=>ctx.navigate('record-edit',{id:d.id})]);if(/^absence-[a-f0-9]{64}$/.test(d.id))options.push(['حذف المساءلة',()=>confirmWithdrawal(view,t,e),'danger']);}else{options.push(['مراجعة إمكانية التصحيح',()=>ctx.navigate('record-edit',{id:d.id})]);if(/^absence-[a-f0-9]{64}$/.test(d.id))options.push(['إلغاء رسمي',()=>ctx.navigate('task',{id:d.id,formalCancel:'1'}),'danger'])}}
 return options;
}
// Compact full-width transaction rows: the existing record opens directly, with its real signature states.
function transactionRow(title,sub,state,open,actions=[],status='new'){
 const wrap=E('div','absence-card-shell absence-transaction');wrap.dataset.status=status;
 const b=B('',open,'card absence-transaction-button'),copy=E('span','absence-transaction-copy');
 copy.append(E('strong','',title),E('small','',sub));b.append(copy,E('span','absence-transaction-state',state));wrap.append(b);
 if(actions.length){const menu=E('details','absence-actions'),summary=E('summary','','⋮');summary.setAttribute('aria-label','خيارات '+title);const opts=E('div','absence-menu');for(const [label,fn,cls] of actions)opts.append(B(label,()=>{menu.open=false;fn()},'btn '+(cls||'')));menu.append(summary,opts);positionPopup(menu,summary,opts,{width:220});wrap.append(menu);}
 return wrap;
}
const awaitingEvent=e=>!e.accountabilityCancelled&&!approved(e);
const awaitingWaiting=w=>w.documentCancelled===true||w.draft?.approved!==true;
function openDays(data){
 const days=new Set(data.dates||[]);for(const w of data.waiting||[])if(validDay(w.date))days.add(w.date);
 return [...days].filter(validDay).sort().reverse().map(date=>{
  const absences=roster(data).flatMap(t=>(t.events||[]).filter(e=>e.from<=date&&date<=e.to&&!e.accountabilityCancelled).map(e=>({t,e})));
  const waits=(data.waiting||[]).filter(w=>w.date===date);
  return {date,absences,waits,pending:absences.filter(({e})=>awaitingEvent(e)).length+waits.filter(awaitingWaiting).length};
 }).filter(x=>x.pending>0);
}
function compactList(){return E('div','absence-transaction-list');}
function eventCard(view,t,e,compact=false){
 const {ctx}=view,d=e.draft;
 if(compact){const s=d?.signers?.find(x=>x.role==='teacher'),state=e.accountabilityCancelled?'ملغاة — الأصل محفوظ':d?.approved?'تم التوقيع والاعتماد':draftState(d);
  const options=taskOptions(view,t,e);
  if(!ctx.authority&&!recordLocked(ctx,d.id)&&s?.next&&!d.approved){options.push(['توقيع حضوري',()=>ctx.task(d.id,{inPerson:true})]);if(s.canRemind)options.push(['تذكير المعلم',async()=>{try{await post(ctx,'staff-ledger/remind',{expectedAccount:ctx.me.id,record:d.id,version:d.version,slot:s.slot});ctx.notice('تم تسجيل التذكير','success')}catch(err){ctx.notice(errorText(err),'error')}}]);}
  const card=transactionRow('إفادة الغياب — '+t.name,dayLabel(e.from)+(e.to!==e.from?' إلى '+dayLabel(e.to):''),state,()=>d?.id&&!e.accountabilityCancelled?(d.approved||(ctx.authority||recordLocked(ctx,d.id))&&(!readyForDecision(d)||!mayApprove(ctx,d.id))?ctx.pdf(docPdf(d),'مساءلة غياب — '+t.name):ctx.task(d.id)):ctx.navigate('absence-event',{teacher:t.id,key:e.event_key}),options,e.accountabilityCancelled?'cancelled':d?.approved?'done':s?.state||'new');card.dataset.transactionKind='accountability';return card;}
 const card=menuCard(dayLabel(e.from),e.accountabilityCancelled?(e.formalCancellation?'ملغاة رسميًا — الأصل محفوظ':'المساءلة ملغاة — الغياب محفوظ'):draftState(e.draft),()=>ctx.navigate('absence-event',{teacher:t.id,key:e.event_key}),taskOptions(view,t,e),e.draft?.id?previewThumb(view,docPdf(e.draft)):e.formalCancellation?.id?previewThumb(view,'records/'+enc(e.formalCancellation.id)+'/pdf?version='+e.formalCancellation.version):null);
 const s=e.draft?.signers?.find(x=>x.role==='teacher');card.dataset.status=e.accountabilityCancelled?'cancelled':e.draft?.approved?'done':s?.state||'new';return card;
}
function waitingCard(view,data,w,compact=false){
 const {ctx}=view,title='الحصة '+ar(w.period)+' · الصف '+ar(w.grade)+' / '+w.section,d=w.draft,original=w.originalDocument,cancel=w.formalCancellation;
 const cancelled=w.documentCancelled===true,canReissue=!ctx.authority&&cancelled&&w.canReissueWaitingDocument===true&&original?.id;
 const state=w.calendarConflict?'للمراجعة التقويمية':cancelled?'مستند الانتظار ملغى — التكليف محفوظ':w.documentConflict?'مستند سابق محفوظ':draftState(d);
 const sub=[w.subject,nameOf(data,w.original,ctx)+' ← '+nameOf(data,w.cover,ctx),state].filter(Boolean).join(' · ');
 const opts=d?.id&&!cancelled?[['معاينة PDF',()=>ctx.pdf(docPdf(d),'انتظار — '+title)],['فتح التكليف',()=>d.approved||ctx.authority?ctx.pdf(docPdf(d),'انتظار — '+title):ctx.task(d.id)]]:[];
 if(!ctx.authority&&d?.approved&&!cancelled&&/^waiting-[a-f0-9]{64}$/.test(d.id))opts.push(['إلغاء المستند رسميًا',()=>ctx.navigate('task',{id:d.id,formalCancel:'1'}),'danger']);
 if(cancel?.id&&Number.isInteger(cancel.version))opts.push(['قرار الإلغاء الرسمي PDF',()=>ctx.pdf('records/'+enc(cancel.id)+'/pdf?version='+cancel.version,'إلغاء مستند الانتظار — '+title)]);
 if(original?.id&&Number.isInteger(original.version)&&(cancelled||w.replacement))opts.push(['الأصل المعتمد PDF',()=>ctx.pdf('records/'+enc(original.id)+'/pdf?version='+original.version,'أصل مستند الانتظار — '+title)]);
 if(canReissue)opts.push(['إعادة إصدار مستند الانتظار',()=>ctx.navigate('task',{id:original.id,waitingReissue:'1'})]);
 const signer=d?.signers?.find(s=>s.role==='teacher'&&s.next);if(!ctx.authority&&signer&&!d.approved&&!cancelled){
  opts.push(['توقيع حضوري',()=>ctx.task(d.id,{inPerson:true})]);
  if(signer.canRemind)opts.push(['تذكير المعلم',async()=>{try{await post(ctx,'staff-ledger/remind',{expectedAccount:ctx.me.id,record:d.id,version:d.version,slot:signer.slot});ctx.notice('تم تسجيل التذكير','success')}catch(err){ctx.notice(errorText(err),'error')}}])
 }
 const open=()=>{if(canReissue)return ctx.navigate('task',{id:original.id,waitingReissue:'1'});if(cancelled&&cancel?.id)return ctx.pdf('records/'+enc(cancel.id)+'/pdf?version='+cancel.version,'إلغاء مستند الانتظار — '+title);if(d?.id)return d.approved||ctx.authority?ctx.pdf(docPdf(d),'انتظار — '+title):ctx.task(d.id);ctx.notice('لا يوجد مستند توقيع مرتبط بهذه الحصة. راجع الملف الرسمي.','info')};
 if(compact){const signerState=cancelled?'cancelled':d?.approved?'done':d?.signers?.find(x=>x.role==='teacher')?.state||'new';const label=d?.approved&&!cancelled?'تم التوقيع':state;const row=transactionRow('انتظار · '+title,[w.subject,'المكلف: '+nameOf(data,w.cover,ctx),'الغائب: '+nameOf(data,w.original,ctx)].filter(Boolean).join(' · '),label,open,opts,signerState);row.dataset.transactionKind='waiting';return row;}
 const thumb=d?.id&&!cancelled?previewThumb(view,docPdf(d)):cancel?.id?previewThumb(view,'records/'+enc(cancel.id)+'/pdf?version='+cancel.version):null;
 const card=menuCard(title,sub,open,opts,thumb);card.dataset.status=cancelled?'cancelled':d?.approved?'done':d?.signers?.find(x=>x.role==='teacher')?.state||'new';return card;
}
function renderAbsence(view,data){
 const {ctx,route}=view,params=route.params||{},teacher=roster(data).find(t=>t.id===params.teacher);
 const body=E('div','absence-body'),grid=E('div','grid absence-grid');const assigned=assignment(ctx);if(assigned?.exclusive)body.append(E('p','authority-assigned',(assigned.grant?.mode==='acting'?'مناب عنه: ':'مسند إلى ')+(assigned.teacher?.name||assigned.grant?.roleLabel||'المكلّف')+' — يمكنك الاطلاع وإلغاء التكليف عند الحاجة'));let title='مساءلات المعلمين',autoPdf=null,pdfOpening=false;
 const openOnce=async(path,title)=>{if(pdfOpening||!view.live())return;pdfOpening=true;try{return await ctx.pdf(path,title)}finally{pdfOpening=false}};
 if(route.name==='absence'){
  body.append(headerActions(...(mayFill(ctx)?[B('تسجيل غياب معلم',()=>ctx.navigate('absence-new'),'btn primary')]:[]),B('حسب اليوم',()=>ctx.navigate('absence-days')),B('المعاملات غير المكتملة ('+ar(openDays(data).length)+' أيام)',()=>ctx.navigate('absence-open'),'btn absence-open-entry'),B('معاينة نموذج المساءلة الفارغ',()=>ctx.pdf(blankPdf,'نموذج المساءلة الفارغ')),...(!ctx.authority?[B('توقيت / تذكير',()=>ctx.navigate('reminders',{targetView:'absence-new'}),'btn absence-reminder')]:[])));
  for(const t of roster(data)){const items=events(t).filter(e=>e.draft),sub=items.length?ar(items.length)+' مساءلة · '+ar(items.filter(approved).length)+' مكتملة':'لا توجد مساءلات';grid.append(menuCard(t.name+(t.active?'':' — مؤرشف'),sub,()=>ctx.navigate('absence-teacher',{teacher:t.id}),[['فتح ملف المعلم',()=>ctx.navigate('absence-teacher',{teacher:t.id})],[items.length?'سجل المساءلات PDF':'معاينة النموذج الفارغ',()=>ctx.pdf(items.length?report(ctx,'accountability',{teacher:t.id}):blankPdf,items.length?'مساءلات — '+t.name:'نموذج المساءلة الفارغ')]]));}
  if(!grid.childElementCount)grid.append(empty('لا توجد حسابات معلمين مرتبطة.'));
 }else if(route.name==='absence-open'){
  title='المعاملات غير المكتملة';const days=openDays(data);
  if(validDay(params.date)){
   title='معاملات '+dayLabel(params.date);const info=days.find(x=>x.date===params.date);
   if(!info){body.append(empty('اكتملت معاملات هذا اليوم.'),headerActions(B('عودة للمعاملات غير المكتملة',()=>ctx.navigate('absence-open'))));}
   else{const list=compactList();for(const {t,e} of info.absences)list.append(eventCard(view,t,e,true));for(const w of info.waits)list.append(waitingCard(view,data,w,true));body.append(E('p','absence-open-summary',ar(info.pending)+' معاملة تحتاج إجراء'),list);}
  }else{
   for(const d of days){const c=menuCard(dayLabel(d.date),ar(d.pending)+' تحتاج إجراء',()=>ctx.navigate('absence-open',{date:d.date}));c.dataset.openDate=d.date;grid.append(c);}
   if(!days.length)grid.append(empty('لا توجد معاملات غير مكتملة.'));
  }
 }else if(route.name==='absence-days'||route.name==='absence-day'){
  title='الغياب حسب اليوم';
  const openDay=date=>openOnce(report(ctx,'day',{date}),'الغياب والانتظار — '+dayLabel(date));
  for(const date of data.dates||[]){const count=roster(data).filter(t=>(t.events||[]).some(e=>e.from<=date&&e.to>=date)).length,card=menuCard(dayLabel(date),ar(count)+' معلم · '+ar(data.waiting.filter(w=>w.date===date).length)+' انتظار',()=>openDay(date));card.dataset.archiveDate=date;grid.append(card)}
  if(!grid.childElementCount)grid.append(empty('لا توجد أيام غياب محفوظة.'));
  // Deep links also show the one real combined PDF, with the same date cards
  // beneath the viewer so modal Back returns to the correct archive.
  if(route.name==='absence-day'&&validDay(params.date))autoPdf=()=>openDay(params.date);
 }else if(route.name==='absence-teacher'&&teacher){
  title=teacher.name;const items=teacher.events||[];
  const unfinished=items.filter(e=>!e.accountabilityCancelled&&!approved(e)),finished=items.filter(e=>approved(e)),cancelled=items.filter(e=>e.accountabilityCancelled);
  if(teacher.active&&mayFill(ctx)&&(!ctx.authority||teacher.id!==ctx.me.id)){const later=B('تسجيل تأخر وخروج مبكر — قالب لاحق',()=>{},'btn');later.disabled=true;body.append(headerActions(B('تسجيل غياب جديد',()=>ctx.navigate('absence-new',{teacher:teacher.id}),'btn primary'),later));}
  const current=section('المساءلات الجارية'),cg=compactList();
  for(const e of unfinished)cg.append(eventCard(view,teacher,e,true));if(!unfinished.length)cg.append(empty('لا توجد مساءلات جارية.'));
  current.append(cg);body.append(current,grid);grid.classList.add('absence-teacher-archives');const pendingWaiting=data.waiting.filter(w=>w.original===teacher.id&&awaitingWaiting(w));if(pendingWaiting.length){const waits=section('حصص الانتظار التي تحتاج إجراء'),wg=compactList();for(const w of pendingWaiting)wg.append(waitingCard(view,data,w,true));waits.append(wg);body.append(waits)}
  grid.append(menuCard('سجل المساءلات والإفادات',ar(finished.length)+' مكتملة',()=>ctx.pdf(report(ctx,'accountability',{teacher:teacher.id}),'مساءلات — '+teacher.name),[],previewThumb(view,report(ctx,'accountability',{teacher:teacher.id}))),menuCard('السجل التراكمي','الغياب والتأخر والانصراف',()=>ctx.pdf(report(ctx,'cumulative',{teacher:teacher.id}),'السجل التراكمي — '+teacher.name),[],previewThumb(view,report(ctx,'cumulative',{teacher:teacher.id}))));
  if(cancelled.length){const reissues=section('مساءلات ملغاة — يمكن إعادة إصدارها');const list=E('div','grid absence-grid');for(const e of cancelled){const item=E('article','panel absence-reissue');item.append(E('p','muted',dayLabel(e.from)+' · الغياب والانتظار محفوظان'));if(e.formalCancellation?.id){const c=e.formalCancellation;item.append(B('وثيقة الإلغاء الرسمي PDF',()=>ctx.pdf('records/'+enc(c.id)+'/pdf?version='+c.version,'الإلغاء الرسمي — '+teacher.name)));if(c.original)item.append(B('الأصل المعتمد محفوظ',()=>openOriginalCancellation(view,c,teacher)))}if(teacher.active&&!ctx.authority&&!recordLocked(ctx,e.formalCancellation?.original))item.append(B('إعادة إصدار المساءلة',()=>ctx.navigate('absence-new',{teacher:teacher.id,from:e.from,to:e.to}),'btn primary'));list.append(item)}reissues.append(list);body.append(reissues)}
  if(finished.length){const details=E('details','panel'),g=compactList();details.append(E('summary','','المساءلات المكتملة ('+ar(finished.length)+')'));for(const e of finished)g.append(eventCard(view,teacher,e,true));details.append(g);body.append(details)}
 }else if(route.name==='absence-event'&&teacher){
  const e=(teacher.events||[]).find(x=>x.event_key===params.key);if(!e){ctx.navigate('absence-teacher',{teacher:teacher.id});return}
  title='مساءلة غياب — '+teacher.name;body.append(E('p','muted',dayLabel(e.from)+(e.to!==e.from?' إلى '+dayLabel(e.to):'')+' · '+(e.accountabilityCancelled?'ملغاة':draftState(e.draft))));
  const actions=taskOptions(view,teacher,e);body.append(headerActions(...actions.map(([label,fn,cls])=>B(label,fn,'btn '+(cls||'')))));
  const related=data.waiting.filter(w=>w.original===teacher.id&&w.eventKey===e.event_key);
  if(!ctx.authority&&e.draft?.id&&!recordLocked(ctx,e.draft.id)&&!e.draft.approved){const s=e.draft.signers?.find(x=>x.role==='teacher');if(s?.next){const a=headerActions(B('توقيع حضوري',()=>ctx.task(e.draft.id,{inPerson:true}),'btn primary'));if(s.canRemind)a.append(B('تذكير المعلم',async()=>{try{await post(ctx,'staff-ledger/remind',{expectedAccount:ctx.me.id,record:e.draft.id,version:e.draft.version,slot:s.slot});ctx.notice('تم تسجيل التذكير','success')}catch(err){ctx.notice(errorText(err),'error')}}));body.append(a)}}
  const waits=section('حصص الانتظار المرتبطة'),wg=compactList();for(const w of related)wg.append(waitingCard(view,data,w,true));if(!related.length)wg.append(empty('لا توجد حصص انتظار مرتبطة.'));waits.append(wg);body.append(waits);
 }else if(route.name==='waiting'||route.name==='waiting-day'){
  title='سجل حصص الانتظار';const openWaiting=()=>openOnce(ctx.term?report(ctx,'waiting'):'staff-ledger/preview-template.pdf?kind=waiting',ctx.term?'سجل حصص الانتظار الكامل':'نموذج الانتظار الفارغ');
  body.append(headerActions(B(ctx.term?'عرض سجل الانتظار الكامل PDF':'معاينة نموذج الانتظار الفارغ',openWaiting,'btn primary')));
  body.append(E('p','muted','ملف واحد يجمع حصص الانتظار لجميع الأيام والتواقيع المحفوظة. تُعرض الأعمال المعلقة في مهامها أو ملف المعلم.'));
  autoPdf=openWaiting;
 }else if(route.name==='cumulative'){
  title='السجل التراكمي لغياب وتأخر المعلمين';const upcoming=B('تسجيل تأخر وخروج مبكر — قالب لاحق',()=>{},'btn');upcoming.disabled=true;body.append(headerActions(upcoming));for(const t of roster(data)){grid.append(menuCard(t.name,events(t).length?ar(events(t).filter(approved).length)+' غياب معتمد':'لا توجد مساءلات',()=>ctx.pdf(report(ctx,'cumulative',{teacher:t.id}),'السجل التراكمي — '+t.name),[],previewThumb(view,report(ctx,'cumulative',{teacher:t.id}))))}
  if(!grid.childElementCount)grid.append(empty('لا يوجد معلمون مرتبطون.'));
 }else{ctx.navigate('absence');return}
 if(grid.childElementCount&&!grid.parentElement)body.append(grid);
 display(view,title,body);if(autoPdf&&view.live())void autoPdf();
}
async function stableKey(ctx,teacher,from,to){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['staff-absence-ui-v1',ctx.me.id,teacher,from,to])));return 'ui-absence-'+Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')}
function dateButton(label,value,term,setValue){
 const box=E('div','absence-date'),name=E('label','',label),date=B('',()=>open(),'btn absence-date-button'),greg=E('small','muted');box.append(name,date,greg);let selected=value;
 function paint(){date.textContent=hijri(selected);greg.textContent=selected?'الميلادي: '+ar(selected.split('-').join('/')):'اختر تاريخًا';date.dataset.value=selected}
 function open(){const d=statusBox('اختيار '+label+' بالهجري'),nav=E('div','row'),days=E('div','absence-calendar'),monthLabel=E('strong',''),prev=B('السابق',()=>move(-1)),next=B('التالي',()=>move(1));nav.append(prev,monthLabel,next);d.append(nav,days,B('إغلاق',()=>d.close()));
  let month=selected||defaultAbsenceDay(today(),term)||term?.from||today();month=shift(month,1-Number(parts(month).day));
  function move(n){if(n<0){const previous=shift(month,-1);month=shift(previous,1-Number(parts(previous).day))}else{let v=shift(month,29);if(Number(parts(v).day)!==1)v=shift(v,1);month=v}paintMonth()}
  function paintMonth(){const p=parts(month);monthLabel.textContent='\u2066'+ar(p.year+'/'+p.month)+'\u2069 هـ';days.replaceChildren();for(const n of ['أحد','اثن','ثلا','أرب','خمي','جمع','سبت'])days.append(E('small','muted',n));for(let i=0;i<weekday(month);i++)days.append(E('span'));for(let i=0;i<30;i++){const val=shift(month,i),p2=parts(val);if(p2.month!==p.month)break;const b=B(ar(i+1),()=>{selected=val;paint();setValue(val);d.close()});b.dataset.date=val;b.disabled=!workingDay(val)||!inTerm(val,term);b.setAttribute('aria-pressed',String(selected===val));days.append(b)}}
  paintMonth();d.showModal();
 }
 paint();return {node:box,get value(){return selected},set(value){selected=value;paint()},disable(value){date.disabled=value}};
}
async function renderNew(view,data){
 const {ctx,route}=view,p=route.params||{},term=data.academicTerm||ctx.term||null;if(!mayFill(ctx)){ctx.notice('صلاحية الاطلاع فقط','info');ctx.navigate('absence');return;}
 const now=today(),fallback=defaultAbsenceDay(now,term),selection=new Set(),active=roster(data).filter(t=>t.active&&(!ctx.authority||t.id!==ctx.me.id)),initialFrom=validDay(p.from)?p.from:fallback,initialTo=validDay(p.to)?p.to:initialFrom;
 if(active.some(t=>t.id===p.teacher))selection.add(p.teacher);
 const body=E('div','absence-form'),left=E('div','absence-fields'),right=E('div','panel absence-signature'),teachers=E('div','grid absence-teachers'),dateRow=E('div','absence-date-row'),hint=E('p','muted absence-date-hint'),planBox=section('حصص الانتظار المقترحة'),planStatus=E('p','muted'),planRows=E('div','absence-plan-rows'),refresh=B('إعادة المحاولة',()=>void compute(),'btn'),note=E('textarea',''),optional=E('details','absence-note'),signCanvas=E('canvas','absence-canvas'),publish=B('نشر الغياب وإرسال المساءلات',()=>void publishAbsence(),'btn primary absence-publish');
 let ready=null,sequence=0,choices={},busy=false,committed=false,retry=null;
 publish.disabled=true;if(!mayIssue(ctx))publish.textContent='التحضير فقط — النشر غير مشمول بالتكليف';planStatus.setAttribute('role','status');hint.setAttribute('role','status');note.maxLength=2000;note.placeholder='ملاحظات اختيارية';optional.append(E('summary','','ملاحظات اختيارية'),note);
 const from=dateButton('من',initialFrom,term,val=>{if(val>to.value||!validDay(to.value))to.set(val);changed()}),to=dateButton('إلى',initialTo,term,changed);dateRow.append(from.node,to.node);
 left.append(E('h2','','١. حدد الغائبين'),teachers,dateRow,hint,optional,planBox);planBox.append(planStatus,planRows,refresh);refresh.hidden=true;
 right.append(E('h2','',ctx.authority?'٢. توقيع المكلّف':'٢. توقيع المدير'),signCanvas);signCanvas.width=600;signCanvas.height=220;signCanvas.setAttribute('aria-label',ctx.authority?'مساحة رسم توقيع المكلّف':'مساحة رسم توقيع المدير');
 const clear=B('مسح التوقيع',()=>{signature.clear?.();ctx.setDirty?.(!!retry);paintPublish()});const inkActions=E('div','manager-ink-actions');inkActions.append(clear);const saved=!ctx.authority&&ctx.useSavedSignature?B('استخدام توقيعي المحفوظ',async()=>{if(busy||retry)return;saved.disabled=true;try{await ctx.useSavedSignature(signature)}catch(err){ctx.notice(err.message,'error')}finally{if(view.live())saved.disabled=busy||!!retry}}):null;if(saved)inkActions.append(saved);right.append(inkActions);
 const bottom=E('div','absence-form-bottom'),preview=B('',()=>ctx.pdf(blankPdf,'نموذج المساءلة الفارغ'),'btn absence-blank-preview'),mini=E('span','absence-form-thumb','▧');mini.setAttribute('aria-hidden','true');preview.append(mini,E('span','','معاينة النموذج'));previewThumb(view,blankPdf)(mini);bottom.append(preview,publish);body.append(left,right,bottom);display(view,'تسجيل غياب معلم',body);
 let signature;signature=ctx.signature(signCanvas,{onChange:()=>{ctx.setDirty?.(!!signature?.vector?.().strokes?.length||!!retry);paintPublish()}});const preferences=right.querySelectorAll('.hani-ink-control');if(preferences.length){const d=E('details','absence-signature-options');d.append(E('summary','','خيارات القلم'));for(const el of preferences)d.append(el);right.append(d)};
 for(const t of active){const label=E('label','card absence-teacher-option'),cb=E('input','');cb.type='checkbox';cb.checked=selection.has(t.id);cb.value=t.id;cb.onchange=()=>{if(cb.checked)selection.add(t.id);else selection.delete(t.id);changed()};label.append(cb,E('span','',t.name));teachers.append(label)}
 if(!active.length)teachers.append(empty('لا توجد حسابات معلمين مرتبطة. اربط الحساب من الإعدادات أولًا.'));
 note.addEventListener('change',changed);
 const inputKey=()=>JSON.stringify([[...selection].sort(),from.value,to.value,note.value.trim()]);
 function paintPublish(){if(!view.live())return;const ink=signature?.vector?.();publish.disabled=!mayIssue(ctx)||busy||(!retry&&(!ready||ready.key!==inputKey()))||!ink?.strokes?.some(s=>s.points?.length>1);}
 const dateProblem=()=>absenceDateError(from.value,to.value,term);
 function changed(){if(busy||committed||retry)return;choices={};void compute()}
 function disableInputs(disabled){teachers.querySelectorAll('input').forEach(i=>i.disabled=disabled);from.disable(disabled);to.disable(disabled);note.disabled=disabled;clear.disabled=disabled;if(saved)saved.disabled=disabled;signCanvas.style.pointerEvents=disabled?'none':'';for(const s of planRows.querySelectorAll('select'))s.disabled=disabled}
 function renderPlan(result){planRows.replaceChildren();let added=0,saved=0;for(const day of result.days||[]){const group=E('div','absence-plan-day');group.append(E('strong','',dayLabel(day.date)));for(const job of [...(day.jobs||[]),...(day.unassigned||[])]){added++;const row=E('div','absence-plan-job');row.append(E('span','','الحصة '+ar(job.period)+' · '+job.subject+' · الصف '+(job.classes||[]).map(c=>ar(c.grade)+' / '+c.section).join(' + ')+' · غائب: '+nameOf(data,job.original,ctx)));
  if(job.cover){const select=E('select','');select.setAttribute('aria-label','بديل الحصة '+job.period);for(const id of job.options||[]){const o=E('option','',nameOf(data,id,ctx));o.value=id;select.append(o)}select.value=job.cover;select.onchange=()=>{choices[job.planKey]=select.value;void compute(true)};row.append(select)}else row.append(E('span','muted','لا يوجد بديل متاح'));group.append(row)}
  for(const w of day.preservedWaiting||[]){saved++;group.append(E('p','absence-preserved','محفوظة: الحصة '+ar(w.period)+' · الصف '+ar(w.grade)+' / '+w.section+' · '+nameOf(data,w.original,ctx)+' ← '+nameOf(data,w.cover,ctx)+(w.approved?' · مكتملة':w.signed?' · موقعة':' · محفوظة')));}
  if(day.skipped&&!result.activation?.lessons?.some(l=>l.date===day.date))group.append(empty(day.skipped==='reviewed-calendar'?'يوم مستثنى بالتقويم.':'لا يوجد جدول معتمد لهذا اليوم.'));
  if(!day.skipped&&!day.jobs?.length&&!day.unassigned?.length&&!day.preservedWaiting?.length&&!result.activation?.lessons?.some(l=>l.date===day.date))group.append(empty('لا توجد حصص للمعلم في هذا اليوم.'));planRows.append(group)}
  planStatus.textContent=[added?ar(added)+' حصة جديدة':'',saved?ar(saved)+' حصة محفوظة لن تتكرر':''].filter(Boolean).join(' · ')||'لا توجد حصص انتظار جديدة.';
  if(result.events?.some(e=>e.reissueOf))planRows.prepend(E('p','absence-preserved','إعادة إصدار المساءلة؛ تبقى حصص الانتظار السابقة محفوظة.'));
 }
 async function compute(retain=false){
  const epoch=++sequence,key=inputKey(),problem=dateProblem();
  if(!retain)choices={};ready=null;paintPublish();refresh.hidden=true;planRows.replaceChildren();hint.textContent=problem||(!p.from&&fallback&&fallback!==now&&from.value===fallback?'اليوم عطلة أسبوعية؛ حُدد يوم الدوام القادم. يمكنك تغييره.':'');hint.classList.toggle('danger',!!problem);
  if(problem||!selection.size){planStatus.textContent=problem?'اختر فترة دوام صالحة.':'تظهر الحصص فور اختيار المعلم.';return}
  planStatus.textContent='جارٍ قراءة الجدول المعتمد…';
  try{
   const fromDay=from.value,toDay=to.value,notes=note.value.trim(),events=await Promise.all([...selection].sort().map(async teacher=>({key:await stableKey(ctx,teacher,fromDay,toDay),teacher,kind:'absence',from:fromDay,to:toDay,note:notes})));
   if(!view.live()||epoch!==sequence)return;
   const result=await post(ctx,'staff-ledger/waiting-plan',{expectedAccount:ctx.me.id,createDrafts:true,events,choices:{...choices},autoActivate:!ctx.authority});
   if(!view.live()||epoch!==sequence||inputKey()!==key)return;
   renderPlan(result);
   if(result.activation)throw Error('لم يتأكد ربط الجدول؛ أعد مراجعة خطة الانتظار.');
   if(result.plannedActivation){const notice=E('small','absence-activation-note','يُعتمد الإسناد المحفوظ مع نشر الغياب من تاريخ '+hijri(result.plannedActivation.effective)+'؛ يمكنك تغيير أي بديل الآن.');planStatus.append(E('br'),notice);}

   if(!result.fingerprint)throw Error('لم تتأكد خطة الانتظار');
   ready={key,events:result.events||events,fingerprint:result.fingerprint,choices:{...choices},plannedActivation:result.plannedActivation};paintPublish();
  }catch(err){if(view.live()&&epoch===sequence){planStatus.textContent=errorText(err);refresh.hidden=false}}
 }
 async function publishAbsence(){
  if(!view.live()||!mayIssue(ctx)||busy||committed||publish.disabled)return;
  const ink=signature.vector?.();if(!ink?.strokes?.some(s=>s.points.length>1))return;
  if(!retry&&(!ready||ready.key!==inputKey()||dateProblem()))return;
  busy=true;disableInputs(true);paintPublish();publish.textContent='جارٍ النشر…';
  // Retain exact request across transport failures; do not assign new IDs or duplicate an uncertain publish.
  ctx.setDirty?.(true);retry=retry||{expectedAccount:ctx.me.id,createDrafts:true,events:ready.events,waitingPlan:{fingerprint:ready.fingerprint,choices:ready.choices,...(ready.plannedActivation?{plannedActivation:ready.plannedActivation}:{})},ink:{version:1,strokes:ink.strokes}};
  try{
   const result=await post(ctx,'staff-ledger/batch-absence',retry);
   if(!view.live())return;
   if(result?.queued===true){committed=true;ctx.setDirty?.(false);ctx.notice('حُفظت المسودة الموقعة محليًا، وسترسل بعد عودة الاتصال.','warning');ctx.navigate('absence');return;}
   if(result.results?.length!==retry.events.length||result.results.some(i=>!i.draft?.id))throw Error('لم يتأكد إرسال جميع المساءلات؛ أعد المحاولة بالطلب نفسه.');
   committed=true;ctx.setDirty?.(false);ctx.notice('تم حفظ الغياب وإرسال المساءلات','success');ctx.navigate('absence');
  }catch(err){if(!view.live())return;ctx.notice(errorText(err),'error');if([400,403,404,409,422,428].includes(err.status)){retry=null;disableInputs(false);void compute()}else{publish.textContent='إعادة محاولة النشر';planStatus.textContent='تعذر تأكيد الاستجابة. أعد المحاولة بنفس الطلب دون تكرار الغياب.'}}
  finally{busy=false;if(view.live()&&!committed){if(!retry){publish.textContent='نشر الغياب وإرسال المساءلات';disableInputs(false)}paintPublish()}}
 }
 await compute();
}
export async function mount(root,ctx,route){
 ctx=authorityContext(ctx);
 const view=life(root,ctx,route);ctx.signal?.addEventListener('abort',()=>{for(const d of document.querySelectorAll('dialog.absence-dialog[open]'))d.close()},{once:true});if(ctx.me?.role!=='manager'&&!(ctx.me?.role==='teacher'&&ctx.authority?.scope?.module==='teacher-absence')){display(view,'الغياب والانتظار',empty('هذه الصفحة مخصصة لمدير المدرسة أو المعلّم المكلّف.'));return}
 if(route.name==='waiting'||route.name==='waiting-day'){renderAbsence(view,{waiting:[],roster:[],dates:[]});return;}
 if(!ctx.term){const body=E('div','absence-body');body.append(empty('اعتمد الفصل الدراسي الأول لإنشاء السجلات؛ النموذج الفارغ متاح للاطلاع.'),headerActions(B('معاينة نموذج المساءلة الفارغ',()=>ctx.pdf(blankPdf,'نموذج المساءلة الفارغ')),B('الفترات الدراسية',()=>ctx.navigate('settings-term'),'btn primary')));display(view,'الغياب والانتظار',body);return;}
 display(view,'الغياب والانتظار',empty('جارٍ التحميل…'));
 try{const data=await ctx.api('staff-ledger/archive');if(!view.live())return;if(route.name==='absence-new')await renderNew(view,data);else renderAbsence(view,data);if(['absence','absence-open','absence-teacher','absence-event'].includes(route.name)){let fp=JSON.stringify(data),running=false;const refresh=async()=>{if(running||!view.live()||document.hidden||root.querySelector('details[open]')||document.querySelector('dialog[open]'))return;running=true;try{const next=await ctx.api('staff-ledger/archive');if(!view.live()||root.querySelector('details[open]')||document.querySelector('dialog[open]'))return;const key=JSON.stringify(next);if(key!==fp){fp=key;renderAbsence(view,next)}}catch{}finally{running=false;}};const listener=()=>void refresh();document.addEventListener('hani-clean-sync',listener);return()=>document.removeEventListener('hani-clean-sync',listener);}}
 catch(err){if(view.live()){display(view,'الغياب والانتظار',headerActions(empty(errorText(err)),B('إعادة المحاولة',()=>mount(root,ctx,route),'btn primary')));}}
}
