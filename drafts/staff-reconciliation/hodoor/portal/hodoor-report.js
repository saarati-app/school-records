// Candidate Clean V5 module. Only supplied to an isolated synthetic build.
// No data submission, download or external network by this view itself.
const e=(tag,t,c)=>{const x=document.createElement(tag);if(t!==undefined)x.textContent=t;if(c)x.className=c;return x};
const dateLabel=day=>{
 const date=new Date(day+'T12:00:00Z');
 const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{weekday:'long',day:'numeric',month:'numeric',year:'numeric',timeZone:'Asia/Riyadh'}).format(date);
 return hijri+' · '+day.replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
};
const work=x=>[x.scheduled?[x.scheduled.from,x.scheduled.to].join(' – ').replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]):'غير متاح',clock(x.arrival)+' – '+clock(x.departure)];
const arabicDigits=s=>String(s).replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
const ar=n=>new Intl.NumberFormat('ar-SA-u-nu-arab',{useGrouping:false}).format(n);
const fmt=n=>n===null||n===undefined?'—':ar(Math.floor(n/60))+' س '+ar(n%60)+' د';
const clock=n=>n===null||n===undefined?'—':ar(Math.floor(n/60)).padStart(2,'٠')+':'+ar(n%60).padStart(2,'٠');
function table(title,cols){const section=e('section',undefined,'hodoor-section'),h=e('h2',title),wrap=e('div',undefined,'hodoor-scroll'),t=e('table'),thead=e('thead'),tr=e('tr');for(const v of cols)tr.append(e('th',v));thead.append(tr);const body=e('tbody');t.append(thead,body);wrap.append(t);section.append(h,wrap);return{section,body}}
function row(body,values,red=false,linked=false){const r=e('tr',undefined,red?'hodoor-missing':linked?'hodoor-linked':undefined);for(const v of values)r.append(e('td',v??'—'));body.append(r);return r}
export function renderSummary(root,data,{role,mode,onDeclare,onDraft,onAcceptDocumented,onStagePDF,onStageRecord,onAbsence,onReportPDF}={}){
 root.replaceChildren();if(data.monitoringOnly){onDeclare=onDraft=onAcceptDocumented=onStagePDF=onStageRecord=onAbsence=null;root.append(e('p','متابعتي الشخصية · للعرض فقط، لا مساءلة أو توقيع أو اعتماد ذاتي أو تنبيه أو حسم.','hodoor-note'));}const cards=e('div',undefined,'hodoor-cards');for(const [label,value] of [['أيام الغياب',ar(data.counts.absenceDays)],['غياب بلا مرجع',ar(data.counts.unreferencedAbsenceDays)],...(data.monitoringOnly?[['المدد المرصودة',fmt(data.counts.observedMinutes)],['مدد بلا مرجع',fmt(data.counts.unreferencedMinutes)]]:[['ساعات مقبولة',fmt(data.counts.acceptedMinutes)],['ساعات غير مقبولة',fmt(data.counts.rejectedMinutes)]])]){const card=e('div',undefined,'hodoor-card');card.append(e('b',value),e('span',label));cards.append(card)}root.append(cards);
 const a=table('تقرير الغياب وبوابة التعلم',['التاريخ','حالة حضوري','المرجع','بوابة التعلم','القرار']);
 for(const x of data.absenceReport){
  const tr=row(a.body,[dateLabel(x.day),x.rawStatus,x.مرجع.length?['يوجد مرجع',...(x.نوع_الاستئذان||[]),...(x.حالة_حضوري||[])].filter(Boolean).join(' · '):'بلا مرجع',x.learningPortal,x.نتيجة],x.red,x.مرجع.length>0);
  if(!onDeclare||x.نوع!=='غياب')continue;
  const choices=role==='manager'?[['verified','تم التحقق'],['not-verified','لم يثبت الرفع']]:['verified','not-verified'].includes(x.learningPortalState)?[]:[['reported','تم الرفع'],['not-raised','لم يتم الرفع']];
  if(!choices.length)continue;
  const coded=mode==='approved-coded';
  const control=e('div',undefined,'hodoor-declaration');
  const ref=role==='manager'?e('input'):null;
  if(ref){ref.maxLength=coded?64:128;ref.placeholder=coded?'رمز المرجع المحلي (٦٤ خانة)':'مرجع تحقق المدير';if(coded)ref.pattern='[a-f0-9]{64}';ref.setAttribute('aria-label','مرجع التحقق');control.append(ref)}
  for(const [status,label] of choices){
   const button=e('button',label);button.type='button';
   button.onclick=async()=>{if(ref&&(coded?status==='verified'&&!/^[a-f0-9]{64}$/.test(ref.value.trim()):!ref.value.trim())){ref.focus();return}
    const buttons=[...control.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
    try{await onDeclare({day:x.day,status,revision:x.learningPortalRevision||0,evidenceRef:coded?(status==='verified'?ref.value.trim():'no-reference'):ref?ref.value.trim():label})}finally{buttons.forEach(b=>b.disabled=false)}
   };control.append(button);
  }
  tr.children[3].append(control);
 }if(!data.absenceReport.length)row(a.body,['لا توجد وقائع','','','','']);if(onReportPDF){const b=e('button','معاينة تقرير الغياب PDF','hodoor-action');b.type='button';b.onclick=()=>onReportPDF('absence');a.section.append(b)}root.append(a.section);
 const t=table('التأخر والخروج والاستئذانات',['التاريخ','الدوام المعتمد','الحضور الفعلي','الواقعة','الوقت','المدة','حالة المصدر والمراجعة']);for(const d of data.timeReport)for(const x of d.incidents)row(t.body,[dateLabel(d.day),...work(x),x.نوع,clock(x.من)+' – '+clock(x.إلى),x.مدة_الطلب!==undefined?(x.مدة_الطلب===null?'مدة تحتاج مراجعة':'طلب '+fmt(x.مدة_الطلب)):fmt(x.مدة),arabicDigits([...x.حالة_حضوري,x.نتيجة].join(' · '))],x.red,Boolean(x.مرجع?.length));if(!data.timeReport.length)row(t.body,['لا توجد وقائع','','','','','','']);if(onReportPDF){const b=e('button','معاينة تقرير التأخر PDF','hodoor-action');b.type='button';b.onclick=()=>onReportPDF('time');t.section.append(b)}root.append(t.section);
 root.append(e('p','الخروج أثناء الدوام: التقرير الحالي لا يثبت وقت الخروج والعودة؛ لا يُحتسب طلب الاستئذان وحده مدة هدر، وتُراجع الحالات بلا أوقات موثقة.','hodoor-note'));
 for(const x of data.checkoutReview||[])root.append(e('p',dateLabel(x.day)+' · '+(x.reason==='schedule'?'يلزم تحديد الدوام المعتمد قبل إنشاء استيضاح الانصراف غير المسجل.':'تعددت طلبات الاستئذان المحتملة؛ يلزم تحديد الطلب المرتبط بالانصراف غير المسجل قبل إنشاء مساءلة.'),'hodoor-note'));
 const annual=e('p',(data.monitoringOnly?'المدد المرصودة في السنة المالية ':'رصيد الهدر غير المقبول في السنة المالية ')+ar(data.financial.year)+': '+fmt(data.monitoringOnly?data.financial.observedMinutes:data.financial.reviewedUnacceptedMinutes),'hodoor-note');root.append(annual);
 if(!data.monitoringOnly&&data.proposals?.length){
  const section=e('section',undefined,'hodoor-section');
  section.append(e('h2','وقائع للمراجعة · لم تُرسل'));
  for(const item of data.proposals){
   const card=e('div',undefined,'hodoor-declaration');card.append(e('p',item.body));
   if(role==='manager'&&item.partial&&item.recordId&&onStageRecord){const b=e('button','فتح '+(item.clarification?'الاستيضاح':'المساءلة')+' المحفوظة · '+item.recordState);b.type='button';b.onclick=()=>onStageRecord(item.recordId);card.append(b);}else if(role==='manager'&&item.partial&&item.id&&item.version&&onDraft){const b=e('button',item.clarification?'مراجعة وإنشاء مسودة الاستيضاح':'مراجعة وإنشاء مسودة المساءلة');b.type='button';b.onclick=async()=>{b.disabled=true;try{await onDraft(item)}finally{b.disabled=false}};card.append(b);if(item.canAcceptDocumented&&onAcceptDocumented){const accept=e('button','قبول العذر الموثق دون مساءلة');accept.type='button';accept.onclick=async()=>{if(!window.confirm('تأكيد قبول العذر لهذه الواقعة استنادًا إلى المرجع الموثق؟'))return;accept.disabled=true;b.disabled=true;try{await onAcceptDocumented(item)}finally{accept.disabled=false;b.disabled=false}};card.append(accept)}}
   if(role==='manager'&&!item.partial&&item.day&&onAbsence){const b=e('button','فتح تسجيل الغياب');b.type='button';b.onclick=()=>onAbsence(item.day);card.append(b)}
   section.append(card);
  }
  root.append(section);
 }
 if(!data.monitoringOnly&&data.stageDrafts?.length){const s=table('التنبيهات ومسودات الحسم (للمراجعة)',['بلوغ الساعات','المسودة','تاريخ بلوغ الرصيد','الحالة']);
 for(const x of data.stageDrafts){const tr=row(s.body,[ar(x.hours)+' ساعات',x.label,dateLabel(x.day),x.state==='needs-review'?'تغير المصدر — تحتاج مراجعة':x.state==='closed'?'مكتمل':x.progress||'مسودة لم تُرسل'],x.state==='needs-review');
 if(role==='manager'&&x.recordId&&onStageRecord){const b=e('button','فتح التنبيه');b.type='button';b.onclick=()=>onStageRecord(x.recordId);tr.children[3].append(b)}else if(role==='manager'&&onStagePDF&&x.state==='draft'){const b=e('button','معاينة مسودة PDF');b.type='button';b.onclick=()=>onStagePDF(x.hours);tr.children[3].append(b)}
 }
 root.append(s.section);
 }else if(!data.monitoringOnly&&data.stages?.length)root.append(e('p','حدود تجريبية للمراجعة بالساعات · '+data.stages.map(ar).join('، ')+' · لم يصدر تنبيه أو حسم','hodoor-note'));
}
export async function mount(root,ctx){
 if(!['manager','teacher'].includes(ctx.me?.role))throw Error('غير مصرح');
 // Synthetic flag must come from server-owned boot config. Do not allow
 // query parameters to enable this view or accept a real file.
 const coded=ctx.hodoorMode==='approved-coded';
 if(!coded&&ctx.hodoorSynthetic!==true){root.replaceChildren(e('p','الربط غير مفعّل.'));return}
 for(const x of data.checkoutReview||[])root.append(e('p',dateLabel(x.day)+' · '+(x.reason==='schedule'?'يلزم تحديد الدوام المعتمد قبل إنشاء استيضاح الانصراف غير المسجل.':'تعددت طلبات الاستئذان المحتملة؛ يلزم تحديد الطلب المرتبط بالانصراف غير المسجل قبل إنشاء مساءلة.'),'hodoor-note'));
 const annual=e('select');
 annual.setAttribute('aria-label','السنة المالية');
 const year=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Riyadh',year:'numeric'}).format(new Date()));
 for(const y of [year,year-1,year+1]){const option=e('option','السنة المالية '+ar(y));option.value=String(y);annual.append(option)}
 let selected,selfMode=false;
 const title=e('h1','حضوري · التقرير التراكمي'),notice=e('p',coded?'تقرير تراكمي للمراجعة · لا حسم أو توقيع آلي.':'معاينة معزولة ببيانات وهمية؛ لا رفع أو حفظ لبيانات المدرسة.','hodoor-note'),controls=e('div',undefined,'hodoor-controls'),box=e('div'),msg=e('p','جاري التحميل…');root.replaceChildren(title,notice,controls,msg,box);
 controls.append(annual);if(coded&&ctx.me.role==='manager'){const intake=e('a','استيراد حضوري ومراجعة الدفعات');intake.href='/clean-v5/hodoor-intake.html';controls.append(intake)}annual.onchange=()=>void load(selected,selfMode);let epoch=0;const load=async (teacher,self=false)=>{selected=teacher;selfMode=self;const stamp=++epoch;msg.textContent='جاري التحميل…';box.replaceChildren();try{const data=await ctx.api('report?financialYear='+annual.value+(self?'&managerSelf=1':teacher?'&teacher='+encodeURIComponent(teacher):''));if(ctx.signal?.aborted||stamp!==epoch)return;title.textContent='حضوري · '+(data.monitoringOnly?'متابعتي الشخصية · ':'')+data.label;renderSummary(box,data,{role:ctx.me.role,mode:coded?'approved-coded':'synthetic',onDeclare:async body=>{if(ctx.signal?.aborted||stamp!==epoch)return;try{await ctx.api('learning-portal',ctx.me.role==='manager'?{...body,teacher}:body);if(!ctx.signal?.aborted&&stamp===epoch)await load(teacher)}catch{if(!ctx.signal?.aborted&&stamp===epoch)msg.textContent='تعذر حفظ الإفادة؛ راجع المرجع أو حدّث التقرير.'}},onDraft:async item=>{if(ctx.signal?.aborted||stamp!==epoch||ctx.me.role!=='manager')return;try{const r=await ctx.api('draft?financialYear='+annual.value+'&teacher='+encodeURIComponent(teacher),{id:item.id,version:item.version});if(!ctx.signal?.aborted&&stamp===epoch){msg.textContent=r.created?'تم حفظ المسودة دون توقيع أو إرسال.':'سبق حفظ المسودة؛ لم تتكرر.';ctx.openRecord?.(r.id)}}catch{if(!ctx.signal?.aborted&&stamp===epoch)msg.textContent='تعذر إنشاء المسودة؛ راجع تغير المرجع أو حدّث التقرير.'}},onAcceptDocumented:async item=>{if(ctx.signal?.aborted||stamp!==epoch||ctx.me.role!=='manager')return;try{const r=await ctx.api('draft?financialYear='+annual.value+'&teacher='+encodeURIComponent(teacher),{id:item.id,version:item.version,action:'accept-documented'});if(r.accepted!==true)throw Error('not saved');if(!ctx.signal?.aborted&&stamp===epoch)await load(teacher)}catch{if(!ctx.signal?.aborted&&stamp===epoch)msg.textContent='تعذر اعتماد المرجع؛ راجع الواقعة أو المساءلة القائمة.'}},onAbsence:day=>{if(!ctx.signal?.aborted&&stamp===epoch&&ctx.me.role==='manager')ctx.openAbsence?.(teacher,day)},onStageRecord:id=>ctx.openRecord?.(id),onReportPDF:kind=>{if(!ctx.signal?.aborted&&stamp===epoch)ctx.previewPDF?.('report.pdf?kind='+kind+'&financialYear='+annual.value+(self?'&managerSelf=1':teacher?'&teacher='+encodeURIComponent(teacher):''),kind==='absence'?'تقرير الغياب':'تقرير التأخر والخروج والاستئذانات')},onStagePDF:hours=>{if(!ctx.signal?.aborted&&stamp===epoch&&ctx.me.role==='manager')ctx.previewPDF?.('stage.pdf?financialYear='+annual.value+'&teacher='+encodeURIComponent(teacher)+'&hours='+hours)}});msg.textContent=''}catch{if(!ctx.signal?.aborted&&stamp===epoch)msg.textContent='تعذر عرض التقرير.'}};
 if(ctx.me.role==='manager'){const select=e('select');select.setAttribute('aria-label','اختر المعلم');const list=await ctx.api('roster');if(ctx.signal?.aborted)return;for(const item of list.teachers){const op=e('option',item.label);op.value=item.id;select.append(op)}controls.append(select);if(list.teachers.some(item=>item.id===ctx.initialTeacher))select.value=ctx.initialTeacher;let personal=null;if(list.managerSelf?.bound){personal=e('button','متابعتي الشخصية','hodoor-action');personal.type='button';personal.setAttribute('aria-pressed','false');personal.onclick=()=>{personal.setAttribute('aria-pressed','true');select.value='';void load(null,true)};select.prepend(Object.assign(e('option','اختر المعلم'),{value:''}));if(list.teachers.length&&!select.value)select.value=list.teachers[0].id;controls.append(personal);}select.onchange=()=>{if(personal)personal.setAttribute('aria-pressed','false');if(select.value)void load(select.value);else{box.replaceChildren();msg.textContent='اختر المعلم أو متابعتك الشخصية.';}};if(select.value)await load(select.value);else if(personal)personal.click();else msg.textContent=coded?'لا يوجد معلم مرتبط.':'لا يوجد معلم تجريبي.'}
 else await load();
 return ()=>{epoch++};
}
