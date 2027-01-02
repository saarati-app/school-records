'use strict';(()=>{const $=id=>document.getElementById(id),prefix='/api/signing/',base='staff-reconciliation/',labels={fares:'بوابة التعلم',paper:'التحضير الورقي',calendar:'التقويم',manual:'قرار إداري',draft:'مسودة',reviewed:'تمت المراجعة',rejected:'مرفوض',revoked:'ملغى',present:'حاضر',absence:'غياب مؤكد',unrecorded:'غير مرصود','unresolved-absence':'غياب غير معالج',review:'تعارض يحتاج مراجعة',excluded:'مستثنى','paper-attendance':'تحضير ورقي',emergency:'اضطرارية',sick:'مرضية',sports:'رياضية',annual:'سنوية','work-assignment':'مهمة عمل',companion:'مرافق','training-permission':'استئذان تدريب',official:'إجازة رسمية',extended:'إجازة مطولة',suspension:'تعليق الدراسة',students:'الطلاب فقط',staff:'المعلمون فقط',all:'الجميع',approved:'معتمد في المصدر',pending:'قيد الإجراء'};
let owner=null,busy=false,epoch=0;const say=(s,error=false)=>{$('status').textContent=s;$('status').dataset.error=String(error)};
const fmt=new Intl.DateTimeFormat('en-GB',{calendar:'islamic-umalqura',numberingSystem:'latn',timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
const iso=d=>d.toISOString().slice(0,10),hijri=d=>{const p=Object.fromEntries(fmt.formatToParts(new Date(d+'T12:00:00Z')).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
function gdate(value,cal){const v=value.trim().replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))).replace(/[۰-۹]/g,x=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(x)));if(!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error('أدخل التاريخ بصيغة سنة-شهر-يوم');if(cal==='gregorian'){const d=new Date(v+'T12:00:00Z');if(!Number.isFinite(d.getTime())||iso(d)!==v)throw Error('تاريخ ميلادي غير صحيح');return v}let lo=Math.floor(Date.UTC(1937,0,1)/86400000),hi=Math.floor(Date.UTC(2077,0,1)/86400000);while(lo<=hi){const mid=Math.floor((lo+hi)/2),d=iso(new Date(mid*86400000)),h=hijri(d);if(h===v)return d;if(h<v)lo=mid+1;else hi=mid-1}throw Error('تاريخ هجري غير صحيح أو خارج نطاق أم القرى')}
function updateDate(id,cal){try{const d=gdate($(id).value,$(cal).value);$(id+'Preview').textContent=hijri(d)+' هـ / '+d+' م'}catch{$(id+'Preview').textContent='تاريخ غير صالح'}}
const pairs=[['from','calendar'],['to','calendar'],['reportFrom','reportCalendar'],['reportTo','reportCalendar']];
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
for(const [id,cal] of pairs){$(id).value=hijri(today());$(id).addEventListener('input',()=>updateDate(id,cal));updateDate(id,cal)}
for(const cal of ['calendar','reportCalendar']){$(cal).dataset.previous='hijri';$(cal).addEventListener('change',()=>{for(const [id,c] of pairs.filter(x=>x[1]===cal)){try{const d=gdate($(id).value,$(cal).dataset.previous);$(id).value=$(cal).value==='hijri'?hijri(d):d}catch{}updateDate(id,cal)}$(cal).dataset.previous=$(cal).value})}
const cleanIntake=location.pathname==='/clean-v5/hodoor-intake.html';
function cleanHeaders(){
 if(!cleanIntake)return {};
 const generation=document.documentElement.dataset.generation;
 if(!/^[a-f0-9]{40}$/.test(generation||''))throw Error('افتح الإصدار المعتمد من المنظومة');
 return {'X-Hani-Clean-Client':'1','X-Hani-Clean-Generation':generation};
}
async function req(path,data){const r=await fetch(prefix+path,{method:data===undefined?'GET':'POST',headers:{'X-Hani-Role':'manager',...cleanHeaders(),...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',credentials:'same-origin'});const v=await r.json();if(!r.ok)throw Object.assign(Error(v.error||'تعذر الإجراء'),{status:r.status});return v}
function clear(){epoch++;owner=null;$('panel').hidden=true;clearTransfer();clearTransferResult();$('rows').replaceChildren();$('evidence').replaceChildren();$('metrics').replaceChildren();$('teacher').replaceChildren();$('file').value='';resetHodoor()}
async function check(){const me=await req('me');if(!owner||me.id!==owner||me.role!=='manager'){clear();throw Error('تغيرت الجلسة أو انتهت')}return me}
async function act(fn){if(busy)return;busy=true;const e=epoch;try{say('جارٍ تنفيذ الإجراء…');await fn(e)}catch(err){if(err.status===401||err.status===403)clear();say(err.message,true)}finally{busy=false}}
function type(){const t=$('type').value,p=t==='paper',c=t==='calendar',f=t==='fares';for(const [id,visible] of [['teacherBox',!c],['kindBox',!p],['externalBox',f],['scopeBox',c],['arrivalBox',p],['departureBox',p],['toBox',!p]])$(id).hidden=!visible;$('teacher').required=!c;$('to').required=!p;$('arrival').required=$('departure').required=p;const kinds=c?['official','extended','suspension']:['emergency','sick','sports','annual','work-assignment','companion','training-permission',...(t==='manual'?['absence']:[])];$('kind').replaceChildren(...kinds.map(k=>new Option(labels[k],k)))}
$('type').onchange=type;type();
function dateRange(a,b,cal){const from=gdate($(a).value,$(cal).value),to=gdate($(b).value,$(cal).value);if(from>to)throw Error('تاريخ النهاية قبل البداية');return {from,to}}
async function encode(file){if(!file||file.size>5*1024*1024)throw Error('اختر ملفًا لا يتجاوز 5 MB');const a=new Uint8Array(await file.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}
const el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
const receipt=$('hodoorReceipt'),pairInputs=[$('hodoorFile'),$('hodoorPermissions')];
const suggested=$('hodoorRecommendedPeriod'),suggestedDates=$('hodoorRecommendedDates');
function hideRecommendedPeriod(){suggested.hidden=true;suggestedDates.textContent='';delete suggested.dataset.from;delete suggested.dataset.to;}
function showRecommendedPeriod(status){
 if(status?.ready!==true||status.mode!=='approved-coded'){hideRecommendedPeriod();return;}
 suggested.hidden=false;delete suggested.dataset.from;delete suggested.dataset.to;
 try{
  const value=status.recommendedPeriod,from=gdate(value.from,'gregorian'),to=gdate(value.to,'gregorian');
  if(from>to||Date.parse(to)-Date.parse(from)>366*86400000)throw Error('range');
  suggestedDates.textContent='من '+from+' إلى '+to+' م · '+hijri(from)+' إلى '+hijri(to)+' هـ';
  suggested.dataset.from=from;suggested.dataset.to=to;
 }catch{suggestedDates.textContent='لا توجد فترة آمنة مقترحة حاليًا. تحقق من الفترة المعتمدة أو راجع الأيام المعلقة.';}
}
async function refreshRecommendedPeriod(){
 if(!codedMode||!owner)return;
 const revision=epoch;
 try{
  await check();const status=await req(base+'hodoor/coded-status');await check();
  if(epoch===revision&&codedMode)showRecommendedPeriod(status);
 }catch(e){
  if(epoch===revision&&(e.status===401||e.status===403))clear();
  else if(epoch===revision&&codedMode){suggested.hidden=false;delete suggested.dataset.from;delete suggested.dataset.to;suggestedDates.textContent='تعذر تحديث الفترة المقترحة. أعد فتح هذه الصفحة للتحقق من أحدث فترة.';}
 }
}

const localPair=location.origin==='http://127.0.0.1:8443';
let pairPreview=null,codedMode=false,bindingReview=null;
function clearPairPreview(){
 pairPreview=null;$('hodoorReview').hidden=true;$('hodoorCommitBox').hidden=true;
 $('hodoorConfirm').checked=false;$('hodoorCommit').disabled=true;
 $('hodoorPreviewResult').replaceChildren();
}
function resetHodoor(){
 codedMode=false;bindingReview=null;$('hodoorBindingReview').hidden=true;$('hodoorBindingConfirm').checked=false;$('hodoorBindingCommit').disabled=true;$('hodoorBindingList').replaceChildren();$('hodoorBindingResult').textContent='';
 $('hodoorImport').hidden=true;clearPairPreview();
 for(const input of pairInputs)input.value='';
 for(const k of Object.keys(receipt.dataset))delete receipt.dataset[k];
 receipt.textContent='بانتظار التقريرين';hideRecommendedPeriod();
}
async function receivePair(ticket){
 if(busy||!localPair||receipt.dataset.ready!=='yes'){
  if(ticket)receipt.dataset.failed=ticket;
  return;
 }
 const revision=epoch;
 busy=true;clearPairPreview();
 const controls=[...pairInputs,$('hodoorReceive')];
 controls.forEach(x=>x.disabled=true);
 for(const k of ['failed','done','receipt','duplicate'])delete receipt.dataset[k];
 receipt.dataset.error='false';
 receipt.textContent='جارٍ التحقق من التقريرين…';
 try{
  await check();
  let payload;
  if(ticket)payload={ticket};
  else{
   const files=pairInputs.map(x=>x.files[0]);
   if(files.some(f=>!f||!f.size||!/[.]xlsx$/i.test(f.name)))throw Error('اختر ملفي Excel معًا');
   payload={attendance:await encode(files[0]),permissions:await encode(files[1])};
  }
  if(epoch!==revision)throw Error('تغيرت الجلسة');
  const result=await req(base+'hodoor/pair',payload);
  await check();
  if(epoch!==revision||result.files!==2||!/^[a-f0-9]{64}$/.test(result.id))throw Error('تعذر تأكيد الاستلام');
  receipt.dataset.receipt=result.id;
  receipt.dataset.duplicate=String(result.duplicate);
  $('hodoorReview').hidden=false;
  receipt.textContent=(result.duplicate?'سبق استلام التقريرين دون تكرار':'وصل تقرير الحضور وتقرير الاستئذان')+' · بانتظار المراجعة · الفترة '+result.from+' إلى '+result.to+' · إيصال '+result.id.slice(0,16);
  if(ticket)receipt.dataset.done=ticket;
  pairInputs.forEach(input=>input.value='');
 }catch(err){
  if(err.status===401||err.status===403)clear();
  if(epoch===revision){
   receipt.dataset.error='true';receipt.textContent=err.message;
   if(ticket)receipt.dataset.failed=ticket;
  }
 }finally{controls.forEach(x=>x.disabled=false);busy=false}
}
$('hodoorReceive').onclick=()=>receivePair(null);
$('hodoorPreview').onclick=()=>act(async()=>{
 const id=receipt.dataset.receipt;if(!localPair||!id)throw Error('استلم التقريرين أولًا');
 await check();pairPreview=null;$('hodoorCommitBox').hidden=true;$('hodoorConfirm').checked=false;$('hodoorCommit').disabled=true;
 const v=await req(base+'hodoor/pair/preview',{receipt:id});await check();
 if(receipt.dataset.receipt!==id)throw Error('تغير الإيصال');
 const box=$('hodoorPreviewResult');box.replaceChildren(el('p','السجلات: '+v.count+' | المعلمون: '+v.teachers+' | الفترة: '+v.from+' إلى '+v.to));
 for(const row of v.changedSources||[])box.append(el('p','تاريخ مصدر متغير يحتاج مراجعة: '+row.day+' · '+row.sourceType));
 pairPreview={id,token:v.reviewToken};$('hodoorCommitBox').hidden=false;
 say('تمت معاينة المصدر دون إنشاء مساءلات');
});
$('hodoorConfirm').onchange=()=>{$('hodoorCommit').disabled=!pairPreview||!$('hodoorConfirm').checked};
$('hodoorCommit').onclick=()=>act(async()=>{
 if(!pairPreview||!$('hodoorConfirm').checked||pairPreview.id!==receipt.dataset.receipt)throw Error('راجع الإيصال الحالي أولًا');
 await check();
 const v=codedMode?await req(base+'hodoor/coded-pair/commit',{envelope:pairPreview.envelope,reviewToken:pairPreview.token,acknowledgeChanges:true}):await req(base+'hodoor/pair/commit',{receipt:pairPreview.id,reviewToken:pairPreview.token,acknowledgeChanges:true});
 await check();
 clearPairPreview();$('hodoorReview').hidden=false;
 $('hodoorPreviewResult').textContent=(v.duplicate?'سبق إدخال المصدر دون تكرار':'تم تحديث '+v.changes+' سجل مصدر')+(v.drafts?'؛ '+v.drafts.created+' مسودة تنتظر توقيع المدير، '+v.drafts.needsReview+' تحتاج مراجعة مصدر، '+v.drafts.absenceReviewNeeded+' غياب يحتاج مراجعة سجل الغياب والانتظار':'')+'؛ لم يعتمد أو يوقع أو يرسل أي إجراء آليًا.';
 if(codedMode){receipt.dataset.pending='false';receipt.dataset.duplicate=String(v.duplicate===true);receipt.textContent=v.duplicate?'سبق إدخال الدفعة المرمزة':'تم قبول الدفعة المرمزة بعد مراجعة الفروق';}
 say(codedMode?'تمت معالجة الدفعة المرمزة':'تمت معالجة الاستيراد التجريبي');
 if(codedMode)await refreshRecommendedPeriod();
});
receipt.addEventListener('hodoor-pair',()=>{
 const ticket=receipt.dataset.ticket;
 delete receipt.dataset.ticket;
 if(/^[a-f0-9]{64}$/.test(ticket))receivePair(ticket);
});
async function receiveCoded(envelope){
 if(!codedMode||busy||receipt.dataset.ready!=='yes'||!envelope||!/^[a-f0-9]{64}$/.test(envelope.digest||''))return;
 const id=envelope.digest,revision=epoch;busy=true;clearPairPreview();
 for(const k of ['done','failed','receipt','duplicate','pending'])delete receipt.dataset[k];
 try{
  await check();
  const v=await req(base+'hodoor/coded-pair/preview',{envelope});await check();
  if(epoch!==revision||!/^[a-f0-9]{64}$/.test(v.reviewToken||''))throw Error('تعذر تأكيد المعاينة');
  receipt.dataset.receipt=id;
  $('hodoorReview').hidden=false;
  const box=$('hodoorPreviewResult');box.replaceChildren(el('p','السجلات: '+v.count+' | المعلمون: '+v.teachers+' | الفترة: '+v.from+' إلى '+v.to));
  for(const row of v.changedSources||[])box.append(el('p','تاريخ مصدر متغير يحتاج مراجعة: '+row.day+' · '+row.sourceType));
  if(v.requiresReview){
   pairPreview={id,token:v.reviewToken,envelope};$('hodoorCommitBox').hidden=false;
   receipt.dataset.pending='true';receipt.textContent='وصلت الدفعة المرمزة؛ راجع الفروق واعتمدها قبل التحديث.';
  }else{
   const result=await req(base+'hodoor/coded-pair/commit',{envelope,reviewToken:v.reviewToken,acknowledgeChanges:false});await check();
   if(epoch!==revision)throw Error('تغيرت الجلسة');
   receipt.dataset.duplicate=String(result.duplicate===true);
   receipt.textContent=(result.duplicate?'سبق إدخال الدفعة المرمزة':'تم تحديث '+result.changes+' سجل مصدر مرمز')+(result.drafts?'؛ '+result.drafts.created+' مسودة تنتظر توقيع المدير، '+result.drafts.needsReview+' تحتاج مراجعة مصدر، '+result.drafts.absenceReviewNeeded+' غياب يحتاج مراجعة سجل الغياب والانتظار':'')+'؛ لم يعتمد أو يوقع أو يرسل أي إجراء آليًا.';
  }
  receipt.dataset.done=id;
  if(!v.requiresReview)await refreshRecommendedPeriod();
 }catch(e){
  if(e.status===401||e.status===403)clear();
  if(epoch===revision){receipt.dataset.failed=id;receipt.textContent='تعذر قبول الدفعة المرمزة. أعد المحاولة بعد المراجعة.';}
 }finally{busy=false}
}
receipt.addEventListener('hodoor-coded',e=>{
 if(!codedMode||typeof e.detail!=='string'||e.detail.length>750000)return;
 try{receiveCoded(JSON.parse(e.detail))}catch{}
});
receipt.addEventListener('hodoor-bindings',e=>{
 if(!codedMode||busy||typeof e.detail!=='string'||e.detail.length>160000)return;
 let data;try{data=JSON.parse(e.detail)}catch{return}
 if(!data||Object.keys(data).sort().join()!=='bindings,registry'||!/^[a-f0-9]{64}$/.test(data.registry||'')||!Array.isArray(data.bindings)||!data.bindings.length||data.bindings.length>1000||data.bindings.some(x=>!x||!['account,code','account,code,kind'].includes(Object.keys(x).sort().join())||Object.hasOwn(x,'kind')&&x.kind!=='manager-self'||!Number.isSafeInteger(x.code)||x.code<1||typeof x.account!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(x.account)||/^\d{10}$/.test(x.account))||data.bindings.filter(x=>x.kind==='manager-self').length>1||new Set(data.bindings.map(x=>x.code)).size!==data.bindings.length||new Set(data.bindings.map(x=>x.account)).size!==data.bindings.length)return;
 busy=true;const revision=epoch;bindingReview=null;$('hodoorBindingReview').hidden=true;
 for(const k of ['bindingsReady','bindingsFailed'])delete receipt.dataset[k];
 (async()=>{try{
  await check();const roster=await req(base+'hodoor/roster');await check();
  if(epoch!==revision)throw Error('تغيرت الجلسة');
  const labels=new Map(roster.teachers.map(t=>[t.id,t.label]));
  const list=$('hodoorBindingList');list.replaceChildren();
  for(const row of data.bindings){if(row.kind==='manager-self'&&row.account!==roster.managerSelf?.id||row.kind!=='manager-self'&&row.account===roster.managerSelf?.id)throw Error('المدير يتطلب ربط المتابعة الشخصية الصريح');list.append(el('p',String(row.code).replace(/[0-9]/g,x=>'٠١٢٣٤٥٦٧٨٩'[x])+' · '+(row.kind==='manager-self'?'متابعة شخصية للمدير · '+roster.managerSelf.label:labels.get(row.account)||'حساب سابق أو يحتاج مراجعة')));}
  bindingReview=data;$('hodoorBindingConfirm').checked=false;$('hodoorBindingCommit').disabled=true;$('hodoorBindingReview').hidden=false;$('hodoorBindingResult').textContent='بانتظار اعتماد المدير';
  receipt.dataset.bindingsReady=data.registry;
 }catch{if(epoch===revision)receipt.dataset.bindingsFailed=data.registry}finally{busy=false}})();
});
$('hodoorBindingConfirm').onchange=()=>{$('hodoorBindingCommit').disabled=!bindingReview||!$('hodoorBindingConfirm').checked};
$('hodoorBindingCommit').onclick=()=>act(async()=>{
 if(!codedMode||!bindingReview||!$('hodoorBindingConfirm').checked)throw Error('راجع الربط أولًا');
 await check();const data=bindingReview;
 const result=await req(base+'hodoor/coded-bindings',{...data,confirm:true});await check();
 if(result.registry!==data.registry)throw Error('تعذر التحقق من الربط');
 bindingReview=null;$('hodoorBindingConfirm').checked=false;$('hodoorBindingCommit').disabled=true;
 $('hodoorBindingResult').textContent=result.added?'تم ربط الحسابات الجديدة؛ بقيت الأرقام السابقة ثابتة.':'الربط مطابق وموجود مسبقًا.';
});
function renderEvidence(items){$('evidence').replaceChildren();if(!items.length)$('evidence').textContent='لا توجد أدلة في هذه الفترة';for(const e of items){const card=el('article');card.dataset.state=e.state;card.append(el('h3',labels[e.type]+' — '+labels[e.state]),el('p',(e.teacher||'المدرسة')+' — '+hijri(e.from)+' هـ / '+e.from+' م'+(e.to!==e.from?' إلى '+hijri(e.to)+' هـ / '+e.to+' م':'')),el('p',[e.details.kind,e.details.externalState,e.details.scope,e.details.arrival,e.details.departure].filter(Boolean).map(x=>labels[x]||x).join(' / ')));const a=el('a','فتح المستند الأصلي (تنزيل)');a.href=prefix+base+'evidence/'+e.id+'/source?sessionRole=manager';a.download='';card.append(a);
 if(['draft','reviewed'].includes(e.state)){const reason=el('textarea');reason.placeholder='سبب القرار أو نتيجة المراجعة';reason.maxLength=500;reason.setAttribute('aria-label','سبب القرار');const confirmed=el('input');confirmed.type='checkbox';const checkLabel=el('label');checkLabel.append(confirmed,document.createTextNode('راجعت المستند الأصلي وأؤكد القرار'));card.append(reason,checkLabel);let paper;if(e.type==='paper'&&e.state==='draft'){paper=el('input');paper.type='checkbox';const label=el('label');label.append(paper,document.createTextNode('تحققت من توقيعي الدخول والخروج وتوقيع المدير'));card.append(label)}const actions=el('div');actions.className='actions';for(const [action,title] of e.state==='draft'?[['review','اعتماد المراجعة'],['reject','رفض الدليل']]:[['revoke','إلغاء المراجعة']]){const b=el('button',title);if(action!=='review')b.className='danger';b.onclick=()=>act(async()=>{await check();if(!reason.value.trim()||!confirmed.checked||action==='review'&&paper&&!paper.checked)throw Error('أكمل تأكيد المراجعة والسبب والتوقيعات المطلوبة');await req(base+'evidence/'+e.id+'/decision',{action,revision:e.revision,confirmed:confirmed.checked,reason:reason.value,reviewedDigest:e.fileDigest,checkedPaperSignatures:!!paper?.checked});await load();say('تم تسجيل القرار')});actions.append(b)}card.append(actions)}$('evidence').append(card)}}
let transferRange=null,transferChoices=new Map();
function transferControls(){$('transferCommit').disabled=!transferRange||!transferChoices.size||transferChoices.size>30||!$('transferConfirm').checked}
function clearTransfer(){transferRange=null;transferChoices.clear();$('transferActions').hidden=true;$('transferConfirm').checked=false;transferControls();$('transferBox').hidden=true;$('transferRows').replaceChildren();$('transferTotals').textContent=''}
function clearTransferResult(){$('transferResult').hidden=true;$('transferDocuments').replaceChildren()}
function showTransferResult(results){for(const row of results){if(!row.draft?.id)continue;const li=el('li'),a=el('a','فتح مسودة مساءلة '+row.teacher+' — '+row.day);a.href='/hani-sequential-ui.html?portal=1&record='+encodeURIComponent(row.draft.id);li.append(a);$('transferDocuments').append(li)}$('transferResult').hidden=!$('transferDocuments').children.length}
async function load(){clearTransfer();clearTransferResult();await check();const range=dateRange('reportFrom','reportTo','reportCalendar'),q='?'+new URLSearchParams(range),[r,items]=await Promise.all([req(base+'summary'+q),req(base+'evidence'+q)]);await check();$('period').textContent=hijri(range.from)+' — '+hijri(range.to)+' هـ / '+range.from+' — '+range.to+' م (تقرير أولي غير مكتمل)';$('metrics').replaceChildren();for(const [k,label] of [['needsReview','تحتاج مراجعة'],['unresolvedAbsence','غياب غير معالج'],['countedAbsence','غياب مؤكد في المعاينة'],['pendingEvidence','أدلة مسودة']]){const e=el('div');e.className='metric';e.append(el('strong',r.totals[k]),el('span',label));$('metrics').append(e)}$('rows').replaceChildren();for(const x of r.rows){const tr=el('tr');if(x.needsReview)tr.className='review';const dt=el('td');for(const v of [x.hijri+' هـ',x.gregorian+' م']){const div=el('div',v);div.className='date';dt.append(div)}tr.append(el('td',x.teacher),el('td',x.weekday),dt,el('td',labels[x.status]||x.status));$('rows').append(tr)}renderEvidence(items);say('تم عرض التقرير')}
$('entry').onsubmit=e=>{e.preventDefault();act(async()=>{await check();const t=$('type').value,cal=$('calendar').value,f=gdate($('from').value,cal),evidence={type:t};if(t!=='calendar')evidence.teacher=$('teacher').value;if(t==='paper'){Object.assign(evidence,{day:f,arrival:$('arrival').value,departure:$('departure').value})}else{Object.assign(evidence,{...dateRange('from','to','calendar'),kind:$('kind').value});if(t==='calendar')evidence.scope=$('scope').value;if(t==='fares')evidence.externalState=$('external').value}await req(base+'evidence',{evidence,file:await encode($('file').files[0])});$('file').value='';await check();const from=evidence.day||evidence.from,to=evidence.day||evidence.to;for(const [id,v] of [['reportFrom',from],['reportTo',to]]){$(id).value=$('reportCalendar').value==='hijri'?hijri(v):v;updateDate(id,'reportCalendar')}say('تم حفظ المسودة دون اعتماد');await load();say('تم حفظ المسودة دون اعتماد')})};
$('transferPreview').onclick=()=>act(async()=>{clearTransfer();await check();const range=dateRange('reportFrom','reportTo','reportCalendar'),r=await req(base+'transfer-preview?'+new URLSearchParams(range));await check();const labels={'existing-ledger':'يوجد غياب في السجل — لا تكرار','unresolved':'غير معالج — لا ترحيل','pending-evidence':'دليل معلق — لا ترحيل','blocked':'ممنوع الربط','candidate':'مرشح للمراجعة النهائية'};$('transferTotals').textContent=Object.entries(r.totals).map(([k,n])=>labels[k]+': '+n).join(' | ');for(const item of r.items){const tr=el('tr');if(item.state!=='candidate'&&item.state!=='existing-ledger')tr.className='review';tr.append(el('td',item.teacher),el('td',item.hijri+' هـ / '+item.day+' م'),el('td',labels[item.state]));const cell=el('td');if(r.transferEnabled&&item.state==='candidate'){const checkBox=el('input');checkBox.type='checkbox';checkBox.setAttribute('aria-label','اختيار غياب '+item.teacher+' '+item.day);const k=JSON.stringify([item.teacher,item.day]);checkBox.onchange=()=>{if(checkBox.checked)transferChoices.set(k,{teacher:item.teacher,day:item.day,fingerprint:item.fingerprint});else transferChoices.delete(k);transferControls()};cell.append(checkBox)}tr.append(cell);$('transferRows').append(tr)}if(r.transferEnabled&&r.totals.candidate){transferRange=range;$('transferActions').hidden=false}transferControls();$('transferBox').hidden=false;say('تمت معاينة الربط دون كتابة')});
$('transferConfirm').onchange=transferControls;$('transferCommit').onclick=()=>act(async()=>{await check();if(!transferRange||!$('transferConfirm').checked||!transferChoices.size)throw Error('اختر الغياب وأكد مراجعته أولا');const payload={...transferRange,confirmed:true,items:[...transferChoices.values()]};clearTransfer();let r;try{r=await req(base+'transfer-commit',payload)}catch(e){if(e.status===409)throw Error('تغيرت المعاينة أو سُجل الغياب سابقًا. أعد المعاينة قبل المحاولة.');throw e}await check();await load();showTransferResult(r.results);say('تم تسجيل '+r.results.length+' حالة وإنشاء مسودات المساءلة. راجع حصص الانتظار وسجل الغياب.')});for(const id of ['reportFrom','reportTo'])$(id).addEventListener('input',()=>{clearTransfer();clearTransferResult()});$('reportCalendar').addEventListener('change',()=>{clearTransfer();clearTransferResult()});
const downloadXlsx=combined=>act(async g=>{
 await check();const range=dateRange('reportFrom','reportTo','reportCalendar'),q=new URLSearchParams(range);
 const response=await fetch(prefix+base+(combined?'attendance-actions.xlsx?':'absence-report.xlsx?')+q,{cache:'no-store',credentials:'same-origin',headers:{'X-Hani-Role':'manager'}});
 if(!response.ok)throw Object.assign(Error('تعذر تنزيل تقرير الغياب المؤكد'),{status:response.status});
 const blob=await response.blob();await check();
 const current=dateRange('reportFrom','reportTo','reportCalendar');
 if(g!==epoch||document.hidden||current.from!==range.from||current.to!==range.to)throw Error('تغيرت الجلسة أو الفترة؛ أعد التنزيل');
 const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=(combined?'attendance-actions-':'absence-only-')+range.from+'-to-'+range.to+'.xlsx';document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
 say(combined?'تم إعداد تقرير الغياب والإجازات والمهام؛ دون تعديل السجل':'تم إعداد تقرير الغياب المؤكد؛ لا ترحيل من هذا التنزيل');
});
$('absenceXlsx').onclick=()=>downloadXlsx(false);$('actionsXlsx').onclick=()=>downloadXlsx(true);
$('load').onclick=()=>act(load);$('print').onclick=()=>window.print();
async function enter(){clear();const me=await req('me');if(me.role!=='manager')throw Error('هذه الصفحة للمدير فقط');owner=me.id;
 if(cleanIntake&&location.protocol==='https:'){
  let status;
  try{status=await req(base+'hodoor/coded-status')}catch(e){if(e.status!==404)throw e}
  if(status?.ready===true&&status.mode==='approved-coded'){
   await check();codedMode=true;$('panel').hidden=false;$('reconciliationBack').href='/clean-v5/index.html?role=manager&view=hodoor&mode=cumulative';
   for(const child of $('panel').children)child.hidden=child.id!=='hodoorImport';
   $('hodoorRawFiles').hidden=true;$('hodoorReceive').hidden=true;$('hodoorPreview').hidden=true;
   $('reconciliationIntro').textContent='استقبال البيانات المرمزة فقط. لا ترفع ملفات حضوري الأصلية أو المرفقات هنا.';
   $('hodoorIntro').textContent='افتح حضوري الرسمي واضغط تحديث حضوري في Edge. عند وجود فروق تحتاج المراجعة، راجعها من هذه الصفحة.';
   $('hodoorConfirmText').textContent='راجعت الفروق وأؤكد تحديث المصدر';$('hodoorCommit').textContent='اعتماد الدفعة المرمزة';
   receipt.dataset.ready='yes';receipt.dataset.mode='approved-coded';receipt.textContent=status.latestDay?'آخر استيراد حتى '+status.latestDay:'بانتظار أول دفعة مرمزة';showRecommendedPeriod(status);say('جاهز لاستقبال الدفعة المرمزة');return;
  }
  say('مسار الاستيراد المرمز غير جاهز. أعد فتح الصفحة بعد التحقق من الخدمة.',true);return;
 }
 const teachers=await req('staff-directory');await check();$('teacher').replaceChildren(...teachers.filter(x=>x.role==='teacher').map(x=>new Option(x.id,x.id)));$('panel').hidden=false;await load();
 if(localPair&&owner==='acceptance-manager'){$('hodoorImport').hidden=false;receipt.dataset.ready='yes'}}
window.addEventListener('pagehide',clear);window.addEventListener('pageshow',e=>{if(e.persisted)act(enter)});window.addEventListener('focus',()=>{if(owner&&!busy)act(async()=>{await check();if(codedMode)await refreshRecommendedPeriod();if(owner)say('الجلسة نشطة')})});act(enter);
})();