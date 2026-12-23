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
 #app .hani-record-card{display:flex;flex-direction:column;min-width:0;background:#fff;border:1px solid #d4e4de;border-radius:14px;overflow:hidden}
 #app .hani-preview-tile{background:#fff!important;color:#174c43!important;min-width:0;width:100%;padding:10px!important;display:flex!important;flex-direction:column;justify-content:flex-start!important;align-items:stretch!important;text-align:start!important;gap:5px;flex:1;border:0!important}
 #app .hani-preview-tile .ico{display:none}
 #app .hani-template-preview,#app .hani-template-unavailable{display:block;box-sizing:border-box;width:100%;height:clamp(135px,25vw,235px);object-fit:contain;margin:0 auto;background:#f8faf9;border:1px solid #d6e4de;border-radius:6px}
 #app .hani-template-unavailable{display:grid;place-items:center;border-style:dashed;padding:15px;color:#385b50;text-align:center;font-size:13px}
 #app .hani-template-caption{display:block!important;color:#385b50!important;text-align:center;font-size:11px!important;line-height:1.35}
 #app .hani-card-tools{display:flex;align-items:center;justify-content:space-between;gap:5px;padding:5px;border-top:1px solid #edf2ee}
 #app .hani-card-tools button{min-height:42px;padding:6px 9px;font-size:13px;background:#edf4f1;color:#174c43}
 #app .hani-card-tools button:last-child{font-size:24px;line-height:1;min-width:42px}
 #app .hani-card-menu{display:grid;gap:4px;padding:6px;background:#f8faf9}
 #app .hani-card-menu[hidden],#app .hani-record-card[hidden]{display:none!important}
 #app .hani-card-menu button{text-align:right;min-height:40px}
 #app .hani-card-menu button:disabled{opacity:.7}
 #app.hani-preview-open>:not(.hani-preview-pane){display:none!important}
 #app .hani-preview-pane{display:flex;flex-direction:column;gap:8px;min-width:0}
 #app .hani-preview-pane iframe[hidden]{display:none!important}
 #app .hani-preview-pane iframe{border:1px solid #c8ded6;border-radius:8px;width:100%;min-height:65dvh;background:white}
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

 function preview(p,title,b){
  const path=pdfPath(p);if(path)return previewPath(path,p,title);
  if(p.native==='read-only'){b?.click();return;}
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
  const box=add('div');box.className='hani-native-review';
  if(p.reference||['waiting','accountability'].includes(p.asset))box.append(add('p','القالب الوزاري المرجعي الفارغ؛ المستند الفعلي يُنشأ من السجل وبياناته.'));
  const frame=add('iframe');frame.title='معاينة PDF كاملة: '+title;frame.src=new URL(path,location.href).href;box.append(frame);const pages=add('div');pages.className='hani-preview-pages';box.append(pages);
  const note=add('p','يمكن تصفح صفحات النموذج داخل العارض. إذا لم يدعم المتصفح عرض PDF المضمن، يتوفر تنزيل الملف الكامل.');const dl=add('a','تنزيل PDF الكامل');dl.href=frame.src;dl.download=path.split('/').pop();note.append(' ',dl);box.append(note);
  openPane(title+' PDF',box);
  if(typeof window.schoolPdf4984?.renderBlankPreview==='function')window.schoolPdf4984.renderBlankPreview(frame.src,pages).then(ok=>{if(ok&&frame.isConnected){frame.hidden=true;frame.removeAttribute('src')}}).catch(()=>{});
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
 function launch(key){
  if(key.startsWith('meeting-group:')){try{const [year,p,k,n]=JSON.parse(key.slice(14));return window.HaniMeetingGroups?.open({year,p,k,n})}catch{return false}}
  const [id,period,kind]=key.split('@');
  if(id.startsWith('catalog:')&&period!==undefined){draft={p:Number(period),k:kind};go('packs4998');requestAnimationFrame(()=>{mount();root.querySelectorAll('[data-record-favorite]').forEach(b=>{if(b.dataset.recordFavorite===key)b.focus()})});return true}
  return window.HaniRecordMenu494?.open(id);
 }
 window.HaniRecordCards={launch,previewOriginal(path,title){if(/^templates4985\/(?:identity|template)-\d{2}\.pdf$/.test(path))previewPath(path,{reference:true},title)}};
 function mount(){
  if(typeof route!=='string'||!Array.isArray(window.schoolCatalog4990)||root.classList.contains('hani-preview-open'))return;
  if(['home','records','meetings'].includes(route)||/^period[0-3]$/.test(route))root.querySelectorAll('.grid').forEach(g=>g.classList.add('hani-outer-grid'));
  else root.querySelectorAll('.hani-outer-grid').forEach(g=>g.classList.remove('hani-outer-grid'));
  const seen=new Set();
  for(const b of root.querySelectorAll('button.tile,[data-pilot494] button,#meetingCatalog4991 button,[data-a13="open"],[data-act="openDoc"],[data-record-readonly]')){
   if(b.closest('[hidden],.hani-preview-pane,.hani-compact-preview')||b.dataset.haniDirectPreview)continue;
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
    const menu=add('div');menu.className='hani-card-menu';menu.hidden=true;const more=action('⋮',()=>{menu.hidden=!menu.hidden;more.setAttribute('aria-expanded',String(!menu.hidden))});more.setAttribute('aria-label','خيارات '+plain(title));more.setAttribute('aria-expanded','false');toolbar.append(more);
    const fav='v:'+key;menu.append(action((db.favorite4987||[]).some(x=>x.id===fav)?'إزالة من المفضلة':'إضافة إلى المفضلة',()=>window.favoriteToggle4987?.(fav,plain(title))),action('تنظيم التذكير والموعد',()=>{menu.hidden=true;window.HaniRecordMenu494?.schedule(id,plain(title))}));
    if(id.startsWith('word:'))menu.append(action('تعديل القالب المضاف',()=>wordManage(id.slice(5),'edit')),action('حذف القالب المضاف',()=>wordManage(id.slice(5),'delete')));
    else{const protectedLabel=add('small','القالب الرسمي محفوظ ولا يُحذف.');menu.append(protectedLabel)}
    wrap.append(toolbar,menu);
   }else wrap.append(toolbar);
  }
 }
 let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;mount()})}).observe(root,{childList:true,subtree:true});mount();
})();
