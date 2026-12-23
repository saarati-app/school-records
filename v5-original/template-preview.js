'use strict';
// Preview blank approved templates on the actual owner-hosted V5 entry. Never
// inspect school records or fetch an archive PDF here.
(function(){
 function spec(button,title,currentRoute,currentDraft,catalog){
  const direct={waiting:'waiting',inquiries:'accountability',ledger:'identity-04'};
  const byLabel={'حصص الانتظار':'waiting','مساءلات المعلمين':'accountability','مساءلة الغياب':'accountability','الغياب والتأخر':'identity-04','الغياب والتأخر والانصراف':'identity-04','سجل غياب وتأخر واستئذان المعلمين':'identity-04','كشف حضور وغياب الطلاب':'identity-03','سجل حضور وغياب الطلاب':'identity-03','متابعة الأعمال التحريرية':null,'سجل متابعة الأعمال التحريرية':null,'سجل الحضور عند تعطل نظام حضوري للمعلم':null};
  const name=title.replace(/ — (?:محفوظ|جزئي|جاهز للتعبئة)$/,'');
  const dataGo=button.dataset.go;
  if(['cat0','cat1','attendance','ledger','inquiries','waiting'].includes(currentRoute)){
   if(Object.hasOwn(direct,dataGo))return {asset:direct[dataGo]};
   if(Object.hasOwn(byLabel,name))return {asset:byLabel[name]};
  }
  // ready4998 is the actual raw V5 annual record chooser. Never substitute
  // a template preview for saved-document cards on the period history itself.
  if(currentRoute==='packs4998'&&button.dataset.groupTemplatePreview){
   const id=Number(button.dataset.groupTemplatePreview);
   const item=catalog.find(x=>x.id===id&&id>=12&&id<=36);
   if(item)return {asset:'identity-'+String(id).padStart(2,'0'),reference:button.dataset.groupTemplateReference==='1'};
  }
  if(currentRoute==='packs4998'&&currentDraft?.k==='meet'||button.closest('#meetingCatalog4991')){
   const item=catalog.find(x=>x.id>=12&&x.id<=27&&x.name===name);
   return item?{asset:'identity-'+String(item.id).padStart(2,'0')}:null;
  }
  if(currentRoute==='packs4998'&&currentDraft?.k!=='meet')return {asset:null};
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
 const css=add('style');css.textContent='.hani-preview-grid{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))!important;align-items:stretch;gap:10px}.hani-preview-tile{background:#fff!important;color:#174c43!important;min-width:0;width:100%;padding:12px!important;display:flex!important;flex-direction:column;justify-content:flex-start!important;align-items:stretch!important;text-align:start!important;gap:8px}.hani-preview-tile .ico{display:none}.hani-template-preview{display:block;width:100%;max-width:460px;height:auto;object-fit:contain;margin:0 auto;background:#fff;border:1px solid #d6e4de;border-radius:6px}.hani-template-caption{display:block!important;color:#385b50!important;text-align:center;font-size:12px!important;line-height:1.35}.hani-template-unavailable{display:block;background:#edf4f1;border:1px dashed #aac5b8;border-radius:8px;padding:20px;color:#385b50;text-align:center;font-size:13px}';document.head.append(css);
 function mount(){
  if(typeof route!=='string'||!Array.isArray(window.schoolCatalog4990))return;
  for(const b of root.querySelectorAll('button.tile,[data-pilot494] button,#meetingCatalog4991 button')){
   if(b.querySelector('[data-pdf-thumb],[data-template-preview-placeholder]'))continue;
   const title=b.querySelector('b')?.textContent?.trim()||b.textContent.trim();
   const p=spec(b,title,route,typeof draft!=='undefined'?draft:null,window.schoolCatalog4990);if(!p)continue;
   b.classList.add('hani-preview-tile');if(b.parentElement?.matches('.grid,.ops91grid,[data-pilot494]'))b.parentElement.classList.add('hani-preview-grid');
   const placeholder=t=>{const v=add('span',t);v.className='hani-template-unavailable';v.dataset.templatePreviewPlaceholder='1';return v};
   if(!p.asset){b.prepend(placeholder('معاينة القالب غير متاحة لهذا السجل. افتح السجل للاطلاع عليه.'));continue}
   const img=add('img');img.dataset.pdfThumb='1';img.dataset.templatePreview=p.asset;img.alt='معاينة النموذج: '+title;img.className='hani-template-preview';img.loading='lazy';img.decoding='async';
   const wide=['waiting','identity-03','identity-04'].includes(p.asset);img.width=wide?1200:848;img.height=wide?848:1200;
   const label=add('span',p.reference?'معاينة القالب المرجعي المعتمد · ليست المستند الفعلي':'معاينة النموذج · الصفحة الأولى (ليست مستندًا معتمدًا)');label.className='hani-template-caption';
   img.addEventListener('error',()=>{img.replaceWith(placeholder('تعذر تحميل معاينة النموذج. افتح السجل للاطلاع عليه.'));label.remove()},{once:true});
   img.src=new URL('template-previews/'+p.asset+'.jpg',location.href).href;b.prepend(img,label);
  }
 }
 let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;mount()})}).observe(root,{childList:true,subtree:true});mount();
})();
