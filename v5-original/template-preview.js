'use strict';
// Authenticated in-app preview of exact versioned PDFs and genuine blank templates.
// No preview operation writes a record or allocates an official number.
(function(){
 function spec(button,title,currentRoute,currentDraft,catalog){
  const direct={waiting:'waiting',inquiries:'accountability',ledger:'identity-04'};
  const byLabel={'حصص الانتظار':'waiting','مساءلات المعلمين':'accountability','مساءلة الغياب':'accountability','الغياب والتأخر':'identity-04','الغياب والتأخر والانصراف':'identity-04','السجل التراكمي لغياب وتأخر المعلمين':'identity-04','سجل غياب وتأخر واستئذان المعلمين':'identity-04','سجل غياب الطلاب':'identity-03','كشف حضور وغياب الطلاب':'identity-03','سجل حضور وغياب الطلاب':'identity-03','متابعة الأعمال التحريرية':'identity-05','سجل متابعة الأعمال التحريرية':'identity-05','سجل الحضور عند تعطل نظام حضوري للمعلم':null};
  const name=title.replace(/ — (?:محفوظ|جزئي|جاهز للتعبئة)$/,'');
  const dataGo=button.dataset.go;
  if(/^[a-zA-Z0-9_-]{1,128}$/.test(button.dataset.recordPreviewId||'')&&Number.isSafeInteger(Number(button.dataset.recordPreviewVersion))&&Number(button.dataset.recordPreviewVersion)>0)return {asset:null,native:'central-record',source:button.dataset.recordPreviewId,version:Number(button.dataset.recordPreviewVersion)};
  const registryId=Number(button.dataset.recordTemplateId||button.dataset.groupTemplatePreview||(/^catalog:\d+$/.test(button.dataset.recordKey||'')?button.dataset.recordKey.slice(8):0));if(registryId===6)return {asset:null,native:'unavailable'};if(Number.isInteger(registryId)&&registryId>=1&&catalog.some(c=>c.id===registryId))return {asset:({7:'accountability',8:'waiting'})[registryId]||'identity-'+String(registryId).padStart(2,'0'),record:({3:'attendance',4:'staff',5:'writing',7:'accountability',8:'waiting'})[registryId]||'catalog:'+registryId,reference:button.dataset.groupTemplateReference==='1'};
  if(button.dataset.wordRecordId)return {asset:null,record:'word:'+button.dataset.wordRecordId,native:'word',source:button.dataset.wordRecordId};
  if(button.dataset.a13==='open'&&button.dataset.id)return {asset:null,record:'custom:'+button.dataset.id,native:'custom',source:button.dataset.id};
  if(button.dataset.savedNativeKind&&button.dataset.savedNativeId&&!button.dataset.recordKey)return {asset:null,native:button.dataset.savedNativeKind==='letters'?'letter-saved':'saved',source:button.dataset.savedNativeId,kind:button.dataset.savedNativeKind};
  if(button.dataset.act==='openDoc'&&button.dataset.kind==='letters'&&button.dataset.id)return {asset:null,native:'letter-saved',source:button.dataset.id};
  if(button.dataset.act==='openDoc'&&['meetings','duties'].includes(button.dataset.kind)&&button.dataset.id)return {asset:null,native:'saved',source:button.dataset.id,kind:button.dataset.kind};
  if(button.dataset.recordReadonly)return {asset:null,native:'read-only'};
  if(currentRoute==='letters'&&['newLetter','newAssignment'].includes(dataGo))return {asset:null,record:dataGo,native:'letter',source:dataGo};
  if(button.id==='v5-paper-attendance-entry'||name.includes('تعطل حضوري'))return {asset:null,record:'paper-attendance',native:'paper'};
  if(button.dataset.recordTool)return {asset:null,native:'data-view'};
  if(currentRoute==='packs4998'&&button.dataset.groupTemplatePreview){const id=Number(button.dataset.groupTemplatePreview);const item=catalog.find(x=>x.id===id&&id>=1&&id<=42);if(item)return {asset:'identity-'+String(id).padStart(2,'0'),reference:button.dataset.groupTemplateReference==='1'};}
  if(['cat0','cat1','attendance','ledger','inquiries','waiting'].includes(currentRoute)){
   if(Object.hasOwn(direct,dataGo))return {asset:direct[dataGo]};
   if(Object.hasOwn(byLabel,name))return {asset:byLabel[name]};
  }
  // ready4998 is the actual raw V5 annual record chooser. Never substitute
  // a template preview for saved-document cards on the period history itself.
  if(currentRoute==='packs4998'&&currentDraft?.k==='meet'||button.closest('#meetingCatalog4991')){
   const item=catalog.find(x=>((x.id>=12&&x.id<=27)||(x.id>=39&&x.id<=42))&&x.name===name);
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
 #app .hani-settings-menu{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(min(100%,155px),1fr));gap:10px;padding:0!important;background:transparent!important;border:0!important;box-shadow:none!important}#app .hani-settings-menu>.listrow{background:#eef6f2!important;border:1px solid #dce8e2!important;border-radius:15px!important;min-height:112px;display:flex;align-items:stretch;padding:4px!important;margin:0!important}#app .hani-settings-menu>.listrow:nth-child(4n+2){background:#eef1fa!important}#app .hani-settings-menu>.listrow:nth-child(4n+3){background:#fff4e8!important}#app .hani-settings-menu>.listrow:nth-child(4n+4){background:#f4edf7!important}#app .hani-settings-menu>.listrow>.open{text-align:center!important;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;overflow-wrap:anywhere;white-space:normal;background:transparent!important}#app .hani-outer-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,160px),1fr))!important;gap:10px!important;align-items:stretch}
 #app .hani-outer-grid>button.tile{border:1px solid #dce8e4!important;min-height:100px;background:#eef6f2!important;color:#174c43!important;border-radius:15px}
 #app .hani-outer-grid>button.tile:nth-child(4n+2){background:#eef1fa!important;color:#354a79!important}
 #app .hani-outer-grid>button.tile:nth-child(4n+3){background:#fff4e8!important;color:#765232!important}
 #app .hani-outer-grid>button.tile:nth-child(4n+4){background:#f4edf7!important;color:#664876!important}
 #app [data-pilot494][hidden]{display:none!important}
 #app .hani-preview-grid{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr))!important;align-items:stretch;gap:12px!important}
 #app .hani-compact-preview{display:flex;align-items:center;gap:6px;min-width:0} #app .hani-compact-preview>button:first-child{flex:1;min-width:0} #app .hani-compact-preview .hani-card-tools{display:flex;gap:4px;align-items:center} #app .hani-compact-preview>button[data-record-tool]{min-height:58px!important;height:auto!important;background:#eef3f6!important;color:#174c43!important} #app .hani-compact-preview .hani-direct-preview{min-height:42px;white-space:nowrap;font-size:12px} #app .hani-native-review{background:white;border:1px solid #d6e4de;border-radius:10px;padding:12px;min-width:0} #app .hani-native-review label{display:block;margin:10px 0} #app .hani-native-review .hani-blank-field{display:block;border:1px solid #c8ded6;border-radius:6px;background:#f8faf9;padding:9px;color:#68827a;min-height:34px} #app .hani-native-review img{max-width:100%;height:auto;display:block;margin:auto auto 8px}
 #app .hani-preview-grid>button[data-record-tool]{align-self:start;min-height:58px!important;height:auto!important;background:#eef3f6!important;color:#174c43!important;border:1px solid #d4e4de!important;text-align:start!important}
 #app .hani-record-card,#customGrid497 .hani-record-card,#hani-other-files-dialog .hani-record-card{position:relative;display:flex;flex-direction:column;min-width:0;background:#fff;border:1px solid #d4e4de;border-radius:14px;overflow:hidden}
 #app .hani-preview-tile{background:#fff!important;color:#174c43!important;min-width:0;width:100%;padding:10px!important;display:flex!important;flex-direction:column;justify-content:flex-start!important;align-items:stretch!important;text-align:start!important;gap:5px;flex:1;border:0!important}
 #app .hani-preview-tile .ico{display:none}
 #app .hani-template-preview,#customGrid497 .hani-template-preview,#hani-other-files-dialog .hani-template-preview,#app .hani-template-unavailable{display:block;box-sizing:border-box;width:100%;height:clamp(135px,25vw,235px);object-fit:contain;margin:0 auto;background:#f8faf9;border:1px solid #d6e4de;border-radius:6px}
 #app .hani-template-unavailable{display:grid;place-items:center;border-style:dashed;padding:15px;color:#385b50;text-align:center;font-size:13px}
 #app .hani-inline-thumb{display:inline-flex;flex-direction:column;align-items:center;width:72px;min-height:42px;margin-inline-end:6px;vertical-align:middle;overflow:hidden;background:#edf5f1;border-radius:6px}#app .hani-inline-thumb img{width:100%;max-height:85px;object-fit:contain}#app .hani-template-unavailable:has(img){display:flex;flex-direction:column;width:100%;height:auto} #app .hani-template-caption{display:block!important;color:#385b50!important;text-align:center;font-size:11px!important;line-height:1.35}
 #app .hani-card-tools,#customGrid497 .hani-card-tools,#hani-other-files-dialog .hani-template-unavailable{display:flex;align-items:center;justify-content:center;flex-direction:column;width:100%;min-height:80px;color:#385b50} #hani-other-files-dialog .hani-template-unavailable img{width:100%;height:150px;object-fit:contain} #hani-other-files-dialog .hani-card-tools{display:flex;align-items:center;justify-content:space-between;gap:5px;padding:5px;border-top:1px solid #edf2ee}
 #app .hani-card-tools button{min-height:42px;padding:6px 9px;font-size:13px;background:#edf4f1;color:#174c43}
 #app .hani-card-tools button:last-child{font-size:24px;line-height:1;min-width:42px}
 #app .hani-card-menu,#customGrid497 .hani-card-menu{position:absolute;inset:6px;z-index:2;display:flex;flex-direction:column;justify-content:flex-start;gap:4px;padding:8px;background:#f8faf9;overflow:auto;overscroll-behavior:contain;border:1px solid #d4e4de;border-radius:10px;box-shadow:0 3px 14px #183e371c} #app .hani-card-menu button,#customGrid497 .hani-card-menu button{flex-shrink:0;padding:6px;font-size:13px} html,body{overscroll-behavior-y:none} #app{overscroll-behavior-y:contain} body:has(#app.hani-preview-open) [data-pilot494]{display:none!important}
 #app .hani-folder-card,#customGrid497 .hani-folder-card{position:relative;min-width:0;align-self:stretch;display:flex;flex-direction:column;min-height:0} #app .hani-folder-card>.tile,#customGrid497 .hani-folder-card>.tile{width:100%;height:100%;min-width:0;flex:1} #app .hani-folder-card-tools,#customGrid497 .hani-folder-card-tools{position:absolute;inset-inline-end:6px;top:5px;z-index:1} #app .hani-folder-card-tools button,#customGrid497 .hani-folder-card-tools button{font-size:24px;line-height:1;padding:0;min-width:40px;min-height:40px;background:#f8faf9;color:#174c43;border:1px solid #d5e3dc;border-radius:10px;box-shadow:0 2px 7px #183e3722} #app .hani-folder-card[hidden],#customGrid497 .hani-folder-card[hidden]{display:none!important} #app .hani-outer-grid>.hani-folder-card .tile{border:1px solid #dce8e4!important;min-height:100px;background:#eef6f2!important;color:#174c43!important;border-radius:15px} #app .hani-outer-grid>.hani-folder-card:nth-child(4n+2) .tile{background:#eef1fa!important;color:#354a79!important} #app .hani-outer-grid>.hani-folder-card:nth-child(4n+3) .tile{background:#fff4e8!important;color:#765232!important} #app .hani-outer-grid>.hani-folder-card:nth-child(4n+4) .tile{background:#f4edf7!important;color:#664876!important} #app .hani-home-main-grid.hani-preview-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important} @media(max-width:599px){#app .hani-home-main-grid.hani-preview-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
 #app .hani-card-menu[hidden],#customGrid497 .hani-card-menu[hidden],#app .hani-record-card[hidden],#customGrid497 .hani-record-card[hidden],#hani-other-files-dialog .hani-record-card[hidden]{display:none!important}
 #app .hani-saved-card{position:relative;min-width:0} #app [data-saved-more]{position:relative;z-index:6;flex:0 0 42px!important;font-size:24px!important;min-width:42px!important;min-height:42px!important;line-height:1!important;padding:0!important} #app .hani-saved-card .hani-saved-menu{inset:6px!important;z-index:4;min-width:0;justify-content:flex-start} #app .hani-saved-menu small{font-size:12px;color:#536b61;overflow-wrap:anywhere} #app .hani-card-menu button{text-align:right;min-height:40px}
 #app .hani-card-menu button:disabled{opacity:.7}
 #app.hani-preview-open>:not(.hani-preview-pane){display:none!important}
 #app .hani-preview-pane{display:flex;flex-direction:column;gap:8px;min-width:0}
 #app .hani-preview-pane iframe[hidden]{display:none!important}
 #app .hani-preview-pane iframe{border:1px solid #c8ded6;border-radius:8px;width:100%;min-height:65dvh;background:white}
 #app .hani-outer-grid{grid-auto-rows:clamp(150px,20vw,198px)} #app .hani-preview-grid.hani-outer-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,160px),1fr))!important} #app .hani-outer-grid>button.tile,#app .hani-outer-grid>.hani-record-card{height:100%;min-height:0!important;max-height:100%} #app .hani-outer-grid .hani-preview-tile{min-height:0!important;height:auto!important;overflow:hidden;justify-content:center!important} #app .hani-outer-grid .hani-template-preview,#app .hani-outer-grid .hani-template-unavailable,#app .hani-outer-grid .hani-template-caption{display:none!important} #app .hani-outer-grid .hani-preview-tile .ico{display:block!important} #app .hani-outer-grid .hani-preview-tile{background:#eef6f2!important}
 #app .hani-preview-pane header{display:flex;align-items:center;gap:8px;justify-content:space-between;position:static}
 @media(max-width:520px){#app .hani-preview-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}#app .hani-template-preview,#app .hani-template-unavailable{height:125px}#app .hani-preview-tile{padding:6px!important}#app .hani-card-tools button{font-size:11px;padding:6px}}
 
 .hani-folder-picker{width:min(94vw,560px);max-height:85dvh;color:#174c43;padding:18px!important} .hani-folder-trail{display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin:12px 0} .hani-folder-trail button{padding:8px 12px;background:#edf6f2;color:#175f40;border-radius:10px;min-height:40px} .hani-folder-trail button[aria-current]{background:#175f40;color:white} .hani-folder-list{display:grid;gap:8px;max-height:42dvh;overflow:auto;overscroll-behavior:contain;padding:3px} .hani-folder-row{display:grid!important;grid-template-columns:38px minmax(0,1fr) 24px;align-items:center;text-align:right;gap:10px;min-height:60px;padding:10px 14px!important;background:linear-gradient(155deg,#fff,#edf6f1)!important;color:#174c43!important;border:1px solid #c9ddd1!important;border-radius:13px!important;box-shadow:0 3px 0 #d3e4db,0 5px 8px #174c4312} .hani-folder-row b{font-size:17px;overflow-wrap:anywhere} .hani-folder-row span{font-size:25px;text-align:center} .hani-folder-controls{display:flex;flex-wrap:wrap;gap:8px}.hani-folder-controls button{flex:1;min-height:48px}.hani-folder-controls button:disabled{opacity:.6} #hani-other-files-dialog .hani-other-moved{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:10px} #hani-other-files-dialog .hani-record-card[hidden],#hani-other-files-dialog .hani-card-menu[hidden]{display:none!important} #hani-other-files-dialog .hani-record-card{position:relative;display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid #cadfd2;border-radius:16px;background:#fff} #hani-other-files-dialog .hani-preview-tile{display:flex;flex-direction:column;gap:7px;align-items:center;text-align:center;background:#edf6f2;padding:16px;color:#174c43;min-height:120px} #hani-other-files-dialog .hani-card-tools{display:flex;justify-content:space-between;gap:6px;padding:6px} #hani-other-files-dialog .hani-card-menu{position:absolute;inset:6px;z-index:2;background:#f8faf9;border:1px solid #d4e4de;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:4px;overflow:auto;overscroll-behavior:contain} 

 #app #hani-other-files-page .hani-other-link{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;text-decoration:none;min-height:170px;padding:16px;border:1px solid #b9d1c5;border-radius:18px;background:linear-gradient(155deg,#fff,#edf6f1);color:#174c43;box-shadow:0 4px 0 #bfd4c8,0 8px 16px #254e3920;gap:10px;overflow-wrap:anywhere}
 #app #hani-other-files-page .hani-other-link .ico{font-size:clamp(30px,4vw,43px);line-height:1.15}
 #app #hani-other-files-page .hani-other-link b{font-size:clamp(17px,2vw,22px);font-weight:800}
 #app #hani-other-files-page .hani-other-link small{font-size:clamp(13px,1.35vw,16px)}

#app .hani-collection,#app .hani-record-list{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;grid-auto-rows:1fr!important;align-items:stretch!important;gap:12px!important;min-width:0;width:100%;box-sizing:border-box}
#app .hani-record-list{padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important}
#app .hani-collection>:not([hidden]),#app .hani-record-list>:not([hidden]){min-width:0;max-width:100%;box-sizing:border-box}
#app .hani-collection>button:is(.tile,.ops91tile):not([data-record-tool]),#app .hani-collection>a.hani-other-link,#app .hani-collection>.g87item,#app .hani-collection>.g99favitem,#app .hani-record-list>.listrow,#app .hani-collection>.hani-record-card,#app .hani-collection>.hani-compact-preview{display:flex!important;flex-direction:column!important;align-items:stretch!important;justify-content:center!important;text-align:center!important;min-height:144px!important;height:auto!important;max-height:none!important;gap:8px;box-sizing:border-box;padding:10px!important;border:1px solid #bed4c8!important;border-radius:18px!important;background:linear-gradient(155deg,#fff,#e1f3e9)!important;color:#174c43!important;box-shadow:0 3px 0 #c3d9cb,0 7px 12px #254e3917!important;overflow-wrap:anywhere;white-space:normal!important}
#app .hani-collection>:nth-child(4n+2),#app .hani-record-list>.listrow:nth-child(4n+2){background:linear-gradient(155deg,#fff,#e8f1ff)!important}
#app .hani-collection>:nth-child(4n+3),#app .hani-record-list>.listrow:nth-child(4n+3){background:linear-gradient(155deg,#fff,#fff2d9)!important}
#app .hani-collection>:nth-child(4n+4),#app .hani-record-list>.listrow:nth-child(4n+4){background:linear-gradient(155deg,#fff,#eee6fc)!important}
#app .hani-collection>button.tile:not([data-record-tool]),#app .hani-collection>a.hani-other-link{align-items:center!important}
#app .hani-collection .tile b,#app .hani-record-list .open,#app .hani-collection .ops91tile,#app .hani-collection .g87item{line-height:1.4!important;font-size:clamp(16px,2vw,21px)!important;font-weight:750!important}
#app .hani-collection .tile .ico{font-size:clamp(30px,3.6vw,44px)!important}
#app .hani-collection .hani-preview-tile,#app .hani-record-list>.listrow>.open,#app .hani-collection>.g87item>:first-child,#app .hani-collection>.g99favitem>button:first-child,#app .hani-collection>.hani-compact-preview>button:first-child{display:flex!important;flex-direction:column!important;justify-content:center!important;align-items:center!important;text-align:center!important;background:transparent!important;box-shadow:none!important;min-width:0!important;width:100%;white-space:normal!important;overflow-wrap:anywhere!important;flex:1;padding:8px!important;border:0!important}
#app .hani-collection .hani-preview-tile{justify-content:flex-start!important}#app .hani-collection.hani-outer-grid .hani-preview-tile{justify-content:center!important}
#app .hani-collection .hani-template-preview,#app .hani-collection .hani-template-unavailable{height:clamp(110px,15vw,175px);width:100%;object-fit:contain}
#app .hani-collection.hani-outer-grid>.hani-record-card .hani-template-preview{display:block!important}
#app .hani-collection.hani-outer-grid>.hani-record-card .hani-template-unavailable{display:grid!important}
#app .hani-collection.hani-outer-grid>.hani-record-card .hani-template-caption{display:block!important}
#app .hani-collection.hani-outer-grid>.hani-record-card .hani-preview-tile{justify-content:flex-start!important;background:transparent!important}
#app .hani-collection.hani-outer-grid>.hani-record-card .hani-preview-tile .ico{display:none!important}
#app .hani-collection .hani-template-unavailable:has(img){box-sizing:border-box;width:100%;height:clamp(110px,15vw,175px);overflow:hidden}
#app .hani-collection .hani-template-unavailable:has(img)>img{width:100%;height:100%;object-fit:contain}
#app .hani-collection .hani-card-tools{flex-direction:row!important;display:flex!important;min-width:0;min-height:44px;justify-content:space-between;gap:4px;padding:4px;box-sizing:border-box}
#app .hani-collection .hani-card-tools button{padding:5px!important;font-size:12px!important;min-width:0;white-space:normal!important}#app .hani-collection .hani-inline-thumb{margin:0}
#app .hani-collection .g87star{align-self:center;flex:0 0 auto!important;min-height:42px}
#app .hani-collection>.hani-compact-preview:has([data-record-tool]){min-height:84px!important;height:auto!important;align-self:start}
@media(max-width:699px){#app .hani-collection,#app .hani-record-list{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:9px!important}}
@media(min-width:1440px) and (hover:hover) and (pointer:fine){#app .hani-collection,#app .hani-record-list{grid-template-columns:repeat(4,minmax(0,1fr))!important}}
`;document.head.append(css);
 const action=(label,fn)=>{const b=add('button',label);b.type='button';b.onclick=fn;return b};
 const plain=t=>String(t).replace(/ — (?:محفوظ|جزئي|جاهز للتعبئة)$/,'').trim();
 function canonical(p,title){
  if(p.record)return p.record;
  if(p.asset==='waiting'||p.asset==='identity-08')return 'waiting';
  if(p.asset==='accountability'||p.asset==='identity-07')return 'accountability';
  if(p.asset==='identity-04')return 'staff';
  if(p.asset==='identity-03')return 'attendance';
  if(p.asset==='identity-05')return 'writing';
  if(/^identity-\d\d$/.test(p.asset||''))return 'catalog:'+Number(p.asset.slice(9));
  if(title.includes('حضوري'))return 'paper-attendance';
  return null;
 }
 function pdfPath(p){
  const kind=['accountability','identity-07'].includes(p.asset)||p.record==='accountability'?'accountability':['waiting','identity-08'].includes(p.asset)||p.record==='waiting'?'waiting':null;
  if(kind)return '/api/signing/staff-ledger/preview-template.pdf?kind='+kind;
  if(p.asset==='identity-03'||p.record==='attendance')return '/api/signing/staff-ledger/preview-template.pdf?kind=student-daily';
  return /^identity-\d\d$/.test(p.asset||'')?'templates4985/'+p.asset+'.pdf':null;
 }

 let previewLibrary;
 function sharedPdf(){if(window.HaniPdfPreview)return Promise.resolve(window.HaniPdfPreview);if(!previewLibrary)previewLibrary=new Promise((resolve,reject)=>{const script=add('script');script.src='/hani-pdf-preview.js';script.onload=()=>window.HaniPdfPreview?resolve(window.HaniPdfPreview):reject(Error('عارض PDF غير متاح'));script.onerror=()=>reject(Error('تعذر تحميل عارض PDF'));document.head.append(script)}).catch(e=>{previewLibrary=null;throw e});return previewLibrary;}
 async function actualBytes(box,raw,title){const lib=await sharedPdf();if(!box.isConnected)return;const data=raw instanceof Uint8Array?raw:new Uint8Array(await raw.arrayBuffer());if(!box.isConnected)return;const holder=add('div');holder.className='hani-preview-pages';box.append(holder);const dispose=lib.fileControls(data,title,box),watch=new MutationObserver(()=>{if(!box.isConnected){watch.disconnect();dispose()}});watch.observe(root,{childList:true,subtree:true});try{await lib.renderBytes(data,holder)}catch(e){holder.textContent='تعذر رسم صفحات PDF؛ الأصل متاح للتنزيل.'}}
 const api=path=>fetch('/api/signing/'+path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)}).then(async r=>{if(!r.ok)throw Object.assign(Error('لم يتأكد الاتصال بالسجلات المركزية'),{status:r.status});return r.json()});
 const nativePost=async(path,input)=>{const u=new URL('/api/signing/'+path,location.href),term=window.HaniAcademicTerm?.current?.();if(term&&window.HaniAcademicTerm?.applyURL)window.HaniAcademicTerm.applyURL(u,term);const res=await fetch(u,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),data=await res.json().catch(()=>({}));if(!res.ok)throw Object.assign(Error(data.error||'لم يتأكد حفظ الإجراء'),{status:res.status});return data};
 async function centralNative(kind,row){
  if(!navigator.onLine)return null;const me=await api('me');if(me.role!=='manager')throw Error('يلزم حساب المدير');const canonicalKind=kind==='duties'&&row.meetingId?'meetings':kind,id=canonicalKind==='meetings'&&kind==='duties'?row.meetingId:row.id;if(!id)return null;
  const seed=canonicalKind==='meetings'?me.id+'\n'+id:me.id+'\n'+canonicalKind+'\n'+id,prefix=canonicalKind==='meetings'?'v5-meeting-':'v5-native-',hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seed))),x=>x.toString(16).padStart(2,'0')).join('');
  try{const record=await api('records/'+prefix+hash);if(!record||record.cancelled||!Number.isSafeInteger(record.version))throw Error('لا توجد نسخة حالية قابلة للمعاينة');return {url:'/api/signing/records/'+encodeURIComponent(record.id)+'/preview-pdf?version='+record.version,approved:!!record.approval};}catch(e){if(e.status===404)return null;throw e;}
 }
 async function showCentralOrLocal(box,kind,row,title,local){const central=await centralNative(kind,row);if(central){box.append(add('p',central.approved?'النسخة المعتمدة المحفوظة في الخادم':'المستند المركزي الحالي قبل الاعتماد'));return actualBytes(box,await (await sharedPdf()).fetchBytes(central.url),title);}box.append(add('p','مسودة السجل المحلي كما يخرجها محرك PDF؛ ليست اعتمادًا نهائيًا.'));return actualBytes(box,await local(),title);}
 // A grouped meeting card represents an exact set of saved local slots, not
 // every central record that happens to share its approved template.
 async function meetingGroupScope(p,b,me){
  const raw=b?.dataset?.meetingGroup||p.groupKey||b?.dataset?.recordKey;if(!raw||(!b?.dataset?.meetingGroup&&!String(raw).startsWith('meeting-group:')))return null;
  const scope={records:new Map(),local:[],invalid:false};let group;try{const value=JSON.parse(String(raw).replace(/^meeting-group:/,''));group=Array.isArray(value)?{year:value[0],p:value[1],k:value[2],n:value[3]}:value;}catch{scope.invalid=true;return scope}
  if(!group||typeof group.year!=='string'||group.year!==String(db.year||'')||![0,1,2,3].includes(group.p)||Math.floor(group.p/2)+1!==(Number(db.sem12)===2?2:1)||!['meet','role','comm'].includes(group.k)||typeof group.n!=='string'||!group.n||group.n.length>200){scope.invalid=true;return scope}
  const slot=(k,n)=>JSON.stringify([group.year,group.p,k,n]),keys=new Set(group.k==='meet'?[slot('meet',group.n)]:group.k==='role'?[slot('job-meeting',group.n),slot('duty-meeting',group.n)]:[slot('comm-meeting',group.n)]);
  if(group.k==='comm'){const identity=window.schoolCatalog4990.find(x=>x.id===Number(b?.dataset?.groupTemplatePreview||String(p.asset).slice(-2)));if(identity?.id>=12&&identity.id<=27)keys.add(slot('meet',identity.name));}
  const saved=db.semStore12?.[Number(db.sem12)===2?1:2]?.meetings,old=Array.isArray(saved)?saved:[];scope.local=[...new Map([...(db.meetings||[]),...old.filter(x=>x?.period===group.p)].filter(x=>x&&typeof x.id==='string'&&x.id&&!x.cancelled2026&&keys.has(x.readySlot4998)).reverse().map(x=>[x.id,x])).values()];
  for(const row of scope.local){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(me.id+'\n'+row.id))),x=>x.toString(16).padStart(2,'0')).join('');scope.records.set('v5-meeting-'+hash,row);}
  return scope;
 }
 function categoryPreview(p,title,b){
  const key=canonical(p,title);if(!key||!navigator.onLine||(!pdfPath(p)&&p.native!=='paper'))return false;
  const template=p.native==='paper'?'/api/signing/paper-attendance/template.pdf':pdfPath(p);const placeholder=b?.querySelector?.('.hani-template-unavailable'),paperThumb=p.native==='paper'?placeholder?.querySelector('img')?.src:null,paperBytes=p.native==='paper'?blankPdfByElement.get(placeholder):null,studentBlankBytes=p.asset==='identity-03'?blankPdfByElement.get(placeholder):null;
  nativePane(title+' PDF',async box=>{try{
   if(key==='writing'&&window.HaniRecordMenu494?.previewPdf){const blob=await window.HaniRecordMenu494.previewPdf('writing');if(blob){if(box.isConnected)await actualBytes(box,blob,title);return}}
   const [me,all]=await Promise.all([api('me'),api('records')]);if(!box.isConnected)return;if(me.role!=='manager'||!Array.isArray(all))throw Error('المعاينة المركزية للمدير فقط');
   const legacyPrefixes={'paper-attendance':'paper-attendance-','waiting':'waiting-','accountability':'absence-'};
   const group=await meetingGroupScope(p,b,me);if(!box.isConnected)return;if(group?.invalid)throw Error('لم يتأكد ارتباط بطاقة الاجتماع');
   const rows=all.filter(r=>typeof r.id==='string'&&(group?group.records.has(r.id):r.previewKey===key||(!r.previewKey&&legacyPrefixes[key]&&r.id.startsWith(legacyPrefixes[key])))&&!r.cancelled&&Number.isSafeInteger(r.version)).map(r=>{const local=group?.records.get(r.id);return local?{...r,title:local.title||r.title||title,date:local.date||r.date}:r;}).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
   if(group?.local.length&&!rows.length){box.append(add('p','هذا الملف يحتوي محضرًا محفوظًا ولكن لا توجد نسخة مركزية حالية قابلة للمعاينة. افتح الملف لمتابعته؛ لم يُعرض مستند لمجموعة أخرى أو قالب بدلًا منه.'));return;}
   if(!rows.length&&!['attendance','staff'].includes(key)){previewPath(template,p,title,box,paperThumb,paperBytes);return}
   {
    const tools=add('div'),status=add('p','اختر السجل أو الفترة للمعاينة'),pages=add('div');let generation=0,dispose=null;box.append(tools,status,pages);
    const watch=new MutationObserver(()=>{if(!box.isConnected){watch.disconnect();dispose?.()}});watch.observe(root,{childList:true,subtree:true});
    async function show(url,label,cachedBytes=null){const g=++generation;dispose?.();dispose=null;pages.replaceChildren();const holder=add('div');pages.append(holder);status.textContent=label;try{const lib=await sharedPdf(),bytes=cachedBytes||await lib.fetchBytes(url);if(g!==generation||!box.isConnected)return;dispose=lib.fileControls(bytes,title,holder);const display=add('div');display.className='hani-preview-pages';holder.append(display);const count=await lib.renderBytes(bytes,display);if(g===generation&&box.isConnected)status.textContent=label+' · '+count+' صفحة';}catch(e){if(g===generation&&box.isConnected)status.textContent='تعذر الحصول على نسخة PDF المطابقة؛ لم يُستبدل السجل بقالب فارغ.';}}
    const dateInput=(label,value)=>{const el=add('input');el.type='date';el.setAttribute('aria-label',label);el.value=value;return el;};
    if(key==='waiting'){const date=dateInput('يوم الانتظار',rows[0]?.date||today()),first=dateInput('من تاريخ سجل الانتظار الكامل',rows.at(-1)?.date||date.value),last=dateInput('إلى تاريخ سجل الانتظار الكامل',date.value);const report=(from,to,view,label)=>{if(!from||!to||from>to){status.textContent='اختر فترة صحيحة للمعاينة';return}return show('/api/signing/staff-ledger/waiting-report.pdf?'+new URLSearchParams({from,to,view,expectedAccount:me.id}),label)};tools.append(date,action('معاينة سجل الانتظار اليومي',()=>report(date.value,date.value,'daily','سجل الانتظار اليومي '+date.value)),first,last,action('معاينة سجل الانتظار الكامل',()=>report(first.value,last.value,'general','سجل الانتظار الكامل من '+first.value+' إلى '+last.value)));}
    if(key==='attendance'){const date=dateInput('تاريخ سجل الطلاب',today());const report=()=>show('/api/signing/attendance/daily.pdf?'+new URLSearchParams({date:date.value,expectedAccount:me.id}),'سجل حضور وغياب الطلاب '+date.value);tools.append(date,action('معاينة سجل الطلاب لليوم المحدد',report));const requestedDate=date.value,initialGeneration=generation;const prepared=await api('attendance/period-workflow/daily-data?'+new URLSearchParams({date:requestedDate}));if(!box.isConnected||generation!==initialGeneration||date.value!==requestedDate)return;if(prepared?.students?.length)await report();else await show(template,'لا توجد بيانات لليوم المحدد؛ القالب المرجعي الفارغ',studentBlankBytes||blankPdfByElement.get(placeholder));return;}
    if(key==='staff'){const [directory,bindings]=await Promise.all([api('staff-directory'),api('legacy-stage/bindings')]),sel=add('select');sel.setAttribute('aria-label','المعلم لسجله التراكمي');for(const row of bindings.staff||[]){const link=(bindings.bindings||[]).find(x=>x.source===row.id&&x.active);if(!link||!directory.some(y=>y.id===link.target&&y.role==='teacher'))continue;const option=add('option',row.name);option.value=link.target;sel.append(option)}const from=dateInput('من تاريخ',today()),to=dateInput('إلى تاريخ',today());tools.append(sel,from,to,action('معاينة سجل المعلم',()=>{if(!sel.value||!from.value||!to.value||from.value>to.value){status.textContent='اختر المعلم والفترة الصحيحة';return}return show('/api/signing/staff-ledger/cumulative.pdf?'+new URLSearchParams({teacher:sel.value,from:from.value,to:to.value,expectedAccount:me.id}),'السجل التراكمي للمعلم') }));status.textContent='اختر المعلم والفترة لعرض بياناته الفعلية.';if(!sel.options.length)await show(template,'القالب المرجعي الفارغ؛ لا يوجد حساب معلم مرتبط');return;}
    const sel=add('select');sel.setAttribute('aria-label','السجل الموجود للمعاينة');for(const row of rows){const o=add('option',row.title||title+' — '+row.id.slice(-8));o.value=row.id;sel.append(o)}const actual=()=>{const row=rows.find(x=>x.id===sel.value);if(row)void show('/api/signing/records/'+encodeURIComponent(row.id)+'/preview-pdf?version='+row.version,row.approved?'PDF المعتمد المحفوظ':'المستند الحالي قبل الاعتماد')};sel.onchange=actual;tools.prepend(sel);actual();
   }
  }catch(e){if(box.isConnected)box.append(add('p','لم يتأكد الوصول إلى المستندات المحفوظة؛ لم يُستبدل السجل بقالب فارغ. أعد فتح المعاينة عند عودة الاتصال.'));}});
  return true;
 }
  function letterPdf(p,row,title){ const assignment=row?!!row.assignment:p.source==='newAssignment';
 return (async()=>{if(row&&row.letterIdentityVersion!==1&&(!row.centralLetterNumberRequired||row.transactionNumber))return pdf(doc('letters',structuredClone(row)));
     const meta={assignment,recipient:row?.recipient||'',topic:row?.title||'',body:row?.body||'',...(row?.tableV1?{tableV1:row.tableV1}:{}),teacher:row?.teacher?(db.staff||[]).find(x=>String(x.id)===String(row.teacher))?.name||'':'',reason:row?.reason||'',details:row?.details||'',from:row?.from?fmtUI4932(row.from):'',to:row?.to?fmtUI4932(row.to):'',director:db.director||'',draft:true};
     return pdf({title,path:title+'.pdf',pages:[{lines:[],letterIdentity:meta,header4955:['الرقم: '+(row?.transactionNumber||'مسودة'),'التاريخ: —','المرفقات: —']}]});})();
}
 async function thumbSource(p,title){
 const lib=await sharedPdf(),path=pdfPath(p);if(path)return {bytes:await lib.fetchBytes(path),caption:'الصفحة الأولى من النموذج المعتمد'};
 if(p.native==='paper')return {bytes:await lib.fetchBytes('/api/signing/paper-attendance/template.pdf'),caption:'نموذج حضوري الفارغ'};
 if(p.native==='word'){const r=(db.wordRecords497||[]).find(x=>String(x.templateId)===String(p.source)&&x.pdf?.data&&x.pdf.revision===x.revision);if(r)return {bytes:Uint8Array.from(atob(r.pdf.data),c=>c.charCodeAt(0)),caption:'PDF مطابق لإصدار Word'};return null;}
 if(p.native==='central-record'){const r=await api('records/'+encodeURIComponent(p.source));if(r.cancelled||r.version!==p.version)return null;return {bytes:await lib.fetchBytes('/api/signing/records/'+encodeURIComponent(p.source)+'/preview-pdf?version='+p.version),caption:'المستند الحالي'};}
 if(p.native==='letter'||p.native==='letter-saved'||p.native==='saved'){const kind=p.native==='saved'?p.kind:'letters',row=p.native==='letter'?null:(db[kind]||[]).find(x=>String(x.id)===String(p.source));if(row){const central=await centralNative(kind,row);if(central)return {bytes:await lib.fetchBytes(central.url),caption:'المستند المركزي الحالي'};}if(p.native==='saved'&&!row||p.native==='letter-saved'&&!row)return null;return {bytes:kind==='letters'?await letterPdf(p,row,title):await pdf(doc(kind,structuredClone(row))),caption:row?'مسودة PDF':'القالب الفارغ'};}
 if(p.native==='custom'){const x=(db.templates13||[]).find(x=>String(x.id)===String(p.source));if(!x||!Array.isArray(x.fields))return null;const path=x.category+'/سجل-'+x.id+'/',d=customDocs13().find(d=>d.path.startsWith(path));return {bytes:await pdf(d?structuredClone(d):{title:x.name,path:path+x.name+'.pdf',pages:[{lines:x.fields.map(f=>f+' : —')}]}),caption:d?'الصفحة الأولى من سجل مضاف':'القالب الفارغ'};}
 return null;
 }
 const thumbJobs=[],thumbMeta=new WeakMap(),blankPdfByElement=new WeakMap();let thumbActive=0;
 function runThumbs(){if(root.classList.contains('hani-preview-open'))return;while(thumbActive<1&&thumbJobs.length){const el=thumbJobs.shift(),meta=thumbMeta.get(el);if(!el.isConnected||!meta)continue;thumbActive++;(async()=>{try{const source=await thumbSource(meta.p,meta.title);if(!source||!el.isConnected)return;const raw=source.bytes instanceof Uint8Array?source.bytes:new Uint8Array(await source.bytes.arrayBuffer());if((meta.p.native==='paper'||meta.p.asset==='identity-03')&&raw.byteLength<=8*1024*1024)blankPdfByElement.set(el,raw);const uri=await (await sharedPdf()).thumbnail(raw);if(!el.isConnected||el.closest('[hidden]'))return;const img=add('img');img.alt=source.caption;img.className='hani-template-preview';if(meta.p.asset)img.dataset.templatePreview=meta.p.asset;img.loading='eager';img.decoding='async';img.src=uri;await img.decode();if(!el.isConnected||el.closest('[hidden]'))return;const label=add('span',source.caption);label.className='hani-template-caption';el.replaceChildren(img,label);}catch{}finally{thumbActive--;runThumbs()}})()}}
 const thumbObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){thumbObserver.unobserve(e.target);thumbJobs.push(e.target)}runThumbs()},{rootMargin:'0px'}):null;
 function lazyThumb(el,p,title){if(thumbObserver){thumbMeta.set(el,{p,title});thumbObserver.observe(el)}}
 function preview(p,title,b){
  if(categoryPreview(p,title,b))return;const path=pdfPath(p);if(path)return previewPath(path,p,title);
  if(p.native==='paper')return previewPath('/api/signing/paper-attendance/template.pdf',p,title);
  if(p.native==='central-record')return nativePane(title,async box=>{const r=await api('records/'+encodeURIComponent(p.source));if(!Number.isSafeInteger(r.version)||r.version!==p.version||r.cancelled)throw Error('تغير الإصدار؛ حدّث السجل');return actualBytes(box,await (await sharedPdf()).fetchBytes('/api/signing/records/'+encodeURIComponent(p.source)+'/preview-pdf?version='+p.version),title)});
  if(p.native==='read-only'){b?.click();return}
  return nativePane(title+' PDF',async box=>{
   if(p.native==='word'){
    const matches=(db.wordRecords497||[]).filter(x=>String(x.templateId)===String(p.source)&&x.pdf?.data&&x.pdf.revision===x.revision);
    if(!matches.length){box.append(add('p','لا يوجد PDF مطابق للإصدار الحالي من هذا القالب Word. يُعرض Word الأصلي فقط كتقريب منفصل، ولا يُسمّى PDF.'),action('معاينة Word الأصلية',()=>window.schoolWord497?.previewTemplate?.(p.source)));return;}
    return chooseDocuments(box,matches.map(x=>({title:x.title||x.pdf.name||title,bytes:()=>Uint8Array.from(atob(x.pdf.data),c=>c.charCodeAt(0))})),title);
   }
   if(p.native==='letter'||p.native==='letter-saved'){
    const row=p.native==='letter-saved'?(db.letters||[]).find(x=>String(x.id)===String(p.source)):null;if(p.native==='letter-saved'&&!row)throw Error('لم يعد الخطاب المحفوظ متاحًا');
    const local=()=>letterPdf(p,row,title);
    if(row)return showCentralOrLocal(box,'letters',row,title,local);box.append(add('p','معاينة نموذج الخطاب الفارغ من محرك إخراج PDF، دون تخصيص رقم أو حفظ.'));return actualBytes(box,await local(),title);
   }
   if(p.native==='custom'){
    const t=(db.templates13||[]).find(x=>String(x.id)===String(p.source));if(!t||!Array.isArray(t.fields)||!t.fields.length)throw Error('لا يوجد تعريف حقول محفوظ لهذا السجل.');
    const path=t.category+'/سجل-'+t.id+'/',docs=customDocs13().filter(d=>d.path.startsWith(path));
    if(!docs.length){box.append(add('p','القالب الفارغ للسجل المخصص من نفس محرك التصدير؛ لم يُنشأ سجل أو يُحفظ.'));return actualBytes(box,await pdf({title:t.name,path:path+t.name+'.pdf',pages:[{lines:t.fields.map(f=>f+' : —')}]}),title);}
    return chooseDocuments(box,docs.map(d=>({title:d.title+' · '+d.path.split('/').at(-1),bytes:()=>pdf(structuredClone(d))})),title,()=>pdf({title:t.name,path:path+t.name+'.pdf',pages:[{lines:t.fields.map(f=>f+' : —')}]}));
   }
   if(p.native==='saved'){
    const row=(db[p.kind]||[]).find(x=>String(x.id)===String(p.source));if(!row)throw Error('لم يعد السجل المحفوظ متاحًا.');return showCentralOrLocal(box,p.kind,row,title,()=>pdf(doc(p.kind,structuredClone(row))));
   }
   if(p.native==='data-view'){box.append(add('p','هذا سجل حي؛ اختر الطالب والفترة في السجل لعرض بياناته الفعلية، ولا تُستبدل بملف PDF وهمي.'),action('فتح السجل',()=>b?.click()));return;}
   box.append(add('p','لا يتوفر لهذا السجل مصدر PDF محفوظ أو قالب مطابق بعد. لم يُنشأ مستند بديل.'));
  });
 }
 async function chooseDocuments(box,docs,title,blank){const sel=add('select'),output=add('div');sel.setAttribute('aria-label','المستند الموجود للمعاينة');for(let i=0;i<docs.length;i++){const o=add('option',docs[i].title);o.value=String(i);sel.append(o)}let serial=0;const display=async resolver=>{const g=++serial;output.replaceChildren();const holder=add('div');output.append(holder);try{const bytes=await resolver();if(g===serial&&holder.isConnected)await actualBytes(holder,bytes,title)}catch(e){if(g===serial&&holder.isConnected)holder.textContent='تعذرت المعاينة: '+e.message;}};sel.onchange=()=>display(docs[+sel.value].bytes);box.append(sel);if(blank)box.append(action('معاينة النموذج الفارغ',()=>display(blank)));box.append(output);await display(docs[0].bytes);}
 function openPane(title,body){
  const old=[...root.children],pane=add('section');pane.className='hani-preview-pane';
  const header=add('header'),label=add('h2',title+' — معاينة'),close=action('إغلاق المعاينة',()=>finish());close.dataset.haniPreviewClose='1';const backTrigger=action('رجوع',()=>close.click());backTrigger.hidden=true;backTrigger.setAttribute('data-hani-duplicate-page','');header.append(label,close,backTrigger);pane.append(header,body);
  const oldScroll=window.scrollY,hide=old.map(n=>[n,n.hidden]);for(const n of old)n.hidden=true;
  root.classList.add('hani-preview-open');root.prepend(pane);window.scrollTo(0,0);
  let finished=false;function finish(){if(finished)return;finished=true;if(pane.isConnected){pane.remove();for(const [n,v] of hide)if(n.isConnected)n.hidden=v;window.scrollTo(0,oldScroll)}root.classList.remove('hani-preview-open');runThumbs();if(history.state?.haniTemplatePreview===true)history.back()}
  const pop=()=>{if(history.state?.haniTemplatePreview!==true){if(backButton)backButton.onclick=previous;finish()}};
  history.pushState({...history.state,haniTemplatePreview:true},'',location.href);window.addEventListener('popstate',pop,{once:true});
  const backButton=document.getElementById('back'),previous=backButton?.onclick;if(backButton)backButton.onclick=e=>{e.preventDefault();finish();backButton.onclick=previous};
  close.onclick=()=>{if(backButton)backButton.onclick=previous;finish()};
  const observer=new MutationObserver(()=>{if(!pane.isConnected){observer.disconnect();window.removeEventListener('popstate',pop);if(backButton)backButton.onclick=previous;root.classList.remove('hani-preview-open');if(history.state?.haniTemplatePreview){let state={...history.state};delete state.haniTemplatePreview;history.replaceState(state,'',location.href)}}});observer.observe(root,{childList:true});
  return pane;
 }
 function nativePane(title,fill){const box=add('div');box.className='hani-native-review';openPane(title,box);const status=add('p','جارٍ إعداد المعاينة…');box.append(status);Promise.resolve().then(()=>fill(box)).catch(e=>{if(box.isConnected)box.append(add('p','تعذرت المعاينة: '+e.message))}).finally(()=>status.remove());}
 function previewPath(path,p,title,existingBox=null,initialThumb=null,blankBytes=null){
 const box=existingBox||add('div');box.className='hani-native-review';if(existingBox)box.replaceChildren();const url=new URL(path,location.href),asset=path.split('/').pop().replace(/\.pdf$/,'');
 if(p.reference||['waiting','accountability'].includes(p.asset))box.append(add('p','القالب الوزاري المرجعي الفارغ؛ المستند الفعلي يُنشأ من السجل وبياناته.'));
 const status=add('p','جارٍ عرض صفحات PDF الأصلية…');status.setAttribute('role','status');const pages=add('div');pages.className='hani-preview-pages';box.append(status,pages);
 const item=window.schoolCatalog4990.find(x=>Number(asset.slice(-2))===x.id),thumb=initialThumb|| (asset.startsWith('identity-')?item?.thumbNew:item?.thumbOriginal);
 if(/^data:image\/jpeg;base64,/.test(thumb||'')){const img=add('img');img.alt='معاينة الصفحة الأولى من القالب الأصلي';img.src=thumb;img.style.cssText='display:block;width:100%;height:auto;object-fit:contain;margin:0 auto;background:white';pages.append(img);}
 if(!existingBox)openPane(title+' PDF',box);
 const prepare=(async()=>{try{const lib=await sharedPdf(),bytes=blankBytes||await lib.fetchBytes(url.href);if(!box.isConnected)return null;const dispose=lib.fileControls(bytes,title,box),watch=new MutationObserver(()=>{if(!box.isConnected){watch.disconnect();dispose()}});watch.observe(root,{childList:true,subtree:true});return {lib,bytes};}catch(e){if(box.isConnected)box.append(add('p','تعذر تجهيز ملف PDF للتنزيل في الوقت الحالي.'));return null}})();
 (async()=>{try{if(!/^identity-\d{2}$/.test(asset))throw Error('Dynamic PDF; render directly');const res=await fetch(new URL('template-page-previews/manifest.json',location.href),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!res.ok)throw Error('لا توجد صفحات جاهزة');const manifest=await res.json(),entry=manifest[asset];if(!entry?.pages?.length||entry.pages.length>100)throw Error('لا توجد صفحات جاهزة');const rx=new RegExp('^'+asset+'-\\d+\\.jpg$');const imgs=await Promise.all(entry.pages.map(async(name,i)=>{if(!rx.test(name))throw Error('صفحة غير متاحة');const img=add('img');img.alt='الصفحة '+(i+1)+' من '+entry.pages.length;img.style.cssText='display:block;width:100%;height:auto;object-fit:contain;margin:8px auto;background:white';img.src=new URL('template-page-previews/'+name,location.href).href;await img.decode();return img}));if(!pages.isConnected)return;pages.replaceChildren(...imgs);pages.dataset.pdfRendered=String(imgs.length);status.textContent='تم عرض جميع صفحات PDF الأصلي ('+imgs.length+').';return}catch(e){}
 try{const ready=await prepare;if(!ready||!pages.isConnected)throw Error('المصدر غير متاح');const count=await ready.lib.renderBytes(ready.bytes,pages);if(count&&pages.isConnected)status.textContent='تم عرض جميع صفحات PDF الأصلي ('+count+').';}catch(e){if(pages.isConnected)status.textContent=pages.childElementCount?'تعذر عرض كل الصفحات هنا. تظهر الصفحة الأولى من المصدر.':'تعذر عرض PDF داخل هذه الشاشة. لم تُعرض معاينة بديلة.';}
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
 function meetingKeyActive(key){let p=null;if(String(key).startsWith('meeting-group:')){try{const [,period]=JSON.parse(key.slice(14));p=period;}catch{return false;}}else if(/^catalog:\d+@\d+@/.test(String(key)))p=Number(key.split('@')[1]);else return true;return Number.isInteger(p)&&p>=0&&p<4&&Math.floor(p/2)+1===(Number(db.sem12)===2?2:1)}
 function launch(key){if(!meetingKeyActive(key)){toast('هذا السجل في الفصل الدراسي الآخر؛ اختر الفصل من الرئيسية.');return false;}if(key.startsWith('folder:'))return openFolder(key.slice(7));if(key==='paper-attendance'&&window.HaniOpenPaperAttendance){window.HaniOpenPaperAttendance(document.activeElement);return true}const relocated=placement(key);if(relocated?.destination){const source=sourceButton(relocated);if(source){source.click();return true}}
  if(key.startsWith('meeting-group:')){try{const [year,p,k,n]=JSON.parse(key.slice(14));return window.HaniMeetingGroups?.open({year,p,k,n})}catch{return false}}
  const [id,period,kind]=key.split('@');
  if(id.startsWith('catalog:')&&period!==undefined){draft={p:Number(period),k:kind};go('packs4998');requestAnimationFrame(()=>{mount();root.querySelectorAll('[data-record-favorite]').forEach(b=>{if(b.dataset.recordFavorite===key)b.focus()})});return true}
  return window.HaniRecordMenu494?.open(id);
 }
 window.HaniRecordCards={launch,renderMoved,decorateCustomFolder(b,id,parent,name){if(!folderRoute(id))return;const key='folder:'+id;wrapFolder(b,{id:key,key,title:name,origin:placement(key)?.origin||parent,folderRoute:id,caption:'عرض سجلات القسم',icon:'▤'},parent)},previewOriginal(path,title){if(path==='templates4985/identity-03.pdf')previewPath(pdfPath({asset:'identity-03'}),{asset:'identity-03'},title);else if(/^templates4985\/identity-\d{2}\.pdf$/.test(path)&&!/(?:identity-06|identity-07)\.pdf$/.test(path))previewPath(path,{reference:true},title);else if(path==='templates4985/identity-07.pdf')previewPath(pdfPath({asset:'accountability'}),{asset:'accountability'},title);else nativePane(title,async box=>box.append(add('p','القالب القديم متوقف. لا يوجد لهذا المسار نموذج مطابق بالهوية الجديدة.')))}};

function placement(key){return db.registry497?.cardPlacement?.[key]}
const mainFolders=new Set(['records','attendance','letters','schedule','other-files']);
const folderRoute=id=>mainFolders.has(id)||/^cat[0-4]$/.test(id)||/^custom497-[a-zA-Z0-9-]+$/.test(id);
function openFolder(id){if(!folderRoute(id))return false;if(/^custom497-/.test(id)){window.schoolRegistry497?.openCategory?.(id);return true}go(id);return true}
function labelOfFolder(id,fallback){return placement('folder:'+id)?.label||fallback}
function destinedFolder(id,base){return placement('folder:'+id)?.destination||base}
function canMove(meta,id,nodes=folders()){if(!nodes.some(x=>x.id===id))return false;if(!meta.folderRoute)return true;let current=id,seen=new Set();while(current){if(current===meta.folderRoute||seen.has(current))return false;seen.add(current);current=nodes.find(x=>x.id===current)?.parent}return true}
function folders(){const reg=db.registry497||{},existing=window.schoolRegistry497?.categories?.()||[];const byId=new Map(existing.map(x=>[x.id,x]));const list=[{id:'home',name:'الشاشة الرئيسية',parent:null},{id:'records',name:'السجلات المدرسية',parent:'home'},{id:'letters',name:'خطاباتي',parent:'home'},{id:'attendance',name:'الغياب والانتظار',parent:'home'},{id:'other-files',name:'ملفات أخرى',parent:'home'},{id:'favorites4990',name:'المفضلة',parent:'home'}];for(const [id,f] of byId){if(/^cat[0-4]$/.test(id))list.push({...f,parent:reg.placement?.[id+'@records']==='home'?'home':'records'});else if(/^custom497-/.test(id))list.push({...f,parent:f.parent||'records'})}const ids=new Set(list.map(f=>f.id));return list.map(f=>{const next=folderRoute(f.id)?destinedFolder(f.id,f.parent):f.parent;return {...f,name:labelOfFolder(f.id,f.name),parent:next&&ids.has(next)&&next!==f.id?next:f.parent&&ids.has(f.parent)?f.parent:null}})}
function safeRecordKey(key){return typeof key==='string'&&key.length<=240&&/^(waiting|accountability|staff|attendance|writing|paper-attendance|newLetter|newAssignment|word:[^@]+|catalog:\d+(?:@\d+@[a-z]+)?|meeting-group:.+|folder:(?:records|attendance|letters|schedule|other-files|cat[0-4]|custom497-[a-zA-Z0-9-]+))$/.test(key)}
let placementBusy=false;
async function changePlacement(meta,delta,moveDialog){if(placementBusy||!safeRecordKey(meta.key))return;placementBusy=true;const previous=db.registry497,oldFav=db.favorite4987,entry={...meta,...placement(meta.key),...delta};if(entry.destination&&!canMove(meta,entry.destination)){placementBusy=false;return}try{db.registry497={...(previous||{categories:[],disabled:{}}),cardPlacement:{...(previous?.cardPlacement||{}),[meta.key]:entry}};if(meta.folderRoute&&previous?.placement){db.registry497.placement={...previous.placement};delete db.registry497.placement[meta.folderRoute+'@'+meta.origin]}if(delta.label&&Array.isArray(oldFav))db.favorite4987=oldFav.map(x=>x.id==='v:'+meta.key||meta.folderRoute&&x.id==='r:'+meta.folderRoute?{...x,label:delta.label}:x);if(!await save())throw Error('تعذر حفظ ترتيب السجل');if(moveDialog?.open)moveDialog.close();const folder=document.querySelector('#customGrid497')?.closest('dialog[open]')||document.querySelector('#hani-other-files-dialog[open]');if(folder)folder.close();draw();mount()}catch(e){db.registry497=previous;db.favorite4987=oldFav;alert(e.message)}finally{placementBusy=false}}

function actualNative(b,p){
 const kind=b.dataset.savedNativeKind||((p.native==='letter-saved')?'letters':p.native==='saved'?p.kind:null),id=b.dataset.savedNativeId||p.source;
 if(!['letters','meetings','duties'].includes(kind)||!id)return null;
 const row=(db[kind]||[]).find(x=>String(x.id)===String(id));
 if(!row)return {kind,id,readOnly:true};
 if(row.cancelled2026)return {kind,id,readOnly:true,cancelled:true};
 if(kind==='duties'&&row.meetingId){const m=(db.meetings||[]).find(x=>x.id===row.meetingId&&!x.cancelled2026);return m?{kind:'meetings',id:m.id,linked:true,readOnly:b.dataset.savedNativeReadonly==='1'}:{kind,id,readOnly:true};}
 return {kind,id:String(row.id),readOnly:b.dataset.savedNativeReadonly==='1'||kind==='duties',linked:kind==='meetings'&&!!row.readyGroup4998};
}
const nativeLocal=m=>(db[m.kind]||[]).find(x=>String(x.id)===m.id);
const nativeStable=x=>{const y=structuredClone(x);delete y.transactionNumber;return window.HaniRawSyncModel?.canonical?.(y)||JSON.stringify(y)};
const nativeSameActor=(a,b)=>a?.id===b?.id&&a.school===b.school&&b.role==='manager';
async function nativeActionModel(meta){
 const local=nativeLocal(meta);if(meta.readOnly||!local||local.cancelled2026||!navigator.onLine)return null;
 const me=await api('me');if(me.role!=='manager'||!me.school)return null;
 const staged=await api('legacy-stage'),payload=staged?.payload,row=(payload?.[meta.kind]||[]).find(x=>String(x.id)===meta.id);
 if(!row||row.cancelled2026||Number(payload.sem12||1)!==Number(db.sem12||1)||String(payload.year||'')!==String(db.year||'')||nativeStable(row)!==nativeStable(local)||!row.transactionNumber||!Number.isSafeInteger(staged.revision))return null;
 const seed=meta.kind==='meetings'?me.id+'\n'+meta.id:me.id+'\n'+meta.kind+'\n'+meta.id,ref=(meta.kind==='meetings'?'v5-meeting-':'v5-native-')+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seed))),v=>v.toString(16).padStart(2,'0')).join('');
 let record=null,reissue=false;try{record=await api('records/'+ref);}catch(e){if(e.status!==404)throw e}
 if(record){if(record.id!==ref||record.school!==me.school||String(record.transactionNumber)!==String(row.transactionNumber)||!Number.isSafeInteger(record.version)||record.cancelled)return null;
  try{const v=await api('records/'+ref+'/reissue');reissue=v.id===ref&&v.version===record.version}catch{}
 }
 if(!nativeSameActor(me,await api('me'))||!nativeLocal(meta)||nativeStable(nativeLocal(meta))!==nativeStable(local))return null;
 const draftAllowed=meta.kind==='meetings'?row.review4991===true&&typeof row.readySlot4998==='string':meta.kind==='letters'&&row.centralLetterNumberRequired===true&&typeof row.centralLetterHash==='string';
 const canDelete=record?!record.approval&&!record.history?.some(h=>h.snapshot?.approval)&&!record.student&&!record.accountability&&!record.paperAttendance&&!record.appreciation:draftAllowed&&!row.signature&&!row.sent4954&&!row.reissued2026&&!Object.keys(row.signatures4951||{}).length;
 return {me,ref,record,revision:staged.revision,reissue,canDelete,raw:local};
}
let nativeActionBusy=false;
async function cancelActualNative(meta,model,title,hide){
 if(nativeActionBusy||!model?.canDelete)return;
 if(!confirm((meta.linked?'حذف الملف المتكامل وإيقاف طلبات توقيعه؟':'حذف هذا السجل من القائمة؟')+' تبقى النسخ والتوقيعات السابقة محفوظة.'))return;
 nativeActionBusy=true;hide();const before=route,view=typeof draft!=='undefined'?draft:null;try{
  const fresh=await nativeActionModel(meta);if(!fresh?.canDelete||!nativeSameActor(model.me,fresh.me)||fresh.ref!==model.ref||fresh.record?.version!==model.record?.version||nativeStable(fresh.raw)!==nativeStable(model.raw))throw Error('تغير السجل؛ أعد فتح الخيارات.');
  const reason='ألغاه مدير المدرسة من خيارات السجل';
  if(fresh.record){const result=await nativePost('records/'+fresh.ref+'/cancel',{version:fresh.record.version,expectedAccount:fresh.me.id,reason});if(result.id!==fresh.ref||!result.cancelled)throw Error('لم يؤكد الخادم إلغاء السجل.');}
  else{const result=await nativePost('legacy-stage/native-draft-cancel',{kind:meta.kind,id:meta.id,revision:fresh.revision,expectedAccount:fresh.me.id,expectedSchool:fresh.me.school,reason});if(result.record!==fresh.ref||!result.cancelled)throw Error('لم يؤكد الخادم إلغاء المسودة.');}
  if(!nativeSameActor(fresh.me,await api('me')))throw Error('تغير الحساب. افتح السجل من جديد.');
  const latest=await api('legacy-stage'),confirmed=(latest.payload?.[meta.kind]||[]).find(x=>String(x.id)===meta.id)?.cancelled2026;
  if(confirmed?.record!==fresh.ref)throw Error('تم إلغاء المعاملة؛ تعذرت مطابقة سجل القائمة. حدّث المزامنة.');
  // No local deletion: the authenticated tombstone is applied via ordinary
  // central sync, preserving the original and every other local change.
  for(let i=0;i<5&&!nativeLocal(meta)?.cancelled2026;i++){await window.HaniRawCentralSync?.sync();if(!nativeLocal(meta)?.cancelled2026)await new Promise(resolve=>setTimeout(resolve,350));}
  if(route===before&&draft===view&&nativeLocal(meta)?.cancelled2026){draw();mount();}
  toast(nativeLocal(meta)?.cancelled2026?'تم حذف السجل من القائمة مع حفظ الأصل':'تم الحفظ في الخادم؛ ستتحدث القائمة عند اكتمال المزامنة');
 }catch(e){toast(e.message||'لم يتم تأكيد حذف السجل')}finally{nativeActionBusy=false}
}
function attachActualMenu(wrap,b,toolbar,p,title,meta){
 const menu=add('div');menu.className='hani-card-menu hani-saved-menu';menu.hidden=true;menu.setAttribute('aria-label','خيارات السجل '+title);
 const hide=()=>{menu.hidden=true;more.setAttribute('aria-expanded','false')};
 const open=action('فتح السجل',()=>{hide();b.click()}),view=action('عرض PDF',()=>{hide();if(meta?.readOnly&&!nativeLocal(meta)){b.click();return;}preview(p,title,b)});
 const more=action('⋮',async()=>{if(!menu.hidden){hide();return;}for(const x of document.querySelectorAll('.hani-saved-menu:not([hidden])')){x.hidden=true;x.parentElement.querySelector('[data-saved-more]')?.setAttribute('aria-expanded','false')}
  menu.replaceChildren(open,view,action('إغلاق الخيارات',hide));menu.hidden=false;more.setAttribute('aria-expanded','true');
  if(!meta||meta.readOnly){menu.append(add('small','متاح للعرض فقط'));return;}const note=add('small','جارٍ التحقق من إجراءات السجل…');menu.append(note);
  try{const model=await nativeActionModel(meta);if(menu.hidden||!menu.isConnected)return;note.remove();if(!model){menu.append(add('small','الحذف غير متاح حتى تتأكد المزامنة والنسخة الحالية'));return;}
   if(model.reissue){const edit=action('تعديل وإعادة التوقيع',()=>{hide();window.HaniViewGuard?.remember();(window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-record-revision.html?portal=1&role=manager&record='+encodeURIComponent(model.ref))});menu.append(edit)}
   if(model.canDelete){const del=action(meta.linked?'حذف الملف المتكامل':'حذف السجل',()=>void cancelActualNative(meta,model,title,hide));del.className='danger';del.dataset.nativeRecordDelete='1';menu.append(del);}else menu.append(add('small','الأصل المعتمد محفوظ للعرض فقط'));
  }catch{if(menu.isConnected&&!menu.hidden)note.textContent='تعذر التحقق؛ الحذف غير متاح الآن'}
 });
 more.dataset.savedMore='1';more.setAttribute('aria-label','خيارات '+title);more.setAttribute('aria-expanded','false');more.setAttribute('aria-haspopup','true');toolbar.append(more);wrap.classList.add('hani-saved-card');wrap.append(menu);menu.addEventListener('keydown',e=>{if(e.key==='Escape'){hide();more.focus()}});
}

function attachMenu(wrap,b,toolbar,meta){if(!safeRecordKey(meta.key))return;if(meta.key==='paper-attendance'&&placement(meta.key)?.origin)meta={...meta,origin:placement(meta.key).origin};const {id,key,title}=meta,menu=add('div');menu.className='hani-card-menu';menu.hidden=true;const hide=()=>{menu.hidden=true;more.setAttribute('aria-expanded','false')};const more=action('⋮',()=>{menu.hidden=!menu.hidden;more.setAttribute('aria-expanded',String(!menu.hidden))});more.setAttribute('aria-label','خيارات '+title);more.setAttribute('aria-expanded','false');toolbar.append(more);const display=placement(key)?.label||title,fav=meta.folderRoute&&!meta.folderRoute.startsWith('custom497-')?'r:'+meta.folderRoute:'v:'+key;menu.append(action('إغلاق الخيارات',hide),action((db.favorite4987||[]).some(x=>x.id===fav)?'إزالة من المفضلة':'إضافة إلى المفضلة',()=>{hide();window.favoriteToggle4987?.(fav,display)}));if(!meta.folderRoute)menu.append(action('تنظيم التذكير والموعد',()=>{hide();window.HaniRecordMenu494?.schedule(id,display)}));menu.append(action('إعادة تسمية البطاقة',()=>{hide();const label=prompt('اسم البطاقة للعرض فقط؛ لا يتغير عنوان النموذج الرسمي.',display)?.trim();if(label&&label.length<=100)changePlacement(meta,{label})}),action('نقل إلى مجلد آخر',()=>chooseFolder(meta,hide)));if(id.startsWith('word:'))menu.append(action('تعديل القالب المضاف',()=>{hide();wordManage(id.slice(5),'edit')}),action('حذف القالب المضاف',()=>{hide();wordManage(id.slice(5),'delete')}));else menu.append(add('small',meta.folderRoute?'السجلات الموجودة في القسم تبقى محفوظة.':'القالب الرسمي محفوظ ولا يُحذف.'));wrap.append(menu)}
function chooseFolder(meta,hide){const dialog=add('dialog');dialog.className='pilot494 hani-folder-picker';dialog.setAttribute('aria-labelledby','hani-folder-picker-title');const title=add('h2','نقل بطاقة السجل');title.id='hani-folder-picker-title';const intro=add('p','اختر مكان البطاقة. المستند الرسمي وسجلاته تبقى كما هي.');const trail=add('div');trail.className='hani-folder-trail';const list=add('div');list.className='hani-folder-list';const selected=add('p');selected.setAttribute('role','status');const saveButton=action('نقل إلى هذا المكان',()=>changePlacement(meta,{destination:current===meta.origin?null:current},dialog));saveButton.className='primary';const controls=add('div');controls.className='hani-folder-controls';controls.append(saveButton,action('إلغاء',()=>dialog.close()));let current='home';const nodes=folders();const known=id=>nodes.find(x=>x.id===id);const origin=placement(meta.key)?.destination||meta.origin;function path(id){const chain=[],seen=new Set();while(id&&!seen.has(id)){seen.add(id);const node=known(id);if(!node)break;chain.unshift(node);id=node.parent}return chain}function show(id){if(!known(id))return;current=id;const chain=path(id);trail.replaceChildren();for(const [i,node] of chain.entries()){if(i)trail.append(add('span','‹'));const b=action(node.name,()=>show(node.id));if(node.id===current)b.setAttribute('aria-current','location');trail.append(b)}list.replaceChildren();for(const f of nodes.filter(x=>x.parent===id&&x.id!==id&&!chain.some(n=>n.id===x.id)&&canMove(meta,x.id,nodes))){const b=action('',()=>show(f.id));b.className='hani-folder-row';const icon=add('span','▣');icon.setAttribute('aria-hidden','true');const label=add('b',f.name);const arrow=add('span','‹');arrow.setAttribute('aria-hidden','true');b.append(icon,label,arrow);list.append(b)}if(!list.childElementCount)list.append(add('p','هذا المجلد جاهز لاستقبال السجل.'));if(id==='home'&&!known(meta.origin)){const original=action('إرجاع إلى الموضع الأصلي',()=>changePlacement(meta,{destination:null},dialog));original.className='hani-folder-row';list.append(original)}selected.textContent='المكان المحدد: '+chain.map(f=>f.name).join(' ← ');saveButton.disabled=id===origin||!canMove(meta,id,nodes);saveButton.textContent=id===origin?'هذا هو المكان الحالي':!canMove(meta,id,nodes)?'لا يمكن النقل إلى هذا المكان':'نقل إلى '+known(id).name}dialog.append(title,intro,trail,list,selected,controls);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});hide();show('home');dialog.showModal()}
function sourceButton(meta){if(meta.origin==='packs4998'&&meta.draft)draft={...meta.draft};go(meta.origin);mount();return [...root.querySelectorAll('[data-record-favorite]')].find(b=>b.dataset.recordFavorite===meta.key&&!b.dataset.haniMovedCard)}
function movedSpec(m){const id=m.id||m.key,record=String(id||'').split('@')[0];if(m.asset&&/^(waiting|accountability|identity-\d{2})$/.test(m.asset))return {asset:({'identity-07':'accountability','identity-08':'waiting'})[m.asset]||m.asset,reference:m.previewReference===true,groupKey:String(m.key||'').startsWith('meeting-group:')?m.key:null};if(record==='paper-attendance')return {asset:null,record,native:'paper'};if(record==='newLetter'||record==='newAssignment')return {asset:null,record,native:'letter',source:record};if(record.startsWith('word:'))return {asset:null,record,native:'word',source:record.slice(5)};return null}
function renderMoved(grid,destination,mode=null){if(!grid)return;for(const [key,m] of Object.entries(db.registry497?.cardPlacement||{})){if(mode==='folder'&&!m.folderRoute||mode==='record'&&m.folderRoute)continue;if(!safeRecordKey(key)||!meetingKeyActive(key)||m.destination!==destination||m.origin===destination||[...grid.querySelectorAll('[data-record-favorite]')].some(b=>b.dataset.recordFavorite===key&&!b.closest('[hidden]')))continue;if(m.folderRoute&&folderRoute(m.folderRoute)){const folder=action('',()=>{grid.closest('dialog[open]')?.close();openFolder(m.folderRoute)});folder.className='tile';folder.dataset.haniMovedCard=key;folder.dataset.recordFavorite=key;if(destination==='home'&&mainFolders.has(m.folderRoute))folder.dataset.haniCoreHome=m.folderRoute;const icon=add('span',m.icon||'▣');icon.className='ico';folder.append(icon,add('b',m.label||m.title),add('small',m.caption||'فتح القسم'));grid.append(folder);wrapFolder(folder,{...m,key},destination);continue}const wrap=add('article');wrap.className='hani-record-card';const b=action('',()=>{if(grid.closest('dialog[open]'))grid.closest('dialog[open]').close();if((m.id||m.key)==='paper-attendance'&&window.HaniOpenPaperAttendance){window.HaniOpenPaperAttendance(b);return}sourceButton(m)?.click()});b.className='tile hani-preview-tile';b.dataset.haniMovedCard=key;b.dataset.recordFavorite=key;if(m.asset!=='identity-03'&&/^(waiting|accountability|identity-\d{2})$/.test(m.asset||'')){const thumb=add('img');thumb.className='hani-template-preview';thumb.alt='معاينة النموذج: '+m.title;thumb.src=new URL('template-previews/'+(({'identity-07':'accountability','identity-08':'waiting'})[m.asset]||m.asset)+'.jpg',location.href).href;thumb.loading='lazy';b.append(thumb)}else if(movedSpec(m)){const ph=add('span','معاينة النموذج');ph.className='hani-template-unavailable';b.append(ph);lazyThumb(ph,movedSpec(m),m.title)}b.append(add('b',m.label||m.title),add('small',m.caption||'فتح السجل'));wrap.append(b);const toolbar=add('div');toolbar.className='hani-card-tools';toolbar.append(action('معاينة',()=>{if(grid.closest('dialog[open]'))grid.closest('dialog[open]').close();const p=movedSpec(m);if(p){preview(p,m.title,b);return}const source=sourceButton(m);source?.closest('.hani-record-card')?.querySelector('.hani-card-tools button')?.click()}));attachMenu(wrap,b,toolbar,m);wrap.append(toolbar);grid.append(wrap)}}

function wrapFolder(b,meta,sourceRoute=route){if(b.closest('.hani-folder-card'))return;const wrap=add('article');wrap.className='hani-folder-card';const tools=add('div');tools.className='hani-folder-card-tools';b.before(wrap);wrap.append(b,tools);b.dataset.recordFavorite=meta.key;const prefs=placement(meta.key);attachMenu(wrap,b,tools,meta);if(prefs?.label&&b.querySelector('b'))b.querySelector('b').textContent=prefs.label;if(!b.dataset.haniMovedCard&&prefs?.destination&&prefs.destination!==sourceRoute){wrap.hidden=true;wrap.dataset.haniMovedOrigin=meta.key}}
function mountFolders(){if(!['home','records','letters','attendance','other-files','favorites4990','cat0','cat1','cat2','cat3','cat4'].includes(route))return;const candidates=[...root.querySelectorAll('button.tile[data-hani-core-home],button.tile[data-go],button.tile[data-category497],#hani-other-files')];for(const b of candidates){if(b.closest('[hidden],.hani-folder-card,.hani-record-card,.hani-preview-pane')||b.dataset.haniMovedCard)continue;const id=b.dataset.haniCoreHome||b.dataset.category497||b.dataset.go||(b.id==='hani-other-files'?'other-files':null);if(!id||!folderRoute(id)||id==='attendance'&&route!=='home'&&route!=='records')continue;const title=b.querySelector('b')?.textContent?.trim();if(!title)continue;const key='folder:'+id;const origin=placement(key)?.origin||(/^cat[0-4]$/.test(id)?'records':mainFolders.has(id)?'home':route);wrapFolder(b,{id:key,key,title,origin,folderRoute:id,caption:b.querySelector('small')?.textContent||'فتح القسم',icon:b.querySelector('.ico')?.textContent||'▣'});}}

function mountFilledCards(){
 if(route!=='custom13')return;
 for(const b of root.querySelectorAll('button[data-a13="edit"][data-id]')){
  if(b.dataset.filledOptions)continue;const row=b.closest('.listrow');if(!row)continue;
  const entry=(db.entries13||[]).find(x=>x.id===b.dataset.id),template=entry&&(db.templates13||[]).find(t=>t.id===entry.template);if(!template)continue;b.dataset.filledOptions='1';
  const tools=add('div');tools.className='hani-card-tools';const menu=add('div');menu.className='hani-card-menu hani-saved-menu';menu.hidden=true;const hide=()=>{menu.hidden=true;more.setAttribute('aria-expanded','false')};const more=action('⋮',()=>{menu.hidden=!menu.hidden;more.setAttribute('aria-expanded',String(!menu.hidden))});more.dataset.savedMore='1';more.setAttribute('aria-label','خيارات التعبئة');more.setAttribute('aria-expanded','false');
  menu.append(action('إغلاق الخيارات',hide),action('فتح وتعديل التعبئة',()=>{hide();b.click()}),action(template.cumulative?'عرض PDF للسجل التراكمي':'عرض PDF',()=>{hide();const docEntry=customDocs13().find(x=>x.path.includes('/سجل-'+template.id+'/')&&(template.cumulative||x.path.endsWith(' - '+entry.id+'.pdf')));if(!docEntry){toast('المستند غير متاح');return}nativePane(docEntry.title,async box=>actualBytes(box,await pdf(docEntry),docEntry.title))}));
  row.classList.add('hani-saved-card');row.append(tools,menu);tools.append(more);
 }
}

function layoutMenus(){
 const cards='button.tile,button.ops91tile,a.hani-other-link,.hani-record-card,.hani-folder-card,.hani-compact-preview,.g87item,.g99favitem,.listrow';
 for(const g of root.querySelectorAll('.grid,.ops91grid,.g87grid,.g99favgrid,.hani-preview-grid,.hani-settings-menu')){
  const children=[...g.children].filter(x=>!x.hidden),valid=children.length>0&&children.every(x=>x.matches(cards))&&!g.closest('form,.hani-preview-pane')&&!g.querySelector('table,canvas,input,select,textarea');
  g.classList.toggle('hani-collection',valid&&!g.classList.contains('hani-home-main-grid'));
 }
 for(const p of root.querySelectorAll('.panel')){
  const rows=[...p.children].filter(x=>!x.hidden);
  const valid=rows.length>0&&rows.every(x=>x.matches('.listrow')&&x.querySelector(':scope > button.open.grow:is([data-go],[data-act="openDoc"],[data-act="previewTeacher"],[data-act="eventEdit"],[data-a14="teacher"],[data-a14="waitdate"],[data-a14="event"],[data-a14="ledger"],[data-a14="inquiries"],[data-a14="waitteacher"],[data-a14="waitone"],[data-a14="dayfile"],[data-a13="open"])')&&!x.querySelector('input,select,textarea,table,canvas'));
  p.classList.toggle('hani-record-list',valid);
 }
}
 let meetingMountTimer=null;
 function mount(fromDraw=false){
  // Decorating a card can reparent its button. Do not detach a pressed
  // meeting/navigation control before the native release and click finish.
  if(!fromDraw&&window.HaniRawCentralSync?.meetingPressActive?.()){if(meetingMountTimer===null)meetingMountTimer=setTimeout(()=>{meetingMountTimer=null;mount()},350);return;}
  if(meetingMountTimer!==null){clearTimeout(meetingMountTimer);meetingMountTimer=null;}
  if(typeof route!=='string'||!Array.isArray(window.schoolCatalog4990)||root.classList.contains('hani-preview-open'))return;
  if(route==='settings')for(const p of root.querySelectorAll('.panel')){if(p.children.length&&[...p.children].every(x=>x.classList.contains('listrow')&&x.children.length===1))p.classList.add('hani-settings-menu')}
  if(['home','records','meetings'].includes(route)||/^period[0-3]$/.test(route))root.querySelectorAll('.grid').forEach(g=>g.classList.add('hani-outer-grid'));
  else root.querySelectorAll('.hani-outer-grid').forEach(g=>g.classList.remove('hani-outer-grid'));
  mountFolders();
  // Label the real daily records without changing their established routes,
  // stored keys, or the user’s own renamed/moved cards.
  if(['cat0','attendance','home'].includes(route))for(const b of root.querySelectorAll('button[data-go="ledger"]')){const label=b.querySelector('b');if(label&&['الغياب والتأخر','الغياب والتأخر والانصراف'].includes(label.textContent.trim()))label.textContent='السجل التراكمي لغياب وتأخر المعلمين';}
  const seen=new Set();
  for(const b of root.querySelectorAll('button.tile,[data-pilot494] button,#meetingCatalog4991 button,[data-a13="open"],[data-act="openDoc"],[data-record-readonly],[data-record-preview-id],[data-record-template-id],[data-saved-native-id]')){
   if(b.closest('[hidden],.hani-preview-pane,.hani-compact-preview,.hani-folder-card')||b.dataset.haniDirectPreview||b.dataset.haniMovedCard)continue;
   const title=b.querySelector('b')?.textContent?.trim()||b.textContent.trim();
   const p=spec(b,title,route,typeof draft!=='undefined'?draft:null,window.schoolCatalog4990);if(!p)continue;
   if((p.native&&['saved','letter-saved','read-only','data-view','central-record'].includes(p.native))||b.dataset.a13==='open'){const actual=actualNative(b,p);if(actual?.cancelled){b.closest('.listrow')?.setAttribute('hidden','');b.hidden=true;continue;}const prev=action('معاينة',()=>preview(p,plain(title),b));prev.className='hani-direct-preview';prev.setAttribute('aria-label','معاينة '+plain(title));b.dataset.haniDirectPreview='1';if(actual)b.setAttribute('aria-label',plain(title));if(['custom','saved','letter-saved','central-record'].includes(p.native)){const mini=add('span','PDF');mini.className='hani-inline-thumb';mini.setAttribute('aria-label','مصغرة المستند');b.prepend(mini);lazyThumb(mini,p,plain(title));}let hold=b.parentElement;if(!hold?.classList.contains('listrow')){hold=add('div');hold.className='hani-compact-preview';b.before(hold);hold.append(b);}const tools=add('div');tools.className='hani-card-tools';tools.append(prev);if(['saved','letter-saved','central-record','read-only'].includes(p.native))attachActualMenu(hold,b,tools,p,plain(title),actual);hold.append(tools);continue;}
   const id=b.dataset.recordKey||canonical(p,plain(title)),key=id?(b.dataset.recordKey||favoriteKey(id,b)):null;
   const existing=b.closest('.hani-record-card');
   if(key&&seen.has(key)){(existing||b).hidden=true;continue}if(key)seen.add(key);
   if(existing||b.querySelector('[data-pdf-thumb],[data-template-preview-placeholder]'))continue;
   const parent=b.parentElement,wrap=add('article');wrap.className='hani-record-card';parent.insertBefore(wrap,b);wrap.append(b);b.classList.add('hani-preview-tile');if(parent.matches('.grid,.ops91grid,[data-pilot494]'))parent.classList.add('hani-preview-grid');
   const placeholder=t=>{const v=add('span',t);v.className='hani-template-unavailable';v.dataset.templatePreviewPlaceholder='1';return v};
   if(!p.asset){const ph=placeholder(p.native&&p.native!=='unavailable'?'معاينة النموذج الأصلي متاحة من الزر أدناه.':'لا توجد نسخة PDF فارغة معتمدة؛ اضغط معاينة للتفاصيل.');b.prepend(ph);if(['letter','word','paper'].includes(p.native))lazyThumb(ph,p,plain(title));}
   else if(p.asset==='identity-03'){const ph=placeholder('معاينة نموذج سجل غياب الطلاب');ph.dataset.templatePreview=p.asset;b.prepend(ph);lazyThumb(ph,p,plain(title));}
   else{
    const img=add('img');img.dataset.pdfThumb='1';img.dataset.templatePreview=p.asset;img.alt='معاينة النموذج: '+title;img.className='hani-template-preview';img.loading='lazy';img.decoding='async';
    const label=add('span',p.reference?'معاينة القالب المرجعي المعتمد · ليست المستند الفعلي':'معاينة النموذج · الصفحة الأولى (ليست مستندًا معتمدًا)');label.className='hani-template-caption';
    img.addEventListener('error',()=>{img.replaceWith(placeholder('تعذر تحميل معاينة النموذج. افتح السجل للاطلاع عليه.'));label.remove()},{once:true});
    const item=window.schoolCatalog4990.find(x=>'identity-'+String(x.id).padStart(2,'0')===p.asset);
    img.src=item?.thumbNew&&!['identity-03','identity-04',...Array.from({length:25},(_,i)=>'identity-'+(12+i)),...Array.from({length:4},(_,i)=>'identity-'+(39+i))].includes(p.asset)?item.thumbNew:new URL('template-previews/'+p.asset+'.jpg',location.href).href;b.prepend(img,label);
   }
   const toolbar=add('div');toolbar.className='hani-card-tools';const pdf=action(pdfPath(p)?'معاينة PDF':'معاينة',()=>preview(p,plain(title),b));toolbar.append(pdf);
   if(key){b.dataset.recordFavorite=key;
const actual=actualNative(b,p);if(actual&&!actual.cancelled)attachActualMenu(wrap,b,toolbar,p,plain(title),actual);else attachMenu(wrap,b,toolbar,{id,key,title:plain(title),origin:route,draft:route==='packs4998'?{p:draft?.p,k:draft?.k}:null,caption:b.querySelector('small')?.textContent||'',asset:p.asset||null,previewReference:p.reference===true});const prefs=placement(key);if(prefs?.label&&b.querySelector('b'))b.querySelector('b').textContent=prefs.label;if(prefs?.destination&&prefs.origin===route&&prefs.destination!==route){wrap.hidden=true;wrap.dataset.haniMovedOrigin=key}wrap.querySelector('b')?.setAttribute('data-hani-original-title',plain(title));wrap.append(toolbar);
   }else wrap.append(toolbar);
  }
  let target=route==='home'?root.querySelector('.hani-home-main-grid'):root.querySelector('.grid');if(route==='favorites4990')target=root.querySelector('.g99favgrid');if(route==='attendance'&&!target&&Object.values(db.registry497?.cardPlacement||{}).some(x=>x.destination===route)){target=add('div');target.className='grid hani-preview-grid';root.append(target)}renderMoved(target,route,route==='home'?'folder':null);if(route==='other-files'){const relocated=root.querySelector('#hani-home-moved-records');if(relocated){renderMoved(relocated,'home','record');relocated.parentElement.hidden=!relocated.childElementCount}}
  mountFilledCards();layoutMenus();
 }
 // Complete structural card decoration in the same navigation/render transaction.
 // Otherwise a newly visible button may move before the initial pointerdown.
 const priorDraw=draw;draw=function(){const out=priorDraw.apply(this,arguments);mount(true);return out;};
 let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;mount()})}).observe(root,{childList:true,subtree:true});mount();
})();
