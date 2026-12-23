'use strict';
// Preview blank approved templates on the actual owner-hosted V5 entry. Never
// inspect school records or fetch an archive PDF here.
(function(){
 function spec(button,title,currentRoute,currentDraft,catalog){
  const direct={waiting:'waiting',inquiries:'accountability',ledger:'identity-04'};
  const byLabel={'حصص الانتظار':'waiting','مساءلات المعلمين':'accountability','مساءلة الغياب':'accountability','الغياب والتأخر':'identity-04','الغياب والتأخر والانصراف':'identity-04','سجل غياب وتأخر واستئذان المعلمين':'identity-04','كشف حضور وغياب الطلاب':'identity-03','سجل حضور وغياب الطلاب':'identity-03','متابعة الأعمال التحريرية':'identity-05','سجل متابعة الأعمال التحريرية':'identity-05','سجل الحضور عند تعطل نظام حضوري للمعلم':null};
  const name=title.replace(/ — (?:محفوظ|جزئي|جاهز للتعبئة)$/,'');
  const dataGo=button.dataset.go;
  if(button.dataset.wordRecordId)return {asset:null,record:'word:'+button.dataset.wordRecordId,native:'word',source:button.dataset.wordRecordId};
  if(button.dataset.a13==='open'&&button.dataset.id)return {asset:null,record:'custom:'+button.dataset.id,native:'custom',source:button.dataset.id};
  if(button.dataset.act==='openDoc'&&button.dataset.kind==='letters'&&button.dataset.id)return {asset:null,native:'letter-saved',source:button.dataset.id};
  if(button.dataset.act==='openDoc'&&['meetings','duties'].includes(button.dataset.kind)&&button.dataset.id)return {asset:null,native:'saved',source:button.dataset.id,kind:button.dataset.kind};
  if(button.dataset.recordReadonly)return {asset:null,native:'read-only'};
  if(currentRoute==='letters'&&['newLetter','newAssignment'].includes(dataGo))return {asset:null,record:dataGo,native:'letter',source:dataGo};
  if(button.id==='v5-paper-attendance-entry'||name.includes('تعطل حضوري'))return {asset:null,record:'paper-attendance',native:'paper'};
  if(button.dataset.recordTool)return {asset:null,native:'data-view'};
  if(currentRoute==='packs4998'&&button.dataset.groupTemplatePreview){const id=Number(button.dataset.groupTemplatePreview);const item=catalog.find(x=>x.id===id&&id>=1&&id<=38);if(item)return {asset:'identity-'+String(id).padStart(2,'0'),reference:button.dataset.groupTemplateReference==='1'};}
  if(['cat0','cat1','attendance','ledger','inquiries','waiting'].includes(currentRoute)){
   if(Object.hasOwn(direct,dataGo))return {asset:direct[dataGo]};
   if(Object.hasOwn(byLabel,name))return {asset:byLabel[name]};
  }
  // ready4998 is the actual raw V5 annual record chooser. Never substitute
  // a template preview for saved-document cards on the period history itself.
  if(currentRoute==='packs4998'&&currentDraft?.k==='meet'||button.closest('#meetingCatalog4991')){
   const item=catalog.find(x=>x.id>=12&&x.id<=27&&x.name===name);
   return item?{asset:'identity-'+String(item.id).padStart(2,'0')}:null;
  }
  if(currentRoute==='packs4998'&&currentDraft?.k!=='meet')return {asset:null,native:'unavailable'};
  if(currentRoute==='pack4998'&&button.dataset.groupTemplatePreview){const id=Number(button.dataset.groupTemplatePreview);const item=catalog.find(x=>x.id===id);if(item)return {asset:'identity-'+String(id).padStart(2,'0'),reference:true};}
  if(['duties','committees'].includes(currentRoute)){
   const item=catalog.find(x=>x.id>=28&&x.id<=36&&(x.name===name||x.name.replace(/^تكليف - /,'')===name));
   return item?{asset:'identity-'+String(item.id).padStart(2,'0'),reference:true}:null;
  }
  return null;
 }
 if(typeof module==='object'&&module.exports){module.exports={spec};return}
 if(!/^\/api\/signing\/v5(?:-original)?\/index\.html$/.test(location.pathname))return;
 const root=document.getElementById('app');if(!root)return;
 const add=(tag,label)=>{const node=document.createElement(tag);if(label)node.textContent=label;return node};

 const css=add('style');css.textContent=`
 #app .hani-outer-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))!important;gap:10px!important;align-items:stretch}
 #app .hani-outer-grid>button.tile{border:1px solid #dce8e4!important;min-height:100px;background:#eef6f2!important;color:#174c43!important;border-radius:15px}
 #app .hani-outer-grid>button.tile:nth-child(4n+2){background:#eef1fa!important;color:#354a79!important}
 #app .hani-outer-grid>button.tile:nth-child(4n+3){background:#fff4e8!important;color:#765232!important}
 #app .hani-outer-grid>button.tile:nth-child(4n+4){background:#f4edf7!important;color:#664876!important}
 #app [data-pilot494][hidden]{display:none!important}
 #app .hani-preview-grid{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))!important;align-items:stretch;gap:12px!important}
 #app .hani-compact-preview{display:flex;align-items:center;gap:6px;min-width:0} #app .hani-compact-preview>button:first-child{flex:1;min-width:0} #app .hani-compact-preview>button[data-record-tool]{min-height:58px!important;height:auto!important;background:#eef3f6!important;color:#174c43!important} #app .hani-compact-preview .hani-direct-preview{min-height:42px;white-space:nowrap;font-size:12px} #app .hani-native-review{background:white;border:1px solid #d6e4de;border-radius:10px;padding:12px;min-width:0} #app .hani-native-review label{display:block;margin:10px 0} #app .hani-native-review .hani-blank-field{display:block;border:1px solid #c8ded6;border-radius:6px;background:#f8faf9;padding:9px;color:#68827a;min-height:34px} #app .hani-native-review img{max-width:100%;height:auto;display:block;margin:auto auto 8px}
 #app .hani-preview-grid>button[data-record-tool]{align-self:start;min-height:58px!important;height:auto!important;background:#eef3f6!important;color:#174c43!important;border:1px solid #d4e4de!important;text-align:start!important}
 #app .hani-record-card,#customGrid497 .hani-record-card{position:relative;display:flex;flex-direction:column;min-width:0;background:#fff;border:1px solid #d4e4de;border-radius:14px;overflow:hidden}
 #app .hani-preview-tile{background:#fff!important;color:#174c43!important;min-width:0;width:100%;padding:10px!important;display:flex!important;flex-direction:column;justify-content:flex-start!important;align-items:stretch!important;text-align:start!important;gap:5px;flex:1;border:0!important}
 #app .hani-preview-tile .ico{display:none}
 #app .hani-template-preview,#customGrid497 .hani-template-preview,#app .hani-template-unavailable{display:block;box-sizing:border-box;width:100%;height:clamp(135px,25vw,235px);object-fit:contain;margin:0 auto;background:#f8faf9;border:1px solid #d6e4de;border-radius:6px}
 #app .hani-template-unavailable{display:grid;place-items:center;border-style:dashed;padding:15px;color:#385b50;text-align:center;font-size:13px}
 #app .hani-template-caption{display:block!important;color:#385b50!important;text-align:center;font-size:11px!important;line-height:1.35}
 #app .hani-card-tools,#customGrid497 .hani-card-tools{display:flex;align-items:center;justify-content:space-between;gap:5px;padding:5px;border-top:1px solid #edf2ee}
 #app .hani-card-tools button{min-height:42px;padding:6px 9px;font-size:13px;background:#edf4f1;color:#174c43}
 #app .hani-card-tools button:last-child{font-size:24px;line-height:1;min-width:42px}
 #app .hani-card-menu,#customGrid497 .hani-card-menu{position:absolute;inset:6px;z-index:2;display:flex;flex-direction:column;justify-content:flex-start;gap:4px;padding:8px;background:#f8faf9;overflow:auto;overscroll-behavior:contain;border:1px solid #d4e4de;border-radius:10px;box-shadow:0 3px 14px #183e371c} #app .hani-card-menu button,#customGrid497 .hani-card-menu button{flex-shrink:0;padding:6px;font-size:13px} html,body{overscroll-behavior-y:none} #app{overscroll-behavior-y:contain} body:has(#app.hani-preview-open) [data-pilot494]{display:none!important}
 #app .hani-card-menu[hidden],#customGrid497 .hani-card-menu[hidden],#app .hani-record-card[hidden],#customGrid497 .hani-record-card[hidden]{display:none!important}
 #app .hani-card-menu button{text-align:right;min-height:40px}
 #app .hani-card-menu button:disabled{opacity:.7}
 #app.hani-preview-open>:not(.hani-preview-pane){display:none!important}
 #app .hani-preview-pane{display:flex;flex-direction:column;gap:8px;min-width:0}
 #app .hani-preview-pane iframe[hidden]{display:none!important}
 #app .hani-preview-pane iframe{border:1px solid #c8ded6;border-radius:8px;width:100%;min-height:65dvh;background:white}
 #app .hani-outer-grid{grid-auto-rows:clamp(150px,20vw,198px)} #app .hani-preview-grid.hani-outer-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))!important} #app .hani-outer-grid>button.tile,#app .hani-outer-grid>.hani-record-card{height:100%;min-height:0!important;max-height:100%} #app .hani-outer-grid .hani-preview-tile{min-height:0!important;height:auto!important;overflow:hidden;justify-content:center!important} #app .hani-outer-grid .hani-template-preview,#app .hani-outer-grid .hani-template-unavailable,#app .hani-outer-grid .hani-template-caption{display:none!important} #app .hani-outer-grid .hani-preview-tile .ico{display:block!important} #app .hani-outer-grid .hani-preview-tile{background:#eef6f2!important}
 #app .hani-preview-pane header{display:flex;align-items:center;gap:8px;justify-content:space-between;position:static}
 @media(max-width:520px){#app .hani-preview-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}#app .hani-template-preview,#app .hani-template-unavailable{height:125px}#app .hani-preview-tile{padding:6px!important}#app .hani-card-tools button{font-size:11px;padding:6px}}
 `;document.head.append(css);
 const action=(label,fn)=>{const b=add('button',label);b.type='button';b.onclick=fn;return b};
 const plain=t=>String(t).replace(/ — (?:محفوظ|جزئي|جاهز للتعبئة)$/,'').trim();
 function canonical(p,title){
  if(p.record)return p.record;
  if(p.asset==='waiting')return 'waiting';
  if(p.asset==='accountability')return 'accountability';
  if(p.asset==='identity-04')return 'staff';
  if(p.asset==='identity-03')return 'attendance';
  if(p.asset==='identity-05')return 'writing';
  if(/^identity-\d\d$/.test(p.asset||''))return 'catalog:'+Number(p.asset.slice(9));
  if(title.includes('حضوري'))return 'paper-attendance';
  return null;
 }
 function pdfPath(p){
  const asset=p.asset==='waiting'?'identity-08':p.asset==='accountability'?'identity-07':p.asset;
  return /^identity-\d\d$/.test(asset||'')?'templates4985/'+asset+'.pdf':null;
 }

 function categoryPreview(p,title,b){
  const type=p.native==='paper'?'paper-attendance':p.asset==='waiting'?'waiting':p.asset==='accountability'?'absence':null;
  if(!type||!navigator.onLine)return false;
  const template=type==='paper-attendance'?'/api/signing/paper-attendance/template.pdf':pdfPath(p);
  const api=path=>fetch('/api/signing/'+path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(4000)}).then(async r=>{if(!r.ok)throw Error('لم يتأكد الاتصال بالسجلات المركزية');return r.json()});
  const currentRoute=route;
  (async()=>{try{
   const [me,all]=await Promise.all([api('me'),api('records')]);if(route!==currentRoute||!b?.isConnected)return;
   if(me.role!=='manager'||!Array.isArray(all))throw Error('المعاينة المركزية للمدير فقط');
   const rows=all.filter(r=>typeof r.id==='string'&&r.id.startsWith(type+'-')&&!r.cancelled&&Number.isSafeInteger(r.version)).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
   if(!rows.length){previewPath(template,p,title);return}
   nativePane(title+' PDF',async box=>{
    const pages=add('div');pages.className='hani-preview-pages';const tools=add('div'),status=add('p','جارٍ عرض صفحات PDF…'),link=add('a','تنزيل PDF الكامل');link.download='record-preview.pdf';let generation=0;box.append(tools,status,pages,link);
    const loadLocal=()=>window.HaniPdfPreview?Promise.resolve(window.HaniPdfPreview):new Promise((resolve,reject)=>{const script=add('script');script.src='/hani-pdf-preview.js';script.onload=()=>window.HaniPdfPreview?resolve(window.HaniPdfPreview):reject(Error('عارض غير متاح'));script.onerror=()=>reject(Error('عارض غير متاح'));document.head.append(script)});
    async function show(url,label){const g=++generation;pages.replaceChildren();const holder=add('div');pages.append(holder);link.href=new URL(url,location.href).href;status.textContent=label;try{const lib=await loadLocal();const count=await lib.renderUrl(link.href,holder);if(g===generation&&box.isConnected)status.textContent=label+' · '+count+' صفحة';}catch(e){if(g===generation&&box.isConnected)status.textContent='تعذر عرض صفحات PDF؛ يمكن تنزيل الملف الكامل.';}}
    tools.append(action('معاينة النموذج الفارغ',()=>show(template,'القالب الفارغ دون حفظ أو إصدار')));
    if(type==='waiting'){const date=add('input');date.type='date';date.setAttribute('aria-label','يوم الانتظار');date.value=rows[0].date||today();const first=add('input');first.type='date';first.setAttribute('aria-label','من تاريخ سجل الانتظار الكامل');first.value=rows.at(-1).date||date.value;const last=add('input');last.type='date';last.setAttribute('aria-label','إلى تاريخ سجل الانتظار الكامل');last.value=date.value;const report=(from,to,view,label)=>{if(!from||!to||from>to){status.textContent='اختر فترة صحيحة للمعاينة';return}return show('/api/signing/staff-ledger/waiting-report.pdf?'+new URLSearchParams({from,to,view,expectedAccount:me.id}),label)};tools.append(date,action('معاينة سجل الانتظار اليومي',()=>report(date.value,date.value,'daily','سجل الانتظار اليومي '+date.value)),first,last,action('معاينة سجل الانتظار الكامل',()=>report(first.value,last.value,'general','سجل الانتظار الكامل من '+first.value+' إلى '+last.value)));}
    const sel=add('select');sel.setAttribute('aria-label','السجل الموجود للمعاينة');for(const row of rows){const o=add('option',row.title||title+' — '+row.id.slice(-8));o.value=row.id;sel.append(o)}const actual=()=>{const row=rows.find(x=>x.id===sel.value);if(row)void show('/api/signing/records/'+encodeURIComponent(row.id)+'/preview-pdf?version='+row.version,row.approved?'PDF المعتمد المحفوظ':'المستند الحالي قبل الاعتماد')};sel.onchange=actual;tools.prepend(sel);actual();
   });
  }catch{if(route===currentRoute&&b?.isConnected)previewPath(template,{...p,reference:true},title);}})();
  return true;
 }
 function preview(p,title,b){
  if(categoryPreview(p,title,b))return;const path=pdfPath(p);if(path)return previewPath(path,p,title);
  if(p.native==='paper')return previewPath('/api/signing/paper-attendance/template.pdf',p,title);if(p.native==='read-only'){b?.click();return;}
  if(p.native==='word'){try{const task=window.schoolWord497?.previewTemplate?.(p.source);if(task){Promise.resolve(task).catch(e=>nativePane(title,box=>box.append(add('p','تعذر عرض قالب Word الأصلي: '+e.message))));return;}}catch(e){return nativePane(title,box=>box.append(add('p',e.message)));}}
  return nativePane(title,async box=>{
   if(p.native==='letter'||p.native==='letter-saved'){
    if(typeof identityLetterPages!=='function')return box.append(add('p','عارض الهوية الوزارية غير متاح حاليا. لا يُنشأ خطاب أو رقم جديد.'));
    const row=p.native==='letter-saved'?(db.letters||[]).find(x=>String(x.id)===String(p.source)):null;
    if(p.native==='letter-saved'&&!row)return box.append(add('p','لم يعد الخطاب متاحًا في السجل.'));if(row&&row.letterIdentityVersion!==1){if(row.centralLetterNumberRequired&&!row.transactionNumber){box.append(add('p','هذا الخطاب القديم غير مرقّم بعد. لا يُخصّص له رقم عند المعاينة.'));for(const value of [row.recipient,row.title,row.body,row.reason,row.details])if(value)box.append(add('p',String(value)));return;}const d=doc('letters',structuredClone(row));box.append(add('p','معاينة المحتوى المحلي للخطاب الأصلي؛ ليست نسخة PDF مؤرشفة.'));for(const pg of d.pages||[])for(const line of pg.lines||[])box.append(add('p',String(line)));return;}
    const assignment=row?!!row.assignment:p.source==='newAssignment';
    const meta={assignment,recipient:row?.recipient||'',topic:row?.title||'',body:row?.body||'',...(row?.tableV1?{tableV1:row.tableV1}:{}),teacher:row?.teacher?(db.staff||[]).find(x=>String(x.id)===String(row.teacher))?.name||'':'',reason:row?.reason||'',details:row?.details||'',from:row?.from?fmtUI4932(row.from):'',to:row?.to?fmtUI4932(row.to):'',director:db.director||'',draft:true};
    const logo=new Image();logo.src='moe-logo4955.png';await logo.decode();
    const imgs=await identityLetterPages({title,letterUnsignedSource:true},{letterIdentity:meta,header4955:['الرقم: مسودة','التاريخ: —','المرفقات: —']},logo);
    if(!box.isConnected)return;box.append(add('p','معاينة بالهوية الوزارية الحالية، دون تخصيص رقم أو حفظ أو إرسال أو إدراج توقيع. ليست النسخة المعتمدة من الأرشيف.'));
    for(const [i,src] of imgs.entries()){const im=add('img');im.src='data:image/jpeg;base64,'+src;im.alt='صفحة '+(i+1)+' من معاينة الخطاب';box.append(im)}return;
   }
   if(p.native==='custom'){
    const t=(db.templates13||[]).find(x=>String(x.id)===String(p.source));if(!t||!Array.isArray(t.fields)||!t.fields.length)return box.append(add('p','لا يوجد تعريف حقول محفوظ لهذا السجل.'));
    box.append(add('p','معاينة حقول السجل المخصص كما حُفظت في المصمم. لا توجد نسخة PDF فارغة معتمدة؛ تُنشأ بعد تعبئة السجل.'));
    for(const label of t.fields){const l=add('label',String(label)),v=add('span','—');v.className='hani-blank-field';l.append(v);box.append(l)}return;
   }
   if(p.native==='paper'){
    const res=await fetch('/hani-sequential-ui.html?portal=1&paper=1',{credentials:'same-origin',cache:'no-store'});if(!res.ok)throw Error('تعذر تحميل نموذج الحضور.');
    const html=new DOMParser().parseFromString(await res.text(),'text/html');const form=html.querySelector('#paper-attendance-create');
    if(!form)throw Error('لم يوجد نموذج الحضور الأصلي.');
    box.append(add('p','معاينة حقول النموذج الفعلي لتعطل حضوري. لا يُنشأ الطلب ولا يرسل للمعلم؛ المستند النهائي لا يصدر إلا بعد تسجيل الحضور والانصراف والتوقيعات واعتماد المدير.'));
    for(const field of form.querySelectorAll('label')){const label=field.cloneNode(true);label.querySelectorAll('input,select,textarea,button,script').forEach(x=>x.remove());const txt=label.textContent.trim();if(!txt)continue;const l=add('label',txt),v=add('span','—');v.className='hani-blank-field';l.append(v);box.append(l)}
    return;
   }
   if(p.native==='saved'){
    const record=(db[p.kind]||[]).find(x=>String(x.id)===String(p.source));if(!record)return box.append(add('p','لم يعد السجل المحفوظ متاحًا.'));
    const d=doc(p.kind,structuredClone(record));box.append(add('p','معاينة محتوى السجل المحلي؛ يمكن استعراض PDF المعتمد من مساره الأصلي.'));
    for(const pg of d.pages||[])for(const line of pg.lines||[])box.append(add('p',String(line)));return;
   }
   if(p.native==='data-view')return box.append(add('p','هذا سجل حي يُبنى من بيانات الطالب أو الاعتمادات الفعلية، وليس قالب PDF فارغًا. اختر السجل المعني والطالب للاطلاع عليه.'));
   box.append(add('p','لا توجد معاينة PDF معتمدة أو قالب مستقل لهذا السجل حاليًا. لم يُنشأ أو يُحفظ أي مستند.'));
  });
 }
 function openPane(title,body){
  const old=[...root.children],pane=add('section');pane.className='hani-preview-pane';
  const header=add('header'),label=add('h2',title+' — معاينة'),close=action('إغلاق المعاينة',()=>finish());close.dataset.haniPreviewClose='1';const backTrigger=action('رجوع',()=>close.click());backTrigger.hidden=true;backTrigger.setAttribute('data-hani-duplicate-page','');header.append(label,close,backTrigger);pane.append(header,body);
  const oldScroll=window.scrollY,hide=old.map(n=>[n,n.hidden]);for(const n of old)n.hidden=true;
  root.classList.add('hani-preview-open');root.prepend(pane);window.scrollTo(0,0);
  let finished=false;function finish(){if(finished)return;finished=true;if(pane.isConnected){pane.remove();for(const [n,v] of hide)if(n.isConnected)n.hidden=v;window.scrollTo(0,oldScroll)}root.classList.remove('hani-preview-open');if(history.state?.haniTemplatePreview===true)history.back()}
  const pop=()=>{if(history.state?.haniTemplatePreview!==true){if(backButton)backButton.onclick=previous;finish()}};
  history.pushState({...history.state,haniTemplatePreview:true},'',location.href);window.addEventListener('popstate',pop,{once:true});
  const backButton=document.getElementById('back'),previous=backButton?.onclick;if(backButton)backButton.onclick=e=>{e.preventDefault();finish();backButton.onclick=previous};
  close.onclick=()=>{if(backButton)backButton.onclick=previous;finish()};
  const observer=new MutationObserver(()=>{if(!pane.isConnected){observer.disconnect();window.removeEventListener('popstate',pop);if(backButton)backButton.onclick=previous;root.classList.remove('hani-preview-open');if(history.state?.haniTemplatePreview){let state={...history.state};delete state.haniTemplatePreview;history.replaceState(state,'',location.href)}}});observer.observe(root,{childList:true});
  return pane;
 }
 function nativePane(title,fill){const box=add('div');box.className='hani-native-review';openPane(title,box);const status=add('p','جارٍ إعداد المعاينة…');box.append(status);Promise.resolve().then(()=>fill(box)).catch(e=>{if(box.isConnected)box.append(add('p','تعذرت المعاينة: '+e.message))}).finally(()=>status.remove());}
 function previewPath(path,p,title){
  const box=add('div');box.className='hani-native-review';const url=new URL(path,location.href),asset=path.split('/').pop().replace(/\.pdf$/,'');
  if(p.reference||['waiting','accountability'].includes(p.asset))box.append(add('p','القالب الوزاري المرجعي الفارغ؛ المستند الفعلي يُنشأ من السجل وبياناته.'));
  const status=add('p','جارٍ عرض صفحات PDF الأصلية…');status.setAttribute('role','status');const pages=add('div');pages.className='hani-preview-pages';box.append(status,pages);
  const item=window.schoolCatalog4990.find(x=>Number(asset.slice(-2))===x.id),thumb=asset.startsWith('identity-')?item?.thumbNew:item?.thumbOriginal;
  if(/^data:image\/jpeg;base64,/.test(thumb||'')){const img=add('img');img.alt='معاينة الصفحة الأولى من القالب الأصلي';img.src=thumb;img.style.cssText='display:block;width:100%;height:auto;object-fit:contain;margin:0 auto;background:white';pages.append(img);status.textContent='الصفحة الأولى من PDF الأصلي؛ جارٍ عرض جميع الصفحات…';}
  const note=add('p','يمكن تنزيل الملف الأصلي كاملًا دون ضغط أو تعديل.');const dl=add('a','تنزيل PDF الكامل');dl.href=url.href;dl.download=path.split('/').pop();note.append(' ',dl);box.append(note);openPane(title+' PDF',box);
  const loadLocal=()=>window.HaniPdfPreview?Promise.resolve(window.HaniPdfPreview):new Promise((resolve,reject)=>{const script=add('script');script.src='/hani-pdf-preview.js';const timer=setTimeout(()=>{script.remove();reject(Error('انتهت مهلة عارض PDF'))},8000);script.onload=()=>{clearTimeout(timer);window.HaniPdfPreview?resolve(window.HaniPdfPreview):reject(Error('عارض غير متاح'))};script.onerror=()=>{clearTimeout(timer);reject(Error('عارض غير متاح'))};document.head.append(script)});
  (async()=>{try{const res=await fetch(new URL('template-page-previews/manifest.json',location.href),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!res.ok)throw Error('لا توجد صفحات جاهزة');const manifest=await res.json(),entry=manifest[asset];if(!entry?.pages?.length||entry.pages.length>100)throw Error('لا توجد صفحات جاهزة');const rx=new RegExp('^'+asset+'-\\d+\\.jpg$');const imgs=await Promise.all(entry.pages.map(async(name,i)=>{if(!rx.test(name))throw Error('صفحة غير متاحة');const img=add('img');img.alt='الصفحة '+(i+1)+' من '+entry.pages.length;img.style.cssText='display:block;width:100%;height:auto;object-fit:contain;margin:8px auto;background:white';img.src=new URL('template-page-previews/'+name,location.href).href;await img.decode();return img}));if(!pages.isConnected)return;pages.replaceChildren(...imgs);pages.dataset.pdfRendered=String(imgs.length);status.textContent='تم عرض جميع صفحات PDF الأصلي ('+imgs.length+').';return}catch(e){}
   try{if(!pages.isConnected)return;const lib=await loadLocal();const count=await lib.renderUrl(url.href,pages);if(count&&pages.isConnected)status.textContent='تم عرض جميع صفحات PDF الأصلي ('+count+').';}catch(e){if(pages.isConnected)status.textContent=pages.childElementCount?'تعذر عرض كل الصفحات هنا. تظهر الصفحة الأولى من المصدر؛ نزّل PDF الكامل للاطلاع على باقي الصفحات.':'تعذر عرض PDF داخل هذه الشاشة. استخدم تنزيل PDF الكامل.';}
  })();
 }
 function wordManage(id,kind){
  window.schoolWord497?.library();const attr=kind==='edit'?'data-t496':'data-del497';const b=[...document.querySelectorAll('dialog[open] ['+attr+']')].find(x=>x.getAttribute(attr)===id);
  if(b)b.click();else alert('هذا القالب غير متاح للتحرير.');
 }
 function favoriteKey(id,button){
  if(id.startsWith('catalog:')&&route==='packs4998'){
   const p=typeof draft!=='undefined'?draft?.p:null,k=typeof draft!=='undefined'?draft?.k:null;
   if(Number.isInteger(p)&&typeof k==='string')return id+'@'+p+'@'+k;
  }
  return id;
 }
 function launch(key){const relocated=placement(key);if(relocated?.destination){const source=sourceButton(relocated);if(source){source.click();return true}}
  if(key.startsWith('meeting-group:')){try{const [year,p,k,n]=JSON.parse(key.slice(14));return window.HaniMeetingGroups?.open({year,p,k,n})}catch{return false}}
  const [id,period,kind]=key.split('@');
  if(id.startsWith('catalog:')&&period!==undefined){draft={p:Number(period),k:kind};go('packs4998');requestAnimationFrame(()=>{mount();root.querySelectorAll('[data-record-favorite]').forEach(b=>{if(b.dataset.recordFavorite===key)b.focus()})});return true}
  return window.HaniRecordMenu494?.open(id);
 }
 window.HaniRecordCards={launch,renderMoved,previewOriginal(path,title){if(/^templates4985\/(?:identity|template)-\d{2}\.pdf$/.test(path))previewPath(path,{reference:true},title)}};

function placement(key){return db.registry497?.cardPlacement?.[key]}
function folders(){return (window.schoolRegistry497?.categories?.()||[]).filter(x=>x.id==='home'||x.id==='records'||x.id==='letters'||/^cat[0-4]$/.test(x.id)||/^custom497-/.test(x.id))}
function safeRecordKey(key){return typeof key==='string'&&key.length<=240&&/^(waiting|accountability|staff|attendance|writing|paper-attendance|newLetter|newAssignment|word:[^@]+|catalog:\d+(?:@\d+@[a-z]+)?|meeting-group:.+)$/.test(key)}
let placementBusy=false;
async function changePlacement(meta,delta,moveDialog){if(placementBusy||!safeRecordKey(meta.key))return;placementBusy=true;const previous=db.registry497,oldFav=db.favorite4987,entry={...meta,...placement(meta.key),...delta};if(entry.destination&&!folders().some(x=>x.id===entry.destination)){placementBusy=false;return}try{db.registry497={...(previous||{categories:[],disabled:{}}),cardPlacement:{...(previous?.cardPlacement||{}),[meta.key]:entry}};if(delta.label&&Array.isArray(oldFav))db.favorite4987=oldFav.map(x=>x.id==='v:'+meta.key?{...x,label:delta.label}:x);if(!await save())throw Error('تعذر حفظ ترتيب السجل');if(moveDialog?.open)moveDialog.close();const folder=document.querySelector('#customGrid497')?.closest('dialog[open]');if(folder)folder.close();draw();mount()}catch(e){db.registry497=previous;db.favorite4987=oldFav;alert(e.message)}finally{placementBusy=false}}
function attachMenu(wrap,b,toolbar,meta){if(!safeRecordKey(meta.key))return;const {id,key,title}=meta,menu=add('div');menu.className='hani-card-menu';menu.hidden=true;const hide=()=>{menu.hidden=true;more.setAttribute('aria-expanded','false')};const more=action('⋮',()=>{menu.hidden=!menu.hidden;more.setAttribute('aria-expanded',String(!menu.hidden))});more.setAttribute('aria-label','خيارات '+title);more.setAttribute('aria-expanded','false');toolbar.append(more);const display=placement(key)?.label||title,fav='v:'+key;menu.append(action('إغلاق الخيارات',hide),action((db.favorite4987||[]).some(x=>x.id===fav)?'إزالة من المفضلة':'إضافة إلى المفضلة',()=>{hide();window.favoriteToggle4987?.(fav,display)}),action('تنظيم التذكير والموعد',()=>{hide();window.HaniRecordMenu494?.schedule(id,display)}),action('إعادة تسمية البطاقة',()=>{hide();const label=prompt('اسم البطاقة للعرض فقط؛ لا يتغير عنوان النموذج الرسمي.',display)?.trim();if(label&&label.length<=100)changePlacement(meta,{label})}),action('نقل إلى مجلد آخر',()=>chooseFolder(meta,hide)));if(id.startsWith('word:'))menu.append(action('تعديل القالب المضاف',()=>{hide();wordManage(id.slice(5),'edit')}),action('حذف القالب المضاف',()=>{hide();wordManage(id.slice(5),'delete')}));else menu.append(add('small','القالب الرسمي محفوظ ولا يُحذف.'));wrap.append(menu)}
function chooseFolder(meta,hide){const dialog=add('dialog');dialog.className='pilot494';const label=add('label','المجلد'),select=add('select');for(const f of folders()){const option=add('option',f.name);option.value=f.id;option.selected=(placement(meta.key)?.destination||meta.origin)===f.id;select.append(option)}if(!folders().some(f=>f.id===meta.origin)){const option=add('option','الموضع الأصلي');option.value=meta.origin;select.append(option)}label.append(select);dialog.append(add('h2','نقل بطاقة السجل'),add('p','ينقل الاختصار فقط؛ لا يغير المستند الرسمي أو سجلاته.'),label,action('حفظ النقل',()=>changePlacement(meta,{destination:select.value===meta.origin?null:select.value},dialog)),action('إلغاء',()=>dialog.close()));document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});hide();dialog.showModal()}
function sourceButton(meta){if(meta.origin==='packs4998'&&meta.draft)draft={...meta.draft};go(meta.origin);mount();return [...root.querySelectorAll('[data-record-favorite]')].find(b=>b.dataset.recordFavorite===meta.key&&!b.dataset.haniMovedCard)}
function renderMoved(grid,destination){if(!grid)return;for(const [key,m] of Object.entries(db.registry497?.cardPlacement||{})){if(!safeRecordKey(key)||m.destination!==destination||m.origin===destination||[...grid.querySelectorAll('[data-record-favorite]')].some(b=>b.dataset.recordFavorite===key&&!b.closest('[hidden]')))continue;const wrap=add('article');wrap.className='hani-record-card';const b=action('',()=>{if(grid.closest('dialog[open]'))grid.closest('dialog[open]').close();sourceButton(m)?.click()});b.className='tile hani-preview-tile';b.dataset.haniMovedCard=key;b.dataset.recordFavorite=key;if(/^(waiting|accountability|identity-\d{2})$/.test(m.asset||'')){const thumb=add('img');thumb.className='hani-template-preview';thumb.alt='معاينة النموذج: '+m.title;thumb.src=new URL('template-previews/'+m.asset+'.jpg',location.href).href;thumb.loading='lazy';b.append(thumb)}b.append(add('b',m.label||m.title),add('small',m.caption||'فتح السجل'));wrap.append(b);const toolbar=add('div');toolbar.className='hani-card-tools';toolbar.append(action('معاينة',()=>{if(grid.closest('dialog[open]'))grid.closest('dialog[open]').close();const source=sourceButton(m);source?.closest('.hani-record-card')?.querySelector('.hani-card-tools button')?.click()}));attachMenu(wrap,b,toolbar,m);wrap.append(toolbar);grid.append(wrap)}}

 function mount(){
  if(typeof route!=='string'||!Array.isArray(window.schoolCatalog4990)||root.classList.contains('hani-preview-open'))return;
  if(['home','records','meetings'].includes(route)||/^period[0-3]$/.test(route))root.querySelectorAll('.grid').forEach(g=>g.classList.add('hani-outer-grid'));
  else root.querySelectorAll('.hani-outer-grid').forEach(g=>g.classList.remove('hani-outer-grid'));
  const seen=new Set();
  for(const b of root.querySelectorAll('button.tile,[data-pilot494] button,#meetingCatalog4991 button,[data-a13="open"],[data-act="openDoc"],[data-record-readonly]')){
   if(b.closest('[hidden],.hani-preview-pane,.hani-compact-preview')||b.dataset.haniDirectPreview||b.dataset.haniMovedCard)continue;
   const title=b.querySelector('b')?.textContent?.trim()||b.textContent.trim();
   const p=spec(b,title,route,typeof draft!=='undefined'?draft:null,window.schoolCatalog4990);if(!p)continue;
   if((p.native&&['saved','letter-saved','read-only','data-view'].includes(p.native))||b.dataset.a13==='open'){const prev=action('معاينة',()=>preview(p,plain(title),b));prev.className='hani-direct-preview';prev.setAttribute('aria-label','معاينة '+plain(title));b.dataset.haniDirectPreview='1';if(b.parentElement?.classList.contains('listrow'))b.parentElement.append(prev);else{const hold=add('div');hold.className='hani-compact-preview';b.before(hold);hold.append(b,prev);}continue;}
   const id=b.dataset.recordKey||canonical(p,plain(title)),key=id?(b.dataset.recordKey||favoriteKey(id,b)):null;
   const existing=b.closest('.hani-record-card');
   if(key&&seen.has(key)){(existing||b).hidden=true;continue}if(key)seen.add(key);
   if(existing||b.querySelector('[data-pdf-thumb],[data-template-preview-placeholder]'))continue;
   const parent=b.parentElement,wrap=add('article');wrap.className='hani-record-card';parent.insertBefore(wrap,b);wrap.append(b);b.classList.add('hani-preview-tile');if(parent.matches('.grid,.ops91grid,[data-pilot494]'))parent.classList.add('hani-preview-grid');
   const placeholder=t=>{const v=add('span',t);v.className='hani-template-unavailable';v.dataset.templatePreviewPlaceholder='1';return v};
   if(!p.asset)b.prepend(placeholder(p.native&&p.native!=='unavailable'?'معاينة النموذج الأصلي متاحة من الزر أدناه.':'لا توجد نسخة PDF فارغة معتمدة؛ اضغط معاينة للتفاصيل.'));
   else{
    const img=add('img');img.dataset.pdfThumb='1';img.dataset.templatePreview=p.asset;img.alt='معاينة النموذج: '+title;img.className='hani-template-preview';img.loading='lazy';img.decoding='async';
    const label=add('span',p.reference?'معاينة القالب المرجعي المعتمد · ليست المستند الفعلي':'معاينة النموذج · الصفحة الأولى (ليست مستندًا معتمدًا)');label.className='hani-template-caption';
    img.addEventListener('error',()=>{img.replaceWith(placeholder('تعذر تحميل معاينة النموذج. افتح السجل للاطلاع عليه.'));label.remove()},{once:true});
    const item=window.schoolCatalog4990.find(x=>'identity-'+String(x.id).padStart(2,'0')===p.asset);
    img.src=item?.thumbNew&&!['identity-03','identity-04',...Array.from({length:25},(_,i)=>'identity-'+(12+i))].includes(p.asset)?item.thumbNew:new URL('template-previews/'+p.asset+'.jpg',location.href).href;b.prepend(img,label);
   }
   const toolbar=add('div');toolbar.className='hani-card-tools';const pdf=action(pdfPath(p)?'معاينة PDF':'معاينة',()=>preview(p,plain(title),b));toolbar.append(pdf);
   if(key){b.dataset.recordFavorite=key;
attachMenu(wrap,b,toolbar,{id,key,title:plain(title),origin:route,draft:route==='packs4998'?{p:draft?.p,k:draft?.k}:null,caption:b.querySelector('small')?.textContent||'',asset:p.asset||null});const prefs=placement(key);if(prefs?.label&&b.querySelector('b'))b.querySelector('b').textContent=prefs.label;if(prefs?.destination&&prefs.origin===route&&prefs.destination!==route){wrap.hidden=true;wrap.dataset.haniMovedOrigin=key}wrap.querySelector('b')?.setAttribute('data-hani-original-title',plain(title));wrap.append(toolbar);
   }else wrap.append(toolbar);
  }
  renderMoved(root.querySelector('.grid'),route);
 }
 let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;mount()})}).observe(root,{childList:true,subtree:true});mount();
})();
