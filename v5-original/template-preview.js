'use strict';
// Preview blank approved templates on the actual owner-hosted V5 entry. Never
// inspect school records or fetch an archive PDF here.
(function(){
 function spec(button,title,currentRoute,currentDraft,catalog){
  const direct={waiting:'waiting',inquiries:'accountability',ledger:'identity-04'};
  const byLabel={'حصص الانتظار':'waiting','مساءلات المعلمين':'accountability','مساءلة الغياب':'accountability','الغياب والتأخر':'identity-04','الغياب والتأخر والانصراف':'identity-04','سجل غياب وتأخر واستئذان المعلمين':'identity-04','كشف حضور وغياب الطلاب':'identity-03','سجل حضور وغياب الطلاب':'identity-03','متابعة الأعمال التحريرية':'identity-05','سجل متابعة الأعمال التحريرية':'identity-05','سجل الحضور عند تعطل نظام حضوري للمعلم':null};
  const name=title.replace(/ — (?:محفوظ|جزئي|جاهز للتعبئة)$/,'');
  const dataGo=button.dataset.go;
  if(button.dataset.wordRecordId)return {asset:null,record:'word:'+button.dataset.wordRecordId};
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
  if(currentRoute==='packs4998'&&currentDraft?.k!=='meet')return {asset:null};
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
 function preview(p,title){
  const path=pdfPath(p);if(!path)return;return previewPath(path,p,title);
 }
 function previewPath(path,p,title){
  // Retain the live application tree, including the user's selected period.
  // No top-level navigation; close/Back restores the exact prior view.
  const old=[...root.children],pane=add('section');pane.className='hani-preview-pane';
  const header=add('header');const label=add('h2',title+' — معاينة PDF');const close=action('رجوع',()=>finish());header.append(label,close);pane.append(header);
  if(p.reference||['waiting','accountability'].includes(p.asset))pane.append(add('p','القالب الوزاري المرجعي الفارغ؛ المستند الفعلي يُنشأ من السجل وبياناته.'));
  const frame=add('iframe');frame.title='معاينة PDF كاملة: '+title;frame.src=new URL(path,location.href).href;pane.append(frame);const pages=add('div');pages.className='hani-preview-pages';pane.append(pages);
  if(typeof window.schoolPdf4984?.renderBlankPreview==='function')window.schoolPdf4984.renderBlankPreview(frame.src,pages).then(ok=>{if(ok&&frame.isConnected){frame.hidden=true;frame.removeAttribute('src')}}).catch(()=>{});
  const note=add('p','يمكن تصفح صفحات النموذج داخل العارض. إذا لم يدعم المتصفح عرض PDF المضمن، يتوفر تنزيل الملف الكامل.');const dl=add('a','تنزيل PDF الكامل');dl.href=frame.src;dl.download=path.split('/').pop();note.append(' ',dl);pane.append(note);
  const oldScroll=window.scrollY,hide=old.map(n=>[n,n.hidden]);for(const n of old)n.hidden=true;
  root.classList.add('hani-preview-open');root.append(pane);window.scrollTo(0,0);
  let finished=false;function finish(){if(finished)return;finished=true;if(pane.isConnected){pane.remove();for(const [n,v] of hide)if(n.isConnected)n.hidden=v;window.scrollTo(0,oldScroll)}root.classList.remove('hani-preview-open');if(history.state?.haniTemplatePreview===true)history.back()}
  const pop=()=>{if(history.state?.haniTemplatePreview!==true){if(backButton)backButton.onclick=previous;finish()}};
  history.pushState({...history.state,haniTemplatePreview:true},'',location.href);window.addEventListener('popstate',pop,{once:true}); 
  const backButton=document.getElementById('back');const previous=backButton?.onclick;if(backButton)backButton.onclick=e=>{e.preventDefault();finish();backButton.onclick=previous};
  close.onclick=()=>{if(backButton)backButton.onclick=previous;finish()};
  const observer=new MutationObserver(()=>{if(!pane.isConnected){observer.disconnect();window.removeEventListener('popstate',pop);if(backButton)backButton.onclick=previous;root.classList.remove('hani-preview-open');if(history.state?.haniTemplatePreview){let state={...history.state};delete state.haniTemplatePreview;history.replaceState(state,'',location.href)}}});observer.observe(root,{childList:true});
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
  for(const b of root.querySelectorAll('button.tile,[data-pilot494] button,#meetingCatalog4991 button')){
   if(b.closest('[hidden],.hani-preview-pane')||b.dataset.recordTool)continue;
   const title=b.querySelector('b')?.textContent?.trim()||b.textContent.trim();
   const p=spec(b,title,route,typeof draft!=='undefined'?draft:null,window.schoolCatalog4990);if(!p)continue;
   const id=b.dataset.recordKey||canonical(p,plain(title)),key=id?(b.dataset.recordKey||favoriteKey(id,b)):null;
   const existing=b.closest('.hani-record-card');
   if(key&&seen.has(key)){(existing||b).hidden=true;continue}if(key)seen.add(key);
   if(existing||b.querySelector('[data-pdf-thumb],[data-template-preview-placeholder]'))continue;
   const parent=b.parentElement,wrap=add('article');wrap.className='hani-record-card';parent.insertBefore(wrap,b);wrap.append(b);b.classList.add('hani-preview-tile');if(parent.matches('.grid,.ops91grid,[data-pilot494]'))parent.classList.add('hani-preview-grid');
   const placeholder=t=>{const v=add('span',t);v.className='hani-template-unavailable';v.dataset.templatePreviewPlaceholder='1';return v};
   if(!p.asset)b.prepend(placeholder('معاينة القالب غير متاحة لهذا السجل. افتح السجل للاطلاع عليه.'));
   else{
    const img=add('img');img.dataset.pdfThumb='1';img.dataset.templatePreview=p.asset;img.alt='معاينة النموذج: '+title;img.className='hani-template-preview';img.loading='lazy';img.decoding='async';
    const label=add('span',p.reference?'معاينة القالب المرجعي المعتمد · ليست المستند الفعلي':'معاينة النموذج · الصفحة الأولى (ليست مستندًا معتمدًا)');label.className='hani-template-caption';
    img.addEventListener('error',()=>{img.replaceWith(placeholder('تعذر تحميل معاينة النموذج. افتح السجل للاطلاع عليه.'));label.remove()},{once:true});
    const item=window.schoolCatalog4990.find(x=>'identity-'+String(x.id).padStart(2,'0')===p.asset);
    img.src=item?.thumbNew&&!['identity-03','identity-04',...Array.from({length:25},(_,i)=>'identity-'+(12+i))].includes(p.asset)?item.thumbNew:new URL('template-previews/'+p.asset+'.jpg',location.href).href;b.prepend(img,label);
   }
   const toolbar=add('div');toolbar.className='hani-card-tools';const pdf=action('معاينة PDF',()=>preview(p,plain(title)));pdf.disabled=!pdfPath(p);toolbar.append(pdf);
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
