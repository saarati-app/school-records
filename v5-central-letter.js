'use strict';
(()=>{
 const makeDate=()=>{const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}),p=Object.fromEntries(fmt.formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
 window.HaniCentralLetterToday=makeDate;
 const req=(suffix,options)=>fetch('/api/signing/'+suffix,{credentials:'same-origin',cache:'no-store',...options});
 window.HaniConfirmCentralLetter=async id=>{
  const d=db.letters?.find(x=>String(x.id)===String(id));
  if(!d||!d.centralLetterNumberRequired)throw Error('المسودة غير موجودة.');
  if(d.transactionNumber&&(!d.tableV1||d.centralLetterHash))return;
  if(!navigator.onLine)throw Error('الخطاب محفوظ كمسودة؛ يلزم الاتصال لاعتماد رقم الإصدار.');
  const session=await req('me');if(!session.ok)throw Error('سجّل الدخول لاعتماد الخطاب.');
  const owner=(await session.json()).id;
  if(d.centralLetterOwner&&d.centralLetterOwner!==owner)throw Error('هذه المسودة مرتبطة بحساب آخر.');
  d.centralLetterOwner=owner;await writeSchool49(db);
  const letter=Object.fromEntries(['id','assignment','letterIdentityVersion','title','recipient','body','teacher','reason','details','from','to','tableV1'].filter(k=>d[k]!==undefined).map(k=>[k,d[k]]));
  const r=await req('legacy-stage/letter',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedAccount:owner,letter})});
  if(!r.ok)throw Error('الخطاب محفوظ كمسودة؛ لم يؤكد المركز الرقم بعد.');
  const n=await r.json(),after=await req('me');
  if(!after.ok||(await after.json()).id!==owner||n.id!==String(id)||typeof n.number!=='string'||!/^\d+$/.test(n.number)||!/^\d{4}-\d{2}-\d{2}$/.test(n.date)||d.tableV1&&!/^[a-f0-9]{64}$/.test(n.hash||''))throw Error('تعذر التحقق من الرقم المركزي لهذا الحساب.');
  const row=db.letters.find(x=>String(x.id)===String(id));if(!row)throw Error('المسودة لم تعد متاحة.');for(const item of new Set([d,row])){item.transactionNumber=n.number;item.date=n.date;if(d.tableV1)item.centralLetterHash=n.hash;}
  try{await writeSchool49(db);}catch(e){delete d.transactionNumber;if(d.tableV1)delete d.centralLetterHash;throw e;}
 };

 // New assignment letters use the same canonical native reference in the central
 // signing engine. A manager explicitly opens the signing flow; no signature
 // is inferred, uploaded in another person's name, or sent through old demo adapters.
 const getJson=async(suffix,options)=>{const r=await req(suffix,options);if(!r.ok)throw Object.assign(Error('تعذر فتح مسار التوقيع المركزي ('+r.status+')'),{status:r.status});return r.json()};
 const centralRef=async(owner,id)=>'v5-native-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner+'\nletters\n'+id))),n=>n.toString(16).padStart(2,'0')).join('');
 const base64=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(blob)});
 let assignmentBusy=false;
 window.HaniOpenCentralAssignment=async id=>{
  if(assignmentBusy)return;assignmentBusy=true;
  try{
   const d=db.letters?.find(x=>String(x.id)===String(id));
   if(!d||!d.assignment||d.letterIdentityVersion!==1)throw Error('التكليف المعتمد غير موجود.');if(d.cancelled2026)throw Error('هذا التكليف ملغى؛ افتح تكليفًا جديدًا عند التصحيح.');
   if(!navigator.onLine)throw Error('يلزم الاتصال بمرفقي لفتح التوقيع التتابعي.');
   await window.HaniConfirmCentralLetter(d.id);
   const actor=await getJson('me');if(actor.role!=='manager'||!actor.id||d.centralLetterOwner&&d.centralLetterOwner!==actor.id)throw Error('يلزم حساب مدير المدرسة نفسه.');
   const recordId=await centralRef(actor.id,d.id);
   const read=async()=>{try{return await getJson('records/'+recordId)}catch(e){if(e.status===404)return null;throw e}};
   let record=await read(),expectedTeacher=null;
   if(!record){
    const directory=await getJson('legacy-stage/bindings');
    const source=String(d.teacher??'');
    const staff=(directory.staff||[]).filter(x=>String(x.id)===source);
    const binding=(directory.bindings||[]).filter(x=>String(x.source)===source&&x.active===true&&(directory.accounts||[]).some(a=>a.id===x.target));
    if(staff.length!==1||binding.length!==1)throw Error('اربط المعلم المختار بحسابه الفعلي النشط أولاً من إدارة الحسابات.');
    const teacher=binding[0].target;expectedTeacher=teacher;
    const unsigned=doc('letters',{...d,signature:null,signatures4951:{}});
    if(!unsigned.pages?.[0]?.letterIdentity?.assignment)throw Error('تعذرت معاينة نموذج التكليف المعتمد.');
    for(const p of unsigned.pages){delete p.signature;delete p.teacherMarks12;if(p.letterIdentity)p.letterIdentity.centralSource=true;}
    unsigned.letterUnsignedSource=true;
    // The raw renderer writes signature positions onto this exact doc; do not call legacy mark wrappers that copy it or replay saved signatures.
    const blob=await basePdf12(unsigned);
    const positions=unsigned.letterSigningPositions;
    if(!(blob instanceof Blob)||!Array.isArray(positions)||positions.length!==2||positions[0].slot!=='manager'||positions[1].slot!=='teacher'||positions.some(p=>!Number.isInteger(p.page)||p.page<1||!['x','y','w','h'].every(k=>Number.isFinite(p[k]))||p.x<0||p.y<0||p.w<=0||p.h<=0||p.x+p.w>1||p.y+p.h>1))throw Error('تعذر تحديد مواضع التوقيع في النموذج؛ لم يُرسل شيء.');
    const data=await base64(blob);if(!data||data.length>3130292)throw Error('المستند أكبر من الحد المسموح للتوقيع.');
    const after=await getJson('me');if(after.id!==actor.id||after.role!=='manager')throw Error('تغيرت الجلسة قبل الإنشاء.');
    const body='تكليف معلم بالقيام بأعمال مدير المدرسة\n'+unsigned.pages[0].lines.join('\n');
    try{record=await getJson('records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:recordId,body,slots:[{id:'manager',account:actor.id,role:'manager'},{id:'teacher',account:teacher,role:'teacher'}],source:{pdf:data,positions,letterSigningVersion:2}})})}catch(e){record=await read();if(!record)throw e;}
   }
   if(record.cancelled)throw Error('هذا الطلب ملغى؛ لا يمكن إرساله مجددًا.');
   if(record.id!==recordId||String(record.transactionNumber)!==String(d.transactionNumber)||record.slots?.length!==2||record.slots[0]?.id!=='manager'||record.slots[0]?.account!==actor.id||record.slots[1]?.id!=='teacher'||record.slots[1]?.role!=='teacher'||(expectedTeacher&&record.slots[1]?.account!==expectedTeacher)||!record.source||!record.body?.startsWith('تكليف معلم بالقيام بأعمال مدير المدرسة\n'))throw Error('لم يطابق المستند المركزي التكليف؛ لم يُرسل شيء.');
   const finalActor=await getJson('me');if(finalActor.id!==actor.id)throw Error('تغيرت الجلسة؛ افتح التكليف مجدداً.');
   const destination='/hani-sequential-ui.html?portal=1&v5=1&record='+encodeURIComponent(recordId);window.HaniViewGuard?.remember();if(typeof window.HaniViewGuard?.navigate==='function')window.HaniViewGuard.navigate(destination);else location.assign(destination);
  }finally{assignmentBusy=false;}
 };
 function mountAssignmentSigning(){
  if(typeof route==='undefined'||typeof draft==='undefined'||route!=='preview'||!draft?.pages?.[0]?.letterIdentity?.assignment)return;
  const l=draft.pages[0].letterIdentity,id=String(draft.id??l.id??'');
  if(!id||!db.letters?.some(x=>String(x.id)===id&&x.assignment&&x.letterIdentityVersion===1))return;
  const app=document.getElementById('app');if(!app)return;
  let b=app.querySelector('[data-sign4951]')||app.querySelector('#v5-assignment-central-sign');
  if(!b){b=document.createElement('button');b.type='button';b.className='primary';b.id='v5-assignment-central-sign';(app.querySelector('.toolbar')||app).prepend(b);}
  b.textContent='فتح التوقيع التتابعي والاعتماد';b.onclick=async()=>{b.disabled=true;try{await window.HaniOpenCentralAssignment(id)}catch(e){alert(e.message)}finally{b.disabled=false}};
  const download=app.querySelector('[data-act="downloadPDF"]');if(download)download.textContent='تنزيل معاينة غير معتمدة';
 }
 // The raw V5 boot loader evaluates the original runtime after this hosted script.
 // Install only after draw exists, and observe the entry point for subsequent redraws.
 // Optional bounded structured table in a blank official letter. All cell
 // input is maintained on the draft (not HTML); the server validates and
 // seals the content and the exact personal signer accounts at issuance.
 const tableLimits={rows:20,cols:6,cell:180,text:6000,signs:12};
 const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 function signerKey(s){return s?s.role+':'+s.account+':'+(s.sourceStaff||''):'';}
 function tableSlots(t,manager){
  const out=[{id:'manager',role:'manager',account:manager}];t.rows.forEach((row,i)=>row.forEach((cell,j)=>{if(cell.signer)out.push({id:'cell-'+(i+1)+'-'+(j+1),role:cell.signer.role,account:cell.signer.account})}));return out;
 }
 function validateDraftTable(t){
  if(!t)return;
  const cells=t.rows.flat();if(!cells.some(c=>c.text.trim()||c.signer))throw Error('الجدول فارغ؛ أدخل البيانات أو أزل الجدول.');
  if(cells.reduce((n,c)=>n+c.text.length,0)>tableLimits.text||cells.some(c=>c.text.length>tableLimits.cell))throw Error('اختصر النص أو قسّم الجدول على خطابات؛ تجاوز الحد المسموح.');
  if(cells.filter(c=>c.signer).length>tableLimits.signs)throw Error('الحد ١٢ خانة توقيع في الخطاب؛ قسّم الطلب على خطابات.');
 }
 function mountTableEditor(){
  if(typeof route==='undefined'||route!=='letterForm'||draft?.assignment)return;
  const f=document.getElementById('editor');if(!f||f.querySelector('[data-letter-table-editor]'))return;
  const box=make('details');box.dataset.letterTableEditor='1';box.className='letter-optional';box.style.cssText='min-width:0;max-width:100%;box-sizing:border-box';
  box.append(make('summary','جدول داخل الخطاب (اختياري)'),make('p','اكتب في الخلايا أو الصق جدولًا من Excel. اختر التوقيع عند الحاجة.'));
  const controls=make('div');controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px;align-items:end';
  function number(label,value,max,id){const wrap=make('label',label),n=make('input');n.type='number';n.min='1';n.max=String(max);n.value=String(value);n.id=id;n.style.cssText='width:90px;max-width:100%';wrap.append(n);controls.append(wrap);return n;}
  const rows=number('عدد الصفوف',draft.tableV1?.rows?.length||3,tableLimits.rows,'letter-table-rows'),cols=number('عدد الأعمدة',draft.tableV1?.rows?.[0]?.length||3,tableLimits.cols,'letter-table-cols');
  const button=(label,id)=>{const b=make('button',label);b.type='button';b.id=id;controls.append(b);return b;};
  const set=button('إنشاء / تحديث الجدول','letter-table-create'),remove=button('إزالة الجدول','letter-table-remove'),refresh=button('تحديث حسابات التوقيع','letter-table-accounts');
  const info=make('p');info.setAttribute('role','status');info.id='letter-table-status';
  const scroll=make('div');scroll.style.cssText='overflow:auto;max-width:100%;width:100%;overscroll-behavior:contain';scroll.id='letter-table-grid';box.append(controls,info,scroll);
  const quick=make('details');quick.className='letter-optional';quick.dataset.letterQuickSign='1';const quickSummary=make('summary','تواقيع المعلمين بالعلم (اختياري)');const quickChoices=make('div');quickChoices.className='letter-quick-choices';const quickStatus=make('small');quickStatus.setAttribute('role','status');const quickAdd=make('button','إضافة المحددين');quickAdd.type='button';quickAdd.className='primary';quickAdd.id='letter-quick-add';quickAdd.disabled=true;quick.append(quickSummary,quickChoices,quickAdd,quickStatus);
  f.insertBefore(quick,f.lastElementChild);f.insertBefore(box,f.lastElementChild);
  let options=[],valid=false,loading=false;const item=draft;
  const quickExisting=()=>new Set((item.tableV1?.rows||[]).flat().filter(c=>c.signer?.role==='teacher').map(c=>c.signer.account));
  function paintQuick(){
   if(!current())return;const previous=new Set([...quickChoices.querySelectorAll('input:checked:not(:disabled)')].map(i=>i.value)),selected=quickExisting();quickChoices.replaceChildren();
   quickSummary.textContent='تواقيع المعلمين بالعلم (اختياري)'+(selected.size?' · '+selected.size+' محدد':'');
   const teachers=options.filter(o=>o.signer.role==='teacher');if(!teachers.length){quickChoices.append(make('p',valid?'لا يوجد معلم مرتبط بحساب نشط.':'جارٍ تحميل المعلمين…'));quickAdd.disabled=true;return;}
   for(const o of teachers){const l=make('label'),ch=make('input');ch.type='checkbox';ch.value=o.signer.account;ch.dataset.letterQuickTeacher='1';ch.checked=selected.has(ch.value)||previous.has(ch.value);ch.disabled=selected.has(ch.value);ch.onchange=()=>{quickAdd.disabled=!quickChoices.querySelector('input:checked:not(:disabled)')};l.append(ch,document.createTextNode(o.label.replace(/ — معلم$/,'')));quickChoices.append(l);}
   quickAdd.disabled=!quickChoices.querySelector('input:checked:not(:disabled)');
  }
  quickAdd.onclick=()=>{
   const selected=[...quickChoices.querySelectorAll('input:checked:not(:disabled)')].map(i=>options.find(o=>o.signer.account===i.value&&o.signer.role==='teacher')).filter(Boolean);
   if(!selected.length||!valid)return;
   const before=item.tableV1?.rows||[[{text:'اسم المعلم'},{text:'التوقيع بالعلم'}]],cols=before[0]?.length||2;
   const signCount=before.flat().filter(c=>c.signer).length;
   if(before.length+selected.length>tableLimits.rows||signCount+selected.length>tableLimits.signs){quickStatus.textContent='تجاوز الحد المسموح؛ اختصر الجدول أو قسّم الخطاب.';return;}
   const next=before.concat(selected.map(o=>Array.from({length:cols},(_,j)=>j===0?{text:o.label.replace(/ — معلم$/,''),...(cols===1?{signer:{...o.signer}}:{})}:j===1?{text:'بالعلم',signer:{...o.signer}}:{text:''})));
   item.tableV1={version:1,rows:next};rows.value=String(next.length);controls.querySelector('#letter-table-cols').value=String(cols);paint();quickStatus.textContent='تمت إضافة '+selected.length+' خانة توقيع.';quick.open=false;
  };
  quick.addEventListener('toggle',()=>{if(quick.open&&!valid&&!loading)void loadAccounts();else if(quick.open)paintQuick();});box.addEventListener('toggle',()=>{if(box.open&&!valid&&!loading)void loadAccounts();});
  const current=()=>box.isConnected&&route==='letterForm'&&draft===item;
  const cellOptions=(select,saved)=>{select.replaceChildren(new Option('بدون توقيع',''));for(const o of options)select.add(new Option(o.label,signerKey(o.signer)));const key=signerKey(saved);if(key&&!options.some(o=>signerKey(o.signer)===key))select.add(new Option('حساب محدد سابقًا — '+saved.account,key));select.value=key;};
  function paint(){
   if(!current())return;scroll.replaceChildren();remove.disabled=!item.tableV1;paintQuick();
   if(!item.tableV1)return;
   const grid=make('table');grid.dir='rtl';grid.style.cssText='border-collapse:separate;border-spacing:6px;width:max-content;min-width:100%;text-align:start';
   item.tableV1.rows.forEach((row,ri)=>{const tr=grid.insertRow();row.forEach((cell,ci)=>{
    const td=tr.insertCell();td.style.cssText='border:1px solid #b8cdc6;padding:6px;min-width:155px;max-width:240px;vertical-align:top';
    const label=make('label','صف '+(ri+1)+'، عمود '+(ci+1));const input=make('textarea');input.maxLength=tableLimits.cell;input.rows=3;input.value=cell.text;input.dataset.letterCell=(ri+1)+'-'+(ci+1);input.style.cssText='width:100%;min-width:140px;box-sizing:border-box;resize:vertical';
    input.oninput=()=>{cell.text=input.value;};label.append(input);td.append(label);
    input.addEventListener('paste',event=>{const pasted=event.clipboardData?.getData('text/plain');if(!pasted?.includes('\t'))return;const matrix=pasted.replace(/\r/g,'').trimEnd().split('\n').map(x=>x.split('\t'));if(ri+matrix.length>item.tableV1.rows.length||matrix.some(r=>ci+r.length>row.length||r.some(v=>v.length>tableLimits.cell))){event.preventDefault();info.textContent='البيانات المنسوخة أكبر من الجدول؛ وسّع الجدول أو اختصر النص أولاً.';return;}event.preventDefault();matrix.forEach((r,i)=>r.forEach((v,j)=>item.tableV1.rows[ri+i][ci+j].text=v));paint();});
    const signLabel=make('label','التوقيع');const select=make('select');select.dataset.letterSigner=(ri+1)+'-'+(ci+1);select.style.cssText='width:100%;box-sizing:border-box';cellOptions(select,cell.signer);select.onchange=()=>{if(!select.value)delete cell.signer;else{const found=options.find(o=>signerKey(o.signer)===select.value);if(found)cell.signer={...found.signer};}paintQuick();};
    signLabel.append(select);td.append(signLabel);
   })});scroll.append(grid);
  }
  async function loadAccounts(){
   if(loading)return;loading=true;try{info.textContent='جارٍ تحميل الحسابات الموثقة…';quickStatus.textContent='جارٍ تحميل المعلمين…';const actor=await getJson('me'),links=await getJson('legacy-stage/bindings'),directory=await getJson('account-admin');
    if(actor.role!=='manager'||!actor.id||directory.manager!==actor.id)throw Error('للمدير فقط');
    const result=[{label:'المدير — حسابك',signer:{role:'manager',account:actor.id}}];
    for(const binding of links.bindings||[]){const staff=(links.staff||[]).find(x=>x.id===binding.source);if(binding.active&&staff&&(directory.accounts||[]).some(x=>x.id===binding.target&&x.role==='teacher'&&x.active&&x.has_password))result.push({label:staff.name+' — معلم',signer:{role:'teacher',account:binding.target,sourceStaff:binding.source}});}
    for(const a of directory.accounts||[])if(a.role==='supervisor'&&a.active&&a.has_password&&!a.id.startsWith('supervisor-shared-'))result.push({label:a.id+' — مشرف بحساب شخصي',signer:{role:'supervisor',account:a.id}});
    if(!current())return;options=result;valid=true;info.textContent='اختر حسابًا موثقًا، أو اترك الخانة نصية.';quickStatus.textContent='';paint();
   }catch(e){if(current()){info.textContent='تعذر تحميل الحسابات. يمكنك تعبئة النص الآن، والتوقيعات بعد الاتصال.';quickStatus.textContent='تعذر تحميل المعلمين؛ أعد فتح القائمة عند الاتصال.';}}finally{loading=false;}
  }
  set.onclick=()=>{const r=Number(rows.value),c=Number(cols.value);if(!Number.isInteger(r)||r<1||r>tableLimits.rows||!Number.isInteger(c)||c<1||c>tableLimits.cols){info.textContent='الحد ٢٠ صفًا و٦ أعمدة.';return;}const before=item.tableV1?.rows||[];if(before.some((row,i)=>row.some((cell,j)=>(i>=r||j>=c)&&(cell.text||cell.signer)))&&!confirm('سيُزال محتوى الخانات خارج الأبعاد الجديدة. متابعة؟'))return;item.tableV1={version:1,rows:Array.from({length:r},(_,i)=>Array.from({length:c},(_,j)=>before[i]?.[j]||{text:''}))};paint();if(!valid)void loadAccounts();};
  remove.onclick=()=>{if(!item.tableV1||!confirm('إزالة جدول هذه المسودة؟'))return;delete item.tableV1;paint();};
  refresh.onclick=()=>void loadAccounts();
  f.addEventListener('submit',event=>{try{if(quickChoices.querySelector('input:checked:not(:disabled)')){quickAdd.click();if(quickChoices.querySelector('input:checked:not(:disabled)'))throw Error('راجع خانات التوقيع المحددة.');}validateDraftTable(item.tableV1);}catch(e){event.preventDefault();event.stopImmediatePropagation();info.textContent=e.message;}},true);
  f.addEventListener('click',event=>{if(event.target.closest('button')?.textContent.trim()!=='معاينة قبل الحفظ')return;try{if(quickChoices.querySelector('input:checked:not(:disabled)')){quickAdd.click();if(quickChoices.querySelector('input:checked:not(:disabled)'))throw Error('راجع خانات التوقيع المحددة.');}validateDraftTable(item.tableV1)}catch(e){event.preventDefault();event.stopImmediatePropagation();quick.open=true;quickStatus.textContent=e.message}},true);
  paint();if(item.tableV1)void loadAccounts();
 }
 let tableBusy=false;
 window.HaniOpenCentralTableLetter=async id=>{
  if(tableBusy)return;tableBusy=true;
  try{
   const local=db.letters.find(x=>String(x.id)===String(id));if(!local?.tableV1||local.assignment||local.cancelled2026)throw Error('الخطاب غير متاح.');
   await window.HaniConfirmCentralLetter(id);
   const actor=await getJson('me'),stage=await getJson('legacy-stage');
   if(actor.role!=='manager'||!actor.id)throw Error('للمدير فقط');
   const letter=stage.payload?.letters?.find(x=>String(x.id)===String(id));if(!letter?.centralLetterHash||!letter.tableV1||!letter.transactionNumber||letter.cancelled2026)throw Error('لم يؤكد الخادم الخطاب النهائي.');
   validateDraftTable(letter.tableV1);const recordId=await centralRef(actor.id,id),slots=tableSlots(letter.tableV1,actor.id);
   let record;try{record=await getJson('records/'+recordId)}catch(e){if(e.status!==404)throw e;}
   if(!record){
    const unsigned=doc('letters',{...letter,letterIdentityVersion:1,signature:null,signatures4951:{}});
    if(!unsigned.pages?.[0]?.letterIdentity?.tableV1)throw Error('تعذر إعداد الجدول.');
    for(const p of unsigned.pages){delete p.signature;delete p.teacherMarks12;if(p.letterIdentity)p.letterIdentity.centralSource=true;}unsigned.letterUnsignedSource=true;
    const blob=await basePdf12(unsigned),rawPositions=unsigned.letterSigningPositions||[],positions=slots.map(s=>rawPositions.find(p=>p.slot===s.id));
    if(!(blob instanceof Blob)||positions.length!==rawPositions.length||positions.some(p=>!p||!Number.isInteger(p.page)||p.page<1||!['x','y','w','h'].every(k=>Number.isFinite(p[k]))||p.x<0||p.y<0||p.w<=0||p.h<=0||p.x+p.w>1||p.y+p.h>1))throw Error('تعذر تحديد جميع خانات التوقيع بدقة.');
    const data=await base64(blob);if(data.length>3130292)throw Error('المستند أكبر من الحد المسموح للتوقيع. يُفضّل تقسيم الجدول إلى خطابين؛ لم يُرسل شيء.');
    const again=await getJson('me');if(again.id!==actor.id||again.role!=='manager')throw Error('تغير الحساب.');
    const body='خطاب رسمي بجدول توقيع\n'+unsigned.pages[0].lines.join('\n');
    try{record=await getJson('records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:recordId,body,slots,source:{pdf:data,positions,letterSigningVersion:2}})})}catch(e){try{record=await getJson('records/'+recordId)}catch{throw e}}
   }
   if(record.cancelled||record.id!==recordId||String(record.transactionNumber)!==String(letter.transactionNumber)||record.slots?.length!==slots.length||slots.some((s,i)=>record.slots[i].id!==s.id||record.slots[i].role!==s.role||record.slots[i].account!==s.account)||!record.source||!record.body?.startsWith('خطاب رسمي بجدول توقيع\n'))throw Error('الخطاب المركزي غير مطابق أو ملغى.');
   const destination='/hani-sequential-ui.html?portal=1&v5=1&record='+encodeURIComponent(recordId);window.HaniViewGuard?.remember();if(typeof window.HaniViewGuard?.navigate==='function')window.HaniViewGuard.navigate(destination);else location.assign(destination);
  }finally{tableBusy=false;}
 };
 function mountTableSigning(){
  if(typeof route==='undefined'||typeof draft==='undefined')return;
  const app=document.getElementById('app');
  if(route==='letters')for(const row of db.letters||[])if(row.tableV1&&!row.centralLetterHash){const open=[...app.querySelectorAll('[data-kind="letters"][data-id]')].find(b=>b.dataset.id===String(row.id)),line=open?.closest('.listrow');if(line&&!line.querySelector('[data-edit-table-letter]')){const edit=make('button','تعديل المسودة');edit.type='button';edit.dataset.editTableLetter='1';edit.onclick=()=>{draft=JSON.parse(JSON.stringify(row));go('letterForm')};line.append(edit)}}
  if(route!=='preview'||!draft?.id||!draft.pages?.[0]?.letterIdentity?.tableV1)return;
  const row=db.letters.find(x=>String(x.id)===String(draft.id));if(!row||row.cancelled2026)return;
  const b=make('button','فتح التوقيع التتابعي للخطاب');b.type='button';b.className='primary';b.id='v5-table-central-sign';b.onclick=async()=>{b.disabled=true;try{await window.HaniOpenCentralTableLetter(row.id)}catch(e){alert(e.message)}finally{b.disabled=false}};
  if(!app.querySelector('#v5-table-central-sign'))(app.querySelector('.toolbar')||app).prepend(b);
  if(row.tableV1.rows.some(cells=>cells.some(cell=>cell.signer))){const download=app.querySelector('[data-act="downloadPDF"]');if(download)download.textContent='تنزيل معاينة غير معتمدة';}
 }
 function showNativeCancellation(){
  if(typeof route==='undefined'||typeof db==='undefined')return;
  const app=document.getElementById('app');if(!app)return;
  for(const node of app.querySelectorAll('[data-kind][data-id]')){
   const row=db[node.dataset.kind]?.find?.(x=>String(x.id)===node.dataset.id);
   if(row?.cancelled2026&&!node.dataset.cancelledNative){node.dataset.cancelledNative='1';const label=document.createElement('small');label.textContent='ملغى — الرقم محفوظ';node.append(label);}
  }
  if(route!=='preview'||!draft)return;
  const cancelled=['letters','meetings','duties'].flatMap(k=>db[k]||[]).find(x=>x.cancelled2026&&(String(draft.id??'')===String(x.id)||String(draft.path||'').endsWith('/'+x.id+'.pdf')));
  if(!cancelled)return;
  for(const button of app.querySelectorAll('button'))if(button.matches('[data-act="downloadPDF"],[data-sign4951],#v5-assignment-central-sign,#v5-table-central-sign')||['تعديل الاجتماع والموعد القادم','حذف الاجتماع'].includes(button.textContent.trim()))button.hidden=true;
  const banner=document.createElement('p');banner.style.cssText='background:#fbe8e8;color:#8d3030;padding:12px;border-radius:8px';banner.textContent='مستند ملغى — '+String(cancelled.cancelled2026.reason||'')+' (الرقم والتاريخ محفوظان)';
  if(!app.querySelector('[data-native-cancel-banner]')){banner.dataset.nativeCancelBanner='1';app.prepend(banner);}
 }
 function reconcileLetterTools(f){
  const tools=f.querySelector('.letter-sign-tools');if(!tools)return;
  for(const use of [...f.querySelectorAll('.use35')]){if(tools.contains(use))continue;const bar=use.closest('.toolbar');if(!bar||!f.contains(bar))continue;const parent=bar.parentElement,candidate=parent!==f&&parent.querySelector('.marks35')?parent:bar;if(tools.contains(candidate)||candidate===f)continue;
   if(tools.querySelector('.use35'))candidate.remove();else tools.append(candidate);
  }
  if(draft?.assignment)tools.querySelector('.use35')?.setAttribute('hidden','');
 }
 function mountCompactLetterForm(){
  if(typeof route==='undefined'||route!=='letterForm'||!draft?.letterIdentityVersion)return;
  const f=document.getElementById('editor');if(!f)return;if(f.dataset.letterCompact){reconcileLetterTools(f);return;}f.dataset.letterCompact='1';f.classList.add('letter-compact-form');
  if(!document.getElementById('letter-compact-style')){const css=make('style');css.id='letter-compact-style';css.textContent='.letter-compact-form{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px!important;align-items:start;padding:12px!important;min-width:0}.letter-compact-form>label{margin:0!important;min-width:0;display:block}.letter-compact-form>label>input:not(.hani-hijri-native),.letter-compact-form>label>select,.letter-compact-form>label>textarea{margin:4px 0 0!important;width:100%;box-sizing:border-box;min-width:0}.letter-compact-form>label>input:not(.hani-hijri-native),.letter-compact-form>label>select{min-height:42px}.letter-compact-form .letter-compact-wide,.letter-compact-form>details,.letter-compact-form>.formgrid,.letter-compact-form>.row{grid-column:1/-1;min-width:0}.letter-compact-form>.formgrid{margin:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.letter-compact-form .letter-date-label>div{display:none!important}.letter-compact-form .letter-date-label .hani-hijri-field{margin:2px 0 0;gap:2px}.letter-compact-form .letter-optional{border:1px solid #bed4cc;border-radius:10px;padding:9px 12px;background:#f4f8f6;margin:0!important;box-sizing:border-box;max-width:100%}.letter-compact-form .letter-optional summary{font-weight:700;color:#174c43;cursor:pointer;min-height:22px}.letter-compact-form .letter-optional[open] summary{margin-bottom:10px}.letter-compact-form .letter-optional p{margin:4px 0}.letter-compact-form .letter-quick-choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;max-height:230px;overflow:auto;overscroll-behavior:contain;margin-bottom:8px}.letter-compact-form .letter-quick-choices label{display:flex;align-items:center;gap:7px;border:1px solid #c5d8d1;padding:8px;border-radius:8px;background:white;min-width:0}.letter-compact-form .letter-quick-choices input{width:auto!important;margin:0!important;flex:0 0 auto}.letter-compact-form .letter-compact-meta{grid-column:1/-1;background:#eff6f3;padding:8px 10px;border-radius:9px;display:flex;align-items:center;flex-wrap:wrap;column-gap:18px;row-gap:2px;font-size:13px;color:#254d40}.letter-compact-form .letter-compact-meta p{margin:0!important}.letter-compact-form textarea[name=body]{height:118px;min-height:100px;resize:vertical}.letter-compact-form .letter-sign-note{grid-column:1/-1;font-size:13px;color:#426355;margin:0;padding:4px 0}.letter-compact-form>.row{display:flex;gap:7px;flex-wrap:wrap;margin:0!important}.letter-compact-form .letter-sign-tools>div{margin:0!important}.letter-compact-form .letter-sign-tools canvas{max-width:100%}.letter-compact-form .letter-sign-tools [hidden]{display:none!important}.letter-compact-form #letter-table-grid{max-height:420px;overflow:auto}.letter-compact-form .letter-optional[open]{grid-column:1/-1}@media(max-width:540px){.letter-compact-form{grid-template-columns:minmax(0,1fr);padding:10px!important;gap:7px!important}.letter-compact-form>.formgrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.letter-compact-form textarea[name=body]{height:105px}.letter-compact-form .letter-compact-meta{font-size:12px}}';document.head.append(css)}
  const byName=name=>f.elements.namedItem(name)?.closest?.('label');const body=byName('body');if(body)body.classList.add('letter-compact-wide');
  const metadata=f.querySelector('div.formgrid:first-child');if(metadata&&!metadata.querySelector('input')){metadata.className='letter-compact-meta';const sender=[...f.children].find(e=>e.tagName==='P'&&e.textContent.startsWith('من:'));if(sender)metadata.prepend(sender);}
  for(const label of f.querySelectorAll('label'))if(label.querySelector('input[type=date]'))label.classList.add('letter-date-label');
  const teacher=f.elements.namedItem('teacher');if(teacher){teacher.required=true;const placeholder=new Option('اختر المعلم','');placeholder.disabled=true;teacher.prepend(placeholder);if(!draft.teacher)teacher.value='';}
  const signature=f.querySelector('#sig')?.closest('label'),clear=f.querySelector('[data-act=clearSig]'),marks=f.querySelector('.marks35')?.parentElement;
  if(signature||clear||marks){const tools=make('details');tools.className='letter-optional letter-sign-tools';tools.append(make('summary',draft.assignment?'الختم المحفوظ (اختياري)':'توقيع المدير والختم (اختياري)'));
   if(draft.assignment){const note=make('p','يتم توقيع التكليف وإحالته للمعلم في مسار الاعتماد بعد الحفظ.');note.className='letter-sign-note';f.insertBefore(note,f.lastElementChild);}
   for(const e of [signature,clear,marks])if(e&&f.contains(e)){if(draft.assignment&&(e===signature||e===clear))e.hidden=true;tools.append(e);}
   if(draft.assignment)tools.querySelector('.use35')?.setAttribute('hidden','');
   f.insertBefore(tools,f.lastElementChild);
  }
  const submit=f.querySelector('button[type=submit]');if(submit)submit.textContent='حفظ ومعاينة';queueMicrotask(()=>{if(f.isConnected)reconcileLetterTools(f)});
 }
 let compactScheduled=false;new MutationObserver(()=>{if(compactScheduled)return;compactScheduled=true;queueMicrotask(()=>{compactScheduled=false;if(typeof route!=='undefined'&&route==='letterForm'){const f=document.querySelector('#editor[data-letter-compact]');if(f)reconcileLetterTools(f)}})}).observe(document.body,{childList:true,subtree:true});
 function installAssignmentMount(){if(typeof draw!=='function')return false;const previousDraw=draw;draw=function(){previousDraw();mountAssignmentSigning();mountTableEditor();mountTableSigning();showNativeCancellation();mountCompactLetterForm()};mountAssignmentSigning();mountTableEditor();mountTableSigning();showNativeCancellation();mountCompactLetterForm();return true;}
 if(!installAssignmentMount()){let checks=0;const timer=setInterval(()=>{if(installAssignmentMount()||++checks>300)clearInterval(timer)},100);}
})();
